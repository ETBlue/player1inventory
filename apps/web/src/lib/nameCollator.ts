// One name collator per app language (catalog names, decision D12; plan task
// D.1). Every sort by a shown name uses `compareNames`, so the order is the
// same on every screen.
//
// - `en`: the `en` collation.
// - `tw`: Zhuyin (Bopomofo) order, `zh-TW-u-co-zhuyin`. A browser without
//   that collation silently gives the default `zh-TW` order (stroke count).
//   `resolvedOptions().collation` then is not `'zhuyin'`. The sort still
//   works; only the order differs.
//
// Both use `sensitivity: 'base'` ("milk" and "Milk" compare equal) and
// `numeric: true` ("2 eggs" before "10 eggs"). In a tw app, Latin names
// (an English fallback) come after the TW Mandarin names.
import type { Language } from '@/lib/language'

const COLLATOR_LOCALE: Record<Language, string> = {
  en: 'en',
  tw: 'zh-TW-u-co-zhuyin',
}

const OPTIONS: Intl.CollatorOptions = { sensitivity: 'base', numeric: true }

/**
 * A new collator for one language. `Collator` is a parameter only so a test
 * can act as a browser without Zhuyin; app code calls `nameCollator`.
 */
export function buildNameCollator(
  language: Language,
  Collator: typeof Intl.Collator = Intl.Collator,
): Intl.Collator {
  return new Collator(COLLATOR_LOCALE[language], OPTIONS)
}

const cache = new Map<Language, Intl.Collator>()

/** The collator for one language, built once and then reused. */
export function nameCollator(language: Language): Intl.Collator {
  let collator = cache.get(language)
  if (!collator) {
    collator = buildNameCollator(language)
    cache.set(language, collator)
  }
  return collator
}

/** Compares two shown names in the order of `language`. */
export function compareNames(a: string, b: string, language: Language): number {
  return nameCollator(language).compare(a, b)
}
