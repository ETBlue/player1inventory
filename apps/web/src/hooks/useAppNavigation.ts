import { useNavigate, useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { isSamePage } from '@/lib/backTarget'
import {
  loadNavigationHistory,
  saveNavigationHistory,
} from '@/lib/sessionStorage'

// Extract pathname from a full URL string (strips search params)
function getPathname(url: string): string {
  return url.split('?')[0] ?? url
}

export function useAppNavigation(fallbackPath?: string) {
  const router = useRouter()
  const navigate = useNavigate()

  const goBack = useCallback(() => {
    // Read fresh history from sessionStorage to ensure cross-tab/cross-component consistency
    const history = loadNavigationHistory()
    const currentPathname = router.state.location.pathname

    // Filter out same-page navigation and "new" pages to find the previous different page
    let previousUrl: string | undefined
    for (let i = history.length - 1; i >= 0; i--) {
      const entry = history[i]?.url
      const entryPathname = getPathname(entry ?? '')
      if (
        entry &&
        entryPathname !== currentPathname &&
        !isSamePage(entry, currentPathname) &&
        !entryPathname.endsWith('/new')
      ) {
        previousUrl = entry
        break
      }
    }

    if (previousUrl) {
      // Remove all same-page entries, current page, and "new" pages from history
      const newHistory = history.filter(({ url }) => {
        const entryPathname = getPathname(url)
        return (
          !isSamePage(url, currentPathname) &&
          entryPathname !== currentPathname &&
          !entryPathname.endsWith('/new')
        )
      })
      saveNavigationHistory(newHistory)
      // Use router.history.push to navigate to the full URL (preserving search params)
      router.history.push(previousUrl)
    } else {
      // No valid previous page - use fallback or default to home
      navigate({ to: fallbackPath || '/' })
    }
  }, [navigate, router, fallbackPath])

  return { goBack }
}
