import { hasGraphQLErrorReason } from '@/lib/graphqlErrorCode'

// The refusals of a bulk item edit (design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, section 6).
//
// The server sends each as `BAD_USER_INPUT` with an `extensions.reason`
// (apps/server/src/resolvers/itemBulk.resolver.ts). Local mode
// (`bulkUpdateItemsBatch` in db/operations.ts) throws the classes below for
// the same cases, so a caller can test both modes with one helper.

/** At most this many items in one bulk edit (the server's `MAX_BULK_ITEMS`). */
export const MAX_BULK_ITEMS = 200
/** At most this many stock conversions in one bulk edit (the server's limit). */
export const MAX_BULK_CONVERSIONS = 1000
/** At most this many recipe lists in one bulk edit (the server's limit). */
export const MAX_BULK_RECIPES = 200
/** At most this many ids in each tag or vendor list (the server's limit, #715). */
export const MAX_BULK_LINK_IDS = 100

/**
 * `extensions.reason`: the edit is over a limit (too many items, a repeated
 * item, too many conversions or recipe lists).
 */
export const BULK_LIMIT = 'BULK_LIMIT'

/** `extensions.reason`: a picked item has no stock row at the location. */
export const NOT_STOCKED_HERE = 'NOT_STOCKED_HERE'
/** `extensions.reason`: the picked items count in different units (B10). */
export const UNITS_DIFFER = 'UNITS_DIFFER'

/**
 * Local mode's refusal: a bulk edit writes stock at a location where an item
 * has no `ItemStock` row. A bulk edit never adds an item to a location
 * (design B4).
 */
export class NotStockedHereError extends Error {
  readonly itemIds: readonly string[]
  constructor(itemIds: readonly string[]) {
    super(`Not stocked at this location: ${itemIds.join(', ')}`)
    this.name = 'NotStockedHereError'
    this.itemIds = itemIds
  }
}

/**
 * Local mode's refusal: one target, refill or consume amount for items that
 * count in different units (design B10, `sameTrackingUnit`).
 */
export class UnitsDifferError extends Error {
  constructor() {
    super('These items are tracked in different units.')
    this.name = 'UnitsDifferError'
  }
}

/** Local mode's refusal of an edit over a limit (the server's `BULK_LIMIT`). */
export class BulkLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BulkLimitError'
  }
}

/** Whether a failed bulk edit was refused for its size, in either mode. */
export function isBulkLimitError(err: unknown): boolean {
  return err instanceof BulkLimitError || hasGraphQLErrorReason(err, BULK_LIMIT)
}

/** Whether a failed bulk edit was refused because an item is not stocked here, in either mode. */
export function isNotStockedHereError(err: unknown): boolean {
  return (
    err instanceof NotStockedHereError ||
    hasGraphQLErrorReason(err, NOT_STOCKED_HERE)
  )
}

/** Whether a failed bulk edit was refused because the units differ, in either mode. */
export function isUnitsDifferError(err: unknown): boolean {
  return (
    err instanceof UnitsDifferError || hasGraphQLErrorReason(err, UNITS_DIFFER)
  )
}
