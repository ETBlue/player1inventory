# Bug: after Cancel on the app's Back, a later Back goes to the wrong page

Date: 2026-12-13. Areas: navigation (`useAppNavigation`) and notes (`NoteDraftGuard`).
Known gap of PR #630 (gap G4 of
`docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`).

## Bug description

1. A page with an unsaved note draft (a vendor, recipe or shelf Notes tab, or the
   notes panel on a cart page).
2. The person presses the app's **Back** button. The "Unsaved note" dialog opens.
3. The person presses **Cancel**. The page stays. So far this is right.
4. Later the person opens another page from this one (for example an item from a
   tag page), and presses **Back** there.
5. Back goes to an older page, or to the fallback page, not to the page from step 1.

## Root cause

`useAppNavigation().goBack` (`apps/web/src/hooks/useAppNavigation.ts`) did two
things in this order:

1. `saveNavigationHistory(result.history)`: it saved the history CUT after the Back
   target, so the current page was no longer in it.
2. `router.history.push(result.to)`.

`NoteDraftGuard` blocks step 2 with TanStack `useBlocker`. On Cancel the push never
happens (`@tanstack/history` `tryNavigation` returns before `pushState`), but step 1
had already run. So the stored history (`app-navigation-history`) no longer held the
page the person still looks at. The tracker (`useNavigationTracker`) records only
new locations, so nothing put it back.

The next page opened from it was appended after the old target, so its opener was
wrong. When the cut was empty (Back would have gone to the fallback), the next page
had no opener at all, and its Back went to the fallback.

## Fix applied

`goBack` now pushes first and saves the cut history only when that push LANDS
(commit `3c0a2ca1`):

- It adds a one-time `router.history.subscribe` listener, then calls
  `router.history.push(result.to)`.
- `@tanstack/history` calls the listener for the next navigation, before the router
  renders it, so the cut is saved before the tracker records the new page. The tracker
  then updates the target's entry in place (rule R6 of `recordVisit`), as before.
- The listener saves only when that navigation shows the page of `to`
  (`isSamePage`, so an encoded search string still matches). Any other navigation only
  removes the listener. So after Cancel, a link the person follows later does not apply
  the old cut.
- After **Discard** the held push runs, and the listener saves the cut.

The order "save, then push" was called "defensive" in the old comment. It was the cause.

## Test added

| Test | What it proves |
|---|---|
| `useAppNavigation.router.test.tsx`, *when a blocker holds the push (Cancel)* (3 tests, a real memory router with the tracker and a TanStack `useBlocker`) | after Cancel the stored history is unchanged, and Back from an item opened next returns to the tag (also when Back would have gone to the fallback); after Discard the history is cut once |
| `useAppNavigation.test.ts`, *user who cancels a held Back keeps the stored history*, *saves the cut history when the push lands* | the hook with a fake history: no save when the push never lands; the cut is saved when it does |
| `e2e/tests/notes.spec.ts`, *user who cancels the cart page's Go back on an unsaved note still gets back to the cart from an item* (local and cloud) | the real flow: cart opened from Shopping, a cart note draft, Go back, Cancel, then an item opened from the cart; the item's Go back returns to the cart |

Mutation checks, each restored and green again:

| Mutation | Red |
|---|---|
| save the cut BEFORE the push again (the old code) | 3 unit tests |
| save on any next navigation (no `isSamePage` check) | 2 router tests |
| never save the cut | 7 unit tests (every Back test that reads the history) |
| the old `useAppNavigation.ts` from `origin/develop`, E2E local | the new E2E test: `Expected pattern: /\/shopping\/…c0c0$/`, `Received string: "http://localhost:5175/shopping?sort=recent&dir=desc"` |

## PR / commit

Fix: `3c0a2ca1` on `fix/notes-draft-cancel-goback`. PR: see the branch's PR into `develop`.
