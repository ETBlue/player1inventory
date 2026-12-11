// The one match rule between household rows and template rows (catalog
// templates design 6.4; plan PR T1a, task T1a.5). "Add from template" (plan
// PR T2) and the "Missing names" page (plan PR T3) both use it.
//
// A household row matches a template row of the same kind when the key of
// ANY of its names equals the key of ANY template name (or alias). The key:
// 1. trim the spaces;
// 2. remove a leading run of emoji and symbols (‼️, ⚠️, ⭐), with the spaces
//    between them, then trim again;
// 3. lower-case.
//
// So "‼️Omega-6" matches "omega-6", and "household" matches "Household".
// Only the START is cleaned: a mark at the end or in the middle stays.
// Digits and `%` are not symbols here ("75% Alcohol", "4號電池").

// One emoji or symbol: a pictograph (‼ is one, though Unicode files it as
// punctuation), a symbol of any kind (So, Sm, Sc, Sk: ★, +, $), or the
// joiners an emoji is built with (the emoji variation selector U+FE0F, the
// zero-width joiner U+200D, the keycap U+20E3).
const LEADING_SYMBOLS =
  /^(?:\p{Extended_Pictographic}|\p{S}|\u{FE0F}|\u{200D}|\u{20E3}|\s)+/u

/** The match key of one name (design 6.4) */
export function templateMatchKey(text: string): string {
  return text.trim().replace(LEADING_SYMBOLS, '').trim().toLowerCase()
}
