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
import { computeExpiryDate } from './expiration'
import { isConsumable, isStockActive, type StockConfigFields, type StockFields } from './index'
// The same kind of cycle: `itemGroups.ts` imports `getCurrentQuantity` from
// here, and `locationWarningCounts` calls the group rules only when it runs.
import {
  itemGroupAmountOf,
  type ItemGroupMemberRef,
  type ItemGroupStockRow,
  itemGroupStatusOf,
} from './itemGroups'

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

// True when an expiry date is close enough for the item's warning: the whole
// days left (rounded UP, so 2.5 days is 3) are at most `expirationThreshold`.
// A date in the past is always soon. No date or no threshold: false.
// The same rule the item card shows (`ItemCard.tsx`), moved here in
// sub-locations plan PR S2 (task S2.1) so the server's `locationWarnings` can
// count it.
export function isExpiringSoon(
  dueDate: Date | null | undefined,
  expirationThreshold: number | null | undefined,
  now: Date,
): boolean {
  if (dueDate == null || expirationThreshold == null) return false
  const daysLeft = Math.ceil((dueDate.getTime() - now.getTime()) / DAY_MS)
  return daysLeft <= expirationThreshold
}

// ── THE LOCATION WARNINGS (sub-locations design 4.7) ──

// The "Not checked" days of a location (Q65): a whole number from 1 to 365,
// 180 by default (the column default, sub-locations PR S1).
export const NOT_CHECKED_DAYS_MIN = 1
export const NOT_CHECKED_DAYS_MAX = 365
export const NOT_CHECKED_DAYS_DEFAULT = 180

/** True for a whole number of days from 1 to 365 (`notCheckedDays`). */
export function isValidNotCheckedDays(days: number): boolean {
  return Number.isInteger(days) && days >= NOT_CHECKED_DAYS_MIN && days <= NOT_CHECKED_DAYS_MAX
}

/** A location's three warning switches (Q35, Q64, Q65). */
export interface LocationWarningSwitches {
  warnExpiring: boolean
  warnNotChecked: boolean
  notCheckedDays: number
  warnLowStock: boolean
}

/** One location's OWN warning counts. A switch that is off counts 0. */
export interface LocationWarningCounts {
  expiring: number
  notChecked: number
  low: number
}

/** The stock row fields the counts read. A Prisma row and a Dexie row both fit. */
export interface WarningStockRow {
  itemId: string
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number
  isActive?: boolean | null
  dueDate?: Date | null
  lastCheckedAt?: Date | null
}

/** The item fields the counts read, with the web's spelling of `expirationMode`. */
export interface WarningItem {
  id: string
  targetUnit: 'package' | 'measurement'
  measurementUnit?: string | null
  amountPerPackage?: number | null
  consumable?: boolean | null
  expirationMode?: StockConfigFields['expirationMode'] | null
  estimatedDueDays?: number | null
  expirationThreshold?: number | null
}

/**
 * An interchangeable group at ONE location, for the low-stock count
 * (interchangeable groups design 2026-12-26, 2.4): its members and its group
 * row there (`null` when it has none).
 */
export interface WarningItemGroup {
  members: readonly ItemGroupMemberRef[]
  groupStock: ItemGroupStockRow | null | undefined
}

/** Which warnings one stock row raises (sub-locations plan PR W3). */
export interface StockWarningFlags {
  expiring: boolean
  notChecked: boolean
  low: boolean
}

/**
 * The warnings ONE stock row raises at its location, by the rules of
 * `locationWarningCounts` below (the counts are the sum of these flags, plus
 * the groups). A row that is not active raises none. `lastPurchaseDate` is
 * the date a "days from purchase" item counts from. The web lists the items
 * of the warning panel with it (sub-locations plan PR W3, owner review of
 * #763).
 */
export function stockWarningFlags(
  row: WarningStockRow,
  item: WarningItem,
  switches: LocationWarningSwitches,
  now: Date,
  lastPurchaseDate?: Date,
): StockWarningFlags {
  const flags: StockWarningFlags = { expiring: false, notChecked: false, low: false }
  if (!isStockActive(row)) return flags
  const consumable = isConsumable(item)
  const quantity = consumable
    ? getCurrentQuantity({
        ...row,
        targetUnit: item.targetUnit,
        measurementUnit: item.measurementUnit ?? undefined,
        amountPerPackage: item.amountPerPackage ?? undefined,
        consumeAmount: 1,
      } as Stock)
    : Math.max(0, Math.floor(row.packedQuantity))

  if (switches.warnExpiring && consumable && quantity > 0) {
    // Keys only when set: the web compiles with `exactOptionalPropertyTypes`.
    const expiry = computeExpiryDate(
      {
        ...(item.expirationMode != null ? { expirationMode: item.expirationMode } : {}),
        ...(item.estimatedDueDays != null ? { estimatedDueDays: item.estimatedDueDays } : {}),
        ...(row.dueDate != null ? { dueDate: row.dueDate } : {}),
      },
      lastPurchaseDate,
    )
    flags.expiring = isExpiringSoon(expiry, item.expirationThreshold, now)
  }
  flags.notChecked =
    switches.warnNotChecked && isStockStale(row.lastCheckedAt, switches.notCheckedDays, now)
  flags.low = switches.warnLowStock && getStockStatus(quantity, row.refillThreshold) === 'error'
  return flags
}

/**
 * Count one location's stock rows for its warning switches (design 4.7):
 *
 * | Switch | A row counts when |
 * |---|---|
 * | Expiring | the item card's expiry warning is on: a consumable item with an amount above 0, an expiry date (`computeExpiryDate`), and `isExpiringSoon` |
 * | Not checked | `isStockStale(lastCheckedAt, notCheckedDays, now)` |
 * | Low stock | `getStockStatus` is `error` (below the refill level; exactly at it is not counted) |
 *
 * A row that is not active at the location (`isStockActive`), or whose item is
 * not in `items`, counts for nothing. A non-consumable item counts its whole
 * packages only, as its card does.
 *
 * `lastPurchaseDates` (by item id) gives the date a "days from purchase" item
 * counts from. Without it such an item has no expiry date, so it is not
 * counted as expiring.
 *
 * `itemGroups` (interchangeable groups plan PR G2, task G2.3): with the
 * low-stock switch on, each group whose status at the location is `error`
 * (`itemGroupStatusOf` of the group amount, from these stock rows) adds one
 * to `low`. A member row that is not active still adds its amount; a member
 * whose item is not in `items` adds nothing.
 *
 * The counts are the location's OWN. A caller that shows a parent with its
 * sub-locations adds the sub-locations' counts itself.
 */
export function locationWarningCounts(
  stocks: readonly WarningStockRow[],
  items: readonly WarningItem[],
  switches: LocationWarningSwitches,
  now: Date,
  lastPurchaseDates?: ReadonlyMap<string, Date>,
  itemGroups?: readonly WarningItemGroup[],
): LocationWarningCounts {
  const itemById = new Map(items.map((i) => [i.id, i]))
  const counts: LocationWarningCounts = { expiring: 0, notChecked: 0, low: 0 }
  for (const row of stocks) {
    const item = itemById.get(row.itemId)
    if (!item) continue
    const flags = stockWarningFlags(row, item, switches, now, lastPurchaseDates?.get(row.itemId))
    if (flags.expiring) counts.expiring += 1
    if (flags.notChecked) counts.notChecked += 1
    if (flags.low) counts.low += 1
  }
  if (switches.warnLowStock && itemGroups && itemGroups.length > 0) {
    // The rows are all of one location, so they get one made-up location id
    // for the shared sum.
    const memberRows = stocks.flatMap((row) => {
      const item = itemById.get(row.itemId)
      if (!item) return []
      return [
        {
          ...row,
          locationId: 'here',
          targetUnit: item.targetUnit,
          measurementUnit: item.measurementUnit ?? undefined,
          amountPerPackage: item.amountPerPackage ?? undefined,
          consumeAmount: 1,
        } as Stock & { itemId: string; locationId: string },
      ]
    })
    for (const group of itemGroups) {
      const amount = itemGroupAmountOf(group.members, memberRows, 'here')
      if (itemGroupStatusOf(amount, group.groupStock) === 'error') counts.low += 1
    }
  }
  return counts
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
