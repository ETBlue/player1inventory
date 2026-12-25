import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { InventoryLogFake } from '../test/inventoryLogFake.js'
import type { FakeLocation } from '../test/stockFake.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'

// `consumeRecipes` from a sub-location (sub-locations plan PR S2, task S2.3,
// design 4.4 and owner answer N6): `ConsumeRecipesItemInput.locationId` takes
// one item from another place of the cook location's tree. The fixture:
// House › Go bag, and Car (another tree of the same household) with its own
// stock of the same item.

// Every row lock the cook takes, as `itemId@locationId`.
const LOCKS = vi.hoisted(() => ({ taken: [] as string[] }))

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createInventoryLogFake } = await import('../test/inventoryLogFake.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const logs = createInventoryLogFake()
  const items = createOwnedRowFake({
    model: 'Item',
    scope: 'householdId',
    rows: [
      {
        id: 'rice',
        householdId: 'hh-1',
        targetUnit: 'package',
        measurementUnit: null,
        amountPerPackage: null,
        consumeAmount: 1,
        consumable: true,
      },
      {
        id: 'beans',
        householdId: 'hh-1',
        targetUnit: 'package',
        measurementUnit: null,
        amountPerPackage: null,
        consumeAmount: 1,
        consumable: true,
      },
    ],
  })
  const recipes = createOwnedRowFake<{ id: string; householdId: string; lastCookedAt: Date | null }>({
    model: 'Recipe',
    scope: 'householdId',
  })
  world.extend(
    {
      inventoryLog: logs.client,
      item: { findMany: items.client.findMany },
      recipe: { updateMany: recipes.client.updateMany },
    },
    [logs.state as unknown as Record<string, unknown>, recipes.state as unknown as Record<string, unknown>],
  )
  // The row lock is raw SQL, which the fake cannot run. It records the lock
  // and returns no row, so the test can see WHICH stock row was locked.
  const transaction = (fn: unknown) =>
    world.client.$transaction(async (tx: Record<string, unknown>) =>
      (fn as (tx: unknown) => Promise<unknown>)({
        ...tx,
        $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
          LOCKS.taken.push(`${values[0]}@${values[1]}`)
          return []
        },
      }),
    )
  return { prisma: { ...world.client, $transaction: transaction, $world: world, $logs: logs } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

const handles = prisma as unknown as { $world: HouseholdWorld; $logs: InventoryLogFake }
const world = handles.$world
const logs = handles.$logs
const server = new ApolloServer<Context>({ typeDefs, resolvers })

function loc(id: string, parentId: string | null, top: string, householdId = 'hh-1'): FakeLocation {
  return { id, householdId, parentId, topLocationId: top }
}

function seed() {
  LOCKS.taken = []
  world.reset()
  world.stock.reset(
    [loc('house', null, 'house'), loc('bag', 'house', 'house'), loc('car', null, 'car')],
    [
      makeStock({ id: 's-house', itemId: 'rice', locationId: 'house', packedQuantity: 5, isActive: true }),
      makeStock({ id: 's-bag', itemId: 'rice', locationId: 'bag', packedQuantity: 3, isActive: true }),
      makeStock({ id: 's-car', itemId: 'rice', locationId: 'car', packedQuantity: 9, isActive: true }),
      makeStock({ id: 's-beans', itemId: 'beans', locationId: 'house', packedQuantity: 4, isActive: true }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann')],
    householdMembers: [householdMemberRow('hh-1', 'ann', 'owner')],
    locationMembers: [locationMemberRow('house', 'ann', 'participant'), locationMemberRow('car', 'ann', 'organizer')],
  })
  world.setActiveHousehold('ann', 'hh-1')
  logs.reset([])
}

const COOK = `mutation C($input: ConsumeRecipesInput!) {
  consumeRecipes(input: $input) { allSucceeded }
}`

type Line = { itemId: string; delta: number; locationId?: string | null }

async function cook(items: Line[]) {
  const res = await server.executeOperation(
    {
      query: COOK,
      variables: {
        input: { occurredAt: '2026-12-25T10:00:00.000Z', recipeIds: [], items, locationId: 'house' },
      },
    },
    { contextValue: { userId: 'ann', requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const packedAt = (itemId: string, locationId: string) =>
  world.stock.state.itemStocks.find((s) => s.itemId === itemId && s.locationId === locationId)?.packedQuantity

let events: ChangeEvent[] = []
let unsubscribe = () => {}

beforeEach(() => {
  seed()
  events = []
  unsubscribe = liveEvents.subscribe((event) => {
    events.push(event)
  })
})

afterEach(() => unsubscribe())

describe('consumeRecipes with a place per line', () => {
  it('user can cook with an item from a sub-location: only that place’s stock changes', async () => {
    const res = await cook([
      { itemId: 'rice', delta: -2, locationId: 'bag' },
      { itemId: 'beans', delta: -1 },
    ])

    expect(res.errors).toBeUndefined()
    expect(packedAt('rice', 'bag')).toBe(1)
    expect(packedAt('rice', 'house')).toBe(5)
    expect(packedAt('rice', 'car')).toBe(9)
    // A line with no location uses the cook's location, as before.
    expect(packedAt('beans', 'house')).toBe(3)
    // Each log row and each row lock names the place its stock came from.
    expect(logs.state.logs.map((l) => `${l.itemId}@${l.locationId}`).sort()).toEqual(['beans@house', 'rice@bag'])
    expect(LOCKS.taken.sort()).toEqual(['beans@house', 'rice@bag'])
  })

  it('the events reach every location that changed', async () => {
    await cook([
      { itemId: 'rice', delta: -2, locationId: 'bag' },
      { itemId: 'beans', delta: -1 },
    ])
    expect(events.map((e) => `${e.kind}@${e.locationId}`)).toEqual(
      expect.arrayContaining(['STOCK@house', 'LOG@house', 'STOCK@bag', 'LOG@bag']),
    )
  })

  it('one item may be taken from two places in one cook', async () => {
    const res = await cook([
      { itemId: 'rice', delta: -1 },
      { itemId: 'rice', delta: -1, locationId: 'bag' },
    ])
    expect(res.errors).toBeUndefined()
    expect(packedAt('rice', 'house')).toBe(4)
    expect(packedAt('rice', 'bag')).toBe(2)
  })

  it('a location in another tree is refused with LOCATION_NOT_IN_TREE, and nothing is written', async () => {
    const before = structuredClone({ stock: world.stock.state.itemStocks, logs: logs.state.logs })
    const res = await cook([
      { itemId: 'rice', delta: -2, locationId: 'car' },
      { itemId: 'beans', delta: -1 },
    ])

    expect(res.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
    expect(res.errors?.[0]?.extensions?.reason).toBe('LOCATION_NOT_IN_TREE')
    expect({ stock: world.stock.state.itemStocks, logs: logs.state.logs }).toEqual(before)
    expect(events).toEqual([])
  })
})
