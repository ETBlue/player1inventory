import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `applyShelfFilterPicks` with `consumable: false` and `stockConversions`
// (shelf PR A, tasks A.4 and A.4b; design decisions C10, C12, C25, C27, C32).
// "Mark as not consumable" from a filter shelf does the same stock change as
// the item page: each location's numbers after the change, in the SAME
// transaction as the flag, the recipe link delete and the picks.
//
// The events are in `stock-live-publish.resolver.test.ts`, beside
// `applyUnitSwitch`'s.
//
// ── The fixture ──
//
// The item is stocked at TWO locations with DIFFERENT numbers:
//
// | Location | packed | unpacked | target | refill |
// |---|---|---|---|---|
// | Home | 2 | 0.5 | 2.5 | 0.5 |
// | Office | 1 | 0 | 3 | 1 |
//
// So "convert each row" differs from "convert one" and from "copy one row's
// numbers".
//
// | Person | Household role | Home | Office |
// |---|---|---|---|
// | OWNER | owner | organizer | organizer |
// | VIC | manager | participant | viewer |

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }

  type Link = { recipeId: string; itemId: string; defaultAmount: number }
  type TagLink = { itemId: string; tagId: string }
  const extra: { links: Link[]; tagLinks: TagLink[]; [key: string]: unknown } = { links: [], tagLinks: [] }

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const items = createOwnedRowFake<Row>({
    model: 'Item',
    ...catalog,
    relations: (row) => ({ tags: extra.tagLinks.filter((t) => t.itemId === row.id), vendors: [] }),
  })
  const recipes = createOwnedRowFake<Row>({
    model: 'Recipe',
    ...catalog,
    relations: (row) => ({ items: extra.links.filter((l) => l.recipeId === row.id) }),
  })
  const tags = createOwnedRowFake<Row>({ model: 'Tag', columns: ['typeId', 'parentId'], ...catalog })
  const vendors = createOwnedRowFake<Row>({ model: 'Vendor', ...catalog })

  const onlyKeys = (name: string, where: Record<string, unknown>, keys: string[]) => {
    for (const k of Object.keys(where)) {
      if (!keys.includes(k)) throw new Error(`${name} fake: unknown where key "${k}"`)
    }
  }

  world.extend(
    {
      item: items.client,
      recipe: recipes.client,
      tag: tags.client,
      vendor: vendors.client,
      recipeItem: {
        deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
          onlyKeys('recipeItem', where, ['itemId', 'recipeId'])
          const before = extra.links.length
          extra.links = extra.links.filter(
            (l) => !Object.entries(where).every(([k, v]) => l[k as keyof Link] === v),
          )
          return { count: before - extra.links.length }
        },
        create: async ({ data }: { data: Link }) => {
          extra.links.push({ ...data })
          return { ...data }
        },
      },
      itemTag: {
        deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
          onlyKeys('itemTag', where, ['itemId'])
          extra.tagLinks = extra.tagLinks.filter((t) => t.itemId !== where.itemId)
          return { count: 0 }
        },
        createMany: async ({ data }: { data: TagLink[] }) => {
          extra.tagLinks.push(...data.map((d) => ({ ...d })))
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
  // Interchangeable groups (plan PR G1b, task G1b.3): read-only here, for
  // "an item in a group stays consumable" (lib/consumable.ts).
  const { createItemGroupFake } = await import('../test/itemGroupFake.js')
  const groups = createItemGroupFake()
  return {
    prisma: {
      ...world.client,
      itemGroupMember: groups.client.itemGroupMember,
      $world: world,
      $items: items,
      $recipes: recipes,
      $tags: tags,
      $extra: extra,
    },
  }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import { makeStock } from '../test/stockFake.js'

type Row = Record<string, unknown> & { id: string }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $items: { state: { rows: Row[] }; reset: (rows: Row[]) => void }
  $recipes: { reset: (rows: Row[]) => void }
  $tags: { reset: (rows: Row[]) => void }
  $extra: { links: { recipeId: string; itemId: string; defaultAmount: number }[]; tagLinks: { itemId: string; tagId: string }[] }
}
const world = handles.$world
const extra = handles.$extra

const OWNER = 'user_owner'
const VIC = 'user_vic'
const HOME = 'loc_home'
const OFFICE = 'loc_office'
const MUG = 'item_mug'
const BREAKFAST = 'rec_breakfast'
const TAG_KITCHEN = 'tag_kitchen'
const T0 = new Date('2026-01-01T00:00:00.000Z')

function seed() {
  world.reset()
  world.stock.reset(
    [
      { id: HOME, householdId: 'hh_1' },
      { id: OFFICE, householdId: 'hh_1' },
    ],
    [
      makeStock({
        id: 'st_home',
        itemId: MUG,
        locationId: HOME,
        packedQuantity: 2,
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 0.5,
      }),
      makeStock({
        id: 'st_office',
        itemId: MUG,
        locationId: OFFICE,
        packedQuantity: 1,
        unpackedQuantity: 0,
        targetQuantity: 3,
        refillThreshold: 1,
      }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh_1', OWNER)],
    householdMembers: [householdMemberRow('hh_1', OWNER, 'owner'), householdMemberRow('hh_1', VIC, 'manager')],
    locationMembers: [
      locationMemberRow(HOME, OWNER, 'organizer'),
      locationMemberRow(OFFICE, OWNER, 'organizer'),
      locationMemberRow(HOME, VIC, 'participant'),
      locationMemberRow(OFFICE, VIC, 'viewer'),
    ],
  })
  handles.$items.reset([
    {
      id: MUG,
      householdId: 'hh_1',
      name: 'Mug',
      targetUnit: 'package',
      consumeAmount: 1,
      expirationMode: 'disabled',
      consumable: true,
      createdAt: T0,
      updatedAt: T0,
    },
  ])
  handles.$recipes.reset([{ id: BREAKFAST, householdId: 'hh_1', name: 'Breakfast', lastCookedAt: null }])
  handles.$tags.reset([{ id: TAG_KITCHEN, householdId: 'hh_1', name: 'Kitchen', typeId: 'tt', parentId: null }])
  extra.links = [{ recipeId: BREAKFAST, itemId: MUG, defaultAmount: 1 }]
  extra.tagLinks = []
}

beforeEach(seed)

const server = new ApolloServer<Context>({ typeDefs, resolvers })
async function run(variables: Record<string, unknown>, userId = OWNER) {
  const res = await server.executeOperation(
    {
      query: `mutation ($input: ApplyShelfFilterPicksInput!) { applyShelfFilterPicks(input: $input) { id consumable } }`,
      variables,
    },
    { contextValue: { userId } },
  )
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const HOME_AFTER = { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 1 }
const OFFICE_AFTER = { unpackedQuantity: 0, targetQuantity: 4, refillThreshold: 2 }
const conversions = [
  { locationId: HOME, quantities: HOME_AFTER },
  { locationId: OFFICE, quantities: OFFICE_AFTER },
]
const picks = (over: Record<string, unknown> = {}) => ({
  input: {
    itemId: MUG,
    addTagIds: [TAG_KITCHEN],
    addVendorIds: [],
    consumable: false,
    stockConversions: conversions,
    ...over,
  },
})

const stockAt = (locationId: string) => {
  const row = world.stock.state.itemStocks.find((s) => s.itemId === MUG && s.locationId === locationId)
  if (!row) throw new Error(`no stock at ${locationId}`)
  const { packedQuantity, unpackedQuantity, targetQuantity, refillThreshold } = row
  return { packedQuantity, unpackedQuantity, targetQuantity, refillThreshold }
}
const BEFORE_HOME = { packedQuantity: 2, unpackedQuantity: 0.5, targetQuantity: 2.5, refillThreshold: 0.5 }
const BEFORE_OFFICE = { packedQuantity: 1, unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 1 }
const mug = () => handles.$items.state.rows.find((r) => r.id === MUG)

function expectNothingWritten() {
  expect(mug()?.consumable).toBe(true)
  expect(stockAt(HOME)).toEqual(BEFORE_HOME)
  expect(stockAt(OFFICE)).toEqual(BEFORE_OFFICE)
  expect(extra.links).toEqual([{ recipeId: BREAKFAST, itemId: MUG, defaultAmount: 1 }])
  expect(extra.tagLinks).toEqual([])
}

describe('applyShelfFilterPicks with stock conversions', () => {
  it('user marking an item not consumable from a shelf converts every location with its own numbers', async () => {
    // When the owner marks Mug not consumable, with each location's numbers
    const result = await run(picks())

    // Then each row has its own new numbers, and packed stock is unchanged
    expect(result.errors).toBeUndefined()
    expect(stockAt(HOME)).toEqual({ packedQuantity: 2, ...HOME_AFTER })
    expect(stockAt(OFFICE)).toEqual({ packedQuantity: 1, ...OFFICE_AFTER })
    // And the item is not consumable, out of the recipe, with the tag
    expect(mug()?.consumable).toBe(false)
    expect(extra.links).toEqual([])
    expect(extra.tagLinks).toEqual([{ itemId: MUG, tagId: TAG_KITCHEN }])
  })

  it('a manager who is only a viewer at one location is refused, and nothing is written', async () => {
    const result = await run(picks(), VIC)

    expect(result.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expectNothingWritten()
  })

  it('a refused recipe pick rolls the stock conversions back too', async () => {
    // `consumable: false` with a recipe pick is NOT_CONSUMABLE, thrown at the
    // last step of the transaction, after the stock was written.
    const result = await run(picks({ addRecipeId: BREAKFAST }))

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'NOT_CONSUMABLE' })
    expectNothingWritten()
  })

  it('a fractional target for an item left not consumable is refused, and nothing is written', async () => {
    const result = await run(
      picks({
        stockConversions: [
          { locationId: HOME, quantities: HOME_AFTER },
          { locationId: OFFICE, quantities: { ...OFFICE_AFTER, targetQuantity: 2.5 } },
        ],
      }),
    )

    expect(result.errors?.[0]?.extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'INVALID_STOCK_CONVERSION',
      locationId: OFFICE,
      field: 'targetQuantity',
    })
    expectNothingWritten()
  })

  it('a negative refill is refused', async () => {
    const result = await run(
      picks({ stockConversions: [{ locationId: HOME, quantities: { ...HOME_AFTER, refillThreshold: -1 } }] }),
    )
    expect(result.errors?.[0]?.extensions).toMatchObject({ reason: 'INVALID_STOCK_CONVERSION' })
    expectNothingWritten()
  })

  it('Infinity cannot arrive: GraphQL Float refuses it before the resolver runs', async () => {
    const result = await run(
      picks({ stockConversions: [{ locationId: HOME, quantities: { ...HOME_AFTER, targetQuantity: Infinity } }] }),
    )
    expect(result.errors?.[0]?.message).toMatch(/Float cannot represent/)
    expectNothingWritten()
  })
})
