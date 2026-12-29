import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { describe, expect, it } from 'vitest'
import {
  isStockChangedError,
  MOVE_REASONS,
  MoveStockError,
  moveDatePreview,
} from './moveStock'

const JAN_5 = new Date('2027-01-05T00:00:00Z')
const MAR_1 = new Date('2027-03-01T00:00:00Z')
const DAY = 24 * 60 * 60 * 1000

describe('moveDatePreview', () => {
  it('shows nothing for an item with no expiry', () => {
    expect(
      moveDatePreview({
        mode: 'disabled',
        targetHolds: true,
        targetDate: JAN_5,
        movedDate: MAR_1,
      }),
    ).toEqual({ kind: 'none' })
  })

  it('asks in date mode when the target holds another date, with each result', () => {
    const preview = moveDatePreview({
      mode: 'date',
      targetHolds: true,
      targetDate: MAR_1,
      movedDate: JAN_5,
    })
    expect(preview).toEqual({
      kind: 'ask',
      expiries: { EARLIEST: JAN_5, TARGET: MAR_1, MOVED: JAN_5 },
    })
  })

  it('does not ask when the target holds nothing: the moved date wins', () => {
    expect(
      moveDatePreview({
        mode: 'date',
        targetHolds: false,
        targetDate: MAR_1,
        movedDate: JAN_5,
      }),
    ).toEqual({ kind: 'result', expiry: JAN_5 })
  })

  it('does not ask when the two dates are the same', () => {
    expect(
      moveDatePreview({
        mode: 'date',
        targetHolds: true,
        targetDate: new Date(JAN_5),
        movedDate: JAN_5,
      }),
    ).toEqual({ kind: 'result', expiry: JAN_5 })
  })

  it('shows expiry dates, not purchase dates, in days from purchase mode', () => {
    const preview = moveDatePreview({
      mode: 'days from purchase',
      estimatedDueDays: 10,
      targetHolds: true,
      targetDate: MAR_1,
      movedDate: JAN_5,
    })
    expect(preview).toEqual({
      kind: 'ask',
      expiries: {
        EARLIEST: new Date(JAN_5.getTime() + 10 * DAY),
        TARGET: new Date(MAR_1.getTime() + 10 * DAY),
        MOVED: new Date(JAN_5.getTime() + 10 * DAY),
      },
    })
  })

  it('a missing date counts as later: "Keep the earliest" keeps the one date', () => {
    const preview = moveDatePreview({
      mode: 'date',
      targetHolds: true,
      targetDate: null,
      movedDate: JAN_5,
    })
    expect(preview).toEqual({
      kind: 'ask',
      expiries: { EARLIEST: JAN_5, TARGET: null, MOVED: JAN_5 },
    })
  })
})

describe('isStockChangedError', () => {
  it('reads a local refusal', () => {
    expect(
      isStockChangedError(new MoveStockError(MOVE_REASONS.STOCK_CHANGED, 'x')),
    ).toBe(true)
    expect(
      isStockChangedError(
        new MoveStockError(MOVE_REASONS.NOT_ENOUGH_STOCK, 'x'),
      ),
    ).toBe(false)
  })

  it('reads a cloud refusal by its reason', () => {
    const err = new CombinedGraphQLErrors({
      errors: [
        {
          message: 'x',
          extensions: { code: 'BAD_USER_INPUT', reason: 'STOCK_CHANGED' },
        },
      ],
    })
    expect(isStockChangedError(err)).toBe(true)
    expect(isStockChangedError(new Error('network'))).toBe(false)
  })
})
