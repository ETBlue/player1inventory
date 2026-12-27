// Behaviour tests for the interchangeable group rules in `@p1i/types`
// (`packages/types/src/itemGroups.ts`; design 2026-12-26, 2.3 and 3.1; plan
// PR G1a, task G1a.2). `packages/types` has no test runner of its own, so
// these tests live here and run in the server suite (plan decision P5).
//
// The running example (design 1.2): the group 葉菜 has 大白菜 (counts as 4),
// 高麗菜 (4) and 菠菜 (tracked in grams, 250 g = 1 份, so 0.004). At House:
// 0.5 顆 大白菜, 1 顆 高麗菜, 0 g 菠菜 = 6 份. The SAME members are stocked at
// Car with other amounts, so a sum over every location goes red.
import {
  convertCountsAs,
  countsAsFromPair,
  type ItemGroupStockRow,
  itemGroupAmountOf,
  itemGroupShoppingNeedOf,
  itemGroupStatusOf,
  type StockConfigFields,
  type StockFields,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'

type Row = StockFields & StockConfigFields & { itemId: string; locationId: string }

function stock(itemId: string, locationId: string, overrides: Partial<Row> = {}): Row {
  return {
    itemId,
    locationId,
    isActive: true,
    targetQuantity: 0,
    refillThreshold: 0,
    packedQuantity: 0,
    unpackedQuantity: 0,
    targetUnit: 'package',
    consumeAmount: 1,
    ...overrides,
  }
}

const members = [
  { itemId: 'napa', countsAs: 4 },
  { itemId: 'cabbage', countsAs: 4 },
  { itemId: 'spinach', countsAs: 0.004 },
]

const rows: Row[] = [
  stock('napa', 'house', { unpackedQuantity: 0.5 }),
  stock('cabbage', 'house', { packedQuantity: 1 }),
  stock('spinach', 'house', { targetUnit: 'measurement', measurementUnit: 'g', amountPerPackage: 250 }),
  // Car: the same members, other amounts. Never part of House's amount.
  stock('napa', 'car', { packedQuantity: 1 }),
  stock('cabbage', 'car', { packedQuantity: 3 }),
  stock('spinach', 'car', { targetUnit: 'measurement', measurementUnit: 'g', amountPerPackage: 250, unpackedQuantity: 500 }),
]

function groupRow(overrides: Partial<ItemGroupStockRow> = {}): ItemGroupStockRow {
  return { isActive: true, targetQuantity: 8, refillThreshold: 4, ...overrides }
}

describe('itemGroupAmountOf', () => {
  it('sums current quantity × counts as over the members at ONE location', () => {
    // Given the running example; When House is read; Then 0.5×4 + 1×4 + 0 = 6
    expect(itemGroupAmountOf(members, rows, 'house')).toBe(6)
  })

  it("never counts another location's rows", () => {
    // Car: 1×4 + 3×4 + 500 g × 0.004 = 18
    expect(itemGroupAmountOf(members, rows, 'car')).toBe(18)
  })

  it('reads a gram-tracked member in grams, through counts as', () => {
    const spinachOnly = [stock('spinach', 'house', { targetUnit: 'measurement', measurementUnit: 'g', amountPerPackage: 250, packedQuantity: 1, unpackedQuantity: 250 })]
    // 1 pack of 250 g + 250 g opened = 500 g = 2 份
    expect(itemGroupAmountOf(members, spinachOnly, 'house')).toBe(2)
  })

  it('still counts a member that is not active at the location (design 3.1)', () => {
    const inactive = [stock('cabbage', 'house', { isActive: false, packedQuantity: 2 })]
    expect(itemGroupAmountOf(members, inactive, 'house')).toBe(8)
  })

  it('is 0 for a member not stocked at the location', () => {
    expect(itemGroupAmountOf(members, [], 'house')).toBe(0)
  })

  it("ignores a stock row of an item that is not a member", () => {
    const other = [stock('carrot', 'house', { packedQuantity: 5 })]
    expect(itemGroupAmountOf(members, other, 'house')).toBe(0)
  })
})

describe('itemGroupStatusOf', () => {
  it('uses getStockStatus with the group refill level', () => {
    expect(itemGroupStatusOf(6, groupRow())).toBe('ok')
    expect(itemGroupStatusOf(4, groupRow())).toBe('warning')
    expect(itemGroupStatusOf(3, groupRow())).toBe('error')
  })

  it('is null (no target) when the location has no group row', () => {
    expect(itemGroupStatusOf(0, null)).toBeNull()
    expect(itemGroupStatusOf(0, undefined)).toBeNull()
  })

  it('is null when the group row is not active', () => {
    expect(itemGroupStatusOf(0, groupRow({ isActive: false }))).toBeNull()
  })

  it('is null when the target is 0', () => {
    expect(itemGroupStatusOf(0, groupRow({ targetQuantity: 0, refillThreshold: 0 }))).toBeNull()
  })

  it('is ok with refill 0, even with nothing on hand (owner answer 17)', () => {
    expect(itemGroupStatusOf(0, groupRow({ refillThreshold: 0 }))).toBe('ok')
  })
})

describe('itemGroupShoppingNeedOf', () => {
  it('is below_refill, at_refill or null like shoppingNeedOf', () => {
    expect(itemGroupShoppingNeedOf(3, groupRow())).toBe('below_refill')
    expect(itemGroupShoppingNeedOf(4, groupRow())).toBe('at_refill')
    expect(itemGroupShoppingNeedOf(6, groupRow())).toBeNull()
  })

  it('counts the amount in the cart (design 4.4)', () => {
    // 3 on hand + 4 in the cart = 7, above the refill level 4
    expect(itemGroupShoppingNeedOf(3, groupRow(), 4)).toBeNull()
    expect(itemGroupShoppingNeedOf(2, groupRow(), 1)).toBe('below_refill')
  })

  it('is null with no group row or an inactive one', () => {
    expect(itemGroupShoppingNeedOf(0, null)).toBeNull()
    expect(itemGroupShoppingNeedOf(0, groupRow({ isActive: false }))).toBeNull()
  })
})

describe('countsAsFromPair', () => {
  it('turns "[250] g = [1] 份" into 0.004 per gram', () => {
    expect(countsAsFromPair(250, 1)).toBe(0.004)
  })

  it('turns "1 顆 = 4 份" into 4', () => {
    expect(countsAsFromPair(1, 4)).toBe(4)
  })

  it('is null for a zero, negative or missing side', () => {
    expect(countsAsFromPair(0, 1)).toBeNull()
    expect(countsAsFromPair(1, 0)).toBeNull()
    expect(countsAsFromPair(-1, 1)).toBeNull()
    expect(countsAsFromPair(Number.NaN, 1)).toBeNull()
  })
})

describe('convertCountsAs', () => {
  it('divides by the factor: 1 顆 = 4 份, tracked again in grams at 500 g per 顆', () => {
    // one old unit (顆) is 500 new units (g): 4 份 per 顆 = 0.008 份 per g
    expect(convertCountsAs(4, 500)).toBe(0.008)
  })

  it('goes back the other way with the inverse factor', () => {
    expect(convertCountsAs(0.008, 1 / 500)).toBe(4)
  })

  it('keeps the value for a factor that is not positive', () => {
    expect(convertCountsAs(4, 0)).toBe(4)
  })
})
