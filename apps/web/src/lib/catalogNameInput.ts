// Catalog names in the write hooks (plan task W.4). The hooks in `hooks/`
// send a names map ONLY when the caller passes a NEW map on purpose, in the
// hook's own `newNames` field. A map that arrives inside `updates` is dropped.
//
// Why. Since catalog names PR 4 the screens show the maps, but an update
// built from a stored row must still not change the other language. The
// mirror (`name`, `packageUnit`, `measurementUnit`) is what an old bundle
// reads. The write rule (server `apps/server/src/lib/catalogNames.ts`, local
// `lib/catalogNameWrites.ts`) is:
//
// | The write sends | The mirror |
// |---|---|
// | only `name` | the value that was SENT |
// | `names` | `mirrorName(map)`: the EN name first |
//
// A row read from the server or from Dexie carries its stored map. If an
// update built from such a row (a spread of a `PantryItem`, for example) sent
// that map together with a `name` edit, `names` would win: the rename would be
// lost, and the mirror would be the EN name (bug
// docs/features/items/2026-11-30-bug-name-mirror-turns-english.md). So the
// hooks never read a map from `updates`. The edit forms (since catalog names
// PR 4 task D.5) pass the whole edited map in `newNames`.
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
 * The `names` variable for a name map the caller passed, or nothing. Spread
 * it into the variables of a create or update mutation.
 */
export function namesVar(names: LocalizedNames | undefined): {
  names?: NamePair[]
} {
  return names === undefined ? {} : { names: toNamePairs(names) }
}

/**
 * The three item map inputs for the maps the caller passed. A map that is
 * not passed is left out, so the server leaves that map alone (or, with only
 * the old field, applies the "only `name`" rule). An empty unit map is sent
 * as `[]`, which clears the unit.
 */
export function itemNameMapVars(
  // A key set to `undefined` counts as "not passed" (a create input names
  // all three keys, each maybe `undefined`)
  maps: { [K in NameMapKey]?: LocalizedNames | undefined } | undefined,
): {
  names?: NamePair[]
  packageUnitNames?: NamePair[]
  measurementUnitNames?: NamePair[]
} {
  if (maps === undefined) return {}
  return {
    ...(maps.names !== undefined && { names: toNamePairs(maps.names) }),
    ...(maps.packageUnitNames !== undefined && {
      packageUnitNames: toNamePairs(maps.packageUnitNames),
    }),
    ...(maps.measurementUnitNames !== undefined && {
      measurementUnitNames: toNamePairs(maps.measurementUnitNames),
    }),
  }
}
