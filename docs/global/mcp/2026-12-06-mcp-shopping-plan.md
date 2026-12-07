# Shopping MCP and "last checked" stock status — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent brief must pass down the
> plain-English rule and the report shape of the root `CLAUDE.md` (*Pull Requests and Agent
> Reports*), including **What the plan got wrong**.

**Goal:** An AI agent can read a household's carts and shopping needs through a read-only
MCP endpoint, signed in with a personal access token. Every stock row records when its amount
was last checked, and the app shows it.

**Architecture:** A new nullable column `ItemStock.lastCheckedAt`, written by the named stock
writers. A household setting `stockFreshDays`. A token table (`AccessToken`, one household per
token). A `/mcp` route on the Express server that runs GraphQL **queries** in process against
the existing schema, with a `Context` built from the token, so every role check is the
existing resolver's check. The web gets the Account / Preferences split with a token card,
then the check flows and the display.

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), `@modelcontextprotocol/server`
2.4.0 + `@modelcontextprotocol/node` 2.1.2, `zod` 4; React 19, TanStack Query, Apollo Client,
Dexie; Vitest, React Testing Library, Storybook, Playwright.

Design: [`2026-12-06-mcp-shopping-design.md`](2026-12-06-mcp-shopping-design.md).
Brainstorming log: [`2026-12-06-brainstorming-mcp-shopping.md`](2026-12-06-brainstorming-mcp-shopping.md).
Branch of the design and this plan: `feature/mcp-shopping`, on `develop` at `f062f012`.

---

## How to use this plan

### Order and branches

| Release | PR | Branch | Base | Size target (changed lines, tests/stories/docs not counted) |
|---|---|---|---|---|
| 1 server | 1a | `feature/mcp-1a-shared-stock-rules` | `origin/develop` | ~150 |
| 1 | 1b | `feature/mcp-1b-last-checked-field` | `origin/develop` after 1a merges | ~500 |
| 1 | 1c | `feature/mcp-1c-mark-checked-and-setting` | after 1b | ~400 |
| 1 | 2a | `feature/mcp-2a-access-tokens` | after 1c | ~500 |
| 1 | 2b | `feature/mcp-2b-mcp-endpoint` | after 2a | ~800 |
| 2 web | 3a | `feature/mcp-3a-account-preferences` | after release 1 is ACTIVE on Railway | ~500 |
| 2 | 3b | `feature/mcp-3b-token-ui` | after 3a | ~700 |
| 3 web | 4a | `feature/mcp-4a-last-checked-data` | after 3b | ~500 |
| 3 | 4b | `feature/mcp-4b-check-flows` | after 4a | ~350 |
| 3 | 4c | `feature/mcp-4c-last-checked-display` | after 4b | ~400 |
| 3 | 4d | `feature/mcp-4d-fresh-days-setting` | after 4c | ~300 |

Every PR targets `develop`. Each starts in its own worktree in `.worktrees/` (root
`CLAUDE.md`, *Workflow*): verify the base with `git log --oneline -1`, copy both `.env` files
if the worktree was made by hand. If a PR grows past its size target while it is built, split
it at a task boundary and say so in the PR.

### Every task follows TDD

1. Write the test named in the task. Run it. It must fail **for the reason the task names**
   (not a typo, not a missing import).
2. Make the change.
3. Run the test. It must pass.
4. **Mutation check** (root `CLAUDE.md`, *Proving a Test Works*): make the named mutation in
   the SOURCE, run the test, see it go red, restore. Copy the green file aside first; never
   restore with `git checkout -- <file>` while the branch has uncommitted work.
5. Commit (code + its tests + its stories in one commit). After the commit, check with
   `git show <sha> -- <file> | grep '<the line>'` that `lint-staged` did not undo a line.

### The verification gate

After each task group marked **Gate**, run from the worktree root, each command on its own:

```bash
pnpm lint
pnpm build 2>&1 | tee /tmp/p1i-build.log
(cd apps/web && pnpm build-storybook)
pnpm check
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
pnpm test
```

Measure your own baseline first (`pnpm test` on the unmodified branch). Do not run the suite
next to `pnpm build` or E2E.

### E2E, per PR

Run by path, one project per invocation, never `--grep`, never the bare `pnpm test:e2e`.
Check the selection with `--list`. `local` for every listed file; `cloud` for the files in
`CLOUD_SPECS` (`e2e/playwright.config.ts`). Before a cloud run after a new migration:
`pnpm --filter server e2e:db:migrate`.

---

## Release 1 — server

### PR 1a — shared stock rules (`feature/mcp-1a-shared-stock-rules`)

No behaviour change. It moves one rule and adds two, so PR 1b, PR 2b and the web share one
copy.

**Task 1a.1 — move `getStockStatus` to `@p1i/types`** ✅ done

| | |
|---|---|
| Files | `packages/types/src/quantity.ts` (add `getStockStatus(quantity, refillThreshold)`, the exact body of today's web function); `apps/web/src/lib/quantityUtils.ts` (delete the body, `export { getStockStatus } from '@p1i/types'`) |
| Test first | `apps/server/src/lib/stockStatus.test.ts`: the six cases of the rule — `quantity < refill` → `error`; `quantity === refill > 0` → `warning`; `refill 0, quantity 0` → `ok` (owner answer 17); `quantity > refill` → `ok`; fractions (`0.5 < 1`). It fails first because the import from `@p1i/types` does not exist |
| Mutation | change `<` to `<=` in the moved body → the `warning` case goes red |
| As built | The `<` → `<=` mutation does NOT turn the `warning` case red: the `warning` line runs before the `<` line. It turns the `refill 0, quantity 0` → `ok` case red (`Received: "error"`). A second mutation, deleting the `warning` line, turns the `warning` and fraction cases red, and 2 web tests in `quantityUtils.test.ts` too (so they really test the moved code). The test file has six cases: the five above plus `0 on hand, refill 1` → `error`; the fraction case also checks `1.5 at 1.5` → `warning` |
| Also | the existing web tests of `getStockStatus` (`apps/web/src/lib/quantityUtils.test.ts`) still pass unchanged — they now test the re-export |

**Task 1a.2 — `isStockStale(lastCheckedAt, days, now)`** ✅ done

| | |
|---|---|
| Files | `packages/types/src/quantity.ts` |
| Rule (design M6) | `true` when `lastCheckedAt` is null/undefined, or `now - lastCheckedAt > days × 86 400 000`. `days` may be a fraction (the MCP passes `hours / 24`) |
| Test first | `apps/server/src/lib/stockStale.test.ts`: null → stale; exactly `days × 24 h` old → NOT stale; 1 ms more → stale; `days = 0.5` (12 h) |
| Mutation | `>` → `>=` (the "exactly" case goes red); drop the null branch (the null case throws or goes red) |

**Task 1a.3 — `shoppingNeedOf(row)`** ✅ done

| | |
|---|---|
| Files | `packages/types/src/quantity.ts` |
| Rule (design M11, owner answer 17) | takes `StockFields & StockConfigFields` (the shape `getCurrentQuantity` takes). Returns `null` when `isStockActive(row)` is false, else `'below_refill'` for `getStockStatus` `error`, `'at_refill'` for `warning`, else `null` |
| Test first | `apps/server/src/lib/shoppingNeed.test.ts`: inactive with 0 on hand → `null`; active below refill → `below_refill`; at refill → `at_refill`; 0 on hand, refill 0, target 3 → `null`; a measurement-tracked item (`targetUnit: 'measurement'`, `amountPerPackage: 500`, packed 1, unpacked 0, refill 600) → `below_refill` (proves it uses `getCurrentQuantity`, not `packed + unpacked`) |
| Mutation | use `packed + unpacked` instead of `getCurrentQuantity` → the measurement case goes red; drop the `isStockActive` check → the inactive case goes red |
| As built | The measurement fixture above (refill 600) cannot catch the `packed + unpacked` mutation: that sum is 1, also below 600, so it also gives `below_refill`. The test adds a second check on the same item with refill 1: 500 g is above 1 g (`null`), but the plain sum 1 is at refill (`at_refill`). That line goes red under the mutation. `isStockStale` takes `lastCheckedAt: Date \| null \| undefined`; a caller that holds an ISO string must convert it first |

**Gate.** E2E: none (no behaviour change).

**Docs (1a):** none beyond the plan's checkboxes.

---

### PR 1b — the `lastCheckedAt` field (`feature/mcp-1b-last-checked-field`)

**Task 1b.1 — migration and Prisma field** ✅ done

| | |
|---|---|
| Files | `apps/server/prisma/schema.prisma` (`ItemStock.lastCheckedAt DateTime?`, with the comment of design 5.1); `apps/server/prisma/migrations/<timestamp>_add_item_stock_last_checked_at/migration.sql` (the SQL of design 5.3, with its comment naming the "nullable column with real history" exception of `apps/server/prisma/CLAUDE.md`) |
| Test first | `apps/server/scripts/verify-migration.ts`: a `seedLastCheckedBackfill()` run BEFORE the last deploy and an `assertLastCheckedBackfill()` after, with four rows: (a) a stock row with two logs at its location — the NEWER `occurredAt` must win; (b) a stock row whose only log is at ANOTHER location — must stay `NULL` (the location trap); (c) a row with no log — `NULL`; (d) an `ADD COLUMN` half: the column exists and is nullable |
| Run | `pnpm --filter server verify:migration` (read `apps/server/prisma/CLAUDE.md`, *Verifying a migration against real SQL*, first: it is destructive on the test database and needs the owner's consent in real time) |
| Mutation | drop `AND s."locationId" = l."locationId"` from the `WHERE` → row (b) goes red; `MIN` instead of `MAX` → row (a) goes red |
| Then | `pnpm --filter server e2e:db:migrate` |
| As built | Migration `20261207000000_add_item_stock_last_checked_at`, in the `last` group of `scripts/migrationDeploys.ts` (17 entries). `assertLastCheckedBackfill` runs THIRD after the last deploy (after `assertItemStockIsActive`). Row (a) also has a log of the same item at ANOTHER location that is newer than both of its own logs, so a backfill without the location key fails on (a) too. Two more checks: every stock row of the fixture against `max("occurredAt")` of its own item and location, and a row inserted after the deploy reads `NULL`. The subagent did not run `verify:migration` (it wipes the test database). The main session ran it on 2026-12-07 with the owner's consent: "Migration verified.", 365 lines `ok`. Mutation "no location key" went red on row (b) (`read: 2026-05-01T00:00:00.000Z`), not row (a): without the key, which joined row `UPDATE … FROM` takes is not fixed. Mutation `MIN` went red on row (a) (`read: 2026-02-01T00:00:00.000Z`). A last clean run left the test database migrated. `e2e:db:migrate` was run (local E2E database only) |

**Task 1b.2 — the types and `toGraphQL`** ✅ done

| | |
|---|---|
| Files | `packages/types/src/index.ts`: `ItemStock.lastCheckedAt?: Date`; `StockFields` becomes `Omit<ItemStock, 'id' \| 'itemId' \| 'locationId' \| 'createdAt' \| 'updatedAt' \| 'lastCheckedAt'>`; `PantryItem` gets `lastCheckedAt?: Date`. `apps/server/src/schema/itemStock.graphql`: `lastCheckedAt: String` on `ItemStock`. `apps/server/src/resolvers/itemStock.resolver.ts` `toGraphQL`: `lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null` |
| **Trap (STOCK_FIELD_KEYS)** | `STOCK_FIELD_KEYS` in `apps/web/src/lib/itemStock.ts` has a type-level exhaustiveness check over `keyof StockFields`. Putting the field in `StockFields` would force it into that list, and then `updateItem` would route it and `pickStockFields` would copy another location's check time in copy-on-add. Keeping it out of `StockFields` (the `Omit` above) is the fix (design 5.1). Run the root `pnpm build` to prove the web still compiles |
| **Trap (Date → epoch)** | without the explicit `toISOString()`, graphql-js 16's String serializer calls `valueOf()` on the `Date` and sends the epoch milliseconds as text, with no error |
| Test first | in `apps/server/src/resolvers/itemStock.resolver.test.ts`: `itemStocks` on a `stockFake` row with `lastCheckedAt: new Date('2026-12-01T08:00:00.000Z')` answers exactly `'2026-12-01T08:00:00.000Z'`; a row with `null` answers `null`. Add `lastCheckedAt?: Date \| null` to `FakeStock` in `apps/server/src/test/stockFake.ts` and to the fake's allowed data keys (the fake applies no default: a writer that forgets the key leaves it absent) |
| Mutation | remove the `toISOString()` line → the test sees `"1764576000000"` and goes red |
| As built | The epoch text for `2026-12-01T08:00:00.000Z` is `"1796112000000"`, not `"1764576000000"` (that is 2025-12-01T08:00Z). The mutation went red with `"1796112000000"`. `stockFake` also refuses a `lastCheckedAt` that is not a `Date` or `null` (needed by task 1b.6) |

**Task 1b.3 — `StockWrite.lastCheckedAt` in `writeStock`** ✅ done

| | |
|---|---|
| Files | `apps/server/src/lib/itemStockWrite.ts`: `StockWrite` gets `lastCheckedAt?: Date`; the `create` branch writes `lastCheckedAt: data.lastCheckedAt ?? null` (explicit, the fakes apply no default); `update` already spreads `data`. Add one paragraph to the header comment: "who sets the check" (design M1) |
| Test first | `apps/server/src/lib/itemStockWrite.test.ts`: a create with `lastCheckedAt` stores it; a create without stores `null` (not absent); an update without the key leaves an OLD value (`2026-01-01`) untouched |
| Mutation | drop the `create` line → "stores null" goes red (the fake leaves the key absent) |

**Task 1b.4 — the writers that set the check** ✅ done

One test per writer, in its existing test file. **Every "left alone" test uses a fixture
with an OLD `lastCheckedAt` (for example `2026-01-01`), never `null`.** With `null`, "left
alone" and "written as null" look the same, so the test proves nothing.

| Writer | File | Change | Test (file) | Mutation |
|---|---|---|---|---|
| `upsertItemStock` | `resolvers/itemStock.resolver.ts` | pass `lastCheckedAt: now` in `data` when `input.packedQuantity != null \|\| input.unpackedQuantity != null` (design M2) | `itemStock.resolver.test.ts`: same packed value → set; only `targetQuantity` → the old value stays | always set it → the target-only test goes red; never set it → the first goes red |
| `bulkUpdateItems` | `resolvers/itemBulk.resolver.ts` | `stockData.lastCheckedAt = now` only when `amountWrite` | `item-bulk.resolver.test.ts`: amounts → set on every picked row at the location, and NOT on the same item's row at another location; target only → old value stays | set it for any `stockWritten` → the target-only test goes red |
| `checkout` | `resolvers/cart.resolver.ts` | `writeStock(..., { packedQuantity: { increment }, lastCheckedAt: now }, tx)` (owner answer 18) | `cart.resolver.test.ts` (or `cart-checkout.resolver.test.ts`): a bought row gets `now`; an item stocked only at another location gets a NEW row with `now` there and the other location's row keeps its old value | drop the key |
| `consumeRecipes` | `resolvers/recipe.resolver.ts` | add `lastCheckedAt: now` to the `writeStock` data | `recipe-consume.resolver.test.ts` | drop the key |
| `applyUnitSwitch`, `applyShelfFilterPicks` conversions | `lib/stockConversions.ts` `writeStockConversions` | no change | `itemStock.resolver.test.ts` (unit switch) with an OLD value: stays | pass `lastCheckedAt: now` in `writeStockConversions` → red |
| copy-on-add | `ensureStockAtLocation` | no change (creates with `null`) | `itemStockWrite.test.ts`: a copied row opens with `null` even when the source row has a value | copy `source.lastCheckedAt` → red |

As built (1b.4):

- **copy-on-add needed a change.** "No change (creates with `null`)" is true in Postgres, but the fakes apply no default: the copied row had NO `lastCheckedAt` key and the test failed with `expected undefined to be null`. `ensureStockAtLocation` now writes `lastCheckedAt: null` explicitly, like `isActive: true`. The mutation `source?.lastCheckedAt ?? null` went red.
- The unit switch test is in `applyUnitSwitch.resolver.test.ts` (where the `applyUnitSwitch` tests live), not `itemStock.resolver.test.ts`.
- The checkout tests are in `cart-checkout.resolver.test.ts`.
- `consumeRecipes` uses server time (`new Date()`, like `lastCookedAt`), not the input's `occurredAt`.
- `bulkUpdateItems`: the amount write spreads `{ ...stockData, lastCheckedAt: new Date() }` into its `updateMany`; `stockData` itself is unchanged.

**Task 1b.5 — the writers guard** ✅ done

| | |
|---|---|
| Files | new `apps/server/src/resolvers/lastCheckedWriters.guard.test.ts` |
| What | reads `resolvers/*.resolver.ts`, `lib/stockConversions.ts` and `lib/itemStockWrite.ts` as text, finds every `writeStock(` call and every `itemStock.updateMany(` / `itemStock.create(` / `itemStock.upsert(`, and compares the list of (file, enclosing function) with two hand-kept lists: `setsTheCheck` and `doesNotSetTheCheck` (each entry with a one-line reason). An unlisted call fails with its file and line. Its header says what it cannot see: whether a listed call really passes the key (the per-writer tests of 1b.4 check that) |
| Test first | the guard itself: with the lists empty it fails naming each call (that is the red run) |
| Mutation | add a dummy `writeStock(` call to a resolver → red, naming it |
| As built | A write is named `<file> › <function> #<n>` (the n-th write in that function), not (file, function): `bulkUpdateItems` has two `updateMany` calls, one sets the check and one does not. It also matches `itemStock.update(` and `itemStock.createMany(`. 10 writes found: 7 in `setsTheCheck` (including `writeStock`'s own upsert and the two imports, which write the payload's value), 3 in `doesNotSetTheCheck`. A control test fails if 5 or fewer writes are found. The dummy `writeStock(` in `shelf.resolver.ts` went red as `resolvers/shelf.resolver.ts › dummyStockWriter #1` |

**Task 1b.6 — imports carry the field** ✅ done

| | |
|---|---|
| Files | `apps/server/src/schema/import.graphql`: `ItemStockImportInput.lastCheckedAt: String` (optional); `resolvers/import.resolver.ts`, both writers (`bulkCreateItemStocks` ~line 2319, `bulkUpsertItemStocks` ~line 2543) |
| **Trap (`...quantities`)** | both writers destructure `{ id, itemId, locationId, createdAt, updatedAt, dueDate, isActive, ...quantities }` and spread `quantities` into Prisma. Add `lastCheckedAt` to the destructuring and write `lastCheckedAt: lastCheckedAt ? new Date(lastCheckedAt) : null` yourself. Left in `quantities`, the raw string reaches Prisma |
| Test first | `import-itemStock.resolver.test.ts`: a payload with `'2026-11-01T00:00:00.000Z'` stores a `Date` equal to it; a payload without the key stores `null`; the same for the upsert path over an existing row with an OLD value (an older backup without the field sets `null`; the web fills it before sending, task 4a.4) |
| Mutation | remove the key from the destructuring → the stored value is a string (the `stockFake` must compare with `instanceof Date`; add that check to the fake if it does not refuse a string for a date column) |
| As built | The fake check was added in task 1b.2. The mutation (key out of the destructuring, and the two explicit lines removed) made all 7 new tests red, with `ItemStock.lastCheckedAt must be a Date or null; got string "2026-11-01T00:00:00.000Z"` |

**Gate.** Then E2E by path: `item-stock-input`, `item-stock-pager`, `quick-edit-stock-settings`,
`bulk-edit-items`, `bulk-update-items-api`, `shopping`, `cooking`, `settings/import-export-cloud`
— `local` and `cloud` (all eight are in the cloud list; check with `--list`).

**Docs (1b):** `apps/server/prisma/CLAUDE.md` (name this migration under the nullable-with-history
exception); the header comment of `lib/itemStockWrite.ts`; `docs/INDEX.md` row status 🔄.

---

### PR 1c — "Mark as checked" and the setting (`feature/mcp-1c-mark-checked-and-setting`)

**Task 1c.1 — `markStockChecked`** ✅ done

| | |
|---|---|
| Files | `schema/itemStock.graphql` (the mutation of design 6.1); `resolvers/itemStock.resolver.ts`; move `MAX_BULK_ITEMS` from `itemBulk.resolver.ts` to a small lib (`lib/bulkLimits.ts`) so both import it |
| Order of checks | `requireAuth`; `requireLocationRole(ctx, locationId, 'participant')`; count 1 to `MAX_BULK_ITEMS` (`BAD_USER_INPUT`, `reason: BULK_LIMIT`); `requireLocationItems(ctx, locationId, itemIds)`; then ONE `updateMany` with `where: { locationId, itemId: { in } }`, then `findMany` with the same `where` |
| Test first | new `apps/server/src/resolvers/itemStock-markChecked.resolver.test.ts`, with `stockFake` + `householdFake` (a `householdWorld`): viewer → `FORBIDDEN` and no write; another household's item → `FORBIDDEN` and no write (assert the rows' values are unchanged); 0 and 201 ids → `BAD_USER_INPUT`; an item not stocked here → skipped, not created; fixture with the SAME item at another location holding an OLD value → keeps it |
| Mutation | drop `requireLocationRole` → viewer test red; drop `locationId` from the `where` → the other-location row changes, red |
| As built | Both mutations went red (viewer: `expected undefined to be 'FORBIDDEN'`; no `locationId`: 4 tests red, the GARAGE row read `2026-12-…` instead of `2026-01-01`). Two more went red: the `updateMany` moved above `requireLocationItems` (the other-household test), and the limit off by one (`> MAX_BULK_ITEMS + 1`: the 201 ids test). `BULK_LIMIT` moved to `lib/bulkLimits.ts` too, not only `MAX_BULK_ITEMS`. The test file needs no `stockFake` + `householdFake` pair: `householdWorld` holds both, plus `ownedRowFake` for `Item`. **The plan missed the PR 1b guard:** `lastCheckedWriters.guard.test.ts` failed on the new `updateMany` until `itemStock.resolver.ts › markStockChecked #1` was added to `setsTheCheck`. The `findMany` answers in `itemId` order. The live-guard entry went into this task's commit, so each commit stays green. A cloud E2E spec, `stock-checked-api.spec.ts`, runs it on real SQL (no spec reached it otherwise); with `locationId` dropped from the `where` it went red (`Expected length: 1, Received length: 2`) |

**Task 1c.2 — its live event** ✅ done

| | |
|---|---|
| Files | `itemStock.resolver.ts`: after the write, `if (count > 0) await publishChange(ctx, ['STOCK'], [{ locationId }])`. `live-publish.guard.test.ts`: `markStockChecked: { kinds: ['STOCK'] }` in `publishes` |
| Test first | `stock-live-publish.resolver.test.ts`: one `STOCK` event for the location after a mark; none when no row matched |
| Mutation | remove the publish → red; remove `count > 0` → the "none" test red |
| As built | Red first with no publish (`expected [] to deeply equal [ { kind: 'STOCK', … } ]`). `count >= 0` instead of `count > 0`: "publishes nothing when no row matched" went red. Two more tests: the event carries the LOCATION's household (`LOC_SECOND` → `hh_second`), and a refused viewer publishes nothing |

**Task 1c.3 — `Household.stockFreshDays` and `setStockFreshDays`** ✅ done

| | |
|---|---|
| Files | `schema.prisma` (`stockFreshDays Int @default(1)`); migration `<timestamp>_add_household_stock_fresh_days` (one `ALTER TABLE … ADD COLUMN "stockFreshDays" INTEGER NOT NULL DEFAULT 1`, the "NOT NULL with a constant default" case); `schema/household.graphql` (`stockFreshDays: Int!` on `Household`, the mutation); `resolvers/household.resolver.ts` (copy `renameHousehold`: `requireHousehold`, transaction with `lockHouseholdOrForbid(tx, id)` FIRST, `requireHouseholdRole(ctx, id, 'manager', tx)`, check 1 ≤ days ≤ 365 and an integer, update; same value → no write; after the commit `publishHouseholdChange(ctx, ['CATALOG'], id)`); `householdAnswer` returns the field; the `household` query selects it |
| Fakes | `householdFake` rows must carry `stockFreshDays` (the fake applies no default); add it to every household the fake or `householdRows.ts` builds, and to the fake's known columns |
| Test first | `household.resolver.test.ts`: member → `FORBIDDEN`; manager → saved; 0, 366, 1.5 → `BAD_USER_INPUT`; same value → no write and no event; `household` answers the value. `live-publish.guard.test.ts`: `setStockFreshDays: { kinds: ['CATALOG'] }` |
| Mutation | role `'member'` → the member test goes red; drop the integer check → 1.5 goes red |
| Then | `verify-migration.ts`: the column exists, existing households read `1`. `pnpm --filter server e2e:db:migrate` |
| As built | Migration `20261208000000_add_household_stock_fresh_days`, in the `last` group of `scripts/migrationDeploys.ts` (18 entries); its SQL matches `prisma migrate diff` from the old schema. **"Drop the integer check → 1.5 goes red" cannot work:** `days: Int!` refuses `1.5` with `BAD_USER_INPUT` before any resolver runs, so the resolver has no integer check (it would be dead code) and the 1.5 test passed before the resolver existed. The range check carries `reason: STOCK_FRESH_DAYS_RANGE`; the range and default are `STOCK_FRESH_DAYS_MIN/MAX/DEFAULT` in `@p1i/types` (for PR 4d). Mutations, each red: role `'member'` (2 member tests); `>=` on the max (the 365 test); the same-value branch removed (`update` was called once); `stockFreshDays` dropped from the `household` query's `select` (2 tests); the explicit write in `createHouseholdFor` removed (first sign-in). **The plan missed four things.** (1) `householdFake` IGNORED `select` on `Household`, so "the `household` query selects it" could not be tested; it now applies `select` (relation keys throw), with 4 tests of its own. (2) `householdAnswer` was already called by SIX resolvers (`household`, `renameHousehold`, `setActiveHousehold`, `createHousehold`, `joinHousehold`, `acceptOwnershipOffer`), and all of them answer `Household!`; it now requires `stockFreshDays`, so each selects it. (3) `createHouseholdFor` (first sign-in, `createHousehold`) must write `stockFreshDays: 1` itself, as the fake applies no default. (4) 16 test files build `Household` rows by hand; `tsc` named them, and each got `stockFreshDays: 1`. "Same value → no write" cannot be read from `updatedAt`: `lockHouseholdOrForbid` writes `updatedAt`. The test spies on `household.update`. In `verify-migration.ts`, four `Household` reads that run BEFORE the last deploy got a `select` (the P2022 trap of `apps/server/prisma/CLAUDE.md`). The subagent did not run `verify:migration` (it wipes the test database). The main session ran it on 2026-12-07 with the owner's consent: "Migration verified.", 372 lines `ok`; the mutation `DEFAULT 2` went red (`defaults to 1 (read: 2)`); a clean run after it left the test database migrated. `e2e:db:migrate` was run (local E2E database only) |

**Gate.** E2E by path: `live-pantry` (`cloud`), `settings-global-pages` (`local`, `cloud`).
As built: also `item-stock-input` (`local`, `cloud`), `household-invites`, `household-ownership`,
`household-switch` (`cloud`: their resolvers now select `stockFreshDays`), and the new
cloud-only `stock-checked-api.spec.ts` (neither mutation has a UI, so no other spec reaches
them on real SQL).

**Docs (1c):** root `CLAUDE.md` *Live updates* needs no line (the guard list is the record).
`apps/web/src/routes/settings/CLAUDE.md` is NOT touched yet (no UI).
As built: three docs did change. `apps/server/prisma/CLAUDE.md` (18 entries, the new
migration under the constant-default case and the four pre-deploy `Household` reads);
`docs/global/permissions/2026-12-06-live-updates-as-built.md` (the guard count moved from
86 / 79 / 7 to 88 / 81 / 7, and the two kinds rows); `e2e/CLAUDE.md` (the cloud list is 57
files; it said 53, already stale at 56 on `develop`).

---

### PR 2a — access tokens (`feature/mcp-2a-access-tokens`)

**Task 2a.1 — model and migration** ✅ done

| | |
|---|---|
| Files | `schema.prisma`: `model AccessToken` exactly as design 9.1 (with `householdId`, relations to `User` and `Household`, both `onDelete: Cascade`), plus the back-relations on `User` and `Household`; migration `<timestamp>_add_access_tokens` |
| Test first | `verify-migration.ts`: the table, the unique index on `tokenHash`, both foreign keys cascade (delete a household → its tokens go) |
| Then | `pnpm --filter server e2e:db:migrate` |
| As built | Migration `20261209000000_add_access_tokens`, in the `last` group of `scripts/migrationDeploys.ts` (19 entries). Its SQL is the output of `prisma migrate diff` from the old schema; no database was touched to make it. `assertAccessTokens` runs last after the deploy: 10 columns, exactly two `CASCADE` foreign keys, the UNIQUE `AccessToken_tokenHash_key` and the two plain indexes, `23505` on a taken hash, `23503` for an unknown household and an unknown person, a new row's defaults, and both cascades. The main session ran it on 2026-12-07 with the owner's consent (branch tip `add99799`): "Migration verified.", 394 lines `ok`. Mutation `ON DELETE RESTRICT` on the household key went red (`read: householdId->Household RESTRICT, userId->User CASCADE`); mutation "unique index on `tokenHash` deleted" went red (`read: missing`). A clean run after them left the test database migrated. `e2e:db:migrate` applied it to the local E2E database (real Postgres). **The plan missed the purge guard:** `purge-coverage.test.ts` failed on the new schema model (3 tests) until `/e2e/cleanup` deleted `"AccessToken"` too (a 23rd delete and key `accessTokens`, in `e2eCleanupSql.ts`, `e2eCleanup.ts`, `e2e/helpers/cloudTeardown.ts`, `e2eCleanup.test.ts`) and `deleteHouseholdData` listed it in `kept` (a clear keeps the household, so a token stays valid). `cleanup-endpoint.spec.ts` asserts every count is at least 1, so it now seeds a token with the real `createAccessToken` (task 2a.4's commit) |

**Task 2a.2 — `lib/accessTokens.ts` (pure parts)** ✅ done

| | |
|---|---|
| Functions | `newPlainToken()` → `p1i_pat_` + `randomBytes(32).toString('base64url')`; `hashToken(plain)` → hex SHA-256; `lastFourOf(plain)`; `expiresAtFor(expiry, now)` (`DAYS_30`, `DAYS_90`, `YEAR_1`, `NEVER` → null); `looksLikeToken(header)` (the shape check of design 9.4 step 1) |
| Test first | `lib/accessTokens.test.ts`: the prefix and length (51 characters); two calls differ; the hash of a known string equals a known hex; `YEAR_1` from `2026-12-06` is `2027-12-06`; `NEVER` → null; `looksLikeToken` refuses `Bearer abc`, a JWT, a token with a missing prefix |
| Mutation | drop the prefix from `looksLikeToken` → the JWT case goes red |
| As built | **The JWT case cannot catch the prefix mutation:** a JWT holds `.`, which is not base64url, so it is refused with or without the prefix. The mutation `^Bearer [A-Za-z0-9_-]{51}$` turned the "prefix missing" case red (`Bearer ` + 51 × `A`). A second mutation, hashing only the random part, turned the two hash tests red. `looksLikeToken` returns a boolean; PR 2b slices off `Bearer ` itself. `ACCESS_TOKEN_PREFIX` and `ACCESS_TOKEN_LENGTH` (51) are exported |

**Task 2a.3 — a fake for the new model** ✅ done

| | |
|---|---|
| Files | `apps/server/src/test/accessTokenFake.ts`, built the way `ownedRowFake` is: applies `where` key by key, throws `UnknownWhereKeyError` on a key it does not model, raises `P2002` on a taken `tokenHash`, returns COPIES. Plug it into `householdWorld` so the household cascade deletes tokens. `householdFake` must not throw on the new relation (root `CLAUDE.md`: a world that extends with a model puts rows in `world.contents`) |
| Test first | `accessTokenFake.test.ts`: the P2002, the unknown-key throw, the copy |
| As built | Built like `locationPreferenceFake` (the newest fake), not `ownedRowFake`. Methods: `create`, `findUnique` (`id` or `tokenHash`), `findMany` (`where`, `select`, `orderBy` on `createdAt`/`id`), `updateMany`. It also models both foreign keys (P2003), the NOT NULL columns, Date-only time columns, and refuses an unknown column (so a stored plain token would throw). `householdWorld` passes `users.readableRows()`, not `users.state.rows`: a member row implies a `User` row that the store does not hold (`rowForEveryMember`), and the first try failed with P2003 on `userId`. The world registers the store for rollback and models the `Household` cascade in `deleteHouseholds`; `householdFake` needed no change (the join's `where` never names tokens). Mutations, each red: the `tokenHash` P2002 check removed; `checkWhere` removed from `findMany` (2 tests); `select`-less reads return the stored row; the world's cascade line removed (2 tests); the store left out of the rollback list |

**Task 2a.4 — the GraphQL fields** ✅ done

| | |
|---|---|
| Files | new `schema/accessToken.graphql` (design 9.2), register it in `schema/index.ts`; new `resolvers/accessToken.resolver.ts`; `lib/accessTokens.ts` gets `requireOwnAccessToken(ctx, id)` with the comment of design 9.2 (why `row.userId === ctx.userId` IS the rule here) |
| Rules | `createAccessToken(name, expiry, householdId)`: `requireAuth`; trim name 1–60 (`BAD_USER_INPUT`); `requireHouseholdRole(ctx, householdId, 'member')` (an unknown id or another household → `FORBIDDEN`); at most 20 open tokens (`BAD_USER_INPUT`, `reason: TOKEN_LIMIT`); store hash, `lastFour`, `expiresAt`; return `plainToken` once. `myAccessTokens`: the caller's rows, newest first, each with `household { id name }` and `hasAccess` (a member row exists). `revokeAccessToken(id)`: `requireOwnAccessToken`, set `revokedAt` once |
| Test first | `accessToken.resolver.test.ts`: create in the person's OTHER household (not the active one) → works and stores that `householdId`; a household they are not in → `FORBIDDEN`; the stored row holds no plain token (no field contains `p1i_pat_`); the 21st open token → refused; revoke by another person → `FORBIDDEN`; revoke twice → same `revokedAt`; after leaving the household, `hasAccess: false` |
| Live guard | `createAccessToken`, `revokeAccessToken` in `publishesNothing` with the reason "a person's own tokens; no other tab shows them" |
| Mutation | use `requireHousehold(ctx)` instead of the argument → the other-household test goes red; drop `requireHouseholdRole` → the stranger test goes red |
| As built | Both mutations went red (`expected 'hh_a' to be 'hh_b'`; `expected undefined to be 'FORBIDDEN'`). Six more, each red: `requireOwnAccessToken` without the `userId` compare; the revoke's `updateMany` without `revokedAt: null` (the second revoke moved the time by an hour); the limit `>` instead of `>=` (2 tests); expired tokens counted as open; `hasAccess` always `true` (2 tests); `myAccessTokens` calling `requireHousehold` (`ensureHousehold` was called for a person in no household). The name check is `BAD_USER_INPUT` with `reason: TOKEN_NAME` (the design names no reason) and counts characters, not UTF-16 units. "Open" is "not revoked and not expired", counted in JS after one read of the person's not-revoked rows, so the fake needs no `OR`; two creates at the same moment could both pass at 20 (a soft limit). The limits are `ACCESS_TOKEN_NAME_MAX` and `ACCESS_TOKENS_OPEN_MAX` in `@p1i/types`, for the form of PR 3b. A test spies on `console.*` and checks the plain token is never logged. Live guard: 90 fields, 81 / 9. A cloud spec, `access-tokens-api.spec.ts`, runs the three fields on real SQL (no spec reached them otherwise) |

**Task 2a.5 — the webhook revokes a deleted person's tokens** ✅ done

| | |
|---|---|
| Files | `lib/clerkWebhook.ts`, the `user.deleted` branch: in the same transaction, `accessToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } })` |
| Test first | `clerkWebhook.test.ts`: after `user.deleted`, both open tokens are revoked; an already revoked one keeps its old `revokedAt` |
| Mutation | drop the `revokedAt: null` filter → the old value changes, red |
| As built | Red as planned, in `clerkWebhook.test.ts` and on real SQL in `access-tokens-api.spec.ts` (`Expected: "…25.374Z", Received: "…25.382Z"`). The revoke runs after the `deletedAt` write and before the hand-over. A second test checks that a failed hand-over rolls the revoke back. **Trap:** that test cannot tell `tx.accessToken` from the global `prisma.accessToken`: `runInTransaction` restores every store, whatever client wrote it. The mutation "use `prisma` instead of `tx`" stayed green |

**Task 2a.6 — `emptyHouseholdWhere` comment** ✅ done

`lib/invite.ts`: add `AccessToken` to the comment of models left out on purpose, with the
reason of design 9.1. Test: `invite.test.ts` — a household holding only a token is still
"empty" (it would be deleted on a join). This is a negative control: it pins the decision;
it does not go red on a mutation unless someone adds tokens to the `where`.

As built: the test is in `invite-join.resolver.test.ts` ("an access token does not keep
it, and goes with it"), next to the offer and preference cases, not in `invite.test.ts`
(that file tests the pure helpers only, and the join needs the world). Adding
`accessTokens: { none: {} }` to the `where` turned every join test red, because
`householdFake` throws on the key it does not model.

**Gate.** E2E: `cloud-user-row` (`cloud`), `household-switch` (`cloud`).
As built: also `cleanup-endpoint` (`cloud`: it seeds a token now) and the new cloud-only
`access-tokens-api.spec.ts` (no UI reaches the token fields yet).

**Docs (2a):** root `CLAUDE.md` *Authorization*: one line next to `emptyHouseholdWhere`
naming `AccessToken` as left out on purpose; `docs/global/permissions/2026-12-06-households-as-built.md`
is not changed (tokens are not a households phase).
As built: also `apps/server/prisma/CLAUDE.md` (19 entries, the new migration, "not run
yet"); `docs/global/permissions/2026-12-06-live-updates-as-built.md` (90 / 81 / 9);
`e2e/CLAUDE.md` (the cloud list is 58 of 62 files; the cleanup route has 23 keys).

---

### PR 2b — the MCP endpoint (`feature/mcp-2b-mcp-endpoint`)

**Task 2b.1 — the packages** ✅ done

| | |
|---|---|
| Files | `apps/server/package.json`: `@modelcontextprotocol/server` `2.4.0`, `@modelcontextprotocol/node` `2.1.2`, `zod` `^4.2.0` (exact versions for the two MCP packages, design section 12) |
| Check | `pnpm install`; then the root `pnpm build` — it runs the esbuild bundle and `scripts/check-start.mjs`. The new packages are ESM; if the bundle or the start check fails, stop and report. The PR text names the packages, versions and design 9.6 (library rule 4) |
| As built | All three versions exist (checked 2026-12-07 with `pnpm view`); the two MCP packages are from 2026-10-23, `zod` resolves to 4.3.6 (2026-01-22). Installed with `--config.minimum-release-age=20160`, so the transitive `hono` 4.13.20 and `@hono/node-server` 2.1.11 are at least two weeks old too (a plain install would take `hono` 4.13.23, 11 days old). `pnpm add` wrote `zod: ^4.3.6`; it was set back to `^4.2.0` by hand. The packages stay external in the esbuild bundle (every `package.json` dependency is external), and the start check passed. Since task 2b.7 the start check also POSTs `/mcp` with no token, so it proves the bundle LOADS the SDK (a bundle that only builds proves nothing, because external packages load at run time) |

**Task 2b.2 — `runQuery`** ✅ done

| | |
|---|---|
| Files | `apps/server/src/lib/mcp/runQuery.ts`: parse/accept a `DocumentNode`, refuse with an `Error('runQuery: only query operations')` when any operation is not `query`; `execute({ schema, document, variableValues, contextValue: ctx })` with the schema from `createExecutableSchema()` (built once at module scope); throw the first `GraphQLError` as is |
| Test first | `lib/mcp/runQuery.test.ts`: a `mutation` document → throws before any resolver runs (use a schema stub whose mutation resolver records a call: zero calls); a `query` → returns `data` |
| Mutation | remove the operation check → red |
| As built | Red as planned (3 tests: the mutation, the query + mutation, the subscription document). `runQuery` also VALIDATES the document (`execute` alone does not). **Trap:** under Vitest `import { execute } from 'graphql'` is the ESM build, the schema from `@graphql-tools/schema` is the CommonJS build, and graphql-js refuses it ("from another module or realm"). `execute` and `validate` come through `createRequire`; in production Node loads the CommonJS build either way. The schema is built on the first call, not at module scope (`index.ts` builds its own copy) |

**Task 2b.3 — the token check (`lib/mcpAuth.ts`)** ✅ done

| | |
|---|---|
| What | design 9.4 *Authentication*, steps 1–5. One `findUnique` by `tokenHash` with `include: { user: { select: { deletedAt: true } } }`, then one `householdMember.findUnique` for `(token.householdId, userId)`. Every refusal: `401`, `WWW-Authenticate: Bearer`, the same JSON body. `lastUsedAt` written at most once per 10 minutes |
| **Trap (`requireBearerAuth`)** | do NOT use the SDK's `requireBearerAuth`: it answers `401 invalid_token` when the verified `AuthInfo` has no `expiresAt`, so every "never expires" token would be refused. Write the middleware yourself and pass `authInfo` to the handler |
| Test first | `lib/mcpAuth.test.ts` with `accessTokenFake`, `userFake`, `householdFake`: missing header, wrong shape, unknown hash, revoked, expired (`expiresAt` = now), deleted user, not a member any more → each `401` with the same body; a NEVER token (`expiresAt: null`) → accepted; `lastUsedAt` written on the first call, not on a second call 1 minute later, again after 11 minutes |
| Mutation | skip each check in turn → its case goes red; compare `expiresAt < now` instead of `<=` → the "= now" case goes red |
| As built | All red: revoked, expired, `<` for `<=`, deleted user, membership, unknown, shape, `lastUsedAt` always written, and "log the header" (the log test). The membership check is `requireHouseholdRole(…, 'member')`, not a new `householdMember` query (root `CLAUDE.md`: no new membership query). **The plan missed the fake:** `accessTokenFake` refused `include`; it now models exactly `include: { user: { select: { deletedAt: true } } }`, read at call time (2 new fake tests). `lastUsedAt` is written with `updateMany({ where: { id } })`, so the fake needed no `update`. The process-wide failed-check limit (task 2b.7) lives in `lib/mcp/rateLimit.ts` and `mcpAuth` asks it first; it came in this commit because `mcpAuth` imports it. The `req.auth.token` field of the SDK's `AuthInfo` holds the token ID, never the secret |

**Task 2b.4 — the context pin** ✅ done

| | |
|---|---|
| Files | `lib/mcp/context.ts`: `mcpContext({ userId, householdId })` returns `{ userId, language: 'en', requestCache: { householdId: Promise.resolve(householdId) } }` |
| Test first | `lib/mcp/context.test.ts`, with a `householdWorld` where the person is in households A and B and `activeHouseholdId` = B: `runQuery(ctx(A), locations)` lists A's locations only. **Fixture:** both households hold a location with the SAME name, so "reads A" and "reads the active one" give different ids |
| Mutation | build the context without the pin → it reads B, red |
| As built | Red as planned (`expected [ { id: 'loc_b_home' } ] to deeply equal [ { id: 'loc_a_home' } ]`), and red on real SQL in `mcp-shopping-api.spec.ts` test 3. The test has a control: with no pin the person reads B. `lib/mcp/documents.ts` came in this commit (the test runs `LOCATIONS`) |

**Task 2b.5 — the four tools (`lib/mcp/tools/*.ts`, `lib/mcp/documents.ts`)** ✅ done

Each tool: `zod/v4` input schema, one or more `runQuery` calls with documents from
`documents.ts`, a pure shaping function (tested on its own), and the answer as JSON text plus
`structuredContent`. Shared: `allowedLocations(locations)` (rows with `myRole`),
`defaultLocation(allowed)` (design M10), `namesMap(pairs)`, `unitNames(item)`.

| Tool | Documents (existing root fields) | Tests first (`lib/mcp/tools/<tool>.test.ts`) | Mutation |
|---|---|---|---|
| `list_locations` | `household { id name }`, `locations { id name myRole lastVisitedAt }` | a location with `myRole: null` is not listed; `defaultLocationId` = newest `lastVisitedAt` among listed rows, and a NEWER visit on a no-role row is ignored | drop the role filter → red |
| `list_vendors` | `vendors { id names { lang value } }` | the map has both languages; a vendor with only `tw` | — |
| `get_carts` | `allCarts`, `allCartItems`, `items`, `vendors` | only the location's carts (`parseCartId`); `quantity 0` rows left out (`isBeingBought`); `vendorId` filter; the "No vendor" cart as `vendor: null`; a `locationId` without a role → tool error "This token cannot read that location." | read carts by `id.startsWith` → a fixture vendor id containing `:` goes red |
| `get_shopping_needs` | `itemStocks(locationId)`, `items`, `vendors`, `allCarts`, `allCartItems`, `household { stockFreshDays }` (add the field to the `household` selection) | the design 9.5 rules: an item low only at ANOTHER location is not listed (fixture stocked only elsewhere); inactive here not listed; 0 on hand with refill 0 not listed; with `vendorId`: three groups, an item sold only at another vendor left out, a cart row that is not low is in `inThisCart` with `status: "ok"`; `fresh` flips at exactly `freshWithinHours`; default `freshWithinHours` = `stockFreshDays × 24` | use `packed + unpacked` → a measurement fixture goes red; drop the vendor rule → red |

Errors: `FORBIDDEN`, `NO_HOUSEHOLD`, `BAD_USER_INPUT` → `isError: true` with a short message;
anything else → "Internal error", logged by code only.

As built: the tools live in `lib/mcp/tools/`, the shared rules in `lib/mcp/shared.ts`, the
tool registration, error answers and the log line in `lib/mcp/server.ts`, and the handler in
`lib/mcp/handler.ts` (task 2b.7's file, here because `server.test.ts` calls the tools
through it). Every planned mutation went red: role filter dropped (2 tests), carts by
`startsWith` (2; the fixture has `loc_1` and `loc_10` and a vendor `v:colon`), "packed +
unpacked" for a gram item (1), vendor rule dropped (1). Five more, each red: `isBeingBought`
dropped, `inCart` over every location, an own status rule instead of `shoppingNeedOf`, the
default freshness ignoring `stockFreshDays`, the default location ignoring visits; and in
`server.ts`: the raw error message instead of "Internal error", `readOnlyHint: false`, the
answer logged, the factory without the caller check. Decisions the plan left open: an unknown
`vendorId` is a tool error; a cart row of an item not stocked here is in `inThisCart` with
`onHand: 0`; `freshWithinHours` is a whole number. The tests of the protocol (`server.test.ts`)
found that **every 2025-era request is answered as SSE**, even with `responseMode: 'json'`
(that option shapes only 2026-07-28 traffic); `src/test/mcpRpc.ts` reads both shapes.

**Task 2b.6 — the read-only proof** ✅ done

| | |
|---|---|
| Test first | `lib/mcp/readOnly.test.ts`: (1) every document exported by `documents.ts` parses to `operation: 'query'`; (2) each of the four tools runs once against a Prisma proxy whose write methods (`create`, `createMany`, `update`, `updateMany`, `upsert`, `delete`, `deleteMany`, `$executeRaw`, `$executeRawUnsafe`) throw |
| **Trap (`ensureHousehold`)** | the fixture person must already have `householdSetupAt` set and a membership. Otherwise `requireHousehold` → `ensureHousehold` runs a first sign-in and WRITES (creates a household), and the proxy throws for a reason that has nothing to do with the tools. (With the pin of 2b.4 `ensureHousehold` is not even reached, but the fixture must not depend on that) |
| Mutation | add a `mutation` document to `documents.ts` → (1) red; add a `prisma.itemStock.update` call to a tool → (2) red |
| As built | Both red, plus a third: a `locationPreference.updateMany` in `list_locations` → its case red. The tools run through the SDK handler (`createMcpWebHandler().fetch`), not as plain functions, so the test covers the real path. The proxy also throws on `createManyAndReturn`, `updateManyAndReturn` and `$transaction`. **Trap (fakes apply no default):** the stock row needs `isActive: true` by hand, or `ItemStock.isActive` (non-null) fails the query and the tool answers "Internal error" for a reason that is not a write |

**Task 2b.7 — the route, rate limit and logging** ✅ done

| | |
|---|---|
| Files | `apps/server/src/lib/mcp/handler.ts` (`createMcpHandler(factory, { responseMode: 'json' })`, `toNodeHandler`); `lib/mcp/rateLimit.ts` (fixed windows: 60 calls per token per minute; 30 failed auths per minute process-wide → `429` with `Retry-After`); `index.ts`: `app.all('/mcp', express.json({ limit: '100kb' }), mcpAuth, rateLimit, (req, res) => void node(req, res, req.body))`, placed right after the Clerk webhook line, ABOVE `app.use(express.json(...))` and `clerkMiddleware()` |
| Test first | `webhookRouteOrder.test.ts`: `/mcp` is registered before `clerkMiddleware` and outside `if (E2E_TEST_MODE)`; `lib/mcp/rateLimit.test.ts`: the 61st call in a minute → `429`, the next minute → ok; a logging test: a refused and an accepted call log no line containing `p1i_pat_` (spy on `console.log` / `console.error`) |
| Also | a `/graphql` request with a valid token as `Authorization: Bearer` → `UNAUTHENTICATED` (negative control; name it as one) |
| Mutation | move the route below `clerkMiddleware` → the order test goes red; log `req.headers.authorization` → the log test goes red |
| As built | Red: route below `clerkMiddleware`; `mcpAuth` dropped from the route; the log of the header (in `mcpAuth.test.ts`, task 2b.3); per-token limit + 1; a window that never ends; failed checks never blocking (2 tests). `rateLimit` answers `401` when no caller is on the request (a closed door if the route ever loses `mcpAuth`). The start check (`scripts/check-start.mjs`) now POSTs `/mcp` with no token and needs `mcpAuth`'s own `401` body; with `mcpAuth` dropped from the route it failed. The `/graphql` negative control is in `graphqlContext.test.ts` (no user, `requireAuth` throws `UNAUTHENTICATED`). **It cannot be shown on the E2E server:** that server mounts no `clerkMiddleware`, so a request without `x-e2e-user-id` fails at context creation, not with `UNAUTHENTICATED`; the spec checks "reads nothing" instead. The log line of a tool call is `mcp tool=<name> token=<id> user=<id> ms=<n> result=<ok or code>` |

**Task 2b.8 — cloud E2E: `e2e/tests/mcp-shopping-api.spec.ts`** ✅ done

| | |
|---|---|
| Files | the spec; add `'**/mcp-shopping-api.spec.ts'` to `CLOUD_SPECS` in `e2e/playwright.config.ts`; a small helper `e2e/helpers/mcpClient.ts` (POST JSON-RPC to `${CLOUD_SERVER_URL}/mcp` with `Accept: application/json, text/event-stream`) |
| Setup | `cleanupCloudData` in `beforeEach` with every user (root `CLAUDE.md`); seed through `makeGql` (items, a vendor, a cart row); create a token with `makeGql(request, user)` → `createAccessToken` |
| Tests | `initialize`; `tools/list` → four tools; each tool once on seeded data; a second person who is a location `viewer` (`addHouseholdMember` BEFORE any request) sees only their location; a person in two households: the token made in A keeps reading A after the person switches to B (`setActiveHousehold` through `makeGql`); a revoked token → `401`; the `vendorId` groups |
| Run | `pnpm test:e2e e2e/tests/mcp-shopping-api.spec.ts --project=cloud` (and `--list` first) |
| As built | 4 tests (the vendor groups are inside test 1). Also in `local`'s `testIgnore`. The person in two households is made with `createInvite` + `joinHousehold` (`addHouseholdMember` refuses a person who already has a household); PAT's own household is seeded with an item first, or the join deletes it. Mutation: the context without the pin → test 3 red on real SQL. CLOUD_SPECS is 59 of 63 files |

**Gate.** E2E: `mcp-shopping-api` (`cloud`), `cleanup-endpoint` (`cloud`, the route order).
As built: both green (see the PR text for the numbers). No migration in this PR.

**Docs (2b):** root `CLAUDE.md`: a new section *MCP (cloud)* (the route above
`clerkMiddleware`, tokens never on `/graphql`, `runQuery` only runs queries, the household pin,
the rate limit is per process — next to the live bus warning); `e2e/CLAUDE.md` if the spec
needs a new hazard note; the `CLOUD_SPECS` count in any doc that quotes it (count, do not
quote).
As built: the root `CLAUDE.md` section is short and links the new
`2026-12-07-mcp-endpoint-as-built.md`; `e2e/CLAUDE.md` got the count (59 of 63) and a hazard
note (SSE answers; the process-wide failed-check limit). The live guard counts did not change:
this PR adds no `Mutation` field.

---

### Release 1 steps

1. Release PR `develop` → `main` (merge commit, no `--delete-branch`). Before it:
   `pnpm test:e2e:all` on the release branch (the release gate).
2. After the merge: check that Railway started a deploy of the merge commit, that the build
   log shows `prisma migrate deploy` applied the three migrations (`last_checked_at`,
   `household_stock_fresh_days`, `access_tokens`), and that the esbuild start check passed.
   Wait until the deployment is **active**.
3. Smoke test on production: **moved to after release 2** (owner decision 2026-12-07). It
   runs through the token UI of PR 3b, not through a hand-made GraphQL call. See
   *Release 2 steps*, step 3.
4. Fast-forward `develop` if nothing merged since (`git push origin origin/main:develop`).

Only then start release 2.

**Status (2026-12-07):** release 1 is deployed (release PR #543, merge `fbf50a6f`).

| Step | Result |
|---|---|
| 1. Release gate | `pnpm gate --base origin/main` on `c082a830`: all 7 steps passed. E2E: local 326, cloud 368, cloud-neon 48, pwa 93 passed, no failure |
| 2. Railway | the GitHub deployment of `fbf50a6f` reports `success` (Cloudflare too). The three migrations were applied by hand to the database in `apps/server/.env` BEFORE the release (owner OK, 2026-12-07), so if that is the production database, the build log says "No pending migrations". The build log was not read |
| 3. Smoke test | NOT done. Moved to after release 2, through the token UI (owner decision 2026-12-07; *Release 2 steps*, step 3) |
| 4. Fast-forward | done: `develop` = `main` = `fbf50a6f` |

---

## Release 2 — web: Account / Preferences and the token UI

### PR 3a — split "Preferences" (`feature/mcp-3a-account-preferences`)

**Status (2026-12-07):** built on the branch `feature/mcp-3a-account-preferences`, not merged
yet. Tasks 3a.1 to 3a.4 are done. Differences from the text below: the account card's title
changed from "Account" to "Account details" / 「帳號資料」 (`settings.account.details.title`),
so it no longer repeats the panel's label; the ⚙ icon is `Settings2` (`SlidersHorizontal` is
already the General card's icon); `Sidebar.cloud.test.tsx` had no `capitalize` test for the
👤 button to move (its test is about the 🏠 link), so a new one was added for the Account
button; `SettingsPage.openUserSidebar` became `openAccountSidebar` and
`openPreferencesSidebar`, which also changed `catalog-names.spec.ts` and
`household-switch.spec.ts`.

**Task 3a.1 — the two panels** ✅ done

| | |
|---|---|
| Files | `components/settings/UserSettingsPanel/` → `components/settings/AccountPanel/` (`AccountPanel.tsx`: account card for `clerk` / `e2e`, then `DataModeCard`; `AccountLabel`) and `components/settings/PreferencesPanel/` (`ThemeCard`, `LanguageCard`). Keep the `useUserSource` split: `useUser()` only inside `…WithUser`. i18n: `settings.account.title` ("Account" / 「帳號」); move `settings.user.account.*` to `settings.account.details.*` |
| Test first | `AccountPanel.test.tsx`: local → only the data mode card; cloud E2E → account card + data mode; `PreferencesPanel.test.tsx`: theme and language only, no data mode. Stories with a smoke test each (`.stories.test.tsx`) |
| Mutation | render `DataModeCard` in `PreferencesPanel` → its "no data mode" test red |

**Task 3a.2 — the sidebar** ✅ done

| | |
|---|---|
| Files | `components/global/Sidebar/Sidebar.tsx` (two buttons in the bottom block; `userView: 'account' \| 'preferences' \| null`; any pathname change closes it); `UserSidebar.tsx` (prop `view`, heading `AccountLabel` or "Preferences", the matching panel `compact`) |
| Test first | `Sidebar.test.tsx` / `Sidebar.cloud.test.tsx`: each button opens its own view; Back returns focus to the button that opened it; the Account label is the Clerk name in real cloud mode (existing `capitalize` test of `Sidebar.cloud.test.tsx` moves to the Account button) |
| Mutation | open the Account view from both buttons → red |

**Task 3a.3 — the mobile accordion** ✅ done

`routes/settings/index.tsx`: items `household`, `account`, `preferences`, all open by default.
Test (`routes/settings/index.test.tsx`): three triggers, all open; the account trigger shows
`AccountLabel`. Mutation: drop `preferences` from `defaultValue` → red. Update
`index.stories.tsx`.

**Task 3a.4 — E2E names** ✅ done

`e2e/pages/SettingsPage.ts`, `e2e/tests/a11y.spec.ts` (two places press "Preferences"; scan
both the Account and the Preferences view, light and dark), `e2e/tests/settings-global-pages.spec.ts`.

**Gate.** E2E: `a11y` (`local`), `settings-global-pages` (`local`, `cloud`),
`settings/data-mode-migration` (`local`, `cloud`).

**Docs (3a):** `apps/web/src/components/CLAUDE.md` (the 👤 text, `UserSettingsPanel` →
the two panels), `apps/web/src/routes/settings/CLAUDE.md` (the accordion has three items),
the design guide if a page there shows the user sidebar (`apps/design/src/content/docs/`,
search for "Preferences").

---

### PR 3b — the token UI (`feature/mcp-3b-token-ui`)

**Status (2026-12-07):** built on the branch `feature/mcp-3b-token-ui`, not merged yet. Tasks
3b.1 to 3b.4 are done. Owner decisions (2026-12-07):

1. **The setup guide is published on the design guide site**, as one MDX page:
   `apps/design/src/content/docs/guides/mcp.mdx`, at
   `https://design.player1inventory.etblue.tw/guides/mcp/` (a new **Guides** group in the
   sidebar). There is no copy in `docs/global/mcp/`: one source. The card's "How to connect"
   link opens it (`MCP_GUIDE_URL`, `apps/web/src/lib/mcpEndpoint.ts`).
2. **The production smoke test happens after release 2, through the new UI** (see *Release
   2 steps*). *Release 1 steps*, step 3, now points there.

Differences from the text below:

| The text says | What was built, and why |
|---|---|
| the cache test reads `client.extract()` | Apollo 4.1.6 writes a mutation's answer under `ROOT_MUTATION` and deletes it again in the same batch (`core/QueryInfo.js`, `keepRootFields`), so `extract()` after the write never holds the token, with or without `no-cache`. Measured: removing `no-cache` left that check green. The test now also records every `cache.write` and checks no written value holds `p1i_pat_`; that check goes red without `no-cache` |
| `QUERIES_BY_KIND` does not need `MyAccessTokens` | it is in `CATALOG`: each row shows its household NAME, and `renameHousehold` publishes `CATALOG` only (the same reason as `MyHouseholds`). The token writes still publish nothing |
| the setup guide names the server URL | the guide is public and never names the server's host. The one-time token step shows the **Server URL** (`mcpEndpointUrl()`: `VITE_GRAPHQL_HTTP_URL` with `/graphql` replaced by `/mcp`), and the guide says to copy it from there |
| — | **New token** is off when the person has 20 open tokens (`ACCESS_TOKENS_OPEN_MAX`), with a line that says why (`settings.account.tokens.limitReached`). The server refuses the 21st anyway; this says why before the person fills the form |
| the design's TW help line says 地點 | the app's word for a location is 據點 (92 uses, 0 of 地點), so the help line says 「權杖可讀取這個家庭中你有權限的所有據點。」 |
| Stories `NewTokenDialog`, `TokenShownOnce` in the card's file | they are in `NewAccessTokenDialog.stories.tsx`, with `HouseholdsLoading`. The card's file has `ManyTokens` too |

**Task 3b.1 — documents and hooks** ✅ done

| | |
|---|---|
| Files | `apollo/operations/accessTokens.graphql` (`MyAccessTokens`, `CreateAccessToken`, `RevokeAccessToken`); `hooks/useAccessTokens.ts`: `useMyAccessTokens()` (`cache-and-network`, the usual `isLoading` / `isError` pair), `useCreateAccessToken()` (**`fetchPolicy: 'no-cache'`**, so the plain token never reaches the Apollo cache that is saved to IndexedDB; then `refetchAfterWrite(client, [MyAccessTokensDocument])`), `useRevokeAccessToken()` (`refetchAfterWrite`), each with `isPending: loading \|\| isRefetching`. Cloud only. Stub the generated hooks in `src/test/setup.ts` |
| Test first | `useAccessTokens.cloud.test.tsx` with `MockedProvider` (unmock `@apollo/client/react`): after create, the Apollo cache holds no string starting `p1i_pat_` (`client.extract()`); the list is read again; a refused create rejects |
| Mutation | remove `no-cache` → the cache test goes red |
| Also | `QUERIES_BY_KIND` does not need `MyAccessTokens` (no live event); write that in its comment table |

**Task 3b.2 — `AccessTokensCard` and the two dialogs** ✅ done

| | |
|---|---|
| Files | `components/settings/AccessTokensCard/` (`AccessTokensCard.tsx`, `NewAccessTokenDialog.tsx`), rendered in `AccountPanel` for cloud only |
| Behaviour | design 9.3: rows (name + Revoke; `p1i_pat_…AbCd` · household name, as stored, no `capitalize`; expiry · last used); revoked / expired / `hasAccess: false` rows; 5 newest then "Show all"; empty state. The dialog: name, expiry (default 90 days), household select from `useMyHouseholds()` (default the `isActive` one; Create off while it loads), then the one-time token step with Copy (`lib/copyText.ts`) and a polite live region |
| Test first | `AccessTokensCard.test.tsx`: the household select defaults to the active household and sends the picked `householdId`; after Done the token text is gone and opening the dialog again does not show it; revoke asks first, then focus moves to the card heading; a `hasAccess: false` row says "No access to {household}". Stories: `Empty`, `SeveralTokens`, `RevokedAndExpired`, `NoAccess`, `Compact` (224 px), `NewTokenDialog`, `TokenShownOnce` |
| Mutation | default the select to the first household instead of `isActive` → red (fixture: the active household is the SECOND in the list) |
| i18n | `settings.account.tokens.*` in `en.json` and `tw.json` (TW texts of design 9.3); `hardcodedText.guard.test.ts` must stay green |

**Task 3b.3 — the setup guide** ✅ done (on the design guide site, owner decision 1 above)

`docs/global/mcp/YYYY-MM-DD-mcp-client-setup-guide.md`: the server URL, the
`Authorization: Bearer` header, how to add it in an MCP client (Claude Code
`claude mcp add --transport http …`, Claude Desktop, any client with Streamable HTTP), the
four tools, a sample prompt ("What should I buy at Costco?"), how to revoke. The card's
"How to connect" link points to the guide's published place (the owner picks: the design
guide site or the GitHub file).

**Task 3b.4 — cloud a11y scan** ✅ done (`account-tokens.spec.ts`, 4 tests, cloud only)

In `mcp-shopping-api.spec.ts` or a new small cloud spec `account-tokens.spec.ts` (then add it
to `CLOUD_SPECS`): open Account, scan with `e2e/helpers/axe.ts`; open the dialog and the
token step, scan with `checkDialogA11y`; light and dark. Create and revoke a token through
the UI and read the list back.

**Gate.** E2E: `account-tokens` (`cloud`), `a11y` (`local`), `settings-global-pages`.

**Docs (3b):** `apps/web/src/hooks/CLAUDE.md` (the three hooks, `no-cache` and why),
`apps/web/src/components/CLAUDE.md` (`AccessTokensCard`), `apps/web/src/i18n/CLAUDE.md` if
it lists key groups.

### Release 2 steps

1. Release PR `develop` → `main` after `pnpm test:e2e:all`. Web only; Cloudflare Pages
   deploys it. The design guide site deploys from the same merge (the setup guide).
2. Check that `https://design.player1inventory.etblue.tw/guides/mcp/` shows the guide, and
   that the card's **How to connect** link opens it.
3. **Production smoke test, through the new UI** (owner decision 2026-12-07; it replaces
   *Release 1 steps*, step 3). The owner, signed in on production:
   1. **Account** › **Access tokens** › **New token**: name "Smoke test", 30 days, Create.
   2. Copy the token and the **Server URL** from the dialog, then press Done.
   3. Call `tools/list` on `/mcp` with the token: the `curl` example of the guide, or
      `claude mcp add --transport http p1i <SERVER_URL> --header "Authorization: Bearer <TOKEN>"`
      and `claude mcp list`. Expect four tools.
   4. Revoke the token in the UI. The row says "Revoked".
   5. The same `curl` call now answers `401`.
   Never paste the token into a chat, an issue or a commit.
4. Check the Account panel with the owner's husband's account; create his token with him.

**Status (2026-12-07):** release 2 is deployed (release PR #555, merge `a320c252`).

| Step | Result |
|---|---|
| 1. Release gate | `pnpm gate --base origin/main` on `236addd0`: all 7 steps passed. E2E: local 333, cloud 377, cloud-neon 48, pwa 95 passed. The first run, on `0a2150ab`, failed 1 local test; cause and fix in #554 (`docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md`) |
| 1b. Deploys | Railway (`production`) `success`; Cloudflare Pages `player1inventory`, `player1inventory-design`, `player1inventory-storybook` `success`. The release also carried one server option change (#548, `upsertItemStock` timeout 15 s), no migration |
| 2. Guide | `https://design.player1inventory.etblue.tw/guides/mcp/` answers `200`. The card's link was not clicked on production |
| 3. Smoke test | NOT done yet: the owner does it, signed in |
| 4. Husband's token | NOT done yet |
| Fast-forward | done: `develop` = `main` = `a320c252` |

---

## Release 3 — web: the stock features

### PR 4a — data (`feature/mcp-4a-last-checked-data`)

**Task 4a.1 — Dexie v24**

| | |
|---|---|
| Files | `apps/web/src/db/index.ts`: `db.version(24)` with v23's stores and the upgrade of design 5.4 (map of newest `occurredAt` per `itemId|locationId`, then `modify` rows without a value) |
| Test first | new `apps/web/src/db/upgradeV24.test.ts`, the pattern of `upgradeV22.test.ts`: (a) two logs → the newer wins; (b) a log at ANOTHER location only → stays undefined; (c) no log → undefined; (d) a row that already has a value keeps it; (e) a fresh database opens at v24 with no rows and needs nothing from `on('populate')` |
| Mutation | key the map by `itemId` only → (b) goes red |

**Task 4a.2 — the Dexie writers**

Each in `apps/web/src/db/operations.ts`, tests in `operations.test.ts` (or a new
`operations.lastChecked.test.ts`), each "left alone" with an OLD value fixture:

| Writer | Change | Mutation |
|---|---|---|
| `createItem` | pass `lastCheckedAt: now` with the initial stock when it carries a quantity key | drop it |
| `updateItem` | add `lastCheckedAt: now` to `stockUpdate` when it has `packedQuantity` or `unpackedQuantity` (M2) | always add it → the target-only test goes red |
| `bulkUpdateItemsBatch` | add it when `writesAmounts` | add it for any stock write |
| `checkout` | add it to the `upsertItemStock` call | drop it |
| `consumeRecipesBatch` | add it to both `put` and `add` | drop it from `add` (fixture: an item with no row at the location) |
| `applyUnitSwitchBatch` | no change; test that an old value stays | add it |
| `addItemToLocation` | no change; test that a copied row has no value although the source has one | copy it |

`upsertItemStock` itself stays generic. Note: `lastCheckedAt` is not in `StockFields`, so the
`fields` parameter type must allow it: widen it to `Partial<StockFields> & { lastCheckedAt?: Date }`.

**Task 4a.3 — `markStockChecked` (local) and `useMarkStockChecked`**

| | |
|---|---|
| Files | `db/operations.ts`: `markStockChecked(locationId, itemIds)` in one transaction, only existing rows, sets `lastCheckedAt` and `updatedAt`, returns the count. `apollo/operations/itemStocks.graphql`: `MarkStockChecked` (selects `id lastCheckedAt`, so Apollo updates the normalised rows). `hooks/useItems.ts` (or `hooks/useMarkStockChecked.ts`): dual-mode; local invalidates `['items']` and `['itemStocks']` and RETURNS them from `onSuccess`; cloud uses `useRequiredCloudLocationId` for the location, then `refetchAfterWrite(stockListRefetches(location))`; `isPending: loading \|\| isRefetching` |
| Test first | `operations.test.ts`: another location's row of the same item keeps its old value; an item not stocked here gets no row. `useMarkStockChecked.cloud.test.tsx`: one request with the right ids; `PantryData` read again; add it to `refetchPending.cloud.test.tsx` |
| Mutation | drop `locationId` from the Dexie `where` → red |

**Task 4a.4 — the GraphQL documents and the cloud join**

| | |
|---|---|
| Files | select `lastCheckedAt` in `PantryData` (`itemStocks`), `ItemStocksForItem`, `AllItemStocks`; `lib/importData.ts` `deserializeItemStock` turns the string into a `Date` (like `dueDate`) — the cloud pantry join (`joinPantryData` in `hooks/useItems.ts`) already runs every row through it |
| Test first | `useItems.cloud.test.tsx`: a `PantryData` row with `lastCheckedAt: '2026-12-01T08:00:00.000Z'` gives a `PantryItem` whose `lastCheckedAt` is a `Date` with that time |
| **Trap (untyped mocks)** | grep the test files for every `PantryData` / `ItemStocksForItem` / `AllItemStocks` mock and add `lastCheckedAt: null`; the test-file type-check does not catch a missing key in an untyped mock, and Apollo writes a result missing a selected field as incomplete |
| Mutation | drop the conversion → the `Date` assertion goes red |

**Task 4a.5 — backups**

| | |
|---|---|
| Files | `lib/importData.ts`: `toItemStockInput` sends `lastCheckedAt` (ISO); new `fillLastCheckedFromLogs(stocks, logs)` used by BOTH the local and the cloud import before writing: a row without the field gets the newest `occurredAt` of the file's logs for the same (item, location). `lib/exportData.ts`: nothing for local (it copies rows); cloud reads `AllItemStocks`, which now selects the field |
| Test first | `importData.test.ts`: an old backup without the field → filled from its logs; a log at another location does not count; a newer backup keeps its value; `exportData.test.ts`: a round trip keeps the value in both modes |
| Mutation | key by `itemId` only → red |

**Gate.** E2E: `settings/import-export-local` (`local`), `settings/import-export-cloud`
(`cloud`), `settings/import-strategies` (`local`, `cloud`), `item-stock-input`, `cooking`,
`shopping` (`local`, `cloud`).

**Docs (4a):** `apps/web/src/db/CLAUDE.md` (a *v24* section; "Current version: 24"; the file
list gains `upgradeV24.test.ts`), `apps/web/src/hooks/CLAUDE.md` (`useMarkStockChecked`).

---

### PR 4b — the check flows (`feature/mcp-4b-check-flows`)

**Task 4b.1 — quick edit "Stock status checked"**

| | |
|---|---|
| Files | `hooks/useQuickUpdateSave.ts` (answer gains `markChecked(): Promise<void>`, calling `useMarkStockChecked` with `item.locationId` and `[item.id]`); `components/item/QuickUpdateDialog/QuickUpdateDialog.tsx` (when `isUntouched` and `settingsAccess.canEditLocation`: button text `pantry.quickUpdate.checked`, enabled, calls `markChecked`, closes like a save; else today's button); the four pantry views need no change (they already pass the hook's answer) |
| Test first | `QuickUpdateDialog.test.tsx`: untouched → button "Stock status checked", pressing it calls `markChecked` once and not `save`; change one number → "Update"; a viewer → today's disabled Update. `useQuickUpdateSave.test.tsx` (local, real Dexie): `markChecked` sets the row's value |
| Mutation | keep the old `disabled={… \|\| isUntouched …}` → red |
| i18n | `pantry.quickUpdate.checked`: "Stock status checked" / 「庫存狀態已確認」 |

**Task 4b.2 — Select mode "Mark as checked"**

| | |
|---|---|
| Files | `components/pantry/SelectModeBar/SelectModeBar.tsx` (`onMarkChecked`, button between Cancel and Edit, off at 0); `hooks/usePantryBulkEdit.ts` (`markChecked()`: calls the hook with the picked ids and the active location, shows the toast, ends Select mode); the four views pass it |
| Test first | `SelectModeBar.test.tsx` + story `WithMarkChecked`; `components/pantry/bulkSelect.test.tsx`: pick 2, Mark as checked → both rows get a value, the toast "2 items marked as checked.", Select mode ends; a pick hidden by a filter is included (owner answer O3 of bulk edit) |
| Mutation | send only the shown picks → the hidden-pick test goes red |
| i18n | `pantry.select.markChecked` ("Mark as checked" / 「標記為已確認」), `pantry.select.markedChecked_one/_other` |

**Gate.** E2E: `quick-edit-stock-settings`, `bulk-edit-items` (`local`, `cloud`); new
`stock-last-checked.spec.ts` part 1 (quick edit and Select mode; read back with
`e2e/helpers/stockReadback.ts` and `expect.poll`) — add it to `CLOUD_SPECS`.

**Docs (4b):** `apps/web/src/components/CLAUDE.md` (*Select mode and bulk edit*; the quick
edit button), `apps/web/src/routes/CLAUDE.md` (*Select mode and bulk edit*).

---

### PR 4c — the display (`feature/mcp-4c-last-checked-display`)

**Task 4c.1 — `useStockFreshDays()` (read half)**

Cloud: `GetHousehold.stockFreshDays` (add it to the document; then **every `GetHousehold`
mock must carry it**, the `hasOwner` lesson of `hooks/CLAUDE.md` — grep them all). Local:
`localStorage['stock-fresh-days']`, the `useLocationSort` pattern (module listeners, the
`storage` event, `try/catch`, default 1). The write half comes in 4d. Test
`useStockFreshDays.test.tsx`: local default 1; a stored `3`; a broken value → 1; cloud reads
the household. Mutation: default to 0 → red.

**Task 4c.2 — the item card label**

| | |
|---|---|
| Files | `components/item/ItemCard/ItemCard.tsx`: new prop `freshDays?: number`; the `checked` entry last in the info row (design 8.1); `Clock` icon `aria-hidden`; only `mode === 'pantry'`, stocked and active here. The four pantry views pass `freshDays` from `useStockFreshDays()` |
| Test first | `ItemCard.test.tsx`: 3 days old with `freshDays: 1` → "Checked 3 days ago"; null → "Not checked yet"; fresh → no label; inactive → no label; cart mode → no label. Stories `StaleChecked`, `NotChecked`, `FreshNoLabel` |
| Mutation | show it on inactive rows → red |
| i18n | `items.card.checkedAgo_one/_other`, `items.card.notChecked` |

**Task 4c.3 — the Stock tab line**

`routes/items/$id/stock.tsx`: under the location heading of the page on screen, "Last
checked: …" (today / N days ago / never), the full time in `title` and in a visually hidden
span (`formatDate`). Test in `routes/items/$id/stock.test.tsx` with TWO locations holding
different values: page 2 shows page 2's value. Mutation: read the active location's row →
red. Story update in `stock.stories.tsx` (no exported fixtures).

**Task 4c.4 — the sort**

`lib/sortUtils.ts` (`'checked'` case, null first ascending, last descending);
`hooks/useSortFilter.ts` (`validFields`); `ItemListToolbar.tsx` (menu item after "Last
purchased"). Test `sortUtils.test.ts`: three items (old, new, null) in both directions, and a
tie → name order. Mutation: put null last when ascending → red. i18n
`itemListToolbar.sortLastChecked`.

**Gate.** E2E: `stock-last-checked` part 2 (label, Stock tab, sort; `local`, `cloud`),
`item-stock-pager`, `item-list-state-restore`, `a11y` (`local`; the label is in the pantry
scans).

**Docs (4c):** `apps/web/src/components/CLAUDE.md` (`ItemCard`'s info row),
`apps/web/src/routes/CLAUDE.md` (*Item List Filter Pipeline*: the new sort),
`apps/web/src/routes/items/CLAUDE.md` (the Stock tab line), the design guide page that lists
item card labels, if any.

---

### PR 4d — the setting (`feature/mcp-4d-fresh-days-setting`)

**Task 4d.1 — the write half of `useStockFreshDays()`**

Cloud: `SetStockFreshDays` mutation document; the answer carries the household `id`, so the
cached `Household` updates. Local: write `localStorage` and notify the listeners. Test: local
write shows in a second hook instance at once; cloud sends one request; a refused write
rejects. Mutation: skip the listeners → the second instance stays old, red.

**Task 4d.2 — `StockFreshnessCard`**

`components/settings/StockFreshnessCard/` on `routes/settings/household/index.tsx`, between
`HouseholdNameCard` and `ExportCard`. Number field 1–365, saves on blur or Enter, error for
other values; read-only for a cloud `member` (`usePermissions().canEditCatalog`), editable
in local mode. Tests: member sees the value, no field; manager saves 3; 0 shows the error and
sends nothing. Stories `Local`, `Manager`, `Member`. Mutation: let a member edit → red.
i18n `settings.household.stockFreshness.*`.

**Gate.** E2E: `stock-last-checked` part 3 (changing the setting changes the labels; `local`,
`cloud`), `settings-global-pages`, `a11y` (`local`).

**Docs (4d):** `apps/web/src/routes/settings/CLAUDE.md` (the General page row),
`docs/INDEX.md` (✅ when release 3 ships), an *As built* section at the end of the design
doc for each release (what the plan got wrong, counts).

### Release 3 steps

`pnpm test:e2e:all` on the release branch; merge to `main`; Cloudflare deploys. Check on a
phone that the Dexie upgrade ran (local mode: open the pantry, see labels from the backfill).

---

## Docs to update, per PR (summary)

| PR | Docs |
|---|---|
| 1a | — |
| 1b | `apps/server/prisma/CLAUDE.md`; header comment of `lib/itemStockWrite.ts`; `docs/INDEX.md` (🔄) |
| 1c | none beyond the guard lists |
| 2a | root `CLAUDE.md` (`emptyHouseholdWhere` line) |
| 2b | root `CLAUDE.md` (new *MCP (cloud)* section); `e2e/CLAUDE.md` if needed |
| 3a | `apps/web/src/components/CLAUDE.md`, `apps/web/src/routes/settings/CLAUDE.md`, design guide pages that show the 👤 sidebar |
| 3b | `apps/web/src/hooks/CLAUDE.md`, `apps/web/src/components/CLAUDE.md`, the setup guide (new) |
| 4a | `apps/web/src/db/CLAUDE.md`, `apps/web/src/hooks/CLAUDE.md` |
| 4b | `apps/web/src/components/CLAUDE.md`, `apps/web/src/routes/CLAUDE.md` |
| 4c | `apps/web/src/components/CLAUDE.md`, `apps/web/src/routes/CLAUDE.md`, `apps/web/src/routes/items/CLAUDE.md` |
| 4d | `apps/web/src/routes/settings/CLAUDE.md`, `docs/INDEX.md` (✅), the design's *As built* sections |

Every PR also ticks its tasks in this plan, and its PR text follows the root `CLAUDE.md`
report shape, with **What the plan got wrong**.
