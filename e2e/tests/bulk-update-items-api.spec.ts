import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// `bulkUpdateItems` on real Postgres (task A.7 of
// docs/features/items/2026-12-05-bulk-edit-items-plan.md). The server unit
// tests run it against the hand-written Prisma fake
// (apps/server/src/resolvers/item-bulk.resolver.test.ts). This file runs the
// one interactive transaction, its `updateMany` queries and its role checks on
// real SQL:
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | an owner turns Consumable off and sets one package unit map on 3 items in one call; a fourth item keeps its values |
//   | 2    | a household `member` who is a `participant` at Home sets Target for 2 items at Home only; the same member with one settings key is FORBIDDEN, and nothing changed |
//   | 3    | a `manager` who is a `viewer` at Office sends a conversion at Office: FORBIDDEN, and nothing changed (owner answer O5) |
//   | 4    | 200 items, one settings key, in one call (the time of the transaction is in `e2e-results/`) |
//   | 5    | `updateItem` and `bulkUpdateItems` with `estimatedDueDays: null` clear the stored value (the bug fix of 2026-12-05, docs/features/items/2026-12-05-bug-update-item-null-does-not-clear.md) |
//   | 6    | one call sets `packedQuantity` for 3 items at Home: each changed item gets ONE `stockCount` log with its own delta, the unchanged item none, Office none. The first real-SQL run of the row lock with an id list (`IN (…) ORDER BY "itemId" COLLATE "C" FOR UPDATE`, bulk edit polish plan task A.5). Then `unpackedQuantity` for a "g" and an "ml" item is refused and writes nothing |
//   | 7    | one call adds a tag and a vendor and removes a tag on 2 of 3 items (issue #715): `createMany … ON CONFLICT DO NOTHING` keeps a link an item had already, the unpicked item keeps its links; a household member is FORBIDDEN and one id in add and remove is ADD_AND_REMOVE, and nothing changed |
//
// | Person  | Household role | Home        | Office      |
// |---------|----------------|-------------|-------------|
// | owner   | owner          | organizer   | organizer   |
// | member  | member         | participant | none        |
// | manager | manager        | participant | viewer      |
//
// Every item is stocked at Home AND Office, so a write that ignored the
// location would change Office too, and test 2 would see it.
//
// No browser: the web does not send `bulkUpdateItems` yet (PR B), and the
// browser can only be `E2E_USER_ID`. Cloud only: it is in `CLOUD_SPECS` and in
// the `local` project's `testIgnore` (e2e/playwright.config.ts). Also in
// `NEON_SPECS` (e2e/neonSpecs.ts): one interactive transaction with a timeout,
// and about 52 ms per query on Neon.

const OWNER = `${E2E_SECOND_USER_ID}-bulk-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-bulk-member`
const MANAGER = `${E2E_SECOND_USER_ID}-bulk-manager`

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }
type Pair = { lang: string; value: string }
type ItemRow = {
  id: string
  consumable: boolean
  packageUnit: string | null
  packageUnitNames: Pair[]
  estimatedDueDays: number | null
}
type StockRow = {
  itemId: string
  locationId: string
  targetQuantity: number
  refillThreshold: number
  isActive: boolean
  packedQuantity: number
  unpackedQuantity: number
}
type LogRow = {
  id: string
  delta: number
  quantity: number
  logKey: string | null
}

const ITEM_FIELDS =
  'id consumable packageUnit packageUnitNames { lang value } estimatedDueDays'
const LOCATIONS = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!) { createLocation(name: $name) { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPDATE_ITEM = `mutation ($id: ID!, $input: UpdateItemInput!) {
  updateItem(id: $id, input: $input) { ${ITEM_FIELDS} }
}`
const GET_ITEMS = `query { items { ${ITEM_FIELDS} } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const STOCKS_FOR_ITEM = `query ($itemId: ID!) {
  itemStocksForItem(itemId: $itemId) {
    itemId locationId targetQuantity refillThreshold isActive packedQuantity unpackedQuantity
  }
}`
const ITEM_LOGS = `query ($itemId: ID!, $locationId: ID!) {
  itemLogs(itemId: $itemId, locationId: $locationId) { id delta quantity logKey }
}`
const BULK_UPSERT_ITEMS = `mutation ($items: [ItemInput!]!) { bulkUpsertItems(items: $items) { id } }`
const BULK_UPDATE = `mutation ($input: BulkUpdateItemsInput!) {
  bulkUpdateItems(input: $input) { ${ITEM_FIELDS} }
}`

/** `makeGql` throws the GraphQL errors as JSON text. This matches a refusal. */
const FORBIDDEN = /"code":"FORBIDDEN"/
const UNITS_DIFFER = /"reason":"UNITS_DIFFER"/
const ADD_AND_REMOVE = /"reason":"ADD_AND_REMOVE"/
const CREATE_TAG_TYPE = `mutation ($name: String!, $color: String!) {
  createTagType(name: $name, color: $color) { id }
}`
const CREATE_TAG = `mutation ($name: String!, $typeId: String!) {
  createTag(name: $name, typeId: $typeId) { id }
}`
const CREATE_VENDOR = `mutation ($name: String!) { createVendor(name: $name) { id } }`
const ITEM_LINKS = `query { items { id tagIds vendorIds } }`

type Seed = { home: string; office: string; itemIds: string[] }

/**
 * The owner's household: Home (from first sign-in) and Office, and `count`
 * items, each stocked at both (target 2 and refill 1 at Home, 5 and 2 at
 * Office). Then the member and the manager are added, BEFORE they send any
 * request (`addHouseholdMember` requires it).
 */
async function seed(
  request: Parameters<typeof makeGql>[0],
  gqlOwner: Gql,
  count: number,
): Promise<Seed> {
  const { locations } = await gqlOwner<{ locations: Row[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('owner: no location after first sign-in')
  const office = (
    await gqlOwner<{ createLocation: Row }>(CREATE_LOCATION, { name: 'Office' })
  ).createLocation.id

  const itemIds: string[] = []
  for (let i = 0; i < count; i++) {
    const { createItem } = await gqlOwner<{ createItem: Row }>(CREATE_ITEM, {
      input: { name: `Bulk item ${i}`, estimatedDueDays: 7 },
    })
    itemIds.push(createItem.id)
    await stockAt(gqlOwner, createItem.id, home, office)
  }

  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'participant' }],
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MANAGER,
    householdRole: 'manager',
    locations: [
      { locationId: home, role: 'participant' },
      { locationId: office, role: 'viewer' },
    ],
  })
  return { home, office, itemIds }
}

async function stockAt(gql: Gql, itemId: string, home: string, office: string) {
  await gql(UPSERT_STOCK, {
    itemId,
    locationId: home,
    input: { targetQuantity: 2, refillThreshold: 1, packedQuantity: 1 },
  })
  await gql(UPSERT_STOCK, {
    itemId,
    locationId: office,
    input: { targetQuantity: 5, refillThreshold: 2, packedQuantity: 1 },
  })
}

async function itemsById(gql: Gql): Promise<Map<string, ItemRow>> {
  const { items } = await gql<{ items: ItemRow[] }>(GET_ITEMS)
  return new Map(items.map((item) => [item.id, item]))
}

async function stocksOf(gql: Gql, itemId: string): Promise<StockRow[]> {
  const { itemStocksForItem } = await gql<{ itemStocksForItem: StockRow[] }>(
    STOCKS_FOR_ITEM,
    { itemId },
  )
  return [...itemStocksForItem].sort((a, b) =>
    a.locationId.localeCompare(b.locationId),
  )
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test (E2E speed plan, D7): every user at once.
  await cleanupCloudData(request, [MEMBER, MANAGER, OWNER])
})

test('user can change Consumable and the package unit of 3 items in one call', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given 4 items
  const { itemIds } = await seed(request, gqlOwner, 4)
  const [a, b, c, untouched] = itemIds as [string, string, string, string]

  // When the owner changes 3 of them in one call
  const unit = [
    { lang: 'en', value: 'box' },
    { lang: 'tw', value: '盒' },
  ]
  await gqlOwner(BULK_UPDATE, {
    input: {
      itemIds: [a, b, c],
      settings: { consumable: false, packageUnitNames: unit },
    },
  })

  // Then the 3 items are read back with both changes, and the fourth is not
  const items = await itemsById(gqlOwner)
  for (const id of [a, b, c]) {
    expect(items.get(id)).toMatchObject({
      consumable: false,
      packageUnit: 'box',
      packageUnitNames: unit,
    })
  }
  expect(items.get(untouched)).toMatchObject({
    consumable: true,
    packageUnit: null,
    packageUnitNames: [],
  })
})

test('household member who is a participant can set Target here, but not a setting', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  const { home, office, itemIds } = await seed(request, gqlOwner, 2)
  const gqlMember = makeGql(request, MEMBER)

  // When the member sets Target 4 for both items at Home
  await gqlMember(BULK_UPDATE, {
    input: { itemIds, locationId: home, stock: { targetQuantity: 4 } },
  })

  // Then Home has 4, and Office keeps its 5
  for (const id of itemIds) {
    const [first, second] = await stocksOf(gqlOwner, id)
    const byLocation = new Map(
      [first, second].map((row) => [row?.locationId, row]),
    )
    expect(byLocation.get(home)?.targetQuantity).toBe(4)
    expect(byLocation.get(office)?.targetQuantity).toBe(5)
  }

  // When the same member also sends one settings key
  const itemsBefore = await itemsById(gqlOwner)
  const stocksBefore = await Promise.all(
    itemIds.map((id) => stocksOf(gqlOwner, id)),
  )
  await expect(
    gqlMember(BULK_UPDATE, {
      input: {
        itemIds,
        locationId: home,
        stock: { targetQuantity: 6 },
        settings: { estimatedDueDays: 3 },
      },
    }),
  ).rejects.toThrow(FORBIDDEN)

  // Then nothing changed
  expect(await itemsById(gqlOwner)).toEqual(itemsBefore)
  expect(
    await Promise.all(itemIds.map((id) => stocksOf(gqlOwner, id))),
  ).toEqual(stocksBefore)
})

test('location viewer cannot send a conversion there, and nothing changes', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  const { home, office, itemIds } = await seed(request, gqlOwner, 1)
  const [itemId] = itemIds as [string]
  const gqlManager = makeGql(request, MANAGER)
  const itemsBefore = await itemsById(gqlOwner)
  const stocksBefore = await stocksOf(gqlOwner, itemId)

  // When the manager, a viewer at Office, turns Consumable off with
  // conversions at Home and Office
  await expect(
    gqlManager(BULK_UPDATE, {
      input: {
        itemIds: [itemId],
        settings: { consumable: false },
        stockConversions: [
          { itemId, locationId: home, quantities: { targetQuantity: 3 } },
          { itemId, locationId: office, quantities: { targetQuantity: 3 } },
        ],
      },
    }),
  ).rejects.toThrow(FORBIDDEN)

  // Then nothing changed: not the item, not the Home row
  expect(await itemsById(gqlOwner)).toEqual(itemsBefore)
  expect(await stocksOf(gqlOwner, itemId)).toEqual(stocksBefore)
})

test('user can change one setting on 200 items in one call', async ({
  request,
}) => {
  // Measured on Neon (2026-12-05): 86 s for the whole test, most of it the
  // 200-item import that seeds it.
  test.setTimeout(180_000)
  const gqlOwner = makeGql(request, OWNER)
  await gqlOwner(LOCATIONS) // first sign-in

  // Given 200 items, written by the import mutation in batches of 50
  const now = new Date().toISOString()
  const itemIds = Array.from({ length: 200 }, (_, i) => `item-bulk-200-${i}`)
  for (let start = 0; start < itemIds.length; start += 50) {
    await gqlOwner(BULK_UPSERT_ITEMS, {
      items: itemIds.slice(start, start + 50).map((id) => ({
        id,
        name: id,
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })),
    })
  }

  // When the owner sets "Expires in" 10 days on all 200 in one call
  const started = Date.now()
  const { bulkUpdateItems } = await gqlOwner<{ bulkUpdateItems: ItemRow[] }>(
    BULK_UPDATE,
    { input: { itemIds, settings: { estimatedDueDays: 10 } } },
  )
  // The time of the one call (checks, transaction, answer), kept in the report
  test.info().annotations.push({
    type: 'bulkUpdateItems ms',
    description: String(Date.now() - started),
  })

  // Then the answer and the read-back both have 10 on every item
  expect(bulkUpdateItems.map((item) => item.id)).toEqual(itemIds)
  const items = await itemsById(gqlOwner)
  for (const id of itemIds) expect(items.get(id)?.estimatedDueDays).toBe(10)
})

test('null clears Expires in, with updateItem and with bulkUpdateItems', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given 2 items with "Expires in" 7 days
  const { itemIds } = await seed(request, gqlOwner, 2)
  const [one, two] = itemIds as [string, string]

  // When updateItem sends null for the first, and bulkUpdateItems for the second
  await gqlOwner(UPDATE_ITEM, { id: one, input: { estimatedDueDays: null } })
  await gqlOwner(BULK_UPDATE, {
    input: { itemIds: [two], settings: { estimatedDueDays: null } },
  })

  // Then both are cleared in the database
  const items = await itemsById(gqlOwner)
  expect(items.get(one)?.estimatedDueDays).toBeNull()
  expect(items.get(two)?.estimatedDueDays).toBeNull()
})

test('user can set one packed amount for 3 items, and each changed item gets one stock count log', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given 3 items at Home holding 1, 2 and 5 packages (and 1 at Office)
  const { home, office, itemIds } = await seed(request, gqlOwner, 3)
  const [a, b, c] = itemIds as [string, string, string]
  await gqlOwner(UPSERT_STOCK, {
    itemId: b,
    locationId: home,
    input: { packedQuantity: 2 },
  })
  await gqlOwner(UPSERT_STOCK, {
    itemId: c,
    locationId: home,
    input: { packedQuantity: 5 },
  })
  const logsAt = async (itemId: string, locationId: string) =>
    (await gqlOwner<{ itemLogs: LogRow[] }>(ITEM_LOGS, { itemId, locationId }))
      .itemLogs
  const idsBefore = new Set<string>()
  for (const id of itemIds) {
    for (const loc of [home, office]) {
      for (const log of await logsAt(id, loc)) idsBefore.add(log.id)
    }
  }
  const newLogs = async (itemId: string, locationId: string) =>
    (await logsAt(itemId, locationId))
      .filter((log) => !idsBefore.has(log.id))
      .map((log) => [log.logKey, log.delta, log.quantity])

  // When the owner sets packed 2 for all three at Home in one call
  await gqlOwner(BULK_UPDATE, {
    input: { itemIds, locationId: home, stock: { packedQuantity: 2 } },
  })

  // Then every Home row holds 2, and every Office row keeps its 1
  for (const id of itemIds) {
    const rows = new Map(
      (await stocksOf(gqlOwner, id)).map((row) => [row.locationId, row]),
    )
    expect(rows.get(home)?.packedQuantity).toBe(2)
    expect(rows.get(office)?.packedQuantity).toBe(1)
  }
  // And one new log for a (+1) and c (−3), none for b, none at Office
  expect(await newLogs(a, home)).toEqual([['stockCount', 1, 2]])
  expect(await newLogs(b, home)).toEqual([])
  expect(await newLogs(c, home)).toEqual([['stockCount', -3, 2]])
  for (const id of itemIds) expect(await newLogs(id, office)).toEqual([])
})

test('an unpacked amount for items in "g" and "ml" is refused, and nothing changes', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  const { home, office } = await seed(request, gqlOwner, 0)
  // Given one item tracked in "g" and one in "ml", both stocked at Home
  const ids: string[] = []
  for (const unit of ['g', 'ml']) {
    const { createItem } = await gqlOwner<{ createItem: Row }>(CREATE_ITEM, {
      input: {
        name: `Bulk ${unit}`,
        targetUnit: 'measurement',
        measurementUnit: unit,
        measurementUnitNames: [{ lang: 'en', value: unit }],
      },
    })
    ids.push(createItem.id)
    await stockAt(gqlOwner, createItem.id, home, office)
  }
  const stocksBefore = await Promise.all(
    ids.map((id) => stocksOf(gqlOwner, id)),
  )
  const logCount = async () => {
    let count = 0
    for (const itemId of ids) {
      const { itemLogs } = await gqlOwner<{ itemLogs: LogRow[] }>(ITEM_LOGS, {
        itemId,
        locationId: home,
      })
      count += itemLogs.length
    }
    return count
  }
  const logsBefore = await logCount()

  // When the owner sets unpacked 5 for both
  await expect(
    gqlOwner(BULK_UPDATE, {
      input: { itemIds: ids, locationId: home, stock: { unpackedQuantity: 5 } },
    }),
  ).rejects.toThrow(UNITS_DIFFER)

  // Then no row and no log changed
  expect(await Promise.all(ids.map((id) => stocksOf(gqlOwner, id)))).toEqual(
    stocksBefore,
  )
  expect(await logCount()).toBe(logsBefore)
})

test('user can add and remove a tag and a vendor on the picked items in one call', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  await seed(request, gqlOwner, 0)
  // Given two tags and two vendors
  const { createTagType } = await gqlOwner<{ createTagType: Row }>(
    CREATE_TAG_TYPE,
    { name: 'Kind', color: 'orange' },
  )
  const tag = async (name: string) =>
    (
      await gqlOwner<{ createTag: Row }>(CREATE_TAG, {
        name,
        typeId: createTagType.id,
      })
    ).createTag.id
  const vendor = async (name: string) =>
    (await gqlOwner<{ createVendor: Row }>(CREATE_VENDOR, { name }))
      .createVendor.id
  const fruit = await tag('Fruit')
  const dry = await tag('Dry')
  const shop = await vendor('Shop')
  const market = await vendor('Market')
  // And A has Fruit and Shop, B has Dry already, C (not picked) has Fruit
  const item = async (name: string, tagIds: string[], vendorIds: string[]) =>
    (
      await gqlOwner<{ createItem: Row }>(CREATE_ITEM, {
        input: { name, tagIds, vendorIds },
      })
    ).createItem.id
  const a = await item('Link A', [fruit], [shop])
  const b = await item('Link B', [dry], [])
  const c = await item('Link C', [fruit], [])
  type Links = { id: string; tagIds: string[]; vendorIds: string[] }
  const linksOf = async () => {
    const { items } = await gqlOwner<{ items: Links[] }>(ITEM_LINKS)
    return new Map(
      items.map((row) => [
        row.id,
        { tags: [...row.tagIds].sort(), vendors: [...row.vendorIds].sort() },
      ]),
    )
  }

  // When the owner adds Dry and Market and removes Fruit, for A and B
  await gqlOwner(BULK_UPDATE, {
    input: {
      itemIds: [a, b],
      addTagIds: [dry],
      removeTagIds: [fruit],
      addVendorIds: [market],
    },
  })

  // Then A has Dry, Shop and Market; B has Dry once and Market; C keeps Fruit
  const links = await linksOf()
  expect(links.get(a)).toEqual({ tags: [dry], vendors: [market, shop].sort() })
  expect(links.get(b)).toEqual({ tags: [dry], vendors: [market] })
  expect(links.get(c)).toEqual({ tags: [fruit], vendors: [] })

  // When a household member tries the same, and the owner sends one tag in both lists
  const gqlMember = makeGql(request, MEMBER)
  await expect(
    gqlMember(BULK_UPDATE, { input: { itemIds: [a], removeTagIds: [dry] } }),
  ).rejects.toThrow(FORBIDDEN)
  await expect(
    gqlOwner(BULK_UPDATE, {
      input: { itemIds: [a], addTagIds: [fruit], removeTagIds: [fruit] },
    }),
  ).rejects.toThrow(ADD_AND_REMOVE)

  // Then nothing changed
  expect(await linksOf()).toEqual(links)
})
