import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { CartFake } from '../test/cartFake.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

// `setCartDescription` (cart description plan, task 1.3; design 5.3).
//
// ── THE FIXTURE ──
//
// | Person  | Households                        | Location roles                 |
// |---------|-----------------------------------|--------------------------------|
// | ORG     | hh_home member                    | LOC_HOME organizer             |
// | MGR_V   | hh_home manager                   | LOC_HOME viewer                |
// | MGR_NONE| hh_home manager                   | none                           |
// | OWNER_V | hh_home owner                     | LOC_HOME viewer                |
// | PART    | hh_home member                    | LOC_HOME participant           |
// | VIEW    | hh_home member                    | LOC_HOME viewer                |
// | MULTI   | hh_home manager, hh_second owner  | LOC_HOME viewer, LOC_SECOND organizer |
//
// MULTI acts in hh_home, so LOC_SECOND (hh_second) must be refused although
// MULTI organizes it. The "counted role only" rule (decision H18) is tested
// on the helper itself, in lib/authz.test.ts.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createCartFake } = await import('../test/cartFake.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const world = createHouseholdWorld()
  const carts = createCartFake()
  const vendors = createOwnedRowFake({ model: 'Vendor', scope: 'householdId' })
  world.extend({ cart: carts.client.cart, cartItem: carts.client.cartItem, vendor: vendors.client }, [
    carts.state as unknown as Record<string, unknown>,
  ])
  return { prisma: { ...world.client, $world: world, $carts: carts, $vendors: vendors } }
})

import { prisma } from '../lib/prisma.js'
import { liveEvents, type ChangeEvent } from '../lib/liveEvents.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

const handles = prisma as unknown as {
  $world: HouseholdWorld
  $carts: CartFake
  $vendors: { state: { rows: Array<Record<string, unknown>> } }
}
const world = handles.$world
const carts = handles.$carts
const vendors = handles.$vendors

const ORG = 'user_org'
const MGR_V = 'user_mgr_viewer'
const MGR_NONE = 'user_mgr_none'
const OWNER_V = 'user_owner_viewer'
const PART = 'user_part'
const VIEW = 'user_view'
const MULTI = 'user_multi'
const OTHER_OWNER = 'user_other_owner'

const LOC_HOME = 'loc_home'
const LOC_SECOND = 'loc_second'
const CART_ID = `${LOC_HOME}:ven_1`
const PICKED = new Date('2026-12-01T10:00:00.000Z')

const STORED_LINKS = [
  { title: 'Map', kind: 'website', url: 'https://example.com/map' },
  { kind: 'store-list', url: 'https://example.com/stores' },
]

function seed(options: { cartRow?: boolean } = {}) {
  const { cartRow = true } = options
  world.reset()
  world.stock.reset(
    [
      { id: LOC_HOME, householdId: 'hh_home' },
      { id: LOC_SECOND, householdId: 'hh_second' },
    ],
    [makeStock({ id: 'st_1', itemId: 'item_milk', locationId: LOC_HOME, packedQuantity: 1 })],
  )
  world.seedHouseholds({
    households: [householdRow('hh_home', OWNER_V), householdRow('hh_second', MULTI)],
    householdMembers: [
      householdMemberRow('hh_home', OWNER_V, 'owner'),
      householdMemberRow('hh_home', MGR_V, 'manager'),
      householdMemberRow('hh_home', MGR_NONE, 'manager'),
      householdMemberRow('hh_home', ORG, 'member'),
      householdMemberRow('hh_home', PART, 'member'),
      householdMemberRow('hh_home', VIEW, 'member'),
      { ...householdMemberRow('hh_home', MULTI, 'manager'), joinedAt: new Date('2026-11-02T00:00:00.000Z') },
      householdMemberRow('hh_second', MULTI, 'owner'),
      householdMemberRow('hh_second', OTHER_OWNER, 'member'),
    ],
    locationMembers: [
      locationMemberRow(LOC_HOME, ORG, 'organizer'),
      locationMemberRow(LOC_HOME, MGR_V, 'viewer'),
      locationMemberRow(LOC_HOME, OWNER_V, 'viewer'),
      locationMemberRow(LOC_HOME, PART, 'participant'),
      locationMemberRow(LOC_HOME, VIEW, 'viewer'),
      locationMemberRow(LOC_HOME, MULTI, 'viewer'),
      locationMemberRow(LOC_SECOND, MULTI, 'organizer'),
    ],
  })
  world.setActiveHousehold(MULTI, 'hh_home')
  vendors.state.rows = [
    { id: 'ven_1', householdId: 'hh_home', name: 'Market' },
    { id: 'ven_new', householdId: 'hh_home', name: 'Fresh' },
    { id: 'ven_2', householdId: 'hh_second', name: 'Tea shop' },
  ]
  carts.reset({
    carts: cartRow
      ? [
          {
            id: CART_ID,
            locationId: LOC_HOME,
            lastPurchasedAt: PICKED,
            description: 'Old branch',
            links: STORED_LINKS,
          },
        ]
      : [],
    cartItems: cartRow
      ? [{ id: 'ci_1', cartId: CART_ID, itemId: 'item_milk', quantity: 2, userId: ORG, addedAt: null, updatedAt: null }]
      : [],
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

const SET = `mutation M($l: ID!, $v: ID!, $d: String, $links: [LinkInput!]) {
  setCartDescription(locationId: $l, vendorId: $v, description: $d, links: $links) {
    id description links { url kind title } lastPurchasedAt
  }
}`

async function run(variables: Record<string, unknown>, userId: string) {
  const contextValue: Context = { userId }
  const res = await server.executeOperation({ query: SET, variables }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

function code(res: { errors?: ReadonlyArray<{ extensions?: Record<string, unknown> }> }) {
  return res.errors?.[0]?.extensions?.code
}

function reason(res: { errors?: ReadonlyArray<{ extensions?: Record<string, unknown> }> }) {
  return res.errors?.[0]?.extensions?.reason
}

function storedRow(id = CART_ID) {
  return carts.state.carts.find((c) => c.id === id)
}

let events: ChangeEvent[] = []
beforeEach(() => {
  seed()
  events = []
  const unsubscribe = liveEvents.subscribe((event) => {
    events.push(event)
  })
  return unsubscribe
})

describe('setCartDescription: who may write', () => {
  it('location organizer can write the description', async () => {
    // Given ORG, an organizer at LOC_HOME and a plain household member
    // When ORG sets a description
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'Main street branch' }, ORG)

    // Then it is stored
    expect(res.errors).toBeUndefined()
    expect(storedRow()?.description).toBe('Main street branch')
  })

  it('household manager with a viewer role at the location can write (Q5)', async () => {
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'By a manager' }, MGR_V)

    expect(res.errors).toBeUndefined()
    expect(storedRow()?.description).toBe('By a manager')
  })

  it('household owner with a viewer role at the location can write (Q5)', async () => {
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'By an owner' }, OWNER_V)

    expect(res.errors).toBeUndefined()
    expect(storedRow()?.description).toBe('By an owner')
  })

  it('household manager with no role at the location cannot write (Q5)', async () => {
    // Given MGR_NONE is a manager with no LocationMember row
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'Nope' }, MGR_NONE)

    expect(code(res)).toBe('FORBIDDEN')
    expect(storedRow()?.description).toBe('Old branch')
  })

  it('location participant cannot write', async () => {
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'Nope' }, PART)

    expect(code(res)).toBe('FORBIDDEN')
    expect(storedRow()?.description).toBe('Old branch')
  })

  it('location viewer cannot write', async () => {
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'Nope' }, VIEW)

    expect(code(res)).toBe('FORBIDDEN')
    expect(storedRow()?.description).toBe('Old branch')
  })

  it('a location of the caller\'s other household is refused', async () => {
    // Given MULTI organizes LOC_SECOND (hh_second) but acts in hh_home
    const res = await run({ l: LOC_SECOND, v: 'ven_1', d: 'Nope' }, MULTI)

    // Then it is FORBIDDEN, and no cart row is made there
    expect(code(res)).toBe('FORBIDDEN')
    expect(carts.state.carts.map((c) => c.id)).toEqual([CART_ID])
  })

  it('another household\'s vendor is FORBIDDEN and a missing vendor is BAD_USER_INPUT', async () => {
    const theirs = await run({ l: LOC_HOME, v: 'ven_2', d: 'Nope' }, ORG)
    const missing = await run({ l: LOC_HOME, v: 'ven_gone', d: 'Nope' }, ORG)

    expect(code(theirs)).toBe('FORBIDDEN')
    expect(code(missing)).toBe('BAD_USER_INPUT')
    expect(carts.state.carts.map((c) => c.id)).toEqual([CART_ID])
  })
})

describe('setCartDescription: what is written', () => {
  it('user can create the cart row when it is missing', async () => {
    // Given no cart row for (Home, ven_new)
    const res = await run({ l: LOC_HOME, v: 'ven_new', d: 'New branch' }, ORG)

    // Then the row is made with the location and the text
    expect(res.errors).toBeUndefined()
    expect(storedRow(`${LOC_HOME}:ven_new`)).toMatchObject({
      locationId: LOC_HOME,
      description: 'New branch',
    })
  })

  it('absent description keeps it, blank clears it', async () => {
    // When only links are sent
    await run({ l: LOC_HOME, v: 'ven_1', links: [] }, ORG)
    // Then the description stays
    expect(storedRow()?.description).toBe('Old branch')

    // When a blank description is sent
    await run({ l: LOC_HOME, v: 'ven_1', d: '   ' }, ORG)
    // Then it is cleared to null
    expect(storedRow()?.description).toBeNull()
  })

  it('absent links keep them, [] clears them', async () => {
    // When only the description is sent, the links stay
    await run({ l: LOC_HOME, v: 'ven_1', d: 'Changed' }, ORG)
    expect(storedRow()?.links).toEqual(STORED_LINKS)

    // When null links are sent, they stay too
    await run({ l: LOC_HOME, v: 'ven_1', links: null }, ORG)
    expect(storedRow()?.links).toEqual(STORED_LINKS)

    // When [] is sent, they are cleared
    await run({ l: LOC_HOME, v: 'ven_1', links: [] }, ORG)
    expect(storedRow()?.links).toEqual([])
  })

  it('a description over 1000 characters is TEXT_TOO_LONG and nothing is written', async () => {
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'x'.repeat(1001) }, ORG)

    expect(code(res)).toBe('BAD_USER_INPUT')
    expect(reason(res)).toBe('TEXT_TOO_LONG')
    expect(storedRow()?.description).toBe('Old branch')
  })

  it('a link with no kind is LINK_KIND_INVALID and nothing is written', async () => {
    const res = await run({ l: LOC_HOME, v: 'ven_1', d: 'Changed', links: [{ url: 'https://example.com/a' }] }, ORG)

    expect(code(res)).toBe('BAD_USER_INPUT')
    expect(reason(res)).toBe('LINK_KIND_INVALID')
    expect(storedRow()?.description).toBe('Old branch')
    expect(storedRow()?.links).toEqual(STORED_LINKS)
  })

  it('user can keep a map link on a cart (the place of the branch)', async () => {
    const map = { url: 'https://maps.app.goo.gl/abc', kind: 'map' }
    const res = await run({ l: LOC_HOME, v: 'ven_1', links: [map] }, ORG)

    expect(res.errors).toBeUndefined()
    expect(storedRow()?.links).toEqual([map])
  })

  it('user can set links with a kind and a title', async () => {
    const res = await run(
      { l: LOC_HOME, v: 'ven_1', links: [{ url: 'https://example.com/shop', kind: 'online-shop', title: 'Shop' }] },
      ORG,
    )

    expect(res.errors).toBeUndefined()
    expect(res.data?.setCartDescription).toMatchObject({
      links: [{ url: 'https://example.com/shop', kind: 'online-shop', title: 'Shop' }],
    })
  })

  it('the last purchase time and the cart items stay', async () => {
    // Given a cart with items and a purchase time
    // When the description changes
    await run({ l: LOC_HOME, v: 'ven_1', d: 'Changed' }, ORG)

    // Then both are untouched
    expect(storedRow()?.lastPurchasedAt).toEqual(PICKED)
    expect(carts.state.cartItems.map((r) => r.id)).toEqual(['ci_1'])
  })
})

describe('setCartDescription: live events and "nothing changed"', () => {
  it('publishes exactly one CART event, at the location, with the household', async () => {
    // (That the event comes AFTER the write is proved in cart-live-publish.resolver.test.ts.)
    await run({ l: LOC_HOME, v: 'ven_1', d: 'Changed' }, ORG)

    expect(events).toEqual([{ kind: 'CART', householdId: 'hh_home', locationId: LOC_HOME }])
  })

  it('writes and publishes nothing when the same text is sent again', async () => {
    // Given the stored description and links
    const upsert = vi.spyOn(prisma.cart, 'upsert')

    // When the same values are sent, with the link keys in another order
    const res = await run(
      {
        l: LOC_HOME,
        v: 'ven_1',
        d: '  Old branch  ',
        links: [
          { url: 'https://example.com/map', title: 'Map', kind: 'website' },
          { url: 'https://example.com/stores', kind: 'store-list' },
        ],
      },
      ORG,
    )

    // Then there is no write and no event, and the cart is returned
    expect(res.errors).toBeUndefined()
    expect(upsert).not.toHaveBeenCalled()
    expect(events).toEqual([])
    expect(res.data?.setCartDescription).toMatchObject({ id: CART_ID, description: 'Old branch' })
  })

  it('publishes when only the order of the links changes', async () => {
    await run({ l: LOC_HOME, v: 'ven_1', links: [...STORED_LINKS].reverse() }, ORG)

    expect(events).toHaveLength(1)
  })

  it('a call that would only make an empty cart row writes and publishes nothing', async () => {
    // Given no cart row for ven_new
    const res = await run({ l: LOC_HOME, v: 'ven_new', d: '  ', links: [] }, ORG)

    // Then no row is made, and an unsaved cart comes back
    expect(res.errors).toBeUndefined()
    expect(carts.state.carts.map((c) => c.id)).toEqual([CART_ID])
    expect(events).toEqual([])
    expect(res.data?.setCartDescription).toMatchObject({ id: `${LOC_HOME}:ven_new`, description: null, links: [] })
  })

  it('a refused call publishes nothing', async () => {
    await run({ l: LOC_HOME, v: 'ven_1', d: 'Nope' }, VIEW)

    expect(events).toEqual([])
  })
})
