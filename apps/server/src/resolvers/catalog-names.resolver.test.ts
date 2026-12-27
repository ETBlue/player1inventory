import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import type { HouseholdRole } from '../lib/authz.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// Catalog names in two languages, PR 2 task S.4 (plan
// docs/features/items/2026-11-29-catalog-name-i18n-plan.md). The 12 create
// and update mutations of the six catalog models write `names` and its
// mirror `name` together, through `namesForWrite` (lib/catalogNames.ts). The
// six types answer `names` as a list of pairs, in NAME_LANGUAGES order.
// `Item` does the same for its two units, through `unitNamesForWrite`.
//
// For each model:
// - a create with `names` stores the clean map and its mirror, and answers
//   the pairs in NAME_LANGUAGES order (`en`, then `tw`), whatever order the
//   input had;
// - a create with only `name` (an old web bundle) stores the map of that one
//   name;
// - an update with only `name` keeps the OTHER language;
// - an update with neither leaves `names` and `name` alone;
// - `names` with no non-empty value is refused (`NAME_REQUIRED`), and so is
//   an unknown language code (`UNKNOWN_NAME_LANGUAGE`). Nothing is written;
// - a household `member` is refused with FORBIDDEN, and the role check runs
//   BEFORE the names are read: a member who sends an unknown code gets
//   FORBIDDEN, not BAD_USER_INPUT.
//
// The fixture rows start with BOTH languages (`{ en, tw }`). With one
// language, "keep the other language" and "replace the whole map" give the
// same answer, so the update test could not fail.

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
    relations: (row) => ({ items: recipeItem.state.rows.filter((r) => r.recipeId === row.id), groupLines: [] }),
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

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

type Row = Record<string, unknown> & { id: string }
type Store = { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $stores: Record<'item' | 'recipe' | 'tag' | 'tagType' | 'vendor' | 'shelf', Store>
}
const world = handles.$world
const S = handles.$stores

const T = new Date('2026-11-01T00:00:00.000Z')
const BOTH = { en: 'Milk', tw: '牛奶' }

function seed(callerRole: HouseholdRole) {
  world.reset()
  world.stock.reset([{ id: 'loc-1', householdId: 'hh-1', name: 'Kitchen', order: 0 }], [])
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'owner', ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T },
    ],
    householdMembers: [
      { householdId: 'hh-1', userId: 'owner', role: 'owner', joinedAt: T },
      { householdId: 'hh-1', userId: 'caller', role: callerRole, joinedAt: T },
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
      description: null,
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
    { id: 'sh-1', ...own, type: 'selection', order: 0, filterConfig: null, itemIds: [] },
  ])
}

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})

async function exec(query: string, variables: Record<string, unknown> = {}) {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: 'caller' } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

type Result = Awaited<ReturnType<typeof exec>>
const extensionsOf = (result: Result) => result.errors?.[0]?.extensions
const answer = (result: Result, field: string) =>
  result.data?.[field] as { id: string; name: string; names: { lang: string; value: string }[] }

// ─── The six models ──────────────────────────────────────────────────────────

const FIELDS = '{ id name names { lang value } }'

interface ModelCase {
  model: keyof typeof S
  id: string
  createField: string
  /** `$name: String!` and `$names: [LocalizedNameInput!]` are declared. */
  create: string
  updateField: string
  /** `$id: ID!`, `$name: String` and `$names: [LocalizedNameInput!]`. */
  update: string
  /** An update that names neither `name` nor `names`, and what it changes. */
  other: { query: string; field: string; changed: (row: Row) => void }
}

const CREATE_VARS = '($name: String!, $names: [LocalizedNameInput!])'
const UPDATE_VARS = '($id: ID!, $name: String, $names: [LocalizedNameInput!])'

const cases: ModelCase[] = [
  {
    model: 'item',
    id: 'item-1',
    createField: 'createItem',
    create: `mutation ${CREATE_VARS} { createItem(input: { name: $name, names: $names }) ${FIELDS} }`,
    updateField: 'updateItem',
    update: `mutation ${UPDATE_VARS} { updateItem(id: $id, input: { name: $name, names: $names }) ${FIELDS} }`,
    other: {
      query: `mutation { updateItem(id: "item-1", input: { description: "fresh" }) ${FIELDS} }`,
      field: 'updateItem',
      changed: (row) => expect(row.description).toBe('fresh'),
    },
  },
  {
    model: 'tagType',
    id: 'tt-1',
    createField: 'createTagType',
    create: `mutation ${CREATE_VARS} { createTagType(name: $name, names: $names, color: "red") ${FIELDS} }`,
    updateField: 'updateTagType',
    update: `mutation ${UPDATE_VARS} { updateTagType(id: $id, name: $name, names: $names) ${FIELDS} }`,
    other: {
      query: `mutation { updateTagType(id: "tt-1", color: "green") ${FIELDS} }`,
      field: 'updateTagType',
      changed: (row) => expect(row.color).toBe('green'),
    },
  },
  {
    model: 'tag',
    id: 'tag-1',
    createField: 'createTag',
    create: `mutation ${CREATE_VARS} { createTag(name: $name, names: $names, typeId: "tt-1") ${FIELDS} }`,
    updateField: 'updateTag',
    update: `mutation ${UPDATE_VARS} { updateTag(id: $id, name: $name, names: $names) ${FIELDS} }`,
    other: {
      query: `mutation { updateTag(id: "tag-1", typeId: "tt-1", parentId: null) ${FIELDS} }`,
      field: 'updateTag',
      changed: (row) => expect(row.parentId).toBeNull(),
    },
  },
  {
    model: 'vendor',
    id: 'ven-1',
    createField: 'createVendor',
    create: `mutation ${CREATE_VARS} { createVendor(name: $name, names: $names) ${FIELDS} }`,
    updateField: 'updateVendor',
    update: `mutation ${UPDATE_VARS} { updateVendor(id: $id, name: $name, names: $names) ${FIELDS} }`,
    other: {
      // A vendor has nothing else to change; an update with neither field is
      // still a valid call and must leave the names alone.
      query: `mutation { updateVendor(id: "ven-1") ${FIELDS} }`,
      field: 'updateVendor',
      changed: () => {},
    },
  },
  {
    model: 'recipe',
    id: 'rec-1',
    createField: 'createRecipe',
    create: `mutation ${CREATE_VARS} { createRecipe(name: $name, names: $names) ${FIELDS} }`,
    updateField: 'updateRecipe',
    update: `mutation ${UPDATE_VARS} { updateRecipe(id: $id, name: $name, names: $names) ${FIELDS} }`,
    other: {
      query: `mutation { updateRecipe(id: "rec-1", items: []) ${FIELDS} }`,
      field: 'updateRecipe',
      changed: () => {},
    },
  },
  {
    model: 'shelf',
    id: 'sh-1',
    createField: 'createShelf',
    create: `mutation ${CREATE_VARS} { createShelf(name: $name, names: $names, type: "selection") ${FIELDS} }`,
    updateField: 'updateShelf',
    update: `mutation ${UPDATE_VARS} { updateShelf(id: $id, name: $name, names: $names) ${FIELDS} }`,
    other: {
      query: `mutation { updateShelf(id: "sh-1", order: 7) ${FIELDS} }`,
      field: 'updateShelf',
      changed: (row) => expect(row.order).toBe(7),
    },
  },
]

const rowOf = (model: keyof typeof S, id: string) => {
  const row = S[model].state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no ${model} row ${id}`)
  return row
}
const newRow = (model: keyof typeof S, seedId: string) => {
  const rows = S[model].state.rows.filter((r) => r.id !== seedId)
  expect(rows).toHaveLength(1)
  return rows[0] as Row
}

describe.each(cases)('catalog names: $model', (c) => {
  beforeEach(() => seed('manager'))

  it(`user can create a ${c.model} with names in two languages`, async () => {
    // Given the names in the order tw, en, and a `name` the server must ignore
    const result = await exec(c.create, {
      name: 'ignored',
      names: [
        { lang: 'tw', value: ' 豆漿 ' },
        { lang: 'en', value: 'Soy milk' },
      ],
    })

    // Then the clean map and its mirror are stored together
    expect(result.errors).toBeUndefined()
    const row = newRow(c.model, c.id)
    expect(row.names).toEqual({ en: 'Soy milk', tw: '豆漿' })
    expect(row.name).toBe('Soy milk')
    // And the answer lists the pairs in NAME_LANGUAGES order
    expect(answer(result, c.createField).names).toEqual([
      { lang: 'en', value: 'Soy milk' },
      { lang: 'tw', value: '豆漿' },
    ])
    expect(answer(result, c.createField).name).toBe('Soy milk')
  })

  it(`user on an old bundle can create a ${c.model} with only a name`, async () => {
    const result = await exec(c.create, { name: '豆漿' })

    expect(result.errors).toBeUndefined()
    const row = newRow(c.model, c.id)
    expect(row.names).toEqual({ tw: '豆漿' })
    expect(row.name).toBe('豆漿')
    expect(answer(result, c.createField).names).toEqual([{ lang: 'tw', value: '豆漿' }])
  })

  it(`user on an old bundle can rename a ${c.model} and keep the other language`, async () => {
    // Given the row is { en: 'Milk', tw: '牛奶' }; the old bundle sends only a TW name
    const result = await exec(c.update, { id: c.id, name: '鮮奶' })

    // Then only the TW name changes, and the mirror is the name that was sent.
    // The old bundle reads the mirror back and shows it, so an EN mirror here
    // would turn the TW user's name into English (bug doc
    // docs/features/items/2026-11-30-bug-name-mirror-turns-english.md).
    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id).names).toEqual({ en: 'Milk', tw: '鮮奶' })
    expect(rowOf(c.model, c.id).name).toBe('鮮奶')
    expect(answer(result, c.updateField).name).toBe('鮮奶')
    expect(answer(result, c.updateField).names).toEqual([
      { lang: 'en', value: 'Milk' },
      { lang: 'tw', value: '鮮奶' },
    ])
  })

  it(`user in TW can save a ${c.model} without changing its name and still sees the TW name`, async () => {
    // Given a template row: the map has both languages, and the mirror is the
    // TW name, as the migration left it
    rowOf(c.model, c.id).name = '牛奶'

    // When today's web saves the row and sends the unchanged TW name
    const result = await exec(c.update, { id: c.id, name: '牛奶' })

    // Then the mirror is still the TW name, and the map is unchanged
    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id).name).toBe('牛奶')
    expect(rowOf(c.model, c.id).names).toEqual(BOTH)
    expect(answer(result, c.updateField).name).toBe('牛奶')
  })

  it(`user in EN can save a ${c.model} without changing its name and still sees the EN name`, async () => {
    // A negative control: the EN name is also the first name in
    // NAME_LANGUAGES order, so the old rule gave the same answer.
    const result = await exec(c.update, { id: c.id, name: ' Milk ' })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id).name).toBe('Milk')
    expect(rowOf(c.model, c.id).names).toEqual(BOTH)
  })

  it(`a blank name on a ${c.model} update keeps the stored map, with the mirror of the map`, async () => {
    // Given the mirror is the TW name. A blank name is not a rename, so the
    // map stays, and the mirror is the first name of the map (the rule from
    // before the fix, kept on purpose).
    rowOf(c.model, c.id).name = '牛奶'
    const result = await exec(c.update, { id: c.id, name: '  ' })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id).names).toEqual(BOTH)
    expect(rowOf(c.model, c.id).name).toBe('Milk')
  })

  it(`user can rename a ${c.model} with names, and the mirror follows`, async () => {
    const result = await exec(c.update, { id: c.id, names: [{ lang: 'tw', value: '鮮奶' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id).names).toEqual({ tw: '鮮奶' })
    expect(rowOf(c.model, c.id).name).toBe('鮮奶')
  })

  it(`an update of a ${c.model} with neither name nor names leaves the names alone`, async () => {
    const result = await exec(c.other.query)

    expect(result.errors).toBeUndefined()
    const row = rowOf(c.model, c.id)
    c.other.changed(row)
    expect(row.names).toEqual(BOTH)
    expect(row.name).toBe('Milk')
    expect(answer(result, c.other.field).names).toEqual([
      { lang: 'en', value: 'Milk' },
      { lang: 'tw', value: '牛奶' },
    ])
  })

  it(`${c.model} names with no non-empty value are refused, and nothing is written`, async () => {
    const before = structuredClone(S[c.model].state.rows)
    const created = await exec(c.create, { name: 'Milk', names: [{ lang: 'en', value: '  ' }] })
    const updated = await exec(c.update, { id: c.id, names: [] })

    for (const result of [created, updated]) {
      expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'NAME_REQUIRED' })
    }
    expect(S[c.model].state.rows).toEqual(before)
  })

  it(`${c.model} names with an unknown language are refused, and nothing is written`, async () => {
    const before = structuredClone(S[c.model].state.rows)
    const result = await exec(c.update, {
      id: c.id,
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'fr', value: 'Lait' },
      ],
    })

    expect(extensionsOf(result)).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'UNKNOWN_NAME_LANGUAGE',
    })
    expect(S[c.model].state.rows).toEqual(before)
  })

  it(`a household member cannot write ${c.model} names, and the role is checked first`, async () => {
    // Given a member, who reads the catalog but may not write it
    seed('member')
    const before = structuredClone(S[c.model].state.rows)

    // When they send an unknown language code (so a names check run first
    // would answer BAD_USER_INPUT instead)
    const vars = { id: c.id, name: 'Milk', names: [{ lang: 'fr', value: 'Lait' }] }
    const created = await exec(c.create, vars)
    const updated = await exec(c.update, vars)

    for (const result of [created, updated]) {
      expect(extensionsOf(result)?.code).toBe('FORBIDDEN')
    }
    expect(S[c.model].state.rows).toEqual(before)
  })
})

describe('catalog names: a read', () => {
  beforeEach(() => seed('member'))

  it.each([
    ['items', '{ items { names { lang value } } }'],
    ['tagTypes', '{ tagTypes { names { lang value } } }'],
    ['tags', '{ tags { names { lang value } } }'],
    ['vendors', '{ vendors { names { lang value } } }'],
    ['recipes', '{ recipes { names { lang value } } }'],
    ['shelves', '{ shelves { names { lang value } } }'],
  ])('user sees the %s names as pairs', async (field, query) => {
    const result = await exec(query)

    expect(result.errors).toBeUndefined()
    expect(result.data?.[field]).toEqual([
      {
        names: [
          { lang: 'en', value: 'Milk' },
          { lang: 'tw', value: '牛奶' },
        ],
      },
    ])
  })

  it('a row with no stored map reads as an empty list', async () => {
    // Given a row with no stored map at all (an E2E seed, or a fake row)
    rowOf('vendor', 'ven-1').names = undefined
    const result = await exec('{ vendors { names { lang value } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.vendors).toEqual([{ names: [] }])
  })
})

// ─── Item: the two unit maps ─────────────────────────────────────────────────

const UNIT_FIELDS = `{
  packageUnit packageUnitNames { lang value }
  measurementUnit measurementUnitNames { lang value }
}`

describe('catalog names: the units of an item', () => {
  beforeEach(() => seed('manager'))

  it('user can create an item with both unit maps', async () => {
    const result = await exec(
      `mutation ($p: [LocalizedNameInput!], $m: [LocalizedNameInput!]) {
        createItem(input: { name: "Soy milk", packageUnitNames: $p, measurementUnitNames: $m }) ${UNIT_FIELDS}
      }`,
      {
        p: [
          { lang: 'tw', value: '盒' },
          { lang: 'en', value: 'carton' },
        ],
        m: [{ lang: 'tw', value: '毫升' }],
      },
    )

    expect(result.errors).toBeUndefined()
    const row = newRow('item', 'item-1')
    expect(row.packageUnitNames).toEqual({ en: 'carton', tw: '盒' })
    expect(row.packageUnit).toBe('carton')
    expect(row.measurementUnitNames).toEqual({ tw: '毫升' })
    expect(row.measurementUnit).toBe('毫升')
    expect(result.data?.createItem).toEqual({
      packageUnit: 'carton',
      packageUnitNames: [
        { lang: 'en', value: 'carton' },
        { lang: 'tw', value: '盒' },
      ],
      measurementUnit: '毫升',
      measurementUnitNames: [{ lang: 'tw', value: '毫升' }],
    })
  })

  it('user on an old bundle can create an item with old unit values', async () => {
    const result = await exec(
      `mutation { createItem(input: { name: "Soy milk", packageUnit: "盒", measurementUnit: "ml" }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = newRow('item', 'item-1')
    expect(row.packageUnitNames).toEqual({ tw: '盒' })
    expect(row.packageUnit).toBe('盒')
    expect(row.measurementUnitNames).toEqual({ en: 'ml' })
    expect(row.measurementUnit).toBe('ml')
  })

  it('an item created with no unit stores empty unit maps', async () => {
    const result = await exec(`mutation { createItem(input: { name: "Soy milk" }) ${UNIT_FIELDS} }`)

    expect(result.errors).toBeUndefined()
    const row = newRow('item', 'item-1')
    expect(row.packageUnitNames).toEqual({})
    expect(row.measurementUnitNames).toEqual({})
    expect(row.packageUnit ?? null).toBeNull()
    expect(result.data?.createItem).toMatchObject({ packageUnitNames: [], measurementUnitNames: [] })
  })

  it('an item created with null units stores empty unit maps', async () => {
    const result = await exec(
      `mutation { createItem(input: { name: "Soy milk", packageUnit: null, measurementUnit: null }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = newRow('item', 'item-1')
    expect(row.packageUnitNames).toEqual({})
    expect(row.measurementUnitNames).toEqual({})
    expect(row.packageUnit ?? null).toBeNull()
    expect(row.measurementUnit ?? null).toBeNull()
  })

  it('user on an old bundle can change a unit and keep its other language', async () => {
    // Given the package unit is { en: 'bottle', tw: '瓶' }
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { packageUnit: "罐" }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.packageUnitNames).toEqual({ en: 'bottle', tw: '罐' })
    // And the mirror is the unit that was sent, not the EN unit
    expect(row.packageUnit).toBe('罐')
    // And the other unit is not touched
    expect(row.measurementUnitNames).toEqual({ en: 'ml', tw: '毫升' })
  })

  it('user in TW can save an item without changing its units and still sees the TW units', async () => {
    // Given a template item: both unit maps have two languages, and the
    // mirrors are the TW units, as the migration left them
    const item = rowOf('item', 'item-1')
    item.name = '牛奶'
    item.packageUnit = '瓶'
    item.measurementUnit = '毫升'

    // When today's Info tab saves the item: it always sends the name and both units
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { name: "牛奶", packageUnit: "瓶", measurementUnit: "毫升", description: "x" }) ${UNIT_FIELDS} }`,
    )

    // Then every mirror is still the TW value, and the maps are unchanged
    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.name).toBe('牛奶')
    expect(row.packageUnit).toBe('瓶')
    expect(row.measurementUnit).toBe('毫升')
    expect(row.names).toEqual(BOTH)
    expect(row.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(row.measurementUnitNames).toEqual({ en: 'ml', tw: '毫升' })
    expect(result.data?.updateItem).toMatchObject({ packageUnit: '瓶', measurementUnit: '毫升' })
  })

  it('user in EN can save an item without changing its units and still sees the EN units', async () => {
    // A negative control: the old rule gave the same answer for an EN unit
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { packageUnit: "bottle", measurementUnit: "ml" }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.packageUnit).toBe('bottle')
    expect(row.measurementUnit).toBe('ml')
    expect(row.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
  })

  it('an empty unit map clears the unit and sets the mirror to null', async () => {
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { packageUnitNames: [] }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.packageUnitNames).toEqual({})
    expect(row.packageUnit).toBeNull()
    expect(result.data?.updateItem).toMatchObject({ packageUnit: null, packageUnitNames: [] })
  })

  it('a blank unit value clears the unit', async () => {
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { measurementUnit: "" }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.measurementUnitNames).toEqual({})
    expect(row.measurementUnit).toBeNull()
  })

  it.each([
    ['packageUnit', 'packageUnitNames', 'measurementUnitNames', { en: 'ml', tw: '毫升' }],
    ['measurementUnit', 'measurementUnitNames', 'packageUnitNames', { en: 'bottle', tw: '瓶' }],
  ] as const)('user can clear the %s of an item by sending null', async (field, namesField, otherField, other) => {
    // Given the item has both units in two languages.
    // When today's web clears one unit, it sends the old field as null.
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { ${field}: null }) ${UNIT_FIELDS} }`,
    )

    // Then that unit is cleared, and the other unit is not touched
    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row[namesField]).toEqual({})
    expect(row[field]).toBeNull()
    expect(row[otherField]).toEqual(other)
    expect(result.data?.updateItem).toMatchObject({ [field]: null, [namesField]: [] })
  })

  it('an update that does not send a unit leaves both units alone', async () => {
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { description: "x" }) ${UNIT_FIELDS} }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(row.packageUnit).toBe('bottle')
    expect(row.measurementUnitNames).toEqual({ en: 'ml', tw: '毫升' })
    expect(row.measurementUnit).toBe('ml')
  })

  it('a unit switch that sends a null unit clears that unit', async () => {
    const result = await exec(
      `mutation {
        applyUnitSwitch(input: {
          itemId: "item-1"
          updates: { measurementUnit: null }
          stockConversions: []
          recipeUpdates: []
        }) { id }
      }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.measurementUnitNames).toEqual({})
    expect(row.measurementUnit).toBeNull()
    expect(row.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
  })

  it('a unit map with an unknown language is refused, and nothing is written', async () => {
    const before = structuredClone(S.item.state.rows)
    const result = await exec(
      `mutation { updateItem(id: "item-1", input: { measurementUnitNames: [{ lang: "fr", value: "ml" }] }) { id } }`,
    )

    expect(extensionsOf(result)).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'UNKNOWN_NAME_LANGUAGE',
      field: 'measurementUnitNames',
    })
    expect(S.item.state.rows).toEqual(before)
  })

  it('a unit switch with only an old unit value keeps the other language', async () => {
    // `applyUnitSwitch` writes the item through the same mapping as `updateItem`
    const result = await exec(
      `mutation {
        applyUnitSwitch(input: {
          itemId: "item-1"
          updates: { packageUnit: "罐", name: "鮮奶" }
          stockConversions: []
          recipeUpdates: []
        }) { id }
      }`,
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.packageUnitNames).toEqual({ en: 'bottle', tw: '罐' })
    expect(row.packageUnit).toBe('罐')
    expect(row.names).toEqual({ en: 'Milk', tw: '鮮奶' })
    expect(row.name).toBe('鮮奶')
  })

  it('user picks both units in a unit switch, and both unit maps are written with their mirrors', async () => {
    // The web's Info tab sends a picked unit as a map (catalog names task F.4).
    // `applyUnitSwitch` writes it through `unitNamesForWrite`, like `updateItem`.
    const result = await exec(
      `mutation M($p: [LocalizedNameInput!], $m: [LocalizedNameInput!]) {
        applyUnitSwitch(input: {
          itemId: "item-1"
          updates: { targetUnit: "measurement", packageUnitNames: $p, measurementUnitNames: $m }
          stockConversions: []
          recipeUpdates: []
        }) ${UNIT_FIELDS}
      }`,
      {
        p: [
          { lang: 'en', value: 'carton' },
          { lang: 'tw', value: '盒' },
        ],
        m: [
          { lang: 'en', value: 'L' },
          { lang: 'tw', value: '公升' },
        ],
      },
    )

    expect(result.errors).toBeUndefined()
    const row = rowOf('item', 'item-1')
    expect(row.packageUnitNames).toEqual({ en: 'carton', tw: '盒' })
    expect(row.packageUnit).toBe('carton')
    expect(row.measurementUnitNames).toEqual({ en: 'L', tw: '公升' })
    expect(row.measurementUnit).toBe('L')
    expect(row.targetUnit).toBe('measurement')
    expect(result.data?.applyUnitSwitch).toMatchObject({
      measurementUnitNames: [
        { lang: 'en', value: 'L' },
        { lang: 'tw', value: '公升' },
      ],
    })
  })
})
