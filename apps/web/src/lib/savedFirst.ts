// The row order of a Settings Items tab (design guide *Patterns › List
// Toolbars*, *Checked only*): the SAVED rows first, then the rest, each in
// the list's own sort order. The split follows the saved list, never the
// draft, so a tick or an untick that is not saved yet never moves a row. The
// rows move only after Save, when the saved list changes.

export interface SavedSplit<T> {
  saved: T[]
  others: T[]
}

export function splitBySaved<T extends { id: string }>(
  rows: readonly T[],
  saved: ReadonlySet<string>,
): SavedSplit<T> {
  const first: T[] = []
  const others: T[] = []
  for (const row of rows) (saved.has(row.id) ? first : others).push(row)
  return { saved: first, others }
}
