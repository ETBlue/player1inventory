import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `Item.links` and its mirror `Item.wikidataUrl` (catalog templates design
// 2026-12-10, 5.2 and 5.3 step S1; plan PR L1, task L1.5), through every item
// writer: `createItem`, `updateItem`, `bulkCreateItems`, `bulkUpsertItems`.
//
// | The write sends | `links` | `wikidataUrl` |
// |---|---|---|
// | `links` | the checked list | the first Wikidata link, else null |
// | only `wikidataUrl` (an old bundle or an old backup) | the stored list, its Wikidata links replaced | as sent |
// | neither | kept | kept |
//
// The stored item starts with THREE links of two kinds (a FoodData Central
// link first), so "replace the whole list" and "replace only the Wikidata
// links" give different answers, and "the first link" and "the first
// Wikidata link" do too.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  type Junction = Record<string, unknown>
  const empty = {
    findMany: async () => [] as Junction[],
    createMany: async ({ data }: { data: Junction[] }) => ({ count: data.length }),
    deleteMany: async () => ({ count: 0 }),
  }

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    scope: 'householdId',
    relations: () => ({ tags: [], vendors: [] }),
  })

  const client: Record<string, unknown> = {
    ...world.client,
    item: {
      ...item.client,
      create: (args: { data: Record<string, unknown> }) => {
        const now = new Date('2026-12-10T00:00:00.000Z')
        return item.client.create({ ...args, data: { createdAt: now, updatedAt: now, ...args.data } })
      },
    },
    itemTag: empty,
    itemVendor: empty,
    recipeItem: empty,
  }
  const stores = [world.users.state, world.households.state, world.stock.state, item.state] as unknown as Record<
    string,
    unknown
  >[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return { prisma: { ...client, $world: world, $item: item } }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

type Row = Record<string, unknown> & { id: string }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $item: { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
}
const world = handles.$world
const store = handles.$item

const T = new Date('2026-11-01T00:00:00.000Z')
const ISO = '2026-11-02T00:00:00.000Z'
const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const WIKI_NEW = 'https://www.wikidata.org/wiki/Q37562'
const FDC = 'https://fdc.nal.usda.gov/food-details/171287/nutrients'
const OFF = 'https://world.openfoodfacts.org/product/123'
const STORED_LINKS = [{ url: FDC }, { url: WIKI }, { url: OFF }]

function seed() {
  world.reset()
  world.stock.reset([{ id: 'loc-kitchen', householdId: 'hh-1', name: 'Kitchen', order: 0 }], [])
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'caller', ownerGoneAt: null, stockFreshDays: 1, createdAt: T, updatedAt: T },
    ],
    householdMembers: [{ householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T }],
    locationMembers: [],
  })
  store.reset([
    {
      id: 'item-1',
      householdId: 'hh-1',
      name: 'Milk',
      names: { en: 'Milk' },
      description: null,
      links: STORED_LINKS,
      wikidataUrl: WIKI,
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
}

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})
beforeEach(() => seed())

async function exec(query: string, variables: Record<string, unknown> = {}) {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: 'caller' } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

const rowOf = (id: string) => {
  const row = store.state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no item row ${id}`)
  return row
}

const FIELDS = '{ id wikidataUrl links { url kind } }'
const CREATE = `mutation ($input: CreateItemInput!) { createItem(input: $input) ${FIELDS} }`
const UPDATE = `mutation ($input: UpdateItemInput!) { updateItem(id: "item-1", input: $input) ${FIELDS} }`
const BULK_CREATE = `mutation ($items: [ItemInput!]!) { bulkCreateItems(items: $items) ${FIELDS} }`
const BULK_UPSERT = `mutation ($items: [ItemInput!]!) { bulkUpsertItems(items: $items) ${FIELDS} }`
const importRow = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: 'Milk',
  tagIds: [],
  targetUnit: 'package',
  consumeAmount: 1,
  createdAt: ISO,
  updatedAt: ISO,
  ...extra,
})

describe('item links: createItem', () => {
  it('user can create an item with links; the mirror is the first Wikidata link', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', links: [{ url: FDC }, { url: WIKI }] } })

    expect(result.errors).toBeUndefined()
    const created = result.data?.createItem as { id: string }
    expect(rowOf(created.id)).toMatchObject({ links: [{ url: FDC }, { url: WIKI }], wikidataUrl: WIKI })
    expect(created).toMatchObject({
      wikidataUrl: WIKI,
      links: [
        { url: FDC, kind: null },
        { url: WIKI, kind: null },
      ],
    })
  })

  it('an old bundle that sends only wikidataUrl gets it as the one link', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', wikidataUrl: WIKI } })

    expect(result.errors).toBeUndefined()
    const id = (result.data?.createItem as { id: string }).id
    expect(rowOf(id)).toMatchObject({ links: [{ url: WIKI }], wikidataUrl: WIKI })
  })

  it('a create with neither writes an empty list and no mirror', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs' } })

    expect(result.errors).toBeUndefined()
    const row = rowOf((result.data?.createItem as { id: string }).id)
    expect(row.links).toEqual([])
    expect(row.wikidataUrl ?? null).toBeNull()
  })

  it('an http:// link is refused, and nothing is written', async () => {
    const result = await exec(CREATE, { input: { name: 'Eggs', links: [{ url: 'http://example.com/' }] } })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'LINK_URL_INVALID' })
    expect(store.state.rows).toHaveLength(1)
  })
})

describe('item links: updateItem', () => {
  it('a write with links writes the list and mirrors the first WIKIDATA link, not the first link', async () => {
    const result = await exec(UPDATE, { input: { links: [{ url: FDC }, { url: WIKI_NEW }] } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: [{ url: FDC }, { url: WIKI_NEW }], wikidataUrl: WIKI_NEW })
  })

  it('a write with links and no Wikidata link clears the mirror', async () => {
    const result = await exec(UPDATE, { input: { links: [{ url: OFF }] } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: [{ url: OFF }], wikidataUrl: null })
  })

  it('an old bundle that sends only wikidataUrl replaces the Wikidata link and keeps the others', async () => {
    const result = await exec(UPDATE, { input: { wikidataUrl: WIKI_NEW } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: [{ url: FDC }, { url: WIKI_NEW }, { url: OFF }], wikidataUrl: WIKI_NEW })
  })

  it('an old bundle that sends wikidataUrl null removes only the Wikidata link', async () => {
    const result = await exec(UPDATE, { input: { wikidataUrl: null } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: [{ url: FDC }, { url: OFF }], wikidataUrl: null })
  })

  it('an update with neither field keeps the list and the mirror', async () => {
    const result = await exec(UPDATE, { input: { name: 'Oat milk' } })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ name: 'Oat milk', links: STORED_LINKS, wikidataUrl: WIKI })
  })

  it('11 links are refused, and nothing is written', async () => {
    const links = Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/${i}` }))
    const result = await exec(UPDATE, { input: { links } })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'LINKS_TOO_MANY' })
    expect(rowOf('item-1')).toMatchObject({ links: STORED_LINKS, wikidataUrl: WIKI })
  })
})

describe('item links: bulkCreateItems', () => {
  it('an import drops an http:// link and keeps the row and the other links', async () => {
    const result = await exec(BULK_CREATE, {
      items: [importRow('item-new', { links: [{ url: 'http://old.example.com/' }, { url: WIKI }] })],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-new')).toMatchObject({ links: [{ url: WIKI }], wikidataUrl: WIKI })
  })

  it('an old backup with only wikidataUrl gets it as the one link', async () => {
    const result = await exec(BULK_CREATE, { items: [importRow('item-new', { wikidataUrl: WIKI })] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-new')).toMatchObject({ links: [{ url: WIKI }], wikidataUrl: WIKI })
  })

  it('an old backup with neither gets an empty list', async () => {
    const result = await exec(BULK_CREATE, { items: [importRow('item-new')] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-new').links).toEqual([])
  })
})

describe('item links: bulkUpsertItems', () => {
  it('a replace with links writes the list and the mirror', async () => {
    const result = await exec(BULK_UPSERT, { items: [importRow('item-1', { links: [{ url: OFF }, { url: WIKI_NEW }] })] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: [{ url: OFF }, { url: WIKI_NEW }], wikidataUrl: WIKI_NEW })
  })

  it('a replace from an old backup with only wikidataUrl keeps the other stored links', async () => {
    const result = await exec(BULK_UPSERT, { items: [importRow('item-1', { wikidataUrl: WIKI_NEW })] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: [{ url: FDC }, { url: WIKI_NEW }, { url: OFF }], wikidataUrl: WIKI_NEW })
  })

  it('a replace with neither keeps the stored list', async () => {
    const result = await exec(BULK_UPSERT, { items: [importRow('item-1')] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-1')).toMatchObject({ links: STORED_LINKS, wikidataUrl: WIKI })
  })

  it('a new row through upsert gets its links, and an http:// link is dropped', async () => {
    const result = await exec(BULK_UPSERT, {
      items: [importRow('item-new', { links: [{ url: 'http://x.example.com/' }, { url: FDC }] })],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf('item-new')).toMatchObject({ links: [{ url: FDC }], wikidataUrl: null })
  })
})
