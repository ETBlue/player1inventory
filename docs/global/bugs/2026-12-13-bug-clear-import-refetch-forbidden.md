# Bug: a finished "Clear & import" of a cloud backup says it was refused

**Date:** 2026-12-13
**Branch:** `feature/templates-n2-web-data` (PR #627, catalog templates plan PR N2). The bug
is NOT from N2: it is on `develop` too (see *How it was found*).
**Areas:** settings (import) and the root layout (the onboarding redirect). More than one
area, so this doc lives in `docs/global/bugs/`.

## Bug description

A cloud "Clear & import" of a cloud backup writes every row, and then the import card shows:

> Some rows in this file belong to another household, so the import was refused. Your
> cloud data was already cleared before that happened. Your backup file is unchanged.

The data is fine. Only the message is wrong. The E2E test
`settings/import-households.spec.ts:542` ("user restoring a cloud backup with Clear &
import gets no extra empty Home") fails every time in `cloud`, also alone, with
`TimeoutError: locator.waitFor: Timeout 30000ms exceeded` in `waitForImportDone('cloud')`.

## How it was found

| Run | Result |
|---|---|
| `pnpm gate:e2e e2e/tests/settings/import-households.spec.ts --project=cloud` on `origin/develop` `c4cc4ebe` (no #627) | 1 failed (`:542`), 6 passed, the same page text |
| the same on #627 `c70b32f1` | 1 failed (`:542`), the same page text |

A trace of the failing run (`--trace on`) shows every import mutation answered with no
error: `ImportCheck`, `ClearAllData`, `BulkCreateLocations`, `BulkCreateItems`,
`BulkCreateItemStocks`, `BulkCreateInventoryLogs`, `BulkCreateShoppingCarts`,
`DeleteLocation`, `RecordImport`. The ONLY error is the next request, a `PantryData`
query: `FORBIDDEN` at `itemStocks`, from `requireLocationRole`.

## Root cause

Three steps, each correct alone:

1. `importCloudData` (`apps/web/src/lib/importData.ts`), strategy `clear`: after the bulk
   writes, `deleteHomeIfUnused` deletes the fresh "Home" that `clearAllData` made
   (decision 6). That "Home" is still the tab's active location at that moment.
2. Since commit `74c684c3` (2026-12-12, catalog templates plan PR T2, "send a new cloud
   account to onboarding"), the root layout renders `OnboardingRedirect` inside
   `ActiveLocationProvider` on EVERY page, Settings included. It calls `useItems()`, so a
   `PantryData` query for the active location is always open. Before that commit it got
   the `'local'` sentinel in cloud mode and the query stayed skipped.
3. The import ends with `resetStoreAfterImport`, which calls `client.resetStore()`. That
   refetches every open query and rejects when one refetch rejects. The `PantryData`
   refetch asks for the deleted "Home", and the server answers `FORBIDDEN`
   (`requireLocationRole`: a location that does not exist is `FORBIDDEN` on purpose).
   `resetStoreAfterImport` ignored only an `AbortError`, so it rethrew. `importErrorKind`
   sees a `FORBIDDEN` with strategy `clear` and picks `forbiddenAfterClear`: "the import
   was refused".

So the refusal message came from a screen query, not from the import. Step 2 is most
likely why the test started to fail on `develop`: before it, nothing kept a `PantryData`
query open on Settings. This was NOT proved by a run on the commit before `74c684c3`.

## Fix applied

`resetStoreAfterImport` also ignores a rejection that is a GraphQL error
(`CombinedGraphQLErrors.is(err)`): the server answered a refetched query with an error. That
query belongs to a screen, which shows its own error state, and every row is written by
then. A network error is still rethrown, as the 2026-10-31 decision asks
(`docs/global/bugs/2026-10-31-bug-cloud-copy-aborted-on-pantry.md`).

Not done: changing the active location before `deleteHomeIfUnused`. The import has no
access to the active location provider, and `ActiveLocationProvider` already moves the tab
to a valid location once `GetLocations` answers.

## Test added

- `apps/web/src/lib/importData.test.ts`: three tests, one per strategy, "user importing to
  cloud with {strategy} is not told the file was refused when a refetched screen query is
  FORBIDDEN". `resetStore` rejects with a `CombinedGraphQLErrors` of code `FORBIDDEN`; the
  import must resolve. Red before the fix (3 failed); green after (239 passed in the file).
  Mutation: the new `CombinedGraphQLErrors.is(err)` line removed, the 3 tests red, the other
  236 green; restored from a copy and checked with `cmp`.
- The existing test "user copying to cloud is still told it failed when the cache refresh
  fails for another reason" (a network error) stays green: that decision is kept.
- E2E: `e2e/tests/settings/import-households.spec.ts:542` is the guard in a real browser. It
  failed on `origin/develop` `c4cc4ebe` and on `c70b32f1` (before the fix), and passes with
  the fix (7 passed in the file, `cloud`).

## PR / commit

PR #627 (`feature/templates-n2-web-data`). Fix and unit tests: commit `2e3c03b5`.
