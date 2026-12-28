// src/lib/backTarget.ts
//
// One rule for every Back button of the app. The rule and the levels come
// from the design `docs/global/navigation/2026-11-30-settings-link-back-levels-design.md`
// and the plan beside it (task B.4).
//
// A change to the levels or the rule must also change the design guide page
// `apps/design/src/content/docs/patterns/back-navigation.mdx`. It explains
// the rule to designers in words. Nothing tests that the two agree.

import type { NavigationEntry } from './navigationHistory'

/**
 * How close a page is to the top of the app. A SMALLER number is HIGHER.
 *
 * | Level | Pages |
 * |---|---|
 * | 1 | Pantry, Shopping, Cooking |
 * | 2 | a vendor's cart |
 * | 3 | an item page, all its tabs |
 * | 4 | the settings menu (`/settings`) |
 * | 5 | settings section pages: General, Members, Activity, the lists, Access tokens |
 * | 6 | one location, tag, vendor, recipe or shelf, all its tabs |
 */
export type PageLevel = 1 | 2 | 3 | 4 | 5 | 6

// The level table. Each pattern is tested on the NORMALISED pathname (see
// `normalisePathname`). The first match wins. `lib/backTarget.levels.test.ts`
// has one row per route of the route tree, so a new route with no row fails
// that test and `tsc`.
const LEVELS: ReadonlyArray<readonly [RegExp, PageLevel]> = [
  [/^\/$/, 1],
  [/^\/cooking$/, 1],
  [/^\/shopping$/, 1],
  [/^\/shopping\/[^/]+$/, 2],
  [/^\/items\/[^/]+(?:\/.*)?$/, 3],
  [/^\/settings$/, 4],
  [/^\/settings\/household$/, 5],
  // The person's Access tokens page, both tabs.
  [/^\/settings\/access-tokens(?:\/.*)?$/, 5],
  [/^\/settings\/household\/[^/]+$/, 5],
  [/^\/settings\/household\/[^/]+\/[^/]+(?:\/.*)?$/, 6],
]

// The pages whose tabs are all one page: one item, or one row of a
// settings section. The first group is the page's id.
const ONE_PAGE = [
  /^\/items\/([^/]+)/,
  // The two tabs of the Access tokens page: the group is the fixed name.
  /^\/settings\/(access-tokens)(?:\/|$)/,
  /^\/settings\/household\/vendors\/([^/]+)/,
  /^\/settings\/household\/tags\/([^/]+)/,
  /^\/settings\/household\/recipes\/([^/]+)/,
  /^\/settings\/household\/shelves\/([^/]+)/,
  /^\/settings\/household\/locations\/([^/]+)/,
  /^\/settings\/household\/nutrients\/([^/]+)/,
  /^\/settings\/household\/effects\/([^/]+)/,
]

/**
 * The pathname of a URL: the part before `?` or `#`. A hash (for example
 * from the skip link `#main-content`) does not change the page.
 */
function pathnameOf(url: string): string {
  return url.split(/[?#]/)[0] ?? url
}

/**
 * The pathname with ONE trailing slash removed, except for `/`. TanStack
 * renders an index route as `/…/tags/`, and a link may say `/…/tags`.
 * Both are one page.
 */
function normalisePathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1)
  }
  return pathname
}

/**
 * The level of a page, or `null` for a page that is never a Back target:
 * `/onboarding`, `/join/<token>`, `/sign-in`, `/sign-up`, any page whose
 * last segment is `new`, and any path no pattern of the table matches.
 * Takes a pathname or a full URL (the search string and the hash are
 * ignored).
 *
 * The patterns match by shape, not by route. So a URL with no route under a
 * known prefix gets that prefix's level: `/settings/household/nope` is 5,
 * `/settings/household/nope/x` is 6, `/shopping/anything` is 2. Such a URL
 * shows the not-found page, and Back treats it as a page at that level.
 */
export function pageLevel(url: string): PageLevel | null {
  const pathname = normalisePathname(pathnameOf(url))
  // No `/new` route exists today. This is a guard, so a future "new" page
  // is never a Back target (the rule from before this plan).
  if (pathname.endsWith('/new')) return null
  for (const [pattern, level] of LEVELS) {
    if (pattern.test(pathname)) return level
  }
  return null
}

/**
 * True when two URLs show one page. The search string is ignored. One page
 * is: the same pathname (with or without a trailing slash), all tabs of one
 * item, or all tabs of one tag, vendor, recipe, shelf or location.
 */
export function isSamePage(url1: string, url2: string): boolean {
  const path1 = normalisePathname(pathnameOf(url1))
  const path2 = normalisePathname(pathnameOf(url2))
  if (path1 === path2) return true
  for (const pattern of ONE_PAGE) {
    const id1 = path1.match(pattern)?.[1]
    const id2 = path2.match(pattern)?.[1]
    if (id1 !== undefined && id1 === id2) return true
  }
  return false
}

// A current page with no level counts as below level 6, so every page with
// a level is higher than it.
const BELOW_EVERY_LEVEL = 7

/**
 * Where Back goes from `current`, and the history after it.
 *
 * `history` is the app's page history, oldest first, with the current
 * page's own entries at the end. `current` is `pathname + searchStr`.
 * `fallback` is the caller's page for "no target found".
 *
 * 1. Entries with no level are ignored (never a target).
 * 2. The current page's own entries at the end are skipped (`isSamePage`).
 * 3. The newest entry left is the opener. A HIGHER opener is the target.
 *    A LOWER opener is the target too (an item opened from a tag's Items
 *    tab returns to that tag). An opener at the SAME level is skipped.
 * 4. Then the first entry HIGHER than the current page is the target.
 *    Entries at the same level or lower are skipped.
 *
 * With a target, the history is cut right after it. With none, Back goes to
 * `fallback` and the history is empty: every entry left is at the same
 * level or lower, so the fallback page could find one of them as its own
 * opener and return to the page the user left (a loop).
 *
 * A pure function: `history` is not changed.
 */
export function backTarget(
  history: readonly NavigationEntry[],
  current: string,
  fallback: string,
): { to: string; history: NavigationEntry[] } {
  const currentLevel = pageLevel(current) ?? BELOW_EVERY_LEVEL
  let openerSeen = false

  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i]
    if (!entry) continue
    const level = pageLevel(entry.url)
    if (level === null) continue
    // The current page's own entries. At the end they are skipped. An
    // older one is at the same level as the current page, so it is never
    // a target either: skipping it changes nothing.
    if (isSamePage(entry.url, current)) continue

    const isOpener = !openerSeen
    openerSeen = true
    if (level < currentLevel || (isOpener && level > currentLevel)) {
      return { to: entry.url, history: history.slice(0, i + 1) }
    }
  }

  return { to: fallback, history: [] }
}
