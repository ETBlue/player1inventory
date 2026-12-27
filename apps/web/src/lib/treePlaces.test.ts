import { describe, expect, it } from 'vitest'
import type { Item, ItemStock } from '@/types'
import { checkoutPlaces, cookingTakes } from './treePlaces'
import { mergeTreeStock, type TreePantryItem } from './treeStock'

// The fixture of the plan (*Fixtures for location-scoped tests*): the tree
// House › Go bag › Power, and Car, another top location, with its own stock
// of the same item. Car must never be a place.
const item = (id: string): Item => ({
  id,
  name: id,
  tagIds: [],
  targetUnit: 'package',
  consumeAmount: 1,
  createdAt: new Date(0),
  updatedAt: new Date(0),
})

const stock = (
  locationId: string,
  fields: Partial<ItemStock> = {},
): ItemStock => ({
  id: `water@${locationId}`,
  itemId: 'water',
  locationId,
  isActive: true,
  targetQuantity: 0,
  refillThreshold: 0,
  packedQuantity: 0,
  unpackedQuantity: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...fields,
})

const labels: Record<string, string> = {
  house: 'House',
  bag: 'Go bag',
  power: 'Go bag › Power',
}

/** The total view line of Water, from these rows. */
function line(stocks: ItemStock[]): TreePantryItem {
  const [water] = mergeTreeStock({
    items: [item('water')],
    stocks,
    activeLocationId: 'house',
    placeOrder: ['house', 'bag', 'power'],
    labelOf: (id) => labels[id] ?? id,
    includeWarnings: true,
  })
  if (!water) throw new Error('no line')
  return water
}

const ids = (places: { locationId: string }[]) =>
  places.map((p) => p.locationId)

describe('checkoutPlaces', () => {
  it('is empty for a line of the location itself only', () => {
    expect(
      checkoutPlaces(line([stock('house', { targetQuantity: 2 })])),
    ).toEqual([])
  })

  it('is the one place with a target, a sub-location too', () => {
    const water = line([
      stock('house'),
      stock('bag', { targetQuantity: 4 }),
      stock('car', { targetQuantity: 9 }),
    ])
    expect(ids(checkoutPlaces(water))).toEqual(['bag'])
  })

  it('is every place with a target, the location first, when more than one has one', () => {
    const water = line([
      stock('power', { targetQuantity: 1 }),
      stock('house', { targetQuantity: 2 }),
      stock('bag'),
    ])
    expect(ids(checkoutPlaces(water))).toEqual(['house', 'power'])
  })

  it('leaves out a place whose "Active here" switch is off', () => {
    const water = line([
      stock('house', { targetQuantity: 2 }),
      stock('bag', { targetQuantity: 4, isActive: false }),
    ])
    expect(ids(checkoutPlaces(water))).toEqual(['house'])
  })

  it('is every place when no place has a target', () => {
    const water = line([stock('house'), stock('bag')])
    expect(ids(checkoutPlaces(water))).toEqual(['house', 'bag'])
  })
})

describe('cookingTakes', () => {
  it('takes everything from the location itself when the line has no places', () => {
    const water = line([stock('house', { packedQuantity: 5 })])
    expect(cookingTakes(water, 2, 'house')).toEqual([
      { locationId: 'house', amount: 2 },
    ])
  })

  it('takes from the location itself first, then the place whose date comes first', () => {
    // Given House 1, Power 2 (date 1 March) and Go bag 5 (date 1 May)
    const water = line([
      stock('house', { packedQuantity: 1 }),
      stock('bag', { packedQuantity: 5, dueDate: new Date('2027-05-01') }),
      stock('power', { packedQuantity: 2, dueDate: new Date('2027-03-01') }),
    ])
    // Then 4 is House 1, Power 2, then Go bag 1
    expect(cookingTakes(water, 4, 'house')).toEqual([
      { locationId: 'house', amount: 1 },
      { locationId: 'power', amount: 2 },
      { locationId: 'bag', amount: 1 },
    ])
  })

  it('takes from a sub-location only when the location itself runs out', () => {
    const water = line([
      stock('house', { packedQuantity: 3 }),
      stock('bag', { packedQuantity: 5, dueDate: new Date('2027-01-01') }),
    ])
    expect(cookingTakes(water, 2, 'house')).toEqual([
      { locationId: 'house', amount: 2 },
    ])
  })

  it('takes a place with no date after the places with a date', () => {
    const water = line([
      stock('bag', { packedQuantity: 2 }),
      stock('power', { packedQuantity: 2, dueDate: new Date('2027-09-01') }),
    ])
    expect(cookingTakes(water, 3, 'house')).toEqual([
      { locationId: 'power', amount: 2 },
      { locationId: 'bag', amount: 1 },
    ])
  })

  it('takes everything from the place the person picked', () => {
    const water = line([
      stock('house', { packedQuantity: 3 }),
      stock('bag', { packedQuantity: 5 }),
    ])
    expect(cookingTakes(water, 2, 'house', 'bag')).toEqual([
      { locationId: 'bag', amount: 2 },
    ])
  })

  it('puts what the tree does not hold on the first place', () => {
    const water = line([
      stock('house', { packedQuantity: 1 }),
      stock('bag', { packedQuantity: 1 }),
    ])
    expect(cookingTakes(water, 5, 'house')).toEqual([
      { locationId: 'house', amount: 4 },
      { locationId: 'bag', amount: 1 },
    ])
  })
})
