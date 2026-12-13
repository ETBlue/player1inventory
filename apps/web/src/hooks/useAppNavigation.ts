import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { backTarget, isSamePage } from '@/lib/backTarget'
import {
  loadNavigationHistory,
  saveNavigationHistory,
} from '@/lib/sessionStorage'

/**
 * The app's Back. `goBack` reads the page history, asks `backTarget`
 * (`lib/backTarget.ts`: the page levels and the one Back rule) where to go,
 * pushes the target URL, and saves the CUT history when that push lands.
 *
 * - The cut is saved only when the push really happens. A blocker
 *   (`NoteDraftGuard`'s TanStack `useBlocker`) can hold the push and show a
 *   dialog; after **Cancel** the push never happens, and the stored history
 *   must stay as it was. Until 2026-12-13 the cut was saved BEFORE the push,
 *   so after Cancel the current page was missing from the history: the next
 *   page opened from it had the wrong opener, and a Back there went to an
 *   older page or to the fallback
 *   (`docs/global/bugs/2026-12-13-bug-goback-after-cancel.md`).
 * - How: a one-time `router.history.subscribe` listener. The history calls
 *   it for the next navigation, before the router renders it, so it saves
 *   the cut before the tracker (`useNavigationTracker`, an effect after the
 *   render) records the new page. The target is then the last entry, with
 *   the same pathname as the push, so the tracker updates that entry in
 *   place (rule R6 of `recordVisit`). Nothing is added.
 * - The listener saves only when that next navigation shows the page of
 *   `to` (`isSamePage`, so an encoded search string still matches). Any
 *   other navigation (after Cancel the person follows a link, say) only
 *   removes the listener. After **Discard** the held push runs, and the listener
 *   saves the cut.
 * - The fallback is pushed with `router.history.push` too, so a fallback with
 *   a search string (for example the cart's `/shopping?sort=recent&dir=desc`)
 *   keeps it. With the fallback the history is empty, so the tracker starts
 *   again from the fallback page.
 *
 * @param fallbackPath where Back goes when no page in the history is a
 *   target. Default `/`.
 */
export function useAppNavigation(fallbackPath?: string) {
  const router = useRouter()

  const goBack = useCallback(() => {
    // Read the history fresh from sessionStorage: the tracker writes it on
    // every visit, after this hook last rendered.
    const { pathname, searchStr } = router.state.location
    const result = backTarget(
      loadNavigationHistory(),
      pathname + (searchStr ?? ''),
      fallbackPath || '/',
    )
    const unsubscribe = router.history.subscribe(({ location }) => {
      unsubscribe()
      if (isSamePage(location.pathname + location.search, result.to)) {
        saveNavigationHistory(result.history)
      }
    })
    router.history.push(result.to)
  }, [router, fallbackPath])

  return { goBack }
}
