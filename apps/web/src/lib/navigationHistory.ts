// src/lib/navigationHistory.ts

/**
 * One page in the app's own page history (`app-navigation-history` in
 * sessionStorage).
 *
 * - `url` is the pathname plus the search string, for example `/?q=milk`.
 * - `index` is TanStack's `__TSR_index` for the browser history entry.
 * - `key` is TanStack's `__TSR_key` (or `key`) for that entry.
 *
 * `index` and `key` are `null` for an entry read from an old list, which
 * stored plain URL strings. They are also `null` until the tracker reads
 * TanStack's fields (plan task B.3).
 */
export interface NavigationEntry {
  url: string
  index: number | null
  key: string | null
}

/** The history keeps at most this many entries. The oldest go first. */
export const MAX_HISTORY_SIZE = 50

/** An entry for a URL with no index and no key, as for an old string list. */
export function entryFromUrl(url: string): NavigationEntry {
  return { url, index: null, key: null }
}

/** `entryFromUrl` for each URL, in order. */
export function entriesFromUrls(urls: readonly string[]): NavigationEntry[] {
  return urls.map(entryFromUrl)
}

/** True when `value` has the shape of a `NavigationEntry`. */
export function isNavigationEntry(value: unknown): value is NavigationEntry {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.url === 'string' &&
    (v.index === null || typeof v.index === 'number') &&
    (v.key === null || typeof v.key === 'string')
  )
}
