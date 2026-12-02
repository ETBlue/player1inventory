# Plan: a Consumable rule on filter shelves

Date: 2026-12-01. Design: `2026-12-01-shelf-filter-consumable-design.md` (decisions C1 to
C34). Brainstorming: `2026-12-01-brainstorming-shelf-filter-consumable.md`.

Three PRs. PR A and PR B are in two releases, because PR B's web selects a field and sends
an argument that today's server does not know (root `CLAUDE.md`, *When the web needs a
server change first*; `docs/global/ai-sop/2026-11-30-git-flow.md`, *Two releases when the
web needs the server first*). PR E is web only and needs no server change.

| PR | Branch | From | Into | Release |
|---|---|---|---|---|
| A, server | `feature/shelf-filter-consumable` (this branch: the three docs, then tasks A.1 to A.7) | `origin/develop` at `1967380b` | `develop` | in the SAME release as catalog names PR 3 to PR 6 and #460, which already wait in `develop` (owner answer 2026-12-02). PR A only adds optional fields, so it is safe with any web |
| E, web: the editable conversion table and the view-only rows (quick edit confirm and Info tab) | `feature/stock-conversion-edit` | `origin/develop` (any time; it does not wait for PR A) | `develop` | with any batch; it needs no server change (planned: the same release as PR A) |
| B, web: the shelf rule | `feature/shelf-filter-consumable-web` | `origin/develop` AFTER step 4 of *Deploy PR A* AND after PR E is merged into `develop` | `develop` | after Railway shows PR A active |

**The order is A and E (in either order, or at the same time), then B.** PR B reuses the
component and the helpers PR E builds (C30, C33), so PR E must be in `develop` first. PR E
does not wait for PR A: it sends `applyUnitSwitch`, which exists today. The server check of
numbers (C32) arrives with PR A; until then PR E's own field check is the only check, the
same as today, when the server checks no number at all.

(PR E is named "E" for "editable", not "Q": the quick edit plan already uses task names
Q.1 to Q.10.)

**Read the design first**, especially C6 (absent vs `null`), C10 (the order inside the
transaction), C11, C12 and C24 to C34 (the stock conversion, the editable table, the
view-only rows). The owner's answers of 2026-12-01 are in the brainstorming log, Q1 to Q12;
the tasks below follow them.

**Every task:**

- TDD: write the failing test, see it red, write the code, see it green.
- Run the gate from the root `CLAUDE.md`, *Verification Gate*, at the end of each task:
  root `pnpm lint`, root `pnpm build 2>&1 | tee /tmp/p1i-build.log`,
  `(cd apps/web && pnpm build-storybook)`, root `pnpm check`, the `TS6385` grep, root
  `pnpm test`. Measure the test counts before you start (do not quote this file or any
  other doc).
- Run each mutation check named in the task: break the named line, see the named test go
  RED, restore from a copy (`cp file /tmp/green-…` first; never `git checkout --` with
  uncommitted work), see it green.
- Commit per task, by path, scope in the message, plain English. After the commit, check
  the commit holds your change with `git show <sha> -- <file>` (`lint-staged` rewrites
  staged files).
- Report in the shape of root `CLAUDE.md`, *Pull Requests and Agent Reports*, including
  *What the plan got wrong*.

## PR A: server

### A.1 The shared type

- `packages/types/src/index.ts`:
  - `export type ConsumableRule = 'consumable' | 'notConsumable'`;
  - `FilterConfig.consumable?: ConsumableRule`, with a comment ("no key: any item; read
    through `consumableRuleOf`");
  - `export function consumableRuleOf(value: unknown): ConsumableRule | undefined`: the value
    when it is one of the two strings, else `undefined`. Callers pass `fc?.consumable`.
- Tests: `packages/types` has no `test` script, so `pnpm test` would skip a test file there.
  Put them in `apps/server/src/lib/consumableRule.test.ts` (importing from `@p1i/types`):
  both values, `undefined`, `null`, `''`, `'Consumable'`, `true`, `1`.
- Do NOT change the web's `ConsumableFilter` here (that is B.1). The web builds unchanged:
  every web copier names its keys, so a new optional key changes no web type check. Check it
  with the root `pnpm build`.
- Mutation: make `consumableRuleOf` accept any string → the `'Consumable'` and `''` cases
  go red.

### A.2 Schema, `createShelf`, `updateShelf`, the field resolver

- `apps/server/src/schema/shelf.graphql`: the enum `ConsumableRule`, `consumable:
  ConsumableRule` on `type FilterConfig` and `input FilterConfigInput` (with the description
  "Absent: updateShelf keeps the stored rule. null: no rule."), exactly as design section 3.
  Leave `ApplyShelfFilterPicksInput` for A.4, so this commit stays one concern.
- Root `pnpm codegen`, then check the output, not the log:
  `grep -c "ConsumableRule" apps/server/src/generated/graphql.ts apps/web/src/generated/graphql.ts`
  (both must be above 0).
- `apps/server/src/resolvers/shelf.resolver.ts`:
  - `shelfResolvers` gains `FilterConfig: { consumable: (fc) => consumableRuleOf((fc as
    { consumable?: unknown }).consumable) ?? null }` (C8). Add `'FilterConfig'` to the `Pick`
    type, and register it in `resolvers/index.ts` beside `Shelf: shelfResolvers.Shelf`
    (`:62`). Without that line the resolver never runs.
  - one private helper, `filterConfigForWrite(input, stored)`:
    - `consumable` key absent in `input` → the stored rule (if any) is copied in;
    - `consumable: null` → the key is left out;
    - a value → that value.
    `createShelf` calls it with `stored` = `undefined`; `updateShelf` with
    `existing.filterConfig` (the scoped read it already makes, `:91`).
  - Comment above the helper: why absent and `null` differ (C6: old bundles and today's
    web send no key).
- Tests: new file `apps/server/src/resolvers/shelf-filter-consumable.resolver.test.ts`,
  with a `createOwnedRowFake<Row>({ model: 'Shelf', … })` store, the way
  `catalog-names.resolver.test.ts:91-137` builds one. Through `ApolloServer.executeOperation`:
  1. `createShelf(filterConfig: { consumable: notConsumable })` → the answer and the stored
     row carry `notConsumable`;
  2. `createShelf(filterConfig: { consumable: null, tagIds: [...] })` → the stored JSON has
     no `consumable` key (`Object.keys`, not `?.`);
  3. `updateShelf(filterConfig: { tagIds: [...] })` on a shelf stored with `consumable` →
     the rule is kept;
  4. `updateShelf(filterConfig: { consumable: null })` → the key is gone;
  5. `updateShelf(filterConfig: { consumable: consumable })` → changed;
  6. `updateShelf(name: "X")` with no `filterConfig` → the rule is kept (it was already);
  7. a stored row with `consumable: 'bogus'` → `shelves` answers `consumable: null` and no
     error.
- Mutation checks:
  - `updateShelf` writes `data.filterConfig = filterConfig` (no helper) → test 3 red;
  - the helper copies `null` through → test 4 red (key present);
  - delete the `FilterConfig` field resolver → test 7 red (`Enum "ConsumableRule" cannot
    represent value: "bogus"`).

### A.3 Move the stock conversion code out of `applyUnitSwitch` (no behaviour change)

- New `apps/server/src/lib/stockConversions.ts` (C26):
  - `requireStockConversions(ctx, itemId, conversions)`: the loop now at
    `resolvers/itemStock.resolver.ts:389-392` (`requireLocationRole(…, 'participant')` and
    `requireLocationItems(…, [itemId])` for each named location). Called BEFORE any
    transaction;
  - `writeStockConversions(tx, itemId, conversions)`: the loop now at `:486-489`
    (`writeStock(itemId, locationId, toData(quantities), tx)`). `tx` is required, not
    optional, so a caller cannot write outside the transaction by forgetting it. If `toData`
    is private to `itemStock.resolver.ts`, move it too (or export it); say which in the
    report.
  - Keep the long comments of both loops with the code they explain.
- `applyUnitSwitch` calls the two helpers. Nothing else in it changes.
- Tests: `resolvers/applyUnitSwitch.resolver.test.ts` and
  `resolvers/stock-live-publish.resolver.test.ts` must pass UNCHANGED; that is the proof of
  "no behaviour change". Measure their counts before and after. Add
  `lib/stockConversions.test.ts` only for what the resolver tests do not reach (for example:
  one `viewer` location among three refuses before any write).
- Mutation checks (each must turn an EXISTING `applyUnitSwitch` test red; if one stays
  green, the extraction lost coverage, say so):
  - `requireStockConversions` skips the role check → the existing viewer-refusal test red;
  - `writeStockConversions` writes with the global `prisma` instead of `tx` → the existing
    rollback test red.

### A.4 `applyShelfFilterPicks(consumable, stockConversions)`

- `schema/shelf.graphql`: `consumable: Boolean` and
  `stockConversions: [UnitSwitchStockConversionInput!]` on `ApplyShelfFilterPicksInput`,
  with the descriptions from design section 3. `UnitSwitchStockConversionInput` is declared
  in `schema/itemStock.graphql`; do not declare a second one.
- `resolvers/shelf.resolver.ts`, `applyShelfFilterPicks` (`:154-247`):
  - BEFORE the transaction, after the `requireCatalogIds` checks:
    - `stockConversions` non-empty and `input.consumable !== false` → `BAD_USER_INPUT`
      (C27), before any read;
    - `checkStockConversions(stockConversions, { leavesNonConsumable: input.consumable ===
      false })` (C32, built in A.4b);
    - `requireStockConversions(ctx, itemId, stockConversions)` when non-empty.
  - INSIDE the transaction, right after the `item` read and its `NOT_FOUND`
    (`:171-177`), in C10's order:
    ```ts
    const consumable = input.consumable ?? item.consumable
    if (input.consumable != null && input.consumable !== item.consumable) {
      await tx.item.update({ where: { id: itemId }, data: { consumable: input.consumable } })
    }
    await writeStockConversions(tx, itemId, stockConversions ?? [])
    if (input.consumable === false) {
      await tx.recipeItem.deleteMany({ where: { itemId } })
    }
    ```
    then the tags, the vendor, and the recipe, whose check (`:214`) reads
    `consumable === false`, not `item.consumable`.
  - AFTER the commit: `publishChange(ctx, ['STOCK'], stockConversions.map(c => ({
    locationId: c.locationId })))` (sends nothing for an empty list), then the existing
    `publishHouseholdChange(ctx, ['CATALOG'], householdId)`.
  - Update the comment block above the resolver and the one at `:209-213`.
- `apps/server/src/lib/consumable.ts`: the comment table gains
  "`applyShelfFilterPicks` with `consumable: false` | the item's `RecipeItem` rows are
  deleted, in its transaction".
- `resolvers/live-publish.guard.test.ts:174`: `applyShelfFilterPicks: { kinds: ['CATALOG',
  'STOCK'] }`. Count both lists before and after with the two commands in the root
  `CLAUDE.md` (H6b *Counts* table); the counts must not move (78 and 7 when this was
  written; measure them).
- Tests, flag and recipes: in `resolvers/recipe-consumable.resolver.test.ts`, describe
  `applyShelfFilterPicks and non-consumable items` (`:315`). Its fakes already model
  `item.consumable` and `recipeItem.deleteMany`; add `item.update` if the store lacks it
  (`ownedRowFake` has `update`). Cases:
  1. `consumable: false` on a consumable item in two recipes, with one tag → the item is
     `false`, both links are gone, the tag is added;
  2. `consumable: true` plus `addRecipeId` on a NON-consumable item → the item is `true`
     and the link exists;
  3. `consumable: false` plus `addRecipeId` on a consumable item → `BAD_USER_INPUT`,
     `extensions.reason` `NOT_CONSUMABLE`; the item is still `true`, its old links and tags
     are unchanged (the transaction rolled back);
  4. `consumable: false` on an item that is already `false` → no `item.update` call (spy);
  5. `consumable: null` and absent → the flag and the links are unchanged;
  6. `stockConversions` with `consumable: true`, and with no `consumable` → `BAD_USER_INPUT`
     (C27), nothing read.
- Tests, stock: new file `resolvers/shelf-picks-stock.resolver.test.ts`, built on the same
  fakes as `applyUnitSwitch.resolver.test.ts` (`stockFake`, `runInTransaction`, the location
  role fakes). The fixture has the item stocked at TWO locations with DIFFERENT numbers
  (Home: unpacked 0.5, target 2.5, refill 0.5; Office: unpacked 0, target 3, refill 1), so
  "convert each row" differs from "convert one" and from "copy one row's numbers":
  1. `consumable: false` with both conversions → each row has its own `after` values;
     packed is unchanged at both;
  2. one location where the caller is `viewer` → `FORBIDDEN`, and NOTHING is written: not
     the flag, not the other row, not a tag, not a recipe delete;
  3. a recipe pick that fails (`addRecipeId` of a recipe that does not exist) → `NOT_FOUND`,
     and both stock rows are unchanged (the rollback covers the conversions);
  4. events: `STOCK` at Home and Office and `CATALOG` once, after test 1; nothing after
     tests 2 and 3. Put this case in `stock-live-publish.resolver.test.ts` if that file is
     where `applyUnitSwitch`'s events are tested.
- Mutation checks:
  - delete the `tx.recipeItem.deleteMany` line → flag test 1 red;
  - the recipe check back to `item.consumable === false` → flag test 2 red (`NOT_CONSUMABLE`)
    and flag test 3 green (a negative control; say so);
  - move the flag write AFTER the recipe block → flag test 2 red;
  - write the flag with the global `prisma.item.update` instead of `tx` → flag test 3 red;
  - drop the `writeStockConversions` call → stock test 1 red;
  - drop the `requireStockConversions` call → stock test 2 red;
  - drop the `publishChange` call → stock test 4 red;
  - drop the C27 check → flag test 6 red.

### A.4b The number check (C32), for both mutations

- `lib/stockConversions.ts`: `checkStockConversions(conversions, { leavesNonConsumable })`.
  Every given `targetQuantity`, `refillThreshold`, `packedQuantity` and `unpackedQuantity`
  must be finite and 0 or more. With `leavesNonConsumable`: `unpackedQuantity` must be 0 or
  absent, and `targetQuantity` and `refillThreshold` (when given) whole numbers
  (`Number.isInteger`). Else `GraphQLError` with `code: 'BAD_USER_INPUT'`,
  `reason: 'INVALID_STOCK_CONVERSION'`, and the location id in `extensions`.
- `applyUnitSwitch` calls it before the transaction, with `leavesNonConsumable` = the item
  ends not consumable: `updates.consumable === false`, or `updates.consumable` absent and
  the stored item is not consumable (read the item's `consumable` with the scoped read the
  resolver already makes, or one `findFirst` before the transaction; say which).
- `applyShelfFilterPicks` calls it (A.4).
- Before writing it, check that no current web path sends a value it refuses: the Info
  tab's and quick edit's conversions come from `toNonConsumableQuantities` (whole numbers,
  `Math.ceil`) or `convertTrackedQuantities` (a plain unit switch, decimals allowed:
  `leavesNonConsumable` is false then). Write the finding in the report.
- Tests (`lib/stockConversions.test.ts`, and one resolver test per mutation):
  `-1` refused; `NaN` / `Infinity` cannot arrive through GraphQL `Float` (check, and test
  what can); `2.5` target refused with `leavesNonConsumable`, accepted without; `unpacked
  0.5` refused with it; `0` accepted; nothing written on a refusal (the stock rows and the
  item unchanged).
- Mutation checks: drop the `Number.isInteger` check → the `2.5` test red; drop the `>= 0`
  check → the `-1` test red; call it after the transaction instead of before → the "nothing
  written" test red.

### A.5 Imports keep the rule

- `resolvers/import.resolver.ts`: `ImportedFilterConfig` (`:707-711`) gains
  `consumable?: string | null`. `householdShelfRefs` (`:807-818`) already spreads `...fc`;
  make it leave the key out when it is `null`, the same as `createShelf` (C7). No other
  change is expected; if you find another copier, list it in your report.
- Tests in `import-ownership.resolver.test.ts`, describe `shelf imports drop the ids of
  other households` (`:925`):
  1. `bulkCreateShelves` with `consumable: notConsumable` → stored;
  2. `bulkUpsertShelves` over a stored `consumable` with a file that has no key → no key
     (the file wins, C7);
  3. `consumable: null` → no key.
- Mutation: `householdShelfRefs` builds `filterConfig` from the three id arrays only (no
  `...fc`) → test 1 red.

### A.6 E2E on real SQL

- New spec `e2e/tests/shelf-filter-consumable-api.spec.ts`: cloud only, no browser, every
  call through `makeGql`, the shape of `catalog-names-api.spec.ts`. Add it to `CLOUD_SPECS`
  AND to the `local` project's `testIgnore` in `e2e/playwright.config.ts`. NOT in
  `NEON_SPECS` (`e2e/neonSpecs.ts`): no lock race, no socket, one write at a time.
  `beforeEach`: `cleanupCloudData(request)`, as in `catalog-names-api.spec.ts:72-75` (a
  cloud-only file needs no `baseURL` guard).
  1. `createShelf` with `consumable: notConsumable`, read back through `shelf(id:)`;
  2. `updateShelf` with `filterConfig: { tagIds: [] }` (no key) keeps it; then
     `consumable: null` clears it (read back each time);
  3. `applyShelfFilterPicks(consumable: false)` on an item in a recipe: read back the item
     (`consumable: false`) and the recipe (`items` no longer holds it);
  4. `consumable: false` plus `addRecipeId`: `NOT_CONSUMABLE`, and the item, its tags and
     the recipe are unchanged (the first real-SQL check of the rollback);
  5. `bulkCreateShelves` with the rule, read back;
  6. `consumable: false` with `stockConversions` for two locations (seed both with
     `upsertItemStock`, different numbers, one with opened stock): read back both rows with
     `itemStocksForItem`; each has its own `after` values and its packed amount unchanged.
     The first real-SQL run of the shared `writeStockConversions` from this mutation;
  7. the same as 6, plus `addRecipeId`: `NOT_CONSUMABLE`, and both stock rows are unchanged
     (real SQL rolls the conversions back).
  8. `consumable: false` with a conversion whose `targetQuantity` is `2.5` →
     `INVALID_STOCK_CONVERSION`, nothing written.
- Mutation checks (in `cloud`): A.2's helper removed → test 2 red; the `recipeItem.deleteMany`
  removed → test 3 red; `writeStockConversions` given the global `prisma` instead of `tx` →
  test 7 red; `checkStockConversions` not called → test 8 red.
- `e2e/CLAUDE.md`: a short section for the spec (tests, why not in `NEON_SPECS`, the
  mutation results), and the new `CLOUD_SPECS` count, measured with
  `awk '/^const CLOUD_SPECS = \[/,/^\]/' e2e/playwright.config.ts | grep -c "spec\.ts'"`.

### A.7 Docs and the gate

- Design doc: an *As built: PR A* section (what changed from the design, the measured
  counts).
- `docs/INDEX.md`: the shelf-filter-consumable row says PR A built.
- Root `CLAUDE.md`, *Live updates (cloud)*: add `applyShelfFilterPicks` (with conversions) to
  the `STOCK` row's "Sent by" list. No new mutation, so the field counts stay.
- `apps/server/src/lib/stockConversions.ts` is new; name it where the root `CLAUDE.md` or
  `apps/server` docs describe `applyUnitSwitch`'s location rule, if any does (grep
  `2026-09-20`).
- Gate (all six commands), then `pnpm test:e2e:all`. No migration, so no
  `e2e:db:migrate` is needed; check `globalSetup` does not stop the run.

### Deploy PR A

1. Merge PR A into `develop`.
2. Release PR `develop` → `main`, merged with "Create a merge commit" (owner's OK). Owner
   answer 2026-12-02: this is the catalog names release (PR 3 to PR 6 and #460), with PR A
   and PR E in it; PR A does NOT get a release of its own. The rejected choice: rebase PR A
   onto `main` as a server-only release (like #424) and then rebase `develop`, which
   rewrites a shared branch for no gain while PR 6 is nearly done.
3. Check that Railway started a deploy of that commit, and wait until it is active.
4. Bring `develop` level with `main` (`git push origin origin/main:develop` when nothing
   merged into `develop` since the release; else the rebase in the git flow doc, with the
   owner's OK). Check `git log origin/develop..origin/main --oneline` prints nothing.
5. On the deployed server, a quick check: the GraphQL schema has `ConsumableRule` (any
   introspection client, or open a shelf in today's web: it still works).

### As built: PR A (2026-12-02)

Built on `feature/shelf-filter-consumable`. Server tests: **3270 / 98 files before, 3326 /
102 after** (+56). Web tests unchanged in number (no web file changed). Live guard: **78**
in `publishes`, **7** in `publishesNothing`, before and after. Server bundle **304.5 KiB**,
15 `.graphql` files. Root `pnpm codegen` writes both outputs against today's UNCHANGED web
documents (`git diff 5cd7e47f -- apps/web` is empty), so every GraphQL change is additive.

| Task | As built | Differs from the plan |
|---|---|---|
| A.1 | `ConsumableRule`, `FilterConfig.consumable`, `consumableRuleOf` in `@p1i/types`; 9 tests in `apps/server/src/lib/consumableRule.test.ts` | — |
| A.2 | the enum and the two fields; `filterConfigForWrite` in `shelf.resolver.ts`; `FilterConfig: shelfResolvers.FilterConfig` in `resolvers/index.ts`; 8 tests in `shelf-filter-consumable.resolver.test.ts` (one more than the plan: a stored value that is not a rule is dropped by an update with no key) | the first mutation ("no helper") also turned test 4 red, not only test 3 |
| A.3 | `lib/stockConversions.ts`: `requireStockConversions(ctx, itemId, conversions)`, `writeStockConversions(tx, itemId, conversions)`, and `toData` MOVED here as `toStockData` (`upsertItemStock` imports it). The `applyUnitSwitch`, `stock-live-publish` and `itemStock` resolver tests: **113 before, 113 after, unchanged** | the mutation "`writeStockConversions` uses the global `prisma`" left all 113 GREEN: the fake's rollback restores every store, whichever client wrote it. So that rule was never covered by the resolver tests, before or after the move. `lib/stockConversions.test.ts` covers it now (a fake `tx` and a global `prisma` that throws) |
| A.4 | as planned; C27's refusal has `extensions.reason` `STOCK_CONVERSIONS_NEED_NOT_CONSUMABLE` and runs right after `requireCatalogRole`, before every other read. Flag tests in `recipe-consumable.resolver.test.ts` (8 new); stock tests in the new `shelf-picks-stock.resolver.test.ts`; event tests in `stock-live-publish.resolver.test.ts` (4 new). The `recipe-consumable` fake now gives the transaction its own `tx` client, and a write through the global client throws while a transaction is open | see the table below |
| A.4b | `checkStockConversions` (reason `INVALID_STOCK_CONVERSION`, `extensions.locationId` and `.field`). `applyUnitSwitch` reads the stored flag with `nonConsumableItemIds`, only when the switch does not set `consumable` and names a conversion | — |
| A.5 | `householdShelfRefs` drops `consumable: null`; `ImportedFilterConfig.consumable`. 4 tests. No other server copier of `filterConfig` exists (`grep filterConfig` in `apps/server/src` and `scripts`) | — |
| A.6 | `e2e/tests/shelf-filter-consumable-api.spec.ts`, 8 tests as planned, in `CLOUD_SPECS` (49 → 50 of 53 → 54 files) and `local`'s `testIgnore`; not in `NEON_SPECS`. First run 8 passed in 6.6 s. The four planned mutations each turned the named test red (table in `e2e/CLAUDE.md`); the link-delete mutation also turned test 6 red | the full gate `pnpm test:e2e:all` was left to the main session (brief) |
| A.7 | root `CLAUDE.md` *Live updates* `STOCK` row; `e2e/CLAUDE.md`; the caller table in `lib/itemStockWrite.ts`; `apps/web/src/routes/items/CLAUDE.md` (the `tx` rule now has a test); design *As built: PR A*; `docs/INDEX.md` | no root or server doc described the 2026-09-20 location rule except code comments, which moved with the code |

A.4 mutation checks that did not go as the plan said:

| The plan said | What happened |
|---|---|
| "the recipe check back to `item.consumable === false` → flag test 2 red and flag test 3 green (a negative control)" | flag test 3 went RED too: with the stored value (`true`) the item is not refused, so nothing rolls back |
| "move the flag write AFTER the recipe block → flag test 2 red" | stays GREEN, and that is correct: the recipe check reads the in-memory `consumable` value, not the stored row, so the position of the WRITE inside the one transaction changes nothing a caller can see. The rule that matters ("the check reads the new value") is pinned by the mutation above |
| stock test 3: "a recipe that does not exist → `NOT_FOUND`" | with `consumable: false` the consumable check refuses first (`NOT_CONSUMABLE`), so a missing recipe cannot be reached. The test uses an existing recipe and expects `NOT_CONSUMABLE`; the rollback is the same |
| C27 "after the `requireCatalogIds` checks … before any read" | contradictory: `requireCatalogIds` reads. Put right after `requireCatalogRole` |

A.4b finding (the plan asked for it): no current web path sends a value the check refuses.
The "not consumable" conversions come from `toNonConsumableQuantities`
(`apps/web/src/lib/quantityUtils.ts`): `unpackedQuantity: 0`, target and refill
`Math.ceil(...)`. A plain unit switch (`convertTrackedQuantities`, decimals) is sent only
for a consumable item: the item form hides the measurement settings of a non-consumable
item (`ItemForm.tsx`, `consumable &&`). NaN and Infinity cannot reach a resolver: GraphQL's
`Float` refuses them ("Float cannot represent …"), pinned in `shelf-picks-stock`.

## PR E: web, the editable conversion table and the view-only rows

Branch `feature/stock-conversion-edit` from `origin/develop`. Web only. Decisions C29 to
C34. It changes two dialogs that exist today: the quick edit confirm "Change settings for
all locations?" (`components/item/QuickUpdateDialog/QuickUpdateDialog.tsx:962-1040`) and the
Info tab's "Mark as not consumable?" dialog (`routes/items/$id/index.tsx`, the
`ItemSettingsChangeTables plan={pending}` at `:483`). Plan and design for it live here,
because the shelf feature caused it; the quick edit design
(`docs/features/pantry/2026-11-30-quick-edit-stock-settings-design.md`) gets a short
*Follow-up* section that links here.

### E.1 The pure helpers

- `lib/itemSettingsChange.ts`:
  - `type ConversionEdits = Record<string, { targetQuantity: string; refillThreshold:
    string }>` (by location id; strings, because a field holds text while typed);
  - `editsFromPlan(plan)`: the suggested values (`after`) as strings;
  - `conversionEditErrors(plan, edits)`: per location and field, `'wholeNumber'` when the
    text is empty, not a number, negative or not whole. Only for a plan with
    `toNonConsumable`; else `{}`;
  - `conversionsWithEdits(plan, edits)`: `plan.conversions` with each `after.targetQuantity`
    and `after.refillThreshold` replaced by the edited number. `unpackedQuantity` stays as
    planned (0). A row with no edit keeps its planned values;
  - `lockedConversionLocations(plan, canEditLocation)`: the ids in `plan.conversions` the
    person may not write (C33).
- Tests (`lib/itemSettingsChange.test.ts`): each error case (`''`, `'-1'`, `'1.5'`, `'abc'`,
  `'0'` accepted, `'3'` accepted); edits change only the two fields; a plain unit switch
  plan gives no errors and is not edited; the locked list holds only rows in
  `plan.conversions` (a viewer location with no conversion is not listed).
- Mutation checks: accept `'1.5'` → its test red; `conversionsWithEdits` also replaces
  `unpackedQuantity` → its test red; `lockedConversionLocations` lists every viewer location
  → its test red.
- **As built (2026-12-02).** As planned, plus a fifth export: `ConversionEditErrors` and
  `ConversionEditField` types. A missing edit counts as the suggested value (valid), and
  `conversionsWithEdits` keeps the planned number for a field that is not whole (the caller
  turns the save off then, so it is never written). Text is trimmed: `' 4 '` is 4. 18 new
  tests. Mutations, each red: accept `'1.5'` (`Number.isFinite` for `Number.isInteger`) →
  *refuses "1.5"* and *names the refill field on its own*; `unpackedQuantity` replaced →
  *replaces only the target and the refill*; every viewer location listed → *lists only rows
  of the plan the person may not write*.

### E.2 The table

- `components/item/ItemSettingsChangeSummary/ItemSettingsChangeSummary.tsx`:
  `ItemSettingsChangeTables` gains optional `edits`, `onEditsChange`, `errors`,
  `lockedLocationIds`, `readOnlyRows` (location ids shown as text with a note, for C34).
  With `edits` and a `toNonConsumable` plan: Target and Refill are `<Input type="number"
  inputMode="numeric" min=0 step=1>` with `aria-label` `targetField` / `refillField`
  (naming the location), `aria-invalid` and the error (`wholeNumberError`) named by
  `aria-describedby`. A locked row: text, and `common.locationViewOnly` under it. Unpacked
  stays text. Without `edits`: exactly today's markup.
- Stories: `NonConsumableEditable`, `NonConsumableWithError`, `NonConsumableViewOnlyRow`.
  Smoke tests read the inputs' values and the note, not only a header.
- Tests (`ItemSettingsChangeSummary.test.tsx`, new): typing changes only that cell; an
  error shows under its field; a locked row has no input; no `edits` → no input (today's
  table).
- Keys: `items.detail.unitSwitchDialog.wholeNumberError`, `.targetField`, `.refillField` in
  `en.json` and `tw.json` (design section 11).
- Mutation: render inputs for a plain unit switch plan → the "no input" test red.
- **As built (2026-12-02).** `readOnlyRows` carries `{ locationId, after, note }`, not only
  ids: the quick edit confirm shows the DIALOG's numbers in the active row (C34), which are
  not in the plan. A locked row is text in any plan, a unit switch too (the Info tab needs it
  there, C33). The before value stays as visible text in front of each field. 8 tests in
  `ItemSettingsChangeSummary.test.tsx` (new), 3 story smoke tests. Mutations, each red: the
  edit check without `toNonConsumable` → *shows no input for a plain unit switch, even with
  edits*; a locked row still gets fields → *user sees a location they can only view as text*.

### E.3 The quick edit confirm

- `QuickUpdateDialog`: the confirm keeps `edits` in state, set from `editsFromPlan` when it
  opens; passes `edits`, `onEditsChange`, `errors`, `lockedLocationIds` (from
  `usePermissions().canEditLocation`) and `readOnlyRows: [activeLocationId]`; **Apply** is
  off when an error or a locked row exists. The note for a locked row tells the person why.
- C34, first as a failing test: with stored target 2.5 at the active location and 5 typed
  in the dialog, today's confirm shows `2.5 → 3` for that row while the save writes 5.
  After the fix the active row shows `→ 5` (the dialog's values) as text with
  `activeRowNote`. If the test does NOT fail on today's code, the design's C34 is wrong:
  stop and report.
- `useQuickUpdateSave`: `QuickUpdateSettingsChange` carries the edited conversions; the
  `stockConversions` it sends are `conversionsWithEdits(plan, edits)`, without the active
  location's row (the second write sets that row, as today).
- Tests (`QuickUpdateDialog.test.tsx`, `hooks/useQuickUpdateSave.test.tsx` and its
  `.cloud.test.tsx`): an edited Target is sent; Apply off on an error; a viewer location in
  the plan (cloud) makes Apply off and no write is sent; the active row is text with the
  note.
- `pantry.quickUpdate.settings.activeRowNote` in both locale files.
- Mutation checks: send `plan.conversions` instead of the edited ones → the "edited Target
  is sent" test red; drop the locked-row rule → the viewer test red (a write is sent).
- **As built (2026-12-02).** The C34 test failed on the code before the change, as the
  design said: the Kitchen row showed `2.5 → 3` while the save wrote 5. Two choices differ
  from this task's text:
  - `QuickUpdateSettingsChange` gained `stockConversions` (required), built by the DIALOG
    on Apply. The ACTIVE row is NOT left out: its `after` is set to the dialog's own numbers.
    So the first write still holds every location (the old rule "after a failed second write
    nothing is in mixed units" stays), and both writes send the same numbers for that row.
  - `canEditLocation` reaches the dialog through `QuickUpdateSettingsAccess` (built by
    `useQuickUpdateSave` from `usePermissions()`), not a `usePermissions()` call in the
    dialog: the dialog's tests and stories use plain fixtures and no providers.
  Tests: 5 in `QuickUpdateDialog.test.tsx` (*the editable confirm table*), 1 changed (the
  location rows now hold fields), 1 story smoke test changed and 1 added
  (`ConfirmViewOnlyLocation`), 1 in `useQuickUpdateSave.test.tsx`, 2 in
  `useQuickUpdateSave.cloud.test.tsx`. Mutations, each red: send `plan.conversions` → *user
  sends the target edited in the confirm* (cloud) and *…an edited target for another location,
  and that number is written* (local); drop the locked rule → *location viewer sees their row
  read only…* and the `ConfirmViewOnlyLocation` smoke test; drop the active read-only row →
  the C34 test and the `ConfirmWithRecipes` smoke test; send the plan's numbers for the
  active row → the C34 test.

### E.4 The Info tab dialog

- `routes/items/$id/index.tsx`: the dialog that shows `ItemSettingsChangeTables
  plan={pending}` (`:483`) passes the same edit props when `pending.toNonConsumable`; Save
  in the dialog is off on an error or a locked row; the `applyUnitSwitch` call sends the
  edited conversions. A plain unit switch: no change.
- Tests (`routes/items/$id.test.tsx`, local and cloud): an edited refill is written; a
  plain unit switch shows no input; a viewer location (cloud) turns Save off.
- Mutation: ignore the edits in the write → the "edited refill is written" test red.
- **As built (2026-12-02).** As planned. A view-only row also blocks a plain unit switch
  (no fields there). Tests: 3 in `$id.test.tsx` and 1 in `$id/index.cloud.test.tsx`.
  Mutations, each red: `conversionsWithEdits(pending, {})` → *user can type a new refill
  point…, and it is written*; drop the locked rule → *location viewer sees that row read only
  and "Update & Save" off*.

### E.5 E2E, docs and the gate

- Extend `e2e/tests/quick-edit-stock-settings.spec.ts` (in `CLOUD_SPECS` already): test 3
  (Consumable off, two locations) also edits the OTHER location's Target in the confirm and
  reads it back with `readStockAt`; a cloud-only test where `E2E_USER_ID` is a household
  `manager` and a `viewer` at the other location (`addHouseholdMember` before the page
  opens; give the role with `setLocationRole`): Apply is off and the note shows. Axe scans
  of the confirm with the inputs and with an error, light and dark (`checkDialogA11y`).
- Extend `e2e/tests/consumable-items.spec.ts` for the Info tab: an edited refill in "Mark as
  not consumable?" is stored.
- Docs: `components/CLAUDE.md` (`ItemSettingsChangeSummary`'s edit props),
  `routes/items/CLAUDE.md` and `hooks/CLAUDE.md` (`useQuickUpdateSave`), the quick edit
  design's *Follow-up* section, `e2e/CLAUDE.md` (the new tests), `docs/INDEX.md`.
- Gate (all six), then `pnpm test:e2e:all`.
- **As built (2026-12-02).** `quick-edit-stock-settings.spec.ts`: test 3 checks Office's two
  fields (4 and 1), the active row's "Set in the quick edit." and `2.5 → 3`, types 6 and reads 6
  back. New cloud-only test 3b: the OWNER demotes themself to `viewer` at Office with
  `setLocationRole` (through `makeGql`), not a second person made `manager` with
  `addHouseholdMember`: `canEditLocation` reads only the location role, so the household role
  does not change the result, and one browser is enough. The confirm axe scan runs twice (the
  fields, then an error), light and dark, local and cloud. `consumable-items.spec.ts`: the
  Flour test types 2 as the refill point and reads `[2, 0, 4, 2]`; its old `/2000\D+4/`
  text check no longer matched (the 4 is now a field value) and was replaced; its axe scan
  of the dialog runs with the fields and with an error. Runs: `--project=local` 18 passed,
  4 skipped (cloud only); `--project=cloud` 22 passed. E2E mutations, both red in `cloud`:
  the save hook sends `plan.conversions` → test 3 (`toEqual`, Office target 4 instead of 6);
  the locked-row rule dropped → test 3b (`toBeDisabled`: received enabled). The full
  `pnpm test:e2e:all` is left to the main session.
- **As built: review fixes (2026-12-02).**

  | Fix | What | Proved by |
  |---|---|---|
  | a view-only row blocks a plain unit switch (Info tab) | new cloud test in `$id/index.cloud.test.tsx`: viewer at LOC_B, "Track in measurement" off | limiting the lock to `pending?.toNonConsumable` → red |
  | the field error goes under the field (C29) | its own block under the field, `whitespace-normal`; the field cells lose `whitespace-nowrap` | the old layout (also with `whitespace-normal` added) → red |
  | wording | `New target quantity at {location}` / 「{location} 的新目標數量」, `New refill threshold at {location}` / 「{location} 的新補貨門檻」, `Set in the quick edit.` / 「已在快速編輯中設定。」 | the tests with the new texts were red before the locale change |
  | no untrue "view only" while roles load | `locationRolesStatus` and `conversionEditState(…).lockedReason`; a locked row says `common.loadingData` ("Loading data…" / 「正在讀取資料…」) or `common.locationsReadFailed`; the save stays off. **PR B: reuse `common.loadingData`** | dialog and helper tests red first; Info tab test red when the note is not passed; hook test red when `locationRoles` is always `ready` |
  | one blocked rule | `conversionEditState` in `lib/itemSettingsChange.ts`, used by both dialogs | the existing tests passed unchanged; dropping the read-only filter → red |

  Found while testing: on the Info tab, and in the quick edit settings, the "loading" case
  cannot be reached in cloud: `usePermissions().canEditCatalog` also waits for
  `GetLocations`, so there is no Save (and no editable setting) until it answers. Only
  "failed" can be reached there. The loading note is still in place for PR B.

## PR B: web

Branch from `origin/develop` after step 4 of *Deploy PR A* and after PR E is merged into
`develop`. **Do not merge before Railway shows PR A active.**

### B.1 `shelfUtils` and the types

- `apps/web/src/lib/filterUtils.ts:98`: `export type ConsumableFilter = 'all' |
  ConsumableRule`.
- `apps/web/src/lib/shelfUtils.ts`:
  - `matchesFilterConfig`: the clause from design section 4, through `consumableRuleOf`;
  - `FilterAxis.kind` gains `'consumable'`; `deriveFilterAxes` puts the consumable axis
    FIRST (option id = the rule, name `''`, depth 0, `metBy` when the item has the value);
  - `FilterPicks.consumable?: boolean`; `defaultPicksFor` fills it;
  - `isFilterConfigSatisfiable`: `false` for `notConsumable` with any `recipeIds` (C15);
  - `countSelectedFilters`: +1 for a rule (C22);
  - new `buildFilterConfig(base, patch)` (C21): empty arrays left out as today; `consumable`
    from the patch when the patch has the key (`undefined` there means "Any"), else from
    `base`.
- Tests in `lib/shelfUtils.test.ts`: the clause for both rules and no rule, with ONE
  consumable and ONE non-consumable item in each fixture (a fixture of only consumable
  items cannot tell "consumable only" from "no rule"); the axis is first, met and open; the
  "agrees with matchesFilterConfig" block gains a consumable-met and a consumable-unmet row;
  `defaultPicksFor`; satisfiable; count; `buildFilterConfig` keeps `consumable` on a tag
  patch and clears it on `{ consumable: undefined }`.
- Mutation checks: delete the clause → the consumable-only tests red; `metBy` inverted →
  the "agrees" rows red; drop `consumable` in `buildFilterConfig` → its test red;
  satisfiable rule removed → its test red.

### B.2 GraphQL documents and every copier

- `apollo/operations/shelves.graphql`: `consumable` in the `filterConfig` selection of
  `GetShelves`, `GetShelf`, `CreateShelf`, `UpdateShelf`; the `ApplyShelfFilterPicks` answer
  selects `id consumable`. `apollo/operations/import.graphql`: the two shelf answers select
  it too (only to keep the selections alike). Root `pnpm codegen`, then
  `grep -c "consumable" apps/web/src/generated/graphql.ts` before and after (it must grow).
- Copiers (design section 8 and the table in section 12):

| File | Change | Test (must fail if the key is dropped) |
|---|---|---|
| `hooks/useShelves.ts` `toGqlFilterConfig` (`:110-124`) | always sends `consumable: consumableRuleOf(fc.consumable) ?? null` (C6: the web knows the whole rule, so "Any" must be an explicit `null`). Export it | new `hooks/useShelves.test.ts`: a rule goes out; no rule goes out as `null`, key present |
| `lib/importData.ts` `toShelfInput` (`:1486-1525`) | keeps `consumable` through `consumableRuleOf` (`undefined` when not valid) | `lib/importData.test.ts`, `describe('toShelfInput')`: a rule is kept; `'bogus'` is dropped |
| `lib/exportData.ts` (cloud export, `:152`, through `toShelfInput`) | none beyond the line above | `lib/exportData.test.ts`: a cloud shelf with a rule keeps it in the payload |
| `lib/deserialization.ts` `deserializeShelf` (`:131-156`) | `consumable: null` from GraphQL becomes no key | `lib/deserialization.test.ts`: `null` → no key (`Object.keys`), a rule → kept |

- Mutation check: for each row, drop the key in that copier → its test red. Report all four.
- `e2e/helpers/fixture.ts`: `FixtureFilterConfig` gains `consumable?`. Both seeders pass
  the object whole (`cloudSeed.ts:236`, `localSeed.ts:190-192`), so no seeder change.
  `unified-item-search.spec.ts`'s `readShelf` selects `filterConfig { … consumable }` if a
  B.7 test reads it.

- **As built (B.8 note).** B.2 and B.5 must ship together. Since B.2,
  `toGqlFilterConfig` always sends `consumable` (`null` for no rule), so a cloud save built
  by hand, without `buildFilterConfig`, would delete a stored rule. B.5 moved every builder
  onto `buildFilterConfig`; its rename test in `$shelfId/index.test.tsx` is the guard.

### B.3 The local write

- `db/operations.ts`:
  - move the `upsertItemStock` loop of `applyUnitSwitchBatch` (`:659-665`) into a private
    `writeStockConversions(itemId, conversions)`; `applyUnitSwitchBatch` calls it (C26). Its
    tests in `db/operations.test.ts` must pass unchanged;
  - `ShelfFilterPicksInput` (`:679`) gains `consumable?: boolean` and `stockConversions?`
    (the type of `UnitSwitchBatchInput['stockConversions']`);
  - `applyShelfFilterPicksBatch` (`:702`): throw before the transaction when
    `stockConversions` is non-empty and `consumable !== false` (C27); the transaction
    becomes `[db.items, db.itemStocks, db.recipes]`; in it, in C10's order: the flag in the
    same `writeItemUpdate` call as the tag and vendor ids, `writeStockConversions`, when the
    flag is `false` `removeItemFromRecipes(input.itemId, now)` (`:98`), then the recipe
    check reading `input.consumable ?? isConsumable(item)`.
  - Update `apps/web/src/db/CLAUDE.md`, *Transactional batches*: the tables of
    `applyShelfFilterPicksBatch` and what it writes.
- Tests in `db/operations.consumable.test.ts`: the six flag cases of A.4, and the three stock
  cases (two locations with different numbers; a failing recipe pick leaves both rows
  unchanged; C27 throws and writes nothing).
- Mutation checks: no `removeItemFromRecipes` → flag case 1 red; the check back to
  `isConsumable(item)` → flag case 2 red; `db.itemStocks` left out of the transaction's
  table list → stock case 1 red (Dexie throws on an undeclared table); the
  `writeStockConversions` call dropped → stock case 1 red.

### B.4 The hook

- `hooks/useApplyShelfFilterPicks.ts`: `ApplyShelfFilterPicksVars.consumable?: boolean` and
  `stockConversions?`. Local passes both to the batch and its `onSuccess` also invalidates
  `['itemStocks']` and `['items', itemId]` (the keys `useApplyUnitSwitch` invalidates,
  `hooks/useItems.ts:1268-1274`). Cloud sends `input.consumable: vars.consumable ?? null`
  and `input.stockConversions` when given, and `refetchAfterWrite` adds `PantryData` (the
  active location) and `ItemStocksForItem` (the item) to `GetItems` and `GetRecipes`.
- Tests: `hooks/useApplyShelfFilterPicks.test.tsx` (local: the batch gets both; the stock
  key is invalidated) and `.cloud.test.tsx` (the variables carry both; `null` when not
  given; the stock reads are refetched). Use a typed mock (`vi.mocked(...)`), so a wrong key
  is a type error.
- Mutation: the cloud branch drops either field → the cloud test red; the local
  `['itemStocks']` invalidation removed → the local test red.

### B.5 Settings: the Filters tab, the Info tab, `AddShelfDialog`

- `routes/settings/household/shelves/$shelfId/filters.tsx`:
  - `updateFilterConfig` (`:46-81`) becomes a call to `buildFilterConfig`;
  - the Consumable section first (C17), counts from `useItems()` with
    `filterItemsByConsumable`;
  - Recipes while Not consumable (C18): unselected badges `aria-disabled`, the note with an
    id, `aria-describedby` on each badge, `toggleRecipe` refuses an add;
  - the `AlertDialog` (C19), from `components/ui/alert-dialog.tsx`.
- `routes/settings/household/shelves/$shelfId/index.tsx` (`:83-95`): `buildFilterConfig(base,
  {})`.
- `components/shelf/AddShelfDialog/AddShelfDialog.tsx`: `ConsumableFilterDropdown` after the
  recipe dropdown; `RecipeFilterDropdown` gets a `disabled?: boolean` prop (its trigger
  button disabled, with the note); the same `AlertDialog`; `handleSubmit` uses
  `buildFilterConfig`.
- i18n: the `settings.shelves.filters.*` keys of design section 11 in `en.json` and
  `tw.json`. `i18n/locales/locales.test.ts` checks both files have the same keys.
- Tests:
  - `filters.test.tsx`: choose Not consumable → `updateShelf` called with the rule and the
    tag ids kept; with recipes selected → the dialog; Cancel → no write; confirm → ONE write
    with the rule and no `recipeIds`; a disabled badge does not add; a selected old recipe
    can still be removed; a member sees the group disabled.
  - `$shelfId/index.test.tsx`: a rename keeps `consumable` (fixture with a rule).
  - `AddShelfDialog` tests (add `AddShelfDialog.test.tsx` if none): submit carries the rule;
    the recipe dropdown is disabled; the question.
  - `RecipeFilterDropdown`: the `disabled` prop.
- Stories: `filters.stories.tsx` gains "Not consumable" (Recipes disabled);
  `AddShelfDialog.stories.tsx` gains the dropdown; `RecipeFilterDropdown` a `Disabled`
  story. Smoke tests assert a real element (the note text, the radio).
- Mutation checks: `index.tsx` back to its key-by-key copy → its rename test red; the
  confirm writes twice (rule, then recipes) → the "ONE write" test red; `toggleRecipe`
  without the guard → the add test red.

- **As built (B.8 note).** `disabled` must go on the Radix `DropdownMenuTrigger`, not
  only on the `Button` inside it: the Button's own `disabled` alone did not stop the menu
  from opening. The TW texts use 貨架 (the app's word for shelf), not the plan's draft 層架.

### B.6 The picks dialog and `ShelfDetailView`

- `components/shelf/ShelfFilterPicksDialog/ShelfFilterPicksDialog.tsx`: the consumable axis
  (design section 6), new prop `consumablePlan?: ItemSettingsPlan | null | 'failed'`, the
  summary (`ItemSettingsChangeLines`, `ItemSettingsChangeTables` from
  `components/item/ItemSettingsChangeSummary/`, reused as they are) with
  `aria-describedby`, Add off while the plan is `null` or `'failed'`, `consumable` in
  `handleConfirm`'s `FilterPicks`. Keys `items.searchTail.filterPicks.consumableAxis`,
  `.markConsumable`, `.markNotConsumable`, `.loadingData` in both locale files (EN "Loading
  data…", TW 「正在讀取資料…」, owner answer Q10). The table gets PR E's edit props
  (`edits` from `editsFromPlan` when the plan is first built, `errors`,
  `lockedLocationIds` from `usePermissions().canEditLocation`); Add is also off on an error
  or a locked row (C29, C33). No `readOnlyRows`: the shelf dialog edits no stock of its own.
  `ItemSettingsChangeLines` was written to sit inside an `AlertDialogDescription`; check its
  markup is valid inside the picks dialog's `DialogMain` (spans in a `<p>` or `<div>`), and
  say in the report if a wrapper was needed.
- `components/pantry/ShelfDetailView.tsx`: `blockedNote` (C16 and C11); the plan (C12,
  C28): `useItemStocks(livePicksItem?.id ?? '')` and `useLocations()` only while the dialog
  is open for a consumable item on a Not consumable shelf, then `planItemSettingsChange`
  with the inputs in design section 6; `applyFilterPicks` passes `consumable` and the
  `stockConversions` mapped from `conversionsWithEdits(plan, edits)` (the mapping of
  `hooks/useQuickUpdateSave.ts:150-153`); `handleCreateFromSearch` (C14).
- Tests:
  - `ShelfFilterPicksDialog.test.tsx`: the row is first and picked; Add sends
    `consumable: false`; with a plan of two conversions the table shows both locations in
    order, Unpacked as `before → 0` and Target and Refill as fields holding the suggested
    values (read one full row, not only a header); an edited Target is sent; a `1.5` turns
    Add off; a locked location row is text with the view-only note and Add is off; the
    recipe line shows for N > 0 and not for 0; `null` shows "Loading data…" and Add is off;
    `'failed'` shows the read error and Add is off; the met line.
  - `ShelfDetailView.test.tsx` (local, two locations with different numbers): Add sends
    `stockConversions` with each location's own `after`; a plan made while the stock rows
    are still loading is never sent (Add is off).
  - `ShelfDetailView.test.tsx`: the #437 note on a non-consumable item stays for a
    recipe-only shelf and goes for a Consumable + recipe shelf; the measurement note on a
    Not consumable shelf; a created item on a Not consumable shelf is written with
    `consumable: false` and shows in the shelf; the "Doesn't match" note for Not consumable
    + recipe.
- Stories: `ShelfFilterPicksDialog.stories.tsx` gains `MarkNotConsumable` (a plan with two
  locations and one recipe), `MarkNotConsumableLoading` and `MarkConsumable`. The smoke
  tests read one full table row in order, as `ItemSettingsChangeSummary`'s do.
- Mutation checks: C16's rule removed → its test red; the dialog does not send `consumable`
  → its test red; `handleCreateFromSearch` without the flag → its test red; the stock
  conversions built from the ACTIVE location only (one row) → the two-location
  `ShelfDetailView` test red; Add enabled while the plan is `null` → its test red; the
  edits ignored in `applyFilterPicks` → the "edited Target is sent" test red; the locked
  row rule dropped → its test red.

- **As built (B.8 note).** `useLocations()` is not "only while the dialog is open": it is
  always mounted, also through `usePermissions`, so it costs no extra request. The
  "Loading data…" text reuses `common.loadingData`; there is no
  `items.searchTail.filterPicks.loadingData` key. `ItemSettingsChangeLines` sits in a
  `<p id>` that the radio names (valid markup: the lines are spans). Review fixes in B.8:
  the table's fields follow a fresher plan (`reseedEdits`), an empty summary is not named,
  and a test covers the recipes half of C28.

### B.7 E2E (local and cloud)

- New spec `e2e/tests/shelf-filter-consumable.spec.ts`, runs in `local` AND `cloud`: add it
  to `CLOUD_SPECS`, not to `local`'s `testIgnore`, not to `NEON_SPECS`. Seeds with
  `helpers/fixture.ts` (`items[].consumable`, `shelves[].filterConfig`, a recipe). Every
  write is read back from the backend with `expect.poll` (IndexedDB in `local`, GraphQL in
  `cloud`); a screen that shows a pick proves nothing. Fixture: TWO locations, Home and
  Office. Milk (consumable, in recipe Breakfast), Mug (consumable, in recipe Breakfast;
  Home: packed 2, unpacked 0.5, target 2.5, refill 0.5; Office: packed 1, unpacked 0.25,
  target 1.5, refill 0), Cups (not consumable), Flour (consumable, `targetUnit: 'measurement'`,
  `measurementUnit: 'g'`). Mug's two rows differ, so "convert each row" differs from
  "convert the active row only".
  1. Settings › Filters: a shelf with the Breakfast recipe filter; choose Not consumable;
     the question shows; confirm; the stored rule is `notConsumable` and `recipeIds` is
     empty; the shelf page shows Cups and not Milk (assert Cups first, then Milk absent).
  2. A Not consumable shelf; search Mug; Add to shelf; the dialog shows "Mark as not
     consumable" checked, "It will be removed from 1 recipe", and the location table with
     two rows: Home (`0.5 → 0`, `2.5 → 3`, `0.5 → 1`) and Office (`0.25 → 0`, `1.5 → 2`,
     `0 → 0`), from `toNonConsumableQuantities` (`lib/quantityUtils.ts:554`: opened to 0,
     target and refill rounded up); Add; read back with `readStocksForItem`
     (`e2e/helpers/stockReadback.ts`): Mug is not consumable, Breakfast no longer holds it,
     Home is `packed 2, unpacked 0, target 3, refill 1`, Office is `packed 1, unpacked 0,
     target 2, refill 0`; Mug shows on the shelf. Office is not the active location, so a
     write that converted only the active row fails here.
  3. A Consumable + Breakfast shelf; search Cups; the row shows **Add to shelf** (not the
     #437 note); Add; Cups is consumable and in Breakfast. In `cloud` this is the first
     real-SQL run of C10's order through the UI.
  2b. The same, but change Office's Target from 2 to 4 in the dialog before Add; read back
     Office `target 4`.
  2c. Cloud only: `E2E_USER_ID` is a household `manager` who is a `viewer` at Office (make
     the owner another user; `addHouseholdMember` before the page opens, then
     `setLocationRole`). The dialog shows Office's row read-only with "You can view this
     location, but not change it.", Add is off, and nothing is written (read back: Mug
     still consumable, Home still holds 0.5 opened).
  4. A Not consumable shelf; search Flour: the row shows the Info tab note, no button.
  5. A Not consumable shelf; create "Plates" from the search; the stored item is not
     consumable and shows on the shelf.
  6. Axe, light: the Filters page with Not consumable and Recipes disabled, the question
     (`checkDialogA11y`), `AddShelfDialog` with the Consumable dropdown open, and the picks
     dialog with the summary and the location table (`checkDialogA11y`).
  7. Axe, dark: the same.
- `a11y.spec.ts` does not run in `cloud`, so tests 6 and 7 are the cloud scans. No change
  to `a11y.spec.ts` is needed.
- Mutation checks (each in `local` and `cloud`): `matchesFilterConfig` without the clause →
  test 1 red (Milk shows); the dialog not sending `consumable` → test 2 red (Mug still
  consumable); `stockConversions` not sent → test 2 red (Home still holds 0.5 opened); the
  edits ignored → test 2b red (Office target 2); the locked-row rule dropped → test 2c red
  (`FORBIDDEN` shows after Add instead of Add being off); C16 removed → test 3 red (no
  button).
- `e2e/CLAUDE.md`: a section for the spec, the new `CLOUD_SPECS` count, and the
  `FixtureFilterConfig.consumable` field.

- **As built (2026-12-03).** `e2e/tests/shelf-filter-consumable.spec.ts`, 10 tests (9 run
  in `local`), in `CLOUD_SPECS` (50 → 51 of 55 files). The tests, the first runs and the
  mutation table are in `e2e/CLAUDE.md`, *`shelf-filter-consumable.spec.ts`*. What differs
  from the list above:
  - Test 2c: the plan made `E2E_USER_ID` the manager and another user the owner.
    `seedCloudFixture` always seeds as `E2E_USER_ID`, so `E2E_USER_ID` is the owner and a
    second user (`MANAGER`) is a household `manager`, `participant` at My Home and `viewer`
    at Office, in their own browser (`newUserContext`). The same rule (C33) is tested.
  - One more test, from the B.5 review: the focus after the create shelf question. It was
    RED on the first run: focus landed on the dialog around the menu, because the menu item
    that opened the question is gone. Fixed in the same task (`ClearRecipeFiltersDialog`'s
    `returnFocusTo`, `ConsumableFilterDropdown`'s `triggerRef`).
  - The axe scan of `AddShelfDialog` with the Consumable menu open scans the menu on its
    own (`[role="menu"]`): the menu is a portal outside `[role="dialog"]`, so a dialog scan
    alone would not see it.
  - Location names are "My Home" and "Office" (the fixture rule: keep the default first).
  - The mutation "the locked-row rule dropped" was run as "`ShelfDetailView` does not pass
    `canEditLocation` and `locationRoles`" (the B.6 review asked for that guard). The
    dialog's own rule is pinned by its unit tests.
  - `a11y.spec.ts`: no change; it was run once in `local` (see *As built: PR B*).

### B.8 Docs and the gate

- `apps/web/src/components/CLAUDE.md`: `ShelfFilterPicksDialog` (the consumable axis,
  `consumablePlan`), `ItemSettingsChangeSummary` (a third user), `AddShelfDialog`,
  `RecipeFilterDropdown.disabled`.
- `apps/web/src/hooks/CLAUDE.md`: `useApplyShelfFilterPicks` writes stock now.
- `apps/web/src/routes/settings/CLAUDE.md`: the Filters tab's Consumable section and block.
- `apps/web/src/routes/CLAUDE.md`: filter shelves match on Consumable; the `blockedNote`
  rules.
- Design doc: *As built: PR B*. `docs/INDEX.md`: ✅ when both are released.
- Gate (all six), then `pnpm test:e2e:all`.

- **As built (2026-12-03).** The docs listed above, plus `e2e/CLAUDE.md` and the design
  guide page `apps/design/src/content/docs/patterns/permissions.mdx` (the Add to shelf
  dialog is built, no longer "planned"). `pnpm test:e2e:all` is run by the main session,
  not by the B.8 task (brief). Code fixes from the reviews, each with a test seen red first
  and a mutation check: the Filters tab turns its controls off while a save is in flight,
  each Consumable radio names the member note, the picks dialog's fields follow a fresher
  plan, and an empty summary is not named.

### Deploy PR B

1. Check Railway shows PR A's deploy active (step 3 above).
2. Merge PR B into `develop`; release with the next batch.
3. After the web deploy, open a shelf's Filters tab in production and check the Consumable
   section loads (a validation error here means PR A is not live).

### As built: PR B (2026-12-03)

Built on `feature/shelf-filter-consumable-web` from `develop` at `73766876` (release #476:
PR A and PR E deployed). Web tests: 5526 / 485 files after B.6, **5535 / 485** after B.8
(B.7 and B.8 added 9 unit tests: the re-seed of the fields (2 in the dialog, 3 for
`reseedEdits`), the focus after the question, the empty summary, the recipes half of C28,
and the pending Filters tab; the member test got one more check). Server 3326 / 102 and
`scripts/spec` 80, unchanged. `CLOUD_SPECS` 50 → 51 of 55. The per-task notes are the
*As built* bullets above; the design has *As built: PR B*.

## Owner answers (2026-12-01)

| # | Question | Answer |
|---|---|---|
| 1 | Opened stock when "Add to shelf" marks an item not consumable (C12) | full conversion, the same as the item page and the quick edit dialog, with the summary in the picks dialog. Built by C24 to C28, tasks A.3, A.4, B.3, B.4, B.6 |
| 2 | A consumable item tracked in a measurement unit (C11) | the note, no **Add to shelf** |
| 3 | The Consumable row (C13) | one radio, already picked, cannot be turned off |
| 4 | Wording | "All", "Consumable", "Not consumable" |
| 5 | Editable amounts (Q9) | Target and Refill per location are number fields (whole numbers, 0 or more), in the shelf dialog AND in quick edit's confirm (and the Info tab's dialog, same component). Built once in PR E, before PR B |
| 6 | Loading text (Q10) | "Loading data…" / 「正在讀取資料…」, key `loadingData` |
| 7 | A view-only location (Q11) | the row is read-only with `common.locationViewOnly` and Add / Apply / Save is off before any write; the server's `FORBIDDEN` stays as the guard. Also in quick edit and the Info tab (PR E) |
| 8 | The item Info tab's "Mark as not consumable?" dialog in PR E (Q12, 2026-12-02) | yes: editable fields and the view-only rule there too (task E.4) |

Related work, planned, not part of this plan: a "Permissions and read-only" pattern page in
the design guide (`apps/design`), a separate docs PR by another agent.

## Owner questions

None open.
