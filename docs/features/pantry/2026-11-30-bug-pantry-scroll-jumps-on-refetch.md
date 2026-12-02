# Bug: the pantry scroll position jumps when a refetch lists the items in another order

**Date:** 2026-11-30
**Branch:** `fix/state-restore-scroll-flake` (from `develop` at `fb1f6859`)
**Area:** pantry list (`PantryListView`), and every list that uses `sortItems`

## Bug description

Seen first as a flaky E2E test: `e2e/tests/item-list-state-restore.spec.ts`, the `cloud`
test *user can navigate to item detail and back with scroll position restored when filter
panel is open*. It failed in 4 full gates, always with a value error on the restored
`scrollTop`, never a timeout:

| Gate | Expected | Received |
|---|---|---|
| 2026-11-27, `7569e21f` (item stock active design doc) | `>= 2692` | `2058` |
| 2026-11-29 (catalog names PR 2) | `>= 2692` | `481` |
| 2026-11-30, `feature/quick-edit-stock-settings` (q10) | `>= 2692` | `481` |
| 2026-11-30, `feature/catalog-name-i18n-web-display` (d6) | `>= 2692` | `0` |

Alone, at low load, it passed every time. All four failures were in gates on a busy
machine (load average 14 to 93).

**What a user sees:** in cloud mode, they scroll down the pantry, open an item, and go
back. The list first comes back at the right place. Then, a moment later, it jumps to
another place, often to the top. The same jump can happen on any refetch of the pantry
(going back, a live update, the app coming back to the front). It happens more on a slow
connection or a slow phone, because the cached list and the fresh list are shown at
different moments.

## Root cause

Three facts together:

1. **The server's `items` query has no `ORDER BY`** (`apps/server/src/resolvers/item.resolver.ts`,
   `prisma.item.findMany({ where: { householdId } })`). Postgres may return the rows in a
   different order on each read.
2. **`sortItems` kept equal items in the order they arrived** (`apps/web/src/lib/sortUtils.ts`).
   The pantry's default sort is `expiring`, and every item with no expiry date is equal on
   it. So the order on screen was the server's row order.
3. **The pantry reads `PantryData` with `cache-and-network`.** On Back it renders the cached
   list, `useScrollRestoration` scrolls it back to the saved place, and then the network
   answer arrives. When that answer lists the items in another order, React moves the
   cards. Chrome's scroll anchoring (`overflow-anchor: auto`, the default) keeps the
   anchor card where it is on screen, so the scroll position moves with that card. The
   card near the bottom can move to the top, so the list jumps to the top.

**How it was proved** (timeline probe in the browser: `MutationObserver`, the scroll
event, `fetch`, and `scrollTop` on every animation frame; under about 70 busy CPU
processes; raw logs in the session scratchpad, `srs/stress2.log` and `srs/stress4.log`):

```
 1036ms top=2722 h=3335 items=40           <- restored correctly
 1162ms FETCH< PantryData                  <- the fresh answer arrives
 1208ms MUT +37 -37 top=0 h=3335 items=40  <- 37 cards moved, height unchanged, scroll to 0
 1212ms FETCH> LastPurchaseDates           <- sent again with the item ids in a NEW order
```

In passing runs the `PantryData` answer arrived too, but no cards moved. The second
`LastPurchaseDates` request carries the item ids in the order of the new list. Its
`itemIds` changed, so the order of `items` changed.

The earlier guess was the fixed `page.waitForTimeout(400)` before the read. That guess was
wrong: in the failing runs the scroll was RIGHT at 400 ms and became wrong later, and it
stayed wrong 3.6 s later too.

## Fix applied

`sortItems` gives equal items one fixed order: by name (A to Z, whatever the direction),
then by id (`compareTies` in `apps/web/src/lib/sortUtils.ts`). The chosen field and
direction still come first. So the order on screen no longer depends on the server's row
order, and a refetch with the same data moves nothing.

Side effect: in local mode, equal items were in Dexie id order and are now in name order.
`sortItems` is shared, so the shopping cart, the shelf, vendor and recipe pages and the
four settings item lists get the same fixed order.

Not changed:

- The server still has no `ORDER BY` on `items`. With the client fix the order on screen
  does not depend on it. Adding one would need a server release.
- Scroll anchoring is still on. When the data really changes (another person renames an
  item, so it moves), the list can still move. That is a real change, not this bug.

## Test added

| Test | What it proves |
|---|---|
| `apps/web/src/lib/sortUtils.test.ts`, `describe('sortItems - equal items')`, 8 tests | equal items come out in one order for `expiring`, `purchased` and `stock`, both directions, whatever order they arrive in; same name is decided by id; a dated item still sorts first |
| `e2e/tests/item-list-state-restore.spec.ts`, test 4 (cloud) | the test now makes the bug happen every time: after the item page opens, every `PantryData` answer lists the items in REVERSE order (`reverseItemsInPantryData`, through `page.route`). The test waits until the page has rendered that answer (the next `LastPurchaseDates` request with the reversed first id), then checks the scroll |

The fixed waits in the same file are gone: tests 3 and 4 poll `scrollTop`
(`expectScrollRestored`), test 1 waits for `?q=milk` in the URL, test 2 for the sort
button to say "Name", test 4 for `?filters=1`.

**Mutation checks:**

| Mutation | Result |
|---|---|
| no fix (E2E test 4 with the reversed answer, `develop` code) | **red 3 of 3** (`--repeat-each=3`), `Expected: >= 2692, Received: 0`, at load about 2 |
| `compareTies` removed from `sortItems` | **7 of the 8 new unit tests red**. The 8th ("a dated item still sorts first") is a control: it checks that the chosen field still wins, and it passes either way |

## Proof after the fix

| Run | Result |
|---|---|
| `--project=cloud`, the file, `--repeat-each=10`, load about 2 | **40 passed** |
| `--project=local`, the file, `--repeat-each=10` | **40 passed** |
| `--project=cloud`, the file, `--repeat-each=10`, under about 70 busy CPU processes (load up to 106) | **39 passed, 1 failed**. All 20 scroll checks passed. The one failure was in test 3's SEED: `apiRequestContext.post: read ECONNRESET` in `seedItems` (the overloaded API server reset a connection). It is not the scroll check |
| the same stress, BEFORE the fix (no reversed answer, only the load), three runs | test 4 red in 2 of 5 (`Received: 0` and `1145`; the run stopped early), 0 of 6, and 1 of 10 (`Received: 0`). Test 3 (no filter panel) was red once too, but with the same seed `ECONNRESET`, not a scroll value. Test 3 reads `PantryData` the same way, so it could hit the same bug, but no run showed it |

## PR / commit

- Commit 1, fix and tests: `329708bb` on `fix/state-restore-scroll-flake`
- PR: *not opened yet*
