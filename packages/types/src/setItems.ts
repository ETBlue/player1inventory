// The "tick items, then Save" writes of the Settings Items tabs (location
// Items tab design 2026-12-18, sections 5 and 6): `setLocationItems`,
// `setTagItems` and `setVendorItems`. Each takes two lists of item ids: the
// items to add and the items to remove. They carry only the person's own
// changes, never the whole list, so two people who tick different items both
// keep theirs (design guide *Patterns › Editing together*, rule 5).
//
// The server checks the two lists with `setItemsProblem` before it writes
// anything. The local op (web, `db/operations.ts`) can use the same check.

/**
 * At most this many ids in EACH list of one call.
 *
 * A guess, kept high on purpose (design 2026-12-18, *What the design may have
 * got wrong*): the whole built-in template has about 180 items, so a person
 * who ticks "Select all" on a template household stays far below it. It is a
 * guard against a runaway request, not a product limit. A household with more
 * items than this cannot Select all and Save in one go; the web turns Save off
 * with a note.
 */
export const MAX_SET_ITEMS = 1000

/**
 * Why two id lists are refused, or `null` when they are fine:
 *
 * - `BULK_LIMIT`: both lists are empty, or one has more than `MAX_SET_ITEMS`.
 * - `DUPLICATE_ID`: an id is twice in one list, or in both lists.
 */
export function setItemsProblem(
  addIds: readonly string[],
  removeIds: readonly string[],
): 'BULK_LIMIT' | 'DUPLICATE_ID' | null {
  if (addIds.length === 0 && removeIds.length === 0) return 'BULK_LIMIT'
  if (addIds.length > MAX_SET_ITEMS || removeIds.length > MAX_SET_ITEMS) return 'BULK_LIMIT'
  const all = [...addIds, ...removeIds]
  if (new Set(all).size !== all.length) return 'DUPLICATE_ID'
  return null
}
