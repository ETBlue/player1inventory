import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `bulkUpdateItems` (design docs/features/items/2026-12-05-bulk-edit-items-
// design.md, section 6; plan 2026-12-05-bulk-edit-items-plan.md, tasks A.4
// and A.5): the eleven checks, every one before any write, and the write.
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
  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }

  type Link = { recipeId: string; itemId: string; defaultAmount: number }
  const extra: { links: Link[]; failCreateMany: boolean; [key: string]: unknown } = {
    links: [],
    failCreateMany: false,
  }

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const items = createOwnedRowFake<Row>({
    model: 'Item',
    ...catalog,
    relations: () => ({ tags: [], vendors: [] }),
  })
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
      extra,
    ],
  )
  return { prisma: { ...world.client, $world: world, $items: items, $recipes: recipes, $extra: extra } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import { makeStock } from '../test/stockFake.js'

type Row = Record<string, unknown> & { id: string }
type Link = { recipeId: string; itemId: string; defaultAmount: number }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $items: { state: { rows: Row[] }; reset: (rows: Row[]) => void }
  $recipes: { state: { rows: Row[] }; reset: (rows: Row[]) => void }
  $extra: { links: Link[]; failCreateMany: boolean }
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
}

beforeEach(seed)

/** Every store a bulk edit could write, as one comparable value. */
function snapshot() {
  return JSON.stringify({
    items: handles.$items.state.rows,
    recipes: handles.$recipes.state.rows,
    links: extra.links,
    stocks: world.stock.state.itemStocks,
    locations: world.stock.state.locations,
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

/**
 * A call that passed every check. Until the write exists (task A.5) the
 * resolver answers NOT_IMPLEMENTED after its checks; that answer means
 * "every check passed".
 */
function expectPassedChecks(result: Result) {
  expect(result.errors?.[0]?.extensions?.code, result.errors?.[0]?.message).toBe('NOT_IMPLEMENTED')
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

  it('refuses a conversion at the location stock already writes', async () => {
    await expectRefused(
      {
        itemIds: [BAG],
        locationId: HOME,
        stock: { isActive: false },
        settings: { consumable: false },
        stockConversions: [{ itemId: BAG, locationId: HOME, quantities: { targetQuantity: 3 } }],
      },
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
