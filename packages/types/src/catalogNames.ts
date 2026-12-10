// Catalog names in more than one language (design
// docs/features/items/2026-11-28-catalog-name-i18n-design.md).
//
// Each catalog name (item, tag, tag type, vendor, recipe, shelf, and the two
// unit fields of an item) holds one value per language in a `names` map. The
// web, the server and the one-time fill all use these helpers, so each rule
// exists in one place. Nothing here may import from `apps/`.
//
// Every helper accepts `null` and `undefined`, because a row written before
// the `names` field existed (or an E2E seed) has no map.

/**
 * The ONE list of name languages, in fallback order. Issue #450 adds a
 * language here. `tw` is not a BCP 47 code (that would be `zh-TW`): the map
 * uses the same short codes as the app language (`Language` in
 * apps/web/src/lib/language.ts). A type test in
 * apps/web/src/lib/catalogNames.test.ts checks that the two lists match.
 */
export const NAME_LANGUAGES = ['en', 'tw'] as const
export type NameLanguage = (typeof NAME_LANGUAGES)[number]
export type LocalizedNames = Partial<Record<NameLanguage, string>>

/** The GraphQL shape of one name. `lang` is a plain string on the wire. */
export type NamePair = { lang: string; value: string }

type MaybeNames = LocalizedNames | null | undefined

export function isNameLanguage(code: string): code is NameLanguage {
  return (NAME_LANGUAGES as readonly string[]).includes(code)
}

// Any Han character, in every CJK block (Extension A and later included).
const HAN = /\p{Script=Han}/u

/**
 * The language a single name is written in: `'tw'` when it holds at least one
 * Han character, else `'en'` (decision 7). So "Kirkland 牛奶" is `'tw'`.
 */
export function nameLanguageOf(text: string): NameLanguage {
  return HAN.test(text) ? 'tw' : 'en'
}

/**
 * A clean map: each value trimmed, blank values, values that are not strings
 * and unknown codes dropped. The keys come out in NAME_LANGUAGES order. The
 * server refuses an unknown code with BAD_USER_INPUT BEFORE it calls this.
 */
export function normaliseNames(
  input: Record<string, unknown> | null | undefined,
): LocalizedNames {
  const out: LocalizedNames = {}
  if (!input) return out
  for (const lang of NAME_LANGUAGES) {
    const value = input[lang]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed !== '') out[lang] = trimmed
  }
  return out
}

/** The values of a map, in NAME_LANGUAGES order, without blank ones. */
function valuesOf(names: MaybeNames): string[] {
  return Object.values(normaliseNames(names))
}

/**
 * The name to show: the one in `lang`, else the first one in NAME_LANGUAGES
 * order, else `''` (decision 6). Never blank while any value exists.
 */
export function displayName(names: MaybeNames, lang: NameLanguage): string {
  const clean = normaliseNames(names)
  return clean[lang] ?? valuesOf(clean)[0] ?? ''
}

/**
 * The value written to the old `name` column (and to `packageUnit` and
 * `measurementUnit`): the first name in NAME_LANGUAGES order, so `en`, then
 * `tw` (decision D2). `''` when the map is empty. The server uses it when a
 * write sends a whole map. A write that sends only the old single value gets
 * that value as the mirror instead (apps/server/src/lib/catalogNames.ts).
 */
export function mirrorName(names: MaybeNames): string {
  return valuesOf(names)[0] ?? ''
}

/** A map built from an old single `name`. `{}` for a blank or missing name. */
export function namesFromLegacyName(
  name: string | null | undefined,
): LocalizedNames {
  const trimmed = (name ?? '').trim()
  if (trimmed === '') return {}
  return { [nameLanguageOf(trimmed)]: trimmed }
}

/**
 * The "`name` only" rule: a writer that sends a single `name` (an old bundle,
 * a one-field form, an old backup) sets the language of that name, and the
 * other languages stay. A blank `name` returns the stored map unchanged.
 */
export function namesWithLegacyName(
  stored: MaybeNames,
  name: string,
): LocalizedNames {
  const clean = normaliseNames(stored)
  const trimmed = name.trim()
  if (trimmed === '') return clean
  return normaliseNames({ ...clean, [nameLanguageOf(trimmed)]: trimmed })
}

/**
 * `true` when any name contains `query`, compared through `searchText` (case,
 * width and spaces at the ends do not count). An empty query matches
 * every row, also a row with no name, the same as `''.includes('')`. Some list
 * pages call this without checking for an empty query first.
 */
export function namesInclude(names: MaybeNames, query: string): boolean {
  const q = searchText(query)
  if (q === '') return true
  return valuesOf(names).some((value) => searchText(value).includes(q))
}

/**
 * A text as search compares it (design guide, *Patterns › Search*): spaces
 * at the ends dropped, full-width letters and digits made half-width (NFKC,
 * so ｍｉｌｋ is milk and ２ is 2), and lower case. Every search of names
 * goes through it, so every search field matches the same way.
 */
export function searchText(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase()
}

/**
 * `true` when any name equals `text` as a whole name, compared through
 * `searchText` like the search (case, width and spaces at the ends do not
 * count). So ｍｉｌｋ equals Milk, and a "does this name exist?" check never
 * offers Create for a name the search already finds. A blank `text` matches
 * nothing.
 */
export function namesEqual(names: MaybeNames, text: string): boolean {
  const t = searchText(text)
  if (t === '') return false
  return valuesOf(names).some((value) => searchText(value) === t)
}

/** The GraphQL list for a map, in NAME_LANGUAGES order, without blank values. */
export function toNamePairs(names: MaybeNames): NamePair[] {
  return Object.entries(normaliseNames(names)).map(([lang, value]) => ({
    lang,
    value,
  }))
}

/**
 * A map from a GraphQL list. The LAST value of a repeated code wins. Unknown
 * codes are dropped (the server refuses them before it calls this, so the
 * dropping is only for the web).
 */
export function fromNamePairs(
  pairs: readonly NamePair[] | null | undefined,
): LocalizedNames {
  const raw: Record<string, string> = {}
  for (const pair of pairs ?? []) {
    if (isNameLanguage(pair.lang)) raw[pair.lang] = pair.value
  }
  return normaliseNames(raw)
}
