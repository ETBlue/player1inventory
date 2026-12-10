// Search, exact match and sort of catalog rows by their names (catalog names,
// plan task D.4; design *Search, "already exists", sorting and filters*).
//
// - Search (`rowNameIncludes`) matches ANY name of a row, in any language
//   (decision 10). So "milk" in a TW app finds 牛奶. The row still shows its
//   shown name only, with no hint (decision D4).
// - Exact match (`rowNameEquals`) is true when the text equals ANY name of a
//   row. A screen hides **Create** then. Both compare through `searchText`
//   (NFKC, trim, lower case), so a text the search finds is never offered
//   as a new name: ｍｉｌｋ equals Milk.
// - Sort (`compareRowsByName`) compares the SHOWN names with the collator of
//   the app language (`compareNames`, decision D12). The collator gives 0 for
//   "Milk" and "milk", "Item 01" and "Item 1", "café" and "cafe", so a tie
//   is broken by id. Without it the order would follow the input, which in
//   cloud can change between refetches.
//
// A row may still have only the old `name` (a test fixture, an old row), so
// every helper reads `namesOrLegacy(row.names, row.name)`, the same rule as
// `useDisplayName`. This file is in the guard's `HELPER_FILES`.
import { namesOrLegacy } from '@/lib/catalogRows'
import type { Language } from '@/lib/language'
import { compareNames } from '@/lib/nameCollator'
import {
  displayName,
  type LocalizedNames,
  namesEqual,
  namesFromLegacyName,
  namesInclude,
} from '@/types'

/** A catalog row as the name helpers read it. */
export interface NamedRow {
  names?: LocalizedNames | null
  /** The old single name. Read only when `names` holds no name. */
  name?: string | null
}

/** The name map of a row, filled from the old `name` when it has none. */
export function rowNames(row: NamedRow): LocalizedNames {
  return namesOrLegacy(row.names, row.name)
}

/** The unit fields of an item as `rowUnitNames` reads them. */
export interface UnitRow {
  packageUnitNames?: LocalizedNames | null
  packageUnit?: string | null
  measurementUnitNames?: LocalizedNames | null
  measurementUnit?: string | null
}

/**
 * The map of one unit of an item. A MISSING map is filled from the old field;
 * an EMPTY map means "no unit" and stays empty (the rule of `withItemNames`).
 */
export function rowUnitNames(
  row: UnitRow,
  field: 'packageUnit' | 'measurementUnit',
): LocalizedNames {
  const map =
    field === 'packageUnit' ? row.packageUnitNames : row.measurementUnitNames
  const legacy = field === 'packageUnit' ? row.packageUnit : row.measurementUnit
  return map ?? namesFromLegacyName(legacy)
}

/** The name to show for a row in `language` (decision 6). */
export function shownName(row: NamedRow, language: Language): string {
  return displayName(rowNames(row), language)
}

/**
 * `true` when any name of the row contains `query`, compared through
 * `searchText`. An empty query matches every row.
 */
export function rowNameIncludes(row: NamedRow, query: string): boolean {
  return namesInclude(rowNames(row), query)
}

/**
 * `true` when any name of the row equals `text`, compared through
 * `searchText` (case, width and spaces at the ends do not count). A blank
 * `text` matches nothing.
 */
export function rowNameEquals(row: NamedRow, text: string): boolean {
  return namesEqual(rowNames(row), text)
}

/** Orders two ids by their code points. Never 0 for two different ids. */
export function compareIds(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/**
 * Orders two rows by their shown names in `language`, then by id. Use it for
 * every sort by name, so every screen gives the same order.
 */
export function compareRowsByName(
  a: NamedRow & { id: string },
  b: NamedRow & { id: string },
  language: Language,
): number {
  return (
    compareNames(shownName(a, language), shownName(b, language), language) ||
    compareIds(a.id, b.id)
  )
}

/** A sorted copy of `rows`, by shown name, then by id. */
export function sortRowsByName<T extends NamedRow & { id: string }>(
  rows: readonly T[],
  language: Language,
): T[] {
  return [...rows].sort((a, b) => compareRowsByName(a, b, language))
}
