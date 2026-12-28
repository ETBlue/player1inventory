# Bug: the location list timed out on Neon, and a late form took the focus from the title switcher

**Date:** 2026-12-28
**Branch:** `fix/neon-locations-timeout-switcher-focus` (from `develop` at `0214277ee`)
**Found in:** the full Neon E2E run for release G-S. Earlier fixes of the same kind:
`2026-12-28-bug-item-stocks-tree-round-trips.md`, `2026-12-27-bug-neon-e2e-short-waits.md`.

Two bugs. Both show only when every database query is slow, as in production (the server
and the Neon database are far apart; each query costs 150 to 250 ms,
`apps/server/src/lib/transactionLimits.ts`).

## Bug 1 (server): the first sign-in transaction ran past 5 s

### Symptom

The GraphQL `locations` query failed with
`Invalid tx.user.findUnique() invocation in apps/server/src/lib/household.ts:251 ...
Transaction already closed: ... The timeout for this transaction was 5000 ms, however
5425 ms passed`. In the same run, `/e2e/cleanup` once failed with
"Timed out fetching a new connection from the connection pool (connection limit: 21)".

### Root cause

The `locations` query reads no data in a transaction. The transaction in the error is the
first sign-in of `ensureHousehold` (`lib/household.ts`), which `requireHousehold` runs for a
person with no household yet. Every E2E test starts with a new person, so every test runs it.

- A page sends several queries at once. Each one ran `ensureHousehold`, missed the first
  read, and opened its OWN transaction. All but one then waited for the `User` row lock,
  each holding a pool connection while it waited.
- The transaction made 6 queries, with Prisma's default 5 s limit. Line 251 is the read
  of the `User` row after the claim. It is reached only by the transaction that won the
  claim, so that claim itself waited about 5 s for the row lock. The likely cause: the
  transaction holding the lock before it did not commit (it failed), so the waiting one
  matched the row. This is NOT proved: no unit test runs real SQL, and nothing was run on
  Neon.
- The pool error in `/e2e/cleanup` fits the same picture (connections held by waiting
  transactions), but it is not proved either.

The `locations` query itself also waited for 7 queries in a row (measured, see below):
the household, the role rows, the tree ids, the rows again by id, the preference rows,
then the role rows and the tree again for `myRole`.

### Fix

- `ensureHousehold`: the parallel first requests of one process share ONE setup run
  (`setupInFlight`). A failed run is removed, so the next request tries again. The display
  name comes from the read before the transaction, so the transaction makes 5 queries,
  not 6. The transaction uses `LONG_TRANSACTION` (20 s). The row lock still guards
  requests that reach another process.
- `locations`: a new authz helper, `locationsWithRole` (`lib/authz.ts`), reads the role
  rows and the whole tree rows once, and fills the request's `myRole` cache from the same
  reads (`locationRolesByLocation` uses the same two reads). The preference rows start
  together with the household read.
- No GraphQL schema change. No web change for this bug.

| Read | Before | After |
|---|---|---|
| `locations` (the web's `GetLocations`) | 7 in a row (7 queries) | 3 in a row (4 queries) |
| first sign-in transaction | 6 queries, 5 s limit, one transaction per parallel request | 5 queries, 20 s limit, one transaction per person per process |

### Tests

- `apps/server/src/resolvers/location-round-trips.resolver.test.ts`: the round trips of
  `GetLocations` (`roundTripsInARow`), and the list still holds only the locations with a
  role (not a tree of the same household without a role, not the second household).
- `apps/server/src/lib/household.test.ts` › *first sign-in on a slow database*: the 5
  queries and `LONG_TRANSACTION`; ten parallel requests make ONE transaction; a failed
  run is tried again.

## Bug 2 (web): a late form took the focus and closed the title switcher

### Symptom

`e2e/tests/entity-switcher.spec.ts:319` failed twice on `cloud-neon` at different lines:
the open list had no options (line 333), and after the second Escape the focus was not on
the title button (line 358).

### Root cause

An app bug, not only a short wait. The Info tab of a tag, tag type, vendor, recipe and
nutrient or effect page mounts its form only after the row, the lists and the household
role have loaded. The name field had `autoFocus`. On a slow network the person can open
the title switcher before that. When the form mounts, `autoFocus` moves the focus to the
name field. The switcher's popover sees the focus leave and closes.

Shown on the local `cloud` project with every SQL query delayed by 350 ms (a temporary
Prisma query extension, not committed). In the snapshot of each failing test the list was
gone and `combobox "Name" [active]` had the focus: the switcher tests at lines 259, 293
and 319. After the fix, the tests at lines 293 and 319 passed at the same delay. A person in production would see the list close by itself.

### Fix

`LocalizedNameField` has a new `autoFocus` value, `'whenIdle'`: on mount it focuses the
name field only when nothing else has the focus. It runs in a layout effect, after the old
page's elements are gone and before `NameProposals` marks itself mounted, so the proposal
list still stays closed on that first focus. The five Info forms (`TagInfoForm`,
`TagTypeInfoForm`, `VendorInfoForm`, `RecipeInfoForm`, `ReferenceInfoForm`) use it.

### Tests

- `LocalizedNameField.test.tsx` › *autoFocus when idle*: focus when idle; no focus when
  another field has it.
- `TagInfoForm.test.tsx`: the name gets the focus when the form opens, and the title search
  keeps it when the form mounts late.
- E2E `entity-switcher.spec.ts` on `cloud` with the query delay, before and after (see
  the PR).
