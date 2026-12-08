import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { shouldDeliver } from './live.resolver.js'

// The `NOTE` live kind (notes plan PR 2, task 2.6; design
// docs/global/notes/2026-12-07-notes-design.md, section 9).
//
// | Check | Why |
// |---|---|
// | one `NOTE` event at the note's location, after the commit | the web refetches `LocationNotes` only there |
// | nothing for a same-text or a refused write | a write that changes nothing publishes nothing |
// | a viewer there gets it; a member with no role there does not | `NOTE` is location-level: `shouldDeliver` asks `viewer` |
// | `Location.dataUpdatedAt` does not move | `NOTE` is not in `DATA_KINDS`: a note is not the location's data |
//
// The bus is watched with a recording listener on the default bus, as in
// `cart-live-publish.resolver.test.ts`. The listener also records whether a
// `$transaction` callback was still running when the event went out.

const hooks: { transactionDepth: number } = { transactionDepth: 0 }

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const vendors = createOwnedRowFake({
    model: 'Vendor',
    scope: 'householdId',
    rows: [{ id: 'ven_1', householdId: 'hh_home', name: 'Market' }] as never,
  })
  const worldTransaction = world.client.$transaction
  world.extend({
    vendor: vendors.client,
    $transaction: async (arg: unknown) => {
      hooks.transactionDepth += 1
      try {
        return await worldTransaction(arg)
      } finally {
        hooks.transactionDepth -= 1
      }
    },
  })
  return { prisma: { ...world.client, $world: world } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world

const ALICE = 'user_alice'
const BOB = 'user_bob'
const VERA = 'user_vera'
const MAX = 'user_max'
const LOC_A = 'loc_a'
const LOC_B = 'loc_b'
const OLD = new Date('2026-11-01T00:00:00.000Z')
const T0 = new Date('2026-12-01T08:00:00.000Z')
const TAB = 'tab-bob-1'

function seed() {
  hooks.transactionDepth = 0
  world.reset()
  world.stock.reset(
    [
      { id: LOC_A, householdId: 'hh_home' },
      { id: LOC_B, householdId: 'hh_home' },
    ],
    [],
  )
  for (const location of world.stock.state.locations) location.dataUpdatedAt = OLD
  world.seedHouseholds({
    households: [householdRow('hh_home', ALICE)],
    householdMembers: [
      householdMemberRow('hh_home', ALICE, 'owner'),
      householdMemberRow('hh_home', BOB, 'member'),
      householdMemberRow('hh_home', VERA, 'member'),
      householdMemberRow('hh_home', MAX, 'manager'),
    ],
    locationMembers: [
      locationMemberRow(LOC_A, ALICE, 'organizer'),
      locationMemberRow(LOC_B, ALICE, 'organizer'),
      locationMemberRow(LOC_A, BOB, 'participant'),
      locationMemberRow(LOC_A, VERA, 'viewer'),
    ],
  })
  world.locationNotes.reset([
    {
      id: 'n_a_ven',
      locationId: LOC_A,
      targetKey: 'vendor:ven_1',
      vendorId: 'ven_1',
      shelfId: null,
      recipeId: null,
      text: 'Bring bags',
      updatedAt: new Date(T0),
      updatedById: ALICE,
    },
  ])
}

type Seen = { event: ChangeEvent; inTransaction: boolean }
let seen: Seen[] = []
let unsubscribe: () => void = () => undefined

beforeEach(() => {
  seed()
  seen = []
  unsubscribe = liveEvents.subscribe((event) => {
    seen.push({ event, inTransaction: hooks.transactionDepth > 0 })
  })
})

afterEach(() => {
  unsubscribe()
  vi.restoreAllMocks()
})

const server = new ApolloServer<Context>({ typeDefs, resolvers })

const WRITE = `mutation M($l: ID!, $t: NoteTargetInput!, $text: String!, $base: String) {
  setLocationNote(locationId: $l, target: $t, text: $text, baseUpdatedAt: $base) { text }
}`

async function write(userId: string, variables: Record<string, unknown>) {
  const contextValue: Context = { userId, clientId: TAB }
  const res = await server.executeOperation({ query: WRITE, variables }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

function dataUpdatedAt(locationId: string): Date | null | undefined {
  return world.stock.state.locations.find((l) => l.id === locationId)?.dataUpdatedAt
}

describe('setLocationNote publishes NOTE', () => {
  it("a participant's write publishes one NOTE event at that location, after the commit", async () => {
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Back door sticks' })
    expect(result.errors).toBeUndefined()
    expect(seen).toEqual([
      {
        event: { kind: 'NOTE', householdId: 'hh_home', locationId: LOC_A, sourceClientId: TAB },
        inTransaction: false,
      },
    ])
  })

  it('a clear publishes NOTE too', async () => {
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: '',
      base: T0.toISOString(),
    })
    expect(result.errors).toBeUndefined()
    expect(seen.map((s) => s.event.kind)).toEqual(['NOTE'])
  })

  it('a same-text write publishes nothing', async () => {
    const result = await write(BOB, {
      l: LOC_A,
      t: { kind: 'VENDOR', id: 'ven_1' },
      text: 'Bring bags',
      base: T0.toISOString(),
    })
    expect(result.errors).toBeUndefined()
    expect(seen).toEqual([])
  })

  it('a refused write publishes nothing', async () => {
    const stale = await write(BOB, { l: LOC_A, t: { kind: 'VENDOR', id: 'ven_1' }, text: 'Mine' })
    expect(stale.errors?.[0]?.extensions?.reason).toBe('NOTE_CHANGED')
    const viewer = await write(VERA, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Mine' })
    expect(viewer.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(seen).toEqual([])
  })

  it('a note does not move Location.dataUpdatedAt (NOTE is not a data kind)', async () => {
    // Given both locations were last changed at OLD
    // When BOB writes a note at LOC_A
    const result = await write(BOB, { l: LOC_A, t: { kind: 'LOCATION' }, text: 'Back door sticks' })

    // Then the event went out (something PRESENT first, trap T16) and the
    // "Last updated" time did not move
    expect(result.errors).toBeUndefined()
    expect(seen).toHaveLength(1)
    expect(dataUpdatedAt(LOC_A)).toEqual(OLD)
  })
})

describe('shouldDeliver for a NOTE event', () => {
  const event: ChangeEvent = { kind: 'NOTE', householdId: 'hh_home', locationId: LOC_A }

  it('location viewer at the location gets it', async () => {
    expect(await shouldDeliver({ userId: VERA, clientId: 'tab-vera' }, event)).toBe(true)
  })

  it('a household manager with no role at the location does not get it', async () => {
    expect(await shouldDeliver({ userId: MAX, clientId: 'tab-max' }, event)).toBe(false)
  })

  it('location viewer at LOC_A does not get a NOTE event at LOC_B, where she has no role', async () => {
    const atB: ChangeEvent = { kind: 'NOTE', householdId: 'hh_home', locationId: LOC_B }
    expect(await shouldDeliver({ userId: VERA, clientId: 'tab-vera' }, atB)).toBe(false)
  })
})
