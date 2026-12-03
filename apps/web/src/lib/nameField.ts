// The one name field of a form, in the app language (catalog names, plan
// task D.5; design *The form*, decision D5).
//
// Each catalog form has ONE name field (PR 5 adds a fold for the other
// languages). It edits the name in the APP language only:
//
// - The field holds `names[language]`, or `''` when that name is missing.
// - When it is missing, the field shows the other name as its placeholder.
//   The placeholder is not a value: it is not saved and not "dirty".
// - On save the form sends the WHOLE map with that one language set, so the
//   other language is kept. An emptied field removes its language, but only
//   when another language still has a name (the form refuses an empty map).
// - A unit field follows the same rules, except that an empty map is allowed
//   (an item may have no unit).
//
// The field state keeps the raw text, spaces included, so typing a space
// between two words works. `normaliseNames` trims when the map is sent.
import {
  displayName,
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  normaliseNames,
} from '@/types'

/** The text of the field: the name in `language`, or `''`. */
export function nameFieldText(
  names: LocalizedNames | null | undefined,
  language: NameLanguage,
): string {
  return names?.[language] ?? ''
}

/**
 * The placeholder of the field: the shown name (another language) when the
 * name in `language` is missing, else `undefined`.
 */
export function nameFieldPlaceholder(
  names: LocalizedNames | null | undefined,
  language: NameLanguage,
): string | undefined {
  const clean = normaliseNames(names)
  if (clean[language] !== undefined) return undefined
  const other = displayName(clean, language)
  return other === '' ? undefined : other
}

/**
 * The map with the field text set for `language`. A blank text removes the
 * language. The other languages stay as they are.
 */
export function withNameFieldText(
  names: LocalizedNames | null | undefined,
  language: NameLanguage,
  text: string,
): LocalizedNames {
  const next: LocalizedNames = { ...(names ?? {}) }
  if (text.trim() === '') delete next[language]
  else next[language] = text
  return next
}

/** `true` when the two maps hold the same names, after trimming. */
export function sameNames(
  a: LocalizedNames | null | undefined,
  b: LocalizedNames | null | undefined,
): boolean {
  const left = normaliseNames(a)
  const right = normaliseNames(b)
  return NAME_LANGUAGES.every((lang) => left[lang] === right[lang])
}

/** `true` when the map holds a name in at least one language. */
export function hasAnyName(names: LocalizedNames | null | undefined): boolean {
  return Object.keys(normaliseNames(names)).length > 0
}

/** What a form's `onSave` gets: the whole map, and the name it shows. */
export interface NameSave {
  /** The shown name of `names` in the app language (the old single name) */
  name: string
  /** The whole map: the field's language set, the others kept */
  names: LocalizedNames
}

/** The `NameSave` of an edited map: trimmed, with its shown name. */
export function nameSave(
  edited: LocalizedNames,
  language: NameLanguage,
): NameSave {
  const names = normaliseNames(edited)
  return { name: displayName(names, language), names }
}

/**
 * The map of a create field (no fold), not trimmed: the text under
 * `language`, plus the names an applied template gave (catalog names task
 * P.3). The applied names stay only while the text is still the applied
 * name in `language` (ignoring case and spaces at the ends). Once the person
 * types another name, the other languages belonged to the old name, and the
 * field has no fold to show them, so they are dropped.
 */
export function fieldNames(
  text: string,
  language: NameLanguage,
  applied: LocalizedNames = {},
): LocalizedNames {
  const appliedText = applied[language]
  const stillApplied =
    appliedText !== undefined &&
    appliedText.trim().toLowerCase() === text.trim().toLowerCase()
  return withNameFieldText(stillApplied ? applied : {}, language, text)
}

/**
 * The map a new row gets from one field: `{ [language]: text }`, trimmed,
 * plus the applied template names while `fieldNames` keeps them.
 */
export function namesFromField(
  text: string,
  language: NameLanguage,
  applied: LocalizedNames = {},
): LocalizedNames {
  return normaliseNames(fieldNames(text, language, applied))
}

/**
 * The map a create dialog with a template list creates its row with
 * (template fill form task F.7; design T12, T23). After a pick the field
 * edits the whole `picked` map (the fold shows the other languages), so it
 * is sent as it is, trimmed. Before a pick (`{}`) it is the typed text under
 * the app language.
 */
export function namesForCreate(
  text: string,
  language: NameLanguage,
  picked: LocalizedNames,
): LocalizedNames {
  return hasAnyName(picked)
    ? normaliseNames(picked)
    : namesFromField(text, language)
}
