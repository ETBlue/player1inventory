import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS, checkDialogA11y } from '../helpers/axe'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember, createCloudUser } from '../helpers/cloudUsers'
import {
  connects,
  HOUSEHOLD_EVENT_KEY,
  markDocument,
  operationResponse,
  routeLiveSocket,
  stillSameDocument,
  warmUpLiveSocket,
} from '../helpers/liveSocket'
import { callTool } from '../helpers/mcpClient'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The review of AI name suggestions on the "Missing names" page (catalog
// templates plan PR M2, design 9.6), on real Postgres. A household member's
// agent sends suggestions through `/mcp` (`suggest_names`); the owner reviews
// them in the browser. Every write is read back from the SERVER, never from
// the page.
//
//   | Test | What it proves |
//   |------|----------------|
//   | 1    | a suggestion sent while the page is open shows with no reload (the live `CATALOG` event refetches `NameSuggestions`); a field the owner had typed in keeps the text, and the AI line is marked New and describes the field; every proposal is a line with its source, and Use fills the field; Reject (`rejectNameSuggestions`), the Rejected list with the sender, Restore (`restoreNameSuggestions`); Approve of an AI text and "Approve all shown" with a template proposal, both through `applyNames` |
//   | 2    | plan PR M2c: on Milk's Info tab, the empty TW field (in the Other languages fold) lists the template proposal; a suggestion sent while the owner typed there arrives live, the field keeps the text and names the New cue, the AI option is marked New with its source; a pick fills the field and the page's own Save writes it |
//   | 3, 4 | axe, light and dark, at 390 px: the Info tab with the proposal dropdown open |
//   | 5, 6 | axe, light and dark, at 390 px: the Waiting view with both proposals as lines, the Rejected view (an AI suggestion and a template proposal, plan PR M2b) and the Delete forever confirm (`a11y.spec.ts` does not run in cloud) |
//   | 7    | plan PR M2b: a rejected template proposal, made in the browser, makes `suggest_names` skip the same text (`REJECTED_BEFORE`), and stays hidden after a reload; Delete forever (`deleteNameSuggestions`) removes a rejected AI suggestion, so the agent may send the text again |
//
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's
// `testIgnore`. Local mode has no server, so no stored suggestions.

const MEMBER = `${E2E_SECOND_USER_ID}-suggest-member`
const MEMBER_NAME = 'Bea Agent'

type Gql = ReturnType<typeof makeGql>
type Pair = { lang: string; value: string }

const CREATE_TOKEN = `mutation ($householdId: ID!) {
  createAccessToken(name: "E2E review", expiry: NEVER, householdId: $householdId) { plainToken }
}`
const SUGGESTIONS = `query ($state: NameSuggestionState) {
  nameSuggestions(state: $state) { id targetId lang text state }
}`
const NAMES = `query {
  items { id names { lang value } }
  vendors { id names { lang value } }
  recipes { id names { lang value } }
}`
const REJECTED_PROPOSALS = `query {
  rejectedNameProposals { id targetId lang text }
}`
const CREATE_TAG_TYPE = `mutation ($name: String!, $names: [LocalizedNameInput!]) {
  createTagType(name: $name, names: $names, color: "blue") { id }
}`

type Seeded = {
  household: string
  milk: string
  costco: string
  pancakes: string
}

/**
 * The owner's household: Milk and Costco with EN names only (the template
 * proposes 牛奶 and 好市多), Pancakes with an EN name only (no template
 * row). A member with no location role, and the member's token.
 */
async function seed(
  request: APIRequestContext,
): Promise<Seeded & { token: string }> {
  const owner = makeGql(request)
  const household = (
    await owner<{ household: { id: string } }>(`query { household { id } }`)
  ).household.id
  const milk = (
    await owner<{ createItem: { id: string } }>(
      `mutation { createItem(input: { name: "Milk" }) { id } }`,
    )
  ).createItem.id
  const costco = (
    await owner<{ createVendor: { id: string } }>(
      `mutation { createVendor(name: "Costco") { id } }`,
    )
  ).createVendor.id
  const pancakes = (
    await owner<{ createRecipe: { id: string } }>(
      `mutation { createRecipe(name: "Pancakes") { id } }`,
    )
  ).createRecipe.id
  // The member before their first request (else 409), with a known name
  await createCloudUser(request, MEMBER, MEMBER_NAME)
  await addHouseholdMember(request, {
    ownerUserId: E2E_USER_ID,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const token = (
    await makeGql(request, MEMBER)<{
      createAccessToken: { plainToken: string }
    }>(CREATE_TOKEN, { householdId: household })
  ).createAccessToken.plainToken
  return { household, milk, costco, pancakes, token }
}

async function suggestionsIn(gql: Gql, state: 'pending' | 'rejected') {
  return (
    await gql<{
      nameSuggestions: { targetId: string; lang: string; text: string }[]
    }>(SUGGESTIONS, { state })
  ).nameSuggestions
    .map((s) => `${s.targetId}:${s.lang}:${s.text}`)
    .sort()
}

async function namesOf(
  gql: Gql,
  kind: 'items' | 'vendors' | 'recipes',
  id: string,
) {
  const data = await gql<Record<string, { id: string; names: Pair[] }[]>>(NAMES)
  const row = data[kind]?.find((r) => r.id === id)
  return Object.fromEntries((row?.names ?? []).map((p) => [p.lang, p.value]))
}

test.beforeEach(async ({ page, request }) => {
  // The only cleanup of each test (E2E speed plan, decision D7)
  await cleanupCloudData(request, [E2E_USER_ID, MEMBER])
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
    localStorage.setItem('i18n-language', 'en')
  })
})

test('user can review AI name suggestions: a live one, reject, restore and approve', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000)
  // Given the owner's household, and the Missing names page open
  const s = await seed(request)
  const owner = makeGql(request)
  const socket = await routeLiveSocket(page)
  await page.goto('/settings/household/names')
  await expect(page.getByLabel('TW name of Milk', { exact: true })).toHaveValue(
    '牛奶',
  )
  await expect.poll(() => connects(page), { timeout: 15_000 }).toBe(1)
  await warmUpLiveSocket(socket, {
    key: HOUSEHOLD_EVENT_KEY,
    // Both names, so the warm-up adds no line to the page
    change: (attempt) =>
      owner(CREATE_TAG_TYPE, {
        name: `Warm-up ${attempt}`,
        names: [
          { lang: 'en', value: `Warm-up ${attempt}` },
          { lang: 'tw', value: `暖身 ${attempt}` },
        ],
      }),
    // Waits for the tag types the warm-up changed, not for
    // `NameSuggestions`: so a page that does not refetch the suggestions on
    // `CATALOG` fails below, on the missing suggestion, not here
    refetch: () => operationResponse(page, 'GetTagTypes', 10_000),
  })
  await markDocument(page)

  // And the owner has typed their own TW name for Pancakes (no proposal yet)
  const pancakesField = page.getByLabel('TW name of Pancakes', { exact: true })
  await expect(pancakesField).toHaveValue('')
  await pancakesField.fill('薄煎餅')

  // When the member's agent sends two suggestions through /mcp
  const sent = await callTool<{ added: number }>(
    request,
    s.token,
    'suggest_names',
    {
      suggestions: [
        { kind: 'item', targetId: s.milk, lang: 'tw', text: '鮮奶' },
        { kind: 'recipe', targetId: s.pancakes, lang: 'tw', text: '鬆餅' },
      ],
    },
  )
  expect(sent.added).toBe(2)

  // Then the open page shows them with no reload, as lines with their
  // source, next to the template proposal
  const milkField = page.getByLabel('TW name of Milk', { exact: true })
  await expect(milkField).toHaveValue('鮮奶')
  await expect(page.getByText(`AI: ${MEMBER_NAME}`).first()).toBeVisible()
  await expect(
    page.getByRole('button', {
      name: 'Use the template proposal for the TW name of Milk',
    }),
  ).toBeVisible()
  // And the Pancakes field keeps the typed text; the AI line is marked New
  // and describes the field
  await expect(pancakesField).toHaveValue('薄煎餅')
  await expect(pancakesField).toHaveAccessibleDescription(
    `Proposal: 鬆餅 · AI: ${MEMBER_NAME} New`,
  )
  await stillSameDocument(page)

  // When the owner uses the AI suggestion, it fills the field and the mark goes
  await page
    .getByRole('button', {
      name: 'Use the AI suggestion for the TW name of Pancakes',
    })
    .click()
  await expect(pancakesField).toHaveValue('鬆餅')
  await expect(page.getByText('New', { exact: true })).toHaveCount(0)

  // When the owner rejects the Pancakes suggestion
  await page
    .getByRole('button', {
      name: 'Reject the proposal for the TW name of Pancakes',
    })
    .click()

  // Then the server holds it as rejected
  await expect
    .poll(() => suggestionsIn(owner, 'rejected'))
    .toEqual([`${s.pancakes}:tw:鬆餅`])

  // When the owner opens the Rejected list
  await page.getByRole('button', { name: 'Rejected', exact: true }).click()

  // Then it shows the text and who sent it (no expiry: plan PR M1b keeps it)
  await expect(page.getByText('鬆餅', { exact: true })).toBeVisible()
  await expect(
    page.getByText(new RegExp(`Sent by ${MEMBER_NAME} · rejected on`)),
  ).toBeVisible()

  // When the owner restores it
  await page
    .getByRole('button', {
      name: 'Restore the suggestion for the TW name of Pancakes',
    })
    .click()

  // Then the server holds it as pending again, and Waiting shows it
  await expect
    .poll(() => suggestionsIn(owner, 'pending'))
    .toEqual([`${s.milk}:tw:鮮奶`, `${s.pancakes}:tw:鬆餅`].sort())
  await page.getByRole('button', { name: 'Waiting', exact: true }).click()
  await expect(
    page.getByLabel('TW name of Pancakes', { exact: true }),
  ).toHaveValue('鬆餅')

  // When the owner approves the AI text for Milk
  await page
    .getByRole('button', { name: 'Approve the TW name of Milk' })
    .click()

  // Then Milk holds both names, and its suggestion is gone from the server
  await expect
    .poll(() => namesOf(owner, 'items', s.milk))
    .toEqual({ en: 'Milk', tw: '鮮奶' })
  await expect
    .poll(() => suggestionsIn(owner, 'pending'))
    .toEqual([`${s.pancakes}:tw:鬆餅`])

  // When the owner approves all shown: the AI text for Pancakes and the
  // template proposal for Costco
  await expect(
    page.getByLabel('TW name of Costco', { exact: true }),
  ).toHaveValue('好市多')
  await page.getByRole('button', { name: 'Approve all shown' }).click()

  // Then both are written, and no suggestion waits any more
  await expect
    .poll(() => namesOf(owner, 'recipes', s.pancakes))
    .toEqual({ en: 'Pancakes', tw: '鬆餅' })
  await expect
    .poll(() => namesOf(owner, 'vendors', s.costco))
    .toEqual({ en: 'Costco', tw: '好市多' })
  await expect.poll(() => suggestionsIn(owner, 'pending')).toEqual([])
  await expect(page.getByText('Saved 2 names.')).toBeVisible()
})

test('user can pick an AI suggestion from the dropdown on an item Info tab, and sees New on one that arrives while typing', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000)
  // Given Milk with no TW name, and its Info tab open (plan PR M2c)
  const s = await seed(request)
  const owner = makeGql(request)
  const socket = await routeLiveSocket(page)
  await page.goto(`/items/${s.milk}`)
  await page.getByText('Other languages').first().click()
  const tw = page.getByRole('combobox', {
    name: 'Name (Traditional Chinese)',
  })
  await expect(tw).toHaveValue('')
  await expect.poll(() => connects(page), { timeout: 15_000 }).toBe(1)
  await warmUpLiveSocket(socket, {
    key: HOUSEHOLD_EVENT_KEY,
    change: (attempt) =>
      owner(CREATE_TAG_TYPE, {
        name: `Warm-up ${attempt}`,
        names: [
          { lang: 'en', value: `Warm-up ${attempt}` },
          { lang: 'tw', value: `暖身 ${attempt}` },
        ],
      }),
    refetch: () => operationResponse(page, 'NameSuggestions', 10_000),
  })
  await markDocument(page)

  // And the owner has typed in the empty TW field (only the template
  // proposal is there yet)
  await tw.fill('奶')
  await expect(page.getByRole('option', { name: /牛奶/ })).toHaveText(
    '牛奶 Template',
  )

  // When the member's agent sends a TW name for Milk
  const sent = await callTool<{ added: number }>(
    request,
    s.token,
    'suggest_names',
    {
      suggestions: [
        { kind: 'item', targetId: s.milk, lang: 'tw', text: '鮮奶' },
      ],
    },
  )
  expect(sent.added).toBe(1)

  // Then, with no reload, the field keeps the typed text and names the cue
  await expect(tw).toHaveAccessibleDescription(
    'New A new AI suggestion arrived. Open the list to see it.',
  )
  await expect(tw).toHaveValue('奶')
  await stillSameDocument(page)

  // And the AI option is marked New, with its source
  await tw.press('ArrowDown')
  const ai = page.getByRole('option', { name: /鮮奶/ })
  await expect(ai).toHaveText(`鮮奶 AI: ${MEMBER_NAME} New`)

  // When the owner picks it and saves with the page's own Save
  await ai.click()
  await expect(tw).toHaveValue('鮮奶')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  // Then Milk holds both names on the server
  await expect
    .poll(() => namesOf(owner, 'items', s.milk))
    .toEqual({ en: 'Milk', tw: '鮮奶' })
  // And the save went through applyNames, as Approve does (owner decision
  // 2026-12-13): it recorded NAMES_FILLED for one name
  await expect
    .poll(async () =>
      (
        await owner<{ householdActivity: { action: string; count: number }[] }>(
          'query { householdActivity(first: 20) { action count } }',
        )
      ).householdActivity.filter((row) => row.action === 'NAMES_FILLED'),
    )
    .toEqual([{ action: 'NAMES_FILLED', count: 1 }])
  // And it DELETED the pending suggestion. The server only hides a pending
  // row whose language is filled, so empty the TW name again: a row left
  // behind would be listed as waiting once more
  await owner(
    `mutation ($id: ID!) { updateItem(id: $id, input: { names: [{ lang: "en", value: "Milk" }] }) { id } }`,
    { id: s.milk },
  )
  await expect
    .poll(() => namesOf(owner, 'items', s.milk))
    .toEqual({ en: 'Milk' })
  expect(await suggestionsIn(owner, 'pending')).toEqual([])
})

for (const dark of [false, true]) {
  test(`the item Info tab with the name proposals open has no accessibility violations (${dark ? 'dark' : 'light'})`, async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000)
    const s = await seed(request)
    await callTool(request, s.token, 'suggest_names', {
      suggestions: [
        { kind: 'item', targetId: s.milk, lang: 'tw', text: '鮮奶' },
      ],
    })
    if (dark) {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/items/${s.milk}`)
    await expectTheme(page, dark)
    await page.getByText('Other languages').first().click()
    await page
      .getByRole('combobox', { name: 'Name (Traditional Chinese)' })
      .click()
    await expect(page.getByRole('option', { name: /鮮奶/ })).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

test('user rejects a template proposal for good, and deletes a rejected AI suggestion forever (plan PR M2b)', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000)
  // Given the agent sent 鬆餅 for Pancakes, and the owner rejected it before
  const s = await seed(request)
  const owner = makeGql(request)
  await callTool(request, s.token, 'suggest_names', {
    suggestions: [
      { kind: 'recipe', targetId: s.pancakes, lang: 'tw', text: '鬆餅' },
    ],
  })
  const [pancakes] = (
    await owner<{ nameSuggestions: { id: string; targetId: string }[] }>(
      SUGGESTIONS,
      { state: 'pending' },
    )
  ).nameSuggestions
  if (!pancakes) throw new Error('the Pancakes suggestion was not stored')
  await owner(`mutation ($ids: [ID!]!) { rejectNameSuggestions(ids: $ids) }`, {
    ids: [pancakes.id],
  })

  // When the owner rejects Costco's template proposal on the page
  await page.goto('/settings/household/names')
  const costco = page.getByLabel('TW name of Costco', { exact: true })
  await expect(costco).toHaveValue('好市多')
  await page
    .getByRole('button', {
      name: 'Reject the proposal for the TW name of Costco',
    })
    .click()

  // Then the server stores the rejection (no AI row was involved)
  const rejections = () =>
    owner<{
      rejectedNameProposals: { targetId: string; lang: string; text: string }[]
    }>(REJECTED_PROPOSALS).then((d) =>
      d.rejectedNameProposals.map((r) => `${r.targetId}:${r.lang}:${r.text}`),
    )
  await expect.poll(rejections).toEqual([`${s.costco}:tw:好市多`])

  // And the agent's same text is skipped as rejected before
  const again = await callTool<{
    added: number
    skipped: { index: number; reason: string }[]
  }>(request, s.token, 'suggest_names', {
    suggestions: [
      { kind: 'vendor', targetId: s.costco, lang: 'tw', text: '好市多' },
    ],
  })
  expect(again.skipped).toEqual([{ index: 0, reason: 'REJECTED_BEFORE' }])

  // And after a reload the proposal is still gone (Milk's still shows)
  await page.reload()
  await expect(page.getByLabel('TW name of Milk', { exact: true })).toHaveValue(
    '牛奶',
  )
  await expect(costco).toHaveValue('')

  // When the owner opens Rejected, both kinds are listed
  await page.getByRole('button', { name: 'Rejected', exact: true }).click()
  await expect(page.getByText(/From the template · rejected by/)).toBeVisible()
  await expect(page.getByText('鬆餅', { exact: true })).toBeVisible()

  // When the owner deletes the AI suggestion forever, after the confirm
  await page
    .getByRole('button', {
      name: 'Delete the suggestion for the TW name of Pancakes forever',
    })
    .click()
  const dialog = page.getByRole('alertdialog')
  await expect(
    dialog.getByText('Delete this suggestion forever?'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete forever' }).click()

  // Then the server holds no rejected suggestion, and the line is gone
  await expect.poll(() => suggestionsIn(owner, 'rejected')).toEqual([])
  await expect(page.getByText('The suggestion was deleted.')).toBeVisible()
  await expect(page.getByText('鬆餅', { exact: true })).toHaveCount(0)
  // And nothing remembers the text: the agent may send it again
  const resent = await callTool<{ added: number }>(
    request,
    s.token,
    'suggest_names',
    {
      suggestions: [
        { kind: 'recipe', targetId: s.pancakes, lang: 'tw', text: '鬆餅' },
      ],
    },
  )
  expect(resent.added).toBe(1)

  // When the owner restores the template proposal
  await page
    .getByRole('button', {
      name: 'Restore the template proposal for the TW name of Costco',
    })
    .click()

  // Then the server holds no rejection, and Waiting proposes it again
  await expect.poll(rejections).toEqual([])
  await page.getByRole('button', { name: 'Waiting', exact: true }).click()
  await expect(costco).toHaveValue('好市多')
})

for (const dark of [false, true]) {
  test(`the review page has no accessibility violations (${dark ? 'dark' : 'light'})`, async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000)
    // Given one AI suggestion next to a template proposal, and one rejected
    const s = await seed(request)
    await callTool(request, s.token, 'suggest_names', {
      suggestions: [
        { kind: 'item', targetId: s.milk, lang: 'tw', text: '鮮奶' },
        { kind: 'recipe', targetId: s.pancakes, lang: 'tw', text: '鬆餅' },
      ],
    })
    const owner = makeGql(request)
    const [pancakes] = (
      await owner<{ nameSuggestions: { id: string; targetId: string }[] }>(
        SUGGESTIONS,
        {
          state: 'pending',
        },
      )
    ).nameSuggestions.filter((row) => row.targetId === s.pancakes)
    if (!pancakes) throw new Error('the Pancakes suggestion was not stored')
    await owner(
      `mutation ($ids: [ID!]!) { rejectNameSuggestions(ids: $ids) }`,
      {
        ids: [pancakes.id],
      },
    )
    // And a rejected template proposal (plan PR M2b)
    await owner(
      `mutation ($p: [NameProposalInput!]!) { rejectNameProposals(proposals: $p) }`,
      {
        p: [
          {
            kind: 'vendor',
            targetId: s.costco,
            field: 'names',
            lang: 'tw',
            text: '好市多',
          },
        ],
      },
    )
    if (dark) {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await page.setViewportSize({ width: 390, height: 844 })

    // When the owner opens the page
    await page.goto('/settings/household/names')
    await expectTheme(page, dark)

    // Then the Waiting view, with both proposals as lines, passes
    await expect(
      page.getByRole('button', {
        name: 'Use the template proposal for the TW name of Milk',
      }),
    ).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    // And so does the Rejected view
    await page.getByRole('button', { name: 'Rejected', exact: true }).click()
    await expect(
      page.getByRole('button', {
        name: 'Restore the suggestion for the TW name of Pancakes',
      }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', {
        name: 'Restore the template proposal for the TW name of Costco',
      }),
    ).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)

    // And so does the Delete forever confirm
    await page
      .getByRole('button', {
        name: 'Delete the suggestion for the TW name of Pancakes forever',
      })
      .click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await checkDialogA11y(page, '[role="alertdialog"]')
  })
}

async function expectTheme(page: Page, dark: boolean) {
  const html = page.locator('html')
  if (dark) await expect(html).toHaveClass(/(^|\s)dark(\s|$)/)
  else await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/)
}
