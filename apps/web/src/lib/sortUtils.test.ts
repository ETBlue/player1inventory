import { describe, expect, it } from 'vitest'
import type { PantryItem } from '@/types'
import { sortItems } from './sortUtils'

// `sortItems` takes `PantryItem[]` — a global `Item` joined with its
// active-location `ItemStock`. Every fixture below was typed `Item`, which
// predates the v15/v16 split and let each one leave out whichever stock field
// it liked.
//
// `sortItems` reads exactly FOUR fields off an item: `id`, `name` (and
// `names`, since catalog names task D.4),
// `targetQuantity` and `refillThreshold` (`sortUtils.ts` lines 20, 32-33 and
// 38-50). The quantities, expiry dates and purchase dates all arrive in the
// three `Map`s, not on the item. So those four are REQUIRED here, and the rest
// are defaulted — the function cannot read them, and a default that it could
// read would decide an ordering the test meant to set itself.
const makePantryItem = (
  overrides: Pick<
    PantryItem,
    'id' | 'name' | 'targetQuantity' | 'refillThreshold'
  > &
    Partial<PantryItem>,
): PantryItem => ({
  tagIds: [],
  targetUnit: 'package',
  consumeAmount: 1,
  packedQuantity: 0,
  unpackedQuantity: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
})

describe('sortItems', () => {
  const items: PantryItem[] = [
    makePantryItem({
      id: '1',
      name: 'Tomatoes',
      targetQuantity: 5,
      refillThreshold: 2,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-02-10'),
    }),
    makePantryItem({
      id: '2',
      name: 'Apples',
      targetQuantity: 10,
      refillThreshold: 3,
      createdAt: new Date('2026-01-02'),
      updatedAt: new Date('2026-02-12'),
    }),
    makePantryItem({
      id: '3',
      name: 'Pasta',
      targetQuantity: 3,
      refillThreshold: 1,
      createdAt: new Date('2026-01-03'),
      updatedAt: new Date('2026-02-11'),
    }),
  ]

  const quantities = new Map([
    ['1', 1],
    ['2', 10],
    ['3', 1],
  ])

  const expiryDates = new Map([
    ['1', new Date('2026-02-15')],
    ['2', new Date('2026-02-20')],
    ['3', undefined],
  ])

  const purchaseDates = new Map<string, Date | null>([
    ['1', new Date('2026-01-10')], // oldest purchase
    ['2', new Date('2026-01-30')], // most recent purchase
    ['3', null], // never purchased
  ])

  it('sorts by name ascending', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      new Map(),
      'name',
      'asc',
      'en',
    )
    expect(sorted.map((i) => i.name)).toEqual(['Apples', 'Pasta', 'Tomatoes'])
  })

  it('sorts by name descending', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      new Map(),
      'name',
      'desc',
      'en',
    )
    expect(sorted.map((i) => i.name)).toEqual(['Tomatoes', 'Pasta', 'Apples'])
  })

  it('sorts by purchased ascending (null first, then oldest to most recent)', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      purchaseDates,
      'purchased',
      'asc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['3', '1', '2'])
  })

  it('sorts by purchased descending (most recent first, null last)', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      purchaseDates,
      'purchased',
      'desc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['2', '1', '3'])
  })

  it('sorts null purchase dates first when ascending', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      purchaseDates,
      'purchased',
      'asc',
      'en',
    )
    expect(sorted[0]?.id).toBe('3')
  })

  it('sorts null purchase dates last when descending', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      purchaseDates,
      'purchased',
      'desc',
      'en',
    )
    expect(sorted[sorted.length - 1]?.id).toBe('3')
  })

  it('sorts by expiring ascending (soonest first)', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      new Map(),
      'expiring',
      'asc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['1', '2', '3'])
  })

  it('sorts by expiring descending (latest first, undefined last)', () => {
    const sorted = sortItems(
      items,
      quantities,
      expiryDates,
      new Map(),
      'expiring',
      'desc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['2', '1', '3'])
  })

  it('handles missing quantity data gracefully', () => {
    const emptyQuantities = new Map<string, number>()
    const sorted = sortItems(
      items,
      emptyQuantities,
      expiryDates,
      new Map(),
      'stock',
      'asc',
      'en',
    )
    expect(sorted).toHaveLength(3)
  })

  it('handles missing expiry data gracefully', () => {
    const emptyDates = new Map<string, Date | undefined>()
    const sorted = sortItems(
      items,
      quantities,
      emptyDates,
      new Map(),
      'expiring',
      'asc',
      'en',
    )
    expect(sorted).toHaveLength(3)
  })
})

describe('sortItems - stock by progress', () => {
  const createMockItem = (
    id: string,
    name: string,
    overrides: Partial<PantryItem> = {},
  ): PantryItem =>
    makePantryItem({
      id,
      name,
      targetQuantity: 10,
      refillThreshold: 2,
      ...overrides,
    })

  it('sorts by progress percentage ascending', () => {
    const items: PantryItem[] = [
      createMockItem('1', 'Item A', { targetQuantity: 10 }), // 5/10 = 50%
      createMockItem('2', 'Item B', { targetQuantity: 5 }), // 2/5 = 40%
      createMockItem('3', 'Item C', { targetQuantity: 10 }), // 8/10 = 80%
    ]
    const quantities = new Map([
      ['1', 5],
      ['2', 2],
      ['3', 8],
    ])

    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'asc',
      'en',
    )

    // Should sort by percentage: 40%, 50%, 80%
    expect(sorted[0]?.id).toBe('2') // 40%
    expect(sorted[1]?.id).toBe('1') // 50%
    expect(sorted[2]?.id).toBe('3') // 80%
  })

  it('sorts by progress percentage descending', () => {
    const items: PantryItem[] = [
      createMockItem('1', 'Item A', { targetQuantity: 10 }), // 5/10 = 50%
      createMockItem('2', 'Item B', { targetQuantity: 5 }), // 2/5 = 40%
      createMockItem('3', 'Item C', { targetQuantity: 10 }), // 8/10 = 80%
    ]
    const quantities = new Map([
      ['1', 5],
      ['2', 2],
      ['3', 8],
    ])

    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'desc',
      'en',
    )

    // Should sort by percentage: 80%, 50%, 40%
    expect(sorted[0]?.id).toBe('3') // 80%
    expect(sorted[1]?.id).toBe('1') // 50%
    expect(sorted[2]?.id).toBe('2') // 40%
  })

  it('handles zero targetQuantity gracefully', () => {
    const items: PantryItem[] = [
      createMockItem('1', 'Item A', { targetQuantity: 0 }), // 5/0 = Infinity
      createMockItem('2', 'Item B', { targetQuantity: 10 }), // 5/10 = 50%
    ]
    const quantities = new Map([
      ['1', 5],
      ['2', 5],
    ])

    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'asc',
      'en',
    )

    // Items with 0 target should sort as if 100% full
    expect(sorted[0]?.id).toBe('2') // 50%
    expect(sorted[1]?.id).toBe('1') // Treated as 1 (100%)
  })
})

describe('sortItems - stock by status group', () => {
  const makeItem = (id: string, refillThreshold: number): PantryItem =>
    makePantryItem({
      id,
      name: `Item ${id}`,
      targetQuantity: 10,
      refillThreshold,
    })

  // Item A: qty=4, threshold=5, target=10 → error at 40%
  // Item B: qty=3, threshold=3, target=10 → warning at 30%  (lower % than A, but warning comes after error)
  // Item C: qty=8, threshold=3, target=10 → ok at 80%
  const items = [
    makeItem('A', 5), // refillThreshold=5
    makeItem('B', 3), // refillThreshold=3
    makeItem('C', 3), // refillThreshold=3
  ]
  const quantities = new Map([
    ['A', 4], // 4/10 = 40%, below threshold 5 → error
    ['B', 3], // 3/10 = 30%, equals threshold 3 → warning
    ['C', 8], // 8/10 = 80%, above threshold 3 → ok
  ])

  it('sorts error → warning → ok when ascending', () => {
    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'asc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['A', 'B', 'C'])
  })

  it('sorts ok → warning → error when descending', () => {
    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'desc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['C', 'B', 'A'])
  })

  it('sorts by percentage within the same status group', () => {
    // Two error items: D at 20%, E at 10%
    const twoErrors = [makeItem('D', 3), makeItem('E', 3)]
    const twoQtys = new Map([
      ['D', 2],
      ['E', 1],
    ])
    const sorted = sortItems(
      twoErrors,
      twoQtys,
      new Map(),
      new Map(),
      'stock',
      'asc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['E', 'D']) // 10% before 20%
  })
})

describe('sortItems - stock sort for inactive items', () => {
  const makeInactive = (id: string): PantryItem =>
    makePantryItem({
      id,
      name: `Item ${id}`,
      targetQuantity: 0, // targetQuantity: 0 → isInactive()
      refillThreshold: 0,
    })

  it('inactive item with qty > 0 sorts after inactive item with qty = 0 in stock asc', () => {
    // Given: two inactive items, one with stock and one without
    const items = [makeInactive('A'), makeInactive('B')]
    const quantities = new Map([
      ['A', 5], // has stock → should be treated as 100%
      ['B', 0], // no stock  → should be treated as 0%
    ])

    // When: sorted by stock ascending (worst first)
    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'asc',
      'en',
    )

    // Then: empty (0%) sorts before stocked (100%)
    expect(sorted[0]?.id).toBe('B') // 0% worst → first in asc
    expect(sorted[1]?.id).toBe('A') // 100% best → last in asc
  })

  it('inactive item with qty > 0 sorts before inactive item with qty = 0 in stock desc', () => {
    const items = [makeInactive('A'), makeInactive('B')]
    const quantities = new Map([
      ['A', 5], // has stock → 100%
      ['B', 0], // no stock  → 0%
    ])

    // When: sorted by stock descending (best first)
    const sorted = sortItems(
      items,
      quantities,
      new Map(),
      new Map(),
      'stock',
      'desc',
      'en',
    )

    // Then: stocked (100%) sorts before empty (0%)
    expect(sorted[0]?.id).toBe('A') // 100% best → first in desc
    expect(sorted[1]?.id).toBe('B') // 0% worst → last in desc
  })
})

// Bug: docs/features/pantry/2026-11-30-bug-pantry-scroll-jumps-on-refetch.md
// Equal items used to keep the order they arrived in. In cloud mode that is
// the server's row order, which can change between two reads, so the pantry
// cards moved and the scroll position moved with them.
describe('sortItems - equal items', () => {
  // Three items, equal on every sort field: no stock, no dates, same target.
  // Two share a name, so the id must decide between them.
  const banana = makePantryItem({
    id: 'b-1',
    name: 'Banana',
    targetQuantity: 0,
    refillThreshold: 0,
  })
  const appleA = makePantryItem({
    id: 'a-2',
    name: 'Apple',
    targetQuantity: 0,
    refillThreshold: 0,
  })
  const appleB = makePantryItem({
    id: 'a-1',
    name: 'Apple',
    targetQuantity: 0,
    refillThreshold: 0,
  })
  const serverOrderOne = [banana, appleA, appleB]
  const serverOrderTwo = [appleB, banana, appleA]

  for (const sortBy of ['expiring', 'purchased', 'stock'] as const) {
    for (const direction of ['asc', 'desc'] as const) {
      it(`gives equal items one fixed order whatever order they arrive in (${sortBy}, ${direction})`, () => {
        // Given the same three equal items, read twice in two different orders
        // When both reads are sorted the same way
        const first = sortItems(
          serverOrderOne,
          new Map(),
          new Map(),
          new Map(),
          sortBy,
          direction,
          'en',
        )
        const second = sortItems(
          serverOrderTwo,
          new Map(),
          new Map(),
          new Map(),
          sortBy,
          direction,
          'en',
        )

        // Then both come out in one fixed order: by name, then by id
        expect(first.map((i) => i.id)).toEqual(['a-1', 'a-2', 'b-1'])
        expect(second.map((i) => i.id)).toEqual(['a-1', 'a-2', 'b-1'])
      })
    }
  }

  it('orders items with the same name by id when sorting by name', () => {
    // Given two items named the same, in both arrival orders
    for (const input of [
      [appleA, appleB],
      [appleB, appleA],
    ]) {
      // When sorted by name
      const sorted = sortItems(
        input,
        new Map(),
        new Map(),
        new Map(),
        'name',
        'asc',
        'en',
      )
      // Then the id decides
      expect(sorted.map((i) => i.id)).toEqual(['a-1', 'a-2'])
    }
  })

  it('keeps the chosen field first: a dated item still sorts before undated ones', () => {
    // Given Banana expires soon and the two apples have no date
    const expiryDates = new Map<string, Date | undefined>([
      ['b-1', new Date('2026-12-01')],
    ])

    // When sorted by expiring, soonest first
    const sorted = sortItems(
      serverOrderTwo,
      new Map(),
      expiryDates,
      new Map(),
      'expiring',
      'asc',
      'en',
    )

    // Then Banana is first, and the equal apples follow by id
    expect(sorted.map((i) => i.id)).toEqual(['b-1', 'a-1', 'a-2'])
  })
})

// The tie-break of equal items reads the SHOWN name in the app language,
// with its collator, like the name sort (catalog names, D.4).
describe('sortItems - equal items in a TW app', () => {
  // The EN mirror and code point order both put Milk (牛奶) first. Zhuyin puts
  // 米 (ㄇ) before 牛奶 (ㄋ).
  const milk = makePantryItem({
    id: 'a-milk',
    name: 'Milk',
    names: { en: 'Milk', tw: '牛奶' },
    targetQuantity: 0,
    refillThreshold: 0,
  })
  const rice = makePantryItem({
    id: 'b-rice',
    name: 'Rice',
    names: { en: 'Rice', tw: '米' },
    targetQuantity: 0,
    refillThreshold: 0,
  })

  for (const sortBy of ['expiring', 'purchased', 'stock'] as const) {
    it(`orders equal items by the TW name in Zhuyin order (${sortBy})`, () => {
      for (const input of [
        [milk, rice],
        [rice, milk],
      ]) {
        const sorted = sortItems(
          input,
          new Map(),
          new Map(),
          new Map(),
          sortBy,
          'asc',
          'tw',
        )
        expect(sorted.map((i) => i.id)).toEqual(['b-rice', 'a-milk'])
      }
    })
  }

  it('orders the same equal items by the EN name in an EN app', () => {
    const sorted = sortItems(
      [rice, milk],
      new Map(),
      new Map(),
      new Map(),
      'expiring',
      'asc',
      'en',
    )
    expect(sorted.map((i) => i.id)).toEqual(['a-milk', 'b-rice'])
  })
})

describe('sortItems by name in the app language (catalog names D.4)', () => {
  const row = (id: string, en: string, tw: string) =>
    makePantryItem({
      id,
      name: en,
      names: { en, tw },
      targetQuantity: 1,
      refillThreshold: 0,
    })

  it('sorts a TW list by the shown names in Zhuyin order', () => {
    // By the EN mirror: Eggs, Milk, Rice. By Zhuyin: 米 ㄇ, 牛奶 ㄋ, 雞蛋 ㄐ.
    const sorted = sortItems(
      [
        row('a', 'Eggs', '雞蛋'),
        row('b', 'Milk', '牛奶'),
        row('c', 'Rice', '米'),
      ],
      new Map(),
      new Map(),
      new Map(),
      'name',
      'asc',
      'tw',
    )
    expect(sorted.map((i) => i.id)).toEqual(['c', 'b', 'a'])
  })

  it('breaks a tie between equal shown names by id, in either input order', () => {
    const z = row('z', 'Milk', '牛奶')
    const a = row('a', 'milk', '牛奶')
    for (const input of [
      [z, a],
      [a, z],
    ]) {
      const sorted = sortItems(
        input,
        new Map(),
        new Map(),
        new Map(),
        'name',
        'asc',
        'tw',
      )
      expect(sorted.map((i) => i.id)).toEqual(['a', 'z'])
    }
  })
})
