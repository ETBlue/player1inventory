import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// `moveStock` on real Postgres (move stock plan PR M1,
// docs/features/locations/2026-12-29-move-stock-plan.md). The server unit
// tests run it against the Prisma fakes
// (apps/server/src/resolvers/itemStock-move.resolver.test.ts). This file runs
// its SQL: the guarded `update` (unique key + `updatedAt`), the `create` of a
// new row, the `createMany` of the two logs, the interactive transaction,
// and `lastPurchaseDatesAt` (a `groupBy` and a `findMany` with a `logKey`
// filter).
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | a participant moves water from Home into Home › Go bag (a new row with its own target and refill level, the date comes along), then some back (the date choice), and a stale base time is refused with nothing written |
//   | 2    | a "days from purchase" item: the target log carries the purchase date, and `lastPurchaseDates` at the target returns it |
//   | 3    | a viewer at the target is refused, and a move from Home to Office (another top location) works for the owner |
//
// | Person  | Household role | Home        | Office      |
// |---------|----------------|-------------|-------------|
// | owner   | owner          | organizer   | organizer   |
// | member  | member         | participant | viewer      |
//
// No browser: the web does not send this mutation yet (plan PR M2). Cloud
// only: it is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts).

const OWNER = `${E2E_SECOND_USER_ID}-move-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-move-member`

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }
type StockRow = {
  locationId: string
  packedQuantity: number
  unpackedQuantity: number
  targetQuantity: number
  refillThreshold: number
  dueDate: string | null
  isActive: boolean
  lastCheckedAt: string | null
  updatedAt: string
}
type LogRow = {
  delta: number
  quantity: number
  logKey: string | null
  logParams: Record<string, unknown> | null
}

const LOCATIONS = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!, $parentId: ID) { createLocation(name: $name, parentId: $parentId) { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const STOCKS_FOR_ITEM = `query ($itemId: ID!) {
  itemStocksForItem(itemId: $itemId) {
    locationId packedQuantity unpackedQuantity targetQuantity refillThreshold dueDate isActive lastCheckedAt updatedAt
  }
}`
const MOVE = `mutation ($input: MoveStockInput!) {
  moveStock(input: $input) { from { locationId packedQuantity } to { locationId packedQuantity } }
}`
const ITEM_LOGS = `query ($itemId: ID!, $locationId: ID!) {
  itemLogs(itemId: $itemId, locationId: $locationId) { delta quantity logKey logParams }
}`
const ADD_LOG = `mutation ($itemId: ID!, $locationId: ID!, $occurredAt: String!) {
  addInventoryLog(itemId: $itemId, delta: 2, quantity: 2, occurredAt: $occurredAt, locationId: $locationId, logKey: "purchase") { id }
}`
const BULK_CREATE_STOCKS = `mutation ($itemStocks: [ItemStockImportInput!]!) {
  bulkCreateItemStocks(itemStocks: $itemStocks) { id }
}`
const LAST_PURCHASE = `query ($itemIds: [ID!]!, $locationId: ID!) {
  lastPurchaseDates(itemIds: $itemIds, locationId: $locationId) { itemId date }
}`

/** `makeGql` throws the GraphQL errors as JSON text. These match a refusal. */
const FORBIDDEN = /"code":"FORBIDDEN"/
const STOCK_CHANGED = /"reason":"STOCK_CHANGED"/

async function stocks(
  gql: Gql,
  itemId: string,
): Promise<Record<string, StockRow>> {
  const { itemStocksForItem } = await gql<{ itemStocksForItem: StockRow[] }>(
    STOCKS_FOR_ITEM,
    { itemId },
  )
  return Object.fromEntries(itemStocksForItem.map((s) => [s.locationId, s]))
}

function at(rows: Record<string, StockRow>, locationId: string): StockRow {
  const row = rows[locationId]
  if (!row) throw new Error(`no stock row at ${locationId}`)
  return row
}

async function logs(
  gql: Gql,
  itemId: string,
  locationId: string,
): Promise<LogRow[]> {
  return (await gql<{ itemLogs: LogRow[] }>(ITEM_LOGS, { itemId, locationId }))
    .itemLogs
}

async function home(gql: Gql): Promise<string> {
  const { locations } = await gql<{ locations: Row[] }>(LOCATIONS)
  const id = locations[0]?.id
  if (!id) throw new Error('owner: no location after first sign-in')
  return id
}

async function createItem(
  gql: Gql,
  input: Record<string, unknown>,
): Promise<string> {
  return (await gql<{ createItem: Row }>(CREATE_ITEM, { input })).createItem.id
}

async function createLocation(
  gql: Gql,
  name: string,
  parentId?: string,
): Promise<string> {
  return (
    await gql<{ createLocation: Row }>(CREATE_LOCATION, {
      name,
      parentId: parentId ?? null,
    })
  ).createLocation.id
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: every user at once.
  await cleanupCloudData(request, [MEMBER, OWNER])
})

test('location participant can move stock into a bag and back, with its date', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given water at Home: 5 packages, due 2027-01-10, and a Go bag inside Home
  const homeId = await home(gqlOwner)
  const bag = await createLocation(gqlOwner, 'Go bag', homeId)
  const water = await createItem(gqlOwner, {
    name: 'Move water',
    expirationMode: 'date',
  })
  await gqlOwner(UPSERT_STOCK, {
    itemId: water,
    locationId: homeId,
    input: {
      targetQuantity: 10,
      refillThreshold: 3,
      packedQuantity: 5,
      unpackedQuantity: 0,
      dueDate: '2027-01-10T00:00:00.000Z',
    },
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: homeId, role: 'participant' }],
  })
  const gqlMember = makeGql(request, MEMBER)
  const before = await stocks(gqlMember, water)

  // When the member (participant at Home, so at its bag too) moves 2 into
  // the bag, which never held water, with target 2 and refill level 1
  const { moveStock } = await gqlMember<{
    moveStock: {
      from: { locationId: string; packedQuantity: number }
      to: { locationId: string; packedQuantity: number }
    }
  }>(MOVE, {
    input: {
      itemId: water,
      fromLocationId: homeId,
      toLocationId: bag,
      packedQuantity: 2,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: at(before, homeId).updatedAt,
      toBaseUpdatedAt: null,
      newTargetQuantity: 2,
      newRefillThreshold: 1,
    },
  })

  // Then Home has 3, and the bag a new active row with 2, its own target and
  // refill level, and Home's date
  expect(moveStock.from).toEqual({ locationId: homeId, packedQuantity: 3 })
  expect(moveStock.to).toEqual({ locationId: bag, packedQuantity: 2 })
  const after = await stocks(gqlOwner, water)
  expect(at(after, homeId)).toMatchObject({
    packedQuantity: 3,
    targetQuantity: 10,
    refillThreshold: 3,
    dueDate: '2027-01-10T00:00:00.000Z',
  })
  expect(at(after, bag)).toMatchObject({
    packedQuantity: 2,
    targetQuantity: 2,
    refillThreshold: 1,
    isActive: true,
    dueDate: '2027-01-10T00:00:00.000Z',
  })
  // And both places count as checked by the move
  expect(at(after, bag).lastCheckedAt).not.toBeNull()
  expect(
    Date.parse(at(after, homeId).lastCheckedAt ?? ''),
  ).toBeGreaterThanOrEqual(Date.parse(at(after, bag).lastCheckedAt ?? '') - 1)
  // And each place has one move log that names the other
  expect(await logs(gqlOwner, water, homeId)).toContainEqual({
    delta: -2,
    quantity: 3,
    logKey: 'move',
    logParams: { toLocationId: bag, toLocationName: 'Go bag' },
  })
  expect(await logs(gqlOwner, water, bag)).toEqual([
    {
      delta: 2,
      quantity: 2,
      logKey: 'move',
      logParams: {
        fromLocationId: homeId,
        fromLocationName: expect.any(String),
      },
    },
  ])

  // When the owner changes the bag's date, and the member then moves 1 back
  // with the bag's base time from BEFORE that change
  await gqlOwner(UPSERT_STOCK, {
    itemId: water,
    locationId: bag,
    input: { dueDate: '2027-01-03T00:00:00.000Z' },
  })
  const stale = after
  const fresh = await stocks(gqlOwner, water)
  const moveBack = (rows: Record<string, StockRow>, dateChoice: string) =>
    gqlMember(MOVE, {
      input: {
        itemId: water,
        fromLocationId: bag,
        toLocationId: homeId,
        packedQuantity: 1,
        unpackedQuantity: 0,
        fromBaseUpdatedAt: at(rows, bag).updatedAt,
        toBaseUpdatedAt: at(rows, homeId).updatedAt,
        dateChoice,
      },
    })

  // Then the stale move is refused, and nothing changed
  await expect(moveBack(stale, 'MOVED')).rejects.toThrow(STOCK_CHANGED)
  const unchanged = await stocks(gqlOwner, water)
  expect(at(unchanged, homeId).packedQuantity).toBe(3)
  expect(at(unchanged, bag).packedQuantity).toBe(2)
  expect(await logs(gqlOwner, water, bag)).toHaveLength(1)

  // And with fresh base times and "keep the earliest", Home gets 4 and the
  // bag's earlier date (2027-01-03 before 2027-01-10)
  await moveBack(fresh, 'EARLIEST')
  const back = await stocks(gqlOwner, water)
  expect(at(back, homeId)).toMatchObject({
    packedQuantity: 4,
    dueDate: '2027-01-03T00:00:00.000Z',
  })
  expect(at(back, bag)).toMatchObject({
    packedQuantity: 1,
    dueDate: '2027-01-03T00:00:00.000Z',
  })
})

test('user sees a moved item keep its purchase date for "days from purchase"', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given bread ("days from purchase") bought at Home on 2026-03-01, and an
  // Office that never held it
  const homeId = await home(gqlOwner)
  const office = await createLocation(gqlOwner, 'Office')
  const bread = await createItem(gqlOwner, {
    name: 'Move bread',
    expirationMode: 'days from purchase',
    estimatedDueDays: 5,
  })
  // An import writes no log. `upsertItemStock` would write a stock count
  // row, a NEWER purchase than 2026-03-01 (e2e/CLAUDE.md, *Defaults that
  // surprise*).
  const stamp = new Date().toISOString()
  await gqlOwner(BULK_CREATE_STOCKS, {
    itemStocks: [
      {
        id: `move-bread-${Date.now()}`,
        itemId: bread,
        locationId: homeId,
        targetQuantity: 0,
        refillThreshold: 0,
        packedQuantity: 3,
        unpackedQuantity: 0,
        isActive: true,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
  })
  await gqlOwner(ADD_LOG, {
    itemId: bread,
    locationId: homeId,
    occurredAt: '2026-03-01T00:00:00.000Z',
  })
  const before = await stocks(gqlOwner, bread)

  // When the owner moves 1 to the Office
  await gqlOwner(MOVE, {
    input: {
      itemId: bread,
      fromLocationId: homeId,
      toLocationId: office,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: at(before, homeId).updatedAt,
      toBaseUpdatedAt: null,
    },
  })

  // Then the Office log carries 2026-03-01
  const officeLogs = await logs(gqlOwner, bread, office)
  expect(officeLogs).toHaveLength(1)
  expect(officeLogs[0]?.logParams).toMatchObject({
    purchasedAt: '2026-03-01T00:00:00.000Z',
  })
  // And the Office's last purchase date is that day, not the move time
  const { lastPurchaseDates } = await gqlOwner<{
    lastPurchaseDates: { itemId: string; date: string | null }[]
  }>(LAST_PURCHASE, { itemIds: [bread], locationId: office })
  expect(lastPurchaseDates).toEqual([
    { itemId: bread, date: '2026-03-01T00:00:00.000Z' },
  ])
})

test('a viewer at the target cannot move stock there', async ({ request }) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given soap at Home, and an Office where the member is only a viewer
  const homeId = await home(gqlOwner)
  const office = await createLocation(gqlOwner, 'Office')
  const soap = await createItem(gqlOwner, { name: 'Move soap' })
  await gqlOwner(UPSERT_STOCK, {
    itemId: soap,
    locationId: homeId,
    input: { packedQuantity: 4, unpackedQuantity: 0 },
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [
      { locationId: homeId, role: 'participant' },
      { locationId: office, role: 'viewer' },
    ],
  })
  const before = await stocks(gqlOwner, soap)
  const input = {
    itemId: soap,
    fromLocationId: homeId,
    toLocationId: office,
    packedQuantity: 1,
    unpackedQuantity: 0,
    fromBaseUpdatedAt: at(before, homeId).updatedAt,
    toBaseUpdatedAt: null,
  }

  // When the member tries the move, then it is refused and nothing moved
  await expect(makeGql(request, MEMBER)(MOVE, { input })).rejects.toThrow(
    FORBIDDEN,
  )
  expect(await stocks(gqlOwner, soap)).toEqual(before)

  // And the owner (organizer at both) can make the same move
  await gqlOwner(MOVE, { input })
  const after = await stocks(gqlOwner, soap)
  expect(at(after, homeId).packedQuantity).toBe(3)
  expect(at(after, office)).toMatchObject({
    packedQuantity: 1,
    isActive: true,
    targetQuantity: 0,
  })
})
