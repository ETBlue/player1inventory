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

A baseline run with 10 copies of the four files at once (load average 67 to 114) also
showed second tests failing now and then: "user sees no divider when every shelf …" (3 of
10), "user sees no divider when every vendor …" (1 of 10) and, in `index.test.tsx`, "user
can filter items by selecting tags" (6 of 10), with an empty `<body>`. So at very high load
a later test can also pass 1000 ms. The cause is the same chain.

## Fix Applied

The tests now wait long enough for that chain. They still wait for the same element, and
no assertion changed.

| Part | What |
|---|---|
| `apps/web/src/test/appLoad.ts` (new) | `APP_LOAD_WAIT = { timeout: 10_000 }` for the FIRST wait after a full-app render, and `APP_TEST_TIMEOUT = { timeout: 20_000 }` for the `describe` block. The test timeout must be longer than the wait, or Vitest stops the test first |
| the three group view test files | the first `findByRole` after each `render…GroupView()` gets `APP_LOAD_WAIT` (6 + 5 + 5 calls); the `describe` gets `APP_TEST_TIMEOUT` |
| `apps/web/src/routes/index.test.tsx` | the first wait after each `renderApp()` gets `APP_LOAD_WAIT` (19 calls: 11 `waitFor`, 8 `findBy*`), and so does the first `findByRole` in the `openSearch` helper; the `describe` gets `APP_TEST_TIMEOUT` |

Why a longer wait and not another condition: the tests already wait for the right thing,
the card itself. There is no earlier signal that means "the data has loaded": the pantry
reads start only after the location read, and `queryClient.isFetching() === 0` is also
true for a moment between those steps. A longer `findBy*` budget costs nothing when the
code is right, because it returns as soon as the element shows. Only a real failure waits
the full 10 s. Later waits in the same test start after the data has loaded, so they keep
the default.

Rejected: raising Testing Library's `asyncUtilTimeout` in `setup.ts` for every test. That
would make every real failure in the whole suite 10 times slower to report, also in tests
that do not render the whole app.

## Test Added

No new test. The change is in the tests. Proof, all on 2026-11-30 in the worktree, with
other sessions loading the machine:

| Run | Load average | Runs | Failed tests |
|---|---|---|---|
| before, 6 copies of the 3 group files + `index.test.tsx` at once | about 14 | 6 | **14** (only the 3 divider tests) |
| before, the same, 6 at once | 70 to 80 | 6 | **23** |
| before, the same, 10 at once | 67 to 114 | 10 | **49** |
| after, 6 at once, twice | 30 to 92 | 12 | **0** |
| after, 10 at once, twice | 20 to 90 | 20 | **0** |
| after, full `pnpm test` | 18 to 42 | 1 | 0 (web 4612 / 419 files, server 3269 / 98, spec 80) |
| after, `pnpm test:web` again | 28 to 35 | 1 | 0 |

Mutation checks, each run on the fixed tests and then restored from a copy:

| Mutation | Result |
|---|---|
| `VendorGroupView.tsx`: no partition (`stockedVendors = vendors`, `unstockedVendors = []`) | **red**: "user sees vendors with nothing stocked here below a divider" and "user sees no no-vendor card when nothing is unfiled anywhere", `Unable to find an element with the text: /not stocked here/i` |
| `RecipeGroupView.tsx` and `ShelfGroupView.tsx`: the same mutation | **red**: 4 tests, among them both divider tests |
| `VendorGroupView.tsx`: no stocked card renders (`stockedVendors = []`) | **red** after 10045 ms: `Unable to find role="button" and name "Alpine Mart"`. So a missing card still fails with the Testing Library error, not with a Vitest timeout |

## PR / Commit

Fix: `f313f27d` on `fix/group-view-divider-flake`. PR: not opened yet.
