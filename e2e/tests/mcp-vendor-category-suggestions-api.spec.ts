import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { callTool, mcpCall } from '../helpers/mcpClient'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Vendor category suggestions and rejections on real Postgres (vendor
// categories plan PR VC1b; design
// docs/features/vendors/2026-12-19-vendor-categories-design.md, 5.2, 5.3,
// 6.3 and 7). The server unit tests run against hand-written fakes; the
// unique key (vendorId, category), the two enums, the new activity action,
// the cascade from a vendor, the row lock and the `TEXT[]` append are real
// only here.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `suggest_vendor_categories` from a household `member`'s token, with every skip reason; every field of `vendorCategorySuggestions`; `addVendorCategories` (append in the built-in order, ALREADY_SET, the waiting row goes, VENDOR_CATEGORIES_ADDED); a `member` refused; `updateVendor` finishing a waiting suggestion |
//   | 2    | reject of an AI suggestion and of a template proposal; the agent skips both (REJECTED_BEFORE); restore (AI row waits again, template row deleted); delete forever (rejected only) |
//   | 3    | another household's vendor id refuses `suggest_vendor_categories` and `addVendorCategories`; another household's row id is not found; deleting a vendor takes its rows (the ON DELETE CASCADE) |
//
// No browser: the review page comes in plan PR VC4. Cloud only: it is in
// `CLOUD_SPECS` and in the `local` project's `testIgnore`.

const OWNER = `${E2E_SECOND_USER_ID}-cats-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-cats-member`
const OTTO = `${E2E_SECOND_USER_ID}-cats-otto`
const ALL_USERS = [MEMBER, OWNER, OTTO]

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }

const HOUSEHOLD = `query { household { id } }`
const CREATE_VENDOR = `mutation ($name: String!, $categories: [String!]) { createVendor(name: $name, categories: $categories) { id } }`
const UPDATE_VENDOR = `mutation ($id: ID!, $categories: [String!]) { updateVendor(id: $id, categories: $categories) { id } }`
const VENDOR_CATEGORIES = `query { vendors { id categories } }`
const CREATE_TOKEN = `mutation ($householdId: ID!) {
  createAccessToken(name: "E2E categories", expiry: NEVER, householdId: $householdId) { plainToken }
}`
const SUGGESTIONS = `query ($state: VendorCategorySuggestionState!) {
  vendorCategorySuggestions(state: $state) {
    id vendorId category source state createdAt rejectedAt
    suggestedBy { userId displayName deleted }
  }
}`
const ADD = `mutation ($entries: [VendorCategoryEntry!]!) { addVendorCategories(entries: $entries) { added skipped { index reason } } }`
const REJECT = `mutation ($entries: [VendorCategoryEntry!]!) { rejectVendorCategories(entries: $entries) }`
const RESTORE = `mutation ($ids: [ID!]!) { restoreVendorCategorySuggestions(ids: $ids) }`
const DELETE = `mutation ($ids: [ID!]!) { deleteVendorCategorySuggestions(ids: $ids) }`
const ACTIVITY = `query { householdActivity { action count } }`

type Suggestion = {
  id: string
  vendorId: string
  category: string
  source: string
  state: string
  createdAt: string
  rejectedAt: string | null
  suggestedBy: { userId: string; displayName: string; deleted: boolean } | null
}
type Answer = { added: number; skipped: { index: number; reason: string }[] }

async function token(gql: Gql, householdId: string): Promise<string> {
  return (
    await gql<{ createAccessToken: { plainToken: string } }>(CREATE_TOKEN, {
      householdId,
    })
  ).createAccessToken.plainToken
}

/** A household with PX Mart (supermarket) and Watsons (no category), and a member's token. */
async function seed(request: Parameters<typeof makeGql>[0]) {
  const owner = makeGql(request, OWNER)
  const household = (await owner<{ household: Row }>(HOUSEHOLD)).household.id
  const px = (
    await owner<{ createVendor: Row }>(CREATE_VENDOR, {
      name: 'PX Mart',
      categories: ['supermarket'],
    })
  ).createVendor.id
  const ws = (
    await owner<{ createVendor: Row }>(CREATE_VENDOR, { name: 'Watsons' })
  ).createVendor.id
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const member = makeGql(request, MEMBER)
  const memberToken = await token(member, household)
  return { owner, member, household, px, ws, memberToken }
}

async function categoriesOf(gql: Gql, vendorId: string): Promise<string[]> {
  const { vendors } = await gql<{
    vendors: (Row & { categories: string[] })[]
  }>(VENDOR_CATEGORIES)
  return vendors.find((v) => v.id === vendorId)?.categories ?? []
}

async function listed(gql: Gql, state: 'pending' | 'rejected') {
  return (
    await gql<{ vendorCategorySuggestions: Suggestion[] }>(SUGGESTIONS, {
      state,
    })
  ).vendorCategorySuggestions
}

test.beforeEach(async ({ request }) => {
  await cleanupCloudData(request, ALL_USERS)
})

test('user can send category suggestions through the MCP endpoint with a member token, and a manager adds them to the vendor', async ({
  request,
}) => {
  // Given a household with PX Mart and Watsons, and a member's agent
  const { owner, member, px, ws, memberToken } = await seed(request)

  // When the agent sends suggestions, some of them wrong
  const answer = await callTool<Answer>(
    request,
    memberToken,
    'suggest_vendor_categories',
    {
      entries: [
        { vendorId: px, category: 'online' },
        { vendorId: ws, category: 'drugstore' },
        { vendorId: ws, category: 'pharmacy' },
        { vendorId: 'no-such-vendor', category: 'online' },
        { vendorId: px, category: 'grocery' },
        { vendorId: px, category: 'supermarket' },
        { vendorId: ws, category: 'drugstore' },
      ],
    },
  )
  // Then three are added and each other one is skipped with its reason
  expect(answer).toEqual({
    added: 3,
    skipped: [
      { index: 3, reason: 'TARGET_NOT_FOUND' },
      { index: 4, reason: 'CATEGORY_INVALID' },
      { index: 5, reason: 'ALREADY_SET' },
      { index: 6, reason: 'DUPLICATE_IN_CALL' },
    ],
  })
  // And the same category again waits already
  expect(
    await callTool<Answer>(request, memberToken, 'suggest_vendor_categories', {
      entries: [{ vendorId: px, category: 'online' }],
    }),
  ).toEqual({ added: 0, skipped: [{ index: 0, reason: 'ALREADY_SUGGESTED' }] })

  // And a member reads every field back, oldest first
  const waiting = await listed(member, 'pending')
  expect(waiting).toHaveLength(3)
  expect(waiting[0]).toEqual({
    id: expect.any(String),
    vendorId: px,
    category: 'online',
    source: 'agent',
    state: 'pending',
    createdAt: expect.any(String),
    rejectedAt: null,
    suggestedBy: {
      userId: MEMBER,
      displayName: expect.any(String),
      deleted: false,
    },
  })
  // And the vendors are unchanged: a suggestion is not a category
  expect(await categoriesOf(owner, px)).toEqual(['supermarket'])
  expect(await categoriesOf(owner, ws)).toEqual([])

  // When a member tries to add them
  await expect(
    member(ADD, { entries: [{ vendorId: px, category: 'online' }] }),
  ).rejects.toThrow(/FORBIDDEN|Forbidden/)

  // When the owner adds online to PX Mart (the suggestion), convenience (a
  // template proposal), and drugstore to Watsons, plus one PX Mart has
  const added = await owner<{ addVendorCategories: Answer }>(ADD, {
    entries: [
      { vendorId: px, category: 'online' },
      { vendorId: px, category: 'convenience' },
      { vendorId: ws, category: 'drugstore' },
      { vendorId: px, category: 'supermarket' },
    ],
  })
  // Then three are added and the one PX Mart had is skipped
  expect(added.addVendorCategories).toEqual({
    added: 3,
    skipped: [{ index: 3, reason: 'ALREADY_SET' }],
  })
  // And the stored lists keep the built-in order
  expect(await categoriesOf(owner, px)).toEqual([
    'supermarket',
    'convenience',
    'online',
  ])
  expect(await categoriesOf(owner, ws)).toEqual(['drugstore'])
  // And only the pharmacy suggestion still waits
  expect((await listed(owner, 'pending')).map((s) => s.category)).toEqual([
    'pharmacy',
  ])
  // And the activity log has one VENDOR_CATEGORIES_ADDED entry with the count
  const { householdActivity } = await owner<{
    householdActivity: { action: string; count: number | null }[]
  }>(ACTIVITY)
  expect(householdActivity).toContainEqual({
    action: 'VENDOR_CATEGORIES_ADDED',
    count: 3,
  })

  // When the owner saves pharmacy on Watsons by hand
  await owner(UPDATE_VENDOR, { id: ws, categories: ['drugstore', 'pharmacy'] })
  // Then that waiting suggestion is finished too
  expect(await listed(owner, 'pending')).toEqual([])
})

test('user can reject AI suggestions and template proposals, restore them and delete them forever, and the agent skips a rejected category', async ({
  request,
}) => {
  // Given a waiting AI suggestion for Watsons
  const { owner, member, px, ws, memberToken } = await seed(request)
  await callTool(request, memberToken, 'suggest_vendor_categories', {
    entries: [{ vendorId: ws, category: 'drugstore' }],
  })

  // When the owner rejects it, and a template proposal for PX Mart
  const rejected = await owner<{ rejectVendorCategories: number }>(REJECT, {
    entries: [
      { vendorId: ws, category: 'drugstore' },
      { vendorId: px, category: 'warehouse' },
    ],
  })
  // Then both are stored as rejected, each with its source
  expect(rejected.rejectVendorCategories).toBe(2)
  const list = await listed(member, 'rejected')
  expect(
    list.map((s) => [s.vendorId === ws ? 'ws' : 'px', s.category, s.source]),
  ).toEqual([
    ['ws', 'drugstore', 'agent'],
    ['px', 'warehouse', 'template'],
  ])
  const agentRow = list.find((s) => s.source === 'agent')
  const templateRow = list.find((s) => s.source === 'template')
  if (!agentRow || !templateRow) throw new Error('rejected rows missing')
  expect(agentRow.rejectedAt).toEqual(expect.any(String))
  expect(templateRow.suggestedBy).toBeNull()
  // And a second reject changes nothing
  expect(
    (
      await owner<{ rejectVendorCategories: number }>(REJECT, {
        entries: [{ vendorId: px, category: 'warehouse' }],
      })
    ).rejectVendorCategories,
  ).toBe(0)

  // When the agent sends both again
  const again = await callTool<Answer>(
    request,
    memberToken,
    'suggest_vendor_categories',
    {
      entries: [
        { vendorId: ws, category: 'drugstore' },
        { vendorId: px, category: 'warehouse' },
      ],
    },
  )
  // Then both are skipped: a rejection from either source blocks the agent
  expect(again).toEqual({
    added: 0,
    skipped: [
      { index: 0, reason: 'REJECTED_BEFORE' },
      { index: 1, reason: 'REJECTED_BEFORE' },
    ],
  })

  // When a member tries to restore or delete
  await expect(member(RESTORE, { ids: [agentRow.id] })).rejects.toThrow(
    /FORBIDDEN|Forbidden/,
  )
  await expect(member(DELETE, { ids: [agentRow.id] })).rejects.toThrow(
    /FORBIDDEN|Forbidden/,
  )

  // When the owner restores both
  const restored = await owner<{ restoreVendorCategorySuggestions: number }>(
    RESTORE,
    { ids: [agentRow.id, templateRow.id] },
  )
  // Then the AI row waits again, and the template row is gone
  expect(restored.restoreVendorCategorySuggestions).toBe(2)
  expect(await listed(owner, 'rejected')).toEqual([])
  expect(await listed(owner, 'pending')).toEqual([
    expect.objectContaining({
      id: agentRow.id,
      state: 'pending',
      rejectedAt: null,
    }),
  ])

  // When the owner rejects it again, and deletes it and a waiting one forever
  await owner(REJECT, { entries: [{ vendorId: ws, category: 'drugstore' }] })
  await callTool(request, memberToken, 'suggest_vendor_categories', {
    entries: [{ vendorId: ws, category: 'pharmacy' }],
  })
  const [waitingRow] = await listed(owner, 'pending')
  if (!waitingRow) throw new Error('waiting row missing')
  const deleted = await owner<{ deleteVendorCategorySuggestions: number }>(
    DELETE,
    { ids: [agentRow.id, waitingRow.id] },
  )
  // Then only the rejected one is deleted
  expect(deleted.deleteVendorCategorySuggestions).toBe(1)
  expect(await listed(owner, 'rejected')).toEqual([])
  expect((await listed(owner, 'pending')).map((s) => s.id)).toEqual([
    waitingRow.id,
  ])
})

test("another household's vendor refuses the tool and the add, another household's row is not found, and deleting a vendor takes its rows", async ({
  request,
}) => {
  // Given two households
  const { owner, px, ws, memberToken } = await seed(request)
  const otto = makeGql(request, OTTO)
  const ottoVendor = (
    await otto<{ createVendor: Row }>(CREATE_VENDOR, { name: 'Costco' })
  ).createVendor.id

  // When the agent names Otto's vendor
  const refused = await mcpCall(request, memberToken, 'tools/call', {
    name: 'suggest_vendor_categories',
    arguments: {
      entries: [
        { vendorId: px, category: 'online' },
        { vendorId: ottoVendor, category: 'warehouse' },
      ],
    },
  })
  // Then the whole call is refused and nothing is stored
  expect(refused.body.result).toMatchObject({ isError: true })
  expect(await listed(owner, 'pending')).toEqual([])
  expect(await listed(otto, 'pending')).toEqual([])

  // When the owner tries to add a category to Otto's vendor
  await expect(
    owner(ADD, { entries: [{ vendorId: ottoVendor, category: 'online' }] }),
  ).rejects.toThrow(/FORBIDDEN|Forbidden/)
  expect(await categoriesOf(otto, ottoVendor)).toEqual([])

  // When a row is stored and rejected, and Otto tries to restore or delete it
  await callTool(request, memberToken, 'suggest_vendor_categories', {
    entries: [{ vendorId: px, category: 'online' }],
  })
  await owner(REJECT, { entries: [{ vendorId: px, category: 'online' }] })
  const [row] = await listed(owner, 'rejected')
  if (!row) throw new Error('row not stored')
  expect(
    (
      await otto<{ restoreVendorCategorySuggestions: number }>(RESTORE, {
        ids: [row.id],
      })
    ).restoreVendorCategorySuggestions,
  ).toBe(0)
  expect(
    (
      await otto<{ deleteVendorCategorySuggestions: number }>(DELETE, {
        ids: [row.id],
      })
    ).deleteVendorCategorySuggestions,
  ).toBe(0)
  // Then the row is still there for its own household
  expect(await listed(owner, 'rejected')).toHaveLength(1)

  // When PX Mart is deleted, with one rejected and one waiting row
  await callTool(request, memberToken, 'suggest_vendor_categories', {
    entries: [{ vendorId: px, category: 'convenience' }],
  })
  await owner(`mutation ($id: ID!) { deleteVendor(id: $id) }`, { id: px })
  // Then both rows went with it; Watsons is untouched
  expect(await listed(owner, 'pending')).toEqual([])
  expect(await listed(owner, 'rejected')).toEqual([])
  expect(await categoriesOf(owner, ws)).toEqual([])
})
