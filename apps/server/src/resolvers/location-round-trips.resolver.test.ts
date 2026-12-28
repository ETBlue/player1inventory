import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { FakeLocation } from '../test/stockFake.js'
import { clearQueryLog, type QueryLog, roundTripsInARow } from '../test/countQueries.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// How many queries the `locations` query (the web's `GetLocations`, the
// location switcher) makes ONE AFTER ANOTHER. Production pays 150 to 250 ms
// for each round trip (`lib/transactionLimits.ts`). Every page asks for this
// list. Bug doc: docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md.
//
// `countingClient` (test/countQueries.ts) logs every model call and the round
// trip it belongs to. Calls sent together share a round trip.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { countingClient, queryLog } = await import('../test/countQueries.js')
  const world = createHouseholdWorld()
  const log = queryLog()
  return { prisma: { ...countingClient(world.client, log), $world: world, $log: log } }
})

import { prisma } from '../lib/prisma.js'

const hooks = prisma as unknown as { $world: HouseholdWorld; $log: QueryLog }
const world = hooks.$world
const log = hooks.$log
const server = new ApolloServer<Context>({ typeDefs, resolvers })

const T = new Date('2026-12-01T00:00:00.000Z')

function loc(id: string, parentId: string | null, top: string, order: number, householdId = 'hh-1'): FakeLocation {
  const warnings = { warnExpiring: false, warnNotChecked: false, notCheckedDays: 7, warnLowStock: false }
  return { id, householdId, name: id, order, parentId, topLocationId: top, createdAt: T, updatedAt: T, ...warnings } as FakeLocation
}

// House > Bag, and Car: two trees of ann's household. Garage is a tree of the
// same household where ann has no role. Other is another household.
function seed() {
  world.reset()
  world.stock.reset(
    [
      loc('house', null, 'house', 0),
      loc('bag', 'house', 'house', 1),
      loc('car', null, 'car', 2),
      loc('garage', null, 'garage', 3),
      loc('other', null, 'other', 0, 'hh-2'),
    ],
    [],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann'), householdRow('hh-2', 'zed')],
    householdMembers: [
      householdMemberRow('hh-1', 'ann', 'owner'),
      householdMemberRow('hh-1', 'cat', 'member'),
      householdMemberRow('hh-2', 'ann', 'member'),
      householdMemberRow('hh-2', 'zed', 'owner'),
    ],
    locationMembers: [
      locationMemberRow('house', 'ann', 'organizer'),
      locationMemberRow('car', 'ann', 'viewer'),
      locationMemberRow('garage', 'cat', 'organizer'),
      // A role in the second household: it must not show in hh-1's list.
      locationMemberRow('other', 'ann', 'organizer'),
    ],
  })
  world.setActiveHousehold('ann', 'hh-1')
  clearQueryLog(log)
}

beforeEach(seed)

async function run(query: string, userId: string) {
  const res = await server.executeOperation(
    { query },
    { contextValue: { userId, requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

// The fields of the web's `GetLocations` (apps/web/src/apollo/operations/locations.graphql).
const LOCATIONS = `query {
  locations {
    id name description order createdAt updatedAt myRole dataUpdatedAt
    lastVisitedAt parentId topLocationId warnExpiring warnNotChecked
    notCheckedDays warnLowStock
  }
}`

describe('locations round trips', () => {
  it('user waits for 3 queries in a row for the location list, and sees only the locations with a role', async () => {
    const res = await run(LOCATIONS, 'ann')
    expect(res.errors).toBeUndefined()
    const rows = (res.data?.locations ?? []) as Array<{ id: string; myRole: string | null }>
    // Never Garage (no role) or Other (the second household). Bag gets
    // House's role (sub-locations design 3.2).
    expect(rows.map((r) => [r.id, r.myRole])).toEqual([
      ['house', 'organizer'],
      ['bag', 'organizer'],
      ['car', 'viewer'],
    ])
    expect(roundTripsInARow(log)).toBe(3)
  })

  it('a person with no role in the household gets an empty list', async () => {
    world.seedHouseholds({
      households: [householdRow('hh-1', 'ann')],
      householdMembers: [householdMemberRow('hh-1', 'ann', 'owner'), householdMemberRow('hh-1', 'dan', 'member')],
      locationMembers: [locationMemberRow('house', 'ann', 'organizer')],
    })
    clearQueryLog(log)
    const res = await run(LOCATIONS, 'dan')
    expect(res.errors).toBeUndefined()
    expect(res.data?.locations).toEqual([])
  })
})
