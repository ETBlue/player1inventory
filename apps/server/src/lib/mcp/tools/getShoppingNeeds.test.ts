import { describe, expect, it } from 'vitest'
import type { ItemQueryRow, NoteQueryRow } from '../shared.js'
import { byEffectResult, effectsResult, nutrientsResult } from '../../../test/mcpEffectFixtures.js'
import { referenceNamesOf } from '../nutrientShapes.js'
import type { EffectMatchRow, ItemsByEffectRow } from './getItemsByEffect.js'
import { applyEffectPicks, type ShoppingData, shapeShoppingNeeds, type StockQueryRow } from './getShoppingNeeds.js'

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
      // Tags and links since catalog templates plan PR M1 (design 9.5).
      item('milk', ['costco'], {
        tagIds: ['tag_dairy'],
        // A stored link with no kind: the answer reads it from the host.
        links: [
          { url: 'https://www.wikidata.org/wiki/Q8495', kind: null },
          // A link title (catalog templates plan PR L1b); a null title is left out.
          { url: 'https://shop.example.com/milk', kind: null, title: 'Store page' },
        ],
        // Nutrients since catalog templates plan PR N1d: the declined row is
        // never listed, and a link with no kind gets one.
        nutrients: [
          { nutrientRef: 'b:calcium', level: 'high', amount: 120, unit: 'mg', basis: '100mL', links: [{ url: 'https://fdc.nal.usda.gov/food-details/746782/nutrients', kind: null }] },
          { nutrientRef: 'b:iron', level: 'declined', amount: null, unit: null, basis: null, links: [] },
        ],
      }),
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
    notes: [],
    itemGroups: [],
    itemGroupStocks: [],
  }
}

describe('get_shopping_needs, without vendorId', () => {
  it('lists the items low here, by the app stock rules', () => {
    const answer = shapeShoppingNeeds(data(), {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.location).toEqual({ id: 'loc_home', name: 'Home', description: null })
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
      description: null,
      tagIds: ['tag_dairy'],
      links: [
        { url: 'https://www.wikidata.org/wiki/Q8495', kind: 'wikidata' },
        { url: 'https://shop.example.com/milk', kind: 'other', title: 'Store page' },
      ],
      nutrients: [
        { nutrientRef: 'b:calcium', level: 'high', amount: 120, unit: 'mg', basis: '100mL', links: [{ url: 'https://fdc.nal.usda.gov/food-details/746782/nutrients', kind: 'fooddata-central' }] },
      ],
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
      // Interchangeable groups plan PR G2: milk is in no group.
      groupId: null,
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
    expect(answer.vendor).toEqual({ id: 'costco', names: { en: 'Costco' }, description: null })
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

// ── INTERCHANGEABLE GROUPS (plan PR G2, task G2.1; design 2026-12-26, 6.2) ──
//
// The running example of design 6.2, at Home. The group 葉菜 (target 8,
// refill 4 at Home) has:
//
// | Member  | Tracked in | Counts as | At Home    | At Car (must not count) | Vendors |
// |---------|------------|-----------|------------|-------------------------|---------|
// | napa    | packages   | 4         | 0, refill 1| -                       | costco  |
// | cabbage | packages   | 4         | 0.75       | 3                       | pxmart  |
// | spinach | grams      | 0.004     | 0 g        | -                       | pxmart  |
//
// Home: 0 × 4 + 0.75 × 4 + 0 = 3 份, below the refill 4. Summed over every
// location it would be 15 (not low). The group also has a row at Car with
// target 2 and refill 1: read by mistake, 3 份 is not low there.
//
// `fruit` has members but no target at Home (no row): never listed.
// `roots` is low at Home, but its only member is sold at pxmart: with
// `vendorId: 'costco'` it is not listed.

function withGroups(): ShoppingData {
  const d = data()
  d.locations.push({ id: 'loc_car', name: 'Car', myRole: 'organizer', lastVisitedAt: null })
  d.items.push(
    item('napa', ['costco'], { names: [{ lang: 'tw', value: '大白菜' }], packageUnitNames: [{ lang: 'tw', value: '顆' }] }),
    item('cabbage', ['pxmart'], { names: [{ lang: 'tw', value: '高麗菜' }], packageUnitNames: [{ lang: 'tw', value: '顆' }] }),
    item('spinach', ['pxmart'], {
      names: [{ lang: 'tw', value: '菠菜' }],
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 300,
      measurementUnitNames: [{ lang: 'tw', value: '克' }],
    }),
    item('apple', ['costco']),
    item('carrot', ['pxmart']),
  )
  d.stocks.push(
    stock('napa', 0, 1, { locationId: 'loc_home' }),
    stock('cabbage', 0, 0, { locationId: 'loc_home', unpackedQuantity: 0.75, targetQuantity: 0 }),
    stock('spinach', 0, 0, { locationId: 'loc_home', targetQuantity: 0 }),
    stock('apple', 0, 0, { locationId: 'loc_home', targetQuantity: 0 }),
    stock('carrot', 0, 0, { locationId: 'loc_home', targetQuantity: 0 }),
    // Another location's row: it must never count at Home.
    stock('cabbage', 3, 0, { id: 'st_cabbage_car', locationId: 'loc_car', targetQuantity: 0 }),
  )
  d.itemGroups = [
    {
      id: 'g_greens',
      names: [
        { lang: 'en', value: 'Leafy greens' },
        { lang: 'tw', value: '葉菜' },
      ],
      description: 'Any leafy vegetable',
      unitNames: [{ lang: 'tw', value: '份' }],
      members: [
        { itemId: 'napa', countsAs: 4 },
        { itemId: 'cabbage', countsAs: 4 },
        { itemId: 'spinach', countsAs: 0.004 },
      ],
    },
    { id: 'g_fruit', names: [{ lang: 'en', value: 'Fruit' }], description: null, unitNames: [], members: [{ itemId: 'apple', countsAs: 1 }] },
    { id: 'g_roots', names: [{ lang: 'en', value: 'Roots' }], description: null, unitNames: [], members: [{ itemId: 'carrot', countsAs: 1 }] },
  ]
  d.itemGroupStocks = [
    { groupId: 'g_greens', locationId: 'loc_home', isActive: true, targetQuantity: 8, refillThreshold: 4 },
    { groupId: 'g_greens', locationId: 'loc_car', isActive: true, targetQuantity: 2, refillThreshold: 1 },
    { groupId: 'g_roots', locationId: 'loc_home', isActive: true, targetQuantity: 2, refillThreshold: 1 },
  ]
  return d
}

describe('get_shopping_needs with interchangeable groups', () => {
  it('user sees a group need with the group amount of THIS location only', () => {
    const answer = shapeShoppingNeeds(withGroups(), {}, NOW)
    expect(answer.groupNeeds.find((g) => g.groupId === 'g_greens')).toEqual({
      groupId: 'g_greens',
      names: { en: 'Leafy greens', tw: '葉菜' },
      description: 'Any leafy vegetable',
      unit: { tw: '份' },
      status: 'below_refill',
      onHand: 3,
      target: 8,
      refill: 4,
      members: [
        { itemId: 'napa', names: { tw: '大白菜' }, onHand: 0, countsAs: 4, unit: { tw: '顆' }, inCart: 0, vendors: [{ id: 'costco', names: { en: 'Costco' } }] },
        { itemId: 'cabbage', names: { tw: '高麗菜' }, onHand: 0.75, countsAs: 4, unit: { tw: '顆' }, inCart: 0, vendors: [{ id: 'pxmart', names: { tw: '全聯' } }] },
        { itemId: 'spinach', names: { tw: '菠菜' }, onHand: 0, countsAs: 0.004, unit: { tw: '克' }, inCart: 0, vendors: [{ id: 'pxmart', names: { tw: '全聯' } }] },
      ],
    })
  })

  it('does not list a group with no target at the location', () => {
    const answer = shapeShoppingNeeds(withGroups(), {}, NOW)
    expect(answer.groupNeeds.map((g) => g.groupId)).toEqual(['g_greens', 'g_roots'])
  })

  it('does not list a group that is not low, and an inactive group row is no target', () => {
    const d = withGroups()
    // 6 份 at Home: not low with refill 4.
    d.stocks = d.stocks.map((s) => (s.itemId === 'napa' && s.locationId === 'loc_home' ? { ...s, unpackedQuantity: 0.75 } : s))
    d.itemGroupStocks = d.itemGroupStocks.map((r) => (r.groupId === 'g_roots' ? { ...r, isActive: false } : r))
    expect(shapeShoppingNeeds(d, {}, NOW).groupNeeds).toEqual([])
  })

  it('gives each item line its groupId, null when in no group', () => {
    const answer = shapeShoppingNeeds(withGroups(), {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    const groupOf = Object.fromEntries(answer.needs.map((n) => [n.itemId, n.groupId]))
    expect(groupOf.napa).toBe('g_greens')
    expect(groupOf.milk).toBeNull()
    // The Car row of cabbage gives no line at Home.
    expect(answer.needs.filter((n) => n.itemId === 'cabbage')).toEqual([])
  })

  it('with vendorId, lists a group only when a member is sold at that vendor, with those members', () => {
    const answer = shapeShoppingNeeds(withGroups(), { vendorId: 'costco' }, NOW)
    expect(answer.groupNeeds.map((g) => g.groupId)).toEqual(['g_greens'])
    expect(answer.groupNeeds[0]?.members.map((m) => m.itemId)).toEqual(['napa'])
    // The group amount still counts every member at Home.
    expect(answer.groupNeeds[0]?.onHand).toBe(3)
    const px = shapeShoppingNeeds(withGroups(), { vendorId: 'pxmart' }, NOW)
    expect(px.groupNeeds.map((g) => g.groupId)).toEqual(['g_greens', 'g_roots'])
    expect(px.groupNeeds[0]?.members.map((m) => m.itemId)).toEqual(['cabbage', 'spinach'])
  })

  it('gives each member its cart amount at THIS location', () => {
    const d = withGroups()
    d.carts.allCartItems.push(
      { id: 'c_napa', cartId: 'loc_home:costco', itemId: 'napa', quantity: 1 },
      { id: 'c_napa_car', cartId: 'loc_car:costco', itemId: 'napa', quantity: 5 },
    )
    const answer = shapeShoppingNeeds(d, {}, NOW)
    expect(answer.groupNeeds[0]?.members.find((m) => m.itemId === 'napa')?.inCart).toBe(1)
  })
})

// ── NOTES AND DESCRIPTIONS (notes plan PR 4, task 4.2; design 8.2) ──
//
// The fixture (trap T17): each note at Home has a twin at the Office with
// the same target, and Home has notes of other targets too (pxmart, the No
// vendor cart, a recipe).

function note(locationId: string, kind: NoteQueryRow['kind'], targetId: string | null, text: string): NoteQueryRow {
  return {
    locationId,
    kind,
    targetId,
    text,
    updatedAt: '2026-12-08T10:00:00.000Z',
    updatedBy: { userId: 'user_leo', displayName: 'Leo', deleted: true },
  }
}

function withNotes(): ShoppingData {
  const d = data()
  d.household.description = 'Four people, two cats'
  d.locations[0] = { ...d.locations[0]!, description: 'The flat on 3rd floor' }
  d.vendors[0] = { ...d.vendors[0]!, description: 'Bulk only' }
  d.items = d.items.map((i) => (i.id === 'milk' ? { ...i, description: 'Oat milk, not cow milk' } : i))
  d.notes = [
    note('loc_office', 'LOCATION', null, 'Office: lights off'),
    note('loc_office', 'VENDOR', 'costco', 'Office: Costco card'),
    note('loc_home', 'VENDOR', 'pxmart', 'Pxmart: closed Monday'),
    note('loc_home', 'VENDOR', null, 'No vendor: ask Leo'),
    note('loc_home', 'RECIPE', 'costco', 'Recipe: same id as the vendor'),
    note('loc_home', 'VENDOR', 'costco', 'Use the member card'),
    note('loc_home', 'LOCATION', null, 'Fridge is broken'),
  ]
  return d
}

describe('get_shopping_needs notes and descriptions', () => {
  it('user sees the description and the links of the asked vendor cart, beside cartNote', () => {
    // Given a saved Costco cart at the home with an address and a link
    const d = withNotes()
    d.carts.allCarts = d.carts.allCarts.map((c) =>
      c.id === 'loc_home:costco'
        ? { ...c, description: 'Neihu branch', links: [{ url: 'https://maps.example/c', kind: null, title: 'Map' }] }
        : c,
    )
    // When the agent asks for the Costco needs
    const answer = shapeShoppingNeeds(d, { vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    // Then both show beside the note
    expect(answer.cartDescription).toBe('Neihu branch')
    expect(answer.cartLinks).toEqual([{ url: 'https://maps.example/c', kind: 'other', title: 'Map' }])
    expect(answer.cartNote?.text).toBe('Use the member card')
  })

  it('gives null and [] when the vendor has no saved cart row here, and none without vendorId', () => {
    const d = withNotes()
    d.carts.allCarts = d.carts.allCarts.filter((c) => c.id !== 'loc_home:costco')
    const answer = shapeShoppingNeeds(d, { vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    expect(answer.cartDescription).toBeNull()
    expect(answer.cartLinks).toEqual([])
    const plain = shapeShoppingNeeds(withNotes(), {}, NOW)
    expect(Object.keys(plain)).not.toContain('cartDescription')
    expect(Object.keys(plain)).not.toContain('cartLinks')
  })

  it('user sees the descriptions and the location note of THIS location, without vendorId', () => {
    const answer = shapeShoppingNeeds(withNotes(), {}, NOW)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.household).toEqual({ id: 'hh_a', name: 'The Lin home', description: 'Four people, two cats' })
    expect(answer.location.description).toBe('The flat on 3rd floor')
    expect(answer.locationNote).toEqual({
      text: 'Fridge is broken',
      updatedAt: '2026-12-08T10:00:00.000Z',
      updatedBy: { id: 'user_leo', name: 'Leo', deleted: true },
    })
    expect(answer.needs.find((n) => n.itemId === 'milk')?.description).toBe('Oat milk, not cow milk')
    // No cart note without vendorId
    expect(Object.keys(answer)).not.toContain('cartNote')
  })

  it('user sees the cart note of the asked vendor at THIS location, and its description', () => {
    const answer = shapeShoppingNeeds(withNotes(), { vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    expect(answer.vendor).toEqual({ id: 'costco', names: { en: 'Costco' }, description: 'Bulk only' })
    expect(answer.cartNote?.text).toBe('Use the member card')
    expect(answer.locationNote?.text).toBe('Fridge is broken')
  })

  it('reads the Office notes when asked for the Office', () => {
    const d = withNotes()
    d.stocks = []
    const answer = shapeShoppingNeeds(d, { locationId: 'loc_office', vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    expect(answer.locationNote?.text).toBe('Office: lights off')
    expect(answer.cartNote?.text).toBe('Office: Costco card')
  })

  it('gives null notes where none is written', () => {
    const answer = shapeShoppingNeeds(withNotes(), { locationId: 'loc_home', vendorId: 'costco' }, NOW)
    if (!('inThisCart' in answer)) throw new Error('expected the vendor answer')
    const d = withNotes()
    d.notes = d.notes.filter((n) => n.locationId !== 'loc_home')
    const empty = shapeShoppingNeeds(d, { vendorId: 'costco' }, NOW)
    if (!('inThisCart' in empty)) throw new Error('expected the vendor answer')
    expect(answer.cartNote).not.toBeNull()
    expect(empty.cartNote).toBeNull()
    expect(empty.locationNote).toBeNull()
  })
})

// ── With `effects` (catalog templates plan PR N1d, design 10.14) ──
//
// The server's groups (as `itemsByEffect` answers them): milk and tea are
// `main`, flour and eggs `bothWays`, rice matches no pick. The tool must
// keep those groups as they are, in every list.

function effectGroups(): ItemsByEffectRow {
  const [salmon, mix] = [byEffectResult().main[0], byEffectResult().bothWays[0]]
  if (!salmon || !mix) throw new Error('fixture')
  const as = (row: EffectMatchRow, id: string): EffectMatchRow => ({ ...row, item: { ...row.item, id } })
  return { ...byEffectResult(), main: [as(salmon, 'milk'), as(salmon, 'tea')], bothWays: [as(mix, 'flour'), as(mix, 'eggs')] }
}
const EFFECT_PICKS = [{ effectRef: 'b:inflammation', direction: 'lowers' as const }]
const NAMES = referenceNamesOf(nutrientsResult().nutrients, effectsResult().effects)

describe('get_shopping_needs with effects', () => {
  it('keeps the needs of main items, and lists the "both ways" needs apart with both sides named', () => {
    const answer = applyEffectPicks(shapeShoppingNeeds(data(), {}, NOW), effectGroups(), NAMES, EFFECT_PICKS)
    if (!('needs' in answer)) throw new Error('expected the needs answer')
    expect(answer.needs.map((n) => n.itemId)).toEqual(['milk'])
    expect(answer.bothWays.map((n) => n.itemId).sort()).toEqual(['eggs', 'flour'])
    const flour = answer.bothWays.find((n) => n.itemId === 'flour')
    expect(flour?.status).toBe('below_refill')
    expect(flour?.effects[0]?.lowers.map((l) => l.nutrient.names.en)).toEqual(['Fish oil'])
    expect(flour?.effects[0]?.raises.map((l) => l.nutrient.names.en)).toEqual(['Histamine'])
    expect(answer.needs[0]?.effects[0]?.raises).toEqual([])
    // rice is low but matches no pick
    expect(answer.leftOutByEffects).toBe(1)
    expect(answer.effectPicks).toEqual([
      { effectRef: 'b:inflammation', effectNames: { en: 'Inflammatory markers', tw: '發炎指標' }, direction: 'lowers', minEvidence: null },
    ])
  })

  it('with vendorId, splits each of the three groups the same way', () => {
    const answer = applyEffectPicks(shapeShoppingNeeds(data(), { vendorId: 'costco' }, NOW), effectGroups(), NAMES, EFFECT_PICKS)
    if ('needs' in answer) throw new Error('expected the vendor answer')
    expect(answer.inThisCart.map((n) => n.itemId)).toEqual(['tea'])
    expect(answer.lowSoldHereNotInCart.map((n) => n.itemId)).toEqual(['milk'])
    expect(answer.lowNoVendorSet).toEqual([])
    expect(answer.bothWays.inThisCart).toEqual([])
    expect(answer.bothWays.lowSoldHereNotInCart.map((n) => n.itemId)).toEqual(['flour'])
    expect(answer.bothWays.lowNoVendorSet.map((n) => n.itemId)).toEqual(['eggs'])
    expect(answer.leftOutByEffects).toBe(0)
  })
})
