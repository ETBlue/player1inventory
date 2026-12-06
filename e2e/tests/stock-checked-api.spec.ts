import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// `markStockChecked` and `setStockFreshDays` on real Postgres (MCP plan PR 1c,
// docs/global/mcp/2026-12-06-mcp-shopping-plan.md). The server unit tests run
// both against the hand-written Prisma fakes
// (apps/server/src/resolvers/itemStock-markChecked.resolver.test.ts,
// household.resolver.test.ts). This file runs their SQL: the `updateMany` with
// an id list, and the household lock transaction.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | a participant marks an item at Home: Home's `lastCheckedAt` moves, Office's does not, and no number moves. A viewer at Home is FORBIDDEN and nothing moves |
//   | 2    | an owner sets the household's `stockFreshDays`; a member is FORBIDDEN; 366 is BAD_USER_INPUT; the value reads back |
//
// | Person  | Household role | Home        | Office      |
// |---------|----------------|-------------|-------------|
// | owner   | owner          | organizer   | organizer   |
// | member  | member         | participant | none        |
// | viewer  | member         | viewer      | none        |
//
// No browser: the web does not send either mutation yet (MCP plan PR 4b,
// 4d). Cloud only: it is in `CLOUD_SPECS` and in the `local` project's
// `testIgnore` (e2e/playwright.config.ts).

const OWNER = `${E2E_SECOND_USER_ID}-check-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-check-member`
const VIEWER = `${E2E_SECOND_USER_ID}-check-viewer`

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }
type StockRow = {
  locationId: string
  packedQuantity: number
  unpackedQuantity: number
  lastCheckedAt: string | null
}

const LOCATIONS = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!) { createLocation(name: $name) { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const STOCKS_FOR_ITEM = `query ($itemId: ID!) {
  itemStocksForItem(itemId: $itemId) { locationId packedQuantity unpackedQuantity lastCheckedAt }
}`
const MARK_CHECKED = `mutation ($locationId: ID!, $itemIds: [ID!]!) {
  markStockChecked(locationId: $locationId, itemIds: $itemIds) { itemId locationId lastCheckedAt }
}`
const HOUSEHOLD = `query { household { id stockFreshDays } }`
const SET_FRESH = `mutation ($days: Int!) { setStockFreshDays(days: $days) { id stockFreshDays } }`

/** `makeGql` throws the GraphQL errors as JSON text. These match a refusal. */
const FORBIDDEN = /"code":"FORBIDDEN"/
const BAD_INPUT = /"code":"BAD_USER_INPUT"/

async function stockAt(
  gql: Gql,
  itemId: string,
  locationId: string,
): Promise<StockRow> {
  const { itemStocksForItem } = await gql<{ itemStocksForItem: StockRow[] }>(
    STOCKS_FOR_ITEM,
    { itemId },
  )
  const row = itemStocksForItem.find((s) => s.locationId === locationId)
  if (!row) throw new Error(`no stock row of ${itemId} at ${locationId}`)
  return row
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: every user at once.
  await cleanupCloudData(request, [MEMBER, VIEWER, OWNER])
})

test('location participant can mark an item as checked at one location only', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given an item stocked at Home and at Office. The amount saves set
  // `lastCheckedAt` at both (MCP plan PR 1b).
  const { locations } = await gqlOwner<{ locations: Row[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('owner: no location after first sign-in')
  const office = (
    await gqlOwner<{ createLocation: Row }>(CREATE_LOCATION, { name: 'Office' })
  ).createLocation.id
  const itemId = (
    await gqlOwner<{ createItem: Row }>(CREATE_ITEM, {
      input: { name: 'Checked milk' },
    })
  ).createItem.id
  for (const locationId of [home, office]) {
    await gqlOwner(UPSERT_STOCK, {
      itemId,
      locationId,
      input: { targetQuantity: 2, packedQuantity: 1, unpackedQuantity: 0.5 },
    })
  }
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'participant' }],
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: VIEWER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'viewer' }],
  })
  const homeBefore = await stockAt(gqlOwner, itemId, home)
  const officeBefore = await stockAt(gqlOwner, itemId, office)
  expect(homeBefore.lastCheckedAt).not.toBeNull()

  // When a viewer at Home tries to mark it
  await expect(
    makeGql(request, VIEWER)(MARK_CHECKED, {
      locationId: home,
      itemIds: [itemId],
    }),
  ).rejects.toThrow(FORBIDDEN)
  // Then nothing moved
  expect((await stockAt(gqlOwner, itemId, home)).lastCheckedAt).toBe(
    homeBefore.lastCheckedAt,
  )

  // When the participant marks it at Home
  const { markStockChecked } = await makeGql(request, MEMBER)<{
    markStockChecked: {
      itemId: string
      locationId: string
      lastCheckedAt: string
    }[]
  }>(MARK_CHECKED, { locationId: home, itemIds: [itemId] })

  // Then the answer is the Home row, with a newer check time
  expect(markStockChecked).toHaveLength(1)
  expect(markStockChecked[0]).toMatchObject({ itemId, locationId: home })
  const homeAfter = await stockAt(gqlOwner, itemId, home)
  expect(homeAfter.lastCheckedAt).toBe(markStockChecked[0]?.lastCheckedAt)
  expect(Date.parse(homeAfter.lastCheckedAt ?? '')).toBeGreaterThan(
    Date.parse(homeBefore.lastCheckedAt ?? ''),
  )
  // And no number moved at Home
  expect(homeAfter).toMatchObject({ packedQuantity: 1, unpackedQuantity: 0.5 })
  // And Office keeps its old check time
  expect(await stockAt(gqlOwner, itemId, office)).toEqual(officeBefore)
})

test('household owner can set how many days the stock status stays fresh', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given a new household: the setting starts at 1 day
  expect(
    (await gqlOwner<{ household: { stockFreshDays: number } }>(HOUSEHOLD))
      .household,
  ).toMatchObject({ stockFreshDays: 1 })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })

  // When the owner sets 7 days
  const { setStockFreshDays } = await gqlOwner<{
    setStockFreshDays: { stockFreshDays: number }
  }>(SET_FRESH, { days: 7 })

  // Then it reads back as 7, for the owner and for the member
  expect(setStockFreshDays.stockFreshDays).toBe(7)
  const gqlMember = makeGql(request, MEMBER)
  expect(
    (await gqlMember<{ household: { stockFreshDays: number } }>(HOUSEHOLD))
      .household,
  ).toMatchObject({ stockFreshDays: 7 })

  // And a member may not change it, and 366 is refused
  await expect(gqlMember(SET_FRESH, { days: 2 })).rejects.toThrow(FORBIDDEN)
  await expect(gqlOwner(SET_FRESH, { days: 366 })).rejects.toThrow(BAD_INPUT)
  expect(
    (await gqlOwner<{ household: { stockFreshDays: number } }>(HOUSEHOLD))
      .household,
  ).toMatchObject({ stockFreshDays: 7 })
})
