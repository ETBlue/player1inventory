import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { callTool, mcpCall } from '../helpers/mcpClient'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Link suggestions on real Postgres (vendor links plan PR V1b; design
// docs/global/catalog-templates/2026-12-17-vendor-links-design.md, section
// 4). The server unit tests run against hand-written fakes; the unique key
// (vendorId, urlKey), the cascade from a vendor, the row lock and every
// field are real only here.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `list_vendors` gives the links; `suggest_links` from a household `member`'s token, with its skip reasons and a replace; every field of `linkSuggestions` read back; accept (append, ALREADY_LINKED, LINKS_ADDED); a `member` refused |
//   | 2    | reject, the Rejected list, `suggest_links` skipping a rejected address, restore, delete forever (rejected only); `updateVendor` finishing a waiting suggestion |
//   | 3    | another household's vendor id refuses `suggest_links`; another household's suggestion id is NOT_FOUND on accept; deleting a vendor takes its suggestions (the ON DELETE CASCADE) |
//
// No browser: the review page comes in plan PR V2b. Cloud only: it is in
// `CLOUD_SPECS` and in the `local` project's `testIgnore`.

const OWNER = `${E2E_SECOND_USER_ID}-links-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-links-member`
const OTTO = `${E2E_SECOND_USER_ID}-links-otto`
const ALL_USERS = [MEMBER, OWNER, OTTO]

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }
type Link = { url: string; kind: string; title?: string | null }

const HOUSEHOLD = `query { household { id } }`
const CREATE_VENDOR = `mutation ($name: String!, $links: [LinkInput!]) { createVendor(name: $name, links: $links) { id } }`
const UPDATE_VENDOR = `mutation ($id: ID!, $links: [LinkInput!]) { updateVendor(id: $id, links: $links) { id } }`
const VENDOR_LINKS = `query { vendors { id links { url kind title } } }`
const CREATE_TOKEN = `mutation ($householdId: ID!) {
  createAccessToken(name: "E2E links", expiry: NEVER, householdId: $householdId) { plainToken }
}`
const SUGGESTIONS = `query ($state: LinkSuggestionState!) {
  linkSuggestions(state: $state) {
    id vendorId url kind title state createdAt rejectedAt
    suggestedBy { userId displayName deleted }
  }
}`
const ACCEPT = `mutation ($ids: [ID!]!) { acceptLinkSuggestions(ids: $ids) { added skipped { id reason } } }`
const REJECT = `mutation ($ids: [ID!]!) { rejectLinkSuggestions(ids: $ids) }`
const RESTORE = `mutation ($ids: [ID!]!) { restoreLinkSuggestions(ids: $ids) }`
const DELETE = `mutation ($ids: [ID!]!) { deleteLinkSuggestions(ids: $ids) }`

type Suggestion = {
  id: string
  vendorId: string
  url: string
  kind: string
  title: string | null
  state: string
  createdAt: string
  rejectedAt: string | null
  suggestedBy: { userId: string; displayName: string; deleted: boolean } | null
}
type Answer = {
  added: number
  replaced: number
  skipped: { index: number; reason: string }[]
}

const SITE = { url: 'https://www.pxmart.com.tw/', kind: 'website' }
const MAP = 'https://maps.app.goo.gl/px1'
const SHOP = 'https://shop.pxmart.com.tw/'

async function token(gql: Gql, householdId: string): Promise<string> {
  return (
    await gql<{ createAccessToken: { plainToken: string } }>(CREATE_TOKEN, {
      householdId,
    })
  ).createAccessToken.plainToken
}

/** A household with the vendor PX Mart (one website link), and a member's token. */
async function seed(request: Parameters<typeof makeGql>[0]) {
  const owner = makeGql(request, OWNER)
  const household = (await owner<{ household: Row }>(HOUSEHOLD)).household.id
  const px = (
    await owner<{ createVendor: Row }>(CREATE_VENDOR, {
      name: 'PX Mart',
      links: [SITE],
    })
  ).createVendor.id
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const member = makeGql(request, MEMBER)
  const memberToken = await token(member, household)
  return { owner, member, household, px, memberToken }
}

async function linksOf(gql: Gql, vendorId: string): Promise<Link[]> {
  const { vendors } = await gql<{ vendors: (Row & { links: Link[] })[] }>(
    VENDOR_LINKS,
  )
  return vendors.find((v) => v.id === vendorId)?.links ?? []
}

async function listed(gql: Gql, state: 'pending' | 'rejected') {
  return (await gql<{ linkSuggestions: Suggestion[] }>(SUGGESTIONS, { state }))
    .linkSuggestions
}

test.beforeEach(async ({ request }) => {
  await cleanupCloudData(request, ALL_USERS)
})

test('user can send link suggestions through the MCP endpoint with a member token, and a manager adds them to the vendor', async ({
  request,
}) => {
  // Given a household with PX Mart and a member's agent
  const { owner, member, px, memberToken } = await seed(request)

  // When the agent reads the vendors
  const vendors = await callTool<{
    vendors: { id: string; links: Link[] }[]
  }>(request, memberToken, 'list_vendors')
  // Then it sees the link PX Mart has
  expect(vendors.vendors.find((v) => v.id === px)?.links).toEqual([SITE])

  // When it sends suggestions, some of them broken
  const answer = await callTool<Answer>(request, memberToken, 'suggest_links', {
    entries: [
      { vendorId: px, url: `  ${MAP}  `, kind: 'map', title: 'Main St.' },
      { vendorId: px, url: SHOP, kind: 'website' },
      { vendorId: px, url: 'http://insecure.example.com/', kind: 'website' },
      { vendorId: px, url: 'https://x.example.com/', kind: 'wikidata' },
      { vendorId: px, url: 'https://WWW.PXMART.COM.TW/', kind: 'website' },
      {
        vendorId: px,
        url: 'https://t.example.com/',
        kind: 'website',
        title: 'x'.repeat(101),
      },
      {
        vendorId: 'no-such-vendor',
        url: 'https://y.example.com/',
        kind: 'website',
      },
    ],
  })
  // Then two are added and each other one is skipped with its reason
  expect(answer).toEqual({
    added: 2,
    replaced: 0,
    skipped: [
      { index: 2, reason: 'URL_INVALID' },
      { index: 3, reason: 'KIND_INVALID' },
      { index: 4, reason: 'ALREADY_LINKED' },
      { index: 5, reason: 'TITLE_TOO_LONG' },
      { index: 6, reason: 'TARGET_NOT_FOUND' },
    ],
  })

  // When it sends the shop address again with the right kind
  const again = await callTool<Answer>(request, memberToken, 'suggest_links', {
    entries: [
      { vendorId: px, url: SHOP, kind: 'online-shop', title: 'Online shop' },
    ],
  })
  // Then the waiting suggestion is replaced, not added
  expect(again).toEqual({ added: 0, replaced: 1, skipped: [] })

  // And a member reads every field back
  const waiting = await listed(member, 'pending')
  expect(waiting).toEqual([
    {
      id: expect.any(String),
      vendorId: px,
      url: MAP,
      kind: 'map',
      title: 'Main St.',
      state: 'pending',
      createdAt: expect.any(String),
      rejectedAt: null,
      suggestedBy: {
        userId: MEMBER,
        displayName: expect.any(String),
        deleted: false,
      },
    },
    expect.objectContaining({
      vendorId: px,
      url: SHOP,
      kind: 'online-shop',
      title: 'Online shop',
    }),
  ])
  // And the vendor itself is unchanged: a suggestion is not a link
  expect(await linksOf(owner, px)).toEqual([{ ...SITE, title: null }])

  // When the member tries to accept: refused
  const ids = waiting.map((r) => r.id)
  await expect(member(ACCEPT, { ids })).rejects.toThrow(/FORBIDDEN|Forbidden/)

  // When the owner (a manager or more) accepts both
  const accepted = await owner<{
    acceptLinkSuggestions: {
      added: number
      skipped: { id: string; reason: string }[]
    }
  }>(ACCEPT, { ids })
  // Then both links go to the END of PX Mart's links, oldest first
  expect(accepted.acceptLinkSuggestions).toEqual({ added: 2, skipped: [] })
  expect(await linksOf(owner, px)).toEqual([
    { ...SITE, title: null },
    { url: MAP, kind: 'map', title: 'Main St.' },
    { url: SHOP, kind: 'online-shop', title: 'Online shop' },
  ])
  // And the suggestions are gone
  expect(await listed(owner, 'pending')).toEqual([])
  // And one LINKS_ADDED activity row with the count
  const { householdActivity } = await owner<{
    householdActivity: { action: string; count: number | null }[]
  }>(`query { householdActivity { action count } }`)
  expect(householdActivity.filter((a) => a.action === 'LINKS_ADDED')).toEqual([
    { action: 'LINKS_ADDED', count: 2 },
  ])

  // When the agent sends an address PX Mart has now
  const linked = await callTool<Answer>(request, memberToken, 'suggest_links', {
    entries: [{ vendorId: px, url: MAP, kind: 'map' }],
  })
  // Then it is skipped
  expect(linked.skipped).toEqual([{ index: 0, reason: 'ALREADY_LINKED' }])
})

test('user can reject, restore and delete a link suggestion forever, and the agent skips a rejected address', async ({
  request,
}) => {
  // Given two waiting suggestions for PX Mart
  const { owner, member, px, memberToken } = await seed(request)
  await callTool(request, memberToken, 'suggest_links', {
    entries: [
      { vendorId: px, url: MAP, kind: 'map' },
      { vendorId: px, url: SHOP, kind: 'online-shop' },
    ],
  })
  const [mapRow, shopRow] = await listed(owner, 'pending')
  if (!mapRow || !shopRow) throw new Error('suggestions not stored')

  // When the owner rejects the map suggestion
  expect(
    (
      await owner<{ rejectLinkSuggestions: number }>(REJECT, {
        ids: [mapRow.id],
      })
    ).rejectLinkSuggestions,
  ).toBe(1)
  // Then it is in the Rejected list, with the time
  const rejected = await listed(member, 'rejected')
  expect(rejected).toEqual([
    expect.objectContaining({
      id: mapRow.id,
      state: 'rejected',
      rejectedAt: expect.any(String),
    }),
  ])

  // When the agent sends the rejected address again
  const resent = await callTool<Answer>(request, memberToken, 'suggest_links', {
    entries: [{ vendorId: px, url: MAP, kind: 'map', title: 'Again' }],
  })
  // Then it is skipped, and the rejected row is unchanged
  expect(resent).toEqual({
    added: 0,
    replaced: 0,
    skipped: [{ index: 0, reason: 'REJECTED_BEFORE' }],
  })
  expect((await listed(owner, 'rejected'))[0]?.title).toBeNull()

  // When a member tries to restore or delete: refused
  await expect(member(RESTORE, { ids: [mapRow.id] })).rejects.toThrow(
    /FORBIDDEN|Forbidden/,
  )
  await expect(member(DELETE, { ids: [mapRow.id] })).rejects.toThrow(
    /FORBIDDEN|Forbidden/,
  )

  // When the owner restores it: it waits again
  expect(
    (
      await owner<{ restoreLinkSuggestions: number }>(RESTORE, {
        ids: [mapRow.id],
      })
    ).restoreLinkSuggestions,
  ).toBe(1)
  expect((await listed(owner, 'pending')).map((r) => r.id).sort()).toEqual(
    [mapRow.id, shopRow.id].sort(),
  )

  // When the owner rejects it again and deletes both ids forever
  await owner(REJECT, { ids: [mapRow.id] })
  expect(
    (
      await owner<{ deleteLinkSuggestions: number }>(DELETE, {
        ids: [mapRow.id, shopRow.id],
      })
    ).deleteLinkSuggestions,
  ).toBe(1)
  // Then only the rejected one is gone, and the agent may send it again
  expect(await listed(owner, 'rejected')).toEqual([])
  expect((await listed(owner, 'pending')).map((r) => r.id)).toEqual([
    shopRow.id,
  ])
  const sentAgain = await callTool<Answer>(
    request,
    memberToken,
    'suggest_links',
    {
      entries: [{ vendorId: px, url: MAP, kind: 'map' }],
    },
  )
  expect(sentAgain.added).toBe(1)

  // When a person adds the shop address by hand on the vendor
  await owner(UPDATE_VENDOR, {
    id: px,
    links: [SITE, { url: SHOP, kind: 'online-shop' }],
  })
  // Then its waiting suggestion is done (deleted); the map one still waits
  expect((await listed(owner, 'pending')).map((r) => r.url)).toEqual([MAP])
})

test("another household's vendor refuses suggest_links, another household's suggestion is not found, and deleting a vendor takes its suggestions", async ({
  request,
}) => {
  // Given two households
  const { owner, px, memberToken } = await seed(request)
  const otto = makeGql(request, OTTO)
  const ottoVendor = (
    await otto<{ createVendor: Row }>(CREATE_VENDOR, { name: 'Costco' })
  ).createVendor.id

  // When the agent names Otto's vendor
  const refused = await mcpCall(request, memberToken, 'tools/call', {
    name: 'suggest_links',
    arguments: {
      entries: [
        { vendorId: px, url: MAP, kind: 'map' },
        {
          vendorId: ottoVendor,
          url: 'https://costco.example.com/',
          kind: 'website',
        },
      ],
    },
  })
  // Then the whole call is refused and nothing is stored
  expect(refused.body.result).toMatchObject({ isError: true })
  expect(await listed(owner, 'pending')).toEqual([])
  expect(await listed(otto, 'pending')).toEqual([])

  // When a suggestion is stored, and Otto tries to accept its id
  await callTool(request, memberToken, 'suggest_links', {
    entries: [{ vendorId: px, url: MAP, kind: 'map' }],
  })
  const [row] = await listed(owner, 'pending')
  if (!row) throw new Error('suggestion not stored')
  const foreign = await otto<{
    acceptLinkSuggestions: {
      added: number
      skipped: { id: string; reason: string }[]
    }
  }>(ACCEPT, { ids: [row.id] })
  // Then it is NOT_FOUND for Otto, and PX Mart keeps its links
  expect(foreign.acceptLinkSuggestions).toEqual({
    added: 0,
    skipped: [{ id: row.id, reason: 'NOT_FOUND' }],
  })
  expect(await linksOf(owner, px)).toEqual([{ ...SITE, title: null }])
  expect(await listed(owner, 'pending')).toHaveLength(1)

  // When the vendor is deleted, with one waiting and one rejected suggestion
  await callTool(request, memberToken, 'suggest_links', {
    entries: [{ vendorId: px, url: SHOP, kind: 'online-shop' }],
  })
  await owner(REJECT, { ids: [row.id] })
  await owner(`mutation ($id: ID!) { deleteVendor(id: $id) }`, { id: px })
  // Then both suggestions went with it
  expect(await listed(owner, 'pending')).toEqual([])
  expect(await listed(owner, 'rejected')).toEqual([])
})
