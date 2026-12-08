import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context, RequestCache } from '../context.js'
import type { CartFake, CartItemRow } from '../test/cartFake.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

// "Added by" and the two times of a cart row (cart_item_times, 2026-12-07),
// for the MCP tool `get_carts`.
//
// ── WHAT IS CHECKED ──
//
// 1. Every writer of a `CartItem` row: `addToCart`, `updateCartItem`,
//    `bulkCreateCartItems`, `bulkUpsertCartItems`. A new row gets `addedAt`
//    and `updatedAt` = now. A write into a stored row changes `updatedAt`
//    only: `addedAt` and `userId` ("added by") stay.
// 2. The GraphQL fields `CartItem.addedBy`, `addedAt` and `updatedAt`, and
//    that a list reads `User` ONCE, not once per row.
//
// ── THE FIXTURE ──
//
// Two people add to one cart (ALICE owner, BOB participant). The stored rows:
//
// | Row        | Added by | addedAt | updatedAt | Why                                   |
// |------------|----------|---------|-----------|---------------------------------------|
// | ci_bob     | BOB      | T0      | T0        | another person's row, with real times |
// | ci_old     | DORA     | null    | null      | older than the migration; DORA's      |
// |            |          |         |           | account is deleted                    |
// | ci_ghost   | GHOST    | null    | null      | GHOST has no `User` row at all        |
//
// The writes run at T1, set with fake timers (`Date` only), so "now" and
// "the stored time" can never be the same value by chance.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createCartFake } = await import('../test/cartFake.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const carts = createCartFake()
  const items = createOwnedRowFake({
    model: 'Item',
    scope: 'householdId',
    rows: [
      { id: 'item_milk', householdId: 'hh_home' },
      { id: 'item_bread', householdId: 'hh_home' },
      { id: 'item_eggs', householdId: 'hh_home' },
    ] as never,
  })
  world.extend({ cart: carts.client.cart, cartItem: carts.client.cartItem, item: items.client }, [
    carts.state as unknown as Record<string, unknown>,
  ])
  return { prisma: { ...world.client, $world: world, $carts: carts } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'

const handles = prisma as unknown as { $world: HouseholdWorld; $carts: CartFake }
const world = handles.$world
const carts = handles.$carts

const ALICE = 'user_alice'
const BOB = 'user_bob'
const DORA = 'user_dora'
const GHOST = 'user_ghost'
const LOC = 'loc_home'
const CART = `${LOC}:no-vendor`

const T0 = new Date('2026-12-01T08:00:00.000Z')
const T1 = new Date('2026-12-07T10:30:00.000Z')

function userRow(id: string, displayName: string, deletedAt: Date | null = null) {
  return {
    id,
    displayName,
    email: `${id}@example.com`,
    lastSeenAt: null,
    deletedAt,
    householdSetupAt: T0,
    activeHouseholdId: null,
    locationSort: null,
    createdAt: T0,
    updatedAt: T0,
  }
}

function seed() {
  world.reset()
  world.stock.reset([{ id: LOC, householdId: 'hh_home' }], [])
  world.seedHouseholds({
    households: [householdRow('hh_home', ALICE)],
    householdMembers: [
      householdMemberRow('hh_home', ALICE, 'owner'),
      householdMemberRow('hh_home', BOB, 'member'),
      householdMemberRow('hh_home', DORA, 'member'),
    ],
    locationMembers: [
      locationMemberRow(LOC, ALICE, 'organizer'),
      locationMemberRow(LOC, BOB, 'participant'),
    ],
  })
  world.users.state.rows.push(
    userRow(ALICE, 'Alice'),
    userRow(BOB, 'Bob'),
    userRow(DORA, 'Dora', new Date('2026-12-02T00:00:00.000Z')),
  )
  world.setActiveHousehold(ALICE, 'hh_home')
  carts.reset({
    carts: [{ id: CART, locationId: LOC, lastPurchasedAt: null }],
    cartItems: [
      { id: 'ci_bob', cartId: CART, itemId: 'item_milk', quantity: 1, userId: BOB, addedAt: T0, updatedAt: T0 },
      { id: 'ci_old', cartId: CART, itemId: 'item_bread', quantity: 2, userId: DORA },
      { id: 'ci_ghost', cartId: CART, itemId: 'item_eggs', quantity: 3, userId: GHOST },
    ],
  })
}

beforeEach(() => {
  seed()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T1)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown>, userId: string, requestCache?: RequestCache) {
  const contextValue: Context = { userId, ...(requestCache ? { requestCache } : {}) }
  const res = await server.executeOperation({ query, variables }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

function stored(id: string): CartItemRow | undefined {
  return carts.state.cartItems.find((r) => r.id === id)
}

function storedAt(itemId: string): CartItemRow | undefined {
  return carts.state.cartItems.find((r) => r.cartId === CART && r.itemId === itemId)
}

const ADD = `mutation M($c: ID!, $i: ID!, $q: Int!) { addToCart(cartId: $c, itemId: $i, quantity: $q) { id } }`
const UPDATE = `mutation M($id: ID!, $q: Int!) { updateCartItem(id: $id, quantity: $q) { id } }`
const BULK_CREATE = `mutation M($rows: [CartItemInput!]!) { bulkCreateCartItems(cartItems: $rows) { id } }`
const BULK_UPSERT = `mutation M($rows: [CartItemInput!]!) { bulkUpsertCartItems(cartItems: $rows) { id } }`
const READ = `query Q($c: ID!) {
  cartItems(cartId: $c) {
    id
    addedAt
    updatedAt
    addedBy { userId displayName deleted isMe }
  }
}`

describe('the writers of a cart row set its times', () => {
  it('user can add a new item, and the row says when and by whom', async () => {
    // Given eggs are not in the cart (ci_ghost removed)
    carts.state.cartItems = carts.state.cartItems.filter((r) => r.id !== 'ci_ghost')

    // When ALICE adds it at T1
    const res = await run(ADD, { c: CART, i: 'item_eggs', q: 2 }, ALICE)

    // Then the new row has both times = T1 and ALICE as "added by"
    expect(res.errors).toBeUndefined()
    expect(storedAt('item_eggs')).toMatchObject({ userId: ALICE, addedAt: T1, updatedAt: T1, quantity: 2 })
  })

  it('an add by another person changes only updatedAt, not addedAt or added by', async () => {
    // Given BOB's milk row, added at T0
    // When ALICE adds more milk at T1
    const res = await run(ADD, { c: CART, i: 'item_milk', q: 2 }, ALICE)

    // Then the row is merged: amount summed, updatedAt T1, the rest kept
    expect(res.errors).toBeUndefined()
    expect(stored('ci_bob')).toMatchObject({ quantity: 3, userId: BOB, addedAt: T0, updatedAt: T1 })
  })

  it('an add to a row older than the migration keeps addedAt null', async () => {
    const res = await run(ADD, { c: CART, i: 'item_bread', q: 1 }, ALICE)

    expect(res.errors).toBeUndefined()
    expect(stored('ci_old')).toMatchObject({ quantity: 3, userId: DORA, addedAt: null, updatedAt: T1 })
  })

  it('an amount change sets updatedAt only', async () => {
    const res = await run(UPDATE, { id: 'ci_bob', q: 5 }, ALICE)

    expect(res.errors).toBeUndefined()
    expect(stored('ci_bob')).toMatchObject({ quantity: 5, userId: BOB, addedAt: T0, updatedAt: T1 })
  })

  for (const [label, mutation] of [
    ['bulkCreateCartItems', BULK_CREATE],
    ['bulkUpsertCartItems', BULK_UPSERT],
  ] as const) {
    it(`${label}: a new row gets both times; a stored row gets only updatedAt`, async () => {
      // Given a backup with a new row (eggs, after ci_ghost is gone) and a
      // row for BOB's milk
      carts.state.cartItems = carts.state.cartItems.filter((r) => r.id !== 'ci_ghost')
      const rows = [
        { id: 'ci_new_eggs', cartId: CART, itemId: 'item_eggs', quantity: 4 },
        { id: 'ci_backup_milk', cartId: CART, itemId: 'item_milk', quantity: 6 },
      ]

      // When ALICE imports it at T1
      const res = await run(mutation, { rows }, ALICE)

      // Then
      expect(res.errors).toBeUndefined()
      expect(storedAt('item_eggs')).toMatchObject({ userId: ALICE, addedAt: T1, updatedAt: T1 })
      expect(stored('ci_bob')).toMatchObject({ userId: BOB, addedAt: T0, updatedAt: T1 })
      // A row the import does not name is not touched
      expect(stored('ci_old')).toMatchObject({ addedAt: null, updatedAt: null })
    })
  }
})

describe('CartItem.addedBy, addedAt and updatedAt', () => {
  it('user sees who added each cart row and when, from one User read', async () => {
    // Given three rows by three people: one with times, one older row by a
    // deleted account, one by a person with no User row
    const findMany = vi.spyOn(prisma.user, 'findMany')

    // When BOB reads the cart, with a request cache as the server makes one
    const res = await run(READ, { c: CART }, BOB, {})

    // Then
    expect(res.errors).toBeUndefined()
    const rows = (res.data as { cartItems: Array<Record<string, unknown>> }).cartItems
    const byId = new Map(rows.map((r) => [r.id, r]))
    expect(byId.get('ci_bob')).toEqual({
      id: 'ci_bob',
      addedAt: T0.toISOString(),
      updatedAt: T0.toISOString(),
      addedBy: { userId: BOB, displayName: 'Bob', deleted: false, isMe: true },
    })
    expect(byId.get('ci_old')).toEqual({
      id: 'ci_old',
      addedAt: null,
      updatedAt: null,
      addedBy: { userId: DORA, displayName: 'Dora', deleted: true, isMe: false },
    })
    expect(byId.get('ci_ghost')).toEqual({ id: 'ci_ghost', addedAt: null, updatedAt: null, addedBy: null })

    // One read for the three people, not one per row. The three resolver
    // calls happen in one loop, so they share one batch.
    const nameReads = findMany.mock.calls.filter(([args]) => {
      const select = (args as { select?: Record<string, unknown> } | undefined)?.select
      return select?.displayName === true
    })
    expect(nameReads).toHaveLength(1)
    const where = (nameReads[0]?.[0] as { where: { id: { in: string[] } } }).where
    expect([...where.id.in].sort()).toEqual([BOB, DORA, GHOST].sort())
  })

  it('the name read never selects an e-mail address', async () => {
    const findMany = vi.spyOn(prisma.user, 'findMany')

    const res = await run(READ, { c: CART }, ALICE, {})

    expect(res.errors).toBeUndefined()
    for (const [args] of findMany.mock.calls) {
      const select = (args as { select?: Record<string, unknown> } | undefined)?.select
      if (select?.displayName === true) expect(Object.keys(select)).not.toContain('email')
    }
  })
})
