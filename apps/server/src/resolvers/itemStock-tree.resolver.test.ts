import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { FakeLocation } from '../test/stockFake.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

// `itemStocks(locationId, includeSubLocations)` (sub-locations plan PR S2,
// task S2.2). The fixture of the plan's *Fixtures for location-scoped tests*:
// the item is stocked at House, Go bag, Power AND at Car (another tree of the
// same household), and at a tree of another household. So a read that
// ignores the tree, or reads the whole household, shows a row it must not.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const world = createHouseholdWorld()
  return { prisma: { ...world.client, $world: world } }
})

import { prisma } from '../lib/prisma.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world
const server = new ApolloServer<Context>({ typeDefs, resolvers })

function loc(id: string, parentId: string | null, top: string, householdId = 'hh-1'): FakeLocation {
  return { id, householdId, parentId, topLocationId: top }
}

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
      locationMemberRow('car', 'ann', 'organizer'),
      locationMemberRow('car', 'cat', 'organizer'),
      locationMemberRow('other', 'zed', 'organizer'),
    ],
  })
  world.setActiveHousehold('ann', 'hh-1')
}

const STOCKS = `query S($id: ID!, $all: Boolean) {
  itemStocks(locationId: $id, includeSubLocations: $all) { id locationId }
}`

async function stocks(userId: string, locationId: string, includeSubLocations?: boolean | null) {
  const res = await server.executeOperation(
    { query: STOCKS, variables: { id: locationId, all: includeSubLocations } },
    { contextValue: { userId, requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

function ids(res: Awaited<ReturnType<typeof stocks>>): string[] {
  const rows = (res.data?.itemStocks ?? []) as Array<{ id: string }>
  return rows.map((r) => r.id).sort()
}

beforeEach(seed)

describe('itemStocks with includeSubLocations', () => {
  it('user sees only the location’s own rows without the argument (today’s answer)', async () => {
    const res = await stocks('ann', 'house')
    expect(res.errors).toBeUndefined()
    expect(ids(res)).toEqual(['s-house'])
  })

  it('user sees only the own rows with includeSubLocations false or null', async () => {
    expect(ids(await stocks('ann', 'house', false))).toEqual(['s-house'])
    expect(ids(await stocks('ann', 'house', null))).toEqual(['s-house'])
  })

  it('user sees the location and every sub-location below it, each row with its own location', async () => {
    const res = await stocks('ann', 'house', true)
    expect(res.errors).toBeUndefined()
    // Never Car's row (another tree) nor the other household's row.
    expect(ids(res)).toEqual(['s-bag', 's-house', 's-power'])
    const rows = res.data?.itemStocks as Array<{ id: string; locationId: string }>
    expect(rows.find((r) => r.id === 's-power')?.locationId).toBe('power')
  })

  it('a sub-location with includeSubLocations reads only its own subtree, never its parent', async () => {
    expect(ids(await stocks('ann', 'bag', true))).toEqual(['s-bag', 's-power'])
  })

  it('a person with a role at another tree only is refused, and gets no rows', async () => {
    const res = await stocks('cat', 'house', true)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(res.data).toBeNull()
  })
})
