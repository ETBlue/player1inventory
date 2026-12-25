import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { FakeLocation } from '../test/stockFake.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'

// The view preferences and the warning switches (sub-locations plan PR S2,
// tasks S2.4 and S2.5; design 2.1, 4.3, 4.7). The fixture: House › Go bag,
// and Car (another tree of the same household).
//
// | Person | Location roles |
// |---|---|
// | ann | House organizer |
// | ben | House participant |
// | vic | House viewer |
// | cat | Car organizer (no role at House) |

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const world = createHouseholdWorld()
  return { prisma: { ...world.client, $world: world } }
})

const PUBLISHED = vi.hoisted(() => ({ events: [] as { kinds: string[]; scope: string }[] }))
vi.mock('../lib/publishChange.js', () => ({
  publishChange: vi.fn(async (_ctx: unknown, kinds: string[]) => {
    PUBLISHED.events.push({ kinds, scope: 'location' })
  }),
  publishHouseholdChange: vi.fn(async (_ctx: unknown, kinds: string[]) => {
    PUBLISHED.events.push({ kinds, scope: 'household' })
  }),
}))

import { prisma } from '../lib/prisma.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world
const server = new ApolloServer<Context>({ typeDefs, resolvers })
const T = new Date('2026-12-25T00:00:00.000Z')

function loc(id: string, parentId: string | null, top: string): FakeLocation {
  return {
    id,
    householdId: 'hh-1',
    name: id,
    order: 0,
    parentId,
    topLocationId: top,
    createdAt: T,
    updatedAt: T,
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
  }
}

function seed() {
  PUBLISHED.events = []
  world.reset()
  world.stock.reset([loc('house', null, 'house'), loc('bag', 'house', 'house'), loc('car', null, 'car')], [])
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann')],
    householdMembers: ['ann', 'ben', 'vic', 'cat'].map((u) =>
      householdMemberRow('hh-1', u, u === 'ann' ? 'owner' : 'member'),
    ),
    locationMembers: [
      locationMemberRow('house', 'ann', 'organizer'),
      locationMemberRow('house', 'ben', 'participant'),
      locationMemberRow('house', 'vic', 'viewer'),
      locationMemberRow('car', 'cat', 'organizer'),
    ],
  })
  for (const u of ['ann', 'ben', 'vic', 'cat']) world.setActiveHousehold(u, 'hh-1')
}

async function run(query: string, variables: Record<string, unknown>, userId: string) {
  const res = await server.executeOperation(
    { query, variables },
    { contextValue: { userId, requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

const reasonOf = (res: Awaited<ReturnType<typeof run>>) =>
  res.errors?.[0]?.extensions?.reason ?? res.errors?.[0]?.extensions?.code

const SET_VIEW = `mutation V($id: ID!, $sub: Boolean, $warn: Boolean) {
  setLocationViewPreference(locationId: $id, includeSubLocations: $sub, includeSubLocationWarnings: $warn) {
    id includeSubLocations includeSubLocationWarnings
  }
}`
const VIEWS = `query { locations { id includeSubLocations includeSubLocationWarnings } }`

async function viewOf(userId: string, id: string) {
  const res = await run(VIEWS, {}, userId)
  expect(res.errors).toBeUndefined()
  const rows = res.data?.locations as Array<{ id: string; includeSubLocations: boolean; includeSubLocationWarnings: boolean }>
  const row = rows.find((r) => r.id === id)
  return row && { sub: row.includeSubLocations, warn: row.includeSubLocationWarnings }
}

const prefRow = (userId: string, locationId: string) =>
  world.locationPreferences.state.rows.find((r) => r.userId === userId && r.locationId === locationId)

beforeEach(seed)

describe('setLocationViewPreference (Q44, Q56)', () => {
  it('user sees the default before choosing: include sub-locations, with their warnings (N5)', async () => {
    expect(await viewOf('ben', 'house')).toEqual({ sub: true, warn: true })
    expect(await viewOf('ben', 'bag')).toEqual({ sub: true, warn: true })
  })

  it('user can choose "{name} only", and it is saved for them only', async () => {
    const res = await run(SET_VIEW, { id: 'house', sub: false }, 'ben')
    expect(res.errors).toBeUndefined()
    expect(res.data?.setLocationViewPreference).toEqual({
      id: 'house',
      includeSubLocations: false,
      includeSubLocationWarnings: true,
    })
    expect(await viewOf('ben', 'house')).toEqual({ sub: false, warn: true })
    // Another person's choice does not change.
    expect(await viewOf('ann', 'house')).toEqual({ sub: true, warn: true })
    expect(prefRow('ann', 'house')).toBeUndefined()
    // Another location does not change.
    expect(await viewOf('ben', 'bag')).toEqual({ sub: true, warn: true })
  })

  it('an argument left out keeps the stored value; null resets it to the default', async () => {
    await run(SET_VIEW, { id: 'house', sub: false, warn: false }, 'ben')
    await run(SET_VIEW, { id: 'house', warn: true }, 'ben')
    expect(await viewOf('ben', 'house')).toEqual({ sub: false, warn: true })
    await run(SET_VIEW, { id: 'house', sub: null }, 'ben')
    expect(prefRow('ben', 'house')?.includeSubLocations).toBeNull()
    expect(await viewOf('ben', 'house')).toEqual({ sub: true, warn: true })
  })

  it('a viewer may choose too (a personal view), and nothing is published', async () => {
    const res = await run(SET_VIEW, { id: 'bag', sub: false }, 'vic')
    expect(res.errors).toBeUndefined()
    expect(prefRow('vic', 'bag')?.includeSubLocations).toBe(false)
    expect(PUBLISHED.events).toEqual([])
  })

  it('a person with no role at the top location is refused, and nothing is written', async () => {
    const res = await run(SET_VIEW, { id: 'bag', sub: false }, 'cat')
    expect(reasonOf(res)).toBe('FORBIDDEN')
    expect(prefRow('cat', 'bag')).toBeUndefined()
  })
})

const UPDATE = `mutation U($id: ID!, $input: UpdateLocationInput!) {
  updateLocation(id: $id, input: $input) { id warnExpiring warnNotChecked notCheckedDays warnLowStock }
}`

const stored = (id: string) => world.stock.state.locations.find((l) => l.id === id)

describe('the warning switches (Q35, Q64, Q65)', () => {
  it('an organizer of the top location can turn the switches on for a sub-location', async () => {
    const res = await run(
      UPDATE,
      { id: 'bag', input: { warnExpiring: true, warnNotChecked: true, notCheckedDays: 30, warnLowStock: true } },
      'ann',
    )
    expect(res.errors).toBeUndefined()
    expect(res.data?.updateLocation).toEqual({
      id: 'bag',
      warnExpiring: true,
      warnNotChecked: true,
      notCheckedDays: 30,
      warnLowStock: true,
    })
    expect(stored('bag')?.name).toBe('bag')
    expect(PUBLISHED.events).toEqual([{ kinds: ['LOCATION'], scope: 'household' }])
  })

  it('a switch left out keeps its value', async () => {
    await run(UPDATE, { id: 'house', input: { warnLowStock: true } }, 'ann')
    await run(UPDATE, { id: 'house', input: { warnExpiring: true } }, 'ann')
    expect(stored('house')).toMatchObject({ warnLowStock: true, warnExpiring: true, warnNotChecked: false })
  })

  it.each(['vic', 'ben'])('%s (not an organizer) cannot set a switch', async (userId) => {
    const res = await run(UPDATE, { id: 'bag', input: { warnLowStock: true } }, userId)
    expect(reasonOf(res)).toBe('FORBIDDEN')
    expect(stored('bag')?.warnLowStock).toBe(false)
  })

  it.each([0, 366])('%s days is refused with NOT_CHECKED_DAYS_RANGE, and nothing is written', async (days) => {
    const res = await run(UPDATE, { id: 'house', input: { warnNotChecked: true, notCheckedDays: days } }, 'ann')
    expect(res.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
    expect(reasonOf(res)).toBe('NOT_CHECKED_DAYS_RANGE')
    expect(stored('house')).toMatchObject({ warnNotChecked: false, notCheckedDays: 180 })
    expect(PUBLISHED.events).toEqual([])
  })

  it('1 and 365 days are accepted', async () => {
    expect((await run(UPDATE, { id: 'house', input: { notCheckedDays: 1 } }, 'ann')).errors).toBeUndefined()
    expect((await run(UPDATE, { id: 'house', input: { notCheckedDays: 365 } }, 'ann')).errors).toBeUndefined()
    expect(stored('house')?.notCheckedDays).toBe(365)
  })
})
