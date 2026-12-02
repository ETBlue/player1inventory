// src/lib/sessionStorage.ts
import {
  entryFromUrl,
  isNavigationEntry,
  type NavigationEntry,
} from './navigationHistory'

// Navigation history (sessionStorage)
const NAVIGATION_HISTORY_KEY = 'app-navigation-history'

/**
 * Reads the page history. A plain URL string (the old format, before the
 * history kept TanStack's index and key) is read as an entry with no index
 * and no key. A list may mix the two. Anything else gives `[]`.
 */
export function loadNavigationHistory(): NavigationEntry[] {
  try {
    const stored = sessionStorage.getItem(NAVIGATION_HISTORY_KEY)
    if (!stored) return []

    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) {
      return []
    }

    const entries: NavigationEntry[] = []
    for (const item of parsed) {
      if (typeof item === 'string') {
        entries.push(entryFromUrl(item))
      } else if (isNavigationEntry(item)) {
        entries.push({ url: item.url, index: item.index, key: item.key })
      } else {
        return []
      }
    }
    return entries
  } catch (error) {
    console.error(
      'Failed to load navigation history from sessionStorage:',
      error,
    )
    return []
  }
}

export function saveNavigationHistory(history: NavigationEntry[]): void {
  try {
    sessionStorage.setItem(NAVIGATION_HISTORY_KEY, JSON.stringify(history))
  } catch (error) {
    console.error('Failed to save navigation history to sessionStorage:', error)
  }
}
