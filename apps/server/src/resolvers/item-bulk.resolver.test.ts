import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `bulkUpdateItems` (design docs/features/items/2026-12-05-bulk-edit-items-
// design.md, section 6; plan 2026-12-05-bulk-edit-items-plan.md, tasks A.4
// to A.6): the eleven checks, every one before any write, the write, and the
// live events (task A.6). Since bulk edit polish (plan 2026-12-05-bulk-edit-
// polish-plan.md, tasks A.3 and A.4) also the two amounts in `stock`, their
// stock count logs (`inventoryLogFake`) and their row lock (`$queryRaw`). The live events are tested here, not in
// `stock-live-publish.resolver.test.ts`: this file's fakes already model
// every write of the mutation, the failing recipe write included.
//
// ── The fixture ──
//
// | Person | hh_1 role | Home | Office | Also |
// |---|---|---|---|---|
// | OWNER | owner | organizer | organizer | a `member` of hh_2 and a participant at FAR_LOC, acting in hh_1 |
// | VIC | manager | viewer | participant | |
// | MAY | member | participant | viewer | |
//
// | Item (hh_1) | Unit | Consumable | Stocked at |
// |---|---|---|---|
// | BAG | package "bag" | yes | Home, Office |
// | BOTTLE | package "bottle" | yes | Home, Office |
// | GRAMS | measurement "g" | yes | Home, Office |
// | ML | measurement "ml" | yes | Home, Office |
// | CUP | package | NO | Home, Office |
// | LOOSE | package | yes | Office only |
//
// hh_2 holds FAR (an item) and FAR_LOC (a location). The recipe BREAKFAST
// holds BAG and LOOSE.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createInventoryLogFake } = await import('../test/inventoryLogFake.js')
  const { createItemLinkTable } = await import('../test/referenceFake.js')
  const { countingTransaction, queryLog } = await import('../test/countQueries.js')
  const world = createHouseholdWorld()
  const logs = createInventoryLogFake()
  const catalog = { scope: 'householdId' as const }

  type Link = { recipeId: string; itemId: string; defaultAmount: number }
  const extra: { links: Link[]; failCreateMany: boolean; [key: string]: unknown } = {
    links: [],
    failCreateMany: false,
  }

  type Row = { id: string; householdId: string } & Record<string, unknown>
  // The tag and vendor links (issue #715): the shared link tables, read back
  // by the item answer's `tags` and `vendors`.
  const itemTags = createItemLinkTable('ItemTag', 'tagId')
  const itemVendors = createItemLinkTable('ItemVendor', 'vendorId')
  const items = createOwnedRowFake<Row>({
    model: 'Item',
    ...catalog,
    relations: (row) => ({
      tags: itemTags.state.rows.filter((l) => l.itemId === row.id).map((l) => ({ ...l })),
      vendors: itemVendors.state.rows.filter((l) => l.itemId === row.id).map((l) => ({ ...l })),
    }),
  })
  const tags = createOwnedRowFake<Row>({ model: 'Tag', ...catalog })
  const vendors = createOwnedRowFake<Row>({ model: 'Vendor', ...catalog })
  const recipes = createOwnedRowFake<Row>({
    model: 'Recipe',
    ...catalog,
    relations: (row) => ({ items: extra.links.filter((l) => l.recipeId === row.id) }),
  })

  // A `where` on `recipeItem`: `recipeId` or `itemId`, each a string or
  // `{ in: [...] }`. Any other key throws, so a dropped filter is seen.
  const linkMatches = (link: Link, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => {
      if (key !== 'recipeId' && key !== 'itemId') throw new Error(`recipeItem fake: unknown where key "${key}"`)
      const actual = link[key]
      if (value !== null && typeof value === 'object' && 'in' in value) {
        return (value as { in: string[] }).in.includes(actual)
      }
      return actual === value
    })

  world.extend(
    {
      item: items.client,
      recipe: recipes.client,
      tag: tags.client,
      vendor: vendors.client,
      itemTag: itemTags.client,
      itemVendor: itemVendors.client,
      recipeItem: {
        findMany: async ({ where }: { where: Record<string, unknown> }) =>
          extra.links.filter((l) => linkMatches(l, where)).map((l) => ({ ...l })),
        deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
          const before = extra.links.length
          extra.links = extra.links.filter((l) => !linkMatches(l, where))
          return { count: before - extra.links.length }
        },
        createMany: async ({ data }: { data: Link[] }) => {
          if (extra.failCreateMany) throw new Error('recipeItem.createMany failed (test)')
          extra.links.push(...data.map((d) => ({ ...d })))
          return { count: data.length }
        },
      },
    },
    [
      items.state as unknown as Record<string, unknown>,
      recipes.state as unknown as Record<string, unknown>,
      tags.state as unknown as Record<string, unknown>,
      vendors.state as unknown as Record<string, unknown>,
      itemTags.state as unknown as Record<string, unknown>,
      itemVendors.state as unknown as Record<string, unknown>,
      extra,
    ],
  )
  // The row lock of an amount write (bulk edit polish, plan task A.4). The
  // fake has no row lock: `$queryRaw` answers `[]`, as in
  // itemStock.resolver.test.ts, and notes each call in `probe.calls` with
  // whether a `$transaction` callback was running. `probe` is NOT a rollback
  // store, so a rollback keeps the record.
  const probe: { calls: string[]; depth: number; lockSql: string[] } = { calls: [], depth: 0, lockSql: [] }
  // Every model call inside a `$transaction` callback is noted in `txLog`
  // (`countQueries.ts`), for the round-trip test of the link writes.
  const txLog = queryLog()
  const transaction = countingTransaction(world.client.$transaction.bind(world.client), txLog)
  world.extend(
    {
      inventoryLog: logs.client,
      $queryRaw: async (strings: TemplateStringsArray) => {
        probe.calls.push(probe.depth > 0 ? 'lock in transaction' : 'lock outside a transaction')
        probe.lockSql.push(strings.join('?'))
        return []
      },
      $transaction: async (...args: unknown[]) => {
        probe.depth += 1
        try {
          return await transaction(...(args as [unknown]))
        } finally {
          probe.depth -= 1
        }
      },
    },
    [logs.state as unknown as Record<string, unknown>],
  )
  // Interchangeable groups (plan PR G1b, task G1b.3): read-only here, for
  // "an item in a group stays consumable" (lib/consumable.ts).
  const { createItemGroupFake } = await import('../test/itemGroupFake.js')
  const groups = createItemGroupFake()
  return {
    prisma: {
      ...world.client,
      itemGroupMember: groups.client.itemGroupMember,
      $groups: groups,
      $world: world,
      $items: items,
      $recipes: recipes,
      $tags: tags,
      $vendors: vendors,
      $itemTags: itemTags,
      $itemVendors: itemVendors,
      $extra: extra,
      $logs: logs,
      $probe: probe,
      $txLog: txLog,
    },
  }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { InventoryLogFake } from '../test/inventoryLogFake.js'
import { clearQueryLog, type QueryLog } from '../test/countQueries.js'
import { makeStock } from '../test/stockFake.js'
import type { ItemGroupFake } from '../test/itemGroupFake.js'

type Row = Record<string, unknown> & { id: string }
type Link = { recipeId: string; itemId: string; defaultAmount: number }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $items: { state: { rows: Row[] }; reset: (rows: Row[]) => void; client: { updateMany: (...args: never[]) => unknown } }
  $recipes: { state: { rows: Row[] }; reset: (rows: Row[]) => void }
  $tags: { state: { rows: Row[] }; reset: (rows: Row[]) => void }
  $vendors: { state: { rows: Row[] }; reset: (rows: Row[]) => void }
  $itemTags: { state: { rows: { itemId: string; tagId: string }[] } }
  $itemVendors: { state: { rows: { itemId: string; vendorId: string }[] } }
  $extra: { links: Link[]; failCreateMany: boolean }
  $logs: InventoryLogFake
  $probe: { calls: string[]; depth: number; lockSql: string[] }
  $txLog: QueryLog
  $groups: ItemGroupFake
}
const world = handles.$world
const extra = handles.$extra

const OWNER = 'user_owner'
const VIC = 'user_vic'
const MAY = 'user_may'
const OTHER = 'user_other'
const HOME = 'loc_home'
const OFFICE = 'loc_office'
const FAR_LOC = 'loc_far'
const BAG = 'item_bag'
const BOTTLE = 'item_bottle'
const GRAMS = 'item_grams'
const ML = 'item_ml'
const CUP = 'item_cup'
const LOOSE = 'item_loose'
const FAR = 'item_far'
const BREAKFAST = 'rec_breakfast'
const FRUIT = 'tag_fruit'
const DRY = 'tag_dry'
const FAR_TAG = 'tag_far'
const SHOP = 'ven_shop'
const MARKET = 'ven_market'
const FAR_SHOP = 'ven_far'
const T0 = new Date('2026-01-01T00:00:00.000Z')

function item(id: string, over: Record<string, unknown> = {}, householdId = 'hh_1'): Row {
  return {
    id,
    householdId,
    name: id,
    names: { en: id },
    targetUnit: 'package',
    packageUnit: null,
    packageUnitNames: {},
    measurementUnit: null,
    measurementUnitNames: {},
    amountPerPackage: null,
    consumeAmount: 1,
    estimatedDueDays: null,
    expirationThreshold: null,
    expirationMode: 'disabled',
    consumable: true,
    note: null,
    wikidataUrl: null,
    createdAt: T0,
    updatedAt: T0,
    ...over,
  }
}

function stockAt(itemId: string, locationId: string, over: Record<string, unknown> = {}) {
  return makeStock({
    id: `st_${itemId}_${locationId}`,
    itemId,
    locationId,
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    isActive: true,
    ...over,
  })
}

function seed() {
  world.reset()
  const both = [BAG, BOTTLE, GRAMS, ML, CUP]
  world.stock.reset(
    [
      { id: HOME, householdId: 'hh_1' },
      { id: OFFICE, householdId: 'hh_1' },
      { id: FAR_LOC, householdId: 'hh_2' },
    ],
    [
      ...both.flatMap((id) => [stockAt(id, HOME), stockAt(id, OFFICE, { targetQuantity: 5, refillThreshold: 2 })]),
      stockAt(LOOSE, OFFICE),
      stockAt(FAR, FAR_LOC),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh_1', OWNER), householdRow('hh_2', OTHER)],
    householdMembers: [
      householdMemberRow('hh_1', OWNER, 'owner'),
      householdMemberRow('hh_1', VIC, 'manager'),
      householdMemberRow('hh_1', MAY, 'member'),
      householdMemberRow('hh_2', OTHER, 'owner'),
      householdMemberRow('hh_2', OWNER, 'member'),
    ],
    locationMembers: [
      locationMemberRow(HOME, OWNER, 'organizer'),
      locationMemberRow(OFFICE, OWNER, 'organizer'),
      locationMemberRow(HOME, VIC, 'viewer'),
      locationMemberRow(OFFICE, VIC, 'participant'),
      locationMemberRow(HOME, MAY, 'participant'),
      locationMemberRow(OFFICE, MAY, 'viewer'),
      locationMemberRow(FAR_LOC, OTHER, 'organizer'),
      // A real role in the OTHER household, so a call naming FAR_LOC is
      // refused for the household, not for the role.
      locationMemberRow(FAR_LOC, OWNER, 'participant'),
    ],
  })
  world.setActiveHousehold(OWNER, 'hh_1')
  handles.$items.reset([
    item(BAG, { packageUnit: 'bag', packageUnitNames: { en: 'bag', tw: '袋' } }),
    item(BOTTLE, { packageUnit: 'bottle', packageUnitNames: { en: 'bottle' }, consumeAmount: 2 }),
    item(GRAMS, { targetUnit: 'measurement', measurementUnit: 'g', measurementUnitNames: { en: 'g' } }),
    item(ML, { targetUnit: 'measurement', measurementUnit: 'ml', measurementUnitNames: { en: 'ml' } }),
    item(CUP, { consumable: false }),
    item(LOOSE),
    item(FAR, {}, 'hh_2'),
  ])
  handles.$recipes.reset([{ id: BREAKFAST, householdId: 'hh_1', name: 'Breakfast', names: { en: 'Breakfast' } }])
  extra.links = [
    { recipeId: BREAKFAST, itemId: BAG, defaultAmount: 1 },
    { recipeId: BREAKFAST, itemId: LOOSE, defaultAmount: 1 },
  ]
  extra.failCreateMany = false
  // Tags and vendors (issue #715): FRUIT and DRY are hh_1's, FAR_TAG and
  // FAR_SHOP hh_2's. BAG has FRUIT and DRY and SHOP; LOOSE has FRUIT and SHOP.
  handles.$tags.reset([
    { id: FRUIT, householdId: 'hh_1', name: 'fruit' },
    { id: DRY, householdId: 'hh_1', name: 'dry' },
    { id: FAR_TAG, householdId: 'hh_2', name: 'far' },
  ])
  handles.$vendors.reset([
    { id: SHOP, householdId: 'hh_1', name: 'Shop' },
    { id: MARKET, householdId: 'hh_1', name: 'Market' },
    { id: FAR_SHOP, householdId: 'hh_2', name: 'Far shop' },
  ])
  handles.$itemTags.state.rows = [
    { itemId: BAG, tagId: FRUIT },
    { itemId: BAG, tagId: DRY },
    { itemId: LOOSE, tagId: FRUIT },
  ]
  handles.$itemVendors.state.rows = [
    { itemId: BAG, vendorId: SHOP },
    { itemId: LOOSE, vendorId: SHOP },
  ]
  handles.$logs.reset()
  handles.$probe.calls = []
  handles.$probe.lockSql = []
}

beforeEach(seed)

/** Every store a bulk edit could write, as one comparable value. */
function snapshot() {
  return JSON.stringify({
    items: handles.$items.state.rows,
    recipes: handles.$recipes.state.rows,
    links: extra.links,
    itemTags: handles.$itemTags.state.rows,
    itemVendors: handles.$itemVendors.state.rows,
    stocks: world.stock.state.itemStocks,
    locations: world.stock.state.locations,
    logs: handles.$logs.state.logs,
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })
async function run(input: Record<string, unknown>, userId = OWNER, context: Partial<Context> = {}) {
  const res = await server.executeOperation(
    {
      query: `mutation ($input: BulkUpdateItemsInput!) {
        bulkUpdateItems(input: $input) { id consumable consumeAmount targetUnit estimatedDueDays expirationThreshold }
      }`,
      variables: { input },
    },
    { contextValue: { userId, ...context } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

type Result = Awaited<ReturnType<typeof run>>

/** A refused call: the code, the reason when given, and NOTHING written. */
async function expectRefused(
  input: Record<string, unknown>,
  code: string,
  reason?: string,
  userId = OWNER,
  context: Partial<Context> = {},
): Promise<Result> {
  const before = snapshot()
  const result = await run(input, userId, context)
  const error = result.errors?.[0]
  expect(error?.extensions?.code, error?.message).toBe(code)
  if (reason !== undefined) expect(error?.extensions?.reason).toBe(reason)
  expect(snapshot()).toBe(before)
  return result
}

/** A call that passed every check and was written. */
function expectPassedChecks(result: Result) {
  expect(result.errors, result.errors?.[0]?.message).toBeUndefined()
}

const itemRow = (id: string) => {
  const row = handles.$items.state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no item ${id}`)
  return row
}
const stockRow = (itemId: string, locationId: string) => {
  const row = world.stock.state.itemStocks.find((s) => s.itemId === itemId && s.locationId === locationId)
  if (!row) throw new Error(`no stock ${itemId} at ${locationId}`)
  return row
}

describe('bulkUpdateItems check 1: the role (owner answer O4)', () => {
  it('a household member who is a participant here may change stock only', async () => {
    const result = await run({ itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 3 } }, MAY)
    expectPassedChecks(result)
  })

  it('the same member with one settings key is refused', async () => {
    await expectRefused(
      { itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 3 }, settings: { consumable: false } },
      'FORBIDDEN',
      undefined,
      MAY,
    )
  })

  it('the same member with stock conversions only is refused', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        stockConversions: [{ itemId: BAG, locationId: HOME, quantities: { targetQuantity: 3 } }],
      },
      'FORBIDDEN',
      undefined,
      MAY,
    )
  })

  it('a manager who is a viewer at the location is refused for stock', async () => {
    await expectRefused(
      { itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 3 } },
      'FORBIDDEN',
      undefined,
      VIC,
    )
  })

  it('a stale tab (another household shown) is refused with HOUSEHOLD_CHANGED', async () => {
    await expectRefused({ itemIds: [BAG], settings: { consumable: false } }, 'HOUSEHOLD_CHANGED', undefined, OWNER, {
      shownHouseholdId: 'hh_2',
    })
  })
})

describe('bulkUpdateItems checks 2 and 3: limits and something to write', () => {
  it('refuses 201 items', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `item_${i}`)
    await expectRefused({ itemIds: ids, settings: { consumable: false } }, 'BAD_USER_INPUT', 'BULK_LIMIT')
  })

  it('refuses no item', async () => {
    await expectRefused({ itemIds: [], settings: { consumable: false } }, 'BAD_USER_INPUT', 'BULK_LIMIT')
  })

  it('refuses a repeated item', async () => {
    await expectRefused({ itemIds: [BAG, BAG], settings: { consumable: false } }, 'BAD_USER_INPUT', 'BULK_LIMIT')
  })

  it('refuses 1001 conversions', async () => {
    const conversions = Array.from({ length: 1001 }, (_, i) => ({
      itemId: BAG,
      locationId: `loc_${i}`,
      quantities: { targetQuantity: 1 },
    }))
    await expectRefused({ itemIds: [BAG], stockConversions: conversions }, 'BAD_USER_INPUT', 'BULK_LIMIT')
  })

  it('refuses a call with nothing to change', async () => {
    await expectRefused({ itemIds: [BAG] }, 'BAD_USER_INPUT', 'NOTHING_TO_CHANGE')
    await expectRefused({ itemIds: [BAG], settings: {} }, 'BAD_USER_INPUT', 'NOTHING_TO_CHANGE')
    // `null` on a NOT NULL setting means "not changed"
    await expectRefused({ itemIds: [BAG], settings: { consumable: null } }, 'BAD_USER_INPUT', 'NOTHING_TO_CHANGE')
    await expectRefused(
      { itemIds: [BAG], locationId: HOME, stock: { targetQuantity: null } },
      'BAD_USER_INPUT',
      'NOTHING_TO_CHANGE',
    )
  })

  it('counts null on a nullable setting as a change (it clears the value)', async () => {
    expectPassedChecks(await run({ itemIds: [BAG], settings: { estimatedDueDays: null } }))
  })
})

describe('bulkUpdateItems checks 4 to 6: items and the location', () => {
  it('refuses an item of the other household', async () => {
    await expectRefused({ itemIds: [BAG, FAR], settings: { consumable: false } }, 'FORBIDDEN')
  })

  it('refuses an unknown item id', async () => {
    await expectRefused({ itemIds: [BAG, 'item_nobody'], settings: { consumable: false } }, 'BAD_USER_INPUT')
  })

  it('refuses stock without a location, and a location without stock', async () => {
    await expectRefused({ itemIds: [BAG], stock: { targetQuantity: 3 } }, 'BAD_USER_INPUT')
    await expectRefused({ itemIds: [BAG], locationId: HOME, settings: { consumable: false } }, 'BAD_USER_INPUT')
  })

  it('refuses a location of the other household, where the caller is a participant', async () => {
    await expectRefused({ itemIds: [BAG], locationId: FAR_LOC, stock: { targetQuantity: 3 } }, 'FORBIDDEN')
  })

  it('does not check the location when stock writes nothing there', async () => {
    // VIC is only a viewer at Home; LOOSE is not stocked at Home
    expectPassedChecks(
      await run({ itemIds: [BAG], settings: { expirationMode: 'date' }, locationId: HOME, stock: {} }, VIC),
    )
    expectPassedChecks(
      await run({ itemIds: [LOOSE], settings: { expirationMode: 'date' }, locationId: HOME, stock: { isActive: null } }),
    )
  })

  it('refuses a picked item that is not stocked at the location, and names it', async () => {
    const result = await expectRefused(
      { itemIds: [BAG, LOOSE], locationId: HOME, stock: { targetQuantity: 3 } },
      'BAD_USER_INPUT',
      'NOT_STOCKED_HERE',
    )
    expect(result.errors?.[0]?.extensions?.itemIds).toEqual([LOOSE])
  })
})

describe('bulkUpdateItems checks 7 and 8: per-item overrides and values', () => {
  it('refuses perItem without Consumable off', async () => {
    await expectRefused(
      { itemIds: [GRAMS], settings: { expirationMode: 'date' }, perItem: [{ itemId: GRAMS, targetUnit: 'package' }] },
      'BAD_USER_INPUT',
    )
  })

  it("refuses a perItem targetUnit other than 'package'", async () => {
    await expectRefused(
      { itemIds: [GRAMS], settings: { consumable: false }, perItem: [{ itemId: GRAMS, targetUnit: 'measurement' }] },
      'BAD_USER_INPUT',
    )
  })

  it('refuses perItem together with settings.consumeAmount', async () => {
    await expectRefused(
      {
        itemIds: [GRAMS],
        settings: { consumable: false, consumeAmount: 1 },
        perItem: [{ itemId: GRAMS, consumeAmount: 0.5 }],
      },
      'BAD_USER_INPUT',
    )
  })

  it('refuses a perItem row for an item that is not picked', async () => {
    await expectRefused(
      { itemIds: [GRAMS], settings: { consumable: false }, perItem: [{ itemId: ML, targetUnit: 'package' }] },
      'BAD_USER_INPUT',
    )
  })

  it('refuses an unknown name language in the package unit', async () => {
    await expectRefused(
      { itemIds: [BAG], settings: { packageUnitNames: [{ lang: 'xx', value: 'box' }] } },
      'BAD_USER_INPUT',
      'UNKNOWN_NAME_LANGUAGE',
    )
  })

  it('refuses a consume amount of 0 or less, in settings and in perItem', async () => {
    await expectRefused({ itemIds: [BAG], settings: { consumeAmount: 0 } }, 'BAD_USER_INPUT')
    await expectRefused({ itemIds: [BAG], settings: { consumeAmount: -1 } }, 'BAD_USER_INPUT')
    await expectRefused(
      { itemIds: [GRAMS], settings: { consumable: false }, perItem: [{ itemId: GRAMS, consumeAmount: 0 }] },
      'BAD_USER_INPUT',
    )
  })

  it('refuses an unknown expiration mode', async () => {
    await expectRefused(
      { itemIds: [BAG], settings: { expirationMode: 'weekly' } },
      'BAD_USER_INPUT',
      'UNKNOWN_EXPIRATION_MODE',
    )
  })
})

describe('bulkUpdateItems check 9: stock conversions', () => {
  it('refuses a conversion for an item that is not picked', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumable: false },
        stockConversions: [{ itemId: BOTTLE, locationId: HOME, quantities: { targetQuantity: 3 } }],
      },
      'BAD_USER_INPUT',
    )
  })

  it('refuses the whole call when one conversion is at a location where the caller is a viewer', async () => {
    // VIC is a participant at Office and a viewer at Home
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumable: false },
        stockConversions: [
          { itemId: BAG, locationId: OFFICE, quantities: { targetQuantity: 3 } },
          { itemId: BAG, locationId: HOME, quantities: { targetQuantity: 3 } },
        ],
      },
      'FORBIDDEN',
      undefined,
      VIC,
    )
  })

  it('refuses a conversion that sets a field stock also sets at that location', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        locationId: HOME,
        stock: { targetQuantity: 3 },
        settings: { consumable: false },
        stockConversions: [{ itemId: BAG, locationId: HOME, quantities: { targetQuantity: 3 } }],
      },
      'BAD_USER_INPUT',
    )
    await expectRefused(
      {
        itemIds: [BAG],
        locationId: HOME,
        stock: { isActive: false },
        settings: { consumable: false },
        stockConversions: [{ itemId: BAG, locationId: HOME, quantities: { targetQuantity: 3, isActive: true } }],
      },
      'BAD_USER_INPUT',
    )
  })

  it('user can turn Consumable and Active here off together for an item with opened stock here', async () => {
    // Given GRAMS has 250 g opened at Home, so Consumable off converts its Home row
    Object.assign(stockRow(GRAMS, HOME), { unpackedQuantity: 250, packedQuantity: 0 })

    // When Consumable off and Active here off are saved for GRAMS and BAG at Home
    const result = await run({
      itemIds: [GRAMS, BAG],
      settings: { consumable: false },
      perItem: [{ itemId: GRAMS, targetUnit: 'package', consumeAmount: 1 }],
      locationId: HOME,
      stock: { isActive: false },
      stockConversions: [
        {
          itemId: GRAMS,
          locationId: HOME,
          quantities: { targetQuantity: 1, refillThreshold: 1, packedQuantity: 1, unpackedQuantity: 0 },
        },
      ],
    })

    // Then the call is saved: GRAMS' Home row has the conversion AND Active here off
    expectPassedChecks(result)
    expect(stockRow(GRAMS, HOME)).toMatchObject({
      targetQuantity: 1,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      isActive: false,
    })
    // BAG, with no conversion, gets Active here off from `stock`
    expect(stockRow(BAG, HOME)).toMatchObject({ isActive: false, targetQuantity: 2 })
    // The other location keeps its rows
    expect(stockRow(GRAMS, OFFICE)).toMatchObject({ isActive: true, targetQuantity: 5 })
  })

  it('refuses a conversion for an item and location with no stock row, and names the item', async () => {
    // LOOSE is stocked at Office only
    const result = await expectRefused(
      {
        itemIds: [LOOSE],
        settings: { consumable: false },
        stockConversions: [{ itemId: LOOSE, locationId: HOME, quantities: { targetQuantity: 1 } }],
      },
      'BAD_USER_INPUT',
      'NOT_STOCKED_HERE',
    )
    expect(result.errors?.[0]?.extensions?.itemIds).toEqual([LOOSE])
  })

  it('refuses stock conversions without Consumable off', async () => {
    const conversion = { itemId: BAG, locationId: OFFICE, quantities: { targetQuantity: 3 } }
    await expectRefused({ itemIds: [BAG], stockConversions: [conversion] }, 'BAD_USER_INPUT')
    await expectRefused(
      { itemIds: [BAG], settings: { expirationMode: 'date' }, stockConversions: [conversion] },
      'BAD_USER_INPUT',
    )
  })

  it('refuses the same item and location twice', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumable: false },
        stockConversions: [
          { itemId: BAG, locationId: OFFICE, quantities: { targetQuantity: 3 } },
          { itemId: BAG, locationId: OFFICE, quantities: { targetQuantity: 4 } },
        ],
      },
      'BAD_USER_INPUT',
    )
  })
})

describe('bulkUpdateItems check 9b: the same tracking unit (owner answer O2)', () => {
  it('refuses a target for items in "g" and "ml"', async () => {
    await expectRefused(
      { itemIds: [GRAMS, ML], locationId: HOME, stock: { targetQuantity: 3 } },
      'BAD_USER_INPUT',
      'UNITS_DIFFER',
    )
  })

  it('refuses a consume amount for a package item and a "g" item', async () => {
    await expectRefused({ itemIds: [BAG, GRAMS], settings: { consumeAmount: 2 } }, 'BAD_USER_INPUT', 'UNITS_DIFFER')
  })

  it('takes a target for items in "bag" and "bottle" packages', async () => {
    expectPassedChecks(await run({ itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 3 } }))
  })

  it('does not apply the rule to a change with no number (Active here)', async () => {
    expectPassedChecks(await run({ itemIds: [GRAMS, ML], locationId: HOME, stock: { isActive: false } }))
  })
})

describe('bulkUpdateItems check 10: whole numbers for a non-consumable item (B11)', () => {
  it('refuses a fraction in stock for a stored non-consumable item', async () => {
    await expectRefused(
      { itemIds: [CUP], locationId: HOME, stock: { targetQuantity: 1.5 } },
      'BAD_USER_INPUT',
      'INVALID_STOCK_CONVERSION',
    )
  })

  it('refuses a fraction in a conversion when Consumable turns off', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumable: false },
        stockConversions: [{ itemId: BAG, locationId: OFFICE, quantities: { refillThreshold: 0.5 } }],
      },
      'BAD_USER_INPUT',
      'INVALID_STOCK_CONVERSION',
    )
  })

  it('takes a fraction for a consumable item', async () => {
    expectPassedChecks(await run({ itemIds: [BAG], locationId: HOME, stock: { targetQuantity: 1.5 } }))
  })
})

// ─── The amounts (bulk edit polish, plan task A.3) ──────────────────────────
//
// `stock.packedQuantity` and `stock.unpackedQuantity`: location fields, like
// the target (design 2026-12-05-bulk-edit-polish-design.md, section 4).

describe('bulkUpdateItems: the checks of the amounts (bulk edit polish)', () => {
  it('a household member who is a participant here may set packedQuantity only', async () => {
    // Given MAY is a household member (no manager role) and a participant at Home
    const result = await run({ itemIds: [BAG, BOTTLE], locationId: HOME, stock: { packedQuantity: 2 } }, MAY)

    // Then the call passes the checks
    expectPassedChecks(result)
  })

  it('refuses amounts together with a stock conversion', async () => {
    const result = await expectRefused(
      {
        itemIds: [GRAMS],
        settings: { consumable: false },
        locationId: HOME,
        stock: { packedQuantity: 2 },
        stockConversions: [{ itemId: GRAMS, locationId: OFFICE, quantities: { targetQuantity: 3, unpackedQuantity: 0 } }],
      },
      'BAD_USER_INPUT',
    )
    expect(result.errors?.[0]?.message).toBe('Amounts cannot be sent with stock conversions.')
  })

  it('refuses unpackedQuantity for items in "g" and "ml"', async () => {
    await expectRefused(
      { itemIds: [GRAMS, ML], locationId: HOME, stock: { unpackedQuantity: 5 } },
      'BAD_USER_INPUT',
      'UNITS_DIFFER',
    )
  })

  it('takes packedQuantity for items in "g" and "ml" (a package is a package)', async () => {
    expectPassedChecks(await run({ itemIds: [GRAMS, ML], locationId: HOME, stock: { packedQuantity: 2 } }))
  })

  it('refuses unpackedQuantity other than 0 for a non-consumable item', async () => {
    await expectRefused(
      { itemIds: [CUP], locationId: HOME, stock: { unpackedQuantity: 2 } },
      'BAD_USER_INPUT',
      'INVALID_STOCK_CONVERSION',
    )
  })

  it('takes unpackedQuantity 0 for a non-consumable item', async () => {
    expectPassedChecks(await run({ itemIds: [CUP], locationId: HOME, stock: { unpackedQuantity: 0 } }))
  })

  it('refuses a fraction in packedQuantity for a non-consumable item', async () => {
    const result = await expectRefused(
      { itemIds: [CUP], locationId: HOME, stock: { packedQuantity: 1.5 } },
      'BAD_USER_INPUT',
      'INVALID_STOCK_CONVERSION',
    )
    expect(result.errors?.[0]?.message).toMatch(/packedQuantity must be a whole number for a non-consumable item/)
  })

  it('takes a fraction in packedQuantity for a consumable item', async () => {
    expectPassedChecks(await run({ itemIds: [BAG], locationId: HOME, stock: { packedQuantity: 1.5 } }))
  })

  it('refuses a packedQuantity below 0', async () => {
    await expectRefused(
      { itemIds: [BAG], locationId: HOME, stock: { packedQuantity: -1 } },
      'BAD_USER_INPUT',
      'INVALID_STOCK_CONVERSION',
    )
  })

  it('refuses a fraction in packedQuantity for an item that ENDS not consumable', async () => {
    // Given BAG is consumable now, and the same call turns Consumable off
    await expectRefused(
      { itemIds: [BAG], settings: { consumable: false }, locationId: HOME, stock: { packedQuantity: 1.5 } },
      'BAD_USER_INPUT',
      'INVALID_STOCK_CONVERSION',
    )
  })
})

// ─── The amount write and its logs (bulk edit polish, plan task A.4) ────────
//
// Each picked item whose on-hand total changes gets ONE `stockCount` log row,
// the same rule as `upsertItemStock` (`stockCountChange`, read after the
// write). The fixture gives each item a DIFFERENT starting amount, so a log
// whose `delta` came from another item's row, or from no row, shows.

describe('bulkUpdateItems: the amount write and its logs (bulk edit polish)', () => {
  const logs = () => handles.$logs.state.logs
  const probe = handles.$probe

  /** BAG, BOTTLE and CUP at Home hold 1, 2 and 5 packages. */
  function givenPacked() {
    stockRow(BAG, HOME).packedQuantity = 1
    stockRow(BOTTLE, HOME).packedQuantity = 2
    stockRow(CUP, HOME).packedQuantity = 5
  }

  it('user can set one packed amount: each changed item gets ONE log row with its own delta', async () => {
    // Given BAG, BOTTLE and CUP at Home hold 1, 2 and 5 packages
    givenPacked()

    // When the owner sets packed 2 for all three at Home
    const result = await run({ itemIds: [BAG, BOTTLE, CUP], locationId: HOME, stock: { packedQuantity: 2 } })

    // Then every row holds 2, and the Office rows keep their amount
    expectPassedChecks(result)
    for (const id of [BAG, BOTTLE, CUP]) expect(stockRow(id, HOME).packedQuantity).toBe(2)
    expect(stockRow(BAG, OFFICE).packedQuantity).toBe(1)
    // And two log rows: +1 for BAG, −3 for CUP, none for BOTTLE (already 2)
    expect(logs().map((l) => [l.itemId, l.delta, l.quantity])).toEqual([
      [BAG, 1, 2],
      [CUP, -3, 2],
    ])
  })

  // ── lastCheckedAt (MCP design 2026-12-06, M1; plan task 1b.4) ──
  // Every row starts from an OLD time, never null: with null, "left alone"
  // and "written as null" would look the same.
  const OLD_CHECK = new Date('2026-01-01T00:00:00.000Z')
  function givenOldChecks() {
    for (const s of world.stock.state.itemStocks) s.lastCheckedAt = OLD_CHECK
  }

  it('user setting amounts marks every picked row here as checked, and not the same items elsewhere', async () => {
    // Given every row was last checked long ago
    givenPacked()
    givenOldChecks()
    const before = Date.now()

    // When the owner sets packed 2 for BAG and BOTTLE at Home (BOTTLE
    // already holds 2: the same number still counts)
    const result = await run({ itemIds: [BAG, BOTTLE], locationId: HOME, stock: { packedQuantity: 2 } })

    // Then both Home rows are checked now
    expectPassedChecks(result)
    for (const id of [BAG, BOTTLE]) {
      expect(stockRow(id, HOME).lastCheckedAt?.getTime() ?? 0).toBeGreaterThanOrEqual(before)
    }
    // And the same items at the Office keep the old time, as does an item
    // that was not picked
    expect(stockRow(BAG, OFFICE).lastCheckedAt).toEqual(OLD_CHECK)
    expect(stockRow(BOTTLE, OFFICE).lastCheckedAt).toEqual(OLD_CHECK)
    expect(stockRow(CUP, HOME).lastCheckedAt).toEqual(OLD_CHECK)
  })

  it('a bulk edit of only the target leaves the last check time alone', async () => {
    // Given every row was last checked long ago
    givenOldChecks()

    // When the owner sets only a target at Home
    const result = await run({ itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 4 } })

    // Then the target is written, and the check time is not
    expectPassedChecks(result)
    expect(stockRow(BAG, HOME).targetQuantity).toBe(4)
    expect(stockRow(BAG, HOME).lastCheckedAt).toEqual(OLD_CHECK)
    expect(stockRow(BOTTLE, HOME).lastCheckedAt).toEqual(OLD_CHECK)
  })

  it('each log row names the caller, the location and the stock count key', async () => {
    givenPacked()

    const result = await run({ itemIds: [BAG, CUP], locationId: HOME, stock: { packedQuantity: 2 } }, MAY)

    expectPassedChecks(result)
    expect(logs()).toHaveLength(2)
    for (const log of logs()) {
      expect(log).toMatchObject({ userId: MAY, locationId: HOME, logKey: 'stockCount', note: null, logParams: null })
      expect(log.occurredAt).toBeInstanceOf(Date)
    }
    // One time for the whole call
    expect(new Set(logs().map((l) => l.occurredAt?.getTime())).size).toBe(1)
  })

  it('the log counts in packages and uses the item\'s amountPerPackage', async () => {
    // Given GRAMS has 500 g per package, and Home holds 1 package and 250 g
    Object.assign(itemRow(GRAMS), { amountPerPackage: 500 })
    Object.assign(stockRow(GRAMS, HOME), { packedQuantity: 1, unpackedQuantity: 250 })

    // When the owner sets the unpacked amount to 0
    const result = await run({ itemIds: [GRAMS], locationId: HOME, stock: { unpackedQuantity: 0 } })

    // Then the log says −0.5 packages, and 1 package left
    expectPassedChecks(result)
    expect(logs().map((l) => [l.itemId, l.delta, l.quantity])).toEqual([[GRAMS, -0.5, 1]])
  })

  it('a target-only call writes no log, and takes no lock', async () => {
    givenPacked()

    const result = await run({ itemIds: [BAG, BOTTLE, CUP], locationId: HOME, stock: { targetQuantity: 4 } })

    expectPassedChecks(result)
    expect(logs()).toEqual([])
    expect(probe.calls).toEqual([])
  })

  it('the lock, the reads and the log write run inside the transaction, the lock first, in itemId order', async () => {
    givenPacked()
    const findMany = prisma.itemStock.findMany.bind(prisma.itemStock)
    const spy = vi.spyOn(prisma.itemStock, 'findMany').mockImplementation((async (args: unknown) => {
      probe.calls.push(probe.depth > 0 ? 'read in transaction' : 'read outside a transaction')
      return findMany(args as Parameters<typeof findMany>[0])
    }) as typeof prisma.itemStock.findMany)

    const createMany = handles.$logs.client.createMany
    const logSpy = vi.spyOn(prisma.inventoryLog, 'createMany').mockImplementation((async (args: unknown) => {
      probe.calls.push(probe.depth > 0 ? 'logs in transaction' : 'logs outside a transaction')
      return createMany(args as Parameters<typeof createMany>[0])
    }) as unknown as typeof prisma.inventoryLog.createMany)

    const result = await run({ itemIds: [BAG, CUP], locationId: HOME, stock: { packedQuantity: 2 } })
    spy.mockRestore()
    logSpy.mockRestore()

    // Then: check 6 reads outside; then the lock, the before read, the after
    // read and the log write, all inside the transaction. (A log written after
    // the commit would survive a later failure; the rollback test below cannot
    // see that, because a throw stops the code before such a write.)
    expectPassedChecks(result)
    expect(probe.calls).toEqual([
      'read outside a transaction',
      'lock in transaction',
      'read in transaction',
      'read in transaction',
      'logs in transaction',
    ])
    expect(probe.lockSql).toHaveLength(1)
    expect(probe.lockSql[0]).toMatch(/FROM "ItemStock" WHERE "itemId" IN \(\?\) AND "locationId" = \? ORDER BY "itemId" COLLATE "C" FOR UPDATE/)
  })

  it('a throw later in the transaction rolls the logs back', async () => {
    // Given the recipe list write fails AFTER the amount write and its logs
    givenPacked()
    extra.failCreateMany = true
    const before = snapshot()

    const result = await run({
      itemIds: [BAG, CUP],
      locationId: HOME,
      stock: { packedQuantity: 2 },
      recipeUpdates: [{ recipeId: BREAKFAST, items: [{ itemId: BAG, defaultAmount: 3 }] }],
    })

    // Then the call fails, the lock had run, and no row and no log is left
    expect(result.errors?.[0]?.message).toMatch(/createMany failed/)
    expect(probe.calls).toEqual(['lock in transaction'])
    expect(snapshot()).toBe(before)
    expect(logs()).toEqual([])
  })
})

describe('bulkUpdateItems check 11: the recipe lists', () => {
  it('refuses a recipe list that attaches a non-consumable item', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumable: false },
        recipeUpdates: [
          {
            recipeId: BREAKFAST,
            items: [
              { itemId: LOOSE, defaultAmount: 1 },
              { itemId: CUP, defaultAmount: 1 },
            ],
          },
        ],
      },
      'BAD_USER_INPUT',
      'NOT_CONSUMABLE',
    )
  })

  it('refuses a picked item turned off that a recipe list attaches', async () => {
    // BOTTLE is in no recipe; the list would ADD it while it turns off
    await expectRefused(
      {
        itemIds: [BOTTLE],
        settings: { consumable: false },
        recipeUpdates: [{ recipeId: BREAKFAST, items: [{ itemId: BOTTLE, defaultAmount: 1 }] }],
      },
      'BAD_USER_INPUT',
      'NOT_CONSUMABLE',
    )
  })

  it('refuses the same recipe twice', async () => {
    const update = { recipeId: BREAKFAST, items: [{ itemId: BAG, defaultAmount: 2 }] }
    await expectRefused(
      { itemIds: [BAG], settings: { consumeAmount: 2 }, recipeUpdates: [update, update] },
      'BAD_USER_INPUT',
    )
  })

  it('refuses the same item twice in one recipe list', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumeAmount: 2 },
        recipeUpdates: [
          {
            recipeId: BREAKFAST,
            items: [
              { itemId: BAG, defaultAmount: 2 },
              { itemId: BAG, defaultAmount: 3 },
            ],
          },
        ],
      },
      'BAD_USER_INPUT',
    )
  })

  it('refuses a recipe of no household row', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        settings: { consumeAmount: 2 },
        recipeUpdates: [{ recipeId: 'rec_nobody', items: [{ itemId: BAG, defaultAmount: 2 }] }],
      },
      'NOT_FOUND',
    )
  })
})

describe('bulkUpdateItems: the write (task A.5)', () => {
  it('user can change a setting on every picked item, and an item not picked keeps its value', async () => {
    // Given BAG, BOTTLE and LOOSE, with only BAG and BOTTLE picked
    // When the expiration settings change for the two
    const result = await run({
      itemIds: [BAG, BOTTLE],
      settings: { expirationMode: 'date', expirationThreshold: 3, consumeAmount: 4 },
    })

    // Then both picked items hold them, in one answer in the picked order
    expectPassedChecks(result)
    expect(result.data?.bulkUpdateItems).toEqual([
      expect.objectContaining({ id: BAG, consumeAmount: 4, expirationThreshold: 3 }),
      expect.objectContaining({ id: BOTTLE, consumeAmount: 4, expirationThreshold: 3 }),
    ])
    for (const id of [BAG, BOTTLE]) {
      expect(itemRow(id)).toMatchObject({ expirationMode: 'date', expirationThreshold: 3, consumeAmount: 4 })
    }
    // And LOOSE keeps its own
    expect(itemRow(LOOSE)).toMatchObject({ expirationMode: 'disabled', expirationThreshold: null, consumeAmount: 1 })
  })

  it('user can change the state at one location, and the other location keeps its numbers', async () => {
    // Given BAG and BOTTLE stocked at Home (2 / 1) and Office (5 / 2)
    const result = await run({
      itemIds: [BAG, BOTTLE],
      locationId: HOME,
      stock: { targetQuantity: 4, refillThreshold: 3, isActive: false },
    })

    expectPassedChecks(result)
    for (const id of [BAG, BOTTLE]) {
      expect(stockRow(id, HOME)).toMatchObject({ targetQuantity: 4, refillThreshold: 3, isActive: false })
      expect(stockRow(id, OFFICE)).toMatchObject({ targetQuantity: 5, refillThreshold: 2, isActive: true })
    }
    // And an item not picked keeps its row at Home
    expect(stockRow(GRAMS, HOME)).toMatchObject({ targetQuantity: 2, refillThreshold: 1 })
  })

  it('user can set one package unit for every item: both languages, and the mirror', async () => {
    // Given BAG with { en: bag, tw: 袋 } and BOTTLE with { en: bottle }
    const result = await run({
      itemIds: [BAG, BOTTLE],
      settings: {
        packageUnitNames: [
          { lang: 'tw', value: '盒' },
          { lang: 'en', value: 'box' },
        ],
      },
    })

    // Then both hold the whole sent map, and the mirror is mirrorName(map), EN first
    expectPassedChecks(result)
    for (const id of [BAG, BOTTLE]) {
      expect(itemRow(id).packageUnitNames).toEqual({ en: 'box', tw: '盒' })
      expect(itemRow(id).packageUnit).toBe('box')
    }
  })

  it('an empty package unit map clears the unit', async () => {
    const result = await run({ itemIds: [BAG], settings: { packageUnitNames: [] } })

    expectPassedChecks(result)
    expect(itemRow(BAG).packageUnitNames).toEqual({})
    expect(itemRow(BAG).packageUnit).toBeNull()
  })

  it('user leaving "days from purchase" clears Expires in, and null clears Warn before', async () => {
    // Given two items with stored days and a stored warning
    for (const id of [BAG, BOTTLE]) {
      Object.assign(itemRow(id), {
        expirationMode: 'days_from_purchase',
        estimatedDueDays: 7,
        expirationThreshold: 2,
      })
    }

    // When the mode moves to "date", and both numbers are sent as null
    const result = await run({
      itemIds: [BAG, BOTTLE],
      settings: { expirationMode: 'date', estimatedDueDays: null, expirationThreshold: null },
    })

    // Then both are cleared on both items
    expectPassedChecks(result)
    for (const id of [BAG, BOTTLE]) {
      expect(itemRow(id)).toMatchObject({ expirationMode: 'date', estimatedDueDays: null, expirationThreshold: null })
    }
  })

  it('an absent key leaves Expires in alone', async () => {
    Object.assign(itemRow(BAG), { estimatedDueDays: 7 })
    const result = await run({ itemIds: [BAG], settings: { expirationThreshold: 1 } })
    expectPassedChecks(result)
    expect(itemRow(BAG).estimatedDueDays).toBe(7)
  })

  it('user turning Consumable off removes only the picked items from recipes', async () => {
    // Given BREAKFAST holding BAG (picked) and LOOSE (not picked)
    const result = await run({ itemIds: [BAG], settings: { consumable: false } })

    expectPassedChecks(result)
    expect(itemRow(BAG).consumable).toBe(false)
    expect(itemRow(LOOSE).consumable).toBe(true)
    expect(extra.links).toEqual([{ recipeId: BREAKFAST, itemId: LOOSE, defaultAmount: 1 }])
  })

  it('a recipe list that still names a picked item cannot bring it back after Consumable off', async () => {
    // Given the list sent with the change still names BAG, its own old link
    const result = await run({
      itemIds: [BAG],
      settings: { consumable: false },
      recipeUpdates: [
        {
          recipeId: BREAKFAST,
          items: [
            { itemId: BAG, defaultAmount: 1 },
            { itemId: LOOSE, defaultAmount: 2 },
          ],
        },
      ],
    })

    // Then the link delete runs after the list: BAG is out, LOOSE has its new amount
    expectPassedChecks(result)
    expect(extra.links).toEqual([{ recipeId: BREAKFAST, itemId: LOOSE, defaultAmount: 2 }])
  })

  it('user turning Consumable off moves each measurement item to packages with its own consume amount', async () => {
    // Given GRAMS (consume 1) and ML (consume 250), both in a measurement unit
    Object.assign(itemRow(ML), { consumeAmount: 250 })

    const result = await run({
      itemIds: [GRAMS, ML],
      settings: { consumable: false },
      perItem: [
        { itemId: GRAMS, targetUnit: 'package', consumeAmount: 0.5 },
        { itemId: ML, targetUnit: 'package', consumeAmount: 2 },
      ],
      stockConversions: [
        { itemId: GRAMS, locationId: OFFICE, quantities: { targetQuantity: 3, refillThreshold: 1, unpackedQuantity: 0 } },
      ],
    })

    expectPassedChecks(result)
    expect(itemRow(GRAMS)).toMatchObject({ targetUnit: 'package', consumeAmount: 0.5, consumable: false })
    expect(itemRow(ML)).toMatchObject({ targetUnit: 'package', consumeAmount: 2, consumable: false })
    // And the conversion wrote its row, and only that row
    expect(stockRow(GRAMS, OFFICE)).toMatchObject({ targetQuantity: 3, refillThreshold: 1, unpackedQuantity: 0 })
    expect(stockRow(GRAMS, HOME)).toMatchObject({ targetQuantity: 2, refillThreshold: 1 })
  })

  it('a failure inside the transaction rolls back every write', async () => {
    // Given the recipe list write fails AFTER the item, stock and conversion writes
    extra.failCreateMany = true
    const before = snapshot()

    const result = await run({
      itemIds: [BAG],
      settings: { consumable: false },
      locationId: HOME,
      stock: { isActive: false },
      stockConversions: [
        { itemId: BAG, locationId: OFFICE, quantities: { targetQuantity: 5, refillThreshold: 2, unpackedQuantity: 0 } },
      ],
      recipeUpdates: [{ recipeId: BREAKFAST, items: [{ itemId: LOOSE, defaultAmount: 3 }] }],
    })

    // Then the call fails and every store is as it was
    expect(result.errors?.[0]?.message).toMatch(/createMany failed/)
    expect(snapshot()).toBe(before)
  })

  it('a household member who is a participant here can change the target and refill', async () => {
    const result = await run(
      { itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 4, refillThreshold: 1 } },
      MAY,
    )

    expectPassedChecks(result)
    for (const id of [BAG, BOTTLE]) {
      expect(stockRow(id, HOME)).toMatchObject({ targetQuantity: 4, refillThreshold: 1 })
    }
  })
})

// ─── Live events (task A.6) ──────────────────────────────────────────────────
//
// A recording listener on the default bus. For each event it notes whether a
// `$transaction` callback was still running, which is how "published after
// the commit" is checked: `prisma.$transaction` is wrapped to count depth.

describe('bulkUpdateItems: live events (task A.6)', () => {
  type Seen = { event: ChangeEvent; inTransaction: boolean }
  let seen: Seen[] = []
  let depth = 0
  let unsubscribe: () => void = () => {}

  beforeEach(() => {
    seen = []
    depth = 0
    const client = prisma as unknown as { $transaction: (...args: unknown[]) => Promise<unknown> }
    const original = client.$transaction.bind(client)
    vi.spyOn(client, '$transaction').mockImplementation(async (...args: unknown[]) => {
      depth += 1
      try {
        return await original(...args)
      } finally {
        depth -= 1
      }
    })
    unsubscribe = liveEvents.subscribe((event) => {
      seen.push({ event, inTransaction: depth > 0 })
    })
  })

  afterEach(() => {
    unsubscribe()
    vi.restoreAllMocks()
  })

  const kinds = () => seen.map((s) => [s.event.kind, s.event.locationId])

  it('a settings change publishes CATALOG once, for the household, after the commit', async () => {
    const result = await run({ itemIds: [BAG, BOTTLE], settings: { consumable: false } })

    expectPassedChecks(result)
    expect(kinds()).toEqual([['CATALOG', null]])
    expect(seen[0]?.event.householdId).toBe('hh_1')
    expect(seen.map((s) => s.inTransaction)).toEqual([false])
  })

  it("a member's stock-only change publishes STOCK at that location and no CATALOG", async () => {
    const result = await run({ itemIds: [BAG, BOTTLE], locationId: HOME, stock: { targetQuantity: 3 } }, MAY)

    expectPassedChecks(result)
    expect(kinds()).toEqual([['STOCK', HOME]])
    expect(seen[0]?.event.householdId).toBe('hh_1')
  })

  it('STOCK goes to the stock location and every conversion location, each once', async () => {
    // Given stock at Home and conversions for two items at Office
    const result = await run({
      itemIds: [BAG, BOTTLE],
      settings: { consumable: false },
      locationId: HOME,
      stock: { isActive: true },
      stockConversions: [
        { itemId: BAG, locationId: OFFICE, quantities: { targetQuantity: 5, unpackedQuantity: 0 } },
        { itemId: BOTTLE, locationId: OFFICE, quantities: { targetQuantity: 5, unpackedQuantity: 0 } },
      ],
    })

    expectPassedChecks(result)
    expect(kinds()).toEqual([
      ['CATALOG', null],
      ['STOCK', HOME],
      ['STOCK', OFFICE],
    ])
    expect(seen.every((s) => !s.inTransaction)).toBe(true)
  })

  it('a recipe list change alone publishes CATALOG', async () => {
    const result = await run({
      itemIds: [BAG],
      recipeUpdates: [{ recipeId: BREAKFAST, items: [{ itemId: BAG, defaultAmount: 3 }] }],
    })

    expectPassedChecks(result)
    expect(kinds()).toEqual([['CATALOG', null]])
  })

  it('a NOT NULL setting sent as null writes no item row and publishes no CATALOG', async () => {
    const updateMany = vi.spyOn(handles.$items.client, 'updateMany')

    const result = await run({
      itemIds: [BAG],
      settings: { consumable: null, consumeAmount: null, expirationMode: null },
      locationId: HOME,
      stock: { isActive: false },
    })

    expectPassedChecks(result)
    expect(updateMany).not.toHaveBeenCalled()
    expect(kinds()).toEqual([['STOCK', HOME]])
  })

  it('publishes nothing when the transaction throws', async () => {
    extra.failCreateMany = true

    const result = await run({
      itemIds: [BAG],
      settings: { consumable: false },
      locationId: HOME,
      stock: { isActive: false },
      recipeUpdates: [{ recipeId: BREAKFAST, items: [{ itemId: LOOSE, defaultAmount: 3 }] }],
    })

    expect(result.errors?.[0]?.message).toMatch(/createMany failed/)
    expect(seen).toEqual([])
  })

  it('an amount write that logged publishes STOCK and LOG at that location in ONE call, after the commit', async () => {
    // Given BAG at Home holds 1 package
    stockRow(BAG, HOME).packedQuantity = 1
    // `publishChange` sets `Location.dataUpdatedAt` in ONE `location.updateMany`
    // per call, so the count of those is the count of calls.
    const touch = vi.spyOn(prisma.location, 'updateMany')

    const result = await run({ itemIds: [BAG], locationId: HOME, stock: { packedQuantity: 3 } })

    expectPassedChecks(result)
    expect(kinds()).toEqual([
      ['STOCK', HOME],
      ['LOG', HOME],
    ])
    expect(seen.every((s) => !s.inTransaction)).toBe(true)
    expect(touch).toHaveBeenCalledTimes(1)
  })

  it('an amount write that changes no total publishes STOCK only', async () => {
    // Given BAG at Home holds 1 package already
    stockRow(BAG, HOME).packedQuantity = 1

    const result = await run({ itemIds: [BAG], locationId: HOME, stock: { packedQuantity: 1 } })

    expectPassedChecks(result)
    expect(handles.$logs.state.logs).toEqual([])
    expect(kinds()).toEqual([['STOCK', HOME]])
  })

  it('publishes nothing on a refusal', async () => {
    await expectRefused(
      { itemIds: [GRAMS, ML], locationId: HOME, stock: { targetQuantity: 3 } },
      'BAD_USER_INPUT',
      'UNITS_DIFFER',
    )
    expect(seen).toEqual([])
  })
})

// ─── Tags and vendors (issue #715) ───────────────────────────────────────────
//
// `addTagIds`, `removeTagIds`, `addVendorIds`, `removeVendorIds`: a change to
// the links of every picked item. A tag or vendor in no list stays as it is.

const tagsOf = (itemId: string) =>
  handles.$itemTags.state.rows
    .filter((l) => l.itemId === itemId)
    .map((l) => l.tagId)
    .sort()
const vendorsOf = (itemId: string) =>
  handles.$itemVendors.state.rows
    .filter((l) => l.itemId === itemId)
    .map((l) => l.vendorId)
    .sort()

describe('bulkUpdateItems: tags and vendors (issue #715)', () => {
  it('user can give a tag and a vendor to every picked item; other links stay', async () => {
    // Given BAG has FRUIT, DRY and SHOP; BOTTLE has none; LOOSE (not picked) has FRUIT and SHOP
    // When the owner adds FRUIT and MARKET to BAG and BOTTLE
    const result = await run({ itemIds: [BAG, BOTTLE], addTagIds: [FRUIT], addVendorIds: [MARKET] })

    // Then both items have FRUIT and MARKET, BAG keeps DRY and SHOP, and FRUIT is on BAG once
    expectPassedChecks(result)
    expect(tagsOf(BAG)).toEqual([DRY, FRUIT])
    expect(tagsOf(BOTTLE)).toEqual([FRUIT])
    expect(vendorsOf(BAG)).toEqual([MARKET, SHOP])
    expect(vendorsOf(BOTTLE)).toEqual([MARKET])
    // And LOOSE, not picked, is unchanged
    expect(tagsOf(LOOSE)).toEqual([FRUIT])
    expect(vendorsOf(LOOSE)).toEqual([SHOP])
  })

  it('user can remove a tag and a vendor from every picked item; unpicked items keep them', async () => {
    // When the owner removes FRUIT and SHOP from BAG and BOTTLE (BOTTLE has neither)
    const result = await run({ itemIds: [BAG, BOTTLE], removeTagIds: [FRUIT], removeVendorIds: [SHOP] })

    // Then BAG keeps only DRY, and LOOSE keeps FRUIT and SHOP
    expectPassedChecks(result)
    expect(tagsOf(BAG)).toEqual([DRY])
    expect(vendorsOf(BAG)).toEqual([])
    expect(tagsOf(LOOSE)).toEqual([FRUIT])
    expect(vendorsOf(LOOSE)).toEqual([SHOP])
  })

  it('the answer carries the new tag and vendor ids', async () => {
    const res = await server.executeOperation(
      {
        query: `mutation ($input: BulkUpdateItemsInput!) { bulkUpdateItems(input: $input) { id tagIds vendorIds } }`,
        variables: { input: { itemIds: [BOTTLE], addTagIds: [DRY], addVendorIds: [MARKET] } },
      },
      { contextValue: { userId: OWNER } as Context },
    )
    if (res.body.kind !== 'single') throw new Error('expected a single result')
    expect(res.body.singleResult.errors).toBeUndefined()
    expect(res.body.singleResult.data?.bulkUpdateItems).toEqual([{ id: BOTTLE, tagIds: [DRY], vendorIds: [MARKET] }])
  })

  it('a household member may not change tags or vendors', async () => {
    await expectRefused({ itemIds: [BAG], addTagIds: [FRUIT] }, 'FORBIDDEN', undefined, MAY)
    await expectRefused({ itemIds: [BAG], removeVendorIds: [SHOP] }, 'FORBIDDEN', undefined, MAY)
  })

  it('a household member may send empty tag lists with a stock change', async () => {
    const result = await run(
      { itemIds: [BAG], locationId: HOME, stock: { targetQuantity: 3 }, addTagIds: [], removeVendorIds: [] },
      MAY,
    )
    expectPassedChecks(result)
  })

  it('a manager may change tags and vendors', async () => {
    const result = await run({ itemIds: [BOTTLE], addTagIds: [DRY], removeVendorIds: [SHOP] }, VIC)
    expectPassedChecks(result)
    expect(tagsOf(BOTTLE)).toEqual([DRY])
  })

  it("another household's tag or vendor is refused, in add and in remove", async () => {
    await expectRefused({ itemIds: [BAG], addTagIds: [FAR_TAG] }, 'FORBIDDEN')
    await expectRefused({ itemIds: [BAG], removeTagIds: [FAR_TAG] }, 'FORBIDDEN')
    await expectRefused({ itemIds: [BAG], addVendorIds: [FAR_SHOP] }, 'FORBIDDEN')
    await expectRefused({ itemIds: [BAG], removeVendorIds: [FAR_SHOP] }, 'FORBIDDEN')
  })

  it('a tag or vendor id no row holds is refused in add, and does nothing in remove', async () => {
    await expectRefused({ itemIds: [BAG], addTagIds: ['tag_gone'] }, 'BAD_USER_INPUT')
    await expectRefused({ itemIds: [BAG], addVendorIds: ['ven_gone'] }, 'BAD_USER_INPUT')
    const before = snapshot()
    const result = await run({ itemIds: [BAG], removeTagIds: ['tag_gone'], removeVendorIds: ['ven_gone'] })
    expectPassedChecks(result)
    expect(snapshot()).toBe(before)
  })

  it('one id in both add and remove is refused with ADD_AND_REMOVE', async () => {
    await expectRefused({ itemIds: [BAG], addTagIds: [FRUIT], removeTagIds: [FRUIT] }, 'BAD_USER_INPUT', 'ADD_AND_REMOVE')
    await expectRefused(
      { itemIds: [BAG], addVendorIds: [SHOP, MARKET], removeVendorIds: [MARKET] },
      'BAD_USER_INPUT',
      'ADD_AND_REMOVE',
    )
  })

  it('more than 100 ids in one list are refused', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `tag_${i}`)
    await expectRefused({ itemIds: [BAG], removeTagIds: ids }, 'BAD_USER_INPUT', 'BULK_LIMIT')
  })

  it('only empty lists is nothing to change', async () => {
    await expectRefused(
      { itemIds: [BAG], addTagIds: [], removeTagIds: [], addVendorIds: [], removeVendorIds: [] },
      'BAD_USER_INPUT',
      'NOTHING_TO_CHANGE',
    )
  })

  it('a failed write later in the transaction keeps the links as they were', async () => {
    // Given the recipe write fails
    extra.failCreateMany = true
    await expectRefused(
      {
        itemIds: [BAG],
        addTagIds: [DRY],
        removeTagIds: [FRUIT],
        recipeUpdates: [{ recipeId: BREAKFAST, items: [{ itemId: BAG, defaultAmount: 2 }] }],
      },
      'INTERNAL_SERVER_ERROR',
    )
  })

  it('the link writes are four queries, however many items are picked', async () => {
    const log = handles.$txLog
    clearQueryLog(log)
    const input = (itemIds: string[]) => ({
      itemIds,
      addTagIds: [DRY],
      removeTagIds: [FRUIT],
      addVendorIds: [MARKET],
      removeVendorIds: [SHOP],
    })
    const expected = ['itemTag.deleteMany', 'itemTag.createMany', 'itemVendor.deleteMany', 'itemVendor.createMany']

    // When 2 items are picked, then 5
    expectPassedChecks(await run(input([BAG, BOTTLE])))
    expect(log.calls).toEqual(expected)
    clearQueryLog(log)
    expectPassedChecks(await run(input([BAG, BOTTLE, GRAMS, ML, CUP])))

    // Then both calls make the same four queries
    expect(log.calls).toEqual(expected)
  })

  describe('live events', () => {
    let seen: ChangeEvent[] = []
    let unsubscribe: () => void = () => {}
    beforeEach(() => {
      seen = []
      unsubscribe = liveEvents.subscribe((event) => {
        seen.push(event)
      })
    })
    afterEach(() => unsubscribe())

    it('a link change publishes CATALOG once', async () => {
      expectPassedChecks(await run({ itemIds: [BOTTLE], addTagIds: [FRUIT], addVendorIds: [MARKET] }))
      expect(seen.map((e) => [e.kind, e.householdId])).toEqual([['CATALOG', 'hh_1']])
    })

    it('a tag every picked item already has publishes nothing', async () => {
      expectPassedChecks(await run({ itemIds: [BAG, LOOSE], addTagIds: [FRUIT] }))
      expect(seen).toEqual([])
    })
  })
})

// Interchangeable groups (plan PR G1b, task G1b.3, design Q9): an item in a
// group stays consumable.
describe('bulkUpdateItems: a group member stays consumable', () => {
  beforeEach(() => {
    const groups = handles.$groups
    groups.reset()
    const now = groups.tick()
    groups.state.groups.push({
      id: 'grp_bags',
      name: '袋類',
      names: { tw: '袋類' },
      description: null,
      unit: null,
      unitNames: {},
      householdId: 'hh_1',
      createdAt: now,
      updatedAt: now,
    })
    groups.state.members.push({ groupId: 'grp_bags', itemId: BAG, countsAs: 1, order: 0, updatedAt: groups.tick() })
  })
  afterEach(() => handles.$groups.reset())

  it('one group member among the picked items refuses the whole call with NOT_CONSUMABLE, and nothing is written', async () => {
    const result = await run({ itemIds: [BAG, LOOSE], settings: { consumable: false } })

    expect(result.errors?.[0]?.extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'NOT_CONSUMABLE',
      itemIds: [BAG],
      groupIds: ['grp_bags'],
    })
    expect(itemRow(BAG).consumable).toBe(true)
    expect(itemRow(LOOSE).consumable).toBe(true)
  })

  it('turning Consumable ON for a group member is allowed (control)', async () => {
    const result = await run({ itemIds: [BAG], settings: { consumable: true } })

    expect(result.errors).toBeUndefined()
  })
})
