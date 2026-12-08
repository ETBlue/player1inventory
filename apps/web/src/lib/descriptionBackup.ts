// Descriptions in a backup file (notes design 2026-12-07, sections 5.1a step
// 6 and 7.3; notes plan task 5.4). Three traps:
//
// | Trap | Rule |
// |---|---|
// | T7: a file from before descriptions has no `description` key | write the field only when the row HAS the key. On `replace`, a row without it keeps the stored description |
// | T8: an item of an old file has only `note` | read `description ?? note` |
// | a file says `description: null` | that is "no description": the input sends `null` (the server clears on `replace`); a Dexie row gets no key |
//
// Every NEW file says it: a cloud backup gets `null` from GraphQL, and the
// local export adds `description: null` to each row with none
// (`withFileDescription` in lib/exportData.ts). So only a file from before
// descriptions has rows with no key.

/** True when the row has its own description key (an item: or an old `note`). */
export function hasDescriptionKey(
  row: Record<string, unknown>,
  item = false,
): boolean {
  return 'description' in row || (item && 'note' in row)
}

/** The row's description text, `null` for "none", `undefined` for "no key". */
function descriptionOf(
  row: Record<string, unknown>,
  item: boolean,
): string | null | undefined {
  if ('description' in row) {
    const value = row.description
    // An item of a cloud file has `description: null` and, until notes PR
    // 8, a mirror `note` with the same text; `description` wins.
    return typeof value === 'string' ? value : null
  }
  if (item && 'note' in row) {
    return typeof row.note === 'string' ? row.note : null
  }
  return undefined
}

/**
 * The `description` field of an import INPUT (`ItemInput`, `VendorInput`, …):
 * absent when the row has no key, so the server keeps the stored text on an
 * upsert (T7). Items never send `note`.
 */
export function descriptionImportField(
  row: Record<string, unknown>,
  item = false,
): { description?: string | null } {
  const value = descriptionOf(row, item)
  return value === undefined ? {} : { description: value }
}

/**
 * A backup row as Dexie stores it: `description` when it has text, else no
 * key; an item has no `note` any more (Dexie v24).
 */
export function withBackupDescription<T extends object>(
  row: T,
  item = false,
): T {
  const raw = row as Record<string, unknown>
  const value = descriptionOf(raw, item)
  const { description: _d, ...rest } = raw
  if (item) delete rest.note
  return (
    typeof value === 'string' && value !== ''
      ? { ...rest, description: value }
      : rest
  ) as T
}
