import { describe, expect, it } from 'vitest'
import type { Item, ItemStock } from '@/types'
import {
  cookingPlaceChoices,
  cookingPlaceOrder,
  cookingTakes,
} from './treePlaces'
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

describe('cookingPlaceOrder', () => {
  it('puts the location itself where its date puts it, not first', () => {
    // Given House (date 1 May), Power (1 March) and Go bag (no date)
    const water = line([
      stock('house', { packedQuantity: 1, dueDate: new Date('2027-05-01') }),
      stock('bag', { packedQuantity: 1 }),
      stock('power', { packedQuantity: 1, dueDate: new Date('2027-03-01') }),
    ])
    // Then Power, House, then Go bag (no date last)
    expect(ids(cookingPlaceOrder(water))).toEqual(['power', 'house', 'bag'])
  })

  it('keeps the tree order for places with no date', () => {
    const water = line([
      stock('power', { packedQuantity: 1 }),
      stock('house', { packedQuantity: 1 }),
      stock('bag', { packedQuantity: 1 }),
    ])
    expect(ids(cookingPlaceOrder(water))).toEqual(['house', 'bag', 'power'])
  })
})

describe('cookingPlaceChoices', () => {
  it('lists only the places that hold some stock, in expiry order', () => {
    const water = line([
      stock('house', { packedQuantity: 0 }),
      stock('bag', { packedQuantity: 2, dueDate: new Date('2027-06-01') }),
      stock('power', { packedQuantity: 1, dueDate: new Date('2027-02-01') }),
      stock('car', { packedQuantity: 9 }),
    ])
    expect(ids(cookingPlaceChoices(water))).toEqual(['power', 'bag'])
  })
})

describe('cookingTakes', () => {
  it('takes everything from the location itself when the line has no places', () => {
    const water = line([stock('house', { packedQuantity: 5 })])
    expect(cookingTakes(water, 2, 'house')).toEqual([
      { locationId: 'house', amount: 2 },
    ])
  })

  it('takes the earliest date first, the location itself too', () => {
    // Given House 1 (date 1 May), Power 2 (1 March) and Go bag 5 (no date)
    const water = line([
      stock('house', { packedQuantity: 1, dueDate: new Date('2027-05-01') }),
      stock('bag', { packedQuantity: 5 }),
      stock('power', { packedQuantity: 2, dueDate: new Date('2027-03-01') }),
    ])
    // Then 4 is Power 2, House 1, then Go bag 1
    expect(cookingTakes(water, 4, 'house')).toEqual([
      { locationId: 'power', amount: 2 },
      { locationId: 'house', amount: 1 },
      { locationId: 'bag', amount: 1 },
    ])
  })

  it('takes from a sub-location before the location itself when its date is earlier', () => {
    const water = line([
      stock('house', { packedQuantity: 3, dueDate: new Date('2027-08-01') }),
      stock('bag', { packedQuantity: 5, dueDate: new Date('2027-01-01') }),
    ])
    expect(cookingTakes(water, 2, 'house')).toEqual([
      { locationId: 'bag', amount: 2 },
    ])
  })

  it('leaves out the places the person unticked, the location itself too', () => {
    // Given House 3 (earliest date), Go bag 1 and Power 4
    const water = line([
      stock('house', { packedQuantity: 3, dueDate: new Date('2027-01-01') }),
      stock('bag', { packedQuantity: 1, dueDate: new Date('2027-02-01') }),
      stock('power', { packedQuantity: 4, dueDate: new Date('2027-03-01') }),
    ])
    // When House is unticked, Then 3 is Go bag 1, then Power 2
    expect(cookingTakes(water, 3, 'house', ['bag', 'power'])).toEqual([
      { locationId: 'bag', amount: 1 },
      { locationId: 'power', amount: 2 },
    ])
  })

  it('takes everything from one ticked place, more than it holds too', () => {
    const water = line([
      stock('house', { packedQuantity: 3 }),
      stock('bag', { packedQuantity: 1 }),
    ])
    expect(cookingTakes(water, 2, 'house', ['bag'])).toEqual([
      { locationId: 'bag', amount: 2 },
    ])
  })

  it('puts what the tree does not hold on the first take', () => {
    const water = line([
      stock('house', { packedQuantity: 1 }),
      stock('bag', { packedQuantity: 1 }),
    ])
    expect(cookingTakes(water, 5, 'house')).toEqual([
      { locationId: 'house', amount: 4 },
      { locationId: 'bag', amount: 1 },
    ])
  })

  it('takes from the location itself when no place holds any stock', () => {
    const water = line([
      stock('house', { packedQuantity: 0 }),
      stock('bag', { packedQuantity: 0, dueDate: new Date('2027-01-01') }),
    ])
    expect(cookingTakes(water, 2, 'house')).toEqual([
      { locationId: 'house', amount: 2 },
    ])
  })
})
