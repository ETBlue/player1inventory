import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test'
import { checkA11y, injectAxe } from 'axe-playwright'
import { E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { AXE_OPTIONS } from '../helpers/axe'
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
//   | 1    | a suggestion sent while the page is open shows with no reload (the live `CATALOG` event refetches `NameSuggestions`); a field the owner had typed in keeps the text and shows a New cue; the list under the field names each source, and a pick fills the field; Reject (`rejectNameSuggestions`), the Rejected list with the sender, Restore (`restoreNameSuggestions`); Approve of an AI text and "Approve all shown" with a template proposal, both through `applyNames` |
//   | 2, 3 | axe, light and dark, at 390 px: the Waiting view (with the list of proposals closed and open) and the Rejected view (`a11y.spec.ts` does not run in cloud) |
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

  // Then the open page shows them with no reload; the line under the field
  // names the source of its text
  const milkField = page.getByLabel('TW name of Milk', { exact: true })
  await expect(milkField).toHaveValue('鮮奶')
  await expect(milkField).toHaveAccessibleDescription(`AI: ${MEMBER_NAME}`)
  // And the Pancakes field keeps the typed text, with a New cue
  await expect(pancakesField).toHaveAccessibleDescription(
    'New A new AI suggestion arrived. Open the list to see it.',
  )
  await expect(pancakesField).toHaveValue('薄煎餅')
  await stillSameDocument(page)

  // When the owner opens Milk's list, both proposals show with their source
  await milkField.click()
  const milkList = page.getByRole('listbox', {
    name: 'Proposals for the TW name of Milk',
  })
  await expect(milkList.getByRole('option')).toHaveText([
    `鮮奶 AI: ${MEMBER_NAME}`,
    '牛奶 Template',
  ])

  // When the owner opens Pancakes' list, the AI option is marked New, and a
  // pick puts it in the field
  await pancakesField.click()
  const aiOption = page
    .getByRole('listbox', { name: 'Proposals for the TW name of Pancakes' })
    .getByRole('option', { name: /鬆餅/ })
  await expect(aiOption).toHaveText(`鬆餅 AI: ${MEMBER_NAME} New`)
  await aiOption.click()
  await expect(pancakesField).toHaveValue('鬆餅')
  await expect(pancakesField).toHaveAccessibleDescription(`AI: ${MEMBER_NAME}`)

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
    if (dark) {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await page.setViewportSize({ width: 390, height: 844 })

    // When the owner opens the page
    await page.goto('/settings/household/names')
    await expectTheme(page, dark)

    // Then the Waiting view passes, also with Milk's list of proposals open
    const milkField = page.getByLabel('TW name of Milk', { exact: true })
    await expect(milkField).toHaveValue('鮮奶')
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)
    await milkField.click()
    await expect(
      page.getByRole('listbox', { name: 'Proposals for the TW name of Milk' }),
    ).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)

    // And so does the Rejected view
    await page.getByRole('button', { name: 'Rejected', exact: true }).click()
    await expect(
      page.getByRole('button', {
        name: 'Restore the suggestion for the TW name of Pancakes',
      }),
    ).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)
  })
}

async function expectTheme(page: Page, dark: boolean) {
  const html = page.locator('html')
  if (dark) await expect(html).toHaveClass(/(^|\s)dark(\s|$)/)
  else await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/)
}
