// Limits shared by the mutations that take a list of picked items.
//
// `bulkUpdateItems` (resolvers/itemBulk.resolver.ts) and `markStockChecked`
// (resolvers/itemStock.resolver.ts) both take up to this many item ids in one
// call. The web's limit is the same number (`MAX_BULK_ITEMS` in
// apps/web/src/lib/bulkUpdateErrors.ts); keep the two equal.
// Moved here from itemBulk.resolver.ts in MCP plan PR 1c, task 1c.1.

/** At most this many items in one call. */
export const MAX_BULK_ITEMS = 200

/** `extensions.reason` of a refusal for too few or too many items. */
export const BULK_LIMIT = 'BULK_LIMIT'
