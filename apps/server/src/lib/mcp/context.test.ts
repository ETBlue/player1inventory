import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdWorld } from '../../test/householdWorld.js'

// The household pin of an MCP tool call (MCP plan PR 2b, task 2b.4).
//
// ── THE FIXTURE ──
//
// MIA is in households A and B, with an organizer role on one location in
// each. She acts in B (`activeHouseholdId` = B). BOTH locations are named
// "Home", so "reads A" and "reads the household she acts in" give the same
// names and differ only in the id. A token made for A must read A.

vi.mock('../prisma.js', async () => {
  const { createHouseholdWorld } = await import('../../test/householdWorld.js')
  const world = createHouseholdWorld()
  return { prisma: { ...world.client, $world: world } }
})

import { prisma } from '../prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../../test/householdRows.js'
import { mcpContext } from './context.js'
import { LOCATIONS } from './documents.js'
import { runQuery } from './runQuery.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world

const MIA = 'user_mia'
const HH_A = 'hh_a'
const HH_B = 'hh_b'
const T = new Date('2026-11-01T00:00:00.000Z')

beforeEach(() => {
  world.reset()
  world.stock.reset(
    [
      { id: 'loc_a_home', householdId: HH_A, name: 'Home', order: 0, createdAt: T, updatedAt: T },
      { id: 'loc_b_home', householdId: HH_B, name: 'Home', order: 0, createdAt: T, updatedAt: T },
    ],
    [],
  )
  world.seedHouseholds({
    households: [householdRow(HH_A, MIA), householdRow(HH_B, 'user_bea')],
    householdMembers: [
      householdMemberRow(HH_A, MIA, 'owner'),
      householdMemberRow(HH_B, 'user_bea', 'owner'),
      householdMemberRow(HH_B, MIA, 'member'),
    ],
    locationMembers: [
      locationMemberRow('loc_a_home', MIA, 'organizer'),
      locationMemberRow('loc_b_home', MIA, 'organizer'),
    ],
  })
  world.setActiveHousehold(MIA, HH_B)
})

type Locations = { locations: { id: string; name: string }[] }

describe('mcpContext', () => {
  it('reads the token household, not the household the person acts in', async () => {
    // Control: with no pin, the person reads B, the household she acts in.
    const unpinned = await runQuery<Locations>({ userId: MIA, requestCache: {} }, LOCATIONS)
    expect(unpinned.locations.map((l) => l.id)).toEqual(['loc_b_home'])

    // A token made for A reads A only.
    const pinned = await runQuery<Locations>(mcpContext({ userId: MIA, householdId: HH_A }), LOCATIONS)
    expect(pinned.locations).toEqual([
      { id: 'loc_a_home', name: 'Home', description: null, myRole: 'organizer', lastVisitedAt: null, parentId: null },
    ])
  })

  it('is English, with no tab id and no shown household', () => {
    const ctx = mcpContext({ userId: MIA, householdId: HH_A })
    expect(ctx.userId).toBe(MIA)
    expect(ctx.language).toBe('en')
    expect(ctx.clientId).toBeUndefined()
    expect(ctx.shownHouseholdId).toBeUndefined()
  })

  it('gives every call its own request cache', () => {
    const one = mcpContext({ userId: MIA, householdId: HH_A })
    const two = mcpContext({ userId: MIA, householdId: HH_A })
    expect(one.requestCache).not.toBe(two.requestCache)
  })
})
