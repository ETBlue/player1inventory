import { describe, expect, it } from 'vitest'
import type { ItemQueryRow, NoteQueryRow } from '../shared.js'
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
    notes: [],
  }
}

describe('get_carts', () => {
  it('user sees the description and the links of a cart, with a title only on a link that has one', () => {
    // Given a Costco cart with an address and two links, and a No vendor cart
    const d = data()
    d.carts.allCarts = [
      {
        id: 'loc_1:v:colon',
        description: 'Neihu branch, 1 Main Rd',
        links: [
          { url: 'https://maps.example/costco', kind: 'other', title: 'Map' },
          { url: 'https://costco.example/neihu', kind: null, title: null },
        ],
      },
      { id: 'loc_1:no-vendor' },
    ]
    // When the agent reads the carts
    const answer = shapeCarts(d, { locationId: 'loc_1' })
    // Then the cart gives both, and only the first link has a title key
    const costco = answer.carts.find((c) => c.vendor?.id === 'v:colon')
    expect(costco?.description).toBe('Neihu branch, 1 Main Rd')
    expect(costco?.links).toEqual([
      { url: 'https://maps.example/costco', kind: 'other', title: 'Map' },
      { url: 'https://costco.example/neihu', kind: 'other' },
    ])
    expect(Object.keys(costco?.links[1] ?? {})).not.toContain('title')
    // And the No vendor cart has none
    const none = answer.carts.find((c) => c.vendor === null)
    expect(none?.description).toBeNull()
    expect(none?.links).toEqual([])
  })

  it('does not list a cart that has only a description and links, no line and no note', () => {
    // Given v2 has a description and a link but no line, and Costco has a line
    const d = data()
    d.carts.allCarts = [
      { id: 'loc_1:v:colon' },
      { id: 'loc_1:v2', description: 'Back door only', links: [{ url: 'https://x.example/a', kind: null }] },
    ]
    // When the agent reads the carts
    const answer = shapeCarts(d, { locationId: 'loc_1' })
    // Then only the cart with a line is there
    expect(answer.carts.map((c) => c.vendor?.id)).toEqual(['v:colon'])
  })

  it('lists only the rows being bought in the carts of the location', () => {
    expect(shapeCarts(data(), { locationId: 'loc_1' })).toEqual({
      household: { id: 'hh_a', name: 'The Lin home', description: null },
      location: { id: 'loc_1', name: 'Home', description: null },
      locationNote: null,
      carts: [
        {
          vendor: { id: 'v:colon', names: { en: 'Costco', tw: '好市多' }, description: null },
          note: null,
          description: null,
          links: [],
          items: [
            {
              itemId: 'milk',
              names: { en: 'Milk' },
              description: null,
              tagIds: [],
              links: [],
              nutrients: [],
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
          note: null,
          description: null,
          links: [],
          items: [
            {
              itemId: 'rice',
              names: { en: 'Rice' },
              description: null,
              tagIds: [],
              links: [],
              nutrients: [],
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
    expect(answer.location).toEqual({ id: 'loc_10', name: 'Office', description: null })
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

// ── NOTES AND DESCRIPTIONS (notes plan PR 4, task 4.2; design 8.2) ──
//
// The fixture (trap T17): every note at Home (`loc_1`) has a twin at the
// Office (`loc_10`) with the same target and other text, and Home also has
// notes of other targets (a shelf, another vendor). So a pick that ignores
// the location, or the kind, or the target id, gives the wrong text.

const MIA = { userId: 'user_mia', displayName: 'Mia', deleted: false }

function note(
  locationId: string,
  kind: NoteQueryRow['kind'],
  targetId: string | null,
  text: string,
  updatedBy: NoteQueryRow['updatedBy'] = MIA,
): NoteQueryRow {
  return { locationId, kind, targetId, text, updatedAt: '2026-12-08T10:00:00.000Z', updatedBy }
}

function withNotes(): CartsData {
  const d = data()
  d.household.description = 'Four people, two cats'
  d.locations[0] = { ...d.locations[0]!, description: 'The flat on 3rd floor' }
  d.vendors[0] = { ...d.vendors[0]!, description: 'Bulk only' }
  d.vendors.push({ id: 'v3', names: [{ lang: 'en', value: 'Bakery' }], description: null })
  d.items[0] = { ...d.items[0]!, description: 'Oat milk, not cow milk' }
  d.notes = [
    // The Office twins: never given for Home.
    note('loc_10', 'LOCATION', null, 'Office: lights off'),
    note('loc_10', 'VENDOR', 'v:colon', 'Office: Costco card'),
    note('loc_10', 'VENDOR', null, 'Office: no-vendor note'),
    // Home.
    note('loc_1', 'SHELF', 'shelf_1', 'Shelf: top is broken'),
    note('loc_1', 'VENDOR', 'v:colon', 'Use the member card', null),
    note('loc_1', 'VENDOR', null, 'Ask Leo first'),
    // v2's cart holds only a pinned row; v3 has no cart row at all.
    note('loc_1', 'VENDOR', 'v2', 'Closed on Monday'),
    note('loc_1', 'VENDOR', 'v3', 'Bread on Friday'),
    note('loc_1', 'LOCATION', null, 'Fridge is broken'),
  ]
  return d
}

describe('get_carts notes and descriptions', () => {
  it('user sees the descriptions of the household, the location, each cart vendor and each item', () => {
    const answer = shapeCarts(withNotes(), { locationId: 'loc_1' })
    expect(answer.household).toEqual({ id: 'hh_a', name: 'The Lin home', description: 'Four people, two cats' })
    expect(answer.location).toEqual({ id: 'loc_1', name: 'Home', description: 'The flat on 3rd floor' })
    const costco = answer.carts.find((c) => c.vendor?.id === 'v:colon')
    expect(costco?.vendor?.description).toBe('Bulk only')
    expect(costco?.items.map((i) => [i.itemId, i.description])).toEqual([['milk', 'Oat milk, not cow milk']])
  })

  it('user sees the location note and each cart note of THIS location only', () => {
    // When the agent reads Home's carts
    const answer = shapeCarts(withNotes(), { locationId: 'loc_1' })
    // Then the location note is Home's, with who wrote it and when
    expect(answer.locationNote).toEqual({
      text: 'Fridge is broken',
      updatedAt: '2026-12-08T10:00:00.000Z',
      updatedBy: { id: 'user_mia', name: 'Mia', deleted: false },
    })
    // And each cart has its own note; the No vendor cart has the
    // vendor-none note; a note whose writer is gone has updatedBy null
    const notes = Object.fromEntries(answer.carts.map((c) => [c.vendor?.id ?? 'none', c.note]))
    expect(notes['v:colon']).toEqual({ text: 'Use the member card', updatedAt: '2026-12-08T10:00:00.000Z', updatedBy: null })
    expect(notes.none?.text).toBe('Ask Leo first')
    expect(JSON.stringify(answer)).not.toContain('Office:')
    expect(JSON.stringify(answer)).not.toContain('Shelf:')
  })

  it('reads the Office notes when asked for the Office', () => {
    const answer = shapeCarts(withNotes(), { locationId: 'loc_10' })
    expect(answer.locationNote?.text).toBe('Office: lights off')
    expect(answer.carts.map((c) => [c.vendor?.id ?? 'none', c.note?.text, c.items.length])).toEqual([
      ['v:colon', 'Office: Costco card', 1],
      ['none', 'Office: no-vendor note', 0],
    ])
  })

  it('user sees a cart that has a note but nothing being bought, with items []', () => {
    // Given v2's cart holds only a pinned row, and v3 has no cart row; both have a note
    const answer = shapeCarts(withNotes(), { locationId: 'loc_1' })
    // Then both carts are kept, with no lines (trap T14)
    expect(answer.carts.map((c) => [c.vendor?.id ?? 'none', c.note?.text ?? null, c.items.length])).toEqual([
      ['v:colon', 'Use the member card', 1],
      ['v2', 'Closed on Monday', 0],
      ['none', 'Ask Leo first', 1],
      ['v3', 'Bread on Friday', 0],
    ])
  })

  it('with vendorId, gives only that cart, also when it has only a note', () => {
    const answer = shapeCarts(withNotes(), { locationId: 'loc_1', vendorId: 'v3' })
    expect(answer.carts).toEqual([
      {
        vendor: { id: 'v3', names: { en: 'Bakery' }, description: null },
        note: { text: 'Bread on Friday', updatedAt: '2026-12-08T10:00:00.000Z', updatedBy: { id: 'user_mia', name: 'Mia', deleted: false } },
        description: null,
        links: [],
        items: [],
      },
    ])
  })

  it('still leaves out a cart with no lines AND no note', () => {
    // v2 has only a pinned row and, in the base fixture, no note
    const answer = shapeCarts(data(), { locationId: 'loc_1' })
    expect(answer.carts.map((c) => c.vendor?.id ?? 'none')).toEqual(['v:colon', 'none'])
  })
})
