import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { FakeLocation } from '../test/stockFake.js'
import { clearQueryLog, type QueryLog, roundTripsInARow } from '../test/countQueries.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// How many queries the Pantry stock reads make ONE AFTER ANOTHER. Production
// pays 150 to 250 ms for each round trip (`lib/transactionLimits.ts`). The
// total view (`includeSubLocations: true`) made 4 in a row: the role check,
// the location's top, the rows of that tree, the stock rows (bug doc
// docs/global/bugs/2026-12-28-bug-item-stocks-tree-round-trips.md).
//
// `countingClient` (test/countQueries.ts) logs every model call and the round
// trip it belongs to. Calls sent together share a round trip.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { countingClient, queryLog } = await import('../test/countQueries.js')
  const world = createHouseholdWorld()
  const log = queryLog()
  // The household world has no group stock rows. A stub with no rows is
  // enough to count the round trips; itemGroup.resolver.test.ts covers what
  // `itemGroupStocks` returns.
  const itemGroupStock = { findMany: async () => [] }
  const client = { ...world.client, itemGroupStock }
  return { prisma: { ...countingClient(client, log), $world: world, $log: log } }
})

import { prisma } from '../lib/prisma.js'

const hooks = prisma as unknown as { $world: HouseholdWorld; $log: QueryLog }
const world = hooks.$world
const log = hooks.$log
const server = new ApolloServer<Context>({ typeDefs, resolvers })

function loc(id: string, parentId: string | null, top: string, householdId = 'hh-1'): FakeLocation {
  return { id, householdId, parentId, topLocationId: top }
}

// House > Bag > Power, House > Kitchen; Car is another tree of the same
// household, Other a tree of another household.
function seed() {
  world.reset()
  world.stock.reset(
    [
      loc('house', null, 'house'),
      loc('bag', 'house', 'house'),
      loc('power', 'bag', 'house'),
      loc('kitchen', 'house', 'house'),
      loc('car', null, 'car'),
      loc('other', null, 'other', 'hh-2'),
    ],
    [
      makeStock({ id: 's-house', itemId: 'water', locationId: 'house', packedQuantity: 1 }),
      makeStock({ id: 's-bag', itemId: 'water', locationId: 'bag', packedQuantity: 2 }),
      makeStock({ id: 's-power', itemId: 'battery', locationId: 'power', packedQuantity: 3 }),
      makeStock({ id: 's-kitchen', itemId: 'rice', locationId: 'kitchen', packedQuantity: 4 }),
      makeStock({ id: 's-car', itemId: 'water', locationId: 'car', packedQuantity: 9 }),
      makeStock({ id: 's-other', itemId: 'water', locationId: 'other', packedQuantity: 7 }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann'), householdRow('hh-2', 'zed')],
    householdMembers: [
      householdMemberRow('hh-1', 'ann', 'owner'),
      householdMemberRow('hh-1', 'cat', 'member'),
      householdMemberRow('hh-2', 'zed', 'owner'),
    ],
    locationMembers: [
      locationMemberRow('house', 'ann', 'viewer'),
      locationMemberRow('car', 'cat', 'organizer'),
      locationMemberRow('other', 'zed', 'organizer'),
    ],
  })
  world.setActiveHousehold('ann', 'hh-1')
  clearQueryLog(log)
}

beforeEach(seed)

async function run(query: string, userId: string, variables: Record<string, unknown>) {
  const res = await server.executeOperation(
    { query, variables },
    { contextValue: { userId, requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

const STOCKS = `query S($id: ID!, $all: Boolean) {
  itemStocks(locationId: $id, includeSubLocations: $all) { id }
}`
const GROUP_STOCKS = `query G($id: ID!, $all: Boolean) {
  itemGroupStocks(locationId: $id, includeSubLocations: $all) { id }
}`

function ids(rows: unknown): string[] {
  return ((rows ?? []) as Array<{ id: string }>).map((r) => r.id).sort()
}

describe('itemStocks round trips', () => {
  it('user waits for 2 queries in a row for the own view', async () => {
    const res = await run(STOCKS, 'ann', { id: 'house', all: false })
    expect(res.errors).toBeUndefined()
    expect(ids(res.data?.itemStocks)).toEqual(['s-house'])
    expect(roundTripsInARow(log)).toBe(2)
  })

  it('user waits for 2 queries in a row for the total view, and still sees only the subtree', async () => {
    const res = await run(STOCKS, 'ann', { id: 'bag', all: true })
    expect(res.errors).toBeUndefined()
    // Never House or Kitchen (above and beside Bag), Car or the other household.
    expect(ids(res.data?.itemStocks)).toEqual(['s-bag', 's-power'])
    expect(roundTripsInARow(log)).toBe(2)
    expect(log.calls).toHaveLength(3)
  })

  it('a person with a role at another tree only is still refused in the total view', async () => {
    const res = await run(STOCKS, 'cat', { id: 'house', all: true })
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(res.data).toBeNull()
    // The stock rows were never read.
    expect(log.calls).not.toContain('itemStock.findMany')
  })
})

describe('itemGroupStocks round trips', () => {
  it('user waits for 2 queries in a row for the total view', async () => {
    const res = await run(GROUP_STOCKS, 'ann', { id: 'house', all: true })
    expect(res.errors).toBeUndefined()
    expect(roundTripsInARow(log)).toBe(2)
  })

  it('a person with a role at another tree only is refused in the total view', async () => {
    const res = await run(GROUP_STOCKS, 'cat', { id: 'house', all: true })
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(log.calls).not.toContain('itemGroupStock.findMany')
  })
})

describe('the stock fake models the one-read tree filter', () => {
  it('reads every row of the tree that holds the location, and no other tree', async () => {
    // A fake that matched every row would keep the resolver tests green
    // (`subtreeIds` narrows the rows again), so this checks the fake itself.
    const rows = await prisma.location.findMany({
      where: { top: { treeLocations: { some: { id: 'bag' } } } },
      select: { id: true, parentId: true },
    })
    expect(rows.map((r) => r.id).sort()).toEqual(['bag', 'house', 'kitchen', 'power'])
    const none = await prisma.location.findMany({
      where: { top: { treeLocations: { some: { id: 'missing' } } } },
      select: { id: true },
    })
    expect(none).toEqual([])
  })
})
