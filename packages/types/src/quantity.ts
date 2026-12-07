// The quantity rules that BOTH the web and the server need.
//
// Moved here from `apps/web/src/lib/quantityUtils.ts` in households H3b (task
// B.1), so that the server's checkout and cooking resolvers can use the same
// rules as the web. `quantityUtils.ts` re-exports these functions, so web code
// and web tests import them from the same place as before.
//
// This package has no test runner. The tests for these functions live in
// `apps/web/src/lib/quantityUtils.test.ts` and
// `apps/web/src/lib/quantityUtils.integration.test.ts`, and they run against
// this file through that re-export. The rules added for the MCP shopping
// feature (`getStockStatus`, moved here in its PR 1a, `isStockStale` and
// `shoppingNeedOf`) also have tests in `apps/server/src/lib/` (stockStatus,
// stockStale, shoppingNeed), which run in the server suite.
//
// (`buildCheckoutLogQuantities` also lived here, moved from
// `apps/web/src/lib/checkoutQuantities.ts`. No production code called it after
// task B.5, so it was deleted. The server's `checkout` computes the log total
// itself.)
//
// Nothing here may import from `apps/web` or `apps/server`.

// `isStockActive` is a value import from `./index`, which also re-exports this
// file. The cycle is safe: `shoppingNeedOf` reads it only when it is called,
// never while the modules load.
import { isStockActive, type StockConfigFields, type StockFields } from './index'

// Quantity helpers operate on the whole joined stock shape: the per-location
// state (StockFields, on ItemStock) plus the global configuration
// (StockConfigFields, on Item since v16). A joined PantryItem satisfies both.
type Stock = StockFields & StockConfigFields

export function decimalPlaces(n: number): number {
  const s = n.toString()
  const dot = s.indexOf('.')
  return dot === -1 ? 0 : s.length - dot - 1
}

export function roundToStep(value: number, step: number | undefined): number {
  if (step === undefined || step <= 0) return value
  const places = decimalPlaces(step)
  return Math.round(value * 10 ** places) / 10 ** places
}

export function getCurrentQuantity(item: Stock): number {
  if (
    item.targetUnit === 'measurement' &&
    item.measurementUnit &&
    item.amountPerPackage
  ) {
    // Tracking in measurement: convert packed to measurement and add unpacked (already in measurement)
    const packedInMeasurement = item.packedQuantity * item.amountPerPackage
    return packedInMeasurement + item.unpackedQuantity
  }
  // Tracking in packages (or simple mode): packed + unpacked (both in packages)
  return item.packedQuantity + item.unpackedQuantity
}

// The app's stock status for an amount on hand and a refill level:
// - `warning`: exactly at a refill level that is not 0;
// - `error`: below the refill level;
// - `ok`: anything else. So 0 on hand with refill 0 is `ok` (owner answer 17
//   of the MCP shopping brainstorming).
// Moved here unchanged from `apps/web/src/lib/quantityUtils.ts` (which
// re-exports it) in MCP shopping PR 1a, so the server can use it.
export function getStockStatus(
  quantity: number,
  refillThreshold: number,
): 'error' | 'warning' | 'ok' {
  if (refillThreshold > 0 && quantity === refillThreshold) return 'warning'
  if (quantity < refillThreshold) return 'error'
  return 'ok'
}

const DAY_MS = 86_400_000

// True when a stock amount needs a new check (MCP shopping design, rule M6):
// nobody checked it yet (`lastCheckedAt` is null or missing), or the last check
// is MORE than `days × 24 h` before `now`. Exactly `days × 24 h` old is still
// fresh. `days` may be a fraction: the MCP passes `freshWithinHours / 24`.
// The web label uses it as is; the MCP's `fresh` field is its negation.
export function isStockStale(
  lastCheckedAt: Date | null | undefined,
  days: number,
  now: Date,
): boolean {
  if (lastCheckedAt == null) return true
  return now.getTime() - lastCheckedAt.getTime() > days * DAY_MS
}

// The household setting "stock status stays fresh for N days" (MCP shopping
// design, rule M5): a whole number from 1 to 365, 1 by default. The server's
// `setStockFreshDays` refuses any other value; the cloud column defaults to 1.
export const STOCK_FRESH_DAYS_MIN = 1
export const STOCK_FRESH_DAYS_MAX = 365
export const STOCK_FRESH_DAYS_DEFAULT = 1

export type ShoppingNeed = 'below_refill' | 'at_refill'

// Is this stock row something to buy? (MCP shopping design, rule M11.) Only an
// item active here can be a need. Then the app's stock status of the current
// amount decides: `error` is `below_refill`, `warning` is `at_refill`, `ok` is
// no need (`null`). So 0 on hand with refill 0 is no need: the refill level is
// not reached (owner answer 17). The amount goes through `getCurrentQuantity`,
// so an item tracked in measurement compares grams (or ml) with its refill
// level, not packs.
export function shoppingNeedOf(row: Stock): ShoppingNeed | null {
  if (!isStockActive(row)) return null
  const status = getStockStatus(getCurrentQuantity(row), row.refillThreshold)
  if (status === 'error') return 'below_refill'
  if (status === 'warning') return 'at_refill'
  return null
}

/**
 * Returns the total quantity in package units, regardless of targetUnit.
 * For dual-unit items, unpacked measurement quantity is converted to fractional packs.
 */
// Takes the three fields it actually reads rather than a whole Stock, because
// `amountPerPackage` is global (on the Item) since v16: a caller holding only
// an ItemStock row has to supply it separately.
export function getPackedTotal(
  item: Pick<Stock, 'packedQuantity' | 'unpackedQuantity'> &
    Partial<Pick<Stock, 'amountPerPackage'>>,
): number {
  if (item.amountPerPackage && item.amountPerPackage > 0) {
    return item.packedQuantity + item.unpackedQuantity / item.amountPerPackage
  }
  return item.packedQuantity + item.unpackedQuantity
}

export function consumeItem(item: Stock, amount: number): void {
  if (
    item.targetUnit === 'measurement' &&
    item.measurementUnit &&
    item.amountPerPackage
  ) {
    // Tracking in measurement: amount and unpacked are both in measurement units
    if (item.unpackedQuantity >= amount) {
      item.unpackedQuantity = roundToStep(
        item.unpackedQuantity - amount,
        item.consumeAmount,
      )
    } else {
      // Need to break into packed
      const remaining = amount - item.unpackedQuantity
      item.unpackedQuantity = 0

      const packagesToOpen = Math.ceil(remaining / item.amountPerPackage)
      item.packedQuantity -= packagesToOpen

      // Calculate leftover from opened packages (in measurement units)
      item.unpackedQuantity = roundToStep(
        packagesToOpen * item.amountPerPackage - remaining,
        item.consumeAmount,
      )

      // Prevent negative quantities
      if (item.packedQuantity < 0) {
        item.packedQuantity = 0
        item.unpackedQuantity = 0
      }
    }
  } else {
    // Tracking in packages (or simple mode): amount and unpacked are both in packages
    if (item.unpackedQuantity >= amount) {
      item.unpackedQuantity = roundToStep(
        item.unpackedQuantity - amount,
        item.consumeAmount,
      )
    } else {
      // Need to open packages - open minimum needed
      if (item.packedQuantity > 0) {
        const remaining = amount - item.unpackedQuantity
        const packagesToOpen = Math.ceil(remaining) // In package mode, each package = 1 unit

        if (packagesToOpen <= item.packedQuantity) {
          item.packedQuantity -= packagesToOpen
          item.unpackedQuantity = roundToStep(
            item.unpackedQuantity + packagesToOpen - amount,
            item.consumeAmount,
          )
        } else {
          // Not enough packages - consume everything
          item.packedQuantity = 0
          item.unpackedQuantity = 0
        }
      } else {
        // No packages left, consume what's available
        item.unpackedQuantity = 0
      }
    }
  }

  // Clear expiration date when quantity reaches 0
  if (getCurrentQuantity(item) === 0) {
    delete item.dueDate
  }
}
