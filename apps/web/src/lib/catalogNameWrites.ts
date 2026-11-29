// The write rule for catalog names in local mode (design 2026-11-28, catalog
// names; plan task W.3). The local twin of `apps/server/src/lib/catalogNames.ts`.
//
// Every local create and update of the 6 catalog models in `db/operations.ts`
// runs its input through these helpers, so the map and its mirror are always
// written together.
//
// | The write sends | The answer |
// |---|---|
// | `names` | `normaliseNames(names)`. An empty map is refused for a name (an `Error`) and allowed for a unit. `name` and the stored map are ignored |
// | only `name` | `namesWithLegacyName(stored, name)`: the language of `name` is set, the other languages stay. A blank `name` keeps the stored map |
// | neither | nothing is written about names |
//
// The mirror (`name`, `packageUnit`, `measurementUnit`), the same rule as the
// server since bebb9602 (bug
// docs/features/items/2026-11-30-bug-name-mirror-turns-english.md):
// - with `names`: `mirrorName(map)`, the first name in NAME_LANGUAGES order;
// - with only the old field, not blank: the trimmed value that was SENT.
//   Today's screens send the old field and show the mirror, so a TW user who
//   saves 牛奶 on { en: 'Milk', tw: '牛奶' } must get 牛奶 back, not Milk;
// - a blank old name: the stored map stays, and its `mirrorName`;
// - a unit sent blank (or `undefined`, `null`): cleared.
// For a unit, an empty map means "no unit", and the mirror is then
// `undefined`: Dexie deletes a key that an update sets to `undefined`, and a
// create leaves it out.
//
// Where local differs from the server, and why:
// - A unit is cleared by an update that HAS the key `packageUnit` (or
//   `measurementUnit`) with `undefined`, `null` or a blank value. The server
//   reads `null`; the web's item form sends `undefined` (the key present), so
//   the local test is `'packageUnit' in updates`. A missing key changes nothing.
// - The stored map for "only `name`" is read with `namesOrLegacy`, so a row
//   with no map yet (an E2E seed written after Dexie v23) still keeps its old
//   name in the other language. Every server row has a map since the migration.
// - A refusal is a plain `Error`, not a `GraphQLError`.
import { namesOrLegacy } from '@/lib/catalogRows'
import {
  type LocalizedNames,
  mirrorName,
  namesFromLegacyName,
  namesWithLegacyName,
  normaliseNames,
} from '@/types'

/** What a name write answers: spread it into the Dexie row. */
export type NameWrite = { names: LocalizedNames; name: string }

/** A create takes `names` (new callers) or `name` (today's callers). */
export type NameInput =
  | { name: string; names?: LocalizedNames }
  | { name?: string; names: LocalizedNames }

export type UnitField = 'packageUnit' | 'measurementUnit'
export const UNIT_FIELDS: readonly UnitField[] = [
  'packageUnit',
  'measurementUnit',
]

/** The message of the `Error` thrown for a `names` map with no name. */
export const NAME_REQUIRED_MESSAGE =
  'A name needs at least one non-empty value.'

/**
 * The names of a write. `stored` is the row as it is in Dexie, read only for
 * "only `name`". Leave it out on a create. Answers `undefined` when the write
 * sends neither field.
 */
export function namesForWrite(
  input: { names?: LocalizedNames | undefined; name?: string | undefined },
  stored?: { names?: LocalizedNames; name?: string } | undefined,
): NameWrite | undefined {
  if (input.names !== undefined) {
    const map = normaliseNames(input.names)
    const mirror = mirrorName(map)
    if (mirror === '') throw new Error(NAME_REQUIRED_MESSAGE)
    return { names: map, name: mirror }
  }
  if (input.name !== undefined) {
    const map = namesWithLegacyName(
      namesOrLegacy(stored?.names, stored?.name),
      input.name,
    )
    // The value that was sent, so the screen shows what was saved (header)
    return { names: map, name: input.name.trim() || mirrorName(map) }
  }
  return undefined
}

/** The names of a new row. A row always has a name, so this never skips. */
export function namesForCreate(input: NameInput): NameWrite {
  return namesForWrite(input) ?? { names: {}, name: '' }
}

/**
 * One unit of an item for a write: `{ packageUnitNames, packageUnit }` (or the
 * same for `measurementUnit`), with the mirror `undefined` when the map is
 * empty. Answers `undefined` when the write sends neither key. `stored` is the
 * item as it is in Dexie; leave it out on a create.
 */
export function unitForWrite(
  field: UnitField,
  input: Record<string, unknown>,
  stored?: Record<string, unknown> | undefined,
): Record<string, LocalizedNames | string | undefined> | undefined {
  const mapField = `${field}Names`
  let map: LocalizedNames
  let mirror: string
  if (input[mapField] !== undefined) {
    map = normaliseNames(input[mapField] as Record<string, unknown>)
    mirror = mirrorName(map)
  } else if (!(field in input)) {
    return undefined
  } else {
    const value = input[field]
    if (typeof value !== 'string' || value.trim() === '') {
      map = {}
      mirror = ''
    } else {
      map = namesWithLegacyName(storedUnit(field, stored), value)
      // The value that was sent, so the screen shows what was saved (header)
      mirror = value.trim()
    }
  }
  return { [mapField]: map, [field]: mirror === '' ? undefined : mirror }
}

/** The stored unit map, built from the old field when the row has none. */
function storedUnit(
  field: UnitField,
  stored: Record<string, unknown> | undefined,
): LocalizedNames {
  const map = stored?.[`${field}Names`]
  if (map !== undefined && map !== null && typeof map === 'object') {
    return normaliseNames(map as Record<string, unknown>)
  }
  const value = stored?.[field]
  return namesFromLegacyName(typeof value === 'string' ? value : undefined)
}
