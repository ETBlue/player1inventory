# Plan: bulk edit items

Date: 2026-12-05. Design: [`2026-12-05-bulk-edit-items-design.md`](2026-12-05-bulk-edit-items-design.md)
(decisions B1–B22, owner answers in its section 13). Brainstorming:
[`2026-12-05-brainstorming-bulk-edit-items.md`](2026-12-05-brainstorming-bulk-edit-items.md).

## Order

| PR | Branch | Tasks | Release |
|---|---|---|---|
| PR A, server | `feature/bulk-edit-items-server`, from `develop` | A.1–A.7 | release 1 |
| PR B, web | `feature/bulk-edit-items-web`, from `develop` AFTER PR A is merged | B.1–B.11 | release 2, only after Railway shows PR A's deployment active |

**PR B depends on PR A being DEPLOYED, not only merged.** PR B's web document selects a
new mutation. A web bundle that reaches users before the server knows `bulkUpdateItems`
fails GraphQL validation on every bulk save (root `CLAUDE.md`, *When the web needs a server
change first*). PR A is additive only (one mutation, new inputs), so today's web stays valid.

The design doc and this plan sit on `feature/bulk-edit-items`. Merge that docs branch into
`develop` first, or rebase PR A on it; do not copy the docs.

## Rules for every task

- Read root `CLAUDE.md` first: *Verification Gate*, *Proving a Test Works*, *Commits*,
  *`lint-staged` Can Silently Revert Your Fix*, *A11y Testing*, and `e2e/CLAUDE.md`.
- TDD: write the failing test, run it, see it RED with the expected message, then make it
  green.
- **Mutation checks**: for each one listed, copy the green file to the scratchpad, break the
  line, run the named test, see it RED, restore from the copy (never `git checkout --`).
  Report the test name and the failure text.
- **Measure, do not quote** test counts: take a baseline on the unmodified tree first.
- One commit per task (more when a task holds two concerns), scope in the message, body in
  plain English, ending with the `Co-Authored-By` line. After each commit, check with
  `git show <sha> -- <file> | grep '<a line you added>'` (lint-staged can rewrite a file).
- Write every text a person reads in plain English (owner rule).
- Report each task in the five-section format of root `CLAUDE.md`, *Pull Requests and Agent
  Reports*, including *What the plan got wrong*.

## The gate (after each task's commit, from the worktree root)

```bash
pnpm lint
pnpm build 2>&1 | tee <scratchpad>/build.log
grep 'TS6385' <scratchpad>/build.log && echo FAIL || echo OK
(cd apps/web && pnpm build-storybook)     # PR B only; PR A may skip it when no web file changed
pnpm check
pnpm test
```

Final phase of each PR: `pnpm test:e2e:all` (one E2E run on the machine at a time; never
`--grep`; copy `test-results/` and `e2e-results/` aside before any re-run).

---

## PR A — server

### A.1 The shared same-unit rule

**Files:** `packages/types/src/trackingUnit.ts` (new), `packages/types/src/index.ts`
(export), `apps/server/src/lib/trackingUnit.test.ts` (new; `packages/types` has no test
runner, the same place `locationRoles.test.ts` tests the location ladder).

**What:** `sameTrackingUnit(items: { targetUnit: 'package' | 'measurement';
measurementUnitNames: MaybeNames }[]): boolean` (design B10, owner answer O2):

- `[]` or one item: `true`.
- every item `package`: `true` (package names do not count).
- every item `measurement`: `true` when every pair of maps agrees in each language both
  hold (trimmed, case ignored) AND shares at least one language.
- any mix of `package` and `measurement`: `false`.

Also `sameUnitNames(a, b)` for the pair rule (exported, used by the web for the label).

**Failing tests first:** bag + bottle (both packages) → true; g + g → true; `{ en: 'g' }` +
`{ en: 'g', tw: '克' }` → true; g + ml → false; `{ en: 'g' }` + `{ tw: '克' }` → false;
package + g → false; `' G '` + `'g'` → true; one item → true.

**Mutation checks:** make the package branch compare package names → "bag + bottle" goes
red; drop the "share at least one language" rule → the `{ en } + { tw }` test goes red.

**Docs:** none yet (A.7).

**Commit:** `feat(types): add the same tracking unit rule for bulk edit`

### A.2 The schema

**Files:** `apps/server/src/schema/item.graphql`.

**What:** `bulkUpdateItems(input: BulkUpdateItemsInput!): [Item!]!` and the five inputs of
design section 6 (`BulkUpdateItemsInput`, `BulkItemSettingsInput`, `BulkItemStockInput`,
`BulkItemOverrideInput`, `BulkStockConversionInput`). A comment on each input says what an
absent key and `null` mean. The resolver is a stub that throws `Not implemented`, so codegen
and `tsc` pass.

As built (task A.2): the stub lives in `resolvers/itemBulk.resolver.ts` and is spread into
`resolvers/index.ts` already. It is needed, not only for `tsc`:
`lib/mutationRoleCache.test.ts` fails with `bulkUpdateItems (no resolver)` for a schema
field with no resolver. `null` means "not changed" for EVERY settings key, not "clear":
`buildItemUpdateData` turns `null` into `undefined` for `estimatedDueDays`,
`expirationThreshold`, `expirationMode`, `consumeAmount` and `consumable`, and
`unitNamesForWrite` leaves the unit alone for `packageUnitNames: null` (an empty list
clears it). The design's schema comment said `null` clears a nullable column; it is
corrected.

**Reversed after the review of A.1 to A.3 (main session, 2026-12-05).** `numOr` turning
`null` into "leave it" was a bug in `updateItem`: the web clears `amountPerPackage`,
`estimatedDueDays` and `expirationThreshold` by sending `null`, so a cloud user could not
clear them (`2026-12-05-bug-update-item-null-does-not-clear.md`, fixed before A.4). Bulk
edit uses the fixed rule: absent = not changed; `null` CLEARS `estimatedDueDays` and
`expirationThreshold`; `null` means "not changed" for the NOT NULL `consumable`,
`consumeAmount` and `expirationMode`. The `BulkItemSettingsInput` comment says so.

**Failing test first:** `live-publish.guard.test.ts` fails with the new field in no list.
Add it to `publishes` with `['CATALOG', 'STOCK']` and the reason. That turns it green.

**Check:** `grep -c BulkUpdateItemsInput apps/server/src/generated/graphql.ts` after
`pnpm codegen` is above 0 (codegen is all-or-nothing; read the output, not the log).

**Commit:** `feat(server): add the bulkUpdateItems schema`

### A.3 Test doubles

**Files:** `apps/server/src/test/stockFake.ts`, `stockFake.test.ts`; check
`ownedRowFake.ts`.

**What:**

- `itemStock.updateMany({ where: { itemId: { in }, locationId }, data })` in `stockFake`,
  returning a count, `updatedAt` moved, and THROWING on a `where` key it does not model
  (the `cartItemFake` lesson in root `CLAUDE.md`).
- Check that `ownedRowFake`'s `updateMany` takes `id: { in }` plus the `householdId`
  column. It does today; add a test only if a case is missing.
- Check that `runInTransaction` accepts a second argument (the `{ timeout }` options) and
  ignores it. If it throws on it, make it accept an options object, and pin that in
  `stockFake.test.ts`.

**Failing tests first:** `stockFake.test.ts`: updateMany changes only rows with both the
item in the list AND the location; an unknown `where` key throws.

**Mutation check:** make the fake ignore `locationId` → the new test goes red.

As built (task A.3):

- `itemStock.updateMany` refuses `id`, `itemId` and `locationId` in `data` (moving many
  rows onto one pair breaks the unique key), and refuses `isActive: null` even when no row
  matches. `itemId` in a stock `where` now takes `{ in: [...] }` too, in every
  `itemStock` method (the check 6 read needs it in `findMany`).
- `ownedRowFake.updateMany` already handled `id: { in }` with the `householdId` scope, but
  no test held the two together. One test now does (`ownedRowFake.test.ts`).
- `runInTransaction(stores, txClient, arg)` is never handed the options object. Each fake's
  `$transaction(arg)` wrapper takes one parameter, and JavaScript drops a second argument,
  so `prisma.$transaction(fn, { timeout })` works with no change. A test file that types
  its own `$transaction` with one parameter still compiles: the resolver calls the real
  Prisma type, not the mock's. Nothing to change and nothing pinned.

**Commit:** `test(server): model itemStock.updateMany in the stock fake`

### A.4 The resolver: checks

**Files:** `apps/server/src/resolvers/itemBulk.resolver.ts` (the A.2 stub; replace it),
`resolvers/index.ts` (its `Mutation` is spread since A.2), `apps/server/src/resolvers/item-bulk.resolver.test.ts`
(new). Reuse, do not copy: `buildItemUpdateData` (`item.resolver.ts`),
`requireStockConversions`, `checkStockConversions`, `writeStockConversions`
(`lib/stockConversions.ts`), `nonConsumableItemIds`, `notConsumableError`
(`lib/consumable.ts`), `unitNamesForWrite` (`lib/catalogNames.ts`), the helpers of
`lib/authz.ts`. If the recipe check of `applyUnitSwitch` is needed, move it to a shared
helper first (one commit, no behaviour change; the `applyUnitSwitch` tests are the proof).

**What:** checks 1 to 11 of design section 6, in that order, with check 1 split by the
kind of fields (owner answer O4) and check 9b (owner answer O2). Every refusal before any
write. Reasons: `BULK_LIMIT`, `NOTHING_TO_CHANGE`, `NOT_STOCKED_HERE`, `UNITS_DIFFER`,
plus the existing `INVALID_STOCK_CONVERSION`, `NOT_CONSUMABLE`, `UNKNOWN_NAME_LANGUAGE`.

**Failing tests first** (`householdWorld` with an owner, a manager, a member; two
locations; one person also in a second household). Each refusal test compares the whole
store before and after:

| Test | Expect |
|---|---|
| a member who is a location participant, `stock` only | passes check 1 (no `manager` needed) |
| the same member, `stock` + one `settings` key | `FORBIDDEN` |
| the same member, `stockConversions` only | `FORBIDDEN` |
| a manager who is a viewer at the location, `stock` | `FORBIDDEN` |
| 201 ids; a repeated id; 1001 conversions | `BULK_LIMIT` |
| no field with a key | `NOTHING_TO_CHANGE` |
| an item of the second household | `FORBIDDEN` |
| an unknown item id | `BAD_USER_INPUT` |
| `stock` without `locationId`, and the reverse | `BAD_USER_INPUT` |
| one picked item with no row at the location | `NOT_STOCKED_HERE`, `extensions.itemIds` names it |
| `perItem` without `consumable: false`; `perItem` with `targetUnit: 'measurement'`; `perItem` + `settings.consumeAmount` | `BAD_USER_INPUT` |
| a conversion for an item not in `itemIds`; one at a viewer location | `BAD_USER_INPUT` / `FORBIDDEN` |
| `stock.targetQuantity` on "g" + "ml" items | `UNITS_DIFFER` |
| `stock.targetQuantity` on "bag" + "bottle" items | passes |
| `stock.targetQuantity: 1.5` on a non-consumable item | `INVALID_STOCK_CONVERSION` |
| `settings.consumable: false` + a recipe update that attaches another non-consumable item | `NOT_CONSUMABLE` |
| `HOUSEHOLD_CHANGED` with a stale `x-household-id` | refused |

**Mutation checks** (each must turn the named test red):

- check 1 always asks `member` → "the same member, stock + one settings key".
- check 1 always asks `manager` → "a member … stock only".
- drop check 6 → "one picked item with no row".
- drop check 9b → "g + ml".
- skip `checkStockConversions` for `stock` → "1.5 on a non-consumable item".

As built (task A.4):

- The recipe check and the recipe list write of `applyUnitSwitch` moved to
  `lib/recipeUpdates.ts` first (`requireRecipeUpdates`, `writeRecipeUpdates`), in their
  own commit. The helper takes a list of changed item ids.
- Check 8 also refuses an unknown `settings.expirationMode` (`UNKNOWN_EXPIRATION_MODE`,
  through `toExpirationMode`, which `createItem` and `updateItem` now share).
- Check 3 counts `null` on `estimatedDueDays` or `expirationThreshold` as a change (it
  clears). Check 1 counts ANY settings key that is sent, `null` included, as a catalog
  field, so it asks `manager`.
- Until A.5 the resolver answers `NOT_IMPLEMENTED` after its checks. The tests read that
  answer as "every check passed" (`expectPassedChecks`); A.5 changes the helper.
- `requireLocationInHousehold` in check 5 is a second guard: with it removed, the
  "location of the other household" test stays green, because `requireLocationItems`
  refuses the same call. Removing both turns it red.

**Commit:** `feat(server): check bulkUpdateItems input and rights`

### A.5 The resolver: the transaction and the answer

**Files:** `itemBulk.resolver.ts`, `item-bulk.resolver.test.ts`.

**What:** design section 6, *The transaction*: `{ timeout: 20_000 }`; `item.updateMany`
with `where: { id: { in }, householdId }` and `data` from `buildItemUpdateData`; the
`perItem` updates; `itemStock.updateMany` at `locationId`; `writeStockConversions` per
item; the recipe lists; then the recipe link delete for Consumable off. Answer: the items
read after the commit, through `item.resolver.ts`'s `toGraphQL` (export it if needed).

**Failing tests first:**

| Test | Fixture that lets it fail |
|---|---|
| every picked item gets the settings; an unpicked item keeps its values | 3 items, 2 picked |
| `stock` writes only at `locationId` | each item stocked at 2 locations |
| the package unit map: both languages written on every item, the mirror is `mirrorName(map)` | stored maps that differ from the sent one |
| `[]` clears the package unit | a stored unit |
| leaving "days from purchase" with `estimatedDueDays: null` clears it | stored days |
| Consumable off removes the recipe links of the picked items only | one recipe holding a picked AND an unpicked item |
| a recipe update that names a picked item after Consumable off cannot bring it back | the link delete runs after the recipe lists |
| `perItem` writes `targetUnit: 'package'` and the item's own consume amount | 2 items, different consume amounts |
| a throw inside the transaction rolls back every write | the fake's `recipeItem.createMany` throws after the item writes; every store unchanged |
| a member's `stock`-only call writes target and refill | member + participant |

**Mutation checks:**

- NOT a coverage check: dropping `householdId` from the item `updateMany` `where` stays
  green, because check 4 refuses another household's id first. The filter is a second
  guard. Run it, expect green, and name it as such in the report.
- drop `locationId` from the stock `updateMany` → "`stock` writes only at `locationId`".
- move the recipe link delete before the recipe lists → "cannot bring it back".
- write the settings with `item.update` on the first id only → "every picked item".

As built (task A.5):

- The settings go through `buildItemUpdateData` (cast to `ItemUpdateManyMutationInput`:
  the six bulk keys map to plain columns only), so `null` clears `estimatedDueDays` and
  `expirationThreshold` the same way `updateItem` does since the 2026-12-05 bug fix.
- The answer keeps the picked order.
- Two more mutation checks than the plan named: `numOr` put back on `estimatedDueDays`
  turns "leaving days from purchase clears Expires in" red; running the callback with no
  transaction turns "a failure inside the transaction rolls back every write" red.

**Commit:** `feat(server): write bulkUpdateItems in one transaction`

### A.6 Live events

**Files:** `itemBulk.resolver.ts`, `stock-live-publish.resolver.test.ts` (or
`catalog-live-publish.resolver.test.ts`; put the test where its neighbours are).

**What:** after the commit: `publishHouseholdChange(ctx, ['CATALOG'], householdId)` when
item rows or recipes changed; ONE `publishChange(ctx, ['STOCK'], …)` for `locationId` plus
every conversion location. Nothing on a refusal. No `LOG`.

**Failing tests first:** `CATALOG` once for a settings call; no `CATALOG` for a member's
`stock`-only call; `STOCK` at the union of locations with no duplicates; no event when the
transaction throws.

**Mutation checks:** publish inside the transaction callback → "no event when the
transaction throws"; always publish `CATALOG` → "no CATALOG for a stock-only call".

As built (task A.6):

- The tests are in `item-bulk.resolver.test.ts`, not in `stock-live-publish.resolver.test.ts`
  or `catalog-live-publish.resolver.test.ts`. That file's fakes already model every write of
  the mutation, the failing `recipeItem.createMany` included; the two live files would need
  `item.updateMany`, `itemStock.updateMany` and the recipe link store added. The test wraps
  `prisma.$transaction` to see whether an event left inside the callback.
- `CATALOG` is sent when the settings write a column, when `perItem` is sent, or when
  `recipeUpdates` is sent. `STOCK` is one `publishChange` call: the `stock` location (when
  `stock` writes a key) plus every conversion location.
- `bulkUpdateItems` was already in `publishes` with `['CATALOG', 'STOCK']` since A.2.
- Two more mutation checks than the plan named: leaving out the conversion locations turns
  "STOCK goes to the stock location and every conversion location" red; leaving out
  `recipeUpdates` from the CATALOG rule turns "a recipe list change alone publishes CATALOG"
  red. "publishes nothing on a refusal" is a negative control: it stays green with the
  publish code removed.

**Commit:** `feat(server): publish live events for bulkUpdateItems`

### A.6b Review fixes (after a read-only review of A.4 and A.5)

| Finding | Fix | Test (each went red under its mutation) |
|---|---|---|
| Check 9 refused EVERY conversion at `locationId`, so Consumable off (a conversion at the active location) plus Active here off was refused | refuse only a field both set; else the `stock` keys join that conversion row, and the `stock` `updateMany` skips the item | "refuses a conversion that sets a field stock also sets at that location"; "user can turn Consumable and Active here off together for an item with opened stock here" |
| A conversion could CREATE a stock row (`writeStock` upserts) | one `findMany`; a pair with no row is `NOT_STOCKED_HERE`; conversions only with `settings.consumable: false` | "refuses a conversion for an item and location with no stock row, and names the item"; "refuses stock conversions without Consumable off" |
| `consumeAmount: null` gave an empty `item.updateMany` and a `CATALOG` event | `settingsData` drops `undefined` keys; the event uses the same data | "a NOT NULL setting sent as null writes no item row and publishes no CATALOG" |
| `stock: {}` with a settings call still ran checks 5 and 6 | checks 5 and 6 run only when `stock` writes a key | "does not check the location when stock writes nothing there" |
| No check for a repeated recipe, a repeated item in one list, or a consume amount of 0 or less | `requireRecipeUpdates` refuses the first two (so `applyUnitSwitch` does too); check 8 the third | "refuses the same recipe twice"; "refuses the same item twice in one recipe list"; the `applyUnitSwitch` test "the same recipe twice, or one item twice in a list, is refused before any write"; "refuses a consume amount of 0 or less, in settings and in perItem" |

Design: checks 5 to 11, the transaction table, B14 and *Risks* (the role read with no lock,
and two empty measurement unit maps) are updated.

**What PR B's web sends (B.3 `bulkInput`, B.5):** Consumable off sends `stockConversions`
for every row the plan gives, the active location included, with NO `isActive` in those
rows. Active here goes in `stock.isActive` as for any other change. Target and Refill are
never in `stock` while Consumable changes (B12).

**Commits:** `fix(server): refuse a repeated recipe or item in a recipe update list` and
`fix(server): let a bulk conversion go with Active here at the same location`

### A.7 E2E API spec and docs

**Files:** `e2e/tests/bulk-update-items-api.spec.ts` (new, no browser, `makeGql`,
`cleanupCloudData` in `beforeEach` with every user), `e2e/playwright.config.ts`
(`CLOUD_SPECS`, and the `local` project's `testIgnore`), `e2e/neonSpecs.ts` (add, with the
reason "one interactive transaction with a timeout; 52 ms per query"), `e2e/CLAUDE.md`,
root `CLAUDE.md` (*Live updates*: the guard counts; *Authorization*: one line on the
member rule), the design doc (*As built: PR A*), `docs/INDEX.md`.

**Tests (real SQL):**

1. an owner changes 3 items (Consumable off, a package unit map) in one call; read back
   through GraphQL; a fourth item is unchanged.
2. a member + participant (`addHouseholdMember`, before the member's first request) sets
   Target for 2 items: passes; the same member with one `settings` key: `FORBIDDEN`, and a
   read-back shows nothing changed.
3. a conversion at a location where the owner made the caller a viewer: `FORBIDDEN`,
   nothing changed (owner answer O5, main session default).
4. 200 items, one settings key: passes, read back (measures the transaction; the time is in
   `e2e-results/`).

**Mutation checks:** make check 1 ask `member` always → test 2 goes red; drop the
`locationId` from the stock `updateMany` → test 2 goes red, if its items are stocked at a
second location too (seed them there).

**Run:** `pnpm test:e2e --project=cloud e2e/tests/bulk-update-items-api.spec.ts`, then the
final gate `pnpm test:e2e:all`.

**Counts to measure and write down:** live guard fields (`publishes` and
`publishesNothing`, the two commands in root `CLAUDE.md`), `.graphql` files, server tests,
cloud spec files.

**Commits:** `test(e2e): bulkUpdateItems on real SQL` and `docs(items): record bulk edit PR A as built`

As built (task A.7):

- The spec has a fifth test: `updateItem` and `bulkUpdateItems` with `estimatedDueDays:
  null` clear the stored value on real SQL (the 2026-12-05 bug fix).
- Test 4 seeds the 200 items with `bulkUpsertItems` (4 batches of 50), not 200
  `createItem` calls, and records the call's time as an annotation. On Neon the whole test
  took 85 to 86 s, the `bulkUpdateItems` call 1112 ms. It carries `test.setTimeout(180_000)`.
- Test 3's caller is a household `manager` (catalog fields need it) who is `participant` at
  Home and `viewer` at Office.
- The E2E run follows the owner rule of 2026-12-05: no `pnpm test:e2e:all` on a PR into
  `develop`. Run: the new spec in `cloud` and `cloud-neon`, and the specs that save item
  settings, in `cloud` and `local`.
- A third mutation check, beyond the two named: `updateItem` ignoring `null` on
  `estimatedDueDays` turns test 5 red.
- Root `CLAUDE.md`'s *Counts* tables were not asked for and are not changed; the counts are
  in the design's *As built: PR A*.

**PR A body:** the five sections; *Order rules*: "PR B must not be released before this
PR's server is deployed."

---

## PR B — web

Start only after PR A is merged into `develop`. Release only after PR A is deployed.

### B.1 Document, codegen, the local batch

**Files:** `apps/web/src/apollo/operations/items.graphql` (`BulkUpdateItems`, selecting
what `GetItems` selects for an item), `apps/web/src/db/operations.ts`
(`bulkUpdateItemsBatch`), `db/operations.test.ts`, `apps/web/src/db/CLAUDE.md`.

**What:** design section 8. One `db.transaction('rw', [db.items, db.itemStocks,
db.recipes], …)`. The package unit through `lib/catalogNameWrites.ts` (the local mirror
rule). `NotStockedHereError` for a missing row. The same-unit rule
(`sameTrackingUnit`) for numbers. No log row. No role check.

**Failing tests first:** every picked item changes, an unpicked one does not; target and
refill only at the given location; a missing row throws and NOTHING is written (compare
every table); Consumable off removes the recipe links of the picked items only; a thrown
recipe write rolls back the item writes; g + ml with a Target throws `UnitsDifferError`.

**Mutation checks:** write outside the transaction (two transactions) → the rollback test
red; skip the missing-row check → its test red.

**Commit:** `feat(items): add the local bulk item batch and the cloud document`

As built (task B.1):

- `NotStockedHereError` and `UnitsDifferError` did not exist. They are new, in
  `lib/bulkUpdateErrors.ts`, with `isNotStockedHereError` and `isUnitsDifferError`, which
  also read the server's `extensions.reason`. The catalog name guard
  (`catalogNameReads.guard.test.ts`) counts their two `this.name` lines, so the file is in its
  `NOT_CATALOG` list ("error names").
- The batch input is `BulkUpdateItemsBatchInput` (`db/operations.ts`): the server's input
  with local types (a name map, not pairs; `null` clears `estimatedDueDays` and
  `expirationThreshold`, which Dexie deletes as `undefined`).
- Every check of the server runs inside the transaction BEFORE the first write, in the
  server's order (limits, nothing to change, stock rows, conversion rows and the merge with
  `stock`, the same unit, whole numbers, the recipe lists). The units are read through
  `withItemNames`, so a row with no unit map uses its old `measurementUnit`.
- Tests: 13 in `operations.test.ts` (*bulkUpdateItemsBatch*), 3 in `bulkUpdateErrors.test.ts`.

### B.2 The hook

**Files:** `apps/web/src/hooks/useItems.ts` (`useBulkUpdateItems`),
`hooks/useItems.test.tsx` (local), a `.cloud.test.tsx` (cloud, `vi.mocked` typed mocks),
`hooks/CLAUDE.md`, `apollo/liveUpdates.ts` (no new query, so no change; say so in the
report).

**What:** local → the batch, then invalidate `['items']`, `['itemStocks']`, `['recipes']`,
`['sort']` (returned, so `mutateAsync` waits). Cloud → the mutation with the active
location from `useRequiredCloudLocationId`, then `refetchAfterWrite` for the pantry, stock
and recipe queries.

**Failing tests first:** cloud sends ONE request with the given input; local calls the batch
once; both reject on failure.

**Commit:** `feat(items): add useBulkUpdateItems`

As built (task B.2):

- The cloud test uses `cloudServerStub` (the real cloud branch, every request recorded), not
  `vi.mocked` mocks. `toBulkUpdateItemsInput` (exported) writes every key by name.
- The hook returns `{ mutateAsync, isPending }`, no `mutate`.
- The local test checks `queryClient.isFetching() === 0` right after `mutateAsync`, then
  waits for the screens. A first version read `result.current` right after the call and
  failed once under a load average of about 50 (one reader had re-rendered, the other not).

### B.3 Pure rules

**Files:** `apps/web/src/lib/bulkItemEdit.ts`, `lib/bulkItemEdit.test.ts`.

**What:** `bulkFieldState(items, field)` (B9: `same` with the value, or `mixed`);
`numbersEnabled(items, consumableChanged)` (B10 with `sameTrackingUnit`, B12);
`numberUnitLabel(items, language)` (B10: the unit when every shown name is the same, else
none); `wholeNumbersOnly(items, consumableNext)` (B11); `plansForConsumableOff(…)` (B13,
calls `planItemSettingsChange` per item); `mergeRecipeUpdates(plans, recipes)` (B17);
`bulkInput(changes, …)` (the mutation input, only changed keys); `bulkCanEditCatalog`.

**Failing tests first:** Mixed vs same for a number, a switch, the unit map, the expiration
mode; bag + bottle → numbers on, label "packs"; g + g → on, label "g"; g + ml → off;
package + g → off; a Consumable change → off; two picked items in one recipe → one merged
list with both new amounts; `bulkInput` with only Refill changed has no other key.

**Mutation checks:** `mergeRecipeUpdates` keeps only the last item's change → the merged
test red; `bulkInput` sends every field → the "only Refill" test red.

**Commit:** `feat(items): add the pure rules of bulk edit`

As built (task B.3):

- `numberUnitLabel` returns `{ kind: 'unit', unit }`, `{ kind: 'packs' }` or
  `{ kind: 'none' }`, not a text: a pure function cannot translate "packs". The dialog turns
  `packs` into its own key.
- `plansForConsumableOff` gives each measurement item a `perItem` row (`targetUnit:
  'package'`, the consume amount divided by the package size, never below
  `CONSUME_AMOUNT_MIN`, because the server refuses 0).
- `bulkFieldValues(item)` reads one item the way the fields show it; `BulkChanges` is the
  dialog's changed fields. `bulkCanEditCatalog({ roleKnown, canEditCatalog })`.
- **Trap:** the `bulkInput` tests must use `toStrictEqual`. With `toEqual` the mutation
  "send every field" stayed green, because a key sent as `undefined` is ignored.

### B.4 Optional "Mixed" props on the shared fields

**Files:** `StockSettingsFields`, `ExpirationFields`, `ActiveHereSwitch`,
`QuantityStepper` (or the number input the dialog uses), `LocalizedNameField`: optional
`mixed` / `placeholder` / `describedBy` props. Their stories get a `Mixed` story each; the
smoke tests assert the visible "Mixed" text.

**Failing tests first:** each component with `mixed` shows "Mixed" and links it with
`aria-describedby`; without the prop nothing changes (the existing tests stay green).

**Mutation check:** drop the `aria-describedby` → the a11y test red.

**Commit:** `feat(items): let the stock setting fields show Mixed`

As built (task B.4):

- One prop, `mixed` (a boolean, or one boolean per field for `StockSettingsFields` and
  `ExpirationFields`). No `placeholder` or `describedBy` prop was needed: `LocalizedNameField`
  already had `placeholder`, and `QuantityStepper` takes ids through `inputProps`, joined
  with the Mixed id.
- A Mixed expiration mode hides "Expires in" (it counts in one mode only) and keeps
  "Warning in".
- New key `pantry.bulkEdit.mixed` (EN "Mixed", TW draft 不一致).

### B.5 `BulkEditDialog`

**Files:** `apps/web/src/components/item/BulkEditDialog/` (`BulkEditDialog.tsx`,
`index.ts`, `.test.tsx`, `.stories.tsx`, `.stories.test.tsx`), `hooks/useBulkItemEdit.ts`
(+ test), i18n keys in `apps/web/src/i18n/locales/` (EN and TW draft; read
`apps/web/src/i18n/CLAUDE.md`; the hardcoded text guard must stay green).

**What:** design B8–B19 and B21–B22: three sections (only "At {location}" for a person
without `canEditCatalog`, with the one-line note); not changed / Mixed / changed with
Reset; numbers off with the note (B10) or the Consumable note (B12); Update off until
recipes and stocks have loaded; the converted amounts step (reuse
`ItemSettingsChangeSummary`, grouped per item); the confirm (groups, "Only at
{location}" / "In every location", every picked name, 10 then "and {n} more"); saving
calls `useBulkUpdateItems`; a failure keeps the dialog open with `common.saveFailed`.

**Failing tests first:**

| Test | Fixture |
|---|---|
| Update sends only the changed field | 3 items with different values in every field |
| Reset puts a field back to "not changed" | — |
| numbers off with the note for g + ml; on for bag + bottle | two fixtures |
| a Consumable change turns the numbers off | — |
| a member sees only "At {location}" and the note; no Consumable switch in the DOM | `canEditCatalog: false` |
| Consumable off on a g item shows the conversion step with its rows; a viewer location locks it | two locations |
| the confirm lists the groups and every picked name; 12 items show 10 and "and 2 more" | 12 items |
| Update is off while recipes are loading | recipes `undefined` |
| a failed save keeps the dialog open | save rejects |

**Stories:** all the same; all Mixed; different units; Consumable off with conversions;
member view; confirm. Smoke tests assert a heading or text per story.

**Mutation checks:** show the catalog sections for a member → the member test red; send
unchanged fields → "only the changed field" red; skip the recipes-loaded guard → its test
red.

**Commit:** `feat(items): add the bulk edit dialog`

As built (task B.5):

- The dialog reads nothing itself. `useBulkItemEdit(itemIds, { enabled })` gives
  `{ access, save, isPending }`; the dialog takes `access` (a `BulkEditAccess`) and
  `onSave` (the hook's `save`). Tests and stories pass `src/test/bulkEditAccess.ts`.
- The stock rows: cloud `AllItemStocks` (one request, the picked items kept), local
  `getItemStocksForItems` (new, `db/operations.ts`). `AllItemStocks` is now in
  `QUERIES_BY_KIND.STOCK`, because the open dialog watches it (it was left out as an
  export-only query). `src/test/setup.ts` stubs `useAllItemStocksQuery` and
  `useBulkUpdateItemsMutation`.
- Two pure helpers were added to `lib/bulkItemEdit.ts`: `plansForConsumeAmount` (B17: the
  recipe amounts when Amount per Consume changes; B.3 had only the Consumable off plans) and
  `stockConversionsFromPlans` (B14: the rows to send, with the typed whole numbers).
- `StockSettingsFields` got `consumeAmountDisabled`, `consumeAmountNote` and `fieldEnd`;
  `ExpirationFields` got `fieldEnd` (the Reset buttons go after each field).
- The three sections are plain `h3` sections, all open. Quick edit's accordion is not used:
  B8 asks for Advanced open, and a closed Stock Settings would hide Mixed values.
- A Consumable change drops a typed Target, Refill and Amount per Consume (B12); turned off
  fields still show the common value.
- From Mixed, `+` steps from 0; the field then shows the number and Reset (review L3).
- Leaving "days from purchase" sends `estimatedDueDays: null` (B18), so the confirm lists
  "Expires in" too.
- The converted amounts step and the confirm are one `AlertDialog`; the step lists only items
  whose plan rewrites more (`planRewritesMore`).

### B.6 Select mode pieces

**Files:** `hooks/useSelectMode.ts` (+ test), `components/pantry/SelectModeBar/` (component,
story, smoke test, test). `ItemCard`: in Select mode the card body toggles the checkbox and
is not a link; the quick edit button is hidden (a prop such as `selectMode`). Its stories
get a `Selectable` and a `Selected` story.

**Failing tests first:** `selectAllShown` adds the shown ids and keeps hidden picks
(owner answer O3); a deleted id leaves the set; the bar shows "N selected" in a polite live
region, Edit off at 0; a card tap toggles and does not navigate; the checkbox is named
"Select {name}".

**Mutation check:** let a card tap navigate in Select mode → the "does not navigate" test
red.

**Commit:** `feat(pantry): add select mode for item lists`

As built (task B.6):

- `useSelectMode(existingIds)` returns `{ active, pickedIds, start, end, toggle,
  selectAllShown, isPicked }`. `existingIds` must be every pickable item at the location
  (not only the shown ones), so a hidden pick stays (O3) and a deleted one leaves.
- `SelectModeBar` holds "{count} selected" (an `<output aria-live="polite">`), **Select all
  shown**, Cancel and Edit (off at 0), in a `section` named "Selected items". The design put
  Select all shown nowhere in particular; it is in the bar.
- `ItemCard`'s `selectMode`: the checkbox is "Select {name}", the body is a click area (not
  a link, not focusable; the checkbox is the keyboard control), and no quick edit button.

### B.7 Pantry list

**Files:** `components/pantry/PantryListView.tsx` (+ tests).

**What:** **Select** next to **Add** in `ItemListToolbar`'s `children`, shown when
`canEditHere` (design B3). Picks only the main rows and "Inactive here" rows, never the
search tail (B4). Edit opens `BulkEditDialog`. After Update, Select mode ends (B19).

**Failing tests first:** no Select for a location viewer; Select for a member who is a
participant; the search tail has no checkbox; Select all shown with a filter on picks only
the shown rows; after a save Select mode is off.

**Mutation check:** give tail rows a checkbox → its test red.

**Commit:** `feat(pantry): bulk edit from the pantry list`

As built (task B.7):

- One hook for the four lists: `hooks/usePantryBulkEdit.ts` (`usePantryBulkEdit(pickable)`).
  It joins `useSelectMode`, `useBulkItemEdit` (reads only while the dialog is open) and the
  dialog state, and gives `cardProps(item)` for each main row and `onSave` (save, close, end
  Select mode; B19). `pickable` is every item stocked at the active location (`items` from
  `useStockedItems`), so a pick hidden by a search or filter stays and goes to the dialog (O3).
- New component `components/pantry/SelectModeButton` (story + smoke test): a toggle like the
  toolbar's other toggles (`aria-pressed`, icon only on a phone, the word from `lg`), name
  "Select". Pressing it again ends Select mode, like Cancel.
- `SelectModeBar` is the third row of the page grid (`grid-rows-[auto_1fr_auto]`), so it stays
  under the list. Select all shown passes the shown main and "Inactive here" rows
  (`sortedItems`); the search tail is never passed (B4).
- The dialog is mounted only while open (`isOpen` true), like `QuickUpdateDialog`.
- **Phone width:** with Select next to Add, the one toolbar row is full at 390 px and the sort
  trigger shrank to 7 px; the local E2E scan `a11y.spec.ts` › *mobile viewport a11y* › pantry
  failed on `target-size`. `ItemListToolbar` now has smaller gaps below `lg` and a 24 px minimum
  on the sort trigger (31 px at 390 px). The design keeps one row on the Pantry list (B2).
- Tests: `components/pantry/bulkSelect.test.tsx` (route tree, local Dexie, roles through
  `test/rolePermissions.ts`; a `describe.each` over the views, so B.8 adds rows); the route
  story smoke test checks the Select button on `WithItems`.

### B.8 Detail views: the second toolbar row, then Select

**Files:** `ShelfDetailView.tsx`, `VendorDetailView.tsx`, `RecipeDetailView.tsx` (+ tests,
+ route stories if the views have them).

**What, in two commits:**

1. **The second row (no behaviour change).** Row 1 is a plain `Toolbar`: `LocationSwitcher`
   (phone), Back, the title, the settings link (shelf, vendor or recipe). Row 2 is
   `ItemListToolbar` (sort, filters, search) (owner Q1, design B2). Existing tests and E2E
   selectors that relied on one row are updated in the same commit. Check the phone layout
   in a story at 390 px.
2. **Select** in row 2's `children`, the same as the Pantry list (B3–B7, B19).

**Failing tests first:** (1) the settings link and the title are in the first toolbar, the
sort button is in the second (query by `role="toolbar"` order); (2) the same tests as B.7
per view.

**Commits:** `refactor(pantry): move the detail view item toolbar to a second row` and
`feat(pantry): bulk edit from shelf, vendor and recipe views`

As built (task B.8):

- Row 1 is the shared `Toolbar` (`border-b-1`): `LocationSwitcher` (`lg:hidden`), Back, the
  `h1` (now `flex-1 min-w-0`, so the settings link sits at the end) and the settings link.
  Row 2 is `ItemListToolbar` with no `leading`; Select is its `children`.
- **The plan's test said "query by `role="toolbar"` order".** `Toolbar` is a plain `div`
  with no role, and adding `role="toolbar"` app-wide would promise arrow-key navigation
  that it does not have. The test (`components/pantry/detailToolbarRows.test.tsx`) uses the
  `h1`'s parent as row 1 instead: it holds Back and the settings link, does not hold the
  sort button, and comes before it.
- **The plan said a story at 390 px.** Storybook here has no 390 px viewport, only the
  built-in ones. The story `ShelfDetailViewPhone` uses `mobile1` (320 px), which is
  narrower, so it is the stricter check.
- Select uses `usePantryBulkEdit` with the group's stocked-here items (`inScopeItems`,
  `inShelfItems`); Select all shown passes the shown rows (`displayedItems`,
  `displayedInShelfItems`). The same six tests as B.7 run per view (`bulkSelect.test.tsx`,
  `describe.each` over four views).
- No E2E selector broke: the page objects find the title, Back and the settings link by
  role. Only a comment in `e2e/pages/PantryPage.ts` named the old `leading` slot.

### Review fixes of B.5 to B.8 (main session's read-only review of B.5 and B.6)

Done on this branch after B.8, one commit each, TDD, one mutation check each:

| Item | What was done |
|---|---|
| M1 | `MAX_BULK_ITEMS`, `MAX_BULK_CONVERSIONS`, `MAX_BULK_RECIPES` and `BULK_LIMIT` live in `lib/bulkUpdateErrors.ts`; the local batch throws `BulkLimitError`; `isBulkLimitError` reads both modes. `SelectModeBar` turns Edit off above 200 picks with a note (`pantry.bulkEdit.tooManyPicked`). The dialog checks the conversions at Update and shows `pantry.bulkEdit.tooLarge` with no step and no request; a size refusal from the save shows the same text |
| M2 | `Pending.items` keeps the items Update took; Apply, the step and the confirm list use them |
| M3 | `useBulkItemEdit` calls `refetch` each time it is enabled and gives no rows until that read answers |
| L1 | Moving INTO "days from purchase" while "Expires in" is Mixed asks for the days (`pantry.bulkEdit.daysRequired`); Update stays off. Chosen over "always send null", which would clear the days of items already in that mode |
| L2 | Kept: leaving "days from purchase" lists "Expires in" in the confirm (it is true). A comment says why |
| L3 | Update reads the built `changes`, not the draft |
| L4 | The numbers typed on the converted amounts step are kept after a failed save |
| L5 | After Next the confirm's Cancel takes the focus; `ExpirationFields` has an `errors` prop (each day field's error under it, `aria-invalid`, `aria-describedby`) |
| L6 | `ItemCard` in Select mode: the whole card toggles, the checkbox toggles once, badges are not filters, the pending spinner says "Saving {name}" (`pantry.bulkEdit.savingItem`; deleted again by the main session review L5 below). The list callers already passed only stocked-here items and only shown ids; `bulkSelect.test.tsx` now also checks that Edit gets a hidden pick |
| L7 | No code change; a line in the design's *Risks* |
| Tests | The "failed save" test's two checks that could not fail are replaced. New dialog tests: B17 recipe amounts, B18 `estimatedDueDays: null`, the package unit map, an invalid Expires in / Warning in |

### B.9 E2E

**Files:** `e2e/pages/PantryPage.ts` (select mode helpers, each with the aria-label and the
source line, as `e2e/CLAUDE.md` asks), `e2e/tests/bulk-edit-items.spec.ts` (new; `local` and
`cloud`; add to `CLOUD_SPECS`), `e2e/tests/a11y.spec.ts`, and any spec that used the old
one-row detail toolbar (`shelves.spec.ts`, `vendors-group.spec.ts`,
`recipes-group.spec.ts`; run all three, the root `CLAUDE.md` rule for group views).

**Tests:**

1. mark 3 items not consumable from the Pantry list, one tracked in g: the conversion step
   shows its rows; read back (Dexie in local, GraphQL in cloud).
2. g + ml picked: the numbers are off with the note; bag + bottle: Target can be set, read
   back.
3. a field shows Mixed; change only Refill; the other fields are unchanged on read-back.
4. a shelf view: two toolbar rows; Select, Edit, Update.
5. picks hidden by a search stay picked and are named in the confirm.
6. cloud only, two browsers (`newUserContext`): a member + participant sees Select, sees
   only "At {location}", sets Target for 2 items; read back.

**a11y scans** (`local` and `pwa`; dark mode block too): Select mode with picks; the dialog
with Mixed fields; the member view is cloud only, so scan it in the cloud spec with
`checkDialogA11y` (`e2e/helpers/axe.ts`); the conversion step; the confirm; one phone-width
scan (390 × 844).

**Mutation checks:** send the whole settings object on Update (not only changed keys) →
test 3 red; show the catalog sections to a member → test 6 red. "Absent" assertions follow
the rule "assert something present first" (root `CLAUDE.md`).

**Run:** `pnpm test:e2e --project=local e2e/tests/bulk-edit-items.spec.ts e2e/tests/a11y.spec.ts`,
the same with `--project=cloud` (without a11y), then the three group view specs.

**Commit:** `test(e2e): bulk edit items from the pantry and the group views`

As built (task B.9):

- `e2e/tests/bulk-edit-items.spec.ts`, 7 tests (table and mutation checks in `e2e/CLAUDE.md`,
  *`bulk-edit-items.spec.ts`*). The plan's tests 1 and 5 are one test: Jam is picked, hidden by
  a search, and Select all shown adds the two shown items. The plan's 200 note is test 5
  (local only, 201 items). Test 7 is new: every Pantry list toolbar button at 390, 360 and
  320 px (the guard of the main session review M2).
- The plan said the member view scan uses `checkDialogA11y`: it does, in test 6. The three
  `a11y.spec.ts` scans share one helper, `scanBulkEdit`.
- **The plan said to run the three group specs because the detail toolbar changed.** No
  selector there needed a change (B.8 already found this). They ran in the final phase.
- **Trap:** `PantryPage.searchFor` finds `getByRole('searchbox')`, and the toolbar's search
  field is a plain text input. Test 1 fills it by its placeholder.
- The plan's two named mutations (send the whole settings object; show the catalog sections
  to a member) went red, and so did one per other test and one per scan kind.

### Main session review of B.7 and B.8 (done before B.9 was committed)

| Item | What was done |
|---|---|
| M1 | `usePantryBulkEdit` reads the active location and `canEditHere`; a change of location or a lost right ends Select mode and closes the dialog during that render; `active` and `dialogOpen` are false while `canEditHere` is false. `BulkEditDialog` keeps `locationId` in `Pending`. Unit tests: the location switcher and a live role change, per view (`bulkSelect.test.tsx`, which now reads the role with `useRoleOverride`), and Apply after the location changed (`BulkEditDialog.test.tsx`). No E2E: the unit tests drive the real switcher through the route |
| M2 | Measured first in E2E (`elementFromPoint` at each button's edges): 390 px fine; 360 px the sort direction covered; 320 px the sort trigger, the sort direction and Search cut off. Fixed with `ItemListToolbar`'s `stackOnPhone` (a second row below `sm`), passed only by `PantryListView`. After: every button painted at all three widths. Guard: test 7 of the new spec |
| L1 | A blank "Expires in" counts as not typed while moving into days mode with Mixed days |
| L2 | `count === 0` turns Update off |
| L3 | "Loading the stock…" (`pantry.bulkEdit.loadingStock`, TW draft 正在載入庫存…) while the fresh read is pending. No Retry: the failed-read message already says to reload |
| L4 | A disabled or pending card does not toggle, and its checkbox is off |
| L5 | Deleted: the Select mode spinner branch, `pantry.bulkEdit.savingItem` (EN and TW) and its test |
| T1 to T4 | `bulkSelect.test.tsx`: an item outside the group stays out of Select all shown (3 detail views); an "Inactive here" row is pickable and in Select all shown (4 views); a tap on "1 vendor" picks the card. `useBulkItemEdit.test.tsx`: a failed fresh read gives `readsFailed: true` |

### B.10 Docs

**Files:** `apps/web/src/components/CLAUDE.md` (the dialog, the bar, Select mode),
`apps/web/src/hooks/CLAUDE.md`, `apps/web/src/routes/CLAUDE.md` (the pantry views),
`e2e/CLAUDE.md`, root `CLAUDE.md` (counts if quoted), the design doc (*As built: PR B*),
`docs/INDEX.md` (status).

**Commit:** `docs(items): record bulk edit PR B as built`

As built (task B.10): `components/CLAUDE.md` (*Select mode and bulk edit*, `stackOnPhone`),
`hooks/CLAUDE.md` (`useBulkItemEdit`, `useSelectMode`, `usePantryBulkEdit`),
`routes/CLAUDE.md` (the pantry views), `e2e/CLAUDE.md` (the new spec, the cloud list count),
the design's *As built: PR B* with the TW drafts, and `docs/INDEX.md`. Root `CLAUDE.md` quotes
no count this PR changes.

### B.11 Final phase

`pnpm test:e2e:all` (and nothing else running E2E on the machine). Copy `test-results/`
aside before any re-run. The PR body follows the five sections; *Order rules*: "Release only
after PR A's server is deployed (Railway shows the deployment of PR A's commit as active)."


As built (task B.11, 2026-12-05):

- **The full `pnpm test:e2e:all` was not run.** Since 2026-12-05 (owner rule, root
  `CLAUDE.md`) it runs only on a PR into `main`. Instead every spec file the branch touches
  ran, plus the group view and search specs:

  | Project | Files | Result |
  |---|---|---|
  | `local` | `bulk-edit-items`, `a11y`, `shelves`, `vendors-group`, `recipes-group`, `item-list-state-restore`, `unified-item-search` | 114 passed, 3 skipped, 2.8 min, first try (load 1.1 at the start) |
  | `cloud` | the same without `a11y` (not in the cloud list) | 28 passed, 2 skipped, 33.9 s, first try (load 3.0) |

- The gate, all green: `pnpm lint`, `pnpm build` (no `TS6385`; server bundle 319.3 KiB, 15
  `.graphql` files), `build-storybook`, `pnpm check`, `pnpm test`: web **5925 / 516 files**
  (5903 / 516 before B.9 and the review fixes), server **3417 / 104**, `scripts/spec` **80**.

---

## Known gaps carried from the design

- The plan of the converted amounts is built from stock rows read earlier (design, *Risks*).
- No real-SQL test fails INSIDE the transaction (owner answer O5, main session default).
- O1 (whole package unit map) and O6 (the number lock both ways) are main session
  defaults; the owner may change them before PR B.
