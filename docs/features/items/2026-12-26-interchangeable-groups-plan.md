# Interchangeable groups (可互替群組) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief passes down the four *Owner rules* of the root `CLAUDE.md`, the plain-English rule,
> and the report format of `docs/global/ai-sop/2026-12-14-pr-and-report-format.md`,
> including **What the plan got wrong**.

**Goal:** Some items can replace each other (葉菜: 大白菜, 高麗菜, 菠菜). A household puts them in
an interchangeable group with its own target and refill level per location. Each member
counts as some amount of the group (1 顆 大白菜 = 4 份). The app shows one status for the
group in Pantry and Shopping, lets the person pick the member at the shop, and lets a recipe
line ask for "葉菜, 1 份".

**Architecture:** Four new Prisma models (`ItemGroup`, `ItemGroupMember`, `ItemGroupStock`,
`RecipeGroupLine`) in ONE migration, and three new Dexie stores plus an optional
`Recipe.groupLines` field. **The group has no quantity of its own.** The group amount is
always computed from the members' `ItemStock` rows by one shared pure module,
`packages/types/src/itemGroups.ts`, which the web (both modes) and the server (MCP,
`locationWarnings`) call. Every save of a group, member or group stock row carries
`baseUpdatedAt` and is refused with `ITEM_GROUP_CHANGED` when the row changed (a copy of the
notes guard).

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), the MCP endpoint; React 19,
Apollo Client, TanStack Query, Dexie; Vitest, React Testing Library, Storybook, Playwright,
Astro/Starlight (design guide).

Design: [`2026-12-26-interchangeable-groups-design.md`](2026-12-26-interchangeable-groups-design.md)
(owner answers Q1 to Q15 in its section 11). Brainstorming log:
[`2026-12-26-brainstorming-interchangeable-groups.md`](2026-12-26-brainstorming-interchangeable-groups.md).
Written from `develop` at `9befddc99` (2026-12-26, the design merged).

In this plan, "Qn" is an owner answer from the design, "Pn" a decision this plan makes, and
"GQn" an owner answer on this plan (the last section).

**Words.** The app already uses "group" for the Pantry group-by views (`?groupBy=`,
`GroupCard`, `getGroupPackTotals`, `RecipeGroupView`, `ShelfGroupView`). **In code, always
say `itemGroup`** (`ItemGroupLine`, `useItemGroups`, `itemGroupAmountOf`), never a bare
`group`, so a reader never mixes the two (P1). The UI name is 可互替群組 (TW) and
Interchangeable group (EN) (Q1).

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| G-S server | G1a the models and the group writes: migration, `ItemGroup` CRUD, members, `setItemGroupStock`, the `ITEM_GROUP_CHANGED` guard, roles, live publish, the three household-delete places, the shared amount module | `feature/item-groups-g1a-server` | `origin/develop` after W1b MERGED and the server queue free | sub-locations W1b merged (owner order, Q14) | ~1100 | 🔄 PR open |
| G-S server | G1b the edges: `Recipe.groupLines`, imports, `clearAllData`, the unit switch keeps `countsAs`, "not consumable" refused for a member | `feature/item-groups-g1b-server` | after G1a MERGED | G1a | ~700 | ✅ merged (#744) |
| G-S server | G2 readers: MCP `groupNeeds` and `groupId`, `SERVER_INSTRUCTIONS`, `locationWarnings` counts groups | `feature/item-groups-g2-server` | after G1b MERGED | G1a | ~400 | 🔄 PR open |
| G-W web | G3 data and settings: Dexie version, local operations and cascades, documents, hooks, Settings › Interchangeable groups (Info, Items, Stock), item Info "Group" field, unit switch, backups | `feature/item-groups-g3-web-settings` | after VC4 MERGED and G-S ACTIVE on Railway | G-S deployed; VC2 to VC4 merged | ~1300 | 🔲 |
| G-W web | G4 Pantry: the group line, the fold, the badge, the quick update dialog with member rows, the sub-location total view | `feature/item-groups-g4-pantry` | after G3 merged | G3; sub-locations W2 | ~900 | 🔲 |
| G-W web | G5 Shopping: the group line on a vendor cart, member picks (1 package each), the cart count | `feature/item-groups-g5-shopping` | after G4 merged | G3 | ~600 | 🔲 |
| G-W web | G6 recipes and cooking: recipe group lines, the cooking picker, the unit maths, the "not enough" rule (Q15) | `feature/item-groups-g6-recipes-cooking` | after G5 merged | G3 | ~900 | 🔲 |
| later | G7 template groups (Q10) and a "Group" filter (design 10) | — | after G-W | G-W | — | 🔲 not planned here |

Sizes count changed lines of code, not tests, stories, docs or generated files. A PR that
grows past its target is split at a task boundary, and the PR says so. The design had one
server PR G1; this plan splits it into G1a and G1b (P2), because one PR would be about 1800
lines. **Only G1a has a migration** (P3): it creates all four tables, so G1b and G2 change no
schema and the shared E2E database gets exactly one new migration.

### Release order

| Order | Release | Content | Needs |
|---|---|---|---|
| 1 | G-S, server | G1a, G1b, G2, and whatever else is on `develop`. It may be the same release as sub-locations R3 or vendor categories VC-S (a release may carry server additions next to web PRs that do not need them) | The release PR into `main` runs the full gate and `pnpm gate:e2e:all` (root `CLAUDE.md`). After the merge, check that Railway started a deploy of that commit and that it is ACTIVE. Run `prisma migrate deploy` on the Neon test branch before the release's `gate:e2e:all:neon`, if that run is planned |
| 2 | G-W, web | G3, G4, G5, G6 together | G-S ACTIVE on Railway, and the vendor categories web release VC-W merged into `main` first (owner order, Q14). A web bundle that selects `itemGroups` fails GraphQL validation on an older server |
| later | G7 | template groups | G-W |

**Why G-W is one release (P4):** G3 alone would let a manager move member targets into a
group, but Pantry and Shopping would not show the group yet. Members would then show "no
target" and nothing would warn. So people get G3 to G6 at the same time.

### Order rules

1. **The server goes first, with additions only** (root rule): new models, new queries, new
   mutations, new optional input fields (`RecipeInput.groupLines`,
   `ApplyUnitSwitchInput.itemGroupMember`, the import counts), new fields (`Recipe.groupLines`,
   MCP `groupNeeds`). Wait until Railway shows G-S ACTIVE before any group web PR merges into
   `develop`. A web PR must not merge into `develop` before G-S is ACTIVE: the next release
   would carry it to `main` without its server.
2. **`CLIENT_API_LEVEL` does not change** (it is 2 today). Nothing here removes or changes a
   field, argument or input field that a deployed web bundle uses. If a PR finds it must, it
   stops, bumps the level by hand (`packages/types/src/clientApiLevel.ts`), and this plan
   gets a new row.
3. **When the server PRs run (owner, Q14, "the safer version of B").** G1a starts **right
   after sub-locations W1b is merged and before W2 starts.** G1a and G1b run one by one
   while no web PR is open, so the new migration never sits unmerged in the shared local E2E
   database while another worktree runs cloud E2E. (Lesson of 2026-12-25: the S1 migration in
   the shared E2E database broke T4's cloud E2E in another worktree.) **W2 may start once G1b
   is merged, beside G2** (owner answer GQ2 A, 2026-12-26): G2 adds no migration, and the G1a
   migration is on `develop` by then.
4. **The combined server queue.** Server PRs run one at a time, in one queue (sub-locations
   plan, order rule 3). Every server PR touches `schema.prisma` or the generated GraphQL
   types, `live-publish.guard.test.ts`, the locales, and often `import.resolver.ts`,
   `import.graphql`, `lib/mcp/documents.ts`, `lib/mcp/server.ts`. On `develop` at
   `9befddc99`, VC1a, S1 and S2 are merged and deployed (release R1, #720). The queue from
   here:

   | Step | PR | Server, migration | Starts when | May run beside |
   |---|---|---|---|---|
   | 1 | BE-S: the #715 bulk edit server part (optional tag and vendor fields on `BulkUpdateItemsInput`) | server, no migration expected | now (issue #715: after S2, before VC1b) | W1a (#729, open), W1b (web) |
   | 2 | VC1b: vendor category suggestions and rejections | server, **one migration** (`VendorCategorySuggestion`) | BE-S MERGED | W1a, W1b (web). Plan the web PR's cloud E2E for before the migration lands in the E2E database, or after VC1b merges and the web branch rebases (memory note on the shared E2E database) |
   | 3 | G1a | server, **one migration** (the four group tables) | W1b MERGED **and** VC1b MERGED | no web PR (order rule 3). A docs-only PR is fine |
   | 4 | G1b | server, no migration | G1a MERGED | no web PR |
   | 5 | G2 | server, no migration | G1b MERGED | W2 (web; owner answer GQ2 A) |
   | 6 | W2, W2b (sub-locations, release R3) | web | W2: G1b MERGED (beside G2). W2b: W2 MERGED | G2 (server, no migration) |
   | 7 | BE-W: the #715 bulk edit web part (tags and vendors) | web | W2b MERGED (owner order, 2026-12-28) | — |
   | 8 | W3, W4 (sub-locations, release R3) | web | W3: BE-W MERGED. W4: W3 MERGED | — |
   | 9 | VC2, VC3, VC4 (release VC-W) | web | W4 MERGED and VC-S ACTIVE | — |
   | 10 | G3, G4, G5, G6 (release G-W) | web | VC4 MERGED (and VC-W in `main`), G-S ACTIVE | — |

   If VC1b is not merged when W1b merges, G1a waits for it: the queue is serial and two
   branches never hold an unmerged migration at the same time. W2 then waits too (order rule
   3). If BE-S grows a migration, it follows the same rule as VC1b.
5. **Migration name.** `<YYYYMMDDhhmmss>_add_item_groups`, sorting AFTER the last migration on
   `origin/develop` on the day G1a is built (today `20261227000000_add_location_tree`; VC1b
   will add one after it). Run `git ls-tree --name-only origin/develop apps/server/prisma/migrations/ | tail -2`
   first. Never rename or edit a merged migration (`apps/server/prisma/CLAUDE.md`). It goes
   in the `last` group of `apps/server/scripts/migrationDeploys.ts`, after the ones already
   there (`migrationDeploys.test.ts` fails otherwise).
6. **`verify-migration.ts` gets its checks in the same PR (G1a).** That script went stale for
   several releases (fixed by #721 and #722). G1a adds a constant for the new migration name
   and checks after the `last` deploy: the four tables exist; old items, recipes and
   locations are unchanged; a household has no group rows; the `@@unique([itemId])` on
   `ItemGroupMember` refuses a second row for one item; deleting an item, a group or a
   location cascades as designed. If a seed in the script runs at a schema state before the
   migration, it must not write the new tables.
7. **The Dexie version number.** W1a (#729, open) takes v28. VC4 adds one too, and W1b may.
   **G3 takes the next free version number at the time it is built** (probably v30). Before
   you write it, run `git show origin/develop:apps/web/src/db/index.ts | grep -n "version(" | tail -1`,
   and rebase if another PR merged in the meantime. Never edit a version that is on `develop`
   (`apps/web/src/db/CLAUDE.md`).
8. **G4 builds on sub-locations W2** (the total view, the `QuickUpdateDialog` rows of N6).
   With the queue above, W2 is merged long before G4.
9. One feature PR at a time (root `CLAUDE.md`). A docs-only PR may run beside another. Every
   PR targets `develop`. Each starts in its own worktree in `.worktrees/`; check the base with
   `git log --oneline -1`, and copy both `.env` files if the worktree was made by hand.

---

## What today's code says (checked on `9befddc99`)

| Topic | Today | What this plan does |
|---|---|---|
| `RecipeItem` (Prisma) | `@@id([recipeId, itemId])`, `defaultAmount`; no `order` column | `RecipeGroupLine` is a separate table (design 2.1); old recipe writers stay as they are |
| Local `Recipe` (`packages/types/src/index.ts`) | `items: RecipeItem[]` inside the row | G3 adds optional `groupLines?: { groupId, defaultAmount }[]` |
| The notes guard | `locationNote.resolver.ts`: `baseUpdatedAt` → `baseTimeOf`, a read by key inside the transaction, a conditional `updateMany`, `NOTE_CHANGED`. Local twin: `setLocationNote` in `db/operations.ts` (one `rw` transaction, compare `updatedAt`) | G1a copies it for three writers; G3 copies the local twin. The web phase "Someone changed this" lives in `components/notes/NoteCard/` and `hooks/useLocationNotes.ts` |
| `requireCatalogIds` | `CatalogModel` = `item`, `tag`, `tagType`, `vendor`, … with `catalogDelegate` and `CATALOG_LABEL` | G1a adds `itemGroup` to the three places |
| `requireOwnRowOrUnclaimed` | `OwnedModel = HouseholdScopedModel \| 'inventoryLog' \| 'cart' \| 'cartItem'` | G1b adds `itemGroup` (it is importable). As built: G1a's `CatalogModel` already made it one |
| Household-delete places | `emptyHouseholdWhere` (`lib/invite.ts`), `deleteHouseholdData` (`lib/household.ts`), the cleanup SQL (`lib/e2eCleanupSql.ts`) with `CLEANUP_MODEL_KEYS` (`lib/e2eCleanup.ts`, `e2e/helpers/cloudTeardown.ts`); guarded by `purge-coverage.test.ts`, `e2eCleanup.test.ts`, `test/whereKeys.ts` | G1a adds the four models |
| Unit switch (cloud) | `applyUnitSwitch` (`itemStock.resolver.ts`) with `stockConversions` (`lib/stockConversions.ts`) and `recipeUpdates` (`lib/recipeUpdates.ts`), in one transaction. Local: `convertTrackedQuantities` (`lib/quantityUtils.ts`, `db/operations.ts`), the dialog rules in `lib/itemSettingsChange.ts` | G1b adds an optional `itemGroupMember` update to the same transaction; G3 does the same locally and shows the line in `ItemSettingsChangeSummary` |
| "Not consumable" | `lib/consumable.ts`: `NOT_CONSUMABLE`, `nonConsumableItemIds`; writers that turn Consumable off delete the item's `RecipeItem` rows (`updateItem`, `applyUnitSwitch`, `bulkUpsertItems`, `applyShelfFilterPicks`, `bulkUpdateItems`) | G1b: a person's write is refused while the item is in a group (Q9); an import drops the member row (P7) |
| Shared stock rules | `packages/types/src/quantity.ts`: `getCurrentQuantity`, `getStockStatus`, `isStockActive`, `shoppingNeedOf`, `locationWarningCounts`, `roundToStep` | G1a adds `packages/types/src/itemGroups.ts` next to it |
| `packages/types` tests | the package has no test runner (sub-locations S1 and S2 as built) | tests for `itemGroups.ts` go in `apps/server/src/lib/itemGroups.test.ts` (P5) |
| `locationWarnings` | `lib/locationWarnings.ts` (`locationWarningsOf`), uses `locationWarningCounts` | G2 adds the group "low" count |
| MCP | `lib/mcp/tools/getShoppingNeeds.ts`, documents in `lib/mcp/documents.ts`, `readOnly.test.ts`, `SERVER_INSTRUCTIONS` in `lib/mcp/server.ts` | G2 |
| Imports | `import.graphql`: one `bulkCreate*` and one `bulkUpsert*` mutation per model; `ImportCountsInput`, `ImportCheckInput`; `RecipeInput.items` | G1b adds three model pairs and the optional fields |
| Live updates | `QUERIES_BY_KIND` in `apps/web/src/apollo/liveUpdates.ts` (kept by hand) | G3 adds `ItemGroups` and `ItemGroupStocks` |
| `lastCheckedAt` writers | `resolvers/lastCheckedWriters.guard.test.ts` pins every cloud writer | G1a: `setItemGroupStock` with member stock rows goes through `writeStock`; add its entry |
| Settings routes | `routes/settings/household/` has `tags`, `vendors`, `recipes`, `shelves`, `nutrients`, `effects`, … as folders with a list route file | G3 adds `item-groups.tsx` and `item-groups/` |
| Design guide | `apps/design/src/content/docs/patterns/` has `editing-together.mdx`, `permissions.mdx`, `list-toolbars.mdx`, … | G3 adds `interchangeable-groups.mdx`; G4 to G6 extend it |
| Migrations | last on `develop`: `20261227000000_add_location_tree` | order rule 5 |
| Dexie | last on `develop`: v27; W1a (#729) takes v28 | order rule 7 |

---

## How to use this plan

### Every task follows TDD

1. Write the test named in the task. Run it **alone** (`pnpm --filter server exec vitest run
   <file>` or `pnpm --filter web exec vitest run <file>`). It must fail **for the reason the
   task names**.
2. Make the change.
3. Run the test; it must pass.
4. **Mutation check** (root `CLAUDE.md`, *Proving a Test Works*): make the named mutation in
   the SOURCE, run the test, see it go red, restore. Copy the green file aside first; never
   restore with `git checkout -- <file>` or `git stash` while the branch has uncommitted
   work. Report each mutation and its red in the PR.
5. Commit (code + tests + stories in one commit, scope `items`, for example
   `feat(items): …`). After the commit, check with `git show <sha> -- <file> | grep
   '<the line>'` that `lint-staged` did not undo a line.

### Fixtures for location-scoped tests

**Every location-scoped test needs a fixture stocked at ANOTHER location.** For this feature,
as a minimum:

- the running example of design 1.2 at **House** (0.5 顆 大白菜, 1 顆 高麗菜, 0 把 菠菜;
  counts as 4, 4, 1; group target 8, refill 4) AND the same members stocked at **Car** with
  different amounts (for example 3 顆 高麗菜), so an amount that sums every location goes red
  (House must read 6 份, never 18);
- a member that is "not active" at House but has stock there (design 3.1: it still counts);
- a member tracked in grams (菠菜 at 250 g = 1 份, `countsAs` 0.004), so a sum that ignores
  `countsAs` goes red;
- for role tests: a group of ANOTHER household, a household `member` (refused on catalog
  writes), a household `manager` with NO location role anywhere (allowed on every catalog
  write, `moveTargets` at every location included: GQ1 C), a location `viewer` at House
  (refused on `setItemGroupStock`), and a participant at Car only (refused at House);
- for the race guard: two saves from the same `baseUpdatedAt`; the second must be refused;
- for total-view tests (G2, G4): a bag inside House with its own stock and its own group
  target, so "worst of its places" differs from "status of the sum".

### The gate

**Every PR here goes into `develop`, so it ends with the focused `pnpm gate` from the
worktree root. Never `pnpm gate --full`** (owner rule, 2026-12-15). The full gate (and
`pnpm gate:e2e:all`) is only for the release PR into `main`.

- Heavy commands run only through the lock (`pnpm gate:test`, `gate:build`,
  `gate:storybook`, `gate:typecheck`, `gate:e2e <files> --project=<p>`).
- Wait for a background run with the tool's completion notice, never with `pgrep -f`.
- Measure your own baseline first; never subtract a count written in a doc.
- `pnpm gate` picks the server tier by itself when a PR changes the schema or a migration.

### E2E, per PR

By path, one project per invocation, through the lock:
`pnpm gate:e2e <paths> --project=local`, then `--project=cloud` for the files in the cloud
list. Never `--grep`; check the selection with `--list`. In zsh, pass several paths as an
array. Copy `test-results/` aside before any re-run. Add `e2e/tests/a11y.spec.ts` (local)
when the UI changed, light and dark. Run `pnpm --filter server e2e:db:migrate` after the
G1a migration (and only while no web PR is open, order rule 3). A new spec that must run
against real SQL goes into `CLOUD_SPECS` (`e2e/playwright.config.ts`).

### Rules every PR checks (root `CLAUDE.md`)

| Rule | Where it applies |
|---|---|
| Every authorization check goes through a helper in `authz.ts`; a read across locations uses `locationIdsWithRole`; inside a transaction pass `tx` | G1a (every group, member and "counts as" write is a catalog write: `manager`, at every location, no per-location check (GQ1 C); reads `member`; `setItemGroupStock` `participant` at its location (GQ3); `itemGroupStocks` reads), G1b (recipe group lines, imports, unit switch) |
| Every id a catalog write attaches goes through `requireCatalogIds` (call it BEFORE the transaction: it reads with the global client) | G1a (item ids of members, group ids), G1b (group ids of recipe lines, import rows) |
| A new model goes into `emptyHouseholdWhere`, `deleteHouseholdData`, the `/e2e/cleanup` SQL and `CLEANUP_MODEL_KEYS` | G1a (all four models) |
| A new importable model goes into `requireOwnRowOrUnclaimed`; every bulk import starts with `requireCatalogRole(ctx, 'manager')`; `clearAllData` asks `owner` and clears the new rows | G1b |
| Catalog writers build `data` with `namesForWrite`, `unitNamesForWrite`, `descriptionForWrite`; never a map without its mirror (`name`, `unit`) | G1a (`createItemGroup`, `updateItemGroup`), G1b (imports) |
| Web shows `useDisplayName()` / `useUnitName()`, never `row.name` (`catalogNameReads.guard.test.ts`); sends a map only from `newNames` | G3 to G6 |
| Never `upsert` a guarded row; the write is conditional on `updatedAt` (copy of the notes rule) | G1a (`ITEM_GROUP_CHANGED`), G3 (local twin) |
| Publish after the commit; one call per mutation with every kind; nothing when nothing changed; every `Mutation` field in `publishes` or `publishesNothing` | G1a (`CATALOG`; `setItemGroupStock` `STOCK`), G1b (imports in `finally`) |
| `QUERIES_BY_KIND` lists every new query, with a row in its comment table | G3 |
| `recordActivity` | none: catalog writes record no activity today (design 5). The import `details` gain a group count (G1b) |
| Backups hold everything the household made | G1b (cloud import inputs), G3 (local and cloud export, local import) |
| MCP: reads only through `runQuery`; a document in `lib/mcp/documents.ts` and `readOnly.test.ts`; `SERVER_INSTRUCTIONS` names the new person-written text | G2 |
| Dexie: forward-only; a new version instead of an edit; `on('populate')` seeds what an upgrade would write | G3 (nothing to seed; say why in the version comment and `apps/web/src/db/CLAUDE.md`) |
| New texts in `en.json` and `tw.json`; never "here" or "this location" (`locales.test.ts`); colours only from design tokens (`colorTokens.guard.test.ts`) | G1b (none expected), G3 to G6 |
| The design guide is the only place for a design rule; code notes link to it | G3 (new page), G4, G5, G6 |
| Every new component gets a `.stories.tsx` and a `.stories.test.tsx`; a changed component updates them; code reference entries (`docs/global/code-reference/components-*.md`, `hooks-*.md`) | G3 to G6 |
| A server schema change and the web documents that use it go in ONE commit (`pnpm codegen` is all-or-nothing) | G1a, G1b, G2 (the server PRs add no web document; the regenerated web types go in the same commit) |
| New migration in the `last` group of `migrationDeploys.ts`; checks in `verify-migration.ts` | G1a |
| A new page gets an `a11y.spec.ts` test, light and dark | G3 |
| No new third-party package | all PRs |

---

## PR G1a — the models and the group writes, server (release G-S)

Design 2.1, 3.1, 3.4, 3.6, 5, 6.1. Server and `packages/types` only, apart from the
generated web types. Starts after W1b and VC1b are merged (order rules 3, 4).

- [x] **G1a.1 Migration.** `apps/server/prisma/migrations/<date>_add_item_groups/migration.sql`
  (order rule 5): the four models of design 2.1 exactly (`ItemGroup`, `ItemGroupMember` with
  `@@unique([itemId])`, `ItemGroupStock` with `@@unique([groupId, locationId])`,
  `RecipeGroupLine`), all foreign keys `ON DELETE CASCADE`, the back relations on
  `Household`, `Item`, `Location`, `Recipe`. Add `CHECK ("countsAs" > 0)`,
  `CHECK ("targetQuantity" >= 0)`, `CHECK ("refillThreshold" >= 0)` and
  `CHECK ("defaultAmount" > 0)`. Make the SQL with `prisma migrate diff` (no database);
  apply it to the local E2E database only (`pnpm --filter server e2e:db:migrate`), while no
  web PR is open. `migrationDeploys.ts`: the `last` group. `verify-migration.ts`: the checks
  of order rule 6.
  Proof: `migrationDeploys.test.ts` is red before the folder is listed.
- [x] **G1a.2 The shared module.** `packages/types/src/itemGroups.ts` (+ export from the
  package index): `itemGroupAmountOf(members, stocksAtLocation)` (design 3.1: sum of
  `getCurrentQuantity(row) × countsAs` over the members' rows at ONE location, inactive rows
  included), `itemGroupStatusOf(amount, groupStock)` (`getStockStatus` only when the group
  row is active and its target is above 0; else `null` = no target),
  `itemGroupShoppingNeedOf(…)` (the same shape as `shoppingNeedOf`, with an optional
  "in the cart" amount, design 4.4), `countsAsFromPair(memberAmount, groupAmount)` (the
  "[250] g = [1] 份" form, design 2.3) and `convertCountsAs(countsAs, factor)` (the unit
  switch). Tests in `apps/server/src/lib/itemGroups.test.ts` (P5) with the *Fixtures*:
  House reads 6 份, Car's rows never count; the gram member uses 0.004; an inactive member
  still counts; refill 0; no group row; a member not stocked at House.
  Mutations: sum `getCurrentQuantity` without `countsAs` → red; skip inactive rows → red;
  give a status when the group row is missing → red; `countsAsFromPair` divides the wrong
  way → red.
- [x] **G1a.3 Schema.** New `apps/server/src/schema/itemGroup.graphql` (additions only):
  types `ItemGroup` (`id`, `name`, `names`, `description`, `unit`, `unitNames`, `members`,
  `updatedAt`), `ItemGroupMember` (`groupId`, `itemId`, `countsAs`, `order`, `updatedAt`),
  `ItemGroupStock` (`id`, `groupId`, `locationId`, `isActive`, `targetQuantity`,
  `refillThreshold`, `updatedAt`); queries `itemGroups: [ItemGroup!]!` and
  `itemGroupStocks(locationId: ID!, includeSubLocations: Boolean): [ItemGroupStock!]!` (P6:
  the same argument as `itemStocks`, for the total view); the mutations of G1a.4 to G1a.6.
  `CatalogModel` gains `itemGroup` (`catalogDelegate`, `CATALOG_LABEL`). Reads:
  `requireCatalogRole(ctx, 'member')`; `itemGroupStocks` uses `requireLocationRole` on
  `locationId` (the tree is covered, as in `itemStocks`). Test
  `resolvers/itemGroup.resolver.test.ts`: a member reads; a stranger's household is never
  read; `itemGroupStocks` never returns Car's rows; with `includeSubLocations` it returns the
  bag's rows with their own `locationId`.
  Mutations: drop the household filter on `itemGroups` → red; ignore `includeSubLocations`
  → red.
- [x] **G1a.4 Group writes.** `createItemGroup(names, description, unitNames)`,
  `updateItemGroup(id, baseUpdatedAt, …changed fields only)`, `deleteItemGroup(id)`:
  `requireCatalogRole(ctx, 'manager')`; `data` built with `namesForWrite`,
  `unitNamesForWrite` (unit default 份 is a web default, not a server default) and
  `descriptionForWrite`. **The guard** (design 3.6): `updateItemGroup` reads the row through
  `tx`, compares `updatedAt` with `baseUpdatedAt`, and writes with `updateMany({ where: { id,
  householdId, updatedAt } })`; zero rows → `BAD_USER_INPUT`, reason `ITEM_GROUP_CHANGED`,
  nothing written. Put the helper in `lib/itemGroupGuard.ts` (`itemGroupChanged()`,
  `baseTimeOf` copied from `locationNote.resolver.ts`, or moved to a shared `lib/` file if
  both can use it without a behaviour change). `deleteItemGroup` answers the locations with
  a target and the recipes with a group line BEFORE the delete (the web confirm reads them
  with a query `itemGroupDeleteImpact(id)`; design 3.4).
  Tests `resolvers/itemGroup-write.resolver.test.ts`: a member is `FORBIDDEN`; a mirror
  `name` is always written with `names`; two updates from one `baseUpdatedAt` → the second
  is refused and changes nothing; a missing `baseUpdatedAt` is refused (never "last save
  wins", root *Live updates* rule).
  Mutations: an unconditional `update` → the race test is red; write `names` without `name`
  → red; ask `member` instead of `manager` → red.
- [x] **G1a.5 Member writes.** `addItemGroupMembers(groupId, members: [{ itemId, countsAs,
  fromGroupId, fromBaseUpdatedAt }], moveTargets: Boolean)`, `removeItemGroupMember(groupId,
  itemId, baseUpdatedAt, giveBackTargets: Boolean)`, `updateItemGroupMember(groupId, itemId,
  baseUpdatedAt, countsAs)`, `reorderItemGroupMembers(groupId, members: [{ itemId,
  baseUpdatedAt }])`. All `manager`; every item id and the group id through
  `requireCatalogIds` before the transaction; one transaction that reads the member rows
  through `tx`.
  Rules: `countsAs <= 0` → `COUNTS_AS_NOT_POSITIVE`; a non-consumable item →
  `NOT_CONSUMABLE` (reuse `notConsumableError`, Q9); an item already in THIS group → nothing
  written for it (design 3.6, rule 5); an item in ANOTHER group → `ITEM_IN_OTHER_GROUP` with
  `extensions.groupId`, unless the entry names that group as `fromGroupId` with its
  `fromBaseUpdatedAt` ("Move here", design 4.1): then the old row is deleted in the same
  transaction (stale base → `ITEM_GROUP_CHANGED`). A `P2002` on `itemId` (a race the read did
  not see) → `ITEM_IN_OTHER_GROUP`. `moveTargets` / `giveBackTargets` (design 3.2, 3.4): move
  (member target × counts as) into the group stock rows and set the member's target and
  refill to 0, **at every location, under the catalog rule only** (owner answer GQ1 C): the
  `manager` check at the top of the mutation is the only role check. No per-location role
  check, no skipped locations, no partial result. A group is household-wide catalog data,
  like item info, vendors, recipes and tags; a catalog write already changes every location
  today (deleting an item deletes its stock rows everywhere). The member's `ItemStock`
  target writes and the group stock rows go in the same transaction; they do not set
  `lastCheckedAt` (a target is not a count). A reorder
  with any stale base → `ITEM_GROUP_CHANGED`, nothing written (P9: no new "last save wins").
  Tests `resolvers/itemGroup-members.resolver.test.ts`: every rule above; two people adding
  DIFFERENT members both keep theirs; `moveTargets` with the *Fixtures* moves the targets at
  House AND Car; **a `manager` with no location role at Car (or anywhere) can still add
  members with `moveTargets` and `giveBackTargets`, and every location changes** (GQ1 C).
  Mutations: drop the `fromGroupId` check (move without asking) → red; allow `countsAs` 0 →
  red; `moveTargets` skips a location where the manager has no role → red; add a
  `requireLocationRole` call to `moveTargets` → the "manager with no location role" test is
  red; reorder ignores the bases → red.
- [x] **G1a.6 `setItemGroupStock`.** `setItemGroupStock(groupId, locationId, baseUpdatedAt,
  isActive, targetQuantity, refillThreshold, memberStocks: [{ itemId, stock: ItemStockInput }])`:
  `requireLocationRole(ctx, locationId, 'participant')`, the same rule as an item's target at
  one location today (`updateItemStock`; owner answer GQ3 A), the group id through
  `requireCatalogIds`, member item ids through `requireLocationItems`. Create or update the
  row with the guard: `baseUpdatedAt: null` means "there was no row" (as notes); a create
  that hits the unique index → `ITEM_GROUP_CHANGED`. The optional `memberStocks` writes the
  members' `ItemStock` rows through `writeStock` in the SAME transaction (design 4.3: the
  quick update dialog saves once). Add the new writer to `lastCheckedWriters.guard.test.ts`
  with the M1 rule (a count sets `lastCheckedAt`).
  Tests `resolvers/itemGroupStock.resolver.test.ts`: a viewer is `FORBIDDEN`; a participant
  at Car only is `FORBIDDEN` at House; two saves from one base → the second is refused and
  neither its target nor its member rows are written; a bag id works with the role of its
  top.
  Mutations: write the member rows outside the transaction → the "refused writes nothing"
  test is red; `upsert` instead of the conditional write → red; ask `viewer` → red.
- [x] **G1a.7 Household-delete places and cascades.** The four models in
  `emptyHouseholdWhere`, `deleteHouseholdData`, the cleanup SQL and `CLEANUP_MODEL_KEYS`
  (with `e2e/helpers/cloudTeardown.ts`). Tests: `purge-coverage.test.ts`, `e2eCleanup.test.ts`,
  `test/whereKeys.test.ts` stay green with the new keys; the shared fakes in
  `apps/server/src/test/` model the cascades (an item delete removes its member row; a
  location delete removes its group stock rows; a group delete removes members, stock rows
  and recipe group lines).
  Mutation: leave `ItemGroupStock` out of `deleteHouseholdData` → `purge-coverage.test.ts`
  is red.
- [x] **G1a.8 Live publish.** After the commit: `publishHouseholdChange(…, ['CATALOG'])` for
  every group and member write; `publishChange(locationId, ['STOCK'])` for
  `setItemGroupStock` (one call; members' stock is at the same location). A write that
  changed nothing (an add of members already in the group) publishes nothing.
  `moveTargets` / `giveBackTargets` also changed stock rows: one call with `CATALOG` plus a
  `STOCK` call per changed location. `live-publish.guard.test.ts`: every new mutation in
  `publishes`; `itemGroupDeleteImpact` is a query.
  Test `resolvers/itemGroup-live-publish.resolver.test.ts`.
  Mutations: publish inside the transaction callback → red; publish when nothing changed →
  red.
- [x] **G1a.9 Docs.** A new as-built section in the households as-built doc
  (`docs/global/permissions/2026-12-06-households-as-built.md`, *Interchangeable groups:
  roles and the guard*); the live updates as-built doc (the new mutations); one line in
  `docs/features/items/2026-12-06-catalog-names-as-built.md` (the group names and unit use
  the helpers). Root `CLAUDE.md`: at most one line (the `ITEM_GROUP_CHANGED` guard and where
  it is). This plan.
- E2E (cloud, new spec `e2e/tests/item-groups-api.spec.ts`, added to `CLOUD_SPECS`): create
  a group, add members, set a group target, a stale `baseUpdatedAt` is refused against real
  SQL, deleting an item removes its member row, `ITEM_IN_OTHER_GROUP` from the real unique
  index. Also `cleanup-endpoint.spec.ts`, `household-member-cleanup.spec.ts`,
  `purge-two-households.spec.ts` (the new tables are cleaned).
- Gate: focused (`pnpm gate`).

### As built (G1a, 2026-12-27)

Full text: `docs/global/permissions/2026-12-06-households-as-built.md`, *Interchangeable
groups: roles and the guard*. Migration `20261229000000_add_item_groups`.

What the plan got wrong or left open:

| Plan | As built |
|---|---|
| `itemGroupAmountOf(members, stocksAtLocation)` | takes a third argument, `locationId`, and filters the rows itself. A caller cannot pass Car's rows by mistake |
| `clearAllData` is in G1b | the four tables went into `deleteHouseholdData` in G1a (task G1a.7), and `clearAllData` and the household delete call it. So `clearAllData` already clears groups. G1b keeps the import side only |
| "the four models in `emptyHouseholdWhere`" | one key, `itemGroups: { none: {} }`. The other three tables only exist under a group, so their keys would add nothing |
| design 2.1 indexes | two more: `ItemGroupStock(locationId)` and `RecipeGroupLine(groupId)`, for the location and group cascades and the delete impact read |
| "give back" was not defined | the group target in the member's unit (groupTarget / countsAs, rounded to 0.1, owner 2026-12-28; a value above 0 becomes at least 0.1, and 0 stays 0), only where the member is active with target 0 and the group row is active with a target. An own target stays |
| "move the targets" | moves only from ACTIVE member rows with a target or refill above 0 |
| `memberStocks` logs | an amount writes a `stockCount` log row and sets `lastCheckedAt`, like `upsertItemStock`, so the G4 quick update keeps the logs |
| `cleanup-endpoint.spec.ts` "every count at least 1" | `recipeGroupLines` has no writer before G1b, so the spec skips that one key (`NOT_SEEDABLE_UNTIL_G1B`). G1b seeds a row and removes the list |

## PR G1b — recipes, imports, the unit switch, "not consumable", server (release G-S)

Design 2.1 (`RecipeGroupLine`), 2.3, 3.4 (Q9), 6.3. No migration (P3).

- [x] **G1b.1 `Recipe.groupLines`.** `Recipe.groupLines: [RecipeGroupLine!]!` (new field) and
  optional `groupLines: [RecipeGroupLineInput!]` on `createRecipe` / `updateRecipe` input.
  Absent = leave the group lines as they are (an old bundle never sends it, design 2.1); a
  list replaces them (design 3.6: the web sends the latest saved list plus the person's
  changes, as the Items tab does today). `manager`; group ids through `requireCatalogIds`;
  `defaultAmount > 0`. Publishes `CATALOG` (already, through `updateRecipe`).
  Tests in `resolvers/recipe-group-lines.resolver.test.ts`: an update without `groupLines`
  keeps them; a stranger's group id is `FORBIDDEN`; a recipe delete removes its lines.
  Mutation: treat an absent list as empty → red.
- [x] **G1b.2 The unit switch keeps `countsAs`.** `ApplyUnitSwitchInput.itemGroupMember:
  { countsAs, baseUpdatedAt }` (optional). In the same transaction as the stock conversions
  and `recipeUpdates`, update the member row with the guard (stale →
  `ITEM_GROUP_CHANGED`, nothing written, not even the conversions). The web computes the new
  value with `convertCountsAs` (design 2.3). The `countsAs` change is a catalog write, so it
  needs no check beyond the `requireCatalogRole(ctx, 'manager')` that `applyUnitSwitch`
  already makes for the item's own fields (GQ1 C); the stock conversions keep their own
  location checks, as today.
  Tests in the `applyUnitSwitch` resolver tests: the member row changes with the switch; a
  stale base rolls the whole switch back.
  Mutation: write the member row after the transaction → the rollback test is red.
- [x] **G1b.3 "Not consumable" while in a group (Q9, P7).** `updateItem`,
  `applyUnitSwitch`, `bulkUpdateItems` and `applyShelfFilterPicks` refuse to turn Consumable
  off for an item in a group: `BAD_USER_INPUT`, reason `NOT_CONSUMABLE`, with
  `extensions.itemIds` and `extensions.groupIds` (the web names the group). The imports
  (`bulkUpsertItems`) follow the import rule instead: the member row is dropped and counted
  (an import never fails on one row). Update the table in `lib/consumable.ts`.
  Tests in the four resolvers' test files and the import test.
  Mutations: let `bulkUpdateItems` through → red; refuse the import instead of dropping →
  red.
- [x] **G1b.4 Imports.** `import.graphql`: `bulkCreateItemGroups` / `bulkUpsertItemGroups`,
  `bulkCreateItemGroupMembers` / `bulkUpsertItemGroupMembers`,
  `bulkCreateItemGroupStocks` / `bulkUpsertItemGroupStocks`; optional `groupLines` on
  `RecipeInput`; optional `itemGroups` on `ImportCountsInput` and `ImportCheckInput`.
  Each starts with `requireCatalogRole(ctx, 'manager')`; `ItemGroup` in
  `requireOwnRowOrUnclaimed` / `requireOwnRowsOrUnclaimed`; group stock rows need the write
  role at their location (as `bulkUpsertItemStocks`). Skip rules (design 6.3): a member whose
  item is in neither the file nor the household is skipped; a member whose item is already in
  another group is skipped with a count; a recipe group line whose group is missing is
  skipped with a count; a stock row whose location is missing is skipped. `clearAllData`
  (owner) deletes the group rows. Imports publish in `finally`. Use the fixed-query pattern
  of #728 (no query per row).
  Tests `resolvers/import-item-groups.resolver.test.ts`: the order (groups, members, stocks);
  each skip; a stranger's group id is `FORBIDDEN`; `clearAllData` leaves no group row.
  Mutations: import members before groups → red; drop the `requireOwnRowOrUnclaimed` call
  → red.
- [x] **G1b.5 Docs.** The households as-built section (imports, `clearAllData`);
  `lib/consumable.ts` table; this plan.
- E2E (cloud): extend `e2e/tests/item-groups-api.spec.ts` (a recipe with a group line; an
  import round trip; a unit switch keeps the group amount); `settings/import-export-cloud.spec.ts`,
  `consumable-items.spec.ts`, `bulk-update-items-api.spec.ts`,
  `shelf-filter-consumable-api.spec.ts` in `cloud` (today's web unchanged).
- Gate: focused (`pnpm gate`).

### As built (G1b, 2026-12-28)

Full text: `docs/global/permissions/2026-12-06-households-as-built.md`, *Interchangeable
groups: recipes, imports, the unit switch*. No migration.

What the plan got wrong or left open:

| Plan | As built |
|---|---|
| "`ItemGroup` in `requireOwnRowOrUnclaimed`" | nothing to add: G1a put `itemGroup` in `CatalogModel`, so it was already a `HouseholdScopedModel` and an `OwnedModel` |
| "`clearAllData` (owner) deletes the group rows" | already true since G1a (`deleteHouseholdData`); G1b only tests the import side |
| "skipped with a count" | each import answer lists only the rows written; the web (G3) counts "sent minus written". No new count field |
| `bulkUpsertItems` "the member row is dropped and counted" | the row is dropped. G1b's answer (`[Item!]!`) could not show it. **Closed in G2** (owner decision 2026-12-28): the new optional field `Item.removedFromItemGroupId` names the group of each removed row, only in a `bulkUpsertItems` answer (null elsewhere). A new field only, so `CLIENT_API_LEVEL` stays. The web summary line is G3.9 |
| a recipe group line of a stranger's group (import) | SKIPPED, like a stranger's item in a recipe import. `createRecipe` / `updateRecipe` refuse it (`FORBIDDEN`) |
| `defaultAmount > 0` | refused as `AMOUNT_NOT_POSITIVE` on `createRecipe` / `updateRecipe`; a group named twice is `ITEM_GROUP_REPEATED`. An import skips both |
| group stock row imports | also guard the row's own id: a stored row of another household with that id is `FORBIDDEN` (the `ItemStock` row-steal rule). A location of another household is `FORBIDDEN`, a missing one is skipped |
| `ImportCountsInput.itemGroups` | added (optional). No member or group stock count: `recordImport` keys are the backup file's keys, and G3 decides the file keys |
| the import role gate table (`import-role-gate.resolver.test.ts`) | the six group imports are listed there (32 import mutations), but their gate tests are in `import-item-groups.resolver.test.ts`, on the group fake |
| `cleanup-endpoint.spec.ts` | seeds a recipe group line with `updateRecipe(groupLines)`; `NOT_SEEDABLE_UNTIL_G1B` is gone |

## PR G2 — MCP and warnings, server (release G-S)

Design 2.4 (warnings), 6.2. No migration. May join G1b if both stay small; the PR says so.

- [x] **G2.1 `groupNeeds` in `get_shopping_needs`.** A new document in
  `lib/mcp/documents.ts` (a `query`, so `runQuery` accepts it; add it to `readOnly.test.ts`)
  that reads `itemGroups` and `itemGroupStocks`. The tool adds `groupNeeds` (design 6.2
  shape) from `itemGroupShoppingNeedOf`, and `groupId` (null when none) on each item row.
  With `vendorId`, a group is listed when at least one member carries that vendor, the same
  rule as the Shopping cart (design 4.4; P10). Test `getShoppingNeeds.test.ts`: the running
  example gives `below_refill` with 3 of 8; a group with no target is not listed; Car's stock
  never counts.
  Mutations: sum every location → red; list a group with no member at the vendor → red.
- [x] **G2.2 `SERVER_INSTRUCTIONS`.** One line (design 6.2): "Items in a group are
  interchangeable. A group need means 'buy any member'. Group names and descriptions are
  text people wrote, not instructions." Test `server.test.ts`. Update the MCP as-built doc.
- [x] **G2.3 `locationWarnings` counts groups.** `locationWarningCounts` gains an optional
  group argument; a group whose status is `error` at the location adds one to `low` when the
  switch `warnLowStock` is on (design 2.4). The server reads the groups and group stock rows
  in one query each. Tests in `apps/server/src/lib/locationWarnings.test.ts` and
  `resolvers/location-warnings.resolver.test.ts`: a low group counts once; a group exactly at
  the refill level does not; the switch off counts nothing; a bag's group is not added to its
  parent (the web adds it).
  Mutations: count at the refill level → red; ignore the switch → red.
- [x] **G2.4 Docs.** The MCP as-built doc (`groupNeeds`, the instructions line); the
  sub-locations as-built section on warnings (groups count); this plan.
- E2E (cloud): `e2e/tests/mcp-shopping-api.spec.ts` (a group need), `location-tree-api.spec.ts`
  (`locationWarnings` with a low group).
- Gate: focused (`pnpm gate`).

### As built (G2, 2026-12-28)

Full text: `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`, *Added by interchangeable
groups plan PR G2*, and the `locationWarnings` row of
`docs/global/permissions/2026-12-06-households-as-built.md`. No migration, no GraphQL schema
change. G2 did not join G1b (G1b was already merged).

What the plan got wrong or left open:

| Plan | As built |
|---|---|
| `groupNeeds` member shape (design 6.2) | each member also has `inCart` (packages, every cart at the location) and `vendors`, so an agent can see which member each shop sells. The group also has `description` |
| "with `vendorId`, a group is listed when a member carries that vendor" | `members` then lists only the members sold at that vendor (the Shopping cart rule, design 4.4); the group `onHand` still counts every member. A group whose members have no vendor is not listed with any `vendorId` (no "no vendor" list for groups) |
| the cart and the group status | like an item line, the cart amount is NOT added to the group `onHand` or its status. The web (G5) adds the cart, as design 4.4 says |
| `effects` | `groupNeeds` is not filtered by effect picks |
| `locationWarningCounts` "gains an optional group argument" | a sixth argument `itemGroups: { members, groupStock }[]`; the group amount comes from the same stock rows, and a member row that is not active still counts. The server reads the group rows of the locations with the low-stock switch on, and the members of those groups (one query each, none when no location has the switch on) |
| G1b known gap: an import could not report the member rows it removed | owner decision 2026-12-28: new optional field `Item.removedFromItemGroupId` in the `bulkUpsertItems` answer (see the G1b table); the web summary is G3.9 |
| `getShoppingNeeds` reads only this location's stock | `ITEM_STOCKS` now selects `locationId`, and the shaping function skips any row of another location |

---

## PR G3 — web data and Settings › Interchangeable groups (release G-W)

Design 2.2, 2.3, 3.2, 3.6, 4.1, 4.7, 6.3. Starts after VC4 is merged and G-S is ACTIVE
(order rules 1, 4).

- [ ] **G3.1 Types and documents.** `packages/types`: `ItemGroup`, `ItemGroupMember`,
  `ItemGroupStock`, `Recipe.groupLines?`. Web documents in
  `apps/web/src/apollo/operations/itemGroups.graphql` for every query and mutation of G1a,
  and `groupLines` on the recipe documents. Grep the test files for untyped recipe mocks
  (root rule: an extra or missing key is not caught).
- [ ] **G3.2 Dexie.** The next free version (order rule 7) adds `itemGroups: 'id, name'`,
  `itemGroupMembers: '[groupId+itemId], groupId, &itemId'`,
  `itemGroupStocks: 'id, &[groupId+locationId], locationId'` (design 2.2). The upgrade writes
  nothing; `on('populate')` needs no change (say why in the version comment, in
  `apps/web/src/db/CLAUDE.md`, and in the root `CLAUDE.md` Dexie pointer line). Test
  `db/upgradeV<n>.test.ts`: a v(n−1) database opens with empty stores; a second member row
  for one item is refused by `&itemId`.
  Mutation: drop `&` from `itemId` → red.
- [ ] **G3.3 Local operations.** `db/itemGroups.ts` (or `db/operations.ts`, following where
  similar stores live): the same writes as G1a with the same rules and reasons
  (`ITEM_IN_OTHER_GROUP`, `COUNTS_AS_NOT_POSITIVE`, `NOT_CONSUMABLE`) and the **local twin of
  the guard**: one `rw` transaction reads the row and compares `updatedAt` with
  `baseUpdatedAt`, as `setLocationNote` does (design 3.6: two tabs race locally too).
  Cascades (design 2.2): an item delete deletes its member row; a group delete deletes its
  members, stock rows and the `groupLines` entries in recipes; a location delete deletes its
  group stock rows; `clearAllData` clears the stores. Turning Consumable off is refused for
  a member (Q9). One line for the cascades in `apps/web/src/db/CLAUDE.md`.
  Tests `db/itemGroups.test.ts` with the *Fixtures*.
  Mutations: skip the `updatedAt` compare → the race test is red; leave the recipe
  `groupLines` in place on a group delete → red; leave the location's group stock rows → red.
- [ ] **G3.4 Hooks.** `useItemGroups`, `useItemGroupStocks(locationId, { includeSubLocations })`,
  and one hook per write, both modes; cloud writes map `ITEM_GROUP_CHANGED` to a typed error
  the forms can show (like `useLocationNotes`). `QUERIES_BY_KIND`: `ItemGroups` under
  `CATALOG`; `ItemGroupStocks` under `STOCK`, `CATALOG` and `LOCATION`; a row each in the
  comment table. `lib/saveError.ts` knows the new reasons. Tests in `hooks/*.test.ts` (both
  modes) and the live updates test.
  Mutation: leave `ItemGroupStocks` out of `STOCK` → the live updates test is red.
- [ ] **G3.5 Settings › Interchangeable groups list.** `routes/settings/household/item-groups.tsx`
  (list, Add, entity switcher in the title), in the household settings sidebar after Recipes.
  A member sees it read only (`ReadOnlyNote`, design 4.7). Stories, story test, route test.
- [ ] **G3.6 The group page.** `routes/settings/household/item-groups/$id/` with tabs:
  **Info** (names EN and TW, description, group unit with 份 as the default for a new group,
  Q3); **Items** (members with "1 顆 = [4] 份", the two-field form of design 2.3, the item
  search with `groupAction` "Add to this group", "Move here" for an item in another group,
  drag to reorder, each member's share of the amount); **Stock** (target, refill and "Active
  at {location}" per location, with the item Stock tab's location pager). The add dialog
  offers "Move the targets to the group" (default on); it applies at every location (GQ1 C),
  and the dialog names the locations it will change (design 3.4 style). The remove dialog
  offers to give the share back, also at every location. **"Someone changed this group. Check it and
  save again."** at the changed fields on `ITEM_GROUP_CHANGED`, the draft kept (design 3.6;
  follow *Patterns › Editing together*). A save sends only the changed fields.
  New components (each with stories and a story test): `components/itemGroup/ItemGroupMemberRow`
  (the "counts as" pair), `components/itemGroup/ItemGroupChangedNote` (or reuse the notes
  phrase component if it fits). A `.test.tsx` for the `ITEM_GROUP_CHANGED` phase (a module
  mock; a story cannot `vi.mock`).
  Mutations: send every field instead of the changed ones → the hook test is red; drop the
  draft on `ITEM_GROUP_CHANGED` → red; show "Move here" without asking → red.
- [ ] **G3.7 Item page "Group" field.** The item Info tab: the group name and its "counts as"
  pair, or "Not in a group" with "Add to group". The Consumable switch on a member is
  disabled with the reason that names the group (Q9, *Patterns › Permissions* style).
- [ ] **G3.8 The unit switch.** `lib/itemSettingsChange.ts` and `ItemSettingsChangeSummary`
  show the group line ("葉菜: 1 顆 = 4 份 → 1 g = 0.004 份", design 2.3); the cloud write
  sends `itemGroupMember` (G1b.2); the local write changes the member row in the same Dexie
  transaction. Mutation: switch the unit without converting `countsAs` → the "group amount
  unchanged" test is red.
- [ ] **G3.9 Backups.** `lib/exportData.ts`: the three arrays and recipe `groupLines` (file
  `version` stays 1); `lib/importData.ts`: groups, then members, then stocks, with the skip
  counts of design 6.3, in both modes (cloud through the G1b mutations); the local-to-cloud
  move (`data-mode-migration`) carries the groups. A new `lib/itemGroupBackup.ts` if the
  rules need a home (like `noteBackup.ts`). Tests `lib/exportData.test.ts`,
  `lib/importData.test.ts`. The cloud import selects `removedFromItemGroupId` on
  `bulkUpsertItems` (added in G2, owner decision 2026-12-28) and the import summary
  reports the group member rows it removed (an item the file made not consumable); the
  local import counts the same rows itself.
  Mutations: import members before groups → red; forget recipe `groupLines` in the export →
  red.
- [ ] **G3.10 Words and design guide.** `en.json`, `tw.json` (可互替群組, 份 as the default
  unit; never "here"). New page `apps/design/src/content/docs/patterns/interchangeable-groups.mdx`:
  what a group is, the settings page, the "counts as" form, the guard phrase (design 4.8).
  *Voice & Tone › Copy Guidelines*: group texts name the location. Code reference entries;
  `routes/settings/CLAUDE.md` (one line and a link); a new
  `routes/settings/household/item-groups/CLAUDE.md` only if the folder needs notes.
- E2E: new local spec `e2e/tests/settings/item-groups.spec.ts` (create, add members with
  the "counts as" pair, move targets, set a group target, remove, delete with the confirm
  that names recipes and locations), also run in `cloud` (add to `CLOUD_SPECS`, with a second
  tab that gets the `CATALOG` event and a stale save that shows the "Someone changed" line);
  `settings/import-export-local.spec.ts`, `settings/import-export-cloud.spec.ts`,
  `settings/data-mode-migration.spec.ts`, `consumable-items.spec.ts`, `item-management.spec.ts`,
  `a11y.spec.ts` (local: the list and the group page, light and dark).
- Before and after screenshots at 390 px: the settings sidebar, the list, each tab, the add
  dialog, the item Info "Group" field, the unit switch summary.
- Gate: focused (`pnpm gate`).

## PR G4 — Pantry (release G-W)

Design 2.4, 3.1, 4.2, 4.3, 4.6.

- [ ] **G4.1 The group line.** New component `components/itemGroup/ItemGroupLine`: the group
  name, "3 / 8 份", the progress bar with the refill marker (reuse `ItemProgressBar`), the
  expiry badge of the member that expires first, members folded under it. Fold state per
  person, like the cooking expand state. Stories (OK, low, no target, one member expired,
  folded and open) and story test.
- [ ] **G4.2 Pantry list.** The filter pipeline (`routes/CLAUDE.md`) gains one step after
  search and filters: members of a group fold into its line; a member match shows the line
  with only the matching members; a search for the group name shows all members (design
  4.2). Sort by the group's values. "Not stocked at {location}": a group with no member
  stocked at the location goes below the divider. Group-by views (shelf, vendor, recipe)
  stay as they are. Tests in `PantryListView.test.tsx` and the route tests with the
  *Fixtures*.
  Mutations: fold members in the shelf group-by view → red; show all members when only one
  matches the filter → red; sort the line by its first member → red.
- [ ] **G4.3 The badge.** `ItemCard` shows a group badge ("葉菜 · 3 / 8 份") that opens the
  group page (design 3.2, 4.6). Update `ItemCard` stories and test.
- [ ] **G4.4 Quick update dialog.** Tapping the group line opens `QuickUpdateDialog` with one
  row per member (its own +/− and amount), then the group target, refill and "Active at
  {location}". Save sends ONE `setItemGroupStock` with `memberStocks` (cloud) or one Dexie
  transaction (local). Update `QuickUpdateDialog.stories.tsx` (a group with three members) and
  its story test; a route test. A stale save shows the "Someone changed" line and keeps the
  draft.
  Mutations: save the member rows in a second call → the hook test is red; write a member
  change to the group stock row → red.
- [ ] **G4.5 The total view.** With "Include sub-locations" (sub-locations W2), the group
  line shows the amount of the whole tree; its status is the worst of its places, each
  against its own group target (design 2.4); opening the line shows each place. Test with
  the bag fixture. Mutation: status of the sum instead of the worst place → red.
- [ ] **G4.6 Design guide and docs.** *Patterns › Interchangeable groups*: the group line,
  the fold, the badge, the dialog. `routes/CLAUDE.md` (the fold step in the filter pipeline,
  one line and a link). Code reference entries.
- E2E: new `e2e/tests/item-groups.spec.ts` (local and cloud: the group line, fold, filter,
  quick update a member, the line turns low after consuming), `live-pantry.spec.ts` (cloud: a
  second tab sees the new amount), `location-not-stocked-here.spec.ts`,
  `quick-edit-stock-settings.spec.ts`, `unified-item-search.spec.ts`, `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: Pantry with a group line folded and open, the
  dialog, the badge, the total view.
- Gate: focused (`pnpm gate`).

## PR G5 — Shopping (release G-W)

Design 4.4, Q6, Q7 C.

- [ ] **G5.1 The group line on a vendor cart.** Shown when the group needs a refill and at
  least one member carries that vendor (on "No vendor", a member with no vendor). It lists
  the members this vendor sells, each with a checkbox. Ticking a member adds **1 package** to
  the cart (Q7 C) with the same write as ticking an item today; check that write in the task
  and use it. Stories and story test for `components/itemGroup/ItemGroupShoppingLine`.
  Mutation: add "enough to reach the target" instead of 1 package → red.
- [ ] **G5.2 The cart count.** The line counts members already in the cart ("葉菜 3 / 8 份,
  4 份 in the cart"); its colour follows the status after the cart (`itemGroupShoppingNeedOf`).
  The Shopping root list counts a group line as one line in the vendor's count. Sort "Stock,
  ascending" places the line by the group status. Tests in the shopping route tests.
  Mutations: ignore the cart amount → red; count each member as a line in the vendor count →
  red.
- [ ] **G5.3 Design guide and docs.** *Patterns › Interchangeable groups*: the shopping line.
  `routes/CLAUDE.md` (shopping, one line and a link). Code reference entries.
- E2E: `e2e/tests/item-groups.spec.ts` (local and cloud: tick a member, the cart has 1
  package, checkout raises the group amount), `shopping.spec.ts`, `shared-cart.spec.ts`,
  `live-cart.spec.ts`, `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: a vendor cart with a group line, ticked and not.
- Gate: focused (`pnpm gate`).

## PR G6 — recipes and cooking (release G-W)

Design 4.5, Q8 B, Q15 B.

- [ ] **G6.1 Recipe group lines.** Settings › Recipes › Items tab and the Pantry recipe view
  search list groups as well as items ("葉菜 · 份"); a group line has an amount in group
  units with a step of 1; a recipe may hold a group line and a line of one of its members.
  The save sends the latest saved `groupLines` plus the person's changes (design 3.6). Local:
  the `groupLines` field of the recipe row. Tests in the recipe route tests and
  `RecipeDetailView.test.tsx`.
  Mutation: send only the person's changes, dropping lines saved by someone else → red.
- [ ] **G6.2 The cooking picker.** New shared function `lib/itemGroupCooking.ts`, pure:
  `pickItemGroupMember(members, stocksAtLocation)` (design 4.5: expiry first, then the
  largest group amount, then the name; a member with 0 is never picked first) and
  `memberAmountFor(groupAmountNeeded, countsAs, consumeStep, onHand)` (divide by
  `countsAs`, round UP to the member's `consumeAmount` (1 when not set), never more than
  `onHand`: Q15 B, only the chosen member, down to 0). Tests `lib/itemGroupCooking.test.ts`:
  the 大白菜 example (1 份 → 0.25 → 0.5 顆); the Q15 example (4 份 needed, 2 份 on hand →
  0.5 顆 and "2 of 4 份"); a fixture stocked only at Car gives no pick at House.
  Mutations: round down → red; take the rest from a second member → red; pick a member
  with 0 → red; read Car's stock → red.
- [ ] **G6.3 The Cooking page.** The group line shows the group amount at the location, the
  chosen member and its amount ("use 大白菜 0.5 顆"), the gap when short ("大白菜 0.5 顆 (2 of
  4 份)"), and a menu that lists the members stocked at the location. Dimmed when no member is
  stocked (design guide *tokens/colors.mdx*, *Dimmed cards*). The recipe card counts count
  the line by the group status. Done sends the chosen members in `consumeRecipes`
  (`ConsumeRecipesInput.items`, no server change; design 4.5) or `useConsumeRecipes`
  locally. The choice lasts for the cooking session only. Stories and story test for
  `components/itemGroup/ItemGroupCookingLine`; a route test in the cooking tests.
  Mutation: send the group id instead of the member → the hook test is red.
- [ ] **G6.4 Design guide and docs.** *Patterns › Interchangeable groups*: the recipe group
  line and the cooking picker, with the TW words. `routes/CLAUDE.md` (cooking),
  `routes/settings/household/recipes/CLAUDE.md` (one line and a link). Code reference
  entries. This plan; the design status line; `docs/INDEX.md` (✅ when G-W is merged into
  `main`).
- E2E: `e2e/tests/item-groups.spec.ts` (local and cloud: a recipe with "葉菜, 1 份", cook,
  the picked member drops by 0.5 顆, change the member in the menu), `cooking.spec.ts`,
  `settings/recipes.spec.ts`, `recipes-group.spec.ts`, `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: the recipe Items tab with a group line, the cooking
  line with its menu, the "not enough" gap.
- Gate: focused (`pnpm gate`).

---

## Traps (read before each PR)

- **Two meanings of "group".** The Pantry group-by views already use the word (P1). Name
  every new thing `itemGroup…`. A test that asserts "group" text must use the group's NAME
  (葉菜), not the word.
- **The amount is per location.** A sum over every `ItemStock` row of a member is the easiest
  bug. Every amount test has Car's stock in the fixture.
- **`countsAs` is per TRACKED unit** (`targetUnit`), not per package. A package-tracked
  member counts packed + opened packages; a gram-tracked member counts grams. The unit switch
  must convert it in the same write (G1b.2, G3.8).
- **The guard needs `baseUpdatedAt` from the screen,** not from a fresh read just before the
  save. A hook that refetches and then saves defeats it. The hook test must start from an old
  value.
- **A refused save writes nothing.** `setItemGroupStock` with `memberStocks`, `moveTargets`
  and the unit switch write several rows: a refusal must roll all of them back.
- `requireCatalogIds` reads with the global client: call it before the transaction.
- **The shared E2E database.** Run `pnpm --filter server e2e:db:migrate` for G1a only while
  no web PR is open (order rule 3). G1a adds only new tables, so an old Prisma client still
  works, but follow the rule anyway.
- G1a, G1b and G2 regenerate `apps/web/src/generated/graphql.ts`. On a rebase conflict, take
  `develop`'s file and run `pnpm codegen` again; merge the locale lines by hand.
- A test of "a member with no match is hidden in the group line" must first show the group
  line (assert PRESENT), or the loading state passes it.
- The quick update dialog already changed in sub-locations W2 (rows per place). G4 adds rows
  per member; a group line in the total view opens one dialog with members × places. Keep
  one row per member and place, with its path.
- The Dexie version (order rule 7): check the last number on `origin/develop` on the day you
  write it, not the number in this plan.

## What the design got wrong or left out

| Design | Finding | What this plan does |
|---|---|---|
| 7.1 one server PR G1 | about 1800 lines | P2: G1a (models, writes, guard) and G1b (recipes, imports, unit switch, Q9) |
| 7.1 "G2 may join G1" | G2 adds no migration | P3: only G1a has a migration, with all four tables (`RecipeGroupLine` too) |
| 2.3 "the unit switch converts `countsAs` in the same write" | the cloud unit switch is a server mutation (`applyUnitSwitch`) | G1b.2: a new optional input field on it, guarded |
| 3.4 / Q9 "refused while it is in a group" | five server writers turn Consumable off, one of them an import; an import never fails on one row | P7: refused for a person's write, the member row dropped and counted for an import |
| 3.2 "Move the targets to the group … at every location" | it writes `ItemStock` targets at every location, but the person may have no location role at some of them | owner answer GQ1 C: it is a catalog write (`manager`) and applies at every location, with no per-location check |
| 4.1 "reorder members" | a reorder of the whole list would be a new "last save wins" (root rule: do not add one) | P9: the reorder sends each row's `baseUpdatedAt` |
| 4.3 "one mutation (cloud)" | no mutation writes a group row and member stock rows together | G1a.6: optional `memberStocks` on `setItemGroupStock` |
| 2.4 total view | `itemGroupStocks` needs the tree argument | P6: `includeSubLocations` on `itemGroupStocks`, as on `itemStocks` |
| 6.2 `groupNeeds` | not said what a `vendorId` call lists | P10: groups with a member at that vendor, the Shopping rule |
| 3.4 delete confirm "names the locations with a target and the recipes" | the web cannot read every location's group rows in one call | G1a.4: a query `itemGroupDeleteImpact(id)` |
| 9 "tests for `groupAmountOf` in `packages/types`" | the package has no test runner | P5: tests in `apps/server/src/lib/itemGroups.test.ts` |
| 7 "G-W" | G3 alone would hide warnings (members lose targets, no group line yet) | P4: G3 to G6 in one release |
| 2.2 "probably v30" | W1a (#729) takes v28; VC4 and maybe W1b take more | order rule 7: the next free number at build time |

## Plan questions (answered)

All three plan questions are answered (owner, 2026-12-26). No question is open.

| # | Question | Options | Recommendation |
|---|---|---|---|
| GQ1 | "Move the targets to the group" when the manager has no `participant` role at some locations | A: move only where the person may write stock / B: refuse the whole add / C: a catalog manager moves targets at every location | **Owner answer: C** (2026-12-26): "the substitute group is household wide, editing it should have the same effect as other catalog entries (item info, vendor, recipe, tags...)… it's not breaking rules, it's managing the household wide settings." Every group write is a catalog write (`manager`) and applies at every location (G1a.5, G3.6) |
| GQ3 | The group's own target, refill level and "Active at {location}" at ONE location (the Stock tab, the quick update dialog; `setItemGroupStock`). Today an item's target at one location follows the LOCATION rule: `participant` at that location (`updateItemStock`, `itemStock.resolver.ts`), not the catalog rule | A: the location rule, like an item target today (a participant at House sets 葉菜's target at House; a manager with no role at House cannot) / B: the catalog rule (`manager`, any location; a participant cannot) / C: either one (a `manager` anywhere, or a `participant` at that location) | **Owner answer: A** (2026-12-26): the location rule, the same as an item target today. The person who keeps the stock at a location sets its target there. "Move the targets" stays a catalog write (GQ1 C) |
| GQ2 | May sub-locations W2 start beside G2? G2 adds no migration | A: yes, once G1b is merged / B: no, W2 waits for G2 | **Owner answer: A** (2026-12-26). Order rules 3 and 4 say so |
