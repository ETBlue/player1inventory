// The read boundary for catalog names (design 2026-11-28, catalog names; plan
// task W.1).
//
// A Dexie row written before Dexie v23, an E2E seed, or an old backup has a
// `name` but no `names` map. Every local read of the 6 catalog models in
// `db/operations.ts` (and the import's existing-data read) maps its rows
// through these helpers, so a row a READ returns always has its maps. The
// cloud reads get the same from the `deserialize*` helpers in
// `lib/deserialization.ts`. The local writers write the maps themselves
// (`lib/catalogNameWrites.ts`), so the rows they return have them too.
//
// A stored map wins over the old field: `name`, `packageUnit` and
// `measurementUnit` are mirrors, written from the map.
import {
  type Item,
  type Link,
  type LocalizedNames,
  namesFromLegacyName,
  normaliseNames,
  storedLinksOf,
  type Vendor,
} from '@/types'
import { itemLinksOf } from './linkWrites'

type NamedRow = { name: string; names?: LocalizedNames }

/**
 * The name map to use: the stored one when it holds at least one name, else
 * one built from the old `name`. A map with no name (`{}`, or only unknown
 * languages) cannot be shown, so it counts as missing. Only for `names`: an
 * empty UNIT map is valid and means "no unit", so the unit maps do not use it.
 */
export function namesOrLegacy(
  names: Record<string, unknown> | null | undefined,
  name: string | null | undefined,
): LocalizedNames {
  const clean = normaliseNames(names)
  return Object.keys(clean).length > 0 ? clean : namesFromLegacyName(name)
}

/** The row with `names` filled from `name` when it has no usable map. */
export function withNames<T extends NamedRow>(
  row: T,
): T & { names: LocalizedNames } {
  return { ...row, names: namesOrLegacy(row.names, row.name) }
}

/**
 * `withNames`, plus the two unit maps of an item, filled the same way.
 *
 * Also the item description (notes design 2026-12-07, D4, trap T8): a row
 * written before Dexie v24, an E2E seed or an old backup has the text under
 * `note`. A stored `description` wins; else `note` is read as the
 * description. The returned row never has `note`.
 *
 * And the item links (catalog templates plan task L2.1): a row with no list
 * (an E2E seed, a row from before Dexie v25) reads its old `wikidataUrl` as
 * a one-link list (`itemLinksOf`).
 */
export function withItemNames<T extends Item>(
  row: T,
): T & {
  names: LocalizedNames
  packageUnitNames: LocalizedNames
  measurementUnitNames: LocalizedNames
  links: Link[]
} {
  const { note, ...rest } = row as T & { note?: string }
  const description = rest.description ?? note
  return {
    ...withNames(rest as T),
    ...(description !== undefined ? { description } : {}),
    links: itemLinksOf(row),
    packageUnitNames:
      row.packageUnitNames ?? namesFromLegacyName(row.packageUnit),
    measurementUnitNames:
      row.measurementUnitNames ?? namesFromLegacyName(row.measurementUnit),
  }
}

/** `withNames`, plus the vendor's links (`[]` for a row from before Dexie v25). */
export function withVendorRow<T extends Vendor>(
  row: T,
): T & { names: LocalizedNames; links: Link[] } {
  return { ...withNames(row), links: storedLinksOf(row.links) }
}
