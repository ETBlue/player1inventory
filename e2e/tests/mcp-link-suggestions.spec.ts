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
import { newUserContext } from '../helpers/userContext'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The review of AI link suggestions on the "Suggested links" page (vendor
// links plan PR V2b, design 4.7), on real Postgres. A household member's
// agent sends suggestions through `/mcp` (`suggest_links`); the owner
// reviews them in the browser. Every write is read back from the SERVER,
// never from the page.
//
//   | Test | What it proves |
//   |------|----------------|
//   | 1    | a suggestion sent while the page is open shows with no reload (the live `CATALOG` event refetches `LinkSuggestions`), with the host in bold and the full address; Add puts the link at the END of the vendor's links (`acceptLinkSuggestions`); Reject, the Rejected list, Restore, and Delete forever, each read back from the server |
//   | 2    | the vendor Info tab line counts that vendor's waiting links and opens the page for that vendor; a household `member` sees the page read only |
//   | 3, 4 | axe, light and dark, at 390 px: Waiting, Rejected and the Delete forever confirm (`a11y.spec.ts` does not run in cloud) |
//
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's
// `testIgnore`. Local mode has no server, so no suggestions.

const MEMBER = `${E2E_SECOND_USER_ID}-link-review-member`
const MEMBER_NAME = 'Bea Agent'

type Gql = ReturnType<typeof makeGql>
type Link = { url: string; kind: string; title: string | null }

const CREATE_TOKEN = `mutation ($householdId: ID!) {
  createAccessToken(name: "E2E link review", expiry: NEVER, householdId: $householdId) { plainToken }
}`
const CREATE_VENDOR = `mutation ($name: String!, $links: [LinkInput!]) { createVendor(name: $name, links: $links) { id } }`
const VENDOR_LINKS = `query { vendors { id links { url kind title } } }`
const SUGGESTIONS = `query ($state: LinkSuggestionState!) {
  linkSuggestions(state: $state) { id url }
}`

const SITE = { url: 'https://freshmart.example/', kind: 'website' }
const SHOP = 'https://shop.freshmart.example/stores/42'
const MAP = 'https://maps.app.goo.gl/freshMart1'
const CORNER_MAP = 'https://maps.app.goo.gl/cornerShop1'

type Seeded = { fresh: string; corner: string; token: string }

/**
 * The owner's household: Fresh Mart (one website link) and Corner Shop (no
 * links). A member with no location role, and the member's token.
 */
async function seed(request: APIRequestContext): Promise<Seeded> {
  const owner = makeGql(request)
  const household = (
    await owner<{ household: { id: string } }>(`query { household { id } }`)
  ).household.id
  const fresh = (
    await owner<{ createVendor: { id: string } }>(CREATE_VENDOR, {
      name: 'Fresh Mart',
      links: [SITE],
    })
  ).createVendor.id
  const corner = (
    await owner<{ createVendor: { id: string } }>(CREATE_VENDOR, {
      name: 'Corner Shop',
    })
  ).createVendor.id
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
  return { fresh, corner, token }
}

async function suggest(
  request: APIRequestContext,
  token: string,
  entries: { vendorId: string; url: string; kind: string; title?: string }[],
) {
  return callTool<{ added: number }>(request, token, 'suggest_links', {
    entries,
  })
}

async function linksOf(gql: Gql, vendorId: string): Promise<Link[]> {
  const { vendors } = await gql<{
    vendors: { id: string; links: Link[] }[]
  }>(VENDOR_LINKS)
  return vendors.find((v) => v.id === vendorId)?.links ?? []
}

async function urlsIn(gql: Gql, state: 'pending' | 'rejected') {
  return (
    await gql<{ linkSuggestions: { url: string }[] }>(SUGGESTIONS, { state })
  ).linkSuggestions
    .map((row) => row.url)
    .sort()
}

test.beforeEach(async ({ page, request }) => {
  // The only cleanup of each test (E2E speed plan, decision D7)
  await cleanupCloudData(request, [E2E_USER_ID, MEMBER])
  await page.addInitScript(() => {
    localStorage.setItem('e2e-skip-onboarding', 'true')
    localStorage.setItem('i18n-language', 'en')
  })
})

test('user can review AI link suggestions: a live one, add, reject, restore and delete forever', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000)
  // Given the owner's household, and the Suggested links page open, empty
  const s = await seed(request)
  const owner = makeGql(request)
  const socket = await routeLiveSocket(page)
  await page.goto('/settings/household/link-suggestions')
  await expect(page.getByText('No suggested links')).toBeVisible()
  await expect.poll(() => connects(page), { timeout: 15_000 }).toBe(1)
  await warmUpLiveSocket(socket, {
    key: HOUSEHOLD_EVENT_KEY,
    // A new vendor with no suggestion adds nothing to the page
    change: (attempt) => owner(CREATE_VENDOR, { name: `Warm-up ${attempt}` }),
    // Waits for the vendors, not for `LinkSuggestions`: so a page that does
    // not refetch the suggestions on `CATALOG` fails below
    refetch: () => operationResponse(page, 'GetVendors', 10_000),
  })
  await markDocument(page)

  // When the member's agent sends two links for Fresh Mart through /mcp
  const sent = await suggest(request, s.token, [
    {
      vendorId: s.fresh,
      url: SHOP,
      kind: 'online-shop',
      title: 'Fresh Mart online shop',
    },
    { vendorId: s.fresh, url: MAP, kind: 'map' },
  ])
  expect(sent.added).toBe(2)

  // Then the open page shows them with no reload: the AI title marked, the
  // host in bold, and the full address
  const group = page.getByRole('region', { name: 'Fresh Mart (2)' })
  await expect(group).toBeVisible()
  await expect(group.getByText('Fresh Mart online shop')).toBeVisible()
  await expect(
    group.getByText('(Title written by the AI)', { exact: true }),
  ).toBeVisible()
  await expect(
    group.locator('strong', { hasText: 'shop.freshmart.example' }),
  ).toBeVisible()
  await expect(group.getByText(SHOP, { exact: true })).toBeVisible()
  await expect(group.getByText(`Sent by ${MEMBER_NAME}`).first()).toBeVisible()
  await stillSameDocument(page)

  // When the owner adds the online shop
  await page
    .getByRole('button', {
      name: 'Add the link to shop.freshmart.example to Fresh Mart',
    })
    .click()

  // Then Fresh Mart has it AFTER its own link, with the AI title
  await expect
    .poll(() => linksOf(owner, s.fresh))
    .toEqual([
      { ...SITE, title: null },
      { url: SHOP, kind: 'online-shop', title: 'Fresh Mart online shop' },
    ])
  await expect.poll(() => urlsIn(owner, 'pending')).toEqual([MAP])
  await expect(page.getByText('Added 1 link.')).toBeVisible()

  // When the owner rejects the map link
  await page
    .getByRole('button', {
      name: 'Reject the link to maps.app.goo.gl for Fresh Mart',
    })
    .click()

  // Then the server holds it as rejected, and Waiting is empty
  await expect.poll(() => urlsIn(owner, 'rejected')).toEqual([MAP])
  await expect(page.getByText('No suggested links')).toBeVisible()

  // When the owner opens Rejected and restores it
  await page.getByRole('button', { name: 'Rejected', exact: true }).click()
  await expect(page.getByText(MAP, { exact: true })).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Restore the link to maps.app.goo.gl for Fresh Mart',
    })
    .click()

  // Then it waits again
  await expect.poll(() => urlsIn(owner, 'pending')).toEqual([MAP])
  await expect(
    page.getByText('The suggestion is back in Waiting.'),
  ).toBeVisible()

  // When the owner rejects it again, then deletes it forever
  await page.getByRole('button', { name: 'Waiting', exact: true }).click()
  await page
    .getByRole('button', {
      name: 'Reject the link to maps.app.goo.gl for Fresh Mart',
    })
    .click()
  await expect.poll(() => urlsIn(owner, 'rejected')).toEqual([MAP])
  await page.getByRole('button', { name: 'Rejected', exact: true }).click()
  await page
    .getByRole('button', {
      name: 'Delete the link to maps.app.goo.gl for Fresh Mart forever',
    })
    .click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete forever' })
    .click()

  // Then the server holds no suggestion at all, and the link was not added
  await expect.poll(() => urlsIn(owner, 'rejected')).toEqual([])
  expect(await urlsIn(owner, 'pending')).toEqual([])
  expect((await linksOf(owner, s.fresh)).map((l) => l.url)).toEqual([
    SITE.url,
    SHOP,
  ])
  await expect(page.getByText('No rejected links')).toBeVisible()
})

test('user can open the page for one store from its Info tab, and a member sees it read only', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(90_000)
  // Given one waiting link for each store
  const s = await seed(request)
  await suggest(request, s.token, [
    { vendorId: s.fresh, url: MAP, kind: 'map' },
    { vendorId: s.corner, url: CORNER_MAP, kind: 'map' },
  ])

  // When the owner opens Fresh Mart's Info tab
  await page.goto(`/settings/household/vendors/${s.fresh}`)

  // Then a line counts only Fresh Mart's waiting link
  await expect(
    page.getByText('1 suggested link waits for review.'),
  ).toBeVisible()

  // When the owner follows it
  await page.getByRole('link', { name: 'Review' }).click()

  // Then the page shows only Fresh Mart
  await expect(page).toHaveURL(
    new RegExp(`/settings/household/link-suggestions\\?vendor=${s.fresh}$`),
  )
  await expect(
    page.getByRole('region', { name: 'Fresh Mart (1)' }),
  ).toBeVisible()
  await expect(page.getByText('Only the links for Fresh Mart.')).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Corner Shop (1)' }),
  ).toHaveCount(0)

  // When the member opens the page
  const context = await newUserContext(browser, MEMBER, [
    { name: 'i18n-language', value: 'en' },
  ])
  try {
    const member = await context.newPage()
    await member.goto('/settings/household/link-suggestions')

    // Then both stores show, with the note and no buttons that write
    await expect(
      member.getByRole('region', { name: 'Corner Shop (1)' }),
    ).toBeVisible()
    await expect(
      member.getByText(
        'Only a household owner or manager can add or change these.',
      ),
    ).toBeVisible()
    await expect(member.getByRole('button', { name: /^Add/ })).toHaveCount(0)
    await expect(
      member.getByRole('button', { name: /^Reject the link/ }),
    ).toHaveCount(0)
  } finally {
    await context.close()
  }
})

for (const dark of [false, true]) {
  test(`the Suggested links page has no accessibility violations (${dark ? 'dark' : 'light'})`, async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000)
    // Given one waiting link and one rejected link
    const s = await seed(request)
    await suggest(request, s.token, [
      {
        vendorId: s.fresh,
        url: SHOP,
        kind: 'online-shop',
        title: 'Fresh Mart online shop',
      },
      { vendorId: s.corner, url: CORNER_MAP, kind: 'map' },
    ])
    const owner = makeGql(request)
    const corner = (
      await owner<{ linkSuggestions: { id: string; url: string }[] }>(
        SUGGESTIONS,
        { state: 'pending' },
      )
    ).linkSuggestions.find((row) => row.url === CORNER_MAP)
    if (!corner) throw new Error('the Corner Shop suggestion was not stored')
    await owner(
      `mutation ($ids: [ID!]!) { rejectLinkSuggestions(ids: $ids) }`,
      {
        ids: [corner.id],
      },
    )
    if (dark) {
      await page.addInitScript(() =>
        localStorage.setItem('theme-preference', 'dark'),
      )
    }
    await page.setViewportSize({ width: 390, height: 844 })

    // When the owner opens the page
    await page.goto('/settings/household/link-suggestions')
    await expectTheme(page, dark)

    // Then the Waiting view passes
    await expect(
      page.getByRole('button', {
        name: 'Add the link to shop.freshmart.example to Fresh Mart',
      }),
    ).toBeVisible()
    await injectAxe(page)
    await checkA11y(page, undefined, AXE_OPTIONS)

    // And so does the Rejected view
    await page.getByRole('button', { name: 'Rejected', exact: true }).click()
    await expect(
      page.getByRole('button', {
        name: 'Restore the link to maps.app.goo.gl for Corner Shop',
      }),
    ).toBeVisible()
    await checkA11y(page, undefined, AXE_OPTIONS)

    // And so does the Delete forever confirm
    await page
      .getByRole('button', {
        name: 'Delete the link to maps.app.goo.gl for Corner Shop forever',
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
