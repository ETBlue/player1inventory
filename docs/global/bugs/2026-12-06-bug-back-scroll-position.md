# Bug: Back puts the Pantry group lists and the Shopping list back at the top

**Date:** 2026-12-06
**Branch:** `fix/back-scroll-position` (from `develop` at `7e456585`, rebased onto `451ec6c8`)
**Area:** Pantry group lists (shelf, vendor, recipe) and the Shopping list. Shared cause.

## Bug description

Owner report, 2026-12-06:

1. On Pantry, the person groups by shelf, vendor or recipe (`/?groupBy=shelf|vendor|recipe`)
   and scrolls the list down.
2. They open one group (`/?groupBy=…&id=…`), or on Shopping they open a cart
   (`/shopping/$vendorId`).
3. They tap the top bar Back button.

The list comes back scrolled to the top. It should be where it was. The browser Back and
the phone back gesture did the same. Phone and desktop both.

## Root cause

Two causes, one after the other.

1. **The four lists never saved or restored their scroll.** The app shell pins `<main>` to
   the screen, so the window never scrolls. Each list scrolls inside its own
   `overflow-y-auto` box, and TanStack Router's scroll restoration does not know that box.
   The repo already had `useScrollRestoration` (`apps/web/src/hooks/useScrollRestoration.ts`)
   for this, but only `PantryListView`, the cart page and the four settings Items tabs used
   it. `ShelfGroupView`, `VendorGroupView`, `RecipeGroupView` and `routes/shopping/index.tsx`
   did not. Each Back (in-app or browser) unmounts the detail page and mounts the list
   again, as a new box at `scrollTop` 0.

   The two Back buttons are not the cause. The pantry views' **Go back** calls
   `navigate({ to: '/', search: { groupBy } })` (a push); the cart page's Back is
   `useAppNavigation().goBack` (a push of the target URL). Both mount the list again, as
   does the browser Back.

2. **Adding the hook alone would not have fixed the group lists.** The hook saved the
   value of `scrollTop` it read in the LAST RENDER of the list. `PantryListView` renders
   again when a navigation starts (it reads the URL with `useRouterState`), so its last
   render comes after the scroll. The group lists do not: the parent route swaps them out
   for the detail view without rendering them again. So their last render was before the
   scroll, and the hook saved 0. Measured: with the hook wired but without the fix below,
   the unit test of all four lists stays red (`expected +0 to be 240`), and the E2E test
   of the three group lists stays red (`Received: 0`).

## Fix applied

In `apps/web/src/hooks/useScrollRestoration.ts`:

| Change | Why |
|---|---|
| The hook listens to `scroll` events on the box and records `scrollTop` | a list that does not render again before it unmounts now saves the real position (cause 2) |
| `restoreScroll` keeps trying on each animation frame while the box is still too short for the target, for at most 2 s; it stops when the target is reached or the person scrolls | a cloud answer, or a row such as "No vendor", can arrive after the first paint; the old single retry gave up after one frame |
| New `useListScrollRestoration(key, ready)` returns the box's ref, and restores once `ready` is true, unless the person scrolled before that | one shared wrapper for the four lists, not four copies of ref + hook + effect |

Callers:

| List | Key | `ready` |
|---|---|---|
| `ShelfGroupView`, `VendorGroupView`, `RecipeGroupView` | `pantry-group:shelf` / `vendor` / `recipe` | `!isLoading` (the box mounts only after loading) |
| `routes/shopping/index.tsx` | `shopping-list` (one key for every sort, because a sort replaces the URL in place) | `useItems` and `useVendors` loaded |

Each box also has a `data-testid` (`pantry-group-scroll`, `shopping-list-scroll`), for
debugging only; the tests find the box from a card.

## Test added

| Test | What it proves |
|---|---|
| `apps/web/src/hooks/backScrollPosition.test.tsx` (4 tests) | for each list, with the whole app in a memory router: scroll to 240, open a row, `history.back()`, the new box is at 240. jsdom has no layout, so `scrollTop` is stubbed as a stored number |
| `apps/web/src/hooks/useScrollRestoration.test.ts` (+3 tests) | a restore keeps trying while the list is too short and lands on the target; it stops when the person scrolls; a scroll event with no render after it is what gets saved |
| `e2e/tests/back-scroll-position.spec.ts` (5 tests, `local` and `cloud`) | real scroll in a real browser: shelf and vendor lists on a phone (390×844), recipe list on a desktop, Shopping list on a phone with Go back and with the browser Back |

Mutation checks (each red, restored from a copy):

| Mutation | Red |
|---|---|
| the four lists without the hook (before the fix) | unit: 4 of 4 (`expected +0 to be 240`) |
| the `scroll` listener records nothing | unit: 4 of 4; E2E `local`: the 3 group list tests (`Received: 0`) |
| the frame loop tries only once | unit: the "keeps trying" test (`expected 300 to be 500`) |
| `useListScrollRestoration` never restores | E2E `local`: 5 of 5 (`Received: 0`) |

## PR / commit

Branch `fix/back-scroll-position`. Fix commit: `fix(pantry): keep the group lists and the
Shopping list scrolled on Back`. PR opened by the main session.
