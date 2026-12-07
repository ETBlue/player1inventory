import { describe, expect, it } from 'vitest'
import type { ItemQueryRow } from '../shared.js'
import { type ShoppingData, shapeShoppingNeeds, type StockQueryRow } from './getShoppingNeeds.js'

// `get_shopping_needs` (MCP plan PR 2b, task 2b.5; design 9.5).
//
// ── THE FIXTURE ──
//
// Location `loc_home` (the one read) and `loc_office`. Vendors `costco` and
// `pxmart`. Every rule has an item that breaks it, so a rule that is dropped
// lets its item through:
//
// | Item     | At loc_home                       | Vendors  | Expected                  |
// |----------|-----------------------------------|----------|---------------------------|
// | milk     | 0 of refill 1                     | costco   | below_refill              |
// | eggs     | 2 of refill 2                     | (none)   | at_refill, no vendor set  |
// | flour    | 1 pack × 500 g, refill 600 g      | costco   | below_refill (500 < 600)  |
// | soap     | 0 of refill 1, INACTIVE here      | costco   | not listed                |
// | salt     | 0 of refill 0                     | costco   | not listed (no need)      |
// | tea      | 5 of refill 1 (ok), in costco cart| costco   | inThisCart, status ok     |
// | rice     | 0 of refill 2                     | pxmart   | not in the costco groups  |
// | jam      | NOT stocked here; low at office   | costco   | not listed                |
//
// `flour` tracks in grams. The test "counts an item tracked in grams" has
// its own fixture, where grams and "packed + unpacked" give different
// answers.

const NOW = new Date('2026-12-07T12:00:00.000Z')

function item(id: string, vendorIds: string[], extra: Partial<ItemQueryRow> = {}): ItemQueryRow {
  return {
    id,
    names: [{ lang: 'en', value: id[0]?.toUpperCase() + id.slice(1) }],
    vendorIds,
    packageUnitNames: [
      { lang: 'en', value: 'pack' },
      { lang: 'tw', value: '包' },
    ],
    measurementUnitNames: [],
    measurementUnit: null,
    amountPerPackage: null,
    targetUnit: 'package',
    consumeAmount: 1,
    ...extra,
  }
}

function stock(itemId: string, packed: number, refill: number, extra: Partial<StockQueryRow> = {}): StockQueryRow {
  return {
    id: `st_${itemId}`,
    itemId,
    targetQuantity: refill + 2,
    refillThreshold: refill,
    packedQuantity: packed,
    unpackedQuantity: 0,
    isActive: true,
    lastCheckedAt: '2026-12-07T11:00:00.000Z',
    ...extra,
  }
}

function data(): ShoppingData {
  return {
    household: { id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 },
    locations: [
      { id: 'loc_home', name: 'Home', myRole: 'organizer', lastVisitedAt: '2026-12-07T08:00:00.000Z' },
      { id: 'loc_office', name: 'Office', myRole: 'viewer', lastVisitedAt: null },
    ],
    vendors: [
      { id: 'costco', names: [{ lang: 'en', value: 'Costco' }] },
      { id: 'pxmart', names: [{ lang: 'tw', value: '全聯' }] },
    ],
    items: [
      item('milk', ['costco']),
      item('eggs', []),
      item('flour', ['costco'], {
        targetUnit: 'measurement',
        measurementUnit: 'g',
        amountPerPackage: 500,
        measurementUnitNames: [
          { lang: 'en', value: 'g' },
          { lang: 'tw', value: '克' },
        ],
      }),
      item('soap', ['costco']),
      item('salt', ['costco']),
      item('tea', ['costco']),
      item('rice', ['pxmart']),
      item('jam', ['costco']),
    ],
    // Only loc_home's rows: the tool reads `itemStocks(locationId)`. `jam`
    // is low only at the office, so it has no row here.
    stocks: [
      stock('milk', 0, 1),
      stock('eggs', 2, 2),
      stock('flour', 1, 600),
      stock('soap', 0, 1, { isActive: false }),
      stock('salt', 0, 0),
      stock('tea', 5, 1),
      stock('rice', 0, 2),
    ],
    carts: {
      allCarts: [{ id: 'loc_home:costco' }, { id: 'loc_office:costco' }, { id: 'loc_home:no-vendor' }],
      allCartItems: [
        { id: 'c1', cartId: 'loc_home:costco', itemId: 'tea', quantity: 1 },
        {
          id: 'c2',
          cartId: 'loc_home:no-vendor',
          itemId: 'milk',
          quantity: 2,
          addedAt: '2026-12-07T09:00:00.000Z',
          updatedAt: '2026-12-07T10:00:00.000Z',
          addedBy: { userId: 'user_mia', displayName: 'Mia', deleted: false },
        },
        // Another location's cart: not counted in `inCart` here.
        { id: 'c3', cartId: 'loc_office:costco', itemId: 'milk', quantity: 7 },
      ],
    },
  }
}

describe('get_shopping_needs, without vendorId', () => {
  it('lists the items low here, by the app stock rules', () => {
    const answer = shapeShoppingNeeds(data(), {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.location).toEqual({ id: 'loc_home', name: 'Home' })
    expect(answer.freshWithinHours).toBe(24)
    expect(answer.needs.map((n) => [n.itemId, n.status])).toEqual([
      ['eggs', 'at_refill'],
      ['flour', 'below_refill'],
      ['milk', 'below_refill'],
      ['rice', 'below_refill'],
    ])
  })

  it('gives the full line of an item', () => {
    const answer = shapeShoppingNeeds(data(), {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.needs.find((n) => n.itemId === 'milk')).toEqual({
      itemId: 'milk',
      names: { en: 'Milk' },
      status: 'below_refill',
      onHand: 0,
      refillThreshold: 1,
      target: 3,
      unit: { en: 'pack', tw: '包' },
      // Only this location's carts: 2, not 2 + 7.
      inCart: 2,
      carts: [
        {
          vendor: null,
          quantity: 2,
          addedBy: { id: 'user_mia', name: 'Mia', deleted: false },
          addedAt: '2026-12-07T09:00:00.000Z',
          updatedAt: '2026-12-07T10:00:00.000Z',
        },
      ],
      packageSize: null,
      vendors: [{ id: 'costco', names: { en: 'Costco' } }],
      lastCheckedAt: '2026-12-07T11:00:00.000Z',
      fresh: true,
    })
  })

  it('counts an item tracked in grams in grams, with the gram unit', () => {
    // 1 pack × 500 g + 150 g unpacked = 650 g. With a refill of 200 g it is
    // not low. Added as plain numbers (1 + 150 = 151) it would be low.
    const d = data()
    d.stocks = [stock('flour', 1, 200, { unpackedQuantity: 150 })]
    const notLow = shapeShoppingNeeds(d, {}, NOW)
    if (!('needs' in notLow)) throw new Error('expected the needs answer')
    expect(notLow.needs).toEqual([])

    d.stocks = [stock('flour', 1, 700, { unpackedQuantity: 150 })]
    const low = shapeShoppingNeeds(d, {}, NOW)
    if (!('needs' in low)) throw new Error('expected the needs answer')
    expect(low.needs[0]).toMatchObject({ itemId: 'flour', onHand: 650, unit: { en: 'g', tw: '克' } })
  })

  it('flips fresh at exactly freshWithinHours', () => {
    const d = data()
    const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString()
    d.stocks = [stock('milk', 0, 1, { lastCheckedAt: at(5) })]
    const exactly = shapeShoppingNeeds(d, { freshWithinHours: 5 }, NOW)
    if (!('needs' in exactly)) throw new Error('expected the needs answer')
    expect(exactly.needs[0]?.fresh).toBe(true)

    d.stocks = [stock('milk', 0, 1, { lastCheckedAt: new Date(NOW.getTime() - 5 * 3_600_000 - 1).toISOString() })]
    const older = shapeShoppingNeeds(d, { freshWithinHours: 5 }, NOW)
    if (!('needs' in older)) throw new Error('expected the needs answer')
    expect(older.needs[0]?.fresh).toBe(false)

    d.stocks = [stock('milk', 0, 1, { lastCheckedAt: null })]
    const never = shapeShoppingNeeds(d, { freshWithinHours: 5 }, NOW)
    if (!('needs' in never)) throw new Error('expected the needs answer')
    expect(never.needs[0]?.fresh).toBe(false)
  })

  it('takes freshWithinHours from the household setting by default', () => {
    const d = data()
    d.household.stockFreshDays = 3
    // Checked 48 hours ago: stale with 1 day, fresh with 3 days.
    d.stocks = [stock('milk', 0, 1, { lastCheckedAt: new Date(NOW.getTime() - 48 * 3_600_000).toISOString() })]
    const answer = shapeShoppingNeeds(d, {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.freshWithinHours).toBe(72)
    expect(answer.needs[0]?.fresh).toBe(true)
  })

  it('puts the items that are not fresh last', () => {
    const d = data()
    d.stocks = [stock('aaa', 0, 1, { lastCheckedAt: null }), stock('milk', 0, 1)]
    d.items.push(item('aaa', []))
    const answer = shapeShoppingNeeds(d, {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.needs.map((n) => n.itemId)).toEqual(['milk', 'aaa'])
  })

  it('refuses a location the token cannot read', () => {
    expect(() => shapeShoppingNeeds(data(), { locationId: 'loc_x' }, NOW)).toThrow(
      'This token cannot read that location.',
    )
  })
})

describe('get_shopping_needs, with vendorId', () => {
  it('gives the three groups and leaves out items sold only elsewhere', () => {
    const answer = shapeShoppingNeeds(data(), { vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    expect(answer.vendor).toEqual({ id: 'costco', names: { en: 'Costco' } })
    // tea is not low, but it is in the costco cart here: status ok
    expect(answer.inThisCart.map((n) => [n.itemId, n.status])).toEqual([['tea', 'ok']])
    expect(answer.lowSoldHereNotInCart.map((n) => n.itemId)).toEqual(['flour', 'milk'])
    expect(answer.lowNoVendorSet.map((n) => n.itemId)).toEqual(['eggs'])
    // rice is sold only at pxmart: in no group
    const all = [...answer.inThisCart, ...answer.lowSoldHereNotInCart, ...answer.lowNoVendorSet]
    expect(all.map((n) => n.itemId)).not.toContain('rice')
  })

  it('says which carts hold inCart, so an item low here but in ANOTHER cart is not a puzzle', () => {
    // `soy` is low and sold at costco. At loc_home it is in the pxmart cart
    // (1), the "No vendor" cart (2), the aeon cart (3), split over two rows
    // of the aeon cart, and PINNED at 0 in the costco cart. At the office it
    // is in a cart of 9. So:
    // - it is NOT in this (costco) cart: the pinned row does not count;
    // - inCart = 1 + 2 + 3 = 6 (the 9 at the office does not count);
    // - carts lists pxmart, aeon and "No vendor", never costco.
    // Order: by English vendor name. `zz_aeon` is named "Aeon" and `pxmart`
    // has only the name 全聯, so by name aeon comes first and by id pxmart
    // does. "No vendor" is last.
    const d = data()
    d.vendors.push({ id: 'zz_aeon', names: [{ lang: 'en', value: 'Aeon' }] })
    d.items.push(item('soy', ['costco']))
    d.stocks.push(stock('soy', 0, 1))
    d.carts.allCarts.push({ id: 'loc_home:pxmart' }, { id: 'loc_home:zz_aeon' })
    d.carts.allCartItems.push(
      { id: 's1', cartId: 'loc_home:pxmart', itemId: 'soy', quantity: 1 },
      { id: 's2', cartId: 'loc_home:no-vendor', itemId: 'soy', quantity: 2 },
      { id: 's3', cartId: 'loc_home:zz_aeon', itemId: 'soy', quantity: 1 },
      { id: 's4', cartId: 'loc_home:zz_aeon', itemId: 'soy', quantity: 2 },
      { id: 's5', cartId: 'loc_home:costco', itemId: 'soy', quantity: 0 },
      { id: 's6', cartId: 'loc_office:costco', itemId: 'soy', quantity: 9 },
    )
    const answer = shapeShoppingNeeds(d, { vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    expect(answer.inThisCart.map((n) => n.itemId)).toEqual(['tea'])
    const soy = answer.lowSoldHereNotInCart.find((n) => n.itemId === 'soy')
    expect(soy?.inCart).toBe(6)
    // The rows have no times and no "added by": every entry says null.
    const none = { addedBy: null, addedAt: null, updatedAt: null }
    expect(soy?.carts).toEqual([
      { vendor: { id: 'zz_aeon', names: { en: 'Aeon' } }, quantity: 3, ...none },
      { vendor: { id: 'pxmart', names: { tw: '全聯' } }, quantity: 1, ...none },
      { vendor: null, quantity: 2, ...none },
    ])
    // The sum of carts is inCart, for every line.
    for (const line of [...answer.inThisCart, ...answer.lowSoldHereNotInCart, ...answer.lowNoVendorSet]) {
      expect(line.carts.reduce((sum, c) => sum + c.quantity, 0)).toBe(line.inCart)
    }
    // tea is in this cart: its carts name costco.
    expect(answer.inThisCart[0]?.carts).toEqual([
      { vendor: { id: 'costco', names: { en: 'Costco' } }, quantity: 1, ...none },
    ])
    // eggs is in no cart: an empty array.
    expect(answer.lowNoVendorSet[0]?.carts).toEqual([])
  })

  it('gives the package size when the item has an amount per package and a measurement unit', () => {
    const answer = shapeShoppingNeeds(data(), {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    const sizes = Object.fromEntries(answer.needs.map((n) => [n.itemId, n.packageSize]))
    expect(sizes).toEqual({
      eggs: null,
      flour: { amount: 500, unit: { en: 'g', tw: '克' } },
      milk: null,
      rice: null,
    })
  })

  it('refuses an unknown vendor id', () => {
    expect(() => shapeShoppingNeeds(data(), { vendorId: 'nope' }, NOW)).toThrow(
      'No vendor of this household has that id.',
    )
  })
})
