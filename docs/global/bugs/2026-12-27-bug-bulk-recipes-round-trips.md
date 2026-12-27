# Bug: importing recipes makes 4 database queries per recipe

**Date:** 2026-12-27
**Issue:** #740 (part: test 1)
**Branch:** `fix/bulk-recipes-round-trips` (from `develop` at `1e353fafc`)
**Area:** `bulkCreateRecipes` in `apps/server/src/resolvers/import.resolver.ts`. Earlier fix
of the same kind: `bulkCreateItems`, section *Bulk import round trips (2026-12-26)* of
`docs/global/permissions/2026-12-06-households-as-built.md`.

## Bug description

`e2e/tests/back-scroll-position.spec.ts`, test `user can go back from a shelf view to the
shelf list on a phone at the same scroll position`, failed in the full Neon run of release
R2 with `Test timeout of 30000ms exceeded`. It passed on the local database and when its file
ran alone on Neon.

The timeout came at the last check, but the check was not the problem. In that run the five
tests of the file took 30 s (the failed one), 25 s, 25 s, 20 s and 21 s on Neon, and about
1 s each on the local database. Most of that time was the seed, before the page opened.

## Root cause

The seed (`seedCloudFixture`) imports 25 vendors, 25 shelves and 25 recipes. The vendors and
the shelves are one `createMany` each. `bulkCreateRecipes` wrote one recipe at a time, with 4
queries per recipe: `recipe.create`, `item.findMany` (the recipe's items),
`recipeItem.createMany`, `recipe.findUniqueOrThrow`. So 25 recipes cost 100 round trips.

Shown on the local `cloud` project with every SQL query delayed by 150 ms (a temporary Prisma
query extension, not committed): the seed took **23.3 s**. With the 30 s test budget, the
page steps had less than 7 s left.

The same cost is real for people: restoring a backup or importing recipes into the cloud
runs the same mutation. In production each query costs 150 to 250 ms
(`lib/transactionLimits.ts`), so 100 recipes took about 60 to 100 s.

The scroll position itself was fine. With the same 150 ms delay the list came back at the
same position (624 px before, 624 px after).

## Fix

`bulkCreateRecipes` makes the same queries for any batch size:

| Step | Queries |
|---|---|
| role reads and the import guard | unchanged |
| the items every recipe names | 1 `item.findMany` |
| the recipes | 1 `recipe.createMany` |
| the item lines | 1 `recipeItem.createMany` |
| the answer, in the order of the payload | 1 `recipe.findMany` with `include: { items: true }` |

The rules are the same: an item of another household, or an item that is not consumable, is
skipped and the recipe still lands; the caller's own existing recipe is skipped. One change:
a taken id now fails the whole batch before anything is written. Before, the recipes before
it in the list were already written.

## Tests

`apps/server/src/resolvers/import-round-trips.resolver.test.ts`, `bulkCreateRecipes round
trips`:

| Test | Guards |
|---|---|
| `makes the same queries for 1 recipe and for 20 recipes` | the fix |
| `user still gets every recipe with its items, and an item that is not consumable is skipped` | the import rules after the rewrite |
| `user does not get a second copy of a recipe the household already has` | the own-row skip |

`import-ownership-item.resolver.test.ts`, `bulkCreateRecipes' closing read is scoped to the
caller`: changed from `findUniqueOrThrow` to the last `recipe.findMany`.

Mutations (each went red, then green after restore):

- The old loop (before the fix): `makes the same queries …` and `user does not get a second
  copy …` were red.
- `householdId` removed from the closing `recipe.findMany`: the closing read test went red.
- The consumable filter on the item lines removed: `user still gets every recipe …` and
  `recipe-consumable.resolver.test.ts` › `user importing a recipe that names a
  non-consumable item gets the recipe without it` went red.

E2E, local `cloud` project with every SQL query delayed by 150 ms: the seed of the shelf test
went from 23.3 s to 8.7 s, and the 5 tests of `back-scroll-position.spec.ts` passed.
