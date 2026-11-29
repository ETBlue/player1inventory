// The read boundary for catalog names (design 2026-11-28, catalog names; plan
// task W.1).
//
// A Dexie row written before Dexie v23, an E2E seed, or an old backup has a
// `name` but no `names` map. Every local read of the 6 catalog models in
// `db/operations.ts` maps its rows through these helpers, so a row that leaves
// the data layer always has its maps, and no screen can show a blank name for
// it. The cloud reads get the same guarantee from the `deserialize*` helpers in
// `lib/deserialization.ts`.
//
// A stored map wins over the old field: `name`, `packageUnit` and
// `measurementUnit` are mirrors, written from the map.
import { type Item, type LocalizedNames, namesFromLegacyName } from '@/types'

type NamedRow = { name: string; names?: LocalizedNames }

/** The row with `names` filled from `name` when it has no map. */
export function withNames<T extends NamedRow>(
  row: T,
): T & { names: LocalizedNames } {
  return { ...row, names: row.names ?? namesFromLegacyName(row.name) }
}

/** `withNames`, plus the two unit maps of an item, filled the same way. */
export function withItemNames<T extends Item>(
  row: T,
): T & {
  names: LocalizedNames
  packageUnitNames: LocalizedNames
  measurementUnitNames: LocalizedNames
} {
  return {
    ...withNames(row),
    packageUnitNames:
      row.packageUnitNames ?? namesFromLegacyName(row.packageUnit),
    measurementUnitNames:
      row.measurementUnitNames ?? namesFromLegacyName(row.measurementUnit),
  }
}
