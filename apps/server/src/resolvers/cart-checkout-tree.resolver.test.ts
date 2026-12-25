import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { CartFake } from '../test/cartFake.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { InventoryLogFake } from '../test/inventoryLogFake.js'
import type { FakeLocation } from '../test/stockFake.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'

// `checkout` into a sub-location (sub-locations plan PR S2, task S2.3, design
// 4.4): `CheckoutItemInput.locationId` sends a line's stock to another place
// of the cart location's tree. The fixture: House › Go bag, and Car (another
// tree of the same household) with its own stock of the same item.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createCartFake } = await import('../test/cartFake.js')
  const { createInventoryLogFake } = await import('../test/inventoryLogFake.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const carts = createCartFake()
  const logs = createInventoryLogFake()
  const items = createOwnedRowFake({
    model: 'Item',
    scope: 'householdId',
    rows: [
      { id: 'water', householdId: 'hh-1', userId: 'ann', amountPerPackage: null },
      { id: 'battery', householdId: 'hh-1', userId: 'ann', amountPerPackage: null },
    ],
  })
  world.extend(
    {
      cart: carts.client.cart,
      cartItem: carts.client.cartItem,
      inventoryLog: logs.client,
      item: { findMany: items.client.findMany },
    },
    [carts.state as unknown as Record<string, unknown>, logs.state as unknown as Record<string, unknown>],
  )
  return { prisma: { ...world.client, $world: world, $carts: carts, $logs: logs } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

const handles = prisma as unknown as { $world: HouseholdWorld; $carts: CartFake; $logs: InventoryLogFake }
const world = handles.$world
const carts = handles.$carts
const logs = handles.$logs
const server = new ApolloServer<Context>({ typeDefs, resolvers })

const HOUSE_CART = 'house:no-vendor'

function loc(id: string, parentId: string | null, top: string, householdId = 'hh-1'): FakeLocation {
  return { id, householdId, parentId, topLocationId: top }
}

function seed() {
  world.reset()
  world.stock.reset(
    [loc('house', null, 'house'), loc('bag', 'house', 'house'), loc('car', null, 'car')],
    [
      makeStock({ id: 's-house', itemId: 'water', locationId: 'house', packedQuantity: 1, targetQuantity: 2, isActive: true }),
      makeStock({ id: 's-bag', itemId: 'water', locationId: 'bag', packedQuantity: 2, targetQuantity: 4, isActive: true }),
      makeStock({ id: 's-car', itemId: 'water', locationId: 'car', packedQuantity: 9, targetQuantity: 9, isActive: true }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh-1', 'ann')],
    householdMembers: [householdMemberRow('hh-1', 'ann', 'owner')],
    locationMembers: [locationMemberRow('house', 'ann', 'participant'), locationMemberRow('car', 'ann', 'organizer')],
  })
  world.setActiveHousehold('ann', 'hh-1')
  carts.reset({
    carts: [{ id: HOUSE_CART, locationId: 'house', lastPurchasedAt: null }],
    cartItems: [
      { id: 'ci-water', cartId: HOUSE_CART, itemId: 'water', quantity: 3, userId: 'ann' },
      { id: 'ci-battery', cartId: HOUSE_CART, itemId: 'battery', quantity: 1, userId: 'ann' },
    ],
  })
  logs.reset([])
}

const CHECKOUT = `mutation M($c: ID!, $items: [CheckoutItemInput!]!) {
  checkout(cartId: $c, items: $items) { id }
}`

type Line = { cartItemId: string; quantity: number; locationId?: string | null }

async function checkout(items: Line[]) {
  const res = await server.executeOperation(
    { query: CHECKOUT, variables: { c: HOUSE_CART, items } },
    { contextValue: { userId: 'ann', requestCache: {} } as Context },
  )
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const packedAt = (itemId: string, locationId: string) =>
  world.stock.state.itemStocks.find((s) => s.itemId === itemId && s.locationId === locationId)?.packedQuantity

function writable() {
  return structuredClone({
    itemStocks: world.stock.state.itemStocks,
    logs: logs.state.logs,
    cartItems: carts.state.cartItems,
    carts: carts.state.carts,
  })
}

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

describe('checkout with a target location', () => {
  it('user can check out a line into a sub-location: only that place’s stock changes', async () => {
    const res = await checkout([
      { cartItemId: 'ci-water', quantity: 3, locationId: 'bag' },
      { cartItemId: 'ci-battery', quantity: 1 },
    ])

    expect(res.errors).toBeUndefined()
    expect(packedAt('water', 'bag')).toBe(5)
    expect(packedAt('water', 'house')).toBe(1)
    expect(packedAt('water', 'car')).toBe(9)
    // A line with no location goes to the cart's location, as before.
    expect(packedAt('battery', 'house')).toBe(1)
    // Each log row names the place its stock went to.
    expect(
      logs.state.logs.map((l) => `${l.itemId}@${l.locationId}`).sort(),
    ).toEqual(['battery@house', 'water@bag'])
  })

  it('the events reach every location that changed, in one publish', async () => {
    await checkout([
      { cartItemId: 'ci-water', quantity: 3, locationId: 'bag' },
      { cartItemId: 'ci-battery', quantity: 1 },
    ])

    const seen = events.map((e) => `${e.kind}@${e.locationId}`)
    expect(seen).toEqual(expect.arrayContaining(['CART@house', 'STOCK@house', 'LOG@house', 'STOCK@bag', 'LOG@bag']))
  })

  it('the cart’s own location as the target is the same as no target', async () => {
    const res = await checkout([
      { cartItemId: 'ci-water', quantity: 3, locationId: 'house' },
      { cartItemId: 'ci-battery', quantity: 1, locationId: null },
    ])
    expect(res.errors).toBeUndefined()
    expect(packedAt('water', 'house')).toBe(4)
    expect(packedAt('water', 'bag')).toBe(2)
  })

  it('a location in another tree is refused with LOCATION_NOT_IN_TREE, and nothing is written', async () => {
    const before = writable()
    const res = await checkout([
      { cartItemId: 'ci-water', quantity: 3, locationId: 'car' },
      { cartItemId: 'ci-battery', quantity: 1 },
    ])

    expect(res.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
    expect(res.errors?.[0]?.extensions?.reason).toBe('LOCATION_NOT_IN_TREE')
    expect(writable()).toEqual(before)
    expect(events).toEqual([])
  })

  it('an unknown location id is refused the same way', async () => {
    const res = await checkout([
      { cartItemId: 'ci-water', quantity: 3, locationId: 'nowhere' },
      { cartItemId: 'ci-battery', quantity: 1 },
    ])
    expect(res.errors?.[0]?.extensions?.reason).toBe('LOCATION_NOT_IN_TREE')
    expect(packedAt('water', 'house')).toBe(1)
  })
})
