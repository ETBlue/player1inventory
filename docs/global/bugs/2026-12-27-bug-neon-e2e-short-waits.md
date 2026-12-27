# Bug: two cloud E2E checks waited 5 s for steps that need many round trips

**Date:** 2026-12-27
**Issue:** #740 (part: tests 2 and 3; test 1 is
`docs/global/bugs/2026-12-27-bug-bulk-recipes-round-trips.md`)
**Branch:** `fix/neon-e2e-waits-740` (from `develop` at `1e353fafc`)
**Area:** E2E tests only. The app does not change.

## Bug description

In the full Neon run of release R2 (`pnpm gate:e2e:all:neon`), two `cloud-neon` tests failed.
Both passed on the local database, and both passed when their files ran alone on Neon.

| Test | Error |
|---|---|
| `catalog-names.spec.ts` `user can pick a measurement unit and switch to it on the Info tab` | `expect.poll` timed out after 5000 ms: the server still had `targetUnit: package` |
| `household-switch.spec.ts` `user can switch household and sees no cart row of the old one` | `toBeVisible` of "Remove Old Milk" timed out after 5000 ms |

In that run every cloud test was much slower than on the local database: the catalog-names
test took 14.1 s on Neon and 1.0 s locally, the household-switch test 17.4 s and 2.2 s.

## Root cause

No race in the app. Each check waits for a step that needs many database round trips one
after another, and on Neon in a full run 5 s was not enough.

Shown on the local `cloud` project with every SQL query delayed (a temporary Prisma query
extension, not committed) and the GraphQL requests timed in the browser:

- **The unit switch save.** `applyUnitSwitch` made about 17 queries one after another: the
  role reads, two checks per location (`requireLocationRole`, `requireLocationItems`), the
  catalog id check, the transaction (names, item, one stock row per location), the closing
  read. With 250 ms per query the request took 4.3 s. At the Neon failure the form was still
  locked: the save had not answered yet.
- **The first cart page load.** The row needs `GetLocations` (about 7 queries, 1.8 s with
  250 ms per query), then `VendorCart`, then `CartItems`, one after another. The row came at
  about 3.3 s. At the Neon failure the page still showed "No items yet": `PantryData` had
  not come back yet either.

Without the fix, both checks failed with the delay, at the same lines as on Neon:

- the unit switch save with 350 ms per query: the server still had `package`, and the form
  was still locked (the same page state as on Neon);
- the first cart page load with 450 ms per query: the row was there as "Add Old Milk" (the
  cart items had not come back yet). On Neon the page was one step earlier ("No items
  yet"). With 350 ms per query this check still passed.

With the fix, both tests passed at the same delays, so the page does reach the right state.
In the 450 ms run the second cart page load of the same test (after the switch, "Remove New
Bread") failed with its 5 s wait too. It is the same chain, so it gets the same wait.

An earlier guess was a slow-network race like #737 and #738 (GraphQL answers delayed in the
browser). A browser delay of 1500 ms made the household-switch test fail too, but only
because the chain is long: the snapshot showed the row as "Add Old Milk", on its way to the
right state. The SQL delay is closer to Neon: there each query is slow, not each browser
request.

## Fix

The three checks (the save poll, and both cart page loads of the household-switch test) wait
`SEVERAL_ROUND_TRIPS_MS` (20 s, `e2e/helpers/timeouts.ts`), the wait the E2E rules name for a
step with several round trips. A comment at each check names the chain. No other wait
changed.

## Tests

| Check | Proof |
|---|---|
| catalog-names test, 350 ms per SQL query | red without the fix (`catalog-names.spec.ts:625`), green with it |
| household-switch test, 450 ms per SQL query | red without the fix (`household-switch.spec.ts:401`), green with it |

The real proof is a `cloud-neon` run after the Neon test branch has the latest migration.

## Known gaps

- The chains themselves are long. `GetLocations` gates every cloud page and costs about 7
  queries; `applyUnitSwitch` checks each location with 2 queries. Making them shorter is an
  app change for later, not part of this fix.
- Other checks right after a first cloud page load still wait 5 s. They passed in the R2 run.
- With 450 ms per query, the `/e2e/cleanup` of the household-switch test once failed with a
  Postgres deadlock (`40P01`) when it ran right after the catalog-names test. Seen once,
  only with the delay; not followed up.
