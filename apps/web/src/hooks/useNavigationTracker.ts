import { useRouter, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { type NavigationEntry, recordVisit } from '@/lib/navigationHistory'
import {
  loadNavigationHistory,
  saveNavigationHistory,
} from '@/lib/sessionStorage'

/** The visit the router shows now: the URL, TanStack's index and key. */
function visitOf(location: {
  pathname: string
  searchStr?: string
  state: { __TSR_index?: number; __TSR_key?: string; key?: string }
}): NavigationEntry {
  return {
    // Use searchStr (raw query string) not search (parsed object) to get correct URL strings.
    // state.location.search is Record<string,unknown> in TanStack Router v1 — concatenating
    // it with pathname would produce "/[object Object]" instead of "/?q=milk".
    url: location.pathname + (location.searchStr ?? ''),
    // `recordVisit` stores a missing index or key as `null`.
    index: location.state.__TSR_index ?? null,
    key: location.state.__TSR_key ?? location.state.key ?? null,
  }
}

function record(visit: NavigationEntry, firstInDocument: boolean) {
  if (!visit.url.startsWith('/')) return
  const history = loadNavigationHistory()
  const next = recordVisit(history, visit, { firstInDocument })
  if (JSON.stringify(next) === JSON.stringify(history)) return
  saveNavigationHistory(next)
}

/**
 * Global navigation tracker. It records every page visit in the page history
 * (`app-navigation-history` in sessionStorage) with TanStack's `__TSR_index`
 * and `__TSR_key`, and applies the rules of `recordVisit`
 * (`lib/navigationHistory.ts`). So a browser Back cuts the list after the page
 * it lands on, a replace replaces the last entry, and a search change on the
 * same page updates it in place. Must be used once, at the app root.
 *
 * `__TSR_index` and `__TSR_key` are TanStack's own fields on every history
 * entry's state (`@tanstack/history` 1.154.14, `assignKeyAndIndex`). A
 * TanStack upgrade must check them again; `useNavigationTracker.test.tsx`
 * fails if they go.
 *
 * The back/forward cache: a page the browser restores from it keeps its
 * JavaScript, so no new location and no effect runs. Another document may
 * have added pages to the list in the meantime (sessionStorage belongs to the
 * tab). A `pageshow` event with `persisted: true` records the shown location
 * again, as the first location of a document: the list is cut by its key
 * when it holds the page (R2), or the page is appended (R3).
 */
export function useNavigationTracker() {
  const router = useRouter()
  // Three primitive selects, so the effect runs only when one of them
  // changes, not on every render.
  const url = useRouterState({
    select: (state) => visitOf(state.location).url,
  })
  const index = useRouterState({
    select: (state) => visitOf(state.location).index,
  })
  const key = useRouterState({
    select: (state) => visitOf(state.location).key,
  })
  // True until the first effect run of this mount. The tracker is mounted
  // once per document today (in `__root.tsx`), so that run sees the first
  // location of this document (a new tab, a typed URL, a reload, a full
  // redirect). A second mount in one document would count as a new one.
  const firstInDocument = useRef(true)

  useEffect(() => {
    const first = firstInDocument.current
    firstInDocument.current = false
    record({ url, index, key }, first)
  }, [url, index, key])

  useEffect(() => {
    const onPageShow = (event: Event) => {
      if (!(event as PageTransitionEvent).persisted) return
      // `true`: another document may have written the list since this page
      // was cached, so this page's index cannot be compared with the stored
      // ones (the R3 case). R2 still cuts by key when the list holds it.
      record(visitOf(router.state.location), true)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [router])
}
