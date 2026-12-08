import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// Descriptions in the imports (notes plan PR 3, task 3.1; design
// docs/global/notes/2026-12-07-notes-design.md, section 7.3). The 14 import
// mutations of the seven models with a description (`bulkCreate*` and
// `bulkUpsert*` for Item, Tag, TagType, Vendor, Recipe, Shelf and Location)
// take an optional `description`, written through `descriptionForWrite` (or
// `itemDescriptionForWrite` for items, lib/longText.ts).
//
// | The row sends | create | upsert of an existing row |
// |---|---|---|
// | a text | the CLEANED text (`cleanText`) | the cleaned text |
// | no `description` key (an old backup, trap T7) | null | the stored text STAYS |
// | `''` or `null` | null | the text is cleared |
// | over 1000 code points (not an item) | the WHOLE batch is refused, `TEXT_TOO_LONG` | the same |
//
// An item is the exception to the last row: an old item note may be longer
// than 1000 characters (decision D5), so the item imports keep it.
//
// Why a file of its own: `import.resolver.test.ts` uses call recorders
// (`vi.fn`), which cannot show "absent keeps the stored value". This file
// uses the stateful fakes, like `import-names.resolver.test.ts`.
//
// The fixture rows start WITH a stored description, so "keep" and "write
// null" give different answers.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }

  type Junction = Record<string, unknown>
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
      create: (args: { data: Record<string, unknown> }) => {
        const now = new Date('2026-11-29T00:00:00.000Z')
        return item.client.create({ ...args, data: { createdAt: now, updatedAt: now, ...args.data } })
      },
    },
    recipe: recipe.client,
    tag: tag.client,
    tagType: tagType.client,
    vendor: vendor.client,
    shelf: shelf.client,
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
import { locationMemberRow } from '../test/householdRows.js'

type Row = Record<string, unknown> & { id: string }
type Store = { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
type CatalogModel = 'item' | 'recipe' | 'tag' | 'tagType' | 'vendor' | 'shelf'
type Model = CatalogModel | 'location'
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $stores: Record<CatalogModel, Store>
}
const world = handles.$world
const S = handles.$stores

const T = new Date('2026-11-01T00:00:00.000Z')
const ISO = '2026-11-02T00:00:00.000Z'
const STORED = 'Stored text'

function seed() {
  world.reset()
  world.stock.reset(
    [{ id: 'loc-1', householdId: 'hh-1', name: 'Kitchen', order: 0, description: STORED, createdAt: T, updatedAt: T }],
    [],
  )
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'owner', ownerGoneAt: null, stockFreshDays: 1, createdAt: T, updatedAt: T },
    ],
    householdMembers: [
      { householdId: 'hh-1', userId: 'owner', role: 'owner', joinedAt: T },
      { householdId: 'hh-1', userId: 'caller', role: 'manager', joinedAt: T },
    ],
    // `bulkUpsertLocations` asks `organizer` on an existing location.
    locationMembers: [locationMemberRow('loc-1', 'caller', 'organizer')],
  })
  const own = { householdId: 'hh-1', name: 'Milk', names: { en: 'Milk' }, description: STORED }
  S.item.reset([
    {
      id: 'item-1',
      ...own,
      note: STORED,
      consumeAmount: 1,
      targetUnit: 'package',
      expirationMode: 'disabled',
      consumable: true,
      packageUnitNames: {},
      measurementUnitNames: {},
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
function rowsOf(model: Model): Row[] {
  if (model === 'location') return world.stock.state.locations as unknown as Row[]
  return S[model].state.rows
}
const rowOf = (model: Model, id: string) => rowsOf(model).find((r) => r.id === id)

// ─── The seven models ────────────────────────────────────────────────────────

interface ModelCase {
  model: Model
  /** The existing row of the fixture. */
  id: string
  input: string
  arg: string
  create: string
  upsert: string
  /** One import row, with every required field. */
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
    row: (id) => ({ id, name: 'Milk', tagIds: [], targetUnit: 'package', consumeAmount: 1, createdAt: ISO, updatedAt: ISO }),
  },
  {
    model: 'tagType',
    id: 'tt-1',
    input: 'TagTypeInput',
    arg: 'tagTypes',
    create: 'bulkCreateTagTypes',
    upsert: 'bulkUpsertTagTypes',
    row: (id) => ({ id, name: 'Kind', color: 'red' }),
  },
  {
    model: 'tag',
    id: 'tag-1',
    input: 'TagInput',
    arg: 'tags',
    create: 'bulkCreateTags',
    upsert: 'bulkUpsertTags',
    row: (id) => ({ id, name: 'Dairy', typeId: 'tt-1' }),
  },
  {
    model: 'vendor',
    id: 'ven-1',
    input: 'VendorInput',
    arg: 'vendors',
    create: 'bulkCreateVendors',
    upsert: 'bulkUpsertVendors',
    row: (id) => ({ id, name: 'Market' }),
  },
  {
    model: 'recipe',
    id: 'rec-1',
    input: 'RecipeInput',
    arg: 'recipes',
    create: 'bulkCreateRecipes',
    upsert: 'bulkUpsertRecipes',
    row: (id) => ({ id, name: 'Soup', items: [] }),
  },
  {
    model: 'shelf',
    id: 'sh-1',
    input: 'ShelfInput',
    arg: 'shelves',
    create: 'bulkCreateShelves',
    upsert: 'bulkUpsertShelves',
    row: (id) => ({ id, name: 'Fridge', type: 'selection', order: 1, createdAt: ISO, updatedAt: ISO }),
  },
  {
    model: 'location',
    id: 'loc-1',
    input: 'LocationInput',
    arg: 'locations',
    create: 'bulkCreateLocations',
    upsert: 'bulkUpsertLocations',
    row: (id) => ({ id, name: 'Garage', order: 1, createdAt: ISO, updatedAt: ISO }),
  },
]

const mutation = (c: ModelCase, field: string) =>
  `mutation ($rows: [${c.input}!]!) { ${field}(${c.arg}: $rows) { id } }`

// Windows line ends and white space at both ends: `cleanText` gives
// "Line one\nLine two". A writer that spreads the raw input stores the
// raw text, and the first test below fails.
const RAW = '  Line one\r\nLine two \n'
const CLEAN = 'Line one\nLine two'
const LONG = 'x'.repeat(1001)

describe.each(cases)('$create and $upsert', (c) => {
  for (const field of ['create', 'upsert'] as const) {
    const name = () => c[field]

    it(`${field}: a new row with a description stores the cleaned text`, async () => {
      const result = await exec(mutation(c, name()), { rows: [{ ...c.row('new-1'), description: RAW }] })

      expect(result.errors).toBeUndefined()
      expect(rowOf(c.model, 'new-1')?.description).toBe(CLEAN)
    })

    it(`${field}: a new row without a description stores none`, async () => {
      const result = await exec(mutation(c, name()), { rows: [c.row('new-1')] })

      expect(result.errors).toBeUndefined()
      expect(rowOf(c.model, 'new-1')?.description ?? null).toBeNull()
    })

    if (c.model !== 'item') {
      it(`${field}: a description over 1000 characters refuses the whole batch`, async () => {
        // Given a good row and a row with a long description
        const before = JSON.stringify(rowsOf(c.model))
        const result = await exec(mutation(c, name()), {
          rows: [
            { ...c.row('new-1'), description: 'Fine' },
            { ...c.row('new-2'), description: LONG },
          ],
        })

        // Then the batch is refused and nothing is written
        expect(extensionsOf(result)).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
        expect(JSON.stringify(rowsOf(c.model))).toBe(before)
      })
    }
  }

  it('create: an existing row is skipped and keeps its description', async () => {
    const result = await exec(mutation(c, c.create), { rows: [{ ...c.row(c.id), description: 'New text' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id)?.description).toBe(STORED)
  })

  it('upsert: a description replaces the stored one', async () => {
    const result = await exec(mutation(c, c.upsert), { rows: [{ ...c.row(c.id), description: RAW }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id)?.description).toBe(CLEAN)
  })

  it('upsert: a row WITHOUT the key keeps the stored description (an old backup, trap T7)', async () => {
    const result = await exec(mutation(c, c.upsert), { rows: [c.row(c.id)] })

    expect(result.errors).toBeUndefined()
    expect(rowOf(c.model, c.id)?.description).toBe(STORED)
  })

  for (const cleared of ['', null]) {
    it(`upsert: description ${JSON.stringify(cleared)} clears the stored one`, async () => {
      const result = await exec(mutation(c, c.upsert), { rows: [{ ...c.row(c.id), description: cleared }] })

      expect(result.errors).toBeUndefined()
      expect(rowOf(c.model, c.id)?.description).toBeNull()
    })
  }
})

// ─── The item mirror (design 5.1a) ───────────────────────────────────────────

const itemCase = cases[0] as ModelCase

describe('item descriptions in the imports', () => {
  for (const field of ['bulkCreateItems', 'bulkUpsertItems']) {
    it(`${field}: a row with only note (an old backup) lands in both columns`, async () => {
      const result = await exec(mutation(itemCase, field), { rows: [{ ...itemCase.row('new-1'), note: RAW }] })

      expect(result.errors).toBeUndefined()
      expect(rowOf('item', 'new-1')).toMatchObject({ description: CLEAN, note: CLEAN })
    })

    it(`${field}: description wins over note, and both columns get it`, async () => {
      const result = await exec(mutation(itemCase, field), {
        rows: [{ ...itemCase.row('new-1'), description: 'The new text', note: 'The old text' }],
      })

      expect(result.errors).toBeUndefined()
      expect(rowOf('item', 'new-1')).toMatchObject({ description: 'The new text', note: 'The new text' })
    })

    it(`${field}: an item text over 1000 characters is kept, not refused (decision D5)`, async () => {
      // An old item note may be longer than 1000 characters. A refusal would
      // refuse the whole batch, so the import keeps the text.
      const result = await exec(mutation(itemCase, field), { rows: [{ ...itemCase.row('new-1'), description: LONG }] })

      expect(result.errors).toBeUndefined()
      expect(rowOf('item', 'new-1')).toMatchObject({ description: LONG, note: LONG })
    })
  }

  it('bulkUpsertItems: a row with neither key keeps both stored columns', async () => {
    const result = await exec(mutation(itemCase, 'bulkUpsertItems'), { rows: [itemCase.row('item-1')] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item', 'item-1')).toMatchObject({ description: STORED, note: STORED })
  })
})
