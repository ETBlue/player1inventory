// The expiry date rules that BOTH the web and the server need.
//
// Moved here unchanged from `apps/web/src/lib/expiration.ts` (which
// re-exports them) in sub-locations plan PR S2, task S2.1, so the server's
// `locationWarnings` query computes the same expiry date as the item card.
// The tests stay in `apps/web/src/lib/expiration.test.ts` and run against this
// file through that re-export. `packages/types` has no test runner.
//
// Nothing here may import from `apps/web` or `apps/server`.

import type { ExpirationMode, StockConfigFields, StockFields } from './index'

export function inferExpirationMode(
  item: Pick<StockFields & StockConfigFields, 'expirationMode' | 'dueDate' | 'estimatedDueDays'>,
): ExpirationMode {
  return (
    item.expirationMode ??
    (item.estimatedDueDays != null ? 'days from purchase' : item.dueDate ? 'date' : 'disabled')
  )
}

export function computeExpiryDate(
  item: Pick<StockFields & StockConfigFields, 'expirationMode' | 'dueDate' | 'estimatedDueDays'>,
  lastPurchaseDate?: Date,
): Date | undefined {
  const mode = inferExpirationMode(item)
  if (mode === 'disabled') return undefined
  if (mode === 'date') return item.dueDate
  // 'days from purchase'
  if (!lastPurchaseDate || !item.estimatedDueDays) return undefined
  return new Date(lastPurchaseDate.getTime() + item.estimatedDueDays * 24 * 60 * 60 * 1000)
}
