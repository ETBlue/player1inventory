import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { InventoryLogFake } from '../test/inventoryLogFake.js'
import type { FakeLocation } from '../test/stockFake.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'
import type { createItemGroupFake } from '../test/itemGroupFake.js'

// `locationWarnings` (sub-locations plan PR S2, task S2.6, design 4.7): one
// row per location the caller can see, with that location's OWN counts of
// the switches that are on. The web adds the sub-locations' counts.
//
// Fixture: House › Go bag › Power, Car (another tree; ann has no role
// there), and Other (another household, where ann is also a member with a
// role). Every location holds a low, never-checked item.

const DAY = 86_400_000
const NOW = new Date('2026-12-25T12:00:00.000Z')

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createInventoryLogFake } = await import('../test/inventoryLogFake.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const logs = createInventoryLogFake()
  const base = { userId: 'ann', targetUnit: 'package', measurementUnit: null, amountPerPackage: null, consumable: true }
  const items = createOwnedRowFake({
    model: 'Item',
    scope: 'householdId',
    rows: [
      { ...base, id: 'water', householdId: 'hh-1', expirationMode: 'date', estimatedDueDays: null, expirationThreshold: 3 },
      { ...base, id: 'bread', householdId: 'hh-1', expirationMode: 'days_from_purchase', estimatedDueDays: 5, expirationThreshold: 2 },
      { ...base, id: 'other-item', householdId: 'hh-2', expirationMode: 'disabled', estimatedDueDays: null, expirationThreshold: null },
      // Interchangeable groups plan PR G2: the members of 葉菜.
      { ...base, id: 'napa', householdId: 'hh-1', expirationMode: 'disabled', estimatedDueDays: null, expirationThreshold: null },
      { ...base, id: 'cabbage', householdId: 'hh-1', expirationMode: 'disabled', estimatedDueDays: null, expirationThreshold: null },
    ],
  })
  const { createItemGroupFake } = await import('../test/itemGroupFake.js')
  const groups = createItemGroupFake()
  world.extend(
    {
      inventoryLog: logs.client,
      item: { findMany: items.client.findMany },
      itemGroupMember: groups.client.itemGroupMember,
      itemGroupStock: groups.client.itemGroupStock,
    },
    [logs.state as unknown as Record<string, unknown>],
  )
  return { prisma: { ...world.client, $world: world, $logs: logs, $groups: groups } }
})

import { prisma } from '../lib/prisma.js'

const handles = prisma as unknown as {
  $world: HouseholdWorld
  $logs: InventoryLogFake
  $groups: ReturnType<typeof createItemGroupFake>
}
const world = handles.$world
const logs = handles.$logs
const groups = handles.$groups
const server = new ApolloServer<Context>({ typeDefs, resolvers })

const ALL_ON = { warnExpiring: true, warnNotChecked: true, notCheckedDays: 180, warnLowStock: true }
const ALL_OFF = { warnExpiring: false, warnNotChecked: false, notCheckedDays: 180, warnLowStock: false }

function loc(
  id: string,
  parentId: string | null,
  top: string,
  switches = ALL_ON,
  householdId = 'hh-1',
): FakeLocation {
  return { id, householdId, parentId, topLocationId: top, ...switches }
}

// Low (1 below refill 2) and never checked.
const lowNeverChecked = (id: string, itemId: string, locationId: string) =>
  makeStock({ id, itemId, locationId, packedQuantity: 1, targetQuantity: 4, refillThreshold: 2, isActive: true, lastCheckedAt: null })

function seed() {
  world.reset()
  groups.state.groups = []
  groups.state.members = []
  groups.state.stocks = []
  world.stock.reset(
    [
      loc('house', null, 'house'),
      loc('bag', 'house', 'house'),
      loc('power', 'bag', 'house', ALL_OFF),
      loc('car', null, 'car'),
      loc('other', null, 'other', ALL_ON, 'hh-2'),
    ],
    [
      // House: water expires in 2 days (threshold 3), checked yesterday, fine amount.
      makeStock({
        id: 's-house-water',
        itemId: 'water',
        locationId: 'house',
        packedQuantity: 4,
        targetQuantity: 4,
        refillThreshold: 2,
        isActive: true,
        dueDate: new Date(NOW.getTime() + 2 * DAY),
        lastCheckedAt: new Date(NOW.getTime() - DAY),
      }),
      // House: bread bought 4 days ago, 5 days from purchase: 1 day left (threshold 2).
      makeStock({
        id: 's-house-bread',
        itemId: 'bread',
        locationId: 'house',
        packedQuantity: 1,
        targetQuantity: 1,
        refillThreshold: 0,
        isActive: true,
        lastCheckedAt: new Date(NOW.getTime() - DAY),
      }),
      lowNeverChecked('s-bag', 'water', 'bag'),
      lowNeverChecked('s-power', 'water', 'power'),
      lowNeverChecked('s-car', 'water', 'car'),
      lowNeverChecked('s-other', 'other-item', 'other'),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann'), householdRow('hh-2', 'zed')],
    householdMembers: [
      householdMemberRow('hh-1', 'ann', 'owner'),
      householdMemberRow('hh-1', 'cat', 'member'),
      householdMemberRow('hh-2', 'zed', 'owner'),
      householdMemberRow('hh-2', 'ann', 'member'),
    ],
    locationMembers: [
      locationMemberRow('house', 'ann', 'viewer'),
      locationMemberRow('car', 'cat', 'organizer'),
      locationMemberRow('other', 'ann', 'organizer'),
      locationMemberRow('other', 'zed', 'organizer'),
    ],
  })
  world.setActiveHousehold('ann', 'hh-1')
  world.setActiveHousehold('cat', 'hh-1')
  logs.reset([])
  void logs.client.create({
    data: { itemId: 'bread', locationId: 'house', userId: 'ann', delta: 1, quantity: 1, occurredAt: new Date(NOW.getTime() - 4 * DAY) },
  })
  // A purchase of bread at Car, newer: it must not count for House.
  void logs.client.create({
    data: { itemId: 'bread', locationId: 'car', userId: 'cat', delta: 1, quantity: 1, occurredAt: NOW },
  })
}

const WARNINGS = `query { locationWarnings { locationId expiring notChecked low } }`

async function warnings(userId: string) {
  const res = await server.executeOperation(
    { query: WARNINGS },
    { contextValue: { userId, requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected single result')
  return res.body.singleResult
}

type Row = { locationId: string; expiring: number; notChecked: number; low: number }
const byLocation = (res: Awaited<ReturnType<typeof warnings>>) =>
  Object.fromEntries(((res.data?.locationWarnings ?? []) as Row[]).map((r) => [r.locationId, r]))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  seed()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('locationWarnings', () => {
  it('user sees each location’s own counts, per switch', async () => {
    const res = await warnings('ann')
    expect(res.errors).toBeUndefined()
    const rows = byLocation(res)
    // House: water expiring (date), bread expiring (days from purchase).
    expect(rows.house).toEqual({ locationId: 'house', expiring: 2, notChecked: 0, low: 0 })
    // A bag's counts are its own; they are NOT added to its parent.
    expect(rows.bag).toEqual({ locationId: 'bag', expiring: 0, notChecked: 1, low: 1 })
  })

  it('user sees the Expiring warning from the purchase date a move carried, not the move time', async () => {
    // Given bread bought at House 1 day ago (4 days left, no warning), then
    // moved INTO House an hour ago, carrying the purchase of 4 days ago (move
    // stock design 2026-12-28, 3.2). The move is the newest row that added
    // stock. Read by its own time, or skipped, bread would have no warning.
    logs.reset([])
    await logs.client.create({
      data: { itemId: 'bread', locationId: 'house', userId: 'ann', delta: 1, quantity: 1, occurredAt: new Date(NOW.getTime() - DAY) },
    })
    await logs.client.create({
      data: {
        itemId: 'bread',
        locationId: 'house',
        userId: 'ann',
        delta: 1,
        quantity: 2,
        occurredAt: new Date(NOW.getTime() - 60 * 60 * 1000),
        logKey: 'move',
        logParams: { fromLocationId: 'car', fromLocationName: 'Car', purchasedAt: new Date(NOW.getTime() - 4 * DAY).toISOString() },
      },
    })

    const rows = byLocation(await warnings('ann'))

    // Then bread still counts as expiring at House: 1 day left
    expect(rows.house).toEqual({ locationId: 'house', expiring: 2, notChecked: 0, low: 0 })
  })

  it('a location with its switches off counts nothing, but is listed', async () => {
    const rows = byLocation(await warnings('ann'))
    expect(rows.power).toEqual({ locationId: 'power', expiring: 0, notChecked: 0, low: 0 })
  })

  it('only the locations the caller can see, in the household they act in', async () => {
    const rows = byLocation(await warnings('ann'))
    // Car: another tree where ann has no role. Other: another household.
    expect(Object.keys(rows).sort()).toEqual(['bag', 'house', 'power'])
  })

  it('another person sees their own locations', async () => {
    const rows = byLocation(await warnings('cat'))
    expect(Object.keys(rows)).toEqual(['car'])
    expect(rows.car).toEqual({ locationId: 'car', expiring: 0, notChecked: 1, low: 1 })
  })
})

// Interchangeable groups plan PR G2, task G2.3 (design 2026-12-26, 2.4).
//
// 葉菜 (napa and cabbage, each counts as 4). At House: 0.5 napa (2 份), with
// a group target 8 and the refill level given by the test. At Car: 3 cabbage
// (12 份): summed into House, House would not be low. The bag has its own
// group row (refill 4) and no member stock: it is low there, and that is
// NOT added to House. Power (switches off) has a group row too.
function seedGroups(houseRefill: number) {
  const T = new Date('2026-12-20T00:00:00.000Z')
  const member = (itemId: string) => ({ groupId: 'g-greens', itemId, countsAs: 4, order: 0, updatedAt: T })
  const row = (id: string, locationId: string, refillThreshold: number) => ({
    id,
    groupId: 'g-greens',
    locationId,
    isActive: true,
    targetQuantity: 8,
    refillThreshold,
    createdAt: T,
    updatedAt: T,
  })
  groups.state.groups.push({
    id: 'g-greens',
    name: 'Leafy greens',
    names: { en: 'Leafy greens', tw: '葉菜' },
    description: null,
    unit: null,
    unitNames: {},
    householdId: 'hh-1',
    createdAt: T,
    updatedAt: T,
  })
  groups.state.members.push(member('napa'), member('cabbage'))
  groups.state.stocks.push(row('gs-house', 'house', houseRefill), row('gs-bag', 'bag', 4), row('gs-power', 'power', 4))
  const fine = { targetQuantity: 0, refillThreshold: 0, isActive: true, lastCheckedAt: new Date(NOW.getTime() - DAY) }
  world.stock.state.itemStocks.push(
    makeStock({ ...fine, id: 's-house-napa', itemId: 'napa', locationId: 'house', packedQuantity: 0.5 }),
    makeStock({ ...fine, id: 's-car-cabbage', itemId: 'cabbage', locationId: 'car', packedQuantity: 3 }),
  )
}

describe('locationWarnings with interchangeable groups', () => {
  it('user sees a low group counted once at its location, and not added to the parent', async () => {
    seedGroups(4)
    const res = await warnings('ann')
    expect(res.errors).toBeUndefined()
    const rows = byLocation(res)
    // House: 2 份 below 4. Car's 12 份 do not count at House.
    expect(rows.house).toEqual({ locationId: 'house', expiring: 2, notChecked: 0, low: 1 })
    // The bag: its own low water and its own low group.
    expect(rows.bag).toEqual({ locationId: 'bag', expiring: 0, notChecked: 1, low: 2 })
    // Power: the switches are off.
    expect(rows.power).toEqual({ locationId: 'power', expiring: 0, notChecked: 0, low: 0 })
  })

  it('a group exactly at its refill level does not count', async () => {
    seedGroups(2)
    const rows = byLocation(await warnings('ann'))
    expect(rows.house?.low).toBe(0)
  })
})
