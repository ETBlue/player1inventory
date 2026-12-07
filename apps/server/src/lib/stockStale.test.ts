// Behaviour tests for `isStockStale` in `@p1i/types`
// (`packages/types/src/quantity.ts`), design rule M6.
//
// A stock amount is stale when nobody has checked it (`lastCheckedAt` is null
// or missing), or when the last check is MORE than `days × 24 h` before `now`.
// Exactly `days × 24 h` old is still fresh. `days` may be a fraction: the MCP
// passes `freshWithinHours / 24`. `packages/types` has no test runner of its
// own, so these tests live here and run in `pnpm test` (the server suite).
import { isStockStale } from '@p1i/types'
import { describe, expect, it } from 'vitest'

const DAY_MS = 86_400_000
const now = new Date('2026-12-06T12:00:00.000Z')

describe('isStockStale', () => {
  it('is stale when the stock was never checked (null)', () => {
    expect(isStockStale(null, 7, now)).toBe(true)
  })

  it('is stale when the stock was never checked (undefined)', () => {
    expect(isStockStale(undefined, 7, now)).toBe(true)
  })

  it('is not stale when the check is exactly days × 24 h old', () => {
    const lastCheckedAt = new Date(now.getTime() - 7 * DAY_MS)
    expect(isStockStale(lastCheckedAt, 7, now)).toBe(false)
  })

  it('is stale when the check is 1 ms older than days × 24 h', () => {
    const lastCheckedAt = new Date(now.getTime() - 7 * DAY_MS - 1)
    expect(isStockStale(lastCheckedAt, 7, now)).toBe(true)
  })

  it('takes a fraction of a day: 0.5 days is 12 hours', () => {
    const twelveHours = new Date(now.getTime() - 12 * 60 * 60 * 1000)
    const thirteenHours = new Date(now.getTime() - 13 * 60 * 60 * 1000)
    expect(isStockStale(twelveHours, 0.5, now)).toBe(false)
    expect(isStockStale(thirteenHours, 0.5, now)).toBe(true)
  })
})
