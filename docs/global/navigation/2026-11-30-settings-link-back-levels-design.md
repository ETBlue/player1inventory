# Design: a settings link on item tabs, and one Back rule

Date: 2026-11-30. Status: approved by the owner (2026-11-30).
Brainstorming log: `2026-11-30-brainstorming-settings-link-back-levels.md` (same folder).
Branch: `feature/settings-link-back-levels`, from `develop` at `eb697c3e`. Web only. No
server change, no Dexie change, no GraphQL change.

## The problem

A user who sees a wrong tag, vendor or recipe on an item tab must leave the item, open
Settings, find the list, fix the row, and find the item again. And Back does not bring
them back in every case: on desktop the household sidebar's Back always goes to the last
Pantry, Shopping or Cooking page, so it skips the item page.

## What the user gets

1. **A settings icon in the item page's top bar**, on the Tags, Vendors and Recipes tabs.
   It opens Settings › Tags, Settings › Vendors or Settings › Recipes.
2. **One Back rule, the same on mobile and desktop.** Back goes to where the user came
   from, but it skips pages at the same level or lower. Settings pages are lower than
   every other page. So after fixing a tag, Back (twice: the tag page, then the list)
   returns to the item tab the user started from, on both screen sizes.

## What the developer gets

- One pure function decides every Back target, instead of two rules (`useAppNavigation`'s
  "the newest other page" and `lastAppPage`'s "the newest Pantry, Shopping or Cooking
  page"). It is unit-tested on plain history arrays.
- One table of page levels, in one file. A new route gets a level by matching a pattern
  in that table; an unknown page has a default level (see below).
- The loop between the item page and settings (see *Back*, the history) cannot happen,
  because every Back cuts the history at the page it returns to.
- Cost: every Back button now depends on the level table. A wrong level for a new page
  makes its Back skip a page or stop too early. The tests list every route, so a new
  route file with no test row fails (see *Tests*).

## Part 1: the settings icon

| Topic | Decision |
|---|---|
| Where | the item page's top bar (`routes/items/$id.tsx`, `LayoutInnerPages`'s `toolbarEnd`), next to the Save slot |
| Which tabs | Tags, Vendors, Recipes. Hidden on Info, Stock and Log (owner answer 2) |
| Target | `/settings/household/tags`, `/settings/household/vendors`, `/settings/household/recipes`: the LIST page, not one row (owner answer 1) |
| Icon and name | a gear (`Settings` from `lucide-react`), `size="icon"`. Its accessible name is "Manage tags", "Manage vendors" or "Manage recipes", with TW text in `tw.json` |
| Who sees it | everyone. A household `member` gets the settings lists read-only, as today |
| Modes | local and cloud |
| Unsaved changes | the icon goes through the item layout's existing guard (`pendingNavigation`): with a changed, unsaved selection, the "discard unsaved changes?" dialog shows first, the same as for a tab click |

## Part 2: one Back rule

### Page levels

A higher level means "closer to the top". Back looks for a page with a HIGHER level than
the current page.

| Level | Pages | Path pattern |
|---|---|---|
| 1 | Pantry, Shopping, Cooking | `/`, `/shopping`, `/cooking` |
| 2 | a vendor's cart | `/shopping/$vendorId` |
| 3 | an item page, all its tabs | `/items/$id/…` |
| 4 | the settings menu (mobile) and the user settings page (desktop) | `/settings` |
| 5 | settings section pages: General, Members, Activity, and the Locations, Tags, Vendors, Recipes and Shelves lists | `/settings/household`, `/settings/household/<section>` |
| 6 | one location, tag, vendor, recipe or shelf, all its tabs | `/settings/household/<section>/<id>/…` |

- In the table, level 1 is the top and level 6 the bottom. "Higher level" means a smaller
  number.
- Settings is lower than every other page (owner answer 4). The menu sits above the lists
  (owner answer 6).
- "The same page" keeps today's meaning (`isSamePage` in `hooks/useAppNavigation.ts`): all
  tabs of one item, or of one tag, vendor, recipe or shelf, are one page. A location's
  page is added to that list.
- Pages outside the table (`/onboarding`, `/join/$token`, `/sign-in`, `/sign-up`, any
  `…/new`) are never a Back target, which matches today's `/new` rule. They keep their own
  navigation.

### The rule

Back on page P, with history H (oldest first, P's own entries at the end):

1. Skip P's own entries (the same page) from the end of H.
2. The next entry is the **opener**: the page P was opened from.
   - The opener is HIGHER than P: go there.
   - The opener is LOWER than P: go there too. This is the exception of owner answer 5:
     an item page opened from a tag's Items tab returns to that tag page.
   - The opener is at the SAME level (Tags list, then Vendors list through the sidebar):
     skip it and go on.
3. Going on, skip every entry at the same level as P or lower. Go to the first entry that
   is higher.
4. No such entry: go to P's fallback (today's per-page fallback: the section list for a
   detail page, `/settings` for a section page, `/` for anything else).

When Back goes to an entry, the history is cut right after that entry. So the page the
user leaves, and everything after the target, is gone. Today `goBack` removes only the
current page's entries, and `lastAppPage` removes nothing.

### The browser's Back button cuts the history too

Owner answer 7 (2026-11-30): yes.

Without this, the browser's Back makes the tracker ADD the page it lands on.
Milk → Tags list → browser Back gives `[/, milk, tags, milk]`, and the in-app Back on
Milk then finds the Tags list just before it (a lower page, so the exception returns
there): the loop again. Today's `goBack` has the same hole.

- TanStack Router (`@tanstack/history` 1.154) stores an index in every browser history
  entry's state, under `__TSR_index`. A push makes it one larger. The browser's Back
  and Forward restore the entry's own index.
- `useNavigationTracker` saves that index with each URL. The stored list becomes
  `{ url, index }` entries (`app-navigation-history`; an old list of plain strings is
  read as entries with no index).
- When the new index is SMALLER than the last stored entry's index, the tracker does
  not add a page. It cuts the list right after the newest entry whose index is the new
  index or smaller, and sets that entry's URL to the URL now shown.
- When the index is the same as the last entry's (a `replace`, a search change), the
  tracker replaces the last entry, as today.
- The browser's Forward makes the index larger, so the page is added, as for a link.
- In-app Back (`router.history.push`) is a push. Its cut is the one in *The rule*.
- `pageAfterSwitch` (household switch) still empties the list.

### Examples

| Path the user took | Back from the last page goes to |
|---|---|
| Pantry → item Tags tab → gear → Tags list | the item Tags tab, then Pantry |
| Pantry → item → gear → Tags list → tag "Dairy" | the Tags list, then the item, then Pantry |
| Cart → item | the cart (the item is lower than the cart) |
| Pantry → item → gear → Tags list → Vendors list (sidebar) | the item (the Tags list is at the same level, so it is skipped) |
| Shopping → `/settings` (mobile menu) → Tags list | the menu, then Shopping |
| Pantry → Tags list → tag "Dairy" → its Items tab → item "Milk" | the tag "Dairy" (the opener is lower: exception), then the list, then Pantry |
| a link opened straight into a tag page, no history | the Tags list (the fallback) |

### Who uses the rule

| Back control | Today | After |
|---|---|---|
| `LayoutInnerPages`'s Back (item pages, detail pages, mobile section pages) | `useAppNavigation().goBack` | the new rule |
| the household sidebar's Back (desktop) | `useBackToAppPage` → `lastAppPage` | the new rule, from the current page |
| the mobile `/settings` page's Back | `useBackToAppPage` | the new rule |
| the cart page's Back (`/shopping/$vendorId`) | its own `goBack` | the new rule |
| the location page's Back (`/settings/household/locations/$id`, cloud) | a plain link to the Locations list | the new rule, level 6, fallback the Locations list (decision 10) |
| the browser's own Back button | the browser history; the tracker adds the page | the browser history (unchanged); the tracker cuts the app's list (see above) |

The unsaved-changes guards (the item layout and the detail layouts) stay as they are. They
call the new `goBack` after the user confirms.

`useMyHouseholds`' switch still empties the history; the fallback covers that case.

## Tests

- **The rule:** unit tests of the pure function on plain history arrays: every row of the
  *Examples* table, the same-page skip, the exception, the same-level skip, the fallback,
  the cut, and `…/new` never a target.
- **The tracker:** a push adds; a replace replaces; a smaller `__TSR_index` cuts; an old
  list of plain strings still reads; then Milk → Tags list → browser Back → in-app Back
  goes to Pantry, not the Tags list.
- **The level table:** one test with a row per route file under `src/routes/` (from the
  generated route tree). A route with no row fails the test, so a new page cannot be
  forgotten.
- **The icon:** shown on Tags, Vendors and Recipes with the right link and name; hidden on
  Info, Stock and Log; the discard dialog when the draft is dirty.
- **E2E**, local and cloud: Pantry → item Tags tab → gear → a tag → Back → Back → the item
  tab → Back → Pantry, at a desktop width and at the mobile width. Axe scans of the item
  page with the icon, light and dark.
- E2E also: the browser's Back (`page.goBack()`) from the Tags list, then the in-app Back
  on the item, lands on Pantry.
- Mutation checks: drop the exception; treat the same level as higher; stop cutting the
  history (the loop comes back); the tracker adds on a smaller index.

## Decisions after the first draft

| # | Decision |
|---|---|
| 7 | The browser's Back cuts the app's history too (owner, 2026-11-30) |
| 8 | Change 2 (a mobile list's Back skips same-level lists) and change 3 (the cart's Back keeps the Shopping URL with its sort) are wanted (owner, 2026-11-30) |
| 10 | The location page's Back (`routes/settings/household/locations/$id.tsx`) uses the rule too: level 6, fallback the Locations list. It becomes a button with the same name, "Back to locations" (owner, 2026-11-30, after the plan) |
| 11 | Accepted gap (owner, 2026-11-30): after an in-app Back (for example Tags list → Milk), the browser's Back lands on the Tags list again, because the in-app Back is a push. The list no longer holds that entry, so the app's Back there goes to Pantry, not to Milk. Milk is "forward" in browser terms |
| 12 | Out of scope, unchanged: the pantry group views' Back (same page `/`), the onboarding step Backs (steps inside one page), the user sidebar's Back (closes a panel), the Activity page's no-access link (a fixed link to General), and the dialog Cancel buttons labelled **Nevermind** (`common.back`; they close a confirm dialog on Cooking and on a cart). The plan lists each with its reason (owner, 2026-11-30) |
| 13 | The design guide gets a page about Back, *Patterns › Back Navigation* (`apps/design/src/content/docs/patterns/back-navigation.mdx`), written for designers: the page levels, the rule, the history cut (in-app Back and the browser's Back), the examples, and the Backs that do not follow the rule. A static page, no live demo (owner, 2026-11-30; plan task B.10) |
| 14 | On desktop, a list opened from the sidebar while on a detail page (for example Tags list → tag "Dairy" → sidebar Vendors): Back returns to the detail page (the opener rule, owner answer 5). Kept as built; revisit after user feedback (owner, 2026-11-30). No code change |

## As built (2026-11-30, tasks B.1–B.11)

Built on `feature/settings-link-back-levels`, rebased onto `develop` at `f2b39590`. Not
merged, not deployed. Where the build differs from the text above:

| # | The design said | What was built | Why |
|---|---|---|---|
| 1 | the tracker cuts when the new `__TSR_index` is smaller than the last entry's, by index only | entries are `{ url, index, key }`; `recordVisit` (`lib/navigationHistory.ts`) runs rules R1, R2, R3, R6, R4, R5, R7 (plan, *The rules, exactly*). It cuts by `__TSR_key` first (R2); the first location of a document is appended (R3); index only for a key the list no longer holds (R5) | a first page load (new tab, typed URL, every E2E `page.goto`) restarts the index at 0, so an index-only rule cut the list to one entry |
| 2 | at the cut, set that entry's URL to the URL now shown | R5 sets the URL only on an EQUAL index, else appends | overwriting an entry with a different index lost that page |
| 3 | level 4 is "the settings menu (mobile) and the user settings page (desktop)" | `/settings` is level 4 on both. On desktop it redirects to General with a replace, so R4 removes it from the history | desktop has no user settings page; the user settings are a sidebar panel |
| 4 | "an unknown page has a default level" | no default: an unknown page has no level and is never a target. As the CURRENT page it counts as below level 6 | the design gave no default value |
| 5 | one fallback list for every page | each caller keeps its own fallback (`/` for the item page, the sidebar, the menu and the detail Info tabs; the section list for a detail layout; `/settings` for a mobile list; `/shopping?sort=recent&dir=desc` for a cart; the Locations list for a location page) | a `/settings` fallback on desktop redirects to General: a Back that goes nowhere |
| 6 | "any `…/new` page" | kept as a guard, tested on a made-up path | no `/new` route exists |
| 7 | (silent) the history after Back goes to the fallback | the fallback empties the history | kept entries could make the fallback page's opener the page just left: a loop |
| 8 | (silent) the location page's Back | a button that follows the rule (decision 10), name unchanged, "Back to locations" | owner answer 2026-11-30 |
| 9 | (silent) a hash in the URL | `pathnameOf` drops everything after `?` or `#`, so the skip link `#main-content` does not make a new page | B.4 review |
| 10 | (silent) a not-found URL | a not-found URL under a known prefix gets that prefix's level (the patterns match by shape) | B.4 review; listed in the plan's *Known gaps* |
| 11 | (silent) a page restored from the back/forward cache | a `pageshow` listener (`event.persisted`) records the shown location again, with `firstInDocument: true` | such a page runs no new React effect; tested in jsdom only |
| 12 | *Tests*: "every route file" in the level test | `lib/backTarget.levels.test.ts` has a typed row per route FULL PATH (`FileRoutesByFullPath`), so a missing row fails `tsc` with `TS2741` and the test | it cannot catch a WRONG level |
| 13 | *Tests*: axe scans light and dark | the six item tab scans check the gear link first; two new PHONE scans of the Tags tab, light and dark. In `local` and `pwa` only: `a11y.spec.ts` does not run in `cloud`, and the link's markup is the same in both modes | |
| 14 | decision 12: dialog Cancel buttons "named Back" | their label is **Nevermind** (`common.back`). Fixed above | wording only |

Also built: `src/test/setup.ts` removes `app-navigation-history` before EVERY web test, so
one test's pages never leak into the next test's Back. The design guide page of decision 13
is `apps/design/src/content/docs/patterns/back-navigation.mdx`. `useBackToAppPage`,
`lastAppPage` and `APP_PAGE` are deleted.

## Open points for the owner

None beyond the review of this document. Decision 14 (a list opened from the desktop sidebar
while on a detail page goes Back to that detail page) is to be revisited after user
feedback.
