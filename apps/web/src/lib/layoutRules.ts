// Layout, Sidebar and Navigation all ask these functions which pages are
// full-screen (no sidebar, no bottom bar), so a route move changes one place.

// `/settings/household` or `/settings/household/<section>`, with an optional
// trailing slash. TanStack renders a list route as `/…/tags/`.
const HOUSEHOLD_LIST_PAGE = /^\/settings\/household(?:\/[^/]+)?\/?$/

// Anything below a section: `/settings/household/<section>/<id>…`.
const HOUSEHOLD_DETAIL_PAGE = /^\/settings\/household\/[^/]+\/[^/]+/

// `/settings` and every page below it. `/settingsx` is not one. On mobile
// every page BELOW `/settings` is full-screen (no bottom bar), and each has a
// Back button in its own top bar (owner request, 2026-11-23).
const SETTINGS_PAGE = /^\/settings(?:\/.*)?$/

// `/settings` itself, with an optional trailing slash. It is one of the four
// bottom bar tab pages, so on mobile it shows the bottom bar and has no Back
// button (owner request, 2026-12-05).
const SETTINGS_ROOT_PAGE = /^\/settings\/?$/

// The cart page: `/shopping/<vendorId>`, with an optional trailing slash.
// Not the Shopping list (`/shopping` or `/shopping/`).
const CART_PAGE = /^\/shopping\/[^/]+\/?$/

// The `groupBy` values that open a shelf, vendor or recipe VIEW when the
// search also has an `id` (`routes/index.tsx`, `PantryView`).
const PANTRY_VIEW_GROUPS: ReadonlySet<unknown> = new Set([
  'shelf',
  'vendor',
  'recipe',
])

/**
 * True for a page whose top bar has a Back button and which still had the
 * bottom bar on mobile before 2026-12-05: the cart page, and the Pantry
 * shelf, vendor and recipe views (`/` with `groupBy` and an `id`). The
 * pantry views share the path `/` with the Pantry list, so the search params
 * decide.
 */
function isInnerAppPage(
  pathname: string,
  search: Readonly<Record<string, unknown>>,
): boolean {
  if (CART_PAGE.test(pathname)) return true
  return (
    pathname === '/' &&
    PANTRY_VIEW_GROUPS.has(search.groupBy) &&
    typeof search.id === 'string' &&
    search.id !== ''
  )
}

/**
 * True for `/settings` and every page below it.
 */
export function isSettingsPage(pathname: string): boolean {
  return SETTINGS_PAGE.test(pathname)
}

/**
 * True for `/settings` itself (also `/settings/`), not for a page below it.
 * On mobile it is a bottom bar tab page, like Pantry, Shopping and Cooking.
 * Its visible title is its `<h1>`, so `Layout` adds no sr-only app-name `<h1>`
 * there.
 */
export function isSettingsRootPage(pathname: string): boolean {
  return SETTINGS_ROOT_PAGE.test(pathname)
}

/**
 * True for a household settings list page: `/settings/household` and
 * `/settings/household/<section>`. False for a detail page below a section.
 */
export function isHouseholdSettingsPage(pathname: string): boolean {
  return HOUSEHOLD_LIST_PAGE.test(pathname)
}

/**
 * True when the page hides the sidebar and the bottom bar.
 *
 * `desktop` and `search` are required, so no caller can forget the screen
 * size or the search params. Components pass `useIsDesktop()` and
 * `useLocation().search` (the parsed search params). The answer comes from
 * the router location during render, so the bottom bar is never drawn and
 * then removed.
 *
 * - Onboarding, the join page of an invite link (`/join/<token>`), item
 *   pages and household detail pages are full-screen on every screen.
 * - On desktop, household list pages show the sidebar.
 * - On mobile, every settings page BELOW `/settings` is full-screen: no
 *   bottom bar, and a Back button in the page's own top bar. Until
 *   2026-11-23 only the tags, vendors, recipes and shelves lists were.
 * - `/settings` itself is a bottom bar tab page: on mobile it shows the bottom
 *   bar and has no Back button (owner request, 2026-12-05). From 2026-11-23
 *   to then it was full-screen with a Back button. On desktop it moves to
 *   `/settings/household`.
 * - On mobile, a page with a Back button in its top bar has no bottom bar
 *   (owner request, 2026-12-05): the cart page (`/shopping/<vendorId>`) and
 *   the Pantry shelf, vendor and recipe views (`/?groupBy=…&id=…`). On
 *   desktop these keep the sidebar.
 */
export function isFullscreenPage(
  pathname: string,
  options: { desktop: boolean; search: Readonly<Record<string, unknown>> },
): boolean {
  if (pathname === '/onboarding') return true
  // The join page (households H5b, decision T25). A person who opens an
  // invite link may have no household data yet, so the sidebar would only
  // show empty places.
  if (pathname.startsWith('/join/')) return true
  if (pathname.startsWith('/items/')) return true
  if (HOUSEHOLD_DETAIL_PAGE.test(pathname)) return true
  if (options.desktop) return false
  if (isSettingsRootPage(pathname)) return false
  return isSettingsPage(pathname) || isInnerAppPage(pathname, options.search)
}
