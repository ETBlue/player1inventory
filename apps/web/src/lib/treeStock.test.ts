import { describe, expect, it } from 'vitest'
import type { Item, ItemStock } from '@/types'
import { mergeTreeStock } from './treeStock'

// The fixture of the plan (*Fixtures for location-scoped tests*): a tree
// House › Go bag › Power, and a second top location, Car, with its own stock
// of the same item. A merge that ignores the tree goes red on Car.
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
  itemId: string,
  locationId: string,
  fields: Partial<ItemStock> = {},
): ItemStock => ({
  id: `${itemId}@${locationId}`,
  itemId,
  locationId,
  isActive: true,
  targetQuantity: 2,
  refillThreshold: 1,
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

const merge = (stocks: ItemStock[], includeWarnings = true) =>
  mergeTreeStock({
    items: [item('water'), item('torch'), item('rope')],
    stocks,
    activeLocationId: 'house',
    placeOrder: ['house', 'bag', 'power'],
    labelOf: (id) => labels[id] ?? id,
    includeWarnings,
  })

describe('mergeTreeStock', () => {
  it('adds up every place in the tree and never another tree', () => {
    const [water] = merge([
      stock('water', 'house', { packedQuantity: 1 }),
      stock('water', 'bag', { packedQuantity: 3 }),
      stock('water', 'car', { packedQuantity: 5 }),
    ])
    expect(water?.packedQuantity).toBe(4)
    expect(water?.places?.map((p) => p.locationId)).toEqual(['house', 'bag'])
  })

  it('lists the own place first, then the sub-locations in tree order', () => {
    const [water] = merge([
      stock('water', 'power', { packedQuantity: 1 }),
      stock('water', 'house', { packedQuantity: 1 }),
      stock('water', 'bag', { packedQuantity: 1 }),
    ])
    expect(water?.places?.map((p) => p.label)).toEqual([
      'House',
      'Go bag',
      'Go bag › Power',
    ])
  })

  it('keeps an item stocked only in the active location as today', () => {
    const [water] = merge([stock('water', 'house', { packedQuantity: 2 })])
    expect(water?.places).toBeUndefined()
    expect(water?.locationId).toBe('house')
  })

  it('shows an item stocked only in a bag with its one place', () => {
    const lines = merge([stock('torch', 'bag', { packedQuantity: 1 })])
    expect(lines).toHaveLength(1)
    expect(lines[0]?.places?.map((p) => p.label)).toEqual(['Go bag'])
    // The line edits the bag's own row
    expect(lines[0]?.locationId).toBe('bag')
  })

  it('takes the worst status of its places', () => {
    // House is OK (2 of 2, refill 1); the bag is low (0, refill 1)
    const [water] = merge([
      stock('water', 'house', { packedQuantity: 2 }),
      stock('water', 'bag', { packedQuantity: 0 }),
    ])
    // The sum (2, refill 2) would read as "warning": the worst place is "error"
    expect(water?.treeStatus).toBe('error')
  })

  it('leaves the bag warnings out when warnings from sub-locations are off', () => {
    const due = new Date('2030-01-01')
    const [water] = merge(
      [
        stock('water', 'house', { packedQuantity: 2 }),
        stock('water', 'bag', { packedQuantity: 0, dueDate: due }),
      ],
      false,
    )
    expect(water?.treeStatus).toBe('ok')
    expect(water?.dueDate).toBeUndefined()
    // The totals still count the bag
    expect(water?.packedQuantity).toBe(2)
  })

  it('shows the first expiry date of its places', () => {
    const early = new Date('2030-01-01')
    const late = new Date('2031-01-01')
    const [water] = merge([
      stock('water', 'house', { packedQuantity: 1, dueDate: late }),
      stock('water', 'bag', { packedQuantity: 1, dueDate: early }),
    ])
    expect(water?.dueDate).toEqual(early)
  })
})
