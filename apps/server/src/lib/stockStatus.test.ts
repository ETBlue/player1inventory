// Behaviour tests for `getStockStatus` in `@p1i/types`
// (`packages/types/src/quantity.ts`).
//
// It turns an amount on hand and a refill level into the app's stock status:
// `error` (below the refill level), `warning` (exactly at a refill level that
// is not 0) or `ok`. The MCP's shopping need (`shoppingNeedOf`) is built on
// it. `packages/types` has no test runner of its own, so these tests live here
// and run in `pnpm test` (the server suite). The web tests in
// `apps/web/src/lib/quantityUtils.test.ts` run against the same code through
// the web re-export.
import { getStockStatus } from '@p1i/types'
import { describe, expect, it } from 'vitest'

describe('getStockStatus', () => {
  it('is error when the amount is below the refill level', () => {
    expect(getStockStatus(1, 3)).toBe('error')
  })

  it('is error when nothing is on hand and the refill level is not 0', () => {
    expect(getStockStatus(0, 1)).toBe('error')
  })

  it('is warning when the amount is exactly at a refill level above 0', () => {
    expect(getStockStatus(3, 3)).toBe('warning')
  })

  it('is ok when the refill level is 0 and nothing is on hand (owner answer 17)', () => {
    expect(getStockStatus(0, 0)).toBe('ok')
  })

  it('is ok when the amount is above the refill level', () => {
    expect(getStockStatus(5, 3)).toBe('ok')
  })

  it('compares fractions: 0.5 is below 1, 1.5 at 1.5 is warning', () => {
    expect(getStockStatus(0.5, 1)).toBe('error')
    expect(getStockStatus(1.5, 1.5)).toBe('warning')
  })
})
