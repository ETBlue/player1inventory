# Bug: the group view divider tests fail on a loaded machine

## Bug Description

On a loaded machine (load average 20 to 140, other sessions share it), these unit tests
fail often in a full `pnpm test`. Each one passes when its file runs alone.

| File | Test |
|---|---|
| `apps/web/src/components/pantry/RecipeGroupView.test.tsx` | "user sees recipes with nothing stocked here below a divider" |
| `apps/web/src/components/pantry/ShelfGroupView.test.tsx` | "user sees shelves with nothing stocked here below a divider, still ordered by `order`" |
| `apps/web/src/components/pantry/VendorGroupView.test.tsx` | "user sees vendors with nothing stocked here below a divider" |

The error:

```
TestingLibraryElementError: Unable to find role="button" and name "Alpine Mart"
```

They failed on `develop` too. They block `git push`, because `.husky/pre-push` runs
`pnpm test`. Under very high load, tests in `apps/web/src/routes/index.test.tsx`
("Home page filtering integration") also failed, with "Test timed out in 5000ms".

The app code is not wrong. Only the tests fail.

## Root Cause

Each test renders the WHOLE app (`routeTree`) at `/?groupBy=…`, then waits for the first
group card with `screen.findByRole('button', { name })`. That call uses Testing
Library's default budget of **1000 ms**.

Before the card can show, the app does this chain of work, one step after the other:

1. The first React render of the whole app shell (sidebar, providers, toolbar).
2. A Dexie read of the locations (through fake-indexeddb), so the active location is
   checked against the list.
3. The pantry reads (items, stock rows, recipes or vendors or shelves).
4. The group view renders its cards.

Measured on 2026-11-30 with a timing probe (a copy of the recipe test that logged when the
page text changed), with the three files running 6 times at once:

| Moment after `render()` | First test of the file | Later tests |
|---|---|---|
| app shell text shows | 455 to 509 ms | 58 to 146 ms |
| location name shows | 693 to 776 ms | 193 to 271 ms |
| first group card shows | **957 to 1135 ms** | 354 to 513 ms |

With the file alone at load about 15: 174 ms for the first test, about 55 ms later.

So the slow step is the FIRST full-app render in each test worker. It pays the cold start
(code that V8 has not compiled yet, first React mount of every component). The divider
tests fail because each one is the first test of its file. The wait condition (the card)
is the right one. The budget (1000 ms) is too small for that chain on a loaded machine.

`index.test.tsx` has the same cause with a different limit: a whole test, with many user
steps on the full app, takes longer than Vitest's default 5000 ms test timeout.

## Fix Applied

*TBD*

## Test Added

*TBD*

## PR / Commit

*TBD*
