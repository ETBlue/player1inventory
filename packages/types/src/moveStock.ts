// The move stock rules that BOTH the web and the server need (move stock
// design `docs/features/locations/2026-12-28-move-stock-design.md`, 2.3, 3.1
// and 3.2; plan `2026-12-29-move-stock-plan.md`).
//
// This package has no test runner. The tests live in
// `apps/server/src/lib/moveStock.test.ts`.
//
// Nothing here may import from `apps/web` or `apps/server`.

/**
 * A move of stock between two places. Two rows per move, one per place
 * (design 3.1). The source row has `delta < 0` and `MoveOutLogParams`; the
 * target row has `delta > 0` and `MoveInLogParams`.
 */
export const MOVE_LOG_KEY = 'move'

/** `logParams` of the SOURCE row. The name is a snapshot, like a recipe name in a cooking log. */
export type MoveOutLogParams = {
  toLocationId: string
  toLocationName: string
}

/**
 * `logParams` of the TARGET row. `purchasedAt` (an ISO time) is the purchase
 * date the target counts "days from purchase" from after the move. It is set
 * only for a "days from purchase" item with a known date.
 */
export type MoveInLogParams = {
  fromLocationId: string
  fromLocationName: string
  purchasedAt?: string | null
}

/**
 * Which date the target keeps when it already holds the item with another
 * date (owner answer MQ2: D). `EARLIEST` is the one picked at first.
 */
export type MoveDateChoice = 'EARLIEST' | 'TARGET' | 'MOVED'

/** The fields of an inventory log row the purchase date rule reads. */
export type PurchaseLogFields = {
  delta: number | null
  occurredAt: Date | string | null
  logKey?: string | null
  logParams?: unknown
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (value == null) return null
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * The purchase date one log row gives, or `null` when it gives none (design
 * 3.2):
 *
 * - a row that did not add stock (`delta <= 0`) → `null`;
 * - a `move` row into the place → its `logParams.purchasedAt`, or `null` when
 *   it carries none (the caller then looks at older rows);
 * - any other row that added stock → its `occurredAt`.
 */
export function purchaseDateOfLog(log: PurchaseLogFields): Date | null {
  if (log.delta == null || !(log.delta > 0)) return null
  if (log.logKey === MOVE_LOG_KEY) {
    const params = log.logParams as { purchasedAt?: unknown } | null | undefined
    const carried = params?.purchasedAt
    return typeof carried === 'string' ? toDate(carried) : null
  }
  return toDate(log.occurredAt)
}

/**
 * The "last purchase" date of one item at one place: the purchase date of the
 * NEWEST row (by `occurredAt`) that gives one (`purchaseDateOfLog`). `null`
 * when no row does. A move into the place is newer than the checkout it came
 * from, but it gives the checkout's date, so the expiry does not restart.
 */
export function newestPurchaseDate(logs: readonly PurchaseLogFields[]): Date | null {
  let newestAt = Number.NEGATIVE_INFINITY
  let result: Date | null = null
  for (const log of logs) {
    const date = purchaseDateOfLog(log)
    if (!date) continue
    const at = toDate(log.occurredAt)?.getTime() ?? 0
    if (result === null || at > newestAt) {
      newestAt = at
      result = date
    }
  }
  return result
}

export type MoveDateInput = {
  /** Does the target hold any of the item now (packed or unpacked above 0)? */
  targetHolds: boolean
  targetDate: Date | null
  movedDate: Date | null
  /** Left out = `EARLIEST`. */
  choice?: MoveDateChoice | null
}

/**
 * The date the target has after the move (design 2.3). For a "date" item it
 * is the due date; for a "days from purchase" item it is the purchase date.
 *
 * - The target holds nothing: its old date means nothing, so the moved date.
 * - `EARLIEST`: the earlier date. A missing date counts as later than any
 *   date, so the one date there is wins.
 * - `TARGET`: the target's date. `MOVED`: the moved stock's date.
 */
export function movedStockDate({ targetHolds, targetDate, movedDate, choice }: MoveDateInput): Date | null {
  if (!targetHolds) return movedDate
  switch (choice ?? 'EARLIEST') {
    case 'TARGET':
      return targetDate
    case 'MOVED':
      return movedDate
    default:
      if (!targetDate) return movedDate
      if (!movedDate) return targetDate
      return movedDate.getTime() < targetDate.getTime() ? movedDate : targetDate
  }
}

/**
 * Does the dialog ask which date to keep? Only when the target holds stock and
 * the two dates differ (design 2.3). The caller also skips it for an item
 * that tracks no expiry.
 */
export function moveNeedsDateChoice({ targetHolds, targetDate, movedDate }: MoveDateInput): boolean {
  if (!targetHolds) return false
  return (targetDate?.getTime() ?? null) !== (movedDate?.getTime() ?? null)
}
