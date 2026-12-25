import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// The Consumable rule on a filter shelf, PR A task A.2 (plan
// docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md; design
// decisions C6, C7 and C8):
//
// - `createShelf` writes the rule it is given. `consumable: null` writes NO
//   key: "Any" is a missing key, never a stored `null`.
// - `updateShelf` with a `filterConfig` that has NO `consumable` key keeps the
//   stored rule. Old web bundles (and today's web) send `filterConfig`
//   without the key on every filter edit, so without this rule each save
//   would erase it. `consumable: null` removes it; a value sets it.
// - `FilterConfig.consumable` answers `null` for a stored value that is not a
//   rule, so one hand-edited row cannot fail the whole `shelves` query.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  const catalog = { scope: 'householdId' as const }
  type Row = { id: string; householdId: string } & Record<string, unknown>
  const item = createOwnedRowFake<Row>({ model: 'Item', ...catalog })
  const tag = createOwnedRowFake<Row>({ model: 'Tag', columns: ['typeId', 'parentId'], ...catalog })
  const vendor = createOwnedRowFake<Row>({ model: 'Vendor', ...catalog })
  const recipe = createOwnedRowFake<Row>({ model: 'Recipe', ...catalog })
  const shelf = createOwnedRowFake<Row>({ model: 'Shelf', ...catalog })

  const client: Record<string, unknown> = {
    ...world.client,
    item: item.client,
    tag: tag.client,
    vendor: vendor.client,
    recipe: recipe.client,
    shelf: {
      ...shelf.client,
      // `ownedRowFake` refuses `orderBy`. `shelves` sends `{ order: 'asc' }`;
      // the tests here read one shelf at a time.
      findMany: async (args: { where?: Record<string, unknown>; orderBy?: unknown } = {}) => {
        const { orderBy, ...rest } = args
        if (orderBy !== undefined && JSON.stringify(orderBy) !== '{"order":"asc"}') {
          throw new Error(`shelf.findMany: unexpected orderBy ${JSON.stringify(orderBy)}`)
        }
        return shelf.client.findMany(rest)
      },
      count: async (args: { where?: Record<string, unknown> } = {}) =>
        (await shelf.client.findMany({ where: args.where })).length,
    },
  }
  const stores = [
    world.users.state,
    world.households.state,
    world.stock.state,
    item.state,
    tag.state,
    vendor.state,
    recipe.state,
    shelf.state,
  ] as unknown as Record<string, unknown>[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return { prisma: { ...client, $world: world, $shelf: shelf, $tag: tag } }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

type Row = Record<string, unknown> & { id: string }
type Store = { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
const handles = prisma as unknown as { $world: HouseholdWorld; $shelf: Store; $tag: Store }
const world = handles.$world
const shelves = handles.$shelf

const T = new Date('2026-12-01T00:00:00.000Z')

function shelfRow(filterConfig: unknown): Row {
  return {
    id: 'sh-1',
    householdId: 'hh-1',
    name: 'Food',
    names: { en: 'Food' },
    type: 'filter',
    order: 0,
    filterConfig,
    itemIds: [],
  }
}

beforeEach(() => {
  world.reset()
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'caller', ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T },
    ],
    householdMembers: [{ householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T }],
    locationMembers: [],
  })
  handles.$tag.reset([
    { id: 'tag-1', householdId: 'hh-1', name: 'Dairy', names: { en: 'Dairy' }, typeId: 'tt-1', parentId: null },
  ])
  shelves.reset([])
})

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

const FC = '{ tagIds consumable }'
const stored = (id = 'sh-1') => {
  const row = shelves.state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no shelf ${id}`)
  return row.filterConfig as Record<string, unknown>
}

describe('createShelf and the Consumable rule', () => {
  it('stores the rule it is given and answers it', async () => {
    const result = await exec(
      `mutation { createShelf(name: "Things", type: "filter", filterConfig: { consumable: notConsumable }) { id filterConfig ${FC} } }`,
    )
    expect(result.errors).toBeUndefined()
    const created = result.data?.createShelf as { id: string; filterConfig: { consumable: string } }
    expect(created.filterConfig.consumable).toBe('notConsumable')
    expect(stored(created.id).consumable).toBe('notConsumable')
  })

  it('writes no consumable key for consumable: null', async () => {
    const result = await exec(
      `mutation { createShelf(name: "Things", type: "filter", filterConfig: { consumable: null, tagIds: ["tag-1"] }) { id } }`,
    )
    expect(result.errors).toBeUndefined()
    const { id } = result.data?.createShelf as { id: string }
    expect(Object.keys(stored(id))).not.toContain('consumable')
    expect(stored(id).tagIds).toEqual(['tag-1'])
  })
})

describe('updateShelf and the Consumable rule', () => {
  it('keeps the stored rule when filterConfig has no consumable key', async () => {
    // Given a shelf stored with a rule
    shelves.reset([shelfRow({ tagIds: [], consumable: 'consumable' })])

    // When an old web bundle saves a tag edit (it sends no consumable key)
    const result = await exec(
      `mutation { updateShelf(id: "sh-1", filterConfig: { tagIds: ["tag-1"] }) { filterConfig ${FC} } }`,
    )

    // Then the tag is saved and the rule is kept
    expect(result.errors).toBeUndefined()
    expect(stored()).toEqual({ tagIds: ['tag-1'], consumable: 'consumable' })
    expect(result.data?.updateShelf).toEqual({ filterConfig: { tagIds: ['tag-1'], consumable: 'consumable' } })
  })

  it('removes the rule for consumable: null', async () => {
    shelves.reset([shelfRow({ tagIds: ['tag-1'], consumable: 'consumable' })])
    const result = await exec(
      `mutation { updateShelf(id: "sh-1", filterConfig: { tagIds: ["tag-1"], consumable: null }) { filterConfig ${FC} } }`,
    )
    expect(result.errors).toBeUndefined()
    expect(Object.keys(stored())).not.toContain('consumable')
    expect(stored().tagIds).toEqual(['tag-1'])
  })

  it('changes the rule to the value it is given', async () => {
    shelves.reset([shelfRow({ consumable: 'notConsumable' })])
    const result = await exec(
      `mutation { updateShelf(id: "sh-1", filterConfig: { consumable: consumable }) { filterConfig ${FC} } }`,
    )
    expect(result.errors).toBeUndefined()
    expect(stored().consumable).toBe('consumable')
  })

  it('keeps the rule on a rename with no filterConfig', async () => {
    shelves.reset([shelfRow({ tagIds: ['tag-1'], consumable: 'notConsumable' })])
    const result = await exec(`mutation { updateShelf(id: "sh-1", name: "Goods") { name } }`)
    expect(result.errors).toBeUndefined()
    expect(stored()).toEqual({ tagIds: ['tag-1'], consumable: 'notConsumable' })
  })

  it('drops a stored value that is not a rule when filterConfig has no key', async () => {
    shelves.reset([shelfRow({ tagIds: [], consumable: 'bogus' })])
    const result = await exec(
      `mutation { updateShelf(id: "sh-1", filterConfig: { tagIds: ["tag-1"] }) { id } }`,
    )
    expect(result.errors).toBeUndefined()
    expect(Object.keys(stored())).not.toContain('consumable')
  })
})

describe('FilterConfig.consumable', () => {
  it('answers null, with no error, for a stored value that is not a rule', async () => {
    shelves.reset([shelfRow({ tagIds: ['tag-1'], consumable: 'bogus' })])
    const result = await exec(`query { shelves { id filterConfig ${FC} } }`)
    expect(result.errors).toBeUndefined()
    expect(result.data?.shelves).toEqual([{ id: 'sh-1', filterConfig: { tagIds: ['tag-1'], consumable: null } }])
  })
})
