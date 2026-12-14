import { cleanText, normalizeText } from '@/types'
import { cartTextOf } from './cartBackup'
import type { ExportPayload } from './exportData'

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
    // An item of a cloud file has `description`. A cloud file written before
    // notes PR 8 may also have a mirror `note` with the same text;
    // `description` wins.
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
 * upsert (T7). Items never send `note`: an old file's `note` is sent as
 * `description`, and the server has no `ItemInput.note` since notes PR 8.
 */
export function descriptionImportField(
  row: Record<string, unknown>,
  item = false,
): { description?: string | null } {
  const value = descriptionOf(row, item)
  return value === undefined ? {} : { description: value }
}

/**
 * A backup row as Dexie stores it: the CLEANED description (`normalizeText`,
 * the server's rule) when it has text, else no key; an item has no `note` any
 * more (Dexie v24). The length is not checked here: `checkBackupDescriptions`
 * refuses a long non-item text before the import writes anything.
 */
export function withBackupDescription<T extends object>(
  row: T,
  item = false,
): T {
  const raw = row as Record<string, unknown>
  const value = descriptionOf(raw, item)
  const { description: _d, ...rest } = raw
  if (item) delete rest.note
  const text = typeof value === 'string' ? normalizeText(value) : null
  return (text === null ? rest : { ...rest, description: text }) as T
}

/**
 * The payload keys whose rows have a description. Items are left out (D5), and
 * carts are read through `cartTextOf` below.
 */
const NON_ITEM_KEYS = [
  'tags',
  'tagTypes',
  'vendors',
  'recipes',
  'shelves',
  'locations',
] as const

/**
 * Refuse a backup that holds a NON-item description over 1000 code points,
 * before the import writes anything. Throws `TextTooLongError`.
 *
 * The same file sent to the cloud is refused too: the server's import
 * mutations refuse a whole batch for one such text (`TEXT_TOO_LONG`, notes
 * plan PR 3), after the earlier batches were written. Both import paths call
 * this first, so in both modes NOTHING is written. Without it, a local
 * import would store the long text, and the later local → cloud copy would
 * fail on it.
 *
 * A cart is checked too, but not the "no vendor" cart: its text is ignored
 * (`cartTextOf`).
 *
 * Items are not checked (D5): an item may keep an old long note, and the
 * server imports it with `checkLength: false`.
 */
export function checkBackupDescriptions(payload: ExportPayload): void {
  for (const key of NON_ITEM_KEYS) {
    for (const row of (payload[key] ?? []) as Array<Record<string, unknown>>) {
      const value = descriptionOf(row, false)
      if (typeof value === 'string') cleanText(value)
    }
  }
  for (const row of payload.shoppingCarts ?? []) {
    const value = cartTextOf(row as Record<string, unknown>).description
    if (typeof value === 'string') cleanText(value)
  }
}
