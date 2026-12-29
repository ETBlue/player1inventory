// Behaviour tests for the move stock rules in `@p1i/types`
// (`packages/types/src/moveStock.ts`; move stock design 2026-12-28, 2.3 and
// 3.2). `packages/types` has no test runner of its own, so these tests live
// here and run in the server suite. The web (plan PR M2) uses the same
// functions for local mode and for the dialog preview.
import {
  MOVE_LOG_KEY,
  moveNeedsDateChoice,
  movedStockDate,
  newestPurchaseDate,
  purchaseDateOfLog,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'

const JAN = new Date('2027-01-01T00:00:00.000Z')
const FEB = new Date('2027-02-01T00:00:00.000Z')
const MAR = new Date('2027-03-01T00:00:00.000Z')

describe('purchaseDateOfLog', () => {
  it('is the occurredAt of a row that added stock', () => {
    expect(purchaseDateOfLog({ delta: 2, occurredAt: FEB, logKey: 'purchase', logParams: null })).toEqual(FEB)
  })

  it('is the occurredAt of an old row with no logKey', () => {
    expect(purchaseDateOfLog({ delta: 1, occurredAt: FEB })).toEqual(FEB)
  })

  it('is null for a row that lowered or kept the amount', () => {
    expect(purchaseDateOfLog({ delta: -1, occurredAt: FEB, logKey: 'cooking' })).toBeNull()
    expect(purchaseDateOfLog({ delta: 0, occurredAt: FEB, logKey: 'stockCount' })).toBeNull()
  })

  it('is the carried purchase date of a move into a place, not the move time', () => {
    const log = { delta: 2, occurredAt: MAR, logKey: MOVE_LOG_KEY, logParams: { purchasedAt: JAN.toISOString() } }
    expect(purchaseDateOfLog(log)).toEqual(JAN)
  })

  it('is null for a move into a place with no carried date', () => {
    expect(purchaseDateOfLog({ delta: 2, occurredAt: MAR, logKey: MOVE_LOG_KEY, logParams: {} })).toBeNull()
    expect(purchaseDateOfLog({ delta: 2, occurredAt: MAR, logKey: MOVE_LOG_KEY, logParams: null })).toBeNull()
  })

  it('is null for a move out of a place', () => {
    const log = { delta: -2, occurredAt: MAR, logKey: MOVE_LOG_KEY, logParams: { toLocationId: 'b' } }
    expect(purchaseDateOfLog(log)).toBeNull()
  })
})

describe('newestPurchaseDate', () => {
  it('is null when no row added stock', () => {
    expect(newestPurchaseDate([])).toBeNull()
    expect(newestPurchaseDate([{ delta: -1, occurredAt: FEB }])).toBeNull()
  })

  it('takes the newest row by occurredAt, and gives its purchase date', () => {
    // The move happened in March and carries January. It is the newest row,
    // so the answer is January, even though a February checkout is "later".
    const logs = [
      { delta: 1, occurredAt: FEB, logKey: 'purchase' },
      { delta: 2, occurredAt: MAR, logKey: MOVE_LOG_KEY, logParams: { purchasedAt: JAN.toISOString() } },
    ]
    expect(newestPurchaseDate(logs)).toEqual(JAN)
  })

  it('takes a checkout that came after the move', () => {
    const logs = [
      { delta: 2, occurredAt: FEB, logKey: MOVE_LOG_KEY, logParams: { purchasedAt: JAN.toISOString() } },
      { delta: 1, occurredAt: MAR, logKey: 'purchase' },
    ]
    expect(newestPurchaseDate(logs)).toEqual(MAR)
  })

  it('skips a move with no carried date and looks at older rows', () => {
    const logs = [
      { delta: 1, occurredAt: JAN, logKey: 'purchase' },
      { delta: 2, occurredAt: MAR, logKey: MOVE_LOG_KEY, logParams: {} },
    ]
    expect(newestPurchaseDate(logs)).toEqual(JAN)
  })
})

describe('movedStockDate', () => {
  it('gives the moved date when the target holds nothing, whatever the choice', () => {
    for (const choice of ['EARLIEST', 'TARGET', 'MOVED'] as const) {
      expect(movedStockDate({ targetHolds: false, targetDate: JAN, movedDate: FEB, choice })).toEqual(FEB)
    }
    expect(movedStockDate({ targetHolds: false, targetDate: JAN, movedDate: null, choice: 'TARGET' })).toBeNull()
  })

  it('keeps the earliest by default', () => {
    expect(movedStockDate({ targetHolds: true, targetDate: FEB, movedDate: JAN })).toEqual(JAN)
    expect(movedStockDate({ targetHolds: true, targetDate: JAN, movedDate: FEB })).toEqual(JAN)
  })

  it('counts a missing date as later than any date', () => {
    expect(movedStockDate({ targetHolds: true, targetDate: null, movedDate: FEB, choice: 'EARLIEST' })).toEqual(FEB)
    expect(movedStockDate({ targetHolds: true, targetDate: FEB, movedDate: null, choice: 'EARLIEST' })).toEqual(FEB)
    expect(movedStockDate({ targetHolds: true, targetDate: null, movedDate: null, choice: 'EARLIEST' })).toBeNull()
  })

  it("keeps the target's date or uses the moved date when asked", () => {
    expect(movedStockDate({ targetHolds: true, targetDate: JAN, movedDate: FEB, choice: 'TARGET' })).toEqual(JAN)
    expect(movedStockDate({ targetHolds: true, targetDate: JAN, movedDate: FEB, choice: 'MOVED' })).toEqual(FEB)
    expect(movedStockDate({ targetHolds: true, targetDate: JAN, movedDate: null, choice: 'MOVED' })).toBeNull()
  })
})

describe('moveNeedsDateChoice', () => {
  it('asks only when the target holds stock and the dates differ', () => {
    expect(moveNeedsDateChoice({ targetHolds: true, targetDate: JAN, movedDate: FEB })).toBe(true)
    expect(moveNeedsDateChoice({ targetHolds: true, targetDate: null, movedDate: FEB })).toBe(true)
    expect(moveNeedsDateChoice({ targetHolds: true, targetDate: JAN, movedDate: new Date(JAN) })).toBe(false)
    expect(moveNeedsDateChoice({ targetHolds: true, targetDate: null, movedDate: null })).toBe(false)
    expect(moveNeedsDateChoice({ targetHolds: false, targetDate: JAN, movedDate: FEB })).toBe(false)
  })
})
