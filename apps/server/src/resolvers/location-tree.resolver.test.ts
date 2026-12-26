import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { INVITE_TOKEN_LENGTH } from '../lib/invite.js'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { FakeLocation } from '../test/stockFake.js'
import { assertTreeConsistent } from '../test/assertTreeConsistent.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { locationIdsWithRole, requireLocationRole } from '../lib/authz.js'

// The location tree and its access, on the shared fakes (sub-locations plan
// PR S1, tasks S1.4, S1.5, S1.7 and S1.8). Every test that writes the tree
// ends with `assertTreeConsistent`.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const world = createHouseholdWorld()
  return { prisma: { ...world.client, $world: world } }
})

// Each publish, and whether a transaction was still open when it ran.
const PUBLISHED = vi.hoisted(() => ({
  events: [] as { kinds: string[]; householdId: string; inTransaction: boolean }[],
  depth: 0,
}))
vi.mock('../lib/publishChange.js', () => ({
  publishChange: vi.fn(async () => undefined),
  publishHouseholdChange: vi.fn(async (_ctx: unknown, kinds: string[], householdId: string) => {
    PUBLISHED.events.push({ kinds, householdId, inTransaction: PUBLISHED.depth > 0 })
  }),
}))

import { prisma } from '../lib/prisma.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world
const server = new ApolloServer<Context>({ typeDefs, resolvers })
const T = new Date('2026-12-25T00:00:00.000Z')

// ── The fixture (plan *Fixtures for location-scoped tests*) ──
//
// hh-1: House › Go bag › Power, and a second top location Car.
// hh-2: Other › Other bag (a tree of another household).
//
// | Person | hh-1 role | Location roles |
// |---|---|---|
// | ann | owner | House organizer, Car organizer; also hh-2 member, Other organizer |
// | ben | member | House participant |
// | cat | member | Car participant |
// | dan | member | House organizer |
// | eve | member | Car organizer |
// | oli | manager | none (a manager with no role at House) |
function loc(id: string, name: string, parentId: string | null, top: string, householdId = 'hh-1'): FakeLocation {
  return { id, householdId, name, order: 0, parentId, topLocationId: top, createdAt: T, updatedAt: T }
}

function seed() {
  world.reset()
  world.stock.reset(
    [
      loc('house', 'House', null, 'house'),
      loc('bag', 'Go bag', 'house', 'house'),
      loc('power', 'Power', 'bag', 'house'),
      loc('car', 'Car', null, 'car'),
      loc('other', 'Other', null, 'other', 'hh-2'),
      loc('other-bag', 'Other bag', 'other', 'other', 'hh-2'),
    ],
    [],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann'), householdRow('hh-2', 'zed')],
    householdMembers: [
      householdMemberRow('hh-1', 'ann', 'owner'),
      householdMemberRow('hh-1', 'ben', 'member'),
      householdMemberRow('hh-1', 'cat', 'member'),
      householdMemberRow('hh-1', 'dan', 'member'),
      householdMemberRow('hh-1', 'eve', 'member'),
      householdMemberRow('hh-1', 'oli', 'manager'),
      householdMemberRow('hh-2', 'zed', 'owner'),
      householdMemberRow('hh-2', 'ann', 'member'),
    ],
    locationMembers: [
      locationMemberRow('house', 'ann', 'organizer'),
      locationMemberRow('car', 'ann', 'organizer'),
      locationMemberRow('house', 'ben', 'participant'),
      locationMemberRow('car', 'cat', 'participant'),
      locationMemberRow('house', 'dan', 'organizer'),
      locationMemberRow('car', 'eve', 'organizer'),
      locationMemberRow('other', 'ann', 'organizer'),
      locationMemberRow('other', 'zed', 'organizer'),
    ],
  })
  // A `User` row for every person: the deleted-account filter of
  // `peopleOfTop` reads it, and the fake refuses a role row with none.
  for (const person of ['ann', 'ben', 'cat', 'dan', 'eve', 'oli']) world.setActiveHousehold(person, 'hh-1')
  world.setActiveHousehold('zed', 'hh-2')
}

function ctxOf(userId: string): Context {
  return { userId, requestCache: {} } as Context
}

async function run(query: string, variables: Record<string, unknown>, userId: string) {
  const res = await server.executeOperation({ query, variables }, { contextValue: ctxOf(userId) })
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

const rows = () => world.stock.state.locations
const row = (id: string) => rows().find((r) => r.id === id)
const membersAt = (locationId: string) =>
  world.households.state.locationMembers
    .filter((m) => m.locationId === locationId)
    .map((m) => [m.userId, m.role])
    .sort()
const activities = () => world.households.state.householdActivities

const CREATE = `mutation C($name: String!, $parentId: ID) {
  createLocation(name: $name, parentId: $parentId) { id parentId topLocationId myRole }
}`
const MOVE = `mutation M($id: ID!, $parentId: ID, $gain: [ID!]!, $loss: [ID!]!, $members: [LocationMemberInput!]) {
  moveLocation(id: $id, parentId: $parentId, expectedGain: $gain, expectedLoss: $loss, members: $members) {
    id parentId topLocationId
  }
}`
const DELETE = `mutation D($id: ID!, $all: Boolean) { deleteLocation(id: $id, withSubLocations: $all) }`
const DEPTH = `mutation S($depth: Int!) { setMaxLocationDepth(depth: $depth) { id maxLocationDepth } }`
const LOCATIONS = `query { locations { id parentId topLocationId myRole hasOrganizer } }`

function reasonOf(res: Awaited<ReturnType<typeof run>>) {
  return res.errors?.[0]?.extensions?.reason ?? res.errors?.[0]?.extensions?.code
}

/** Count the `$transaction` callbacks that are open, so a publish inside one is seen. */
function watchTransactions() {
  const real = prisma.$transaction.bind(prisma) as (arg: unknown) => Promise<unknown>
  vi.spyOn(prisma, '$transaction').mockImplementation((async (arg: unknown) => {
    PUBLISHED.depth += 1
    try {
      return await real(arg)
    } finally {
      PUBLISHED.depth -= 1
    }
  }) as never)
}

beforeEach(() => {
  seed()
  PUBLISHED.events = []
  PUBLISHED.depth = 0
  watchTransactions()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a role on a sub-location is the role on its top location (S1.4)', () => {
  it('a participant of House may read and write stock in Go bag and Power', async () => {
    await expect(requireLocationRole(ctxOf('ben'), 'bag', 'participant')).resolves.toMatchObject({
      role: 'participant',
    })
    await expect(requireLocationRole(ctxOf('ben'), 'power', 'participant')).resolves.toMatchObject({
      role: 'participant',
    })
  })

  it('a person with a role at Car only is refused at Power', async () => {
    await expect(requireLocationRole(ctxOf('cat'), 'power', 'viewer')).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
  })

  it('a household manager with no role at House is refused at Power', async () => {
    await expect(requireLocationRole(ctxOf('oli'), 'power', 'viewer')).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
  })

  it("a sub-location under another household's top is never listed", async () => {
    const ids = await locationIdsWithRole(ctxOf('ann'), 'viewer', { householdId: 'hh-1' })
    expect(ids.sort()).toEqual(['bag', 'car', 'house', 'power'])
  })

  it('user sees the inherited role and organizer on every sub-location', async () => {
    const res = await run(LOCATIONS, {}, 'ben')
    expect(res.errors).toBeUndefined()
    const list = res.data?.locations as { id: string; myRole: string; hasOrganizer: boolean }[]
    expect(list.map((l) => [l.id, l.myRole, l.hasOrganizer]).sort()).toEqual([
      ['bag', 'participant', true],
      ['house', 'participant', true],
      ['power', 'participant', true],
    ])
  })
})

describe('role writes refuse a sub-location (S1.5)', () => {
  it('setLocationRole on a sub-location is refused', async () => {
    const res = await run(
      `mutation { setLocationRole(locationId: "bag", userId: "cat", role: viewer) { role } }`,
      {},
      'ann',
    )
    expect(reasonOf(res)).toBe('SUB_LOCATION_HAS_NO_MEMBERS')
    expect(membersAt('bag')).toEqual([])
  })

  it('leaveLocation on a sub-location is refused', async () => {
    const res = await run(`mutation { leaveLocation(locationId: "bag") }`, {}, 'ben')
    expect(reasonOf(res)).toBe('SUB_LOCATION_HAS_NO_MEMBERS')
    expect(membersAt('house')).toContainEqual(['ben', 'participant'])
  })

  it('an invite that names a sub-location is refused when it is made', async () => {
    const res = await run(
      `mutation { createInvite(householdRole: member, locationRoles: [{ locationId: "bag", role: viewer }]) { id } }`,
      {},
      'ann',
    )
    expect(reasonOf(res)).toBe('SUB_LOCATION_HAS_NO_MEMBERS')
  })

  it('an invite made before a demotion gives no role at the now-sub-location', async () => {
    // Given an invite for Car and House, then Car went inside House
    const token = 'tok_tree'.padEnd(INVITE_TOKEN_LENGTH, '0')
    world.households.state.householdInvites.push({
      id: 'inv-tree',
      householdId: 'hh-1',
      token,
      householdRole: 'member',
      locationRoles: [
        { locationId: 'car', role: 'viewer' },
        { locationId: 'house', role: 'viewer' },
      ],
      createdById: 'ann',
      createdAt: T,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
      usedAt: null,
      usedById: null,
      revokedAt: null,
    })
    const car = row('car')
    if (car) {
      car.parentId = 'house'
      car.topLocationId = 'house'
    }
    world.households.state.locationMembers = world.households.state.locationMembers.filter(
      (m) => m.locationId !== 'car',
    )
    // When a new person (a `User` row, in no household) joins with it
    world.users.state.rows.push({
      id: 'new',
      displayName: 'New',
      email: null,
      lastSeenAt: null,
      deletedAt: null,
      householdSetupAt: T,
      activeHouseholdId: null,
      locationSort: null,
      createdAt: T,
      updatedAt: T,
    })
    const res = await run(`mutation J($t: String!) { joinHousehold(token: $t) { id } }`, { t: token }, 'new')
    // Then they get House only
    expect(res.errors).toBeUndefined()
    expect(membersAt('car')).toEqual([])
    expect(membersAt('house')).toContainEqual(['new', 'viewer'])
  })
})

describe('createLocation inside a location (S1.7)', () => {
  it('user can add a sub-location as an organizer of the top, with no member row', async () => {
    const res = await run(CREATE, { name: 'Torch', parentId: 'power' }, 'dan')
    expect(res.errors).toBeUndefined()
    const created = res.data?.createLocation as { id: string; parentId: string; topLocationId: string; myRole: string }
    expect(created).toMatchObject({ parentId: 'power', topLocationId: 'house', myRole: 'organizer' })
    expect(membersAt(created.id)).toEqual([])
    expect(PUBLISHED.events).toEqual([{ kinds: ['LOCATION'], householdId: 'hh-1', inTransaction: false }])
    assertTreeConsistent(rows())
  })

  it('a participant of the top may not add a sub-location', async () => {
    const res = await run(CREATE, { name: 'Torch', parentId: 'bag' }, 'ben')
    expect(reasonOf(res)).toBe('FORBIDDEN')
    expect(rows()).toHaveLength(6)
  })

  it('a parent at the deepest level is refused', async () => {
    const hh = world.households.state.households.find((h) => h.id === 'hh-1')
    if (hh) hh.maxLocationDepth = 2
    const res = await run(CREATE, { name: 'Torch', parentId: 'power' }, 'dan')
    expect(reasonOf(res)).toBe('LOCATION_TREE_TOO_DEEP')
    expect(rows()).toHaveLength(6)
  })

  it('a sub-location create takes the household lock before it reads the parent', async () => {
    const lock = vi.spyOn(world.client.household, 'updateMany')
    const read = vi.spyOn(world.client.location, 'findFirst')
    const res = await run(CREATE, { name: 'Torch', parentId: 'bag' }, 'dan')
    expect(res.errors).toBeUndefined()
    expect(lock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'hh-1' } }))
    expect(lock.mock.invocationCallOrder[0] ?? Infinity).toBeLessThan(read.mock.invocationCallOrder[0] ?? 0)
  })
})

describe('moveLocation (S1.7, S1.8)', () => {
  it('user can move a location inside one tree; nobody gains or loses access', async () => {
    const res = await run(MOVE, { id: 'power', parentId: 'house', gain: [], loss: [] }, 'dan')
    expect(res.errors).toBeUndefined()
    expect(row('power')).toMatchObject({ parentId: 'house', topLocationId: 'house' })
    const entry = activities().find((a) => a.action === 'LOCATION_MOVED')
    expect(entry?.details).toEqual({ locationName: 'Power', fromName: 'Go bag', toName: 'House', gained: 0, lost: 0 })
    expect(PUBLISHED.events).toEqual([{ kinds: ['LOCATION'], householdId: 'hh-1', inTransaction: false }])
    assertTreeConsistent(rows())
  })

  it('a move to another tree needs organizer at both tops', async () => {
    const res = await run(MOVE, { id: 'bag', parentId: 'car', gain: ['cat', 'eve'], loss: ['ben', 'dan'] }, 'dan')
    expect(reasonOf(res)).toBe('FORBIDDEN')
    expect(row('bag')?.parentId).toBe('house')
  })

  it('user can move a subtree to another tree; access then comes from the new top', async () => {
    const res = await run(MOVE, { id: 'bag', parentId: 'car', gain: ['cat', 'eve'], loss: ['ben', 'dan'] }, 'ann')
    expect(res.errors).toBeUndefined()
    expect(row('power')?.topLocationId).toBe('car')
    await expect(requireLocationRole(ctxOf('ben'), 'power', 'viewer')).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
    await expect(requireLocationRole(ctxOf('cat'), 'power', 'participant')).resolves.toBeDefined()
    assertTreeConsistent(rows())
  })

  it('a move whose people changed since the dialog opened is refused and writes nothing', async () => {
    const res = await run(MOVE, { id: 'bag', parentId: 'car', gain: ['cat', 'eve'], loss: ['ben'] }, 'ann')
    expect(reasonOf(res)).toBe('LOCATION_MOVE_CHANGED')
    expect(row('power')?.topLocationId).toBe('house')
    expect(activities()).toEqual([])
    expect(PUBLISHED.events).toEqual([])
  })

  it('a deleted account with a role row does not count as gaining or losing access', async () => {
    // Given ben, a House participant, deleted their account; his role row is still there
    const ben = world.users.state.rows.find((r) => r.id === 'ben')
    if (!ben) throw new Error('no User row for ben')
    ben.deletedAt = T
    // When ann moves Go bag to Car with the loss the dialog showed (dan only:
    // `locationPeople` does not list ben)
    const res = await run(MOVE, { id: 'bag', parentId: 'car', gain: ['cat', 'eve'], loss: ['dan'] }, 'ann')
    // Then the move is done, not refused with LOCATION_MOVE_CHANGED
    expect(res.errors).toBeUndefined()
    expect(row('power')?.topLocationId).toBe('car')
    expect(activities().find((a) => a.action === 'LOCATION_MOVED')?.details).toMatchObject({ gained: 2, lost: 1 })
    assertTreeConsistent(rows())
  })

  it('a promotion does not give a deleted account a role row at the new top', async () => {
    // Given ben, a House participant, deleted their account
    const ben = world.users.state.rows.find((r) => r.id === 'ben')
    if (!ben) throw new Error('no User row for ben')
    ben.deletedAt = T
    // When dan makes Go bag a top location and keeps the old top's people
    const res = await run(MOVE, { id: 'bag', parentId: null, gain: [], loss: [] }, 'dan')
    // Then the live people get their roles, and ben gets none
    expect(res.errors).toBeUndefined()
    expect(membersAt('bag')).toEqual([
      ['ann', 'organizer'],
      ['dan', 'organizer'],
    ])
  })

  it('a demotion deletes the moved top location’s own member rows', async () => {
    const res = await run(MOVE, { id: 'car', parentId: 'house', gain: ['ben', 'dan'], loss: ['cat', 'eve'] }, 'ann')
    expect(res.errors).toBeUndefined()
    expect(membersAt('car')).toEqual([])
    expect(row('car')).toMatchObject({ parentId: 'house', topLocationId: 'house' })
    assertTreeConsistent(rows())
  })

  it('a promotion keeps the old top’s people by default', async () => {
    const res = await run(MOVE, { id: 'bag', parentId: null, gain: [], loss: [] }, 'dan')
    expect(res.errors).toBeUndefined()
    expect(membersAt('bag')).toEqual([
      ['ann', 'organizer'],
      ['ben', 'participant'],
      ['dan', 'organizer'],
    ])
    expect(row('power')?.topLocationId).toBe('bag')
    const entry = activities().find((a) => a.action === 'LOCATION_MOVED')
    expect(entry?.details).toMatchObject({ fromName: 'House', toName: null })
    assertTreeConsistent(rows())
  })

  it('a promotion writes the people the dialog kept', async () => {
    const res = await run(
      MOVE,
      { id: 'bag', parentId: null, gain: [], loss: ['ann', 'ben'], members: [{ userId: 'dan', role: 'organizer' }] },
      'dan',
    )
    expect(res.errors).toBeUndefined()
    expect(membersAt('bag')).toEqual([['dan', 'organizer']])
    assertTreeConsistent(rows())
  })

  it('a move into its own sub-location is refused', async () => {
    const res = await run(MOVE, { id: 'house', parentId: 'power', gain: [], loss: [] }, 'ann')
    expect(reasonOf(res)).toBe('LOCATION_CYCLE')
  })

  it('a move that makes the tree too deep is refused', async () => {
    const hh = world.households.state.households.find((h) => h.id === 'hh-1')
    if (hh) hh.maxLocationDepth = 2
    const res = await run(MOVE, { id: 'car', parentId: 'power', gain: ['ben', 'dan'], loss: ['cat', 'eve'] }, 'ann')
    expect(reasonOf(res)).toBe('LOCATION_TREE_TOO_DEEP')
    expect(row('car')?.parentId).toBeNull()
  })

  it('a move to the parent it already has writes and publishes nothing', async () => {
    const res = await run(MOVE, { id: 'bag', parentId: 'house', gain: [], loss: [] }, 'dan')
    expect(res.errors).toBeUndefined()
    expect(activities()).toEqual([])
    expect(PUBLISHED.events).toEqual([])
  })

  it('the lock comes first and the activity row last', async () => {
    const lock = vi.spyOn(world.client.household, 'updateMany')
    const read = vi.spyOn(world.client.location, 'findMany')
    const write = vi.spyOn(world.client.location, 'updateMany')
    const log = vi.spyOn(world.client.householdActivity, 'create')
    const res = await run(MOVE, { id: 'bag', parentId: 'car', gain: ['cat', 'eve'], loss: ['ben', 'dan'] }, 'ann')
    expect(res.errors).toBeUndefined()
    const first = (spy: { mock: { invocationCallOrder: number[] } }) => spy.mock.invocationCallOrder[0] ?? 0
    const last = (spy: { mock: { invocationCallOrder: number[] } }) =>
      spy.mock.invocationCallOrder[spy.mock.invocationCallOrder.length - 1] ?? 0
    expect(lock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'hh-1' } }))
    expect(log).toHaveBeenCalledTimes(1)
    expect(first(lock)).toBeLessThan(first(read))
    expect(last(write)).toBeLessThan(first(log))
  })
})

describe('deleteLocation with sub-locations (S1.7)', () => {
  it('an organizer of the top may delete a sub-location; its children move up', async () => {
    const res = await run(DELETE, { id: 'bag' }, 'dan')
    expect(res.errors).toBeUndefined()
    expect(row('bag')).toBeUndefined()
    expect(row('power')).toMatchObject({ parentId: 'house', topLocationId: 'house' })
    assertTreeConsistent(rows())
  })

  it('an organizer who is a household member may not delete a top location', async () => {
    const res = await run(DELETE, { id: 'house' }, 'dan')
    expect(reasonOf(res)).toBe('FORBIDDEN')
    expect(row('house')).toBeDefined()
  })

  it('children of a deleted top location become top locations with its people', async () => {
    const res = await run(DELETE, { id: 'house' }, 'oli')
    expect(res.errors).toBeUndefined()
    expect(row('bag')).toMatchObject({ parentId: null, topLocationId: 'bag' })
    expect(row('power')?.topLocationId).toBe('bag')
    expect(membersAt('bag')).toEqual([
      ['ann', 'organizer'],
      ['ben', 'participant'],
      ['dan', 'organizer'],
    ])
    expect(activities()).toEqual([])
    assertTreeConsistent(rows())
  })

  it('user can delete a location with its sub-locations; the log counts them all', async () => {
    const res = await run(DELETE, { id: 'house', all: true }, 'ann')
    expect(res.errors).toBeUndefined()
    expect(rows().map((r) => r.id).sort()).toEqual(['car', 'other', 'other-bag'])
    const entry = activities().find((a) => a.action === 'LOCATIONS_DELETED')
    expect(entry?.details).toEqual({ count: 3 })
    assertTreeConsistent(rows())
  })
})

describe('setMaxLocationDepth (S1.7, S1.8)', () => {
  it('a household member may not change it', async () => {
    const res = await run(DEPTH, { depth: 3 }, 'ben')
    expect(reasonOf(res)).toBe('FORBIDDEN')
  })

  it('a value out of 1 to 8 is refused', async () => {
    const res = await run(DEPTH, { depth: 9 }, 'oli')
    expect(reasonOf(res)).toBe('LOCATION_DEPTH_RANGE')
  })

  it('a value below the deepest tree is refused, naming that tree', async () => {
    const res = await run(DEPTH, { depth: 1 }, 'oli')
    expect(res.errors?.[0]?.extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      reason: 'LOCATION_TREE_TOO_DEEP',
      locationName: 'House',
      depth: 2,
    })
  })

  it('user can change it; the same value again publishes nothing', async () => {
    const res = await run(DEPTH, { depth: 3 }, 'oli')
    expect(res.errors).toBeUndefined()
    expect(res.data?.setMaxLocationDepth).toEqual({ id: 'hh-1', maxLocationDepth: 3 })
    expect(PUBLISHED.events).toEqual([{ kinds: ['LOCATION'], householdId: 'hh-1', inTransaction: false }])
    const again = await run(DEPTH, { depth: 3 }, 'oli')
    expect(again.errors).toBeUndefined()
    expect(PUBLISHED.events).toHaveLength(1)
  })
})
