interface OnboardingRedirectInput {
  allLoaded: boolean
  isEmpty: boolean
  mode: 'local' | 'cloud'
  offline: boolean
  pathname: string
  dismissed: boolean
}

/**
 * Decides whether to send the user to the onboarding page.
 *
 * The offline rule is the important one. Offline, an empty cache is not the
 * same as an empty account. Redirecting then looks to the user like their
 * data was deleted.
 */
export function shouldRedirectToOnboarding({
  allLoaded,
  isEmpty,
  mode,
  offline,
  pathname,
  dismissed,
}: OnboardingRedirectInput): boolean {
  if (!allLoaded) return false
  if (!isEmpty) return false
  if (mode === 'cloud' && offline) return false
  if (pathname === '/onboarding') return false
  // The join page of an invite link (households H5b, decision T25). A
  // brand-new person who opens the link has an empty catalog, so without
  // this they would be sent away from the link before they could join.
  if (pathname.startsWith('/join/')) return false
  // A Settings page (catalog templates plan PR T2). A "Clear & import"
  // restore and the household purges empty the catalog for a moment, in
  // cloud mode too since the redirect works there; the import must finish on
  // the page that started it, not on /onboarding.
  if (pathname === '/settings' || pathname.startsWith('/settings/')) {
    return false
  }
  if (dismissed) return false
  return true
}
