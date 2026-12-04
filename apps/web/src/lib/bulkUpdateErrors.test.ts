import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { describe, expect, it } from 'vitest'
import {
  isNotStockedHereError,
  isUnitsDifferError,
  NOT_STOCKED_HERE,
  NotStockedHereError,
  UNITS_DIFFER,
  UnitsDifferError,
} from './bulkUpdateErrors'

function refusal(reason: string) {
  return new CombinedGraphQLErrors({
    errors: [
      { message: 'refused', extensions: { code: 'BAD_USER_INPUT', reason } },
    ],
  })
}

describe('bulk edit refusals', () => {
  it('reads the local error and the server reason the same way', () => {
    expect(isNotStockedHereError(new NotStockedHereError(['a']))).toBe(true)
    expect(isNotStockedHereError(refusal(NOT_STOCKED_HERE))).toBe(true)
    expect(isUnitsDifferError(new UnitsDifferError())).toBe(true)
    expect(isUnitsDifferError(refusal(UNITS_DIFFER))).toBe(true)
  })

  it('does not mix up the two refusals or a plain error', () => {
    expect(isNotStockedHereError(refusal(UNITS_DIFFER))).toBe(false)
    expect(isUnitsDifferError(new NotStockedHereError(['a']))).toBe(false)
    expect(isNotStockedHereError(new Error(NOT_STOCKED_HERE))).toBe(false)
  })

  it('names the items that are not stocked here', () => {
    const err = new NotStockedHereError(['a', 'b'])
    expect(err.itemIds).toEqual(['a', 'b'])
    expect(err.message).toBe('Not stocked at this location: a, b')
  })
})
