import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { backTarget } from '@/lib/backTarget'
import {
  loadNavigationHistory,
  saveNavigationHistory,
} from '@/lib/sessionStorage'

/**
 * The app's Back. `goBack` reads the page history, asks `backTarget`
 * (`lib/backTarget.ts`: the page levels and the one Back rule) where to go,
 * saves the CUT history, and then pushes the target URL.
 *
 * - The cut is saved BEFORE the push. The tracker (`useNavigationTracker`)
 *   runs on the push and reads the saved list. The target is now the last
 *   entry, and it has the same pathname as the push, so the tracker updates
 *   that entry in place (rule R6 of `recordVisit`). Nothing is added.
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
    saveNavigationHistory(result.history)
    router.history.push(result.to)
  }, [router, fallbackPath])

  return { goBack }
}
