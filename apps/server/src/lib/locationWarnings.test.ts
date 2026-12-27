// Behaviour tests for `isExpiringSoon` and `locationWarningCounts` in
// `@p1i/types` (`packages/types/src/quantity.ts`), sub-locations plan PR S2,
// task S2.1 (design 4.7). `packages/types` has no test runner of its own, so
// these tests live here and run in the server suite.
import {
  isExpiringSoon,
  locationWarningCounts,
  type LocationWarningSwitches,
  type WarningItem,
  type WarningStockRow,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'

const DAY_MS = 86_400_000
const now = new Date('2026-12-25T12:00:00.000Z')
const daysFromNow = (days: number) => new Date(now.getTime() + days * DAY_MS)

describe('isExpiringSoon (the rule ItemCard shows)', () => {
  it('is true exactly at the threshold (<=, the same as ItemCard)', () => {
    expect(isExpiringSoon(daysFromNow(3), 3, now)).toBe(true)
  })

  it('is false one day after the threshold', () => {
    expect(isExpiringSoon(daysFromNow(4), 3, now)).toBe(false)
  })

  it('rounds a part of a day up, like ItemCard (Math.ceil)', () => {
    // 3.5 days away rounds up to 4, so a threshold of 3 is not reached.
    expect(isExpiringSoon(daysFromNow(3.5), 3, now)).toBe(false)
    expect(isExpiringSoon(daysFromNow(2.5), 3, now)).toBe(true)
  })

  it('is true for a date in the past', () => {
    expect(isExpiringSoon(daysFromNow(-2), 0, now)).toBe(true)
  })

  it('is false with no date or no threshold', () => {
    expect(isExpiringSoon(null, 3, now)).toBe(false)
    expect(isExpiringSoon(undefined, 3, now)).toBe(false)
    expect(isExpiringSoon(daysFromNow(1), null, now)).toBe(false)
    expect(isExpiringSoon(daysFromNow(1), undefined, now)).toBe(false)
  })
})

const ALL_ON: LocationWarningSwitches = {
  warnExpiring: true,
  warnNotChecked: true,
  notCheckedDays: 180,
  warnLowStock: true,
}

function item(id: string, extra: Partial<WarningItem> = {}): WarningItem {
  return { id, targetUnit: 'package', ...extra }
}

function stock(itemId: string, extra: Partial<WarningStockRow> = {}): WarningStockRow {
  return {
    itemId,
    targetQuantity: 4,
    refillThreshold: 2,
    packedQuantity: 4,
    unpackedQuantity: 0,
    isActive: true,
    dueDate: null,
    lastCheckedAt: daysFromNow(-1),
    ...extra,
  }
}

describe('locationWarningCounts', () => {
  it('counts nothing for a fine row', () => {
    expect(locationWarningCounts([stock('a')], [item('a')], ALL_ON, now)).toEqual({
      expiring: 0,
      notChecked: 0,
      low: 0,
    })
  })

  it('low: below the refill level counts, exactly at it does not', () => {
    const rows = [
      stock('below', { packedQuantity: 1 }),
      stock('at', { packedQuantity: 2 }),
      stock('above', { packedQuantity: 3 }),
    ]
    const items = [item('below'), item('at'), item('above')]
    expect(locationWarningCounts(rows, items, ALL_ON, now).low).toBe(1)
  })

  it('low: a measurement item compares the measured amount with its refill level', () => {
    // 1 pack of 500 g + 100 g = 600 g, refill 700 g: low.
    const rows = [stock('rice', { packedQuantity: 1, unpackedQuantity: 100, refillThreshold: 700 })]
    const items = [item('rice', { targetUnit: 'measurement', measurementUnit: 'g', amountPerPackage: 500 })]
    expect(locationWarningCounts(rows, items, ALL_ON, now).low).toBe(1)
  })

  it('not checked: never checked, or older than the days, counts; exactly the days does not', () => {
    const rows = [
      stock('never', { lastCheckedAt: null }),
      stock('old', { lastCheckedAt: daysFromNow(-181) }),
      stock('edge', { lastCheckedAt: daysFromNow(-180) }),
      stock('fresh', { lastCheckedAt: daysFromNow(-10) }),
    ]
    const items = [item('never'), item('old'), item('edge'), item('fresh')]
    expect(locationWarningCounts(rows, items, ALL_ON, now).notChecked).toBe(2)
    // The location's own number of days is used: with 11 days only "fresh"
    // (10 days old) is still fine.
    expect(
      locationWarningCounts(rows, items, { ...ALL_ON, notCheckedDays: 11 }, now).notChecked,
    ).toBe(3)
  })

  it('expiring: a dated item inside its threshold counts', () => {
    const rows = [
      stock('soon', { dueDate: daysFromNow(2) }),
      stock('later', { dueDate: daysFromNow(30) }),
    ]
    const items = [
      item('soon', { expirationMode: 'date', expirationThreshold: 3 }),
      item('later', { expirationMode: 'date', expirationThreshold: 3 }),
    ]
    expect(locationWarningCounts(rows, items, ALL_ON, now).expiring).toBe(1)
  })

  it('expiring: a "days from purchase" item uses the last purchase date', () => {
    const rows = [stock('bread'), stock('jam')]
    const items = [
      item('bread', { expirationMode: 'days from purchase', estimatedDueDays: 5, expirationThreshold: 2 }),
      item('jam', { expirationMode: 'days from purchase', estimatedDueDays: 5, expirationThreshold: 2 }),
    ]
    const purchases = new Map([
      // Bought 4 days ago: expires in 1 day, inside the threshold of 2.
      ['bread', daysFromNow(-4)],
      // Bought today: expires in 5 days.
      ['jam', now],
    ])
    expect(locationWarningCounts(rows, items, ALL_ON, now, purchases).expiring).toBe(1)
    // With no purchase date there is no expiry date, so nothing counts.
    expect(locationWarningCounts(rows, items, ALL_ON, now).expiring).toBe(0)
  })

  it('expiring: an empty row, a non-consumable item and a disabled mode never count', () => {
    const rows = [
      stock('empty', { packedQuantity: 0, dueDate: daysFromNow(1) }),
      stock('cup', { dueDate: daysFromNow(1) }),
      stock('off', { dueDate: daysFromNow(1) }),
    ]
    const items = [
      item('empty', { expirationMode: 'date', expirationThreshold: 3 }),
      item('cup', { expirationMode: 'date', expirationThreshold: 3, consumable: false }),
      item('off', { expirationMode: 'disabled', expirationThreshold: 3 }),
    ]
    expect(locationWarningCounts(rows, items, ALL_ON, now).expiring).toBe(0)
  })

  it('a switch that is off counts nothing', () => {
    const rows = [stock('a', { packedQuantity: 1, lastCheckedAt: null, dueDate: daysFromNow(1) })]
    const items = [item('a', { expirationMode: 'date', expirationThreshold: 3 })]
    expect(locationWarningCounts(rows, items, ALL_ON, now)).toEqual({ expiring: 1, notChecked: 1, low: 1 })
    expect(
      locationWarningCounts(
        rows,
        items,
        { warnExpiring: false, warnNotChecked: false, notCheckedDays: 180, warnLowStock: false },
        now,
      ),
    ).toEqual({ expiring: 0, notChecked: 0, low: 0 })
  })

  it('an inactive row, or a row whose item is missing, counts nothing', () => {
    const rows = [
      stock('inactive', { isActive: false, packedQuantity: 1, lastCheckedAt: null }),
      stock('gone', { packedQuantity: 1, lastCheckedAt: null }),
    ]
    expect(locationWarningCounts(rows, [item('inactive')], ALL_ON, now)).toEqual({
      expiring: 0,
      notChecked: 0,
      low: 0,
    })
  })
})

// Interchangeable groups plan PR G2, task G2.3 (design 2026-12-26, 2.4): a
// group below its refill level at the location adds one to `low`, when the
// low-stock switch is on. The members' own refill levels are 0 here (the
// group holds the target), so only the group can count.
describe('locationWarningCounts with interchangeable groups', () => {
  const greens = (refillThreshold = 4, isActive = true) => ({
    members: [
      { itemId: 'napa', countsAs: 4 },
      { itemId: 'spinach', countsAs: 0.004 },
    ],
    groupStock: { isActive, targetQuantity: 8, refillThreshold },
  })
  const items = [item('napa'), item('spinach', { targetUnit: 'measurement', measurementUnit: 'g', amountPerPackage: 250 })]
  // 0.5 顆 napa (NOT active here: it still counts) = 2 份, 250 g spinach = 1 份: 3 份.
  const rows = [
    stock('napa', { packedQuantity: 0.5, refillThreshold: 0, targetQuantity: 0, isActive: false, lastCheckedAt: now }),
    stock('spinach', { packedQuantity: 1, refillThreshold: 0, targetQuantity: 0, lastCheckedAt: now }),
  ]

  it('a low group counts once', () => {
    expect(locationWarningCounts(rows, items, ALL_ON, now, undefined, [greens()]).low).toBe(1)
  })

  it('a group exactly at its refill level does not count', () => {
    expect(locationWarningCounts(rows, items, ALL_ON, now, undefined, [greens(3)]).low).toBe(0)
  })

  it('counts nothing with the low-stock switch off, an inactive group row, or no group row', () => {
    const off = { ...ALL_ON, warnLowStock: false }
    expect(locationWarningCounts(rows, items, off, now, undefined, [greens()]).low).toBe(0)
    expect(locationWarningCounts(rows, items, ALL_ON, now, undefined, [greens(4, false)]).low).toBe(0)
    expect(locationWarningCounts(rows, items, ALL_ON, now, undefined, [{ ...greens(), groupStock: null }]).low).toBe(0)
  })

  it('a member whose item is missing adds nothing to the group amount', () => {
    // Without napa's item, the group has 1 份: still low, so still one.
    expect(locationWarningCounts(rows, [items[1]!], ALL_ON, now, undefined, [greens(2)]).low).toBe(1)
    // With napa, 3 份 is above the refill level 2.
    expect(locationWarningCounts(rows, items, ALL_ON, now, undefined, [greens(2)]).low).toBe(0)
  })
})
