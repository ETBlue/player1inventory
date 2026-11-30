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

/** The pathname of a URL: the part before `?`. */
function pathnameOf(url: string): string {
  return url.split('?')[0] ?? url
}

/** Appends `entry` and keeps only the newest `MAX_HISTORY_SIZE` entries. */
function appendCapped(
  history: readonly NavigationEntry[],
  entry: NavigationEntry,
): NavigationEntry[] {
  return [...history, entry].slice(-MAX_HISTORY_SIZE)
}

/**
 * Adds one visit to the page history and returns the new list. A pure
 * function: the list it is given is not changed.
 *
 * `visit` comes from `router.state.location`: the URL, TanStack's
 * `__TSR_index` and `__TSR_key`. A missing index or key is stored as `null`.
 * (`JSON.stringify` drops an `undefined` field, and the loader refuses an
 * entry with a missing field, so one such entry would empty the history.)
 *
 * `firstInDocument` is true for the first location the tracker sees after the
 * page loads. The rules, from the plan
 * `docs/global/navigation/2026-11-30-settings-link-back-levels-plan.md`. They
 * keep the plan's numbers, but run in this order, and the first match wins:
 * R1, R2, R3, R6, R4, R5, R7.
 *
 * - R1: the last entry has the visit's key: a re-render or a reload. Set
 *   its url and index.
 * - R2: an older entry has the visit's key: the browser's Back (or Go) to
 *   an entry the list holds. Cut the list after it, and set its url.
 * - R3: the first location of a new document: append. Its index restarted
 *   at 0, so the index says nothing.
 * - R6: the last entry has the same pathname: a push that changes only the
 *   search, or the push of an in-app Back to the URL it just cut to. Replace
 *   the last entry. It runs before R4 and R5, because the entry an in-app
 *   Back cut to may carry an index from an older document. Compared by
 *   index, the push would look like a browser Back and cut the opener away.
 * - R4: the last entry has the visit's index: a TanStack `replace`. Replace
 *   the last entry with the visit.
 * - R5: the visit's index is smaller than the last entry's: the browser's
 *   Back to an entry the list no longer holds. Keep the entries up to the
 *   newest one whose index is at most the visit's, or up to the newest one
 *   with no index (an old entry is older than every entry with one). If that
 *   one has the same index, the visit takes its place; else the visit is
 *   appended. No such entry: the list is only the visit.
 * - R7: anything else: append.
 *
 * A `null` key never matches (R1, R2), and a `null` index is never compared
 * (R4, R5). So entries read from an old string list only take part in R5
 * (where they are kept), R6 and R7.
 */
export function recordVisit(
  history: readonly NavigationEntry[],
  visit: NavigationEntry,
  { firstInDocument }: { firstInDocument: boolean },
): NavigationEntry[] {
  const next: NavigationEntry = {
    url: visit.url,
    index: visit.index ?? null,
    key: visit.key ?? null,
  }
  const lastPosition = history.length - 1
  const last = history[lastPosition]

  if (last === undefined) return [next]

  // R1 and R2: the browser already knows this entry.
  if (next.key !== null) {
    for (let i = lastPosition; i >= 0; i--) {
      const entry = history[i]
      if (entry?.key === next.key) {
        return [
          ...history.slice(0, i),
          { url: next.url, index: next.index, key: entry.key },
        ]
      }
    }
  }

  // R3
  if (firstInDocument) return appendCapped(history, next)

  // R6, before R4 and R5 (see the comment above the function)
  if (pathnameOf(last.url) === pathnameOf(next.url)) {
    return [...history.slice(0, lastPosition), next]
  }

  // R4 and R5 compare indexes. A `null` index is never compared: an old
  // entry, or a visit with no index, goes on to R6 or R7. Without the
  // `next.index` check, JavaScript reads a `null` visit index as 0 in `<`
  // and R5 would cut the list. The `last.index` check is there for the types
  // only: with a `null` last index, `===` is false and `n < null` is false
  // for every index n >= 0, so the answer is the same without it.
  if (next.index !== null && last.index !== null) {
    // R4
    if (last.index === next.index) {
      return [...history.slice(0, lastPosition), next]
    }
    // R5
    if (next.index < last.index) {
      for (let i = lastPosition; i >= 0; i--) {
        const entry = history[i]
        if (entry === undefined) continue
        // An old entry with no index is older than every entry with one.
        // Keep it and everything before it.
        if (entry.index === null) {
          return [...history.slice(0, i + 1), next]
        }
        if (entry.index === next.index) {
          return [...history.slice(0, i), next]
        }
        if (entry.index < next.index) {
          return [...history.slice(0, i + 1), next]
        }
      }
      return [next]
    }
  }

  // R7
  return appendCapped(history, next)
}
