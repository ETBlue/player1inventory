import { useRouterState } from '@tanstack/react-router'
import { useEffect } from 'react'
import { entryFromUrl, MAX_HISTORY_SIZE } from '@/lib/navigationHistory'
import {
  loadNavigationHistory,
  saveNavigationHistory,
} from '@/lib/sessionStorage'

/**
 * Global navigation tracker that records ALL page visits as full URLs (pathname + search).
 * When params change on the same page, updates the last entry in place rather than appending.
 * Must be used at app root to track every navigation.
 */
export function useNavigationTracker() {
  const currentUrl = useRouterState({
    // Use searchStr (raw query string) not search (parsed object) to get correct URL strings.
    // state.location.search is Record<string,unknown> in TanStack Router v1 — concatenating
    // it with pathname would produce "/[object Object]" instead of "/?q=milk".
    select: (state) =>
      state.location.pathname + (state.location.searchStr ?? ''),
  })

  useEffect(() => {
    if (!currentUrl.startsWith('/')) return

    const history = loadNavigationHistory()
    const lastEntry = history[history.length - 1]?.url
    const lastPathname = lastEntry?.split('?')[0]
    const currentPathname = currentUrl.split('?')[0]

    if (lastEntry === currentUrl) {
      // Exact same URL — no change needed
      return
    }

    if (lastPathname === currentPathname) {
      // Same page, params changed — update last entry in place
      // No index and no key yet: the tracker reads TanStack's fields in plan
      // task B.3.
      history[history.length - 1] = entryFromUrl(currentUrl)
    } else {
      // Different page — append new entry
      history.push(entryFromUrl(currentUrl))
      if (history.length > MAX_HISTORY_SIZE) history.shift()
    }

    saveNavigationHistory(history)
  }, [currentUrl])
}
