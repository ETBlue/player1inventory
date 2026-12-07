import { describe, expect, it } from 'vitest'
import type { ItemQueryRow } from '../shared.js'
import { type CartsData, shapeCarts } from './getCarts.js'

// `get_carts` (MCP plan PR 2b, task 2b.5; design 9.5).
//
// ── THE FIXTURE ──
//
// Two locations whose ids share a start: `loc_1` and `loc_10`. A cart of
// `loc_10` begins with `loc_1` too, so a match by "the id starts with the
// location id" would mix them; `parseCartId` (the part before the first
// colon) does not. The vendor `v:colon` holds a colon, so a cart id has two.

function item(id: string, en: string, packageUnit: string): ItemQueryRow {
  return {
    id,
    names: [{ lang: 'en', value: en }],
    vendorIds: [],
    packageUnitNames: [{ lang: 'en', value: packageUnit }],
    measurementUnitNames: [],
    measurementUnit: null,
    amountPerPackage: null,
    targetUnit: 'package',
    consumeAmount: 1,
  }
}

function data(): CartsData {
  return {
    household: { id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 },
    locations: [
      { id: 'loc_1', name: 'Home', myRole: 'organizer', lastVisitedAt: '2026-12-06T00:00:00.000Z' },
      { id: 'loc_10', name: 'Office', myRole: 'viewer', lastVisitedAt: null },
    ],
    vendors: [
      {
        id: 'v:colon',
        names: [
          { lang: 'en', value: 'Costco' },
          { lang: 'tw', value: '好市多' },
        ],
      },
      { id: 'v2', names: [{ lang: 'tw', value: '全聯' }] },
    ],
    items: [item('milk', 'Milk', 'bottle'), item('eggs', 'Eggs', 'box'), item('rice', 'Rice', 'bag')],
    carts: {
      allCarts: [
        { id: 'loc_1:v:colon' },
        { id: 'loc_1:v2' },
        { id: 'loc_1:no-vendor' },
        { id: 'loc_10:v:colon' },
      ],
      allCartItems: [
        {
          id: 'c1',
          cartId: 'loc_1:v:colon',
          itemId: 'milk',
          quantity: 2,
          addedAt: '2026-12-07T09:00:00.000Z',
          updatedAt: '2026-12-07T09:30:00.000Z',
          addedBy: { userId: 'user_mia', displayName: 'Mia', deleted: false },
        },
        // Pinned at 0: not being bought.
        { id: 'c2', cartId: 'loc_1:v:colon', itemId: 'eggs', quantity: 0 },
        // Only a pinned row: the whole cart is left out.
        // c4 is older than the times (2026-12-07): no times, and its
        // "added by" account row is gone.
        { id: 'c3', cartId: 'loc_1:v2', itemId: 'rice', quantity: 0 },
        { id: 'c4', cartId: 'loc_1:no-vendor', itemId: 'rice', quantity: 1 },
        // Another location's cart.
        { id: 'c5', cartId: 'loc_10:v:colon', itemId: 'eggs', quantity: 5 },
      ],
    },
  }
}

describe('get_carts', () => {
  it('lists only the rows being bought in the carts of the location', () => {
    expect(shapeCarts(data(), { locationId: 'loc_1' })).toEqual({
      household: { id: 'hh_a', name: 'The Lin home' },
      location: { id: 'loc_1', name: 'Home' },
      carts: [
        {
          vendor: { id: 'v:colon', names: { en: 'Costco', tw: '好市多' } },
          items: [
            {
              itemId: 'milk',
              names: { en: 'Milk' },
              quantity: 2,
              unit: { en: 'bottle' },
              packageSize: null,
              addedBy: { id: 'user_mia', name: 'Mia', deleted: false },
              addedAt: '2026-12-07T09:00:00.000Z',
              updatedAt: '2026-12-07T09:30:00.000Z',
            },
          ],
        },
        {
          vendor: null,
          items: [
            {
              itemId: 'rice',
              names: { en: 'Rice' },
              quantity: 1,
              unit: { en: 'bag' },
              packageSize: null,
              addedBy: null,
              addedAt: null,
              updatedAt: null,
            },
          ],
        },
      ],
    })
  })

  it('says who added each line and when, for two people and a deleted account', () => {
    // Given two lines in one cart, by two people; Leo's account is deleted
    const d = data()
    d.carts.allCartItems = [
      {
        id: 'c1',
        cartId: 'loc_1:no-vendor',
        itemId: 'milk',
        quantity: 1,
        addedAt: '2026-12-05T08:00:00.000Z',
        updatedAt: '2026-12-06T08:00:00.000Z',
        addedBy: { userId: 'user_mia', displayName: 'Mia', deleted: false },
      },
      {
        id: 'c2',
        cartId: 'loc_1:no-vendor',
        itemId: 'eggs',
        quantity: 2,
        addedAt: '2026-12-07T08:00:00.000Z',
        updatedAt: '2026-12-07T08:00:00.000Z',
        addedBy: { userId: 'user_leo', displayName: 'Leo', deleted: true },
      },
    ]

    // When the agent reads the carts
    const lines = shapeCarts(d, { locationId: 'loc_1' }).carts[0]?.items ?? []

    // Then each line carries its own person and times
    expect(lines.map((l) => [l.itemId, l.addedBy, l.addedAt, l.updatedAt])).toEqual([
      ['milk', { id: 'user_mia', name: 'Mia', deleted: false }, '2026-12-05T08:00:00.000Z', '2026-12-06T08:00:00.000Z'],
      ['eggs', { id: 'user_leo', name: 'Leo', deleted: true }, '2026-12-07T08:00:00.000Z', '2026-12-07T08:00:00.000Z'],
    ])
  })

  it('reads the other location only when asked, never mixed in', () => {
    const answer = shapeCarts(data(), { locationId: 'loc_10' })
    expect(answer.location).toEqual({ id: 'loc_10', name: 'Office' })
    expect(answer.carts.map((c) => c.items.map((i) => i.itemId))).toEqual([['eggs']])
  })

  it('uses the default location with no locationId', () => {
    expect(shapeCarts(data(), {}).location.id).toBe('loc_1')
  })

  it('filters to one vendor, the one with a colon in its id', () => {
    const answer = shapeCarts(data(), { locationId: 'loc_1', vendorId: 'v:colon' })
    expect(answer.carts.map((c) => c.vendor?.id)).toEqual(['v:colon'])
  })

  it('refuses a location without a role with a tool error', () => {
    const d = data()
    d.locations.push({ id: 'loc_9', name: 'Shed', myRole: null, lastVisitedAt: null })
    expect(() => shapeCarts(d, { locationId: 'loc_9' })).toThrow('This token cannot read that location.')
    expect(() => shapeCarts(d, { locationId: 'loc_unknown' })).toThrow('This token cannot read that location.')
  })

  it('gives the package size only when the item has an amount per package AND a measurement unit', () => {
    // Three items in one cart:
    // - oil: 500 ml per bottle, counted in packages (targetUnit 'package'),
    //   so a test of `tracksInMeasurement` would wrongly leave it out.
    // - beans: an amount (400) but no measurement unit.
    // - salt: a measurement unit but an amount of 0.
    // - milk (from the fixture): neither.
    const d = data()
    d.items.push(
      {
        ...item('oil', 'Oil', 'bottle'),
        amountPerPackage: 500,
        measurementUnit: 'ml',
        measurementUnitNames: [
          { lang: 'en', value: 'ml' },
          { lang: 'tw', value: '毫升' },
        ],
      },
      { ...item('beans', 'Beans', 'can'), amountPerPackage: 400 },
      {
        ...item('salt', 'Salt', 'bag'),
        amountPerPackage: 0,
        measurementUnit: 'g',
        measurementUnitNames: [{ lang: 'en', value: 'g' }],
      },
    )
    d.carts.allCartItems.push(
      { id: 'c6', cartId: 'loc_1:v:colon', itemId: 'oil', quantity: 2 },
      { id: 'c7', cartId: 'loc_1:v:colon', itemId: 'beans', quantity: 1 },
      { id: 'c8', cartId: 'loc_1:v:colon', itemId: 'salt', quantity: 1 },
    )
    const answer = shapeCarts(d, { locationId: 'loc_1', vendorId: 'v:colon' })
    const sizes = Object.fromEntries((answer.carts[0]?.items ?? []).map((i) => [i.itemId, i.packageSize]))
    expect(sizes).toEqual({
      milk: null,
      oil: { amount: 500, unit: { en: 'ml', tw: '毫升' } },
      beans: null,
      salt: null,
    })
  })

  it('refuses an unknown vendor id with a tool error', () => {
    expect(() => shapeCarts(data(), { vendorId: 'v_unknown' })).toThrow('No vendor of this household has that id.')
  })
})
