# Plan: a settings link on item tabs, and one Back rule

Date: 2026-11-30. Status: ✅ Built (tasks B.1–B.11), not merged, not deployed.
Design: `2026-11-30-settings-link-back-levels-design.md` (same folder, approved by the owner).
Brainstorming log: `2026-11-30-brainstorming-settings-link-back-levels.md` (decisions 1–9).
Branch: `feature/settings-link-back-levels`, worktree
`.worktrees/feature-settings-link-back-levels`, from `develop` at `eb697c3e`; rebased onto
`develop` at `f2b39590` in task B.11 (catalog names PR 3 #464, the PR format #465).
Web only. No server change, no Dexie change, no GraphQL change.

> **For the agent that runs this plan.** Use `superpowers:subagent-driven-development`.
> One task per subagent, in order (each task needs the one before it). Every task is TDD:
> write the failing test, see it fail, write the code, see it pass, run the mutation check,
> run the Verification Gate, commit. Every brief must pass down the plain-English rule and
> the report structure of root `CLAUDE.md` (*Pull Requests and Agent Reports*), and must ask
> what this plan got wrong.

## What the user gets

Once merged AND deployed (merged alone gives nothing):

1. On an item's **Tags**, **Vendors** and **Recipes** tabs, a gear icon in the top bar, left
   of Save. It opens Settings › Tags, › Vendors or › Recipes (the list). It is hidden on
   Info, Stock and Log. With an unsaved change, the "discard unsaved changes?" dialog shows
   first.
2. **One Back rule on every Back button, on mobile and desktop.** Back goes to the page the
   user came from, but skips pages at the same level or lower. Settings is lower than every
   other page. So: item Tags tab → gear → Tags list → a tag → Back → Back → the item tab →
   Back → Pantry (with its search string).
3. The desktop household sidebar's Back now returns to an item page too (before, only to
   Pantry, Shopping or Cooking).
4. The browser's own Back button no longer makes a loop between an item and settings.
5. A cart's Back returns to the Shopping list as the user left it (sort and direction).
   Before, it always opened `/shopping?sort=recent&dir=desc`.
6. A location's people page (cloud) has the same Back as every other page. Today it is a
   fixed link to the Locations list (owner answer 2026-11-30).

## What the developer gets

| DX gain | Specifics |
|---|---|
| One rule instead of two | `backTarget(history, current, fallback)` in `apps/web/src/lib/backTarget.ts` replaces `useAppNavigation`'s "newest other page" loop and `lastAppPage` (`lib/layoutRules.ts`) |
| Less code | `hooks/useBackToAppPage.ts`, `lastAppPage`, `APP_PAGE` and the `lastAppPage` tests are deleted. Two Back hooks become one |
| Rules tested on plain arrays | `backTarget` and `recordVisit` are pure functions; their tests need no router |
| A new route cannot be forgotten | `lib/backTarget.levels.test.ts` has a row per route full path; a new route file with no row fails `tsc` (the test pass of `pnpm build`) AND the test run |
| A failure with a name | the tracker reads TanStack's own `__TSR_index` and `__TSR_key`, so a browser Back is told apart from a click |
| Designers can read the rule | a design guide page, *Patterns › Back Navigation* (task B.10, design decision 13) |

**Costs, said plainly:**

- Every Back button now depends on one level table. A wrong level for a new page makes its
  Back skip a page or stop too early. The route test catches a MISSING row, not a WRONG
  level.
- The tracker now depends on two fields of TanStack's private history state
  (`__TSR_index`, `__TSR_key`). They are typed (`ParsedHistoryState` in
  `@tanstack/history` 1.154.14) but carry a "TODO: Remove in v2" note for `key`. A TanStack
  upgrade must re-check them; the tracker integration tests in task B.3 fail if they go.
- The stored history grows from strings to objects. Old lists are still read.
- The design guide page is a second copy of the rule in words. Nothing tests that it
  matches the code.

## Facts checked in the code (2026-11-30)

### `@tanstack/history` 1.154.14 (read in `node_modules/.pnpm/@tanstack+history@1.154.14/…/dist/esm/index.js`)

| Fact | Where |
|---|---|
| Every entry's state holds `__TSR_index`, `key` and `__TSR_key` (a random key, new on every push AND every replace) | `assignKeyAndIndex` |
| `push` sets `__TSR_index` = current + 1; `replace` keeps the current index | `createHistory().push` / `.replace` |
| The browser's Back / Forward / Go restore the entry's OWN state (index and key), and notify `BACK` / `FORWARD` / `GO` | `onPushPopEvent` |
| **A first load with no state** (a new tab, a typed URL, Playwright's `page.goto`, a full redirect such as Clerk's) gets `__TSR_index: 0` and a new key | `createBrowserHistory`, the `replaceState` when `!win.history.state?.__TSR_key` |
| **A reload keeps the entry's state**, so the same index and the same key | the browser keeps `history.state`; the code above does not run |
| `router.state.location.state` carries these fields (`ParsedLocation.state: ParsedHistoryState`) | `@tanstack/router-core` 1.158.0, `router.js` `parseLocation` |
| Memory history (tests) keeps one state per entry and supports `back()`, so a test can drive push / replace / back | `createMemoryHistory` |
| `router.history.push(url)` always adds an entry, even for the URL already shown | `createHistory().push` (no same-URL check; the check in `commitLocation` applies to `navigate` only) |

**What this means for the design's tracker rule.** The design says "a smaller index cuts".
That is wrong in one common case: a first load restarts the index at 0. Every `page.goto`
in E2E, every typed URL and every full redirect would cut the list to one entry. So the
plan also stores the KEY, and uses "first location of this document" (see B.2). See *What
the design got wrong*.

### Route full paths (46, `FileRoutesByFullPath` in `apps/web/src/routeTree.gen.ts`)

There is **no `…/new` route** today (`git ls-files | grep -i new.tsx` is empty). The rule
"a path ending in `/new` is never a target" is kept as a guard and tested on a made-up path.

| Level | Full paths (as in `FileRoutesByFullPath`) | Pattern on the normalised pathname |
|---|---|---|
| 1 | `/`, `/cooking`, `/shopping`, `/shopping/` | `^/$`, `^/cooking$`, `^/shopping$` |
| 2 | `/shopping/$vendorId` | `^/shopping/[^/]+$` |
| 3 | `/items/$id`, `/items/$id/`, `…/stock`, `…/tags`, `…/vendors`, `…/recipes`, `…/log`, `/items/$id/relation/`, `/items/$id/relation/$` (both redirect with `replace`) | `^/items/[^/]+(?:/.*)?$` |
| 4 | `/settings/` | `^/settings$` |
| 5 | `/settings/household/`, `…/members`, `…/activity`, and `…/{locations,recipes,shelves,tags,vendors}` with and without the trailing slash | `^/settings/household$`, `^/settings/household/[^/]+$` |
| 6 | `…/locations/$id`, `…/recipes/$id` (+ `/`, `/items`), `…/shelves/$shelfId` (+ `/`, `/items`, `/filters`), `…/tags/$id` (+ `/`, `/items`), `…/vendors/$id` (+ `/`, `/items`) | `^/settings/household/[^/]+/[^/]+(?:/.*)?$` |
| none | `/onboarding`, `/join/$token`, `/sign-in`, `/sign-up`, any path whose last segment is `new`, anything unknown | — |

"Normalised" = the pathname with ONE trailing slash removed, except `/`. TanStack renders
index routes as `/…/tags/` (comment in `lib/layoutRules.ts`), so without this
`/settings/household/tags/` would have no level.

### Every Back caller today, and its fallback (keep each fallback)

19 source files call `useAppNavigation(`, 2 call `useBackToAppPage(`, 2 have their own Back
(the cart, the location page). Count with the commands in *Counts*. After the plan: 23
source files call `useAppNavigation(` and none calls `useBackToAppPage(`.

| Caller | Fallback today | After |
|---|---|---|
| `components/shared/LayoutInnerPages/LayoutInnerPages.tsx` (default Back) | `/` | same, new rule |
| `routes/items/$id.tsx` (layout, guarded) | `/` | same |
| `routes/items/$id/index.tsx` (after save / delete) | `/` (no argument) | same |
| `routes/settings/household/{tags,vendors,recipes}/$id.tsx` (layouts, guarded) | the section list | same |
| `routes/settings/household/{tags,vendors,recipes}/$id/index.tsx` (after save) | `/` (no argument) | same (see *Other insights*) |
| `routes/settings/household/shelves/$shelfId.tsx` and `$shelfId/index.tsx` | `/settings/household/shelves` | same |
| `routes/settings/household/{index,members,activity}.tsx` and the 5 list `index.tsx` (mobile Back, `lg:hidden`) | `/settings` | same |
| `components/global/Sidebar/HouseholdSidebar.tsx` (desktop) | `useBackToAppPage` → `lastAppPage` → `/` | `useAppNavigation('/')` |
| `routes/settings/index.tsx` (mobile menu) | `useBackToAppPage` → `/` | `useAppNavigation('/')` |
| `routes/shopping/$vendorId.tsx` (cart) | none: always `navigate({ to: '/shopping', search: { sort: 'recent', dir: 'desc' } })` | `useAppNavigation('/shopping?sort=recent&dir=desc')` |
| `routes/settings/household/locations/$id.tsx` (cloud only; about line 300) | none: a plain `<Link to="/settings/household/locations">` | `useAppNavigation('/settings/household/locations')`, level 6 (owner answer 2026-11-30, design decision 10) |

**The fallback stays per caller**, as the design asks ("keep today's per-page fallback"). The
design's summary of it ("the section list for a detail page, `/settings` for a section
page, `/` for anything else") is not exactly today's: the detail Info tabs use `/`, and the
desktop sidebar uses `/`. The sidebar MUST keep `/`: on desktop `/settings` is a
`<Navigate replace>` to `/settings/household`, so a `/settings` fallback from General would
go nowhere.

### Back buttons this plan does not change, and why

Checked by reading the code (2026-11-30). Found with
`git grep -nE "common.goBack|navigation.back|<ArrowLeft|ChevronLeft|t\(['\"][a-zA-Z.]*[bB]ack['\"]\)|aria-label=\"(Go )?[bB]ack\"" -- apps/web/src ':!*.test.*' ':!*.stories.*' ':!*.md'`.

| Control | What it does | Why it stays |
|---|---|---|
| `components/pantry/RecipeDetailView.tsx` (~:328), `ShelfDetailView.tsx` (~:482), `VendorDetailView.tsx` (~:307): **Go back** | `navigate({ to: '/', search: { groupBy: 'recipe' / 'shelf' / 'vendor' } })` | a view inside the pantry page: the pathname stays `/`, so it is the same page and level 1. The tracker updates the `/` entry in place (R6). The rule would add nothing |
| `components/onboarding/TemplateOverview`, `TemplateItemsBrowser`, `TemplateVendorsBrowser`: **Back** (`onboarding.templateOverview.back`) | `onBack` → `handleNavigate(step)` → `setCurrentStep` in `routes/onboarding.tsx` | steps inside one page (`/onboarding`); no URL changes, and `/onboarding` has no level |
| `components/global/Sidebar/UserSidebar.tsx`: **Back** (`navigation.back`) | `onBack` closes the user panel and shows the main sidebar again | no navigation at all |
| `routes/settings/household/activity.tsx` (~:72), the no-access state: link **Back to the household** (`settings.household.activity.back`) | `<Link to="/settings/household">` | found by this check, not in the owner's list. A fixed link on an error screen to a sibling page at the same level (5). The rule would skip General (same level) and leave the page the user wanted. A plain link is right here |
| `AlertDialogCancel` **Nevermind** (`common.back`; the design first called it "Back") in `routes/cooking.tsx` (~:910, ~:954) and `routes/shopping/$vendorId.tsx` (~:658, ~:706) | closes a confirm dialog | found by this check. No navigation |
| `ChevronLeft` in `components/item/LocationPager` and `routes/cooking.tsx` (~:614) | the previous location page; expand or collapse a recipe | not a Back |

The owner's list was right on all three. Two more were found (the Activity no-access link and
the dialog Cancel buttons); neither should change.

**Also found:** the three pantry group views and the mobile Shelves list Back
(`routes/settings/household/shelves/index.tsx` ~:307) use a hard-coded English
`aria-label="Go back"`, not `t('common.goBack')`. So in TW their accessible name stays
English. Out of scope here; listed under *Known gaps*.

## The rules, exactly

### The stored history (`app-navigation-history`, sessionStorage)

```ts
// apps/web/src/lib/navigationHistory.ts
export interface NavigationEntry {
  url: string          // pathname + searchStr, as today
  index: number | null // __TSR_index; null for an entry read from an old string list
  key: string | null   // __TSR_key (or key); null for an old entry
}
```

- `loadNavigationHistory(): NavigationEntry[]`. A stored array of strings is read as
  `{ url, index: null, key: null }` each. A stored array of valid entry objects is read as
  is. A mix of strings and entries is read too (each item mapped). Anything else gives `[]`,
  as today.
- `saveNavigationHistory(entries: NavigationEntry[])` writes objects. `useMyHouseholds`'
  `saveNavigationHistory([])` is unchanged.
- At most 50 entries (`MAX_HISTORY_SIZE`), as today.

### `recordVisit(history, visit, { firstInDocument })` — what the tracker does

`visit = { url, index, key }` from `router.state.location` (`pathname + searchStr`,
`state.__TSR_index`, `state.__TSR_key ?? state.key`). A missing index or key is stored as
`null` (`recordVisit` does this itself). The rules keep these numbers, but run in this
**order: R1, R2, R3, R6, R4, R5, R7**. The first match wins:

| # | When | Then | Why |
|---|---|---|---|
| R1 | `visit.key` is not null and the last entry has it | set its `url` (and `index`) | a re-render or a reload of the same entry |
| R2 | `visit.key` is not null and an OLDER entry has it | cut the list right after it, set its `url` | the browser's Back / Go to an entry we still hold (design decision 7) |
| R3 | `firstInDocument` | append | a new document entry: its index restarted at 0, so the index says nothing |
| R4 | last entry's `index` equals `visit.index` | replace the last entry with the visit | a TanStack `replace`: `<Navigate replace>` on desktop `/settings`, the `relation/` redirects, `useUrlSearchAndFilters`' `router.history.replace` |
| R5 | last entry's `index` is a number and `visit.index` is smaller | keep the entries up to the newest one whose `index` ≤ `visit.index`, or up to the newest one with NO index (an old entry is older than every entry with one); if that one has the same index, set its url and key; else append the visit. No such entry: the list becomes `[visit]` | the browser's Back to an entry the list no longer holds (it was cut by an in-app Back) |
| R6 | last entry's pathname equals the visit's | set the last entry's url, index and key | a push that changes only the search (today's rule); also the push of an in-app Back to the URL it just cut to. **Runs before R4 and R5** (B.2 review, 2026-11-30): the entry an in-app Back cut to may carry an index from an OLDER document, so by index the push looks like a browser Back, and R5 cut the opener away. Example: `[/ (0,a), milk(1,b), tags(2,c)]` + push `tags(1,e)` gave `[/, tags]`; now `[/, milk, tags(1,e)]` |
| R7 | otherwise | append (drop the oldest above 50) | a link, or the browser's Forward |

`firstInDocument` is `true` for the first effect run of the tracker's mount (a `useRef`).
The tracker is mounted once, in `routes/__root.tsx` (`useNavigationTracker()`, line 70).

### `backTarget(history, current, fallback)` — what every Back does

```ts
// apps/web/src/lib/backTarget.ts
export type PageLevel = 1 | 2 | 3 | 4 | 5 | 6
export function pageLevel(pathname: string): PageLevel | null
export function isSamePage(url1: string, url2: string): boolean  // moved from hooks/useAppNavigation.ts
export function backTarget(
  history: NavigationEntry[], current: string, fallback: string,
): { to: string; history: NavigationEntry[] }
```

Smaller number = higher. `current` is `pathname + searchStr`.

1. Ignore every entry with no level (onboarding, join, sign-in, sign-up, `…/new`, unknown).
2. Drop the trailing entries that are the same page as `current` (`isSamePage`: the same
   normalised pathname, or both under one `/items/<id>`, or both under one
   `/settings/household/<section>/<id>` for all five sections; locations is new).
3. The newest entry left is the **opener**. Opener higher than `current`: target. Opener
   LOWER: target too (owner answer 5). Opener at the same level: skip it.
4. Walk on, newest first: the first entry HIGHER than `current` is the target. Entries at
   the same level or lower are skipped.
5. A current page with no level counts as below level 6.
6. Target at position `i`: `{ to: entry.url, history: history.slice(0, i + 1) }` (the cut).
   No target: `{ to: fallback, history: [] }`.

**Why the fallback empties the list.** Every entry left is at the same level or lower, and
not the opener. Kept, the fallback page could find one of them as its own opener (the
exception) and return to the page the user left: a loop. With `[]` the tracker starts again
from the fallback page.

`useAppNavigation(fallback).goBack()` = `loadNavigationHistory()` → `backTarget` →
`saveNavigationHistory(result.history)` → `router.history.push(result.to)`. The fallback is
pushed with `router.history.push` too (it was `navigate({ to })`), so a fallback with a
search string works (the cart's).

**The in-app Back does not re-add the page it left.** The push lands on the URL of the new
last entry. R6 updates that entry's index and key in place; nothing is appended.

## Counts (re-measure; do not quote)

Measured 2026-11-30 at `afc3b9fd`.

```bash
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels
# source files that call useAppNavigation( (the hook itself excluded): 19
git grep -lE "useAppNavigation\(" -- apps/web/src ':!*.test.*' ':!*.stories.*' ':!*.md' | grep -v hooks/useAppNavigation.ts | wc -l
# source files that call useBackToAppPage(: 2 (HouseholdSidebar.tsx, routes/settings/index.tsx); 0 after B.6
git grep -lE "useBackToAppPage\(" -- apps/web/src ':!*.test.*' ':!*.md' | grep -v hooks/useBackToAppPage.ts
# test files that touch the history or the Back hooks: 26
git grep -lE "app-navigation-history|saveNavigationHistory|loadNavigationHistory|useAppNavigation|lastAppPage|useNavigationTracker" -- 'apps/web/src/*.test.*' | wc -l
# route full paths the level test must list: 46
awk '/^export interface FileRoutesByFullPath/,/^}/' apps/web/src/routeTree.gen.ts | grep -c "^  '"
# E2E specs that press a Back button
grep -rlnE "'Go back'|name: 'Back'|page.goBack\(" e2e | sort
```

### Tests that pin today's Back and WILL change

| File | Test | Today | After | Right to change? |
|---|---|---|---|---|
| `components/global/Sidebar/HouseholdSidebar.test.tsx` | `user goes Back to the last shopping cart, skipping newer non-app pages` (history `/cooking`, `/shopping/v1?q=milk`, `/items/i1`, shelves) | the cart | `/items/i1` | yes, owner answer 3. Rename to `user goes Back to the item page they came from` |
| `routes/settings/index.test.tsx` | `user goes Back from the settings page to the last cart they saw` (same history, then `/settings`) | the cart | `/items/i1` | yes, owner answers 3 and 4. Rename to `user goes Back from the settings menu to the item page they came from` |
| `hooks/useAppNavigation.test.ts` | the three fallback tests (`mockNavigate` called with `{ to }`) | `navigate` | `router.history.push(fallback)` | yes, the fallback now carries a search string |
| `hooks/useAppNavigation.test.ts` | `isSamePage` block | imports from the hook | moves to `lib/backTarget.test.ts` | yes, the function moves |
| `hooks/useNavigationTracker.test.ts` | all 4 (string `useRouterState` stub) | strings | rewritten on a memory router, as `useNavigationTracker.test.tsx` (B.3) | yes: a string stub cannot carry the index or the key |
| `lib/sessionStorage.test.ts` | `returns empty array when array contains non-strings` | `[]` | entry objects are valid now; the test changes to "an array with an invalid item" | yes |
| `lib/layoutRules.test.ts` | `describe('lastAppPage')` (4 tests) | — | deleted with the function | yes |
| `routes/settings/household/locations/$id.cloud.test.tsx` (~:832, `user sees that they have no access`) and `index.cloud.test.tsx` (~:640, ~:680, the two "open the people page" tests) | they find `getByRole('link', { name: 'Back to locations' })` as a "page has rendered" mark | a link | a button with the same name | yes, owner answer 2026-11-30: Back follows the rule, so it is a button, like every other Back |

### Tests that pin today's Back and must STAY green (run them; do not edit)

Each seeds a plain string list, which B.1 keeps readable. The new rule gives the same answer:

| File | Tests |
|---|---|
| `components/global/Sidebar/Sidebar.test.tsx` | `user goes Back to the last pantry page, with its search string` (General is the same level, skipped), `user goes Back to the pantry when the history holds only settings pages` (fallback `/`) |
| `routes/settings/household/index.test.tsx` | `user goes back from the household config page to the settings menu` |
| `routes/items/$id.test.tsx` | lines 839, 878, 961 (`back button skips tab navigation and goes to previous app page`) |
| `routes/settings/household/{tags,vendors,recipes}/$id.test.tsx`, `shelves/$shelfId/index.test.tsx`, `tags.test.tsx`, `unsavedDialogSave.cloud.test.tsx` | every test that seeds `app-navigation-history` |
| `routes/items/$id.tabs.test.tsx`, `$id/saveStays*.test.tsx`, `saveTopBar.test.tsx`, `unsavedDialogSave.test.tsx` | seed `['/']` |
| `hooks/useMyHouseholds.test.tsx` | the 4 history tests (read the raw string; nothing writes in them) |
| `components/shared/LayoutInnerPages/LayoutInnerPages.test.tsx`, `routes/settings/household/{vendors,tags/index}.test.tsx`, `routes/__root.*.test.tsx` | mock the hooks; unchanged |

### E2E specs that press Back (all must stay green)

| Spec | What it does | Effect of the new rule |
|---|---|---|
| `settings-global-pages.spec.ts:340` | Cooking → 🏠 → General → sidebar Back → the Cooking URL | same (Cooking is the opener) |
| `settings/tags.spec.ts:636` | list → tag → Items tab → Go back → list | same |
| `settings/tags.spec.ts:883` | tag page → `page.goBack()` | the tracker now cuts (R2) |
| `item-list-state-restore.spec.ts` (4 Backs) | pantry with search or sort → item → Go back → `/` | same |
| `shopping.spec.ts:494` (`ShoppingPage.clickBack`, waits for `/\/shopping(\?|$)/`) | `/shopping` → cart → Go back | now the tracked Shopping URL. Check the URL still matches the pattern (it is `/shopping` after `page.goto('/shopping')`) |
| `settings/recipes.spec.ts:448`, `settings/tags.spec.ts:258, 945` | Back after a save or delete | same (the list is the opener) |

## Tasks

Every task ends with the **Verification Gate**, run from the worktree root, each command on
its own (no `cd` carried over):

```bash
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm lint
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm build 2>&1 | tee /tmp/p1i-build.log
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels/apps/web && pnpm build-storybook
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm check
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm test
```

Take a baseline of `pnpm test` (web and server counts) on the unmodified tree BEFORE task
B.1, and compare each task's counts with the one before it, not with a number in a doc.

Mutation checks: copy the green file aside first (`cp <file> /tmp/green-<name>`), break the
line, run the named test, see it RED, copy back, see it green. Never `git checkout --` a
file; never bare `git stash`. Report each mutation and its failure text.

Commits: one per task, by path, scope `navigation` or `items`, ending with
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. After each commit check with
`git show <sha> -- <file> | grep '<a line you added>'` (lint-staged can rewrite a staged
file).

---

### Task B.1 — the stored history keeps entries, and still reads old string lists

Files:
- Create `apps/web/src/lib/navigationHistory.ts` (type `NavigationEntry`, `MAX_HISTORY_SIZE`
  moved here from the tracker).
- Modify `apps/web/src/lib/sessionStorage.ts` (`loadNavigationHistory`, `saveNavigationHistory`).
- Modify `apps/web/src/lib/sessionStorage.test.ts`.
- Modify the readers so behaviour does not change yet: `hooks/useAppNavigation.ts` (read
  `entry.url`, save entries), `hooks/useNavigationTracker.ts` (store
  `{ url, index: null, key: null }` for now), `hooks/useBackToAppPage.ts` and
  `lib/layoutRules.ts` `lastAppPage` (map to urls). Their tests are type-updated only.

Tests to write first (in `lib/sessionStorage.test.ts`):
- `reads an old list of plain URLs as entries with no index and no key`
- `saves and loads entries with their index and key`
- `reads a list that mixes old strings and entries`
- `returns empty array when an item is neither a string nor an entry` (replaces
  `returns empty array when array contains non-strings`)

Expected: the four fail before the change (type error or wrong shape), pass after. The
whole web suite stays green otherwise (behaviour unchanged).

Mutation: in `loadNavigationHistory` drop the string → entry mapping (return `[]` for a
string item). Red: `reads an old list of plain URLs as entries with no index and no key`,
and, measured, the route tests that seed string lists (for example
`routes/items/$id.test.tsx` `back button skips tab navigation and goes to previous app
page`). Say which went red.

Commit: `refactor(navigation): store page history as entries, still read old string lists`.

Then the Verification Gate.

---

### Task B.2 — `recordVisit`, the pure tracker rule

Files:
- Modify `apps/web/src/lib/navigationHistory.ts`: add
  `recordVisit(history, visit, { firstInDocument }): NavigationEntry[]` with rules R1–R7
  above.
- Create `apps/web/src/lib/navigationHistory.test.ts`.

Tests (plain arrays, one per rule, plus the cases that matter):
- `R1: the same key again only updates the url (a re-render or a reload)`
- `R2: a key the list holds further back cuts the list after that entry (the browser's Back)`
- `R2: the browser's Back from the Tags list to Milk leaves [Pantry, Milk]` (the design's loop case:
  `[/, milk(1,k1), tags(2,k2)]` + visit `milk(1,k1)` → `[/, milk]`)
- `R3: the first location of a new document is appended even with index 0` (the E2E
  `page.goto` case: `[/ (0,a), item(1,b)]` + first visit `tags(0,c)` → three entries)
- `R4: the same index replaces the last entry (a replace)` (desktop `/settings` → `/settings/household`)
- `R5: a smaller index with an unknown key keeps the older entries and appends the visit`
- `R5: a smaller index with no older entry leaves only the visit`
- `R6: the same pathname with a new index updates the last entry in place`
- `R6: the push of an in-app Back does not add the page again` (`[/, milk]` + visit
  `milk(5, new key)` → `[/, milk(5)]`)
- `R7: a new page is appended, and the list keeps the newest 50`
- `a last entry with no index never triggers R4 or R5: the visit is appended` (was `old
  entries with no index never trigger R4 or R5`; a negative control for the
  `last.index !== null` check, which no test can fail: JavaScript gives the same answer)
- added in B.2 and its review: `R1: a reload (first in document) with the same key adds
  nothing`, `R2: the browser's Back into an earlier document finds the entry by its key`,
  `R2: the entry it cuts to takes the url of the visit`, `R3: a first visit to a full list
  also keeps the newest 50`, `R5: a smaller index whose entry has another key takes the
  visit in its place`, `R5 keeps old entries with no index, because they are older than
  every entry with one`, `R5 keeps old entries with no index also for a visit at index 0`,
  `R6 runs before R5: an in-app Back to a page from an older document keeps its opener`, `a
  visit with no key and no index never matches an old entry, and does not cut the list`, `a
  missing index or key in the visit is stored as null`, `does not change the list it is
  given`

Mutations (each must turn at least the named test red; corrected after B.2 was built):
- remove R2 → red: ONLY `R2: the browser's Back into an earlier document finds the entry by
  its key`. The Tags/Milk test stays green: with indexes from one document, R5 gives the
  same answer as R2. R2 differs only after a new document restarted the index at 0
- remove R3 (this is also "the design's rule": a first load with index 0 falls to R5 and
  cuts) → red: `R3: the first location of a new document is appended even with index 0`
  and `R3: a first visit to a full list also keeps the newest 50`
- R5 "set" instead of "append" (overwrite the older entry) → `R5: a smaller index with an
  unknown key keeps the older entries and appends the visit`
- R6 moved back after R5 → `R6 runs before R5: an in-app Back to a page from an older
  document keeps its opener`
- an old entry with no index skipped in R5 → `R5 keeps old entries with no index, because
  they are older than every entry with one`; the `null` branch deleted → `R5 keeps old
  entries with no index also for a visit at index 0` (JavaScript reads `null < 2` as true,
  so only the index-0 test can tell)

Commit: `feat(navigation): a pure rule for recording visits with TanStack's index and key`.

Then the Verification Gate.

---

### Task B.3 — the tracker uses the rule

Files:
- Modify `apps/web/src/hooks/useNavigationTracker.ts`: select `pathname + searchStr`,
  `state.__TSR_index` and `state.__TSR_key ?? state.key` from `useRouterState` (return a
  primitive or use `structuralSharing`, so the effect does not run on every render; the
  effect depends on the url and the key). Keep the `startsWith('/')` guard. A `useRef`
  gives `firstInDocument`.
- Rewrite `apps/web/src/hooks/useNavigationTracker.test.ts` on a real router. As built
  (B.3): the file is `useNavigationTracker.test.tsx`, because the tests need JSX; the old
  `.test.ts` is deleted. The plan text below is kept as written:
  `createRouter({ routeTree: <small tree with /, /items/$id, /settings/household/tags>,
  history: createMemoryHistory({ initialEntries: ['/'] }) })`, a root component that calls
  `useNavigationTracker()`, `RouterProvider`. Drive it with `router.history.push`,
  `.replace` and `.back()`, and read `sessionStorage`.

Tests:
- `user's push adds the page with its index and key`
- `a replace replaces the last entry`
- `user's browser Back cuts the list after the page it lands on`
- `a search change on the same page updates the entry in place`
- `an old list of plain URLs is kept and the new page is appended`

Expected first run: red (the tracker still writes `index: null`).

Mutations (run both; they prove the hook reads TanStack's real fields, which the pure
test of B.2 cannot):
- read the index from a field that does not exist (`state.index`, always `undefined`) →
  red: `a replace replaces the last entry` (a replace has a new key, so only the index can
  tell it from a push). The Back test may stay green here, because R2 matches by key: say so.
- read the key from a field that does not exist → red: `user's browser Back cuts the list
  after the page it lands on` OR `user's push adds the page with its index and key`
  (whichever R1/R2 change hits first; R1 and R2 must ignore a `null` key, so with the bug
  every visit falls to R4–R7). Report which went red.

Notes from the B.2 review:
- `recordVisit` already stores a missing index or key as `null`, so the tracker may pass
  `state.__TSR_index` and the key as read.
- The back/forward cache: see *Known gaps*. Check whether a browser Back that restores a
  cached page runs the tracker at all. If not, add a `pageshow` listener (`event.persisted`)
  or record it as a gap with what you measured.

Commit: `feat(navigation): the tracker cuts the page history on the browser's Back`.

Then the Verification Gate.

---

### Task B.4 — page levels and `backTarget`

Files:
- Create `apps/web/src/lib/backTarget.ts`: `PageLevel`, `pageLevel`, `isSamePage` (moved
  from `hooks/useAppNavigation.ts`, plus the trailing-slash normalising and the locations
  section), `backTarget`.
- Create `apps/web/src/lib/backTarget.test.ts`.
- Create `apps/web/src/lib/backTarget.levels.test.ts`.
- `hooks/useAppNavigation.ts` re-exports nothing; move the `isSamePage` tests from
  `hooks/useAppNavigation.test.ts` into `lib/backTarget.test.ts` unchanged, plus new ones.

`backTarget.test.ts`, every row of the design's *Examples* table, on entry arrays:
- `user goes from the Tags list back to the item Tags tab, then to Pantry`
- `user goes from a tag back to the Tags list, then the item, then Pantry`
- `user goes from an item back to the cart it was opened from`
- `user goes from the Vendors list back to the item, skipping the Tags list at the same level`
- `user on mobile goes from the Tags list back to the settings menu, then to Shopping`
- `user goes from an item opened on a tag's Items tab back to that tag (the opener exception)`
- `user who opened a tag page from a link goes to the fallback`
plus:
- `all tabs of one item are one page`, `all tabs of one tag, vendor, recipe, shelf or location are one page`
- `a list with and without the trailing slash is one page and one level`
- `the cut keeps the entries up to the target`
- `the fallback empties the history`
- `a page ending in /new is never a target`
- `onboarding, join, sign-in and sign-up are never a target`
- `a page with no level goes to the newest page that has one`

`backTarget.levels.test.ts`:
- a typed table `const ROUTES: Record<keyof FileRoutesByFullPath, { sample: string; level:
  PageLevel | null }>` (import the type from `@/routeTree.gen`). `tsc` fails when a route has
  no row.
- `every route full path has a row` — builds the router from `routeTree` and compares the
  set of `router.flatRoutes.map((r) => r.fullPath)` (measure first: it should list the same
  46 paths; if the property differs in 1.158, use the one that does and say so) with
  `Object.keys(ROUTES)`.
- `each route sample has its level` — `pageLevel(sample)` for every row.

Mutations (each red):
- drop the opener exception (lower opener skipped) → `user goes from an item opened on a
  tag's Items tab back to that tag (the opener exception)`
- treat the same level as higher → `user goes from the Vendors list back to the item,
  skipping the Tags list at the same level`
- return the whole history instead of the cut → `the cut keeps the entries up to the target`
- remove the `/new` check → `a page ending in /new is never a target`
- remove the trailing-slash normalising → `a list with and without the trailing slash is
  one page and one level`
- delete one row of `ROUTES` → `pnpm build` (test pass of `tsc`) fails with `TS2741`, and
  `every route full path has a row` is red

Commit: `feat(navigation): one table of page levels and one Back rule`.

Then the Verification Gate.

---

### Task B.5 — `useAppNavigation` uses `backTarget`

Files:
- Modify `apps/web/src/hooks/useAppNavigation.ts`: `goBack` = load → `backTarget(history,
  pathname + searchStr, fallback ?? '/')` → save the cut → `router.history.push(to)`. Remove
  the old loop and `navigate`.
- Rewrite `apps/web/src/hooks/useAppNavigation.test.ts`: the mocked-router tests stay for
  the fallback and the push (fallback now `historyPush`), plus an integration file
  `apps/web/src/hooks/useAppNavigation.router.test.tsx` with a real memory router, the
  tracker mounted at the root, and a button that calls `goBack`.

Tests in the integration file:
- `user who used the browser's Back from the Tags list and then the app's Back on the item lands on Pantry`
  (push `/?q=milk`, push `/items/i1/tags`, push `/settings/household/tags/`, `back()`, click
  Back → `/?q=milk`)
- `user who goes Back twice from a tag lands on the item tab, not in a loop` (push `/`,
  `/items/i1/tags`, `/settings/household/tags`, `/settings/household/tags/t1`; Back → list;
  Back → `/items/i1/tags`; Back → `/`)
- `user goes to the fallback with its search string when the history is empty`

Mutations:
- do not save the cut history → red: `user who goes Back twice from a tag lands on the item
  tab, not in a loop` (the item's Back finds the list again)
- tracker R2 removed again (copy of B.3's file) → red: `user who used the browser's Back…`

Run every test named in *Tests that must STAY green*: all green, unchanged.

Commit: `feat(navigation): every in-app Back uses the level rule and cuts the history`.

As built (B.5, 2026-11-30):
- The integration file has 5 tests, not 3. Added: `user goes Back from the Vendors list to the
  item, past the Tags list at the same level` (the only one of the plan's tests that the OLD hook
  fails, with the fallback test), and `user who used the browser's Back into an earlier page load
  and then the app's Back lands on Pantry` (a new document, then the browser's Back into the old
  one). The tests also check the stored list after each Back, so a push that adds the page again
  fails them.
- **The plan's second mutation was wrong.** Removing R2 leaves `user who used the browser's Back
  from the Tags list…` GREEN: in one document R5 gives the same cut by index (the B.3 note says
  the same). Only the new cross-document test goes red without R2. The test the plan named goes
  red when the tracker stores no index and no key (the tracker before B.3).
- The mocked-router file has 2 new tests: `saves the cut history before it pushes the target`
  (call order) and `pushes a fallback with its search string`.
- `src/test/setup.ts` removes `app-navigation-history` before EVERY web test, instead of a
  `beforeEach` in each file that presses Back (B.3 review note). A test that needs a history
  seeds it after that hook runs.
- The 3 Back tests in `routes/items/$id.test.tsx` were listed under *must STAY green, do not
  edit*. They could not fail on history reading (the opener was `/`, also the fallback). They now
  seed `/?q=milk` and check the pathname AND the search string (B.1 review, finding 1).

Then the Verification Gate.

---

### Task B.6 — the desktop sidebar, the mobile menu and the location page use the same Back

Files:
- Modify `routes/settings/household/locations/$id.tsx` (~:294–308): replace
  `<Button asChild><Link to="/settings/household/locations">…</Link></Button>` with
  `<Button variant="neutral-ghost" size="icon" className="lg:w-auto lg:px-3" onClick={goBack}
  aria-label={t('settings.locations.people.back')}>` and the same icon and `lg:inline` text,
  where `const { goBack } = useAppNavigation('/settings/household/locations')`. The page has
  no unsaved-changes guard, so no guard is needed. The name "Back to locations" stays: only
  the Locations list links to this page today, so the rule lands there. Leave the
  navigation after `leaveLocation` (~:152, `navigate({ to: '/settings/household/locations' })`)
  as it is: that is not a Back.
- Modify the three tests in `locations/$id.cloud.test.tsx` and `locations/index.cloud.test.tsx`
  that find the Back as a `link` (see *Tests that WILL change*): `button` instead.
- Modify `components/global/Sidebar/HouseholdSidebar.tsx` and `routes/settings/index.tsx`:
  `const { goBack } = useAppNavigation('/')`. Update their comments (they say "last Pantry,
  Shopping or Cooking page").
- Delete `hooks/useBackToAppPage.ts`, `lastAppPage` and `APP_PAGE` in `lib/layoutRules.ts`,
  and `describe('lastAppPage')` in `lib/layoutRules.test.ts`.
- Modify `components/global/Sidebar/HouseholdSidebar.test.tsx` and
  `routes/settings/index.test.tsx` (the two rows of *Tests that WILL change*).

New tests:
- `HouseholdSidebar.test.tsx`: `user goes Back to the item page they came from` (renamed),
  `user goes Back past a list opened from another list in the sidebar` (history `/`,
  `/items/i1/tags`, `/settings/household/tags`, `/settings/household/vendors` → `/items/i1/tags`)
- `routes/settings/index.test.tsx`: `user goes Back from the settings menu to the item page
  they came from` (renamed)
- `Sidebar.test.tsx`: the two tests listed under *STAY green* stay as they are.
- `locations/$id.cloud.test.tsx`:
  - `user goes Back from a location page to the page they opened it from` (history `/`,
    `/items/i1/stock`, `/settings/household/locations/<KITCHEN>` → `/items/i1/stock`. A
    made-up opener on purpose: with the Locations list as the opener, a plain link to the
    list passes too, so the test could not fail)
  - `user who opened a location page from a link goes Back to the Locations list` (empty
    history → `/settings/household/locations`)

Mutations:
- put the old `<Link to="/settings/household/locations">` back in `locations/$id.tsx` → red:
  `user goes Back from a location page to the page they opened it from`.
- in `HouseholdSidebar.tsx` call `goBack` of `useAppNavigation` with the old
`lastAppPage` behaviour pasted back (or keep a copy of the old `useBackToAppPage`) → red:
`user goes Back to the item page they came from`.

Check: `git grep -n "useBackToAppPage\|lastAppPage" -- apps/web/src` prints only CLAUDE.md
lines (fixed in B.11).

Commit: `feat(navigation): the household sidebar, the settings menu and the location page use the same Back`.

Then the Verification Gate.

---

### Task B.7 — the cart's Back keeps the Shopping URL

Files:
- Modify `routes/shopping/$vendorId.tsx` (the Back at about line 476):
  `const { goBack } = useAppNavigation('/shopping?sort=recent&dir=desc')`, `onClick={goBack}`.
- Modify `routes/shopping/$vendorId.test.tsx`.

Tests:
- `user goes Back from a cart to the Shopping list with the sort they chose` (seed
  `['/shopping?sort=alpha&dir=asc', '/shopping/v1']` → `/shopping?sort=alpha&dir=asc`)
- `user who opened a cart from a link goes Back to Shopping sorted by recent` (empty history →
  href `/shopping?sort=recent&dir=desc`)

Mutation: put the old fixed `navigate({ to: '/shopping', search: { sort: 'recent', dir:
'desc' } })` back → red: `user goes Back from a cart to the Shopping list with the sort they
chose`.

Commit: `feat(shopping): a cart's Back keeps the Shopping list's sort`.

As built (B.7, 2026-11-30):
- Only the toolbar Back changed. The navigations after checkout and after abandon (~:667,
  ~:728, `navigate({ to: '/shopping', search: { sort: 'recent', dir: 'desc' }, replace: true })`)
  are not a Back and stay as they are.
- The fallback test `user who opened a cart from a link goes Back to Shopping sorted by recent`
  is green against the OLD code too (the old fixed URL is the fallback). It is pinned by its own
  mutation instead: the fallback `'/shopping'` with no search → red, `Expected:
  "/shopping?sort=recent&dir=desc"`, `Received: "/shopping"`.

Then the Verification Gate.

---

### Task B.8 — the gear icon on the item Tags, Vendors and Recipes tabs

Files:
- `apps/web/src/i18n/locales/en.json` and `tw.json`, under `items.detail`:
  `"manage": { "tags": "Manage tags", "vendors": "Manage vendors", "recipes": "Manage recipes" }`;
  TW `"管理標籤"`, `"管理供應商"`, `"管理食譜"` (the TW words of the tab names). The parity
  test `i18n/locales/locales.test.ts` covers the keys.
- `apps/web/src/routes/items/$id.tsx`: in `toolbarEnd`, BEFORE the Save slot `<div ref={setSaveSlot} className="contents" />`, render, only when `currentPath` is
  `/items/${id}/tags`, `/vendors` or `/recipes`:
  ```tsx
  <Button asChild variant="neutral-ghost" size="icon">
    <Link to="/settings/household/tags" aria-label={t('items.detail.manage.tags')}
      onClick={(e) => handleTabClick(e, '/settings/household/tags')}>
      <Settings aria-hidden="true" />
    </Link>
  </Button>
  ```
  (`Settings` from `lucide-react`). `handleTabClick` already stops the click and opens the
  dialog when the tab is dirty; `confirmDiscard` then calls `navigate({ to: pendingNavigation })`,
  and the dialog's Save does the same after a good save. So the icon needs no new guard
  code. It is a LINK, not a button: it navigates, and middle-click opens a new tab. Its
  accessible name is the `aria-label`.
- Create `apps/web/src/routes/items/$id.manageLink.test.tsx`.
- Stories: add a smoke assertion in `routes/items/$id/tags.stories.test.tsx`,
  `vendors.stories.test.tsx`, `recipes.stories.test.tsx` (the link with its name and `href`)
  and in `index.stories.test.tsx`, `stock.stories.test.tsx`, `log.stories.test.tsx` (no
  such link). These stories already mount the real `routeTree`, so they render the top bar.
  Add one story to `components/shared/LayoutInnerPages/LayoutInnerPages.stories.tsx`,
  `WithIconLinkAndSave` (an icon link and a Save button in `toolbarEnd`, the item page's
  layout), with its smoke test in `LayoutInnerPages.stories.test.tsx`.

Tests in `$id.manageLink.test.tsx` (local mode, real router, as in `$id.tabs.test.tsx`):
- `user sees Manage tags on the Tags tab, and it opens Settings › Tags`
- `user sees Manage vendors on the Vendors tab, and it opens Settings › Vendors`
- `user sees Manage recipes on the Recipes tab, and it opens Settings › Recipes`
- `user sees no manage link on the Info, Stock and Log tabs`
- `user with an unsaved tag press sees the discard dialog before Settings opens`
- `user who discards goes to Settings › Tags, and Back from there returns to the Tags tab`
- `user in TW sees 管理標籤` (one TW check)

Mutations:
- no `onClick` on the link → red: `user with an unsaved tag press sees the discard dialog…`
- show the link on every tab → red: `user sees no manage link on the Info, Stock and Log tabs`
- link to `/settings/household/vendors` on the Tags tab → red: `user sees Manage tags on the
  Tags tab, and it opens Settings › Tags`

Commit: `feat(items): a settings link on the item Tags, Vendors and Recipes tabs`.

Then the Verification Gate.

---

### Task B.9 — E2E and a11y

Files:
- Create `e2e/tests/settings-link-back.spec.ts`; add `'**/settings-link-back.spec.ts'` to
  `CLOUD_SPECS` in `e2e/playwright.config.ts`. NOT in `NEON_SPECS` (no lock, race or
  socket). Runs in `local` and `cloud`.
- Add `clickManageLink(kind)` to `e2e/pages/ItemPage.ts` (aria-label "Manage tags" etc.,
  `src/routes/items/$id.tsx`). `withSteps(this)` is already called there.
- `e2e/tests/shopping.spec.ts`: one new test next to the Back test at about line 480.
- `e2e/tests/a11y.spec.ts`: see below.

Seed (both modes): one item "Milk" stocked at home, one tag type with tag "Dairy" (local:
`seedLocalFixture` with `tagTypes`, `tags`, and the item's stock; cloud: `seedCloudFixture`;
the fixture rules in `e2e/CLAUDE.md`, *Seeding a fixture that runs in both modes*). Cloud
cleanup: `cleanupCloudData` in `beforeEach` only, guarded on `baseURL === CLOUD_WEB_URL`.

Tests in `settings-link-back.spec.ts`:
1. `user can fix a tag from the item Tags tab and come back with Back, on desktop` —
   viewport 1280×800. Pantry with `?q=milk` → Milk → Tags tab → **Manage tags** → Tags list
   → "Dairy" → **Go back** (`LayoutInnerPages`) → URL is the Tags list → sidebar **Back** →
   URL is `/items/<id>/tags` → **Go back** → URL pathname `/` and the search box shows
   "milk".
2. `user can fix a tag from the item Tags tab and come back with Back, on mobile` —
   viewport 390×844. The same path; the list's own **Go back** (`lg:hidden`) instead of the
   sidebar.
3. `user who uses the browser's Back from the Tags list and then the app's Back lands on Pantry`
   — Milk Tags tab → Manage tags → `page.goBack()` → the item tab → **Go back** → `/`.
4. `user goes Back from the Vendors list to the item, past the Tags list` — desktop:
   Manage tags → sidebar **Vendors** → sidebar **Back** → `/items/<id>/tags`.
5. `user goes Back from a location page to the Locations list, then to Pantry` — cloud
   only (`test.skip` outside cloud: in local mode the location page redirects to the list).
   Desktop: Pantry → 🏠 sidebar link → sidebar **Locations** → the "Home" name link →
   **Back to locations** → URL is the Locations list → sidebar **Back** → `/`.
   This is the only real-SQL run of the new location Back.

`shopping.spec.ts`: `user goes Back from a cart to the Shopping list with the sort they
chose` — Shopping, sort by name (alpha), open the cart, **Go back**, URL has `sort=alpha`.
Also check that `ShoppingPage.clickBack`'s `waitForURL(/\/shopping(\?|$)/)` still matches
the URL Back now lands on; if `page.goto('/shopping')` leaves `/shopping/`, widen the
pattern and say so.

`a11y.spec.ts` (runs in `local` and `pwa`; it does not run in `cloud`):
- the six existing item Tags / Vendors / Recipes tab scans (light at about line 965, dark at
  about line 1497): before `injectAxe`, assert the manage link is visible. Without that a
  scan with no icon passes and proves nothing.
- `test.describe('mobile viewport a11y')` (line 1630): add
  `user can view the item tags tab with its settings link without accessibility violations on mobile`
  and the same in dark mode (`localStorage.setItem('theme-preference', 'dark')` in an init
  script, as the dark block does). Use `checkA11yAllowingKnownTagBadgeDefects` like the
  desktop Tags scans.

No cloud axe scan: the icon's markup is the same in both modes, and the cloud page differs
only in data. Say this in the report.

Mutations (each in `local`, one spec line at a time, file copied aside first):
- `routes/items/$id.tsx` without the link → test 1 red (link not found).
- `hooks/useNavigationTracker.ts` without R2 → test 3 red (Back lands on the Tags list).
- `HouseholdSidebar.tsx` back to the old `useBackToAppPage` (from B.6's copy) → test 1 red
  (sidebar Back goes to `/?q=milk`, not the item).
- `lib/backTarget.ts` same level counts as higher → test 4 red.
- `locations/$id.tsx` with the old link → test 5 stays GREEN (the list is the opener, so
  the link and the rule agree). Name it as a negative control; the unit test of B.6 is the
  guard.
Copy `test-results/` aside before any re-run.

Commit: `test(navigation): E2E and a11y for the settings link and the Back rule`.

Then the Verification Gate.

As built (B.9, recorded in B.11):
- **Test 5 is coverage, not a negative control.** The plan expected the old fixed link to
  leave it green. It goes red: with the link, the sidebar Back on the Locations list finds
  the location page as its opener and goes back there (the spec header records the measure).
- Every test starts on `/?q=milk`, and every landing is read with `expect.poll`.
- The cart seed of `shopping.spec.ts` is one helper now, shared with the older cart Back test.

---

### Task B.10 — a design guide page about Back

Owner request 2026-11-30, design decision 13. The design guide is `apps/design` (Astro +
Starlight, MDX), deployed to `design.player1inventory.etblue.tw` by Cloudflare Pages with
`pnpm design:build`. Its content plan, `docs/global/design-system/2026-04-14-design-guide-content.md`,
already lists `patterns/navigation.mdx` and `patterns/object-detail.mdx` (with "Back
behavior") as future pages. Both are not written yet.

Files:
- Create `apps/design/src/content/docs/patterns/back-navigation.mdx`, title "Back
  Navigation". A page of its own, so it can be written now; `navigation.mdx` and
  `object-detail.mdx` link to it when they are written.
- Modify `apps/design/astro.config.mjs`: add `{ label: 'Back Navigation', slug:
  'patterns/back-navigation' }` to the Patterns `items` (after Empty States).
- Modify `docs/global/design-system/2026-04-14-design-guide-content.md`: add the page to
  Phase 4 and to *Progress → Written*; under `patterns/object-detail.mdx` say its Back
  part is on the new page.

Audience: a designer, not a developer. Plain English, short sentences. No function names,
no file paths, no `__TSR_index`, no regular expressions. Page names as a person sees them
("Pantry", "an item page, any tab", "Settings › Tags"). Write the sections in this order:

1. **The idea in one sentence.** "Back returns to where you came from, but skips pages at
   the same level as this one or lower. Settings is lower than every other page."
2. **Page levels.** The six levels as a table (level, pages, one example). Level 1 is the
   top. Then one line: sign-in, sign-up, joining a household and onboarding have no level
   and are never a Back target.
3. **The rule**, as numbered steps:
   1. All tabs of one item (or one tag, vendor, recipe, shelf or location) count as one
      page, so Back never stops on another tab of the same thing.
   2. The page you came from (the opener): if it is higher OR lower than this page, go
      there. "Lower" is the exception: an item opened from a tag's Items tab returns to that
      tag.
   3. If the opener is at the same level (for example Tags list, then Vendors list), skip it.
   4. Keep going back: skip every page at the same level or lower; stop at the first higher
      page.
   5. Nothing found: go to the page's fixed fallback (the list for a single tag, the
      settings menu for a mobile settings page, Pantry otherwise; Shopping sorted by
      recent for a cart).
4. **Back forgets the way it came.** After Back, the pages after the target are forgotten,
   so the next Back cannot return to the page you just left. The same happens with the
   browser's or the phone's own Back button. A short example: item → Tags list → phone
   Back → item → app Back → Pantry (not the Tags list).
5. **Examples.** The design's *Examples* table, in designer words, plus the location page
   row ("Locations list → a location → Back → the Locations list").
6. **Mobile and desktop.** The same rule on both. On desktop the household sidebar's Back
   is the Back of the settings lists; on mobile each list has its own Back in its top bar.
7. **Backs that do not follow this rule, and why.** The table from *Back buttons this plan
   does not change* above, in designer words: pantry group views (a view inside Pantry),
   onboarding steps (steps inside one page), the user sidebar's Back (closes a panel), the
   Activity "Back to the household" link on its no-access screen, and the **Nevermind** button of
   confirm dialogs (closes the dialog).
8. **When you design a new page.** Pick its level. A new level, or a page that should break
   the rule, is a design decision to bring to the owner first.

**A live demo island is not worth it; a static table is enough.** I agree with the
coordinator. Reasons:
- The rule is short, and the examples table already shows each case.
- A demo would import the web app's history code into the design guide and need its own
  tests, so it costs more than the page.
- The site has only token and component demos today; no page demos behaviour.
The cost of a static page: it can drift from the code. B.11 adds one line to
`apps/web/src/hooks/CLAUDE.md` and to `lib/backTarget.ts`'s header comment: "A change to
the levels or the rule must also change `apps/design/src/content/docs/patterns/back-navigation.mdx`".
Nothing tests this; say so in the report.

Proof that it builds (`apps/design` has no `test` script, so `pnpm test` does not cover it):

```bash
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm design:build
ls /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels/apps/design/dist/patterns/back-navigation/index.html
grep -c 'Back Navigation' /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels/apps/design/dist/patterns/back-navigation/index.html
```

Expected: the build exits 0, the file exists, and the count is at least 2 (the title and the
sidebar link). Mutation: remove the sidebar entry from `astro.config.mjs` and build again;
the page still builds but `grep -c 'Back Navigation' apps/design/dist/index.html` drops by
1 (the sidebar link on the home page is gone). Report both counts. Optionally look at it
with `pnpm design:preview`.

Then the Verification Gate (it does not touch `apps/design`, but it must stay green).

Commit: `docs(design): a design guide page about Back navigation`.

---

### Task B.11 — docs, then the whole E2E gate

Docs (`docs(navigation): …` commit):
- `apps/web/src/components/CLAUDE.md`: the *Navigation* Back table (lines about 46–48) and
  the `HouseholdSidebar` Back paragraph (about line 63) say `lastAppPage`; replace with the
  level rule and a pointer to `lib/backTarget.ts`. Note the `LayoutInnerPages` line (73).
- `apps/web/src/hooks/CLAUDE.md`: the `useAppNavigation()` line (106) — the new rule, the
  cut, the fallback pushed as a full URL; delete the `useBackToAppPage()` line (107); the
  `useNavigationTracker` behaviour (index and key, rules R1–R7, old string lists).
- `apps/web/src/routes/settings/CLAUDE.md`: the `/settings` row ("`useBackToAppPage`").
- `apps/web/src/routes/items/CLAUDE.md` (about line 362): the manage link and the new Back.
- `apps/web/src/routes/CLAUDE.md` (about line 313, the cart Back): it keeps the Shopping URL.
- `routes/settings/household/{tags,vendors,recipes}/CLAUDE.md`: the "smart history tracking"
  lines.
- `routes/settings/household/locations/CLAUDE.md`: the people page's Back follows the rule
  (a button, fallback the Locations list).
- `apps/web/src/hooks/CLAUDE.md` (the `useAppNavigation` line) and the header comment of
  `apps/web/src/lib/backTarget.ts`: "A change to the levels or the rule must also change
  `apps/design/src/content/docs/patterns/back-navigation.mdx`" (task B.10).
- Root `CLAUDE.md`: no section describes Back today; add nothing unless the gate counts are
  updated (they are in *Verification Gate*: update the web test count from your own run).
- `e2e/CLAUDE.md`: a short paragraph for `settings-link-back.spec.ts` (tests, the four
  mutations) and the new `CLOUD_SPECS` count (re-measure).
- The design doc: an *As built* section with every place this plan differs (see *What the
  design got wrong*), and the owner answers to any question below.
- `docs/INDEX.md`: the `settings-link-back-levels` row → ✅ Implemented (built, not deployed).

Then, from the worktree root, with the four ports free for about 90 s (`e2e/CLAUDE.md`):

```bash
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm --filter server e2e:db:status
cd /Users/etblue/Code/GitHub/player1inventory/.worktrees/feature-settings-link-back-levels && pnpm test:e2e:all
```

Expected: all four rows green (`local`, `cloud`, `cloud-neon`, `pwa`). Record each row's
passed / skipped counts and time, and the load average. Any failure is a hard stop: copy
`e2e-results/test-results-<project>/` aside, then investigate. Do not push.

Then `git status` must be clean.

As built (B.11, 2026-11-30):
- Rebased onto `develop` at `f2b39590`. One conflict, in
  `routes/items/$id/log.stories.test.tsx`: `develop` added the `NamesSnapshot` test and this
  branch added the "no manage link" test at the same place. Both kept.
- `pnpm --filter server e2e:db:status` was not run: the task rules forbid it. The E2E run's
  `globalSetup` checks that the local E2E database is migrated.
- Unit tests: web **4819 / 431 files** (`develop` at `f2b39590`: 4748 / 426), server
  **3269 / 98** (unchanged), `scripts/spec` **80**. Under load average 100 to 150 two full
  runs each had one different failing file (`routes/index.stories.test.tsx`, then
  `routes/shopping/$vendorId.test.tsx`); each passed alone (24 / 24 and 42 / 42).
- `pnpm test:e2e:all`, all four rows green: `local` 229 passed / 14 skipped in 8m32s, `cloud`
  264 / 9 in 8m29s, `cloud-neon` 41 in 12m03s, `pwa` 79 in 1m53s. `settings-link-back.spec.ts`
  took 7.4 s in `local` and 4.9 s in `cloud`. Load average fell from about 100 to 7 during the
  run.

## Known gaps

- **A window resized across the desktop width** can leave `/settings` (the mobile menu) in
  the history on desktop. Back to it redirects to `/settings/household`. Not handled.
- **ACCEPTED by the owner (2026-11-30, design decision 11): the browser's Back to an entry
  the list no longer holds** (R5) keeps only older entries. After an in-app Back from the
  Tags list to Milk, then the BROWSER's Back (it lands on the Tags list again, because the
  in-app Back was a push), the app's Back on the Tags list goes to Pantry, not to Milk. In
  browser terms Milk is "forward" there. The owner's message called this "the browser's
  Forward"; right after an in-app Back the browser has no Forward entry (a push clears it),
  so the step is the browser's Back.
- **Hard-coded `aria-label="Go back"`** on the three pantry group views and the mobile
  Shelves list Back (see *Back buttons this plan does not change*): English in TW too.
- **A first load into an OLDER browser entry** (a browser Back that reloads the page instead
  of restoring it) is matched by key (R2), so it cuts. A first load whose key we never stored
  appends (R3). Not tested in E2E.
- **The route test catches a missing row, not a wrong level.**
- **A not-found URL under a known prefix gets that prefix's level** (B.4 review). The level
  patterns match by shape, not by route. So `/settings/household/nope` is level 5,
  `/settings/household/nope/x` is level 6, and `/shopping/anything` is level 2. Such a URL
  shows the not-found page, and Back treats it as a page at that level. Only a path that no
  pattern matches (for example `/nope`, `/settingsx`) has no level.
- **Indexes from two documents are compared as if they were one** (B.2 review finding 5;
  next to decision 11). R6 sets an entry's index to the new document's index (for example
  0 → 3 after a search change). A later R5 in that document can then stop at an entry of
  an OLDER document with a smaller index, and put a page right before the current one that
  the user did not come from. The opener exception of `backTarget` may then go there. A
  fix: a document id per entry (a random id made once per page load, passed in with the
  visit), and R4 and R5 compare indexes only within one document. Not done in B.2: it
  changes the stored format again (a fourth field, read as `null` from older lists), and
  B.3 to B.5 would need to make and pass the id. It needs a new document, then an in-app
  Back, then a browser Back to an entry the list no longer holds. The result is a wrong
  Back target, not a loop.
- **The back/forward cache** (B.2 review; handled in B.3). A page the browser restores
  from its back/forward cache runs no new React effect, and TanStack 1.158 has no
  `pageshow` handling, so it reports no new location. Since B.3 the tracker has a
  `pageshow` listener: with `event.persisted` it records the shown location with
  `firstInDocument: true` (B.3 review). `true`, because another document may have written
  the list since the page was cached, so its index cannot be compared (the R3 case); R2
  still cuts by key. With `false`, a Forward restore of a later document (index 0) fell to
  R5 and cut every earlier page away. Tested only in jsdom (one window, so the test stops
  the other document's listener by hand). Not measured in a real browser, and not tested
  in E2E. Whether this app is ever kept in the cache is unknown: TanStack adds a
  `beforeunload` listener, and cloud mode keeps a WebSocket open; both can stop a browser
  from caching a page.
- **The mobile `/settings` menu's Back can go to a list** (B.6 review). This happens when that
  list is the menu's direct opener. The opener rule (owner answer 5) makes a lower opener the
  target. A list does not link to the menu, so the user reaches this only through the browser's
  Back then Forward, or a typed URL. Same kind as design decision 14: kept until user feedback.
- **A tablet that crosses the `lg` breakpoint** (B.6 review). A history made on the mobile
  layout can hold `/settings` (level 4). After a resize to desktop, the household sidebar's Back
  can land on `/settings`, which redirects to General, so the user needs a second Back. No
  loop, from reading the code (not measured): the redirect is a replace (R4), so General
  takes the place of the `/settings` entry. See also the first gap
  above, about a window resized across the desktop width.
- **The skip link `#main-content`** (B.3 review, from reading the code; not measured). It is
  a native hash navigation, not a TanStack push. The new browser entry has no TanStack
  state, so `parseHref` gives it `__TSR_index: 0` and a NEW random key on every parse. So
  that entry's index and key never match a stored one again. The pathname does not change,
  so R6 updates the last entry in place, and nothing is added. The stored index of that
  entry is then 0, which a later R5 in the same document may compare.

## What the design got wrong or left unclear

| # | Design says | Found | Plan does |
|---|---|---|---|
| 1 | the tracker cuts "when the new index is SMALLER than the last stored entry's index", by index only | a first load (new tab, typed URL, full redirect, every E2E `page.goto`) restarts `__TSR_index` at 0, so the rule would cut the list to one entry on each of them | stores `__TSR_key` too; cuts by key first (R2); appends the first location of a document (R3); cuts by index only for an entry the list no longer holds (R5) |
| 2 | at the cut, "sets that entry's URL to the URL now shown" | when the newest entry with a smaller index has a DIFFERENT index, overwriting it loses that page | R5 sets the URL only on an equal index, and appends otherwise |
| 3 | level 4 is "the settings menu (mobile) and the user settings page (desktop)" | on desktop `/settings` is `<Navigate to="/settings/household" replace />`; the user settings are in the user sidebar panel, not a page | `/settings` is level 4 on both; on desktop the replace (R4) removes it from the history |
| 4 | "an unknown page has a default level (see below)" | no default is given below; the body says pages outside the table are never a target | an unknown page has no level and is never a target; as the CURRENT page it counts as below level 6 |
| 5 | "today's per-page fallback: the section list for a detail page, `/settings` for a section page, `/` for anything else" | the detail Info tabs use `/`, the desktop sidebar uses `/` | each caller keeps its own fallback; the sidebar must keep `/` (a `/settings` fallback on desktop redirects to General: a Back that goes nowhere) |
| 6 | "any `…/new`" page | no `/new` route exists | kept as a guard, tested on a made-up path |
| 7 | (silent) what the history holds after Back goes to the fallback | keeping the entries can make the fallback page's opener the page just left: a loop | the fallback empties the history |
| 8 | (silent) the location detail page's Back | it is a plain link to the list | follows the rule since owner answer 2026-11-30 (design decision 10), task B.6 |

## Other insights

- The detail Info tabs (`tags/$id/index.tsx`, `vendors/$id/index.tsx`,
  `recipes/$id/index.tsx`) call `useAppNavigation()` with no fallback (`/`) after a save,
  while their layouts use the section list. Kept as today. A one-line change later if the
  owner wants the list there too.
- `useUrlSearchAndFilters` changes the search with `router.history.replace`, so a search
  change hits R4 (same index). Today's "same pathname updates in place" rule (R6) is still
  needed for pushes that change only the search.
