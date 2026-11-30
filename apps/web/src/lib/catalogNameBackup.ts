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
// A CLOUD IMPORT SENDS EVERY MAP THE FILE ROW HOLDS (catalog names PR 4
// task D.5, owner decision 2026-11-30). The server writes the whole map, and
// its mirror becomes `mirrorName(map)` (EN first). Since PR 4 every screen
// reads `names`, so the mirror no longer decides what a person sees.
//
// | The file row | The import sends |
// |---|---|
// | no map (an old file) | `name` only. A new row gets `namesFromLegacyName(name)`; a replaced row keeps its stored other language |
// | a map | the map as pairs, and `name` (or `mirrorName(map)` when the row has no name) |
// | an empty unit map | no unit map: the old field decides, as before |
//
// Until D.5 a map was sent only when its `mirrorName` was the row's `name`,
// so the mirror the screens showed stayed. That left three gaps for a row
// with a TW mirror (plan, *As built / corrections (W.5)*), all closed now:
// a NEW row came back in the mirror's language only; a `replace` never
// applied the file's other language; and the copy after sign-in
// (`usePostLoginMigration.ts`) sent a TW onboarding's rows without their EN
// names.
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
 * `name` and `names` of a cloud import input: the map whenever the row has
 * one (see the header). `name` is required on every catalog input, so a row
 * with a map but no `name` gets `mirrorName(map)` as its name.
 */
export function nameImportFields(row: Record<string, unknown>): {
  name: string
  names?: NamePair[]
} {
  const map = storedMap(row.names)
  if (map === undefined) return { name: row.name as string }
  const name = trimmed(row.name) === '' ? mirrorName(map) : (row.name as string)
  return { name, names: toNamePairs(map) }
}

/**
 * The unit map inputs of a cloud item import: each unit map the row holds
 * that is not empty (see the header). The old fields are sent by
 * `toItemInput` as before.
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
    if (map !== undefined) {
      out[`${field}Names`] = toNamePairs(map)
    }
  }
  return out
}
