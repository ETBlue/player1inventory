import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// Catalog names in two languages, PR 2 task S.5 (plan
// docs/features/items/2026-11-29-catalog-name-i18n-plan.md). The 12 import
// mutations of the six catalog models (`bulkCreate*` and `bulkUpsert*` for
// Item, Tag, TagType, Vendor, Recipe and Shelf) write `names` and its mirror
// `name` together, through `namesForWrite` (lib/catalogNames.ts). The item
// imports do the same for the two units, through `unitNamesForWrite`.
//
// For each of the 12:
// - a row with `names` stores a MAP (`{ en, tw }`), not the list of pairs the
//   input carries, and the mirror `name` is the `en` value;
// - a row with only `name` (an old backup) stores the map of that one name.
//   On upsert of an existing row, the OTHER language of the stored map stays;
// - a row whose `names` has an unknown code, or no non-empty value, refuses
//   the WHOLE batch with BAD_USER_INPUT, and nothing is written.
//
// The fixture rows start with BOTH languages. With one language, "keep the
// other language" and "replace the whole map" give the same answer.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }

  type Junction = Record<string, unknown>
  // A tiny junction store. `createItem`, `updateItem`, `createRecipe` and
  // `updateRecipe` read or replace these rows; no test here names any.
  function junction(keys: string[]) {
    const state: { rows: Junction[] } = { rows: [] }
    const matches = (row: Junction, where: Record<string, unknown>) =>
      Object.entries(where).every(([k, v]) => {
        if (!keys.includes(k)) throw new Error(`junction: unknown where key ${k}`)
        return row[k] === v
      })
    return {
      state,
      client: {
        findMany: async ({ where = {} }: { where?: Record<string, unknown> } = {}) =>
          state.rows.filter((r) => matches(r, where)),
        createMany: async ({ data }: { data: Junction[] }) => {
          state.rows.push(...data)
          return { count: data.length }
        },
        deleteMany: async ({ where = {} }: { where?: Record<string, unknown> } = {}) => {
          const before = state.rows.length
          state.rows = state.rows.filter((r) => !matches(r, where))
          return { count: before - state.rows.length }
        },
      },
    }
  }
  const itemTag = junction(['itemId', 'tagId'])
  const itemVendor = junction(['itemId', 'vendorId'])
  const recipeItem = junction(['recipeId', 'itemId'])

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    ...catalog,
    relations: (row) => ({
      tags: itemTag.state.rows.filter((r) => r.itemId === row.id),
      vendors: itemVendor.state.rows.filter((r) => r.itemId === row.id),
    }),
  })
  const recipe = createOwnedRowFake<Row>({
    model: 'Recipe',
    ...catalog,
    relations: (row) => ({ items: recipeItem.state.rows.filter((r) => r.recipeId === row.id) }),
  })
  const tag = createOwnedRowFake<Row>({ model: 'Tag', columns: ['typeId', 'parentId'], ...catalog })
  const tagType = createOwnedRowFake<Row>({ model: 'TagType', ...catalog })
  const vendor = createOwnedRowFake<Row>({ model: 'Vendor', ...catalog })
  const shelf = createOwnedRowFake<Row>({ model: 'Shelf', ...catalog })

  const client: Record<string, unknown> = {
    ...world.client,
    item: {
      ...item.client,
      // Prisma fills `createdAt` and `updatedAt`; the fake never invents a
      // timestamp, and `toGraphQL` reads both.
      create: (args: { data: Record<string, unknown> }) => {
        const now = new Date('2026-11-29T00:00:00.000Z')
        return item.client.create({ ...args, data: { createdAt: now, updatedAt: now, ...args.data } })
      },
    },
    recipe: recipe.client,
    tag: tag.client,
    tagType: tagType.client,
    vendor: vendor.client,
    shelf: {
      ...shelf.client,
      // `ownedRowFake` refuses `orderBy` on purpose. `shelves` sends
      // `{ order: 'asc' }`; one shelf per household here, so the order is
      // checked and needs no sort.
      findMany: async (args: { where?: Record<string, unknown>; orderBy?: unknown } = {}) => {
        const { orderBy, ...rest } = args
        if (orderBy !== undefined && JSON.stringify(orderBy) !== '{"order":"asc"}') {
          throw new Error(`shelf.findMany: unexpected orderBy ${JSON.stringify(orderBy)}`)
        }
        return shelf.client.findMany(rest)
      },
      // `createShelf` counts the household's shelves for the new `order`.
      count: async (args: { where?: Record<string, unknown> } = {}) =>
        (await shelf.client.findMany({ where: args.where })).length,
    },
    itemTag: itemTag.client,
    itemVendor: itemVendor.client,
    recipeItem: recipeItem.client,
  }
  const stores = [
    world.users.state,
    world.households.state,
    world.stock.state,
    item.state,
    recipe.state,
    tag.state,
    tagType.state,
    vendor.state,
    shelf.state,
    itemTag.state,
    itemVendor.state,
    recipeItem.state,
  ] as unknown as Record<string, unknown>[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return {
    prisma: {
      ...client,
      $world: world,
      $stores: { item, recipe, tag, tagType, vendor, shelf },
    },
  }
})

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

type Row = Record<string, unknown> & { id: string }
type Store = { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
type Model = 'item' | 'recipe' | 'tag' | 'tagType' | 'vendor' | 'shelf'
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $stores: Record<Model, Store>
}
const world = handles.$world
const S = handles.$stores

const T = new Date('2026-11-01T00:00:00.000Z')
const ISO = '2026-11-02T00:00:00.000Z'
const BOTH = { en: 'Milk', tw: '牛奶' }

function seed() {
  world.reset()
  world.stock.reset([{ id: 'loc-1', householdId: 'hh-1', name: 'Kitchen', order: 0 }], [])
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'owner', ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T },
      { id: 'hh-2', name: 'Other', ownerId: 'stranger', ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T },
    ],
    householdMembers: [
      { householdId: 'hh-1', userId: 'owner', role: 'owner', joinedAt: T },
      { householdId: 'hh-1', userId: 'caller', role: 'manager', joinedAt: T },
      { householdId: 'hh-2', userId: 'stranger', role: 'owner', joinedAt: T },
    ],
    locationMembers: [],
  })
  const own = { householdId: 'hh-1', name: 'Milk', names: { ...BOTH } }
  S.item.reset([
    {
      id: 'item-1',
      ...own,
      consumeAmount: 1,
      targetUnit: 'package',
      expirationMode: 'disabled',
      consumable: true,
      note: null,
      packageUnit: 'bottle',
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnit: 'ml',
      measurementUnitNames: { en: 'ml', tw: '毫升' },
      createdAt: T,
      updatedAt: T,
    },
  ])
  S.tagType.reset([{ id: 'tt-1', ...own, color: 'blue' }])
  S.tag.reset([{ id: 'tag-1', ...own, typeId: 'tt-1', parentId: null }])
  S.vendor.reset([{ id: 'ven-1', ...own }])
  S.recipe.reset([{ id: 'rec-1', ...own, lastCookedAt: null }])
  S.shelf.reset([
    { id: 'sh-1', ...own, type: 'selection', order: 0, filterConfig: null, itemIds: [], createdAt: T, updatedAt: T },
  ])
}

beforeEach(() => {
  seed()
  vi.restoreAllMocks()
})

async function exec(query: string, variables: Record<string, unknown> = {}) {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: 'caller' } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

type Result = Awaited<ReturnType<typeof exec>>
const extensionsOf = (result: Result) => result.errors?.[0]?.extensions
const rowOf = (model: Model, id: string) => S[model].state.rows.find((r) => r.id === id)

// ─── The six models ──────────────────────────────────────────────────────────

interface ModelCase {
  model: Model
  /** The existing row of the fixture. */
  id: string
  /** The GraphQL input type of the import. */
  input: string
  /** The argument name of the two mutations. */
  arg: string
  create: string
  upsert: string
  /** One import row, with every required field but the names. */
  row: (id: string) => Record<string, unknown>
}

const cases: ModelCase[] = [
  {
    model: 'item',
    id: 'item-1',
    input: 'ItemInput',
    arg: 'items',
    create: 'bulkCreateItems',
    upsert: 'bulkUpsertItems',
    row: (id) => ({
      id,
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: ISO,
      updatedAt: ISO,
    }),
  },
  {
    model: 'tagType',
    id: 'tt-1',
    input: 'TagTypeInput',
    arg: 'tagTypes',
    create: 'bulkCreateTagTypes',
    upsert: 'bulkUpsertTagTypes',
    row: (id) => ({ id, color: 'red' }),
  },
  {
    model: 'tag',
    id: 'tag-1',
    input: 'TagInput',
    arg: 'tags',
    create: 'bulkCreateTags',
    upsert: 'bulkUpsertTags',
    row: (id) => ({ id, typeId: 'tt-1' }),
  },
  {
    model: 'vendor',
    id: 'ven-1',
    input: 'VendorInput',
    arg: 'vendors',
    create: 'bulkCreateVendors',
    upsert: 'bulkUpsertVendors',
    row: (id) => ({ id }),
  },
  {
    model: 'recipe',
    id: 'rec-1',
    input: 'RecipeInput',
    arg: 'recipes',
    create: 'bulkCreateRecipes',
    upsert: 'bulkUpsertRecipes',
    row: (id) => ({ id, items: [] }),
  },
  {
    model: 'shelf',
    id: 'sh-1',
    input: 'ShelfInput',
    arg: 'shelves',
    create: 'bulkCreateShelves',
    upsert: 'bulkUpsertShelves',
    row: (id) => ({ id, type: 'selection', order: 1, createdAt: ISO, updatedAt: ISO }),
  },
]

const mutation = (c: ModelCase, field: string) =>
  `mutation ($rows: [${c.input}!]!) { ${field}(${c.arg}: $rows) { id name names { lang value } } }`

// The input lists `tw` first on purpose: the stored map and the answer must
// not depend on the input's order.
const PAIRS = [
  { lang: 'tw', value: '燕麥奶' },
  { lang: 'en', value: 'Oat milk' },
]
const OAT = { en: 'Oat milk', tw: '燕麥奶' }
const OAT_PAIRS = [
  { lang: 'en', value: 'Oat milk' },
  { lang: 'tw', value: '燕麥奶' },
]

describe.each(cases)('$create and $upsert', (c) => {
  for (const field of ['create', 'upsert'] as const) {
    const name = () => c[field]

    it(`${field}: a row with names stores a map and its mirror`, async () => {
      // Given a new row with names in both languages, `tw` first
      const result = await exec(mutation(c, name()), {
        rows: [{ ...c.row('new-1'), name: 'ignored', names: PAIRS }],
      })

      // Then the stored value is a map, not the list of pairs
      expect(result.errors).toBeUndefined()
      const row = rowOf(c.model, 'new-1')
      expect(Array.isArray(row?.names)).toBe(false)
      expect(row?.names).toEqual(OAT)
      // And the mirror is the first non-empty name in NAME_LANGUAGES order
      expect(row?.name).toBe('Oat milk')
      // And the answer is the pairs in NAME_LANGUAGES order
      const answer = (result.data?.[name()] as { id: string; names: unknown }[]).find((r) => r.id === 'new-1')
      expect(answer?.names).toEqual(OAT_PAIRS)
    })

    it(`${field}: a row with only name stores the map of that one name`, async () => {
      // Given a new row from an old backup: no names
      const result = await exec(mutation(c, name()), { rows: [{ ...c.row('new-1'), name: '豆漿' }] })

      // Then the map holds that one name, in the language it is written in
      expect(result.errors).toBeUndefined()
      const row = rowOf(c.model, 'new-1')
      expect(row?.names).toEqual({ tw: '豆漿' })
      expect(row?.name).toBe('豆漿')
    })

    it(`${field}: an unknown language code refuses the whole batch`, async () => {
      // Given a batch with one good row and one row with an unknown code
      const before = S[c.model].state.rows.length
      const result = await exec(mutation(c, name()), {
        rows: [
          { ...c.row('new-1'), name: 'Soy milk' },
          { ...c.row('new-2'), name: 'x', names: [{ lang: 'fr', value: 'Lait' }] },
        ],
      })

      // Then the batch is refused and nothing is written
      expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'UNKNOWN_NAME_LANGUAGE' })
      expect(S[c.model].state.rows.length).toBe(before)
    })

    it(`${field}: names with no non-empty value refuse the whole batch`, async () => {
      const before = S[c.model].state.rows.length
      const result = await exec(mutation(c, name()), {
        rows: [
          { ...c.row('new-1'), name: 'Soy milk' },
          { ...c.row('new-2'), name: 'x', names: [{ lang: 'en', value: '  ' }] },
        ],
      })

      expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'NAME_REQUIRED' })
      expect(S[c.model].state.rows.length).toBe(before)
    })
  }

  it('upsert: a refused row leaves the existing row unchanged', async () => {
    // Given the existing row, replaced in the same batch as a bad row
    const result = await exec(mutation(c, c.upsert), {
      rows: [
        { ...c.row(c.id), name: 'Soy milk' },
        { ...c.row('new-2'), name: 'x', names: [] },
      ],
    })

    expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'NAME_REQUIRED' })
    expect(rowOf(c.model, c.id)?.names).toEqual(BOTH)
    expect(rowOf(c.model, c.id)?.name).toBe('Milk')
  })

  it('upsert: a row with only name keeps the other language of the stored map', async () => {
    // Given the existing row has { en: Milk, tw: 牛奶 }, and an old backup
    // sends only an English name
    const result = await exec(mutation(c, c.upsert), { rows: [{ ...c.row(c.id), name: 'Whole milk' }] })

    // Then only `en` changes
    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id)?.names).toEqual({ en: 'Whole milk', tw: '牛奶' })
    expect(rowOf(c.model, c.id)?.name).toBe('Whole milk')
  })

  it('upsert: a row with only a TW name keeps the other language, and the mirror is the TW name', async () => {
    // Given the existing row has { en: Milk, tw: 牛奶 }, and an old backup
    // sends only a TW name. The old bundle that imports it reads the mirror.
    const result = await exec(mutation(c, c.upsert), { rows: [{ ...c.row(c.id), name: '鮮奶' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id)?.names).toEqual({ en: 'Milk', tw: '鮮奶' })
    expect(rowOf(c.model, c.id)?.name).toBe('鮮奶')
  })

  it('upsert: a row with names replaces the whole stored map', async () => {
    const result = await exec(mutation(c, c.upsert), {
      rows: [{ ...c.row(c.id), name: 'x', names: [{ lang: 'tw', value: '鮮奶' }] }],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id)?.names).toEqual({ tw: '鮮奶' })
    expect(rowOf(c.model, c.id)?.name).toBe('鮮奶')
  })

  it('upsert: the stored maps are read in ONE scoped read per batch', async () => {
    // Given a second existing row, so the batch has two rows that need the
    // stored map
    const stored = S[c.model].state.rows.find((r) => r.id === c.id) as Row
    S[c.model].state.rows.push({ ...structuredClone(stored), id: `${c.id}-b` })
    const findMany = vi.spyOn(prisma[c.model] as unknown as { findMany: () => unknown }, 'findMany')

    // When both are replaced with only `name`
    const result = await exec(mutation(c, c.upsert), {
      rows: [
        { ...c.row(c.id), name: 'Whole milk' },
        { ...c.row(`${c.id}-b`), name: 'Skim milk' },
      ],
    })

    // Then the stored maps came from one read, scoped by household
    expect(result.errors).toBeUndefined()
    const reads = findMany.mock.calls
      .map((call) => (call as unknown[])[0] as { where?: Record<string, unknown>; select?: Record<string, unknown> })
      .filter((args) => args?.select?.names === true)
    expect(reads).toHaveLength(1)
    expect(reads[0]?.where).toEqual({ id: { in: [c.id, `${c.id}-b`] }, householdId: 'hh-1' })
    expect(rowOf(c.model, `${c.id}-b`)?.names).toEqual({ en: 'Skim milk', tw: '牛奶' })
  })

  it('upsert: no stored read when every row sends names', async () => {
    const findMany = vi.spyOn(prisma[c.model] as unknown as { findMany: () => unknown }, 'findMany')
    const result = await exec(mutation(c, c.upsert), { rows: [{ ...c.row(c.id), name: 'x', names: PAIRS }] })

    expect(result.errors).toBeUndefined()
    const reads = findMany.mock.calls.filter(
      (call) => ((call as unknown[])[0] as { select?: Record<string, unknown> })?.select?.names === true,
    )
    expect(reads).toHaveLength(0)
  })
})

// ─── The two units of an item ────────────────────────────────────────────────

const ITEM_UNITS = `mutation ($rows: [ItemInput!]!) {
  FIELD(items: $rows) {
    id packageUnit measurementUnit
    packageUnitNames { lang value } measurementUnitNames { lang value }
  }
}`
const itemRow = cases[0]?.row ?? (() => ({}))

describe('item units in the imports', () => {
  for (const field of ['bulkCreateItems', 'bulkUpsertItems']) {
    it(`${field}: unit names are stored as maps with their mirrors`, async () => {
      const result = await exec(ITEM_UNITS.replace('FIELD', field), {
        rows: [
          {
            ...itemRow('new-1'),
            name: 'Oat milk',
            packageUnit: 'ignored',
            packageUnitNames: [
              { lang: 'tw', value: '盒' },
              { lang: 'en', value: 'carton' },
            ],
            measurementUnitNames: [{ lang: 'tw', value: '毫升' }],
          },
        ],
      })

      expect(result.errors).toBeUndefined()
      const row = rowOf('item', 'new-1')
      expect(row?.packageUnitNames).toEqual({ en: 'carton', tw: '盒' })
      expect(row?.packageUnit).toBe('carton')
      expect(row?.measurementUnitNames).toEqual({ tw: '毫升' })
      expect(row?.measurementUnit).toBe('毫升')
    })

    it(`${field}: an old-style unit is stored as the map of that one unit`, async () => {
      const result = await exec(ITEM_UNITS.replace('FIELD', field), {
        rows: [{ ...itemRow('new-1'), name: 'Oat milk', packageUnit: 'carton' }],
      })

      expect(result.errors).toBeUndefined()
      const row = rowOf('item', 'new-1')
      expect(row?.packageUnitNames).toEqual({ en: 'carton' })
      expect(row?.packageUnit).toBe('carton')
      // No unit at all: an empty map and no mirror
      expect(row?.measurementUnitNames).toEqual({})
      expect(row?.measurementUnit ?? null).toBeNull()
    })

    it(`${field}: an unknown code in a unit refuses the whole batch`, async () => {
      const before = S.item.state.rows.length
      const result = await exec(ITEM_UNITS.replace('FIELD', field), {
        rows: [{ ...itemRow('new-1'), name: 'Oat milk', packageUnitNames: [{ lang: 'fr', value: 'boîte' }] }],
      })

      expect(extensionsOf(result)).toMatchObject({
        code: 'BAD_USER_INPUT',
        reason: 'UNKNOWN_NAME_LANGUAGE',
        field: 'packageUnitNames',
      })
      expect(S.item.state.rows.length).toBe(before)
    })
  }

  it('bulkUpsertItems: an old-style unit keeps the other language of the stored unit', async () => {
    // Given item-1 has packageUnit { en: bottle, tw: 瓶 }
    const result = await exec(ITEM_UNITS.replace('FIELD', 'bulkUpsertItems'), {
      rows: [{ ...itemRow('item-1'), name: 'Milk', names: [{ lang: 'en', value: 'Milk' }, { lang: 'tw', value: '牛奶' }], packageUnit: 'jar' }],
    })

    // Then only the `en` unit changes. `measurementUnit` is not in the row,
    // so it is left alone, as before this change
    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row?.packageUnitNames).toEqual({ en: 'jar', tw: '瓶' })
    expect(row?.packageUnit).toBe('jar')
    expect(row?.measurementUnitNames).toEqual({ en: 'ml', tw: '毫升' })
    expect(row?.measurementUnit).toBe('ml')
  })

  it('bulkUpsertItems: an old-style TW unit keeps the other language, and the mirror is the TW unit', async () => {
    // Given item-1 has packageUnit { en: bottle, tw: 瓶 }
    const result = await exec(ITEM_UNITS.replace('FIELD', 'bulkUpsertItems'), {
      rows: [{ ...itemRow('item-1'), name: '牛奶', packageUnit: '罐' }],
    })

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row?.packageUnitNames).toEqual({ en: 'bottle', tw: '罐' })
    expect(row?.packageUnit).toBe('罐')
    expect(row?.name).toBe('牛奶')
  })

  it('bulkUpsertItems: a null or blank old-style unit clears the unit', async () => {
    const result = await exec(ITEM_UNITS.replace('FIELD', 'bulkUpsertItems'), {
      rows: [{ ...itemRow('item-1'), name: 'Milk', packageUnit: null, measurementUnit: '' }],
    })

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row?.packageUnitNames).toEqual({})
    expect(row?.packageUnit).toBeNull()
    expect(row?.measurementUnitNames).toEqual({})
    expect(row?.measurementUnit).toBeNull()
  })
})
