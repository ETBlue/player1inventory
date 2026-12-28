# Bug: the Pantry total view waits for 4 database queries in a row

**Date:** 2026-12-28
**Branch:** `fix/item-stocks-tree-round-trips` (from `develop` at `5d304c526`)
**Area:** `itemStocks` and `itemGroupStocks` with `includeSubLocations: true`
(`apps/server/src/resolvers/itemStock.resolver.ts`, `itemGroup.resolver.ts`). Earlier fixes of
the same kind: `docs/global/bugs/2026-12-27-bug-bulk-recipes-round-trips.md` and the section
*Bulk import round trips (2026-12-26)* of `docs/global/permissions/2026-12-06-households-as-built.md`.

## Bug description

In production the server and the database are far apart. Each query costs 150 to 250 ms
(`lib/transactionLimits.ts`). The Pantry total view (sub-locations PR W2, #747) reads
`itemStocks(locationId, includeSubLocations: true)`. It waited for 4 queries one after
another. The own view waited for 2.

## Root cause

The resolver ran these steps in a row:

| Step | Query |
|---|---|
| 1 | the role check (`requireLocationRole`, one `locationMember.findFirst`) |
| 2 | the location's top (`location.findFirst`, `select: { topLocationId }`) |
| 3 | every row of that tree (`location.findMany` by `topLocationId`) |
| 4 | the stock rows (`itemStock.findMany`) |

Step 3 needs the answer of step 2, and step 2 waited for step 1, but it did not need its
answer. `itemGroupStocks` used the same code (`subtreeOf`).

## Fix

- `subtreeOf` reads the tree in ONE query: the rows whose top has the location among its
  tree rows (`where: { top: { treeLocations: { some: { id } } } }`). Prisma sends a relation
  filter as one SQL statement. The role check already uses the same relation
  (`countedTopRole` in `lib/authz.ts`).
- `locationIdsAfterRoleCheck` sends the role check and the tree read TOGETHER. The role check
  still decides: when it refuses, its error is thrown and the tree ids are dropped. The stock
  rows are read only after the role check passed.
- No authz helper changed. No GraphQL schema change. No web change.

| View | Before | After |
|---|---|---|
| own view (`includeSubLocations` false, null or absent) | 2 in a row | 2 in a row |
| total view | 4 in a row (4 queries) | 2 in a row (3 queries) |

`locationWarnings` and `locations` do not use this code (they read with
`locationIdsWithRole`), so they did not change.

## Tests

`apps/server/src/resolvers/itemStock-round-trips.resolver.test.ts`. `countingClient`
(`test/countQueries.ts`) now notes the round trip of each call: calls sent together share
one. `roundTripsInARow` gives the number a person waits for.

| Test | Guards |
|---|---|
| `user waits for 2 queries in a row for the own view` | the own view stays at 2 |
| `user waits for 2 queries in a row for the total view, and still sees only the subtree` | the fix, and the subtree answer |
| `a person with a role at another tree only is still refused in the total view` | the role check still decides; no stock read |
| `itemGroupStocks round trips` (2 tests) | the same for the group stock rows |
| `the stock fake models the one-read tree filter` | the fake's new `top` filter |

Mutations (each went red, then green after restore):

- The code before the fix: both total view tests were red (`expected 4 to be 2`).
- The role check awaited before the tree read: both total view tests red (3 in a row).
- The role refusal ignored: the 2 refusal tests in this file and
  `itemStock-tree.resolver.test.ts` › `a person with a role at another tree only is refused,
  and gets no rows` were red.
- The fake's `top` filter matching every tree: the fake test was red. The resolver tests
  stay green with that mutation, because `subtreeIds` keeps only the rows below the location.

No unit test runs real SQL. The cloud E2E specs that read the total view ran against the
local database (see the PR).
