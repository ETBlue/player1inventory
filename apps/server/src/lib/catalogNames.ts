import {
  fromNamePairs,
  isNameLanguage,
  type LocalizedNames,
  mirrorName,
  type NamePair,
  namesWithLegacyName,
  normaliseNames,
  toNamePairs,
} from '@p1i/types'
import { GraphQLError } from 'graphql'

// ── The write rule for catalog names (design
// docs/features/items/2026-11-28-catalog-name-i18n-design.md, *The GraphQL change*) ──
//
// Every catalog write (the 12 create and update mutations and the 12 imports)
// runs its input through one of the two helpers below, then spreads the answer
// into the Prisma `data` object. So the map and its mirror column are always
// written together.
//
// | The write sends | The answer |
// |---|---|
// | `names` | an unknown `lang` is refused (`UNKNOWN_NAME_LANGUAGE`); then `normaliseNames(fromNamePairs(names))`; an empty map is refused for a name (`NAME_REQUIRED`) and allowed for a unit. `name` and `stored` are ignored |
// | only `name` | `namesWithLegacyName(stored, name)`: the language of `name` is set, the other languages stay. The mirror is the trimmed `name` that was sent (see below) |
// | neither (`undefined` or `null` for both) | `undefined`, so a spread writes nothing about names |
//
// The mirror (the old `name`, `packageUnit` or `measurementUnit` column):
// with `names` it is `mirrorName(map)`, the first name in NAME_LANGUAGES
// order. With only the old field it is the trimmed value that was SENT, not
// `mirrorName(map)`. A client that sends only the old field (today's web, an
// old backup) reads the mirror back and shows it. So a TW user who saves 牛奶
// on a row with { en: 'Milk', tw: '牛奶' } must get 牛奶 back, not Milk (bug
// docs/features/items/2026-11-30-bug-name-mirror-turns-english.md). A blank
// old name is not a rename: the stored map stays, and the mirror is
// `mirrorName(map)`.
//
// One difference for a unit (`unitNamesForWrite`): the old value sent as
// `null` or as a blank string CLEARS the unit (`{}` and `null`). Today's web
// clears a unit by sending `packageUnit: null` / `measurementUnit: null` on
// `updateItem` (apps/web/src/hooks/useItems.ts), and an import file holds
// `null` for an item with no unit. A blank value clears too, because
// `namesWithLegacyName` would keep the stored map. The create, the update
// (`updateItem`, `applyUnitSwitch`) and the import paths all use this one
// rule. On a create, "cleared" and "not sent" give the same row: `{}` and no
// mirror. For a name, `null` means "not sent" and a blank `name` keeps the
// stored map, because a row always has a name.

/** `extensions.reason` when `names` holds a code outside NAME_LANGUAGES. */
export const UNKNOWN_NAME_LANGUAGE = 'UNKNOWN_NAME_LANGUAGE'
/** `extensions.reason` when `names` has no non-empty value. */
export const NAME_REQUIRED = 'NAME_REQUIRED'

/** The input field a refusal is about, in `extensions.field`. */
type NamesField = 'names' | 'packageUnitNames' | 'measurementUnitNames' | 'unitNames'

type NamesInput = {
  /** The new input. `null` and `undefined` both mean "not sent". */
  names?: readonly NamePair[] | null
  /**
   * The old single value. For a name, `null` and `undefined` both mean "not
   * sent". For a unit, `null` means "clear" and only `undefined` means "not
   * sent" (see the header).
   */
  name?: string | null
  /**
   * The stored map of the row (a Prisma `Json` value), read only for "only
   * `name`". Leave it out on a create.
   */
  stored?: unknown
}

/** What `namesForWrite` answers: spread it into a Prisma `data` object. */
export type NameWrite = { names: LocalizedNames; name: string }

// `unit` is the interchangeable group's unit (plan PR G1a): `unitNames` and
// its mirror `unit`, the same rules as an item's two units.
export type UnitField = 'packageUnit' | 'measurementUnit' | 'unit'
/** What `unitNamesForWrite` answers, for example `{ packageUnitNames, packageUnit }`. */
export type UnitWrite<F extends UnitField> = { [K in `${F}Names`]: LocalizedNames } & {
  [K in F]: string | null
}

/**
 * A stored `Json` value read as a clean map. Anything that is not a plain
 * object (an array, a string, `null`) reads as `{}`.
 */
export function storedNames(json: unknown): LocalizedNames {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return {}
  return normaliseNames(json as Record<string, unknown>)
}

/**
 * A stored `Json` map as the GraphQL list of pairs, in NAME_LANGUAGES order.
 * The `names` field resolvers of the six catalog types (and `Item`'s two
 * unit fields) use it. Without a field resolver GraphQL would get the stored
 * object where a list is expected, and the query would fail.
 */
export function namePairsOf(json: unknown): NamePair[] {
  return toNamePairs(storedNames(json))
}

/** The clean map of a `names` input, after refusing unknown codes. */
function mapFromPairs(pairs: readonly NamePair[], field: NamesField): LocalizedNames {
  const unknown = [...new Set(pairs.map((p) => p.lang).filter((lang) => !isNameLanguage(lang)))]
  if (unknown.length > 0) {
    throw new GraphQLError(`Unknown name language: ${unknown.join(', ')}`, {
      extensions: { code: 'BAD_USER_INPUT', reason: UNKNOWN_NAME_LANGUAGE, field, langs: unknown },
    })
  }
  return fromNamePairs(pairs)
}

/**
 * The names of a catalog row (item, tag, tag type, vendor, recipe, shelf) for a
 * write. With a non-null `name` the answer is never `undefined`, so a create
 * whose `name` is required can spread it into `data` and still type-check.
 *
 * ```ts
 * data: { ...namesForWrite({ names: input.names, name: input.name }), householdId }
 * ```
 */
export function namesForWrite(input: NamesInput & { name: string }): NameWrite
export function namesForWrite(input: NamesInput): NameWrite | undefined
export function namesForWrite({ names, name, stored }: NamesInput): NameWrite | undefined {
  if (names != null) {
    const map = mapFromPairs(names, 'names')
    const mirror = mirrorName(map)
    if (mirror === '') {
      throw new GraphQLError('A name needs at least one non-empty value.', {
        extensions: { code: 'BAD_USER_INPUT', reason: NAME_REQUIRED, field: 'names' },
      })
    }
    return { names: map, name: mirror }
  }
  if (name != null) {
    const map = namesWithLegacyName(storedNames(stored), name)
    // The value that was sent, so the client sees what it saved (see the header)
    return { names: map, name: name.trim() || mirrorName(map) }
  }
  return undefined
}

/**
 * One unit of an item (`packageUnit` or `measurementUnit`) for a write. The
 * answer carries the map under `<field>Names` and the mirror under `<field>`,
 * with `null` when the map is empty. With no `names`, an old value of `null`
 * or `''` clears the unit; only an absent (`undefined`) old value writes
 * nothing.
 *
 * ```ts
 * ...unitNamesForWrite('packageUnit', {
 *   names: input.packageUnitNames,
 *   name: input.packageUnit,
 *   stored: existing.packageUnitNames,
 * })
 * ```
 */
export function unitNamesForWrite<F extends UnitField>(
  field: F,
  { names, name, stored }: NamesInput,
): UnitWrite<F> | undefined {
  let map: LocalizedNames
  let mirror: string
  if (names != null) {
    map = mapFromPairs(names, `${field}Names`)
    mirror = mirrorName(map)
  } else if (name === undefined) return undefined
  else if (name === null || name.trim() === '') {
    map = {}
    mirror = ''
  } else {
    map = namesWithLegacyName(storedNames(stored), name)
    // The value that was sent, so the client sees what it saved (see the header)
    mirror = name.trim()
  }
  return { [`${field}Names`]: map, [field]: mirror === '' ? null : mirror } as UnitWrite<F>
}
