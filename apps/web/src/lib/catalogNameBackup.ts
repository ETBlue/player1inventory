// Catalog names in a backup file (design 2026-11-28, catalog names; plan task
// W.5).
//
// A backup file stores each name as a MAP, the Dexie shape
// (`{ en: 'Milk', tw: '牛奶' }`), in both modes. So a file looks the same
// whether it came from local or from cloud. GraphQL sends a map as a list of
// `{ lang, value }` pairs, so the pairs are made only when an import builds a
// GraphQL input, and a cloud export turns the pairs back into a map.
//
// A row of an old file has no map. It is read as `namesFromLegacyName(name)`
// (no template fill, decision D6).
//
// THE MIRROR RULE DECIDES WHAT A CLOUD IMPORT SENDS. Until catalog names PR 4
// every screen shows the mirror (`name`, `packageUnit`, `measurementUnit`).
// The server's write rule (`apps/server/src/lib/catalogNames.ts`) is:
//
// | The import sends | The stored mirror |
// |---|---|
// | `names` (with or without `name`) | `mirrorName(map)`: the EN name first. The sent `name` is IGNORED |
// | only `name` | the `name` that was sent |
//
// A TW user's row is often `{ names: { en: 'Milk', tw: '牛奶' }, name: '牛奶' }`
// (the mirror rule of bug docs/features/items/2026-11-30-bug-name-mirror-turns-english.md).
// If the import sent that map, the restored row would show "Milk". So:
//
// | The file row | The import sends |
// |---|---|
// | no map | `name` only. A new row gets `namesFromLegacyName(name)`; a replaced row keeps its stored other language |
// | a map whose `mirrorName` IS the row's `name` | the map as pairs, and `name` |
// | a map whose `mirrorName` is NOT the row's `name` (a TW name over an EN one) | `name` only. The other language of the file is NOT sent |
//
// KNOWN GAPS of that last row, until catalog names PR 4 task D.5 sends every
// map (plan, *As built / corrections (W.5)*). They are not regressions:
// before W.5 no map was sent at all.
// - A NEW row comes back in the mirror's language only ({ tw: '牛奶' }).
// - A `replace` never applies the file's other language. Stored
//   { en: 'Whole milk', tw: '牛奶' } + file { en: 'Milk', tw: '牛奶' }, name
//   牛奶: the row stays 'Whole milk' in EN. An EN-mirrored row instead has its
//   whole map replaced by the file's map.
// - The copy after sign-in (`usePostLoginMigration.ts`: `fetchLocalPayload`,
//   then `importCloudData`) sends a TW onboarding's rows with `name` only, so
//   their EN names (decision D9) never reach cloud. An EN user's rows are
//   sent with both languages.
//
// The units of an item follow the same rule, with one more case: an EMPTY
// unit map is not sent, so the old field (`packageUnit`, maybe `null`) decides,
// as before this task.
import {
  withWireNames as backupNames,
  namesFromWire,
} from '@/lib/deserialization'
import {
  type LocalizedNames,
  mirrorName,
  type NamePair,
  toNamePairs,
} from '@/types'

export type UnitField = 'packageUnit' | 'measurementUnit'
const UNIT_FIELDS: readonly UnitField[] = ['packageUnit', 'measurementUnit']

/**
 * The names map of a backup row: the stored map (or a list of pairs), else
 * one built from `name`. A map with no name counts as missing.
 */
export function backupNamesOf(row: Record<string, unknown>): LocalizedNames {
  return backupNames(row).names
}

/** The unit map of a backup item: the stored one, else one built from the old field. */
export function backupUnitNamesOf(
  row: Record<string, unknown>,
  field: UnitField,
): LocalizedNames {
  return namesFromWire(row[`${field}Names`], row[field])
}

/** The row with its `names` map filled, for a local write or the file. */
export function withBackupNames<T extends object>(
  row: T,
): T & { names: LocalizedNames } {
  return { ...row, names: backupNamesOf(row as Record<string, unknown>) }
}

/** `withBackupNames`, plus the two unit maps of an item. */
export function withBackupItemNames<T extends object>(
  row: T,
): T & {
  names: LocalizedNames
  packageUnitNames: LocalizedNames
  measurementUnitNames: LocalizedNames
} {
  const raw = row as Record<string, unknown>
  return {
    ...withBackupNames(row),
    packageUnitNames: backupUnitNamesOf(raw, 'packageUnit'),
    measurementUnitNames: backupUnitNamesOf(raw, 'measurementUnit'),
  }
}

/** The map the file row really holds, or `undefined` when it holds none. */
function storedMap(value: unknown): LocalizedNames | undefined {
  if (value == null || typeof value !== 'object') return undefined
  const map = namesFromWire(value, undefined)
  return Object.keys(map).length > 0 ? map : undefined
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * `name` and (when safe, see the header) `names` of a cloud import input.
 * `name` is required on every catalog input, so a row with a map but no
 * `name` gets `mirrorName(map)` as its name.
 */
export function nameImportFields(row: Record<string, unknown>): {
  name: string
  names?: NamePair[]
} {
  const map = storedMap(row.names)
  const name = trimmed(row.name)
  if (map === undefined) return { name: row.name as string }
  if (name === '') return { name: mirrorName(map), names: toNamePairs(map) }
  if (mirrorName(map) === name) {
    return { name: row.name as string, names: toNamePairs(map) }
  }
  return { name: row.name as string }
}

/**
 * The unit map inputs of a cloud item import, only where it is safe (see the
 * header). The old fields are sent by `toItemInput` as before.
 */
export function unitImportFields(row: Record<string, unknown>): {
  packageUnitNames?: NamePair[]
  measurementUnitNames?: NamePair[]
} {
  const out: {
    packageUnitNames?: NamePair[]
    measurementUnitNames?: NamePair[]
  } = {}
  for (const field of UNIT_FIELDS) {
    const map = storedMap(row[`${field}Names`])
    if (map !== undefined && mirrorName(map) === trimmed(row[field])) {
      out[`${field}Names`] = toNamePairs(map)
    }
  }
  return out
}
