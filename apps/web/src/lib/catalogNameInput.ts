// Catalog names in the write hooks (plan task W.4). The hooks in `hooks/`
// send a names map ONLY when the caller passes a NEW map on purpose, in the
// hook's own `newNames` field. A map that arrives inside `updates` is dropped.
//
// Why. Until catalog names PR 4 every screen shows the mirror (`name`,
// `packageUnit`, `measurementUnit`). The write rule (server
// `apps/server/src/lib/catalogNames.ts`, local `lib/catalogNameWrites.ts`) is:
//
// | The write sends | The mirror |
// |---|---|
// | only `name` | the value that was SENT |
// | `names` | `mirrorName(map)`: the EN name first |
//
// A row read from the server or from Dexie carries its stored map. If an
// update built from such a row (a spread of a `PantryItem`, for example) sent
// that map together with a `name` edit, `names` would win: a TW user who
// saves 牛奶 on { en: 'Milk', tw: '牛奶' } would get the mirror "Milk" again
// (bug docs/features/items/2026-11-30-bug-name-mirror-turns-english.md), and
// a rename would be lost. So the hooks never read a map from `updates`.
import { type LocalizedNames, type NamePair, toNamePairs } from '@/types'

/** The three name maps a catalog row can carry. */
export type NameMapKey = 'names' | 'packageUnitNames' | 'measurementUnitNames'

/** The new maps a caller passes to the item write hooks, in `newNames`. */
export type ItemNameMaps = Partial<Record<NameMapKey, LocalizedNames>>

/**
 * A copy of `row` with the three name maps removed. The write hooks call it
 * on `updates` in both modes, so a stored map that came in with a spread
 * never reaches a writer.
 */
export function withoutNameMaps<T extends object>(row: T): Omit<T, NameMapKey> {
  const {
    names: _names,
    packageUnitNames: _packageUnitNames,
    measurementUnitNames: _measurementUnitNames,
    ...rest
  } = row as T & ItemNameMaps
  return rest
}

/**
 * The update a LOCAL writer gets: `updates` without its maps, plus the new
 * name map the caller passed (when it passed one). The local writer then
 * applies the same rule as the server (`lib/catalogNameWrites.ts`).
 */
export function withNewNames<T extends object>(
  updates: T,
  newNames: LocalizedNames | undefined,
): Omit<T, NameMapKey> & { names?: LocalizedNames } {
  return {
    ...withoutNameMaps(updates),
    ...(newNames !== undefined && { names: newNames }),
  }
}

/**
 * A map as the GraphQL `[LocalizedNameInput!]` list, in NAME_LANGUAGES order.
 * Blank values are dropped and the others trimmed (`toNamePairs`).
 */
export function namePairsOf(names: LocalizedNames): NamePair[] {
  return toNamePairs(names)
}

/**
 * The `names` variable for a name map the caller passed, or nothing. Spread
 * it into the variables of a create or update mutation.
 */
export function namesVar(names: LocalizedNames | undefined): {
  names?: NamePair[]
} {
  return names === undefined ? {} : { names: namePairsOf(names) }
}

/**
 * The three item map inputs for the maps the caller passed. A map that is
 * not passed is left out, so the server leaves that map alone (or, with only
 * the old field, applies the "only `name`" rule). An empty unit map is sent
 * as `[]`, which clears the unit.
 */
export function itemNameMapVars(maps: ItemNameMaps | undefined): {
  names?: NamePair[]
  packageUnitNames?: NamePair[]
  measurementUnitNames?: NamePair[]
} {
  if (maps === undefined) return {}
  return {
    ...(maps.names !== undefined && { names: namePairsOf(maps.names) }),
    ...(maps.packageUnitNames !== undefined && {
      packageUnitNames: namePairsOf(maps.packageUnitNames),
    }),
    ...(maps.measurementUnitNames !== undefined && {
      measurementUnitNames: namePairsOf(maps.measurementUnitNames),
    }),
  }
}
