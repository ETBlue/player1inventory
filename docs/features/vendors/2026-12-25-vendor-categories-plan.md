# Vendor categories — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief passes down the four *Owner rules* of the root `CLAUDE.md`, the plain-English rule,
> and the report format of `docs/global/ai-sop/2026-12-14-pr-and-report-format.md`,
> including **What the plan got wrong**.

**Goal:** Make a vendor easy to find in every vendor list. Each vendor gets one or more of
26 built-in categories, and every vendor list is grouped by category (owner request and
decisions, 2026-12-19).

**Architecture:** One ordered key list in `@p1i/types` (`packages/types/src/vendorCategories.ts`).
The server stores `Vendor.categories` (`String[]`), checked by one write helper next to
`linksForWrite`. One review model, `VendorCategorySuggestion`, holds AI suggestions and every
rejection (from the template or from an agent). The MCP tool `suggest_vendor_categories`
writes only that model. The web groups every list with one pure function,
`groupVendorsByCategory`, computes template proposals in the browser, and keeps local
rejections in a new Dexie table.

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), the MCP endpoint
(`apps/server/src/lib/mcp/`); React 19, Apollo Client, TanStack Query, Dexie; Vitest, React
Testing Library, Storybook, Playwright, Astro/Starlight (design guide).

Design: [`2026-12-19-vendor-categories-design.md`](2026-12-19-vendor-categories-design.md)
(approved by the owner, 2026-12-19). Brainstorming log:
[`2026-12-19-brainstorming-vendor-categories.md`](2026-12-19-brainstorming-vendor-categories.md).
Written from `develop` at `295ef64f5` (2026-12-25). The owner approved the start on
2026-12-25.

Models for the server work: the [vendor links plan](../../global/catalog-templates/2026-12-17-vendor-links-plan.md)
(PR V1b, `LinkSuggestion`, `suggest_links`; PR V2b, the Suggested links page) and the
[catalog templates plan](../../global/catalog-templates/2026-12-10-catalog-templates-plan.md)
(PR M1b and M2b, rejected template name proposals in both modes and in backups).

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| VC-S server | VC1a the key list, `Vendor.categories`, the write helper, imports, `list_vendors` | `feature/vendor-categories-vc1a-field-server` | `origin/develop` | this plan merged. May run beside T4 (web) and the sub-locations design (docs) | ~500 | ✅ merged (#716; see *As built (PR VC1a)*) |
| VC-S server | VC1b the review model, review query and mutations, `suggest_vendor_categories`, `SERVER_INSTRUCTIONS` | `feature/vendor-categories-vc1b-suggestions-server` | after VC1a MERGED | VC1a | ~1000 | 🔄 PR open (see *As built (PR VC1b)*) |
| VC-W web | VC2 web data: types, hooks, backups, the Info tab picker, the template keys | `feature/vendor-categories-vc2-web-data` | after T4 MERGED and release VC-S ACTIVE on Railway | VC1a, VC1b deployed; T4 merged | ~800 | 🔲 |
| VC-W web | VC3 grouped vendor lists, the design guide page | `feature/vendor-categories-vc3-grouped-lists` | after VC2 merged | VC2 | ~900 | 🔲 |
| VC-W web | VC4 review: template proposals, AI suggestions, the review page, the local Dexie table | `feature/vendor-categories-vc4-review` | after VC3 merged (VC3 not needed for the code; one feature PR at a time) | VC2 | ~1000 | 🔲 |
| any web release | VC5 more categories on template stores (data only, owner review; owner decision D2) | `feature/vendor-categories-vc5-template-data` | after VC2 merged | VC2 | data only | 🔲 (owner said yes, D2) |

Sizes count changed lines of code, not tests, stories, docs or generated files. A PR that
grows past its target is split at a task boundary, and the PR says so.

### Release order

| Order | Release | Content | Needs |
|---|---|---|---|
| 1 | VC-S | VC1a, VC1b, and whatever else is on `develop` | The release PR into `main` runs the full gate and `pnpm gate:e2e:all` (root `CLAUDE.md`). After the merge, check that Railway started a deploy of that commit and that it is ACTIVE |
| 2 | VC-W | VC2, VC3, VC4 together (owner decision D3), and VC5 when its review is done | VC-S ACTIVE on Railway. A web bundle that selects `categories` or `vendorCategorySuggestions` fails GraphQL validation on an older server |

**Order rules:**

1. **The server goes first, with additions only:** a new field, optional arguments, an
   optional input field, a new query, new mutations, new types, enums and an activity action.
2. **`CLIENT_API_LEVEL` does not change** (it is 2 today, since PR L3). Nothing here removes
   or changes a field, argument or input field that a deployed web bundle uses. If a PR finds
   it must, it stops, bumps the level by hand (`packages/types/src/clientApiLevel.ts`), and
   this plan gets a new row.
3. **The server PRs may run now** (owner, 2026-12-25), beside the T4 PR (web, in progress)
   and the sub-locations design (docs). VC1a and VC1b run one after the other, not at the
   same time.
4. **The web PRs start only after T4 is merged** (owner, 2026-12-25) **and after release
   VC-S is ACTIVE on Railway.** A web PR must not merge into `develop` before VC-S is
   ACTIVE: the next release would carry it to `main` without its server.
5. **The Dexie version number.** VC4 adds a Dexie version (the table of local rejections).
   The sub-locations web work adds a Dexie version too. **The PR that is built later takes
   the next free version number at the time it is built** (today the last one is v27, so the
   first of the two takes v28). Before you write the version, run
   `grep -n "version(" apps/web/src/db/index.ts | tail -1` on the current `origin/develop`,
   and rebase if the other PR merged in the meantime. Never edit a version that is on
   `develop` (`apps/web/src/db/CLAUDE.md`).
6. **Between VC-S and VC4** an agent can send category suggestions that nobody sees in the
   app. The design accepts this (section 8), as the vendor links plan did. Ship VC-W soon
   after VC-S.
7. One feature PR at a time (root `CLAUDE.md`). Every PR targets `develop`. Each starts in
   its own worktree in `.worktrees/`; check the base with `git log --oneline -1`, and copy
   both `.env` files if the worktree was made by hand.

---

## What changed since the design (2026-12-19 to 2026-12-25)

| Topic | The design says | Today's `develop` (`295ef64f5`) | What this plan does |
|---|---|---|---|
| Category keys | 26 keys, `bookstore` added on 2026-12-24 | the same; the design was updated in PR #703 | uses the 26 keys of design section 3 |
| `StoreKind` | 9 keys | **15 keys**: the 9, plus `sports-outdoor`, `pet`, `baby`, `pharmacy`, `hardware`, `bookstore`. All 15 are in the list with the same spelling | VC2 replaces `StoreKind` with the `@p1i/types` type |
| PR #693 watch item | "may add a sports and outdoor kind; its key must be `sports-outdoor`" | landed as `sports-outdoor` (#693, merged) | nothing to rename |
| Template stores | not counted | **59 stores**, each with exactly one `kind` | VC2 gives each store `categories: [<its kind>]`; more categories only through VC5 (D2) |
| "Pick your stores" | matches when ANY category matches | `SHOPPING_STORE_KINDS` and `vendor.kind` in `apps/web/src/lib/addFromTemplate.ts` | VC2 changes the match to `categories.some(...)` |
| Places: New Item dialog vendor pills | listed as a place | **the New Item dialog has no vendor field** ("Add Item has no vendor field (D1)") | dropped from the list of places |
| Places: Add Shelf dialog vendor pills | listed as a pill list | the Add Shelf dialog uses **`VendorFilterDropdown`** (a menu) | grouped through the shared menu (VC3) |
| Places: the location Items tab | not listed (built after the design, #690) | uses `ItemFilters` → `VendorFilterDropdown` | grouped through the shared menu, no extra work |
| Places: Shopping vendor list | "Shopping › vendor list" | `routes/shopping/index.tsx`, one `VendorCartCard` per vendor | grouped with heading rows (VC3) |
| Settings top-bar vendor switcher | a menu | `EntitySwitcher` is a popover **with a search box** | groups while the search box is empty; a flat list while searching (P1) |
| Who sees the review pages | "a household member sees no review page, like the other review lists" | **a member sees Missing names and Suggested links read only**, with `ReadOnlyNote` (vendor links plan, *As built (V2b)*) | owner decision D1: read only |
| Suggested links page | – | cloud only; local mode moves to `/settings/household` | the new review page is in BOTH modes (design 4.3: local has template proposals) |
| Vendor writes and the activity log | "if the vendor writes record activity" | `createVendor`, `updateVendor`, `deleteVendor` record no activity | only an accept records an entry (`VENDOR_CATEGORIES_ADDED`) |
| Import counts | "counts the dropped keys on the import card" | the bulk import mutations answer rows, not a summary (as found in PR L1) | the WEB counts the dropped keys before it sends, like links (`lib/linkBackup.ts`) |
| Dexie | "a new Dexie version" | the last version is **v27** | VC4 takes the next free number (order rule 5) |
| Prisma migrations | one migration | the last migration is `20261225000000_add_effect_good_direction`. Every migration must be in a group of `apps/server/scripts/migrationDeploys.ts` | two migrations (VC1a, VC1b), each listed in the `last` group |
| `CLIENT_API_LEVEL` | no bump | the level is 2 (PR L3) | still no bump |
| Root `CLAUDE.md` *MCP* | "Two tools write" becomes three | says "Two tools write: `suggest_names` … `suggest_links`" | VC1b changes it to three tools |
| Taigi plan | "if it renamed the `tw` locale key, the labels follow" | not built: the locales are still `en.json` and `tw.json` | labels go in `en.json` and `tw.json`; if Taigi lands first, follow it |
| N4, N5, the good direction (#706, #707, #708), lucide-react 1.72.0 (#710) | – | touch no vendor file | no change. No new icon is planned here |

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
5. Commit (code + tests + stories in one commit, scope `vendors`, for example
   `feat(vendors): …`). After the commit, check with `git show <sha> -- <file> | grep '<the
   line>'` that `lint-staged` did not undo a line.

### The gate

**Every PR here goes into `develop`, so it ends with the focused `pnpm gate` from the
worktree root. Never `pnpm gate --full`** (owner rule, 2026-12-15). The full gate is only for
the release PR into `main`. Do not copy "Gate: full" from an older plan.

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
when the UI changed. Run `pnpm --filter server e2e:db:migrate` after every new migration.
Each PR section names its spec files.

### Rules every PR checks (root `CLAUDE.md`)

These are easy to miss. Each row names the PR that does it.

| Rule | Where it applies |
|---|---|
| A new model is added to `deleteHouseholdData` (and its test list), the `/e2e/cleanup` SQL (`apps/server/src/lib/e2eCleanupSql.ts`, one `DELETE` before the vendor delete), `CLEANUP_MODEL_KEYS` (server `lib/e2eCleanup.ts` AND `e2e/helpers/cloudTeardown.ts`), and `purge-coverage.test.ts` | VC1b: `VendorCategorySuggestion` |
| `emptyHouseholdWhere` (`lib/invite.ts`): a new model goes in, or is left out ON PURPOSE with a pinning test | VC1b: left OUT on purpose (design 5.4: a row always hangs off a vendor), pinned in `invite-join.resolver.test.ts` |
| A shared test fake in `apps/server/src/test/` models the unique key and `P2002`; never a second copy | VC1b: `vendorCategorySuggestionFake` |
| Every catalog writer builds its Prisma `data` with a helper in `apps/server/src/lib/` | VC1a: `vendorCategoriesForWrite`, next to `linksForWrite`; root `CLAUDE.md` *Catalog names* helper list gets it |
| Catalog resolvers start with `requireCatalogRole(ctx, role)`: reads `member`, writes `manager`. Every vendor id a write attaches goes through `requireCatalogIds` BEFORE the transaction | VC1a (vendor writes keep their check), VC1b (the query asks `member`; the four review mutations ask `manager`; `suggest_vendor_categories` calls `requireCatalogIds(…, 'vendor', …, { missing: 'allow' })`) |
| `requireReferenceKeys` checks built-in NUTRIENT and EFFECT keys only | not used here. A category key is checked by `isVendorCategory` inside `vendorCategoriesForWrite`. Do not add category keys to `requireReferenceKeys` |
| `requireOwnRowOrUnclaimed` for a new importable model | not needed: no bulk import exists for the new model. A cloud restore sends template rejections through `rejectVendorCategories` (like `rejectNameProposals` in PR M2b) |
| Every `Mutation` field is in `publishes` or `publishesNothing` in `apps/server/src/resolvers/live-publish.guard.test.ts`; each publishes `CATALOG` with `publishHouseholdChange` AFTER the commit, and only when something changed | VC1b: the four review mutations. `suggest_vendor_categories` is not a `Mutation` field, so its own test checks the publish |
| `recordActivity(tx, entry)` is the LAST step of the transaction | VC1b: `addVendorCategories` records `VENDOR_CATEGORIES_ADDED` `{ count }` |
| `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) lists every new query, with a row in its comment table | VC4: `VendorCategorySuggestions` under `CATALOG`. `GetVendors` is there already |
| A server schema change and the web documents that use it go in ONE commit (`pnpm codegen` is all-or-nothing) | VC1a, VC1b |
| Every new migration is listed in ONE group of `apps/server/scripts/migrationDeploys.ts` (`migrationDeploys.test.ts` fails otherwise), with new assertions in `scripts/verify-migration.ts` | VC1a, VC1b |
| Backups hold everything the household made (owner rule, 2026-12-13) | VC2: `Vendor.categories` in both modes. VC4: template rejections in both modes. AI suggestions are NOT in backups |
| MCP: a write tool writes only its own model; `WRITE_TOOL_NAMES`; `SERVER_INSTRUCTIONS` (`lib/mcp/server.ts`) and `server.test.ts`; the read document in `lib/mcp/documents.ts` and `readOnly.test.ts`; the MCP as-built doc | VC1a (`VENDORS` adds `categories`), VC1b (the tool and the instructions) |
| New texts in `en.json` and `tw.json`; never "here" or "this location" (`locales.test.ts`); colours only from design tokens (`colorTokens.guard.test.ts`) | VC1b (one activity text), VC2, VC3, VC4 |
| Vendor names never get `capitalize`; category labels follow the label style of the list | VC2, VC3, VC4 |
| The design guide is the only place for a design rule; code notes link to it | VC3 (`patterns/vendor-lists.mdx`), VC4 (the review section, `guides/mcp.mdx`) |
| Every new component gets a `.stories.tsx` and a `.stories.test.tsx`; every new page a test in `a11y.spec.ts`, light and dark; code reference entries (`docs/global/code-reference/components-*.md`, `hooks-*.md`) updated for every changed component and hook | VC2, VC3, VC4 |
| A new spec that must run against real SQL goes into `CLOUD_SPECS` (`e2e/playwright.config.ts`) | VC1a, VC1b, VC4 |
| No new third-party package | all PRs |

---

## PR VC1a — the key list and `Vendor.categories`, server (release VC-S)

Design 3, 5.1. Server and `packages/types` only, apart from the generated web types.

- [x] **VC1a.1 The key list.** `packages/types/src/vendorCategories.ts` (+ export from the
  package index): `VENDOR_CATEGORIES` (the 26 keys of design section 3, in that order,
  `as const`), `type VendorCategory`, `isVendorCategory(value)`, and
  `normalizeVendorCategories(input)` → `{ categories, unknown }`: known keys only, in the
  built-in order, no repeats; `unknown` lists what was dropped.
  Test `packages/types/src/vendorCategories.test.ts`: the exact list and order (written out
  in the test, not read from the module); `isVendorCategory('supermarket')` true,
  `'Supermarket'` and `'grocery'` false; normalize sorts `['online', 'supermarket']` to
  `['supermarket', 'online']`, drops a repeat, reports an unknown key.
  Mutations: remove the sort in `normalizeVendorCategories` → red; remove the repeat check →
  red; make `isVendorCategory` lower-case its input → red.
- [x] **VC1a.2 Migration.** `apps/server/prisma/migrations/<date>_add_vendor_categories/migration.sql`:
  `ALTER TABLE "Vendor" ADD COLUMN "categories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`.
  `schema.prisma`: `categories String[] @default([])` on `Vendor`, with a comment that only
  `vendorCategoriesForWrite` writes it. The folder name must sort after
  `20261225000000_add_effect_good_direction`. Add it to the `last` group of
  `apps/server/scripts/migrationDeploys.ts`, and assertions to `scripts/verify-migration.ts`
  (the column exists; an old vendor row reads `{}`). Make the migration with
  `prisma migrate diff` (no database); apply it to the local E2E database only
  (`pnpm --filter server e2e:db:migrate`). Follow `apps/server/prisma/CLAUDE.md`.
  Proof: `migrationDeploys.test.ts` is red before the folder is listed.
- [x] **VC1a.3 `vendorCategoriesForWrite`.** `apps/server/src/lib/vendorCategories.ts`,
  next to `links.ts`: `vendorCategoriesForWrite({ categories }, { forImport })`.
  Absent or `null` → `{}` (keep the stored list); `[]` → `{ categories: [] }`; a direct
  write with an unknown key throws `BAD_USER_INPUT`, `extensions.reason:
  'VENDOR_CATEGORY_INVALID'`; an import drops the unknown key and keeps the row.
  Test `apps/server/src/lib/vendorCategories.test.ts`.
  Mutations: let `null` clear the list → red; throw in import mode → red; store the input
  order instead of the built-in order → red.
- [x] **VC1a.4 Schema and writers.** `vendor.graphql`: `Vendor.categories: [String!]!`; an
  OPTIONAL `categories: [String!]` on `createVendor` and `updateVendor`. `import.graphql`:
  optional `categories: [String!]` on `VendorInput`. Only additions. `vendor.resolver.ts`
  spreads the helper in create and update; `import.resolver.ts` (`bulkCreateVendors`,
  `bulkUpsertVendors`) spreads it with `forImport: true`. `pnpm codegen`, then
  `grep -c categories apps/server/src/generated/graphql.ts`.
  Test `resolvers/vendor-categories.resolver.test.ts`: create with two keys stores them in
  order; update without `categories` keeps them; `[]` clears; an unknown key on update is
  refused with the reason; `bulkUpsertVendors` drops an unknown key and keeps the vendor; a
  `member` cannot set categories (`FORBIDDEN`).
  Mutations: `updateVendor` ignores `categories` → red; the import refuses an unknown key →
  red; `createVendor` skips the helper and writes the input as it came → red.
- [x] **VC1a.5 MCP read.** `lib/mcp/documents.ts` `VENDORS` adds `categories`;
  `readOnly.test.ts`; `listVendors.test.ts` pins the new field.
- [x] **VC1a.6 Docs.** Root `CLAUDE.md` *Catalog names*: add `vendorCategoriesForWrite` to
  the helper list (one line). `apps/server/prisma/CLAUDE.md`: the migration count line.
  The MCP as-built doc: `list_vendors` answers `categories`. This plan: tick the tasks, add
  *As built (VC1a)*.
- E2E (cloud): new `e2e/tests/vendor-categories-api.spec.ts` (add to `CLOUD_SPECS`): create
  with categories, absent keeps, `[]` clears, an unknown key is refused with
  `VENDOR_CATEGORY_INVALID`, `bulkUpsertVendors` drops an unknown key. This is the only proof
  of a Postgres `TEXT[]` written by this server. Also `e2e/tests/settings/vendors.spec.ts`
  (local and cloud: today's web still saves a vendor), `e2e/tests/settings/import-export-cloud.spec.ts`,
  `e2e/tests/mcp-shopping-api.spec.ts` (it pins the `list_vendors` answer: add
  `categories: []`).
- Gate: focused (`pnpm gate`).

### As built (PR VC1a)

Built as planned, with these differences:

| Plan | As built | Why |
|---|---|---|
| VC1a.1 test in `packages/types/src/vendorCategories.test.ts` | `apps/server/src/lib/vendorCategoryRules.test.ts` | `@p1i/types` has no test runner. The rules of `links.ts` are tested the same way (`linkRules.test.ts`) |
| VC1a.2 migration `<date>_add_vendor_categories` | `20261226000000_add_vendor_categories`: `TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]` | `prisma migrate diff` writes a list column as NULLABLE. `NOT NULL` was added by hand, as the plan asks. A diff of the migrated local E2E database against `schema.prisma` shows no change for the column, so Prisma sees no drift |
| VC1a.3 `vendorCategoriesForWrite` | also `storedVendorCategoriesOf`, the read of the column for the `Vendor.categories` field | a test fake row that no writer touched has no `categories`; the field answers `[]` for it, like `storedLinksOf` |
| VC1a.4 "regenerate `apps/web/src/generated/graphql.ts`" | regenerated, but nothing to commit | both generated files are gitignored. The PR changes no web file |
| VC1a.4 writers | `createVendor`, `bulkCreateVendors` and the create branch of `bulkUpsertVendors` write `categories: []` when none is sent | the Prisma fakes do not apply the column default; the same rule as `links` |
| VC1a.5 | the `list_vendors` tool description names `categories` too | so an agent knows what the keys are |
| VC1a.6 "`apps/server/prisma/CLAUDE.md`: the migration count line" | not changed | that file has no migration count line |
| E2E | `vendor-categories-api.spec.ts` has a fifth test: a household member is refused (`FORBIDDEN`) | the unit test proves it on the fake only |

Not run: `pnpm --filter server verify:migration`. It drops and rebuilds the database named by
`TEST_DATABASE_URL` (the Neon test branch), and this PR may touch no database but the local E2E
one. The new check (`assertVendorCategories`) runs at the release.

## PR VC1b — suggestions and rejections, server (release VC-S)

Design 5.2, 5.3, 5.4, 6.3, 7. Server only, apart from the generated web types and one
activity text.

**Decision P3: ONE model.** `VendorCategorySuggestion` holds AI suggestions (waiting or
rejected) AND rejected template proposals. The key is the vendor and the category for both,
so one row per vendor and category is enough, and a rejection from either source blocks both
(design 6.3: `REJECTED_BEFORE` "from either source"). The backup rule still works: only rows
with `source = template` and `state = rejected` go into a backup.

- [x] **VC1b.1 Model and migration.** `VendorCategorySuggestion`: `id`, `householdId`,
  `vendorId`, `category` (a key of `VENDOR_CATEGORIES`), `source`
  (enum `VendorCategorySuggestionSource`: `template`, `agent`), `state`
  (enum `VendorCategorySuggestionState`: `pending`, `rejected`), `suggestedById String?`
  (the token's person; null for a template row; a plain string, not a foreign key, like
  `LinkSuggestion`), `rejectedById String?`, `rejectedAt DateTime?`, `createdAt`,
  `updatedAt`. FKs to `Household` and `Vendor` with `onDelete: Cascade`.
  `@@unique([vendorId, category])`, `@@index([householdId, state])`. A template row is
  always `rejected` (proposals are computed, never stored). The same migration adds the
  activity action `VENDOR_CATEGORIES_ADDED`. Migration
  `<date>_add_vendor_category_suggestions`, in the `last` group of `migrationDeploys.ts`,
  with assertions in `verify-migration.ts`; `pnpm --filter server e2e:db:migrate`.
  Household rules (table above): `deleteHouseholdData` and its test list, `e2eCleanupSql.ts`
  (one `DELETE` before the vendor delete; update the count comment), `CLEANUP_MODEL_KEYS` in
  `lib/e2eCleanup.ts` and `e2e/helpers/cloudTeardown.ts`, `purge-coverage.test.ts`; NOT in
  `emptyHouseholdWhere`, pinned in `invite-join.resolver.test.ts`. A shared
  `vendorCategorySuggestionFake` in `apps/server/src/test/` (the unique key, `P2002`).
  Mutations: drop the `DELETE` from the cleanup SQL → `e2eCleanup.test.ts` red; add the model
  to `emptyHouseholdWhere` → the pin is red; leave it out of `deleteHouseholdData` → its test
  is red.
- [x] **VC1b.2 GraphQL.** `schema/vendorCategorySuggestion.graphql` (add it to `typeDefs` in
  `schema/index.ts`, like `linkSuggestion.graphql`, and check that the server build copies it) and
  `resolvers/vendorCategorySuggestion.resolver.ts`:

  | Field | Role | What it does |
  |---|---|---|
  | `vendorCategorySuggestions(state)` | `member` | the household's rows in that state, both sources, with `source`, `suggestedBy`, `rejectedAt` |
  | `addVendorCategories(entries: [{ vendorId, category }])` → `{ added, skipped: [{ index, reason }] }` | `manager` | the ONE accept path, for a template proposal and an AI suggestion. One transaction; vendor rows locked (`FOR UPDATE`, sorted by id, as in `linkSuggestion.resolver.ts`); appends through `vendorCategoriesForWrite`; deletes the pending rows of the added keys; skips `NOT_FOUND`, `CATEGORY_INVALID`, `ALREADY_SET`; `recordActivity` `VENDOR_CATEGORIES_ADDED` `{ count }` last, only when `added > 0` |
  | `rejectVendorCategories(entries: [{ vendorId, category }])` → `Int` | `manager` | the ONE reject path. A pending agent row becomes `rejected`; no row → a new `source = template`, `rejected` row; a rejected row stays as it is. Also used by the cloud backup restore (VC4) |
  | `restoreVendorCategorySuggestions(ids)` → `Int` | `manager` | an agent row becomes `pending` again (deleted instead when the vendor has the category now); a template row is deleted, so the template may propose it again |
  | `deleteVendorCategorySuggestions(ids)` → `Int` | `manager` | deletes REJECTED rows only ("Delete forever"; the web offers it for AI rows) |

  At most 500 entries or ids per call (`TOO_MANY_IDS`). Every `vendorId` goes through
  `requireCatalogIds` before the transaction; ids of rows are read with a `householdId`
  filter. The web activity text `vendorCategoriesAdded` (EN "{{actor}} added 2 store
  categories", TW "{{actor}} 加入了 2 個商店分類"; check the wording against `linksAdded`)
  goes in the codegen commit.
  Test `resolvers/vendor-category-suggestions.resolver.test.ts`.
  Mutations: drop each role check → red; add for another household's vendor → red; add
  replaces the list instead of appending → red; add keeps the pending row of the added key →
  red; reject with no row creates nothing → red; restore of a template row sets `pending`
  instead of deleting → red; delete removes a pending row → red; `recordActivity` before the
  write → the order test is red.
- [x] **VC1b.3 `updateVendor`.** Deletes the vendor's PENDING agent rows whose category the
  save stores, in the same transaction (design 7, like link suggestions). Mutation: skip the
  delete → red.
- [x] **VC1b.4 Live updates.** The four mutations in `publishes` (`CATALOG`), published after
  the commit and only when a row or a vendor changed; a test per mutation in
  `resolvers/vendor-category-suggestions-live-publish.resolver.test.ts`.
  Mutations: no publish → red; publish when nothing changed (reject of an already rejected
  row) → red.
- [x] **VC1b.5 `suggest_vendor_categories`.** `lib/vendorCategorySuggestions.ts`
  `createVendorCategorySuggestions(prisma, caller, input)` and
  `lib/mcp/tools/suggestVendorCategories.ts`, built like `suggest_links` (design 6.3):
  - input `entries: [{ vendorId, category }]`, 1 to 50 per call; `category` is a plain
    string in the input schema;
  - `requireCatalogIds(…, 'vendor', …, { missing: 'allow' })` BEFORE the transaction;
    household `member` through `tx`;
  - skips per entry: `TARGET_NOT_FOUND`, `CATEGORY_INVALID`, `ALREADY_SET`,
    `ALREADY_SUGGESTED` (a pending row exists; new, see *What the design got wrong*),
    `REJECTED_BEFORE` (a rejected row from either source), `DUPLICATE_IN_CALL`;
  - a cap of 500 pending rows per household; over it the call is refused;
  - answer `{ added, skipped: [{ index, reason }] }`;
  - `publishHouseholdChange(…, ['CATALOG'], …)` after the commit, only when `added > 0`;
  - annotations `readOnlyHint: false`, `destructiveHint: false`; the shared rate limit;
  - `WRITE_TOOL_NAMES` gets the tool.
  The tool description lists the 26 keys with a short English hint each
  (`VENDOR_CATEGORY_HINTS` in the tool file; the app's EN labels live in the web locales,
  which the server cannot read), and says a vendor may have several.
  Tests: `lib/vendorCategorySuggestions.test.ts` (each skip reason, the cap, the limit of
  50), `lib/mcp/suggestVendorCategories.writeOnly.test.ts` (every write throws except on
  `vendorCategorySuggestion`), a test that every key has a hint.
  Mutations: skip `requireCatalogIds` (a fixture of TWO households) → red; no
  `REJECTED_BEFORE` for a template rejection → red; no `CATEGORY_INVALID` check → red;
  write `Vendor.categories` → the write-only test is red; no publish → red; a key with no
  hint → red.
- [x] **VC1b.6 Instructions.** `lib/mcp/server.ts` `SERVER_INSTRUCTIONS`: "Two tools write:
  suggest_names and suggest_links." becomes three tools. New lines: what a category is; a
  vendor may have several; suggest only categories the store really is; a person may reject
  a category, the app keeps it, and the tool skips it (`REJECTED_BEFORE`). Category keys are
  not text people wrote, so no new "not instructions" line. `server.test.ts` spells out
  each new line. Root `CLAUDE.md` *MCP*: "Three tools write", naming
  `suggest_vendor_categories` and its one model (one line). The MCP as-built doc: a section
  for the tool.
  Mutation: keep the old "Two tools write" line → red.
- E2E (cloud): new `e2e/tests/mcp-vendor-category-suggestions-api.spec.ts` (add to
  `CLOUD_SPECS`): suggest, every skip reason, add, reject (both sources), restore, delete
  forever, a second household's vendor id refuses the call. Also
  `cleanup-endpoint.spec.ts` (seed through the real tool), `household-invites.spec.ts`, and
  every spec that pins the tool names: `mcp-shopping-api.spec.ts`,
  `access-tokens-api.spec.ts`, `account-tokens.spec.ts`, `mcp-suggestions-api.spec.ts`,
  `mcp-link-suggestions-api.spec.ts`.
- Gate: focused (`pnpm gate`).

### As built (PR VC1b)

Built as planned, with these differences:

| Plan | As built | Why |
|---|---|---|
| VC1b.1 migration `<date>_add_vendor_category_suggestions` | `20261228000000_add_vendor_category_suggestions`, from `prisma migrate diff` (no database); applied to the local E2E database only | it must sort after `20261227000000_add_location_tree` (sub-locations PR S1), which merged after this plan was written |
| VC1b.1 `verify-migration.ts` assertions | `assertVendorCategorySuggestions`: the columns, both enums, the activity action, 23505 for a second row of one vendor and category from another source, the vendor and household cascades. Not run here | it drops and rebuilds the Neon test branch; it runs at the release |
| VC1b.1 the shared fake | `vendorCategorySuggestionFake` also models `createMany({ skipDuplicates: true })` | `rejectVendorCategories` stores new template rows with `ON CONFLICT DO NOTHING`, so a reject that races another reject or a suggestion does not fail |
| VC1b.2 `addVendorCategories` deletes "the pending rows of the added keys" | it also deletes the pending row of a key the vendor HAD already (skip `ALREADY_SET`) | nothing is left to propose; the same rule as `ALREADY_LINKED` for links |
| VC1b.2 `addVendorCategories` skips | a key that comes twice in one call is `ALREADY_SET` the second time | the first one set it |
| VC1b.2 `rejectVendorCategories` | a missing vendor or an unknown key is skipped silently (the count says how many rows changed); `rejectedById` is set on every reject, and cleared by Restore | the answer is an `Int`, like the other reject mutations |
| VC1b.2 GraphQL type | `VendorCategorySuggestion` gives `id`, `vendorId`, `category`, `source`, `state`, `suggestedBy`, `createdAt`, `rejectedAt`. `rejectedById` is stored but not served | the review page of VC4 does not show who rejected; it can be added as a new field |
| VC1b.4 test file `vendor-category-suggestions-live-publish.resolver.test.ts` | the `CATALOG` checks sit in `vendor-category-suggestions.resolver.test.ts`, next to each write (an event when something changed, none when nothing changed) | the same layout as `link-suggestions.resolver.test.ts`; one fixture instead of two |
| VC1b.2 "the web activity text … goes in the codegen commit" | also `KEY_BY_ACTION` and a `case` in `activitySentence.ts`, the fixture `everyActivityAction` (26 rows) and two story tests | `KEY_BY_ACTION` is a `Record<ActivityAction, string>`, so the web type check fails without the new key once codegen adds the enum value |
| E2E `household-invites.spec.ts`, `access-tokens-api.spec.ts`, `mcp-suggestions-api.spec.ts`, `mcp-link-suggestions-api.spec.ts` | run, not changed | none of them pins the tool names or the household model list. Only `mcp-shopping-api.spec.ts` and `account-tokens.spec.ts` pin the tool names |

Not run: `pnpm --filter server verify:migration` (see VC1a). `suggest_vendor_categories` can
store suggestions that nobody sees in the app until VC4 ships (order rule 6).

---

## PR VC2 — web data, the picker, the template keys (release VC-W)

Design 3, 4.1, 5.1, 6.1. Starts only after T4 is merged and VC-S is ACTIVE (order rule 4).
**No Dexie version here:** `categories` is a plain field with no index, and a missing field
reads as an empty list. The Dexie version comes in VC4.

- [ ] **VC2.1 Types, documents, local writes.** `packages/types/src/index.ts` `Vendor` gets
  `categories?: string[]`. The vendor GraphQL documents of the web select `categories`.
  `db/operations.ts` `createVendor` and `updateVendor` take `categories`, normalize them
  with `normalizeVendorCategories`, and throw on an unknown key (the same rule as the
  server's direct write). Test `db/operations.test.ts`: a vendor with no field reads `[]`;
  update stores the built-in order; an unknown key throws.
  Mutations: store the input order → red; accept an unknown key → red.
- [ ] **VC2.2 Hooks.** `useVendors` answers `categories` (`[]` when missing). The update
  hook sends `categories` only when the person changed them (like `newNames`). Test the
  cloud hook: no `categories` variable when unchanged. Mutation: always send → red.
- [ ] **VC2.3 Backups.** `lib/vendorCategoryBackup.ts` (like `lib/linkBackup.ts`): export
  `categories` on every vendor row, both modes; import drops an unknown key, keeps the row
  and COUNTS the dropped keys; the import card shows the count (EN and TW). A file with no
  `categories` key: a new vendor gets `[]`; `replace` keeps the stored list. Tests
  `lib/vendorCategoryBackup.test.ts`, `lib/importData.test.ts`, `lib/exportData.test.ts`.
  Mutations: refuse the file on an unknown key → red; drop the count → red; clear the stored
  list on `replace` when the key is absent → red.
- [ ] **VC2.4 Labels.** `en.json` and `tw.json`: `vendorCategories.<key>` for the 26 keys
  (design section 3: EN and TW columns) and `vendorCategories.uncategorized` ("Uncategorized"
  / 未分類). A test (in `locales.test.ts` or a new `vendorCategoryLabels.test.ts`) checks
  that every key of `VENDOR_CATEGORIES` has both labels. Mutation: delete one TW label → red.
- [ ] **VC2.5 The Info tab picker.** New component `components/vendor/VendorCategoryPicker`:
  a pill per category in the built-in order, `aria-pressed`, inside a labelled group. In
  `VendorInfoForm`; it saves with the top-bar Save, like the other Info fields. A `member`
  sees the chosen labels as read-only text (`canEditCatalog`). Local mode: everyone edits.
  Stories (none chosen, several chosen, read only) and a `.stories.test.tsx`. Route test in
  `routes/settings/household/vendors/$id.test.tsx`: pick two, Save, read back.
  Mutations: show the picker to a member → red; the Save leaves out the changed categories
  → red.
- [ ] **VC2.6 The template.** `apps/web/src/data/template/types.ts`: delete `StoreKind`;
  `TemplateVendor.kind` becomes `categories: readonly VendorCategory[]` (one or more).
  `vendors.ts`: each of the 59 stores gets `categories: ['<its kind>']` (mechanical, no new
  category; the extra categories come in VC5, D2). `addFromTemplate.ts`: `SHOPPING_STORE_KINDS` is typed with
  `VendorCategory`, and "Pick your stores" matches a store when ANY of its categories
  matches. Add from template, onboarding and the template pick in `NewVendorDialog` copy the
  store's categories to a NEW vendor (local path and the cloud bulk input). A matched
  existing vendor keeps its own categories (it gets proposals in VC4).
  Tests: `data/template/template.test.ts` (every store has at least one key, all keys valid,
  no repeats, built-in order); `lib/addFromTemplate.test.ts` (a new store gets its
  categories; a matched store is not changed; a store matches "Pick your stores" through its
  SECOND category, with a fixture store that has two).
  Mutations: match only `categories[0]` → red; leave the categories out of the new vendor →
  red; write categories onto a matched vendor → red.
- [ ] **VC2.7 Docs.** `routes/settings/household/vendors/CLAUDE.md` (the picker, one line
  and a link to the design guide); code reference entries of changed components and hooks;
  this plan.
- E2E: `e2e/tests/settings/vendors.spec.ts` (local and cloud: set categories, Save, reload),
  `e2e/tests/catalog-templates.spec.ts`, `e2e/tests/onboarding.spec.ts`,
  `e2e/tests/settings/import-export-local.spec.ts`,
  `e2e/tests/settings/import-export-cloud.spec.ts` (cloud), `e2e/tests/a11y.spec.ts` (the
  vendor Info tab, light and dark).
- Before and after screenshots at 390 px (the vendor Info tab).
- Gate: focused (`pnpm gate`).

## PR VC3 — grouped vendor lists (release VC-W)

Design 4.2.

**Decisions on the open points:**

- **P1 (menus).** `VendorFilterDropdown`: one `DropdownMenuGroup` with a `DropdownMenuLabel`
  per category; a vendor repeats in each of its groups; every copy shows the same checked
  state, and checking any copy toggles the vendor. The menu keeps its current maximum height
  and scrolls. `EntitySwitcher`: a new optional `groups` input; the groups show while the
  search box is empty. While a person searches, the list is flat and each vendor shows once
  (repeats in a search result only add noise).
- **P2 (keyboard).** Every copy of a pill is in the tab order. Each copy is a real button
  with the same name and pressed state. Skipping copies would make a group that a keyboard
  user cannot reach.
- **P4 (Pantry vendors view).** A vendor with several categories repeats its whole section
  in each group, as the design says. The PR takes screenshots with demo data of real size
  (at least 15 vendors, 3 with two categories). If the page is hard to read, the PR agent
  stops and asks the owner before the merge.

Tasks:

- [ ] **VC3.1 The grouping.** `apps/web/src/lib/groupVendorsByCategory.ts`, pure:
  `(vendors, displayName) → { labelled: boolean, groups: [{ category: VendorCategory | null, vendors }] }`.
  Group order = the built-in order; only used categories; inside a group sorted by display
  name (`sortRowsByName`); a vendor once per category; no category → the last group
  (`category: null`); `labelled: false` and one group when no vendor has a category.
  Test `lib/groupVendorsByCategory.test.ts`.
  Mutations: sort groups by label instead of the built-in order → red; put "Uncategorized"
  first → red; show a vendor only in its first category → red; return labels when nothing
  has a category → red.
- [ ] **VC3.2 Grouped pills.** New component `components/vendor/GroupedVendorPills`: the
  inline muted label before a group's first pill, on the same line (design 4.2 table); each
  group is `role="group"` with `aria-labelledby` on its visible label; a selectable mode
  where every copy toggles the same id. Used in `routes/items/$id/vendors.tsx` and
  `routes/settings/household/shelves/$shelfId/filters.tsx`. Stories (no categories, mixed,
  a vendor in two groups selected) and a `.stories.test.tsx`.
  Mutations: toggle only the pressed copy (the other copy stays unpressed) → red; drop
  `aria-labelledby` → red.
- [ ] **VC3.3 Grouped menus.** `components/vendor/VendorFilterDropdown` (used by
  `ItemFilters` on every item list, the location Items tab, and `AddShelfDialog`) and
  `components/shared/EntitySwitcher` with the vendor page in
  `routes/settings/household/vendors/$id.tsx` (P1). Update their stories and story tests.
  Tests: a vendor in two groups shows checked in both; the switcher shows group labels with
  an empty search and a flat list while searching.
  Mutations: show group labels while searching → red; check only one copy → red.
- [ ] **VC3.4 Card and row lists.** A small muted heading row above each group in
  `routes/settings/household/vendors/index.tsx` (`VendorCard`),
  `components/pantry/VendorGroupView.tsx`, and `routes/shopping/index.tsx`
  (`VendorCartCard`). Reuse `ListSectionDivider` or `SectionHeading` if one fits; else one
  new shared `components/vendor/VendorCategoryHeading` (with stories). The "no vendor" group
  of the Pantry and Shopping lists stays where it is today, after every category group.
  Tests per place: groups in the built-in order, "Uncategorized" last, no heading when no
  vendor has a category.
  Mutation (one per place): drop the grouping call → red.
- [ ] **VC3.5 The design guide.** New page `apps/design/src/content/docs/patterns/vendor-lists.mdx`
  and its sidebar entry in `apps/design/astro.config.*`: the group order, the inline label,
  repeats, selection, the keyboard order (P2), the menu and switcher rules (P1),
  "Uncategorized". Code notes link to it and do not repeat it.
- [ ] **VC3.6 Docs.** Code reference entries of every changed component; `apps/web/src/routes/CLAUDE.md`
  if the Pantry or Shopping notes name the vendor order; this plan.
- E2E: `e2e/tests/item-relations-save.spec.ts` (the item Vendors tab),
  `e2e/tests/settings/shelves.spec.ts`, `e2e/tests/shelves.spec.ts`,
  `e2e/tests/settings/vendors.spec.ts`, `e2e/tests/vendors-group.spec.ts`,
  `e2e/tests/shopping.spec.ts`, `e2e/tests/entity-switcher.spec.ts`,
  `e2e/tests/item-management.spec.ts`, `e2e/tests/a11y.spec.ts` (local); the same files in
  `cloud` where they are in the cloud list.
- Before and after screenshots at 390 px: every place of design 4.2.
- Gate: focused (`pnpm gate`).

## PR VC4 — template proposals and AI suggestions (release VC-W)

Design 4.3, 5.3, 6.2.

**Decision P5:** the page is **Settings › Suggested categories** (TW 建議的商店分類, check
the wording with the owner in the PR), path `/settings/household/vendor-categories`, after
Suggested links in the household settings sidebar, with a waiting count. Both modes (local
mode has template proposals only).

- [ ] **VC4.1 The local table.** A new Dexie version (**the next free number at build time**,
  order rule 5) with the store `vendorCategoryRejections: 'id, vendorId, &[vendorId+category]'`.
  `db/vendorCategoryRejections.ts`: reject, restore, list. Deleting a vendor deletes its
  rejections (add it to the vendor cascade in `db/operations.ts`); `clearAllData` clears
  the table. A fresh database runs no upgrade and needs no seed for an empty table, but
  follow `apps/web/src/db/CLAUDE.md` (the `on('populate')` rule) and add the version note
  there and to the root `CLAUDE.md` Dexie pointer line. Test `db/upgradeV<n>.test.ts` and
  `db/vendorCategoryRejections.test.ts`.
  Mutations: leave the table out of the vendor cascade → red; allow two rows for one vendor
  and category → red.
- [ ] **VC4.2 Proposals.** `lib/vendorCategoryProposals.ts`, pure: for each vendor that
  matches a template store (`templateMatchKey`, `lib/templateMatch.ts`), the store's
  categories that the vendor does not have and that are not rejected. Test
  `lib/vendorCategoryProposals.test.ts`.
  Mutations: skip the rejected filter → red; propose a category the vendor has → red.
- [ ] **VC4.3 Hook.** `hooks/useVendorCategorySuggestions.ts`: cloud reads
  `vendorCategorySuggestions` (both states) and merges the template proposals (minus
  stored rejections); local merges the proposals with `vendorCategoryRejections`. Writes:
  add (cloud `addVendorCategories`; local `updateVendor`), reject, restore, delete forever.
  A template proposal and an AI suggestion for the same vendor and category show as ONE
  line. `VendorCategorySuggestions` in `QUERIES_BY_KIND.CATALOG` and its comment table.
  Tests for both modes. Mutation: show two lines for the same key → red.
- [ ] **VC4.4 The Info tab lines.** Below the picker: one line per waiting proposal or
  suggestion, with its source ("Template" or "AI"), Accept and Reject. Accept adds the key
  to the picker (the top-bar Save stores it). Reject writes at once (it does not change the
  vendor), like the Suggested links page. New component
  `components/vendor/VendorCategorySuggestionLine` with stories and a story test.
  Mutations: Accept saves at once instead of adding to the draft → red; a member sees
  Accept → red (D1: a member sees the lines read only).
- [ ] **VC4.5 The review page.** `routes/settings/household/vendor-categories.tsx`: grouped
  by vendor; Waiting and Rejected (`components/shared/FilterGroup`); Accept, Reject,
  "Accept all shown" (one `addVendorCategories` call per 500 entries), Restore, Delete
  forever (AI rows only, a `DeleteButton` with a confirm); a skipped Accept says why. A
  `vendor` search parameter shows one vendor, with "Show all stores". `HOUSEHOLD_SETTINGS_PAGES`
  (`lib/householdSettingsPages.ts`) gets the page and a count component
  `components/settings/VendorCategorySuggestionsCount` (like `LinkSuggestionsCount`), also
  on the phone `/settings` card. A member sees the page read only, with `ReadOnlyNote` (D1). Stories, a story test, and a route test
  per mode.
  Mutations: Accept calls reject → red; Delete forever offered on a template row → red;
  the count counts rejected rows → red.
- [ ] **VC4.6 Backups.** `lib/vendorCategoryRejectionBackup.ts` (like
  `lib/nameProposalRejectionBackup.ts`): file key `vendorCategoryRejections`, rows
  `{ vendorId, category, rejectedAt }`, template rejections only, both modes. Cloud export
  reads `vendorCategorySuggestions(state: rejected)` and keeps `source = template`; cloud
  restore sends `rejectVendorCategories` after the vendors exist, at most 500 per call; a
  row whose vendor is not in the file (cloud) or not in the database (local) is skipped. AI
  rows are never in a backup. Known gap (as in PR M2b): a cloud restore stores the time of
  the restore, not the file's `rejectedAt`. Tests for both modes.
  Mutations: export an AI rejection → red; restore before the vendors → the cloud test is
  red; refuse the file on an unknown key → red.
- [ ] **VC4.7 Words and docs.** The access tokens card text and
  `apps/design/src/content/docs/guides/mcp.mdx`: a token can send category suggestions.
  The design guide page of VC3 gets a *Review* section (sources, Accept, Reject, Restore,
  Delete forever). `routes/settings/CLAUDE.md` (the new page); code reference entries; this
  plan; the design's status line; `docs/INDEX.md` (✅ when VC-W is merged).
- E2E: new `e2e/tests/vendor-categories.spec.ts` (local: a template store's vendor gets a
  proposal; Accept, Save; Reject; Rejected; Restore); new
  `e2e/tests/mcp-vendor-category-suggestions.spec.ts` (cloud, add to `CLOUD_SPECS`:
  `suggest_vendor_categories` through `/mcp`, the page lists it, Accept puts it on the
  vendor, Reject, Restore, Delete forever, a live update in a second tab, an axe scan with
  `e2e/helpers/axe.ts`); `e2e/tests/a11y.spec.ts` (the new page, light and dark);
  `e2e/tests/settings-global-pages.spec.ts` (the sidebar link);
  `e2e/tests/settings/import-export-local.spec.ts`,
  `e2e/tests/settings/import-export-cloud.spec.ts`; `e2e/tests/account-tokens.spec.ts`.
- Before and after screenshots at 390 px (the Info tab, the new page, the sidebar).
- Gate: focused (`pnpm gate`).

## PR VC5 — more categories on template stores (owner decision D2)

Data only, in `apps/web/src/data/template/vendors.ts`, for the owner's review, like the T1b
batches. A batch doc in `docs/features/vendors/` lists each store, the categories it gets
and a source (the store's own page). `template.test.ts` already checks the keys. Check
"Pick your stores" after the change: a second category can link more template items to a
store (the batch doc shows the count before and after).

- E2E: `e2e/tests/catalog-templates.spec.ts`, `e2e/tests/onboarding.spec.ts` (local).
- Gate: focused (`pnpm gate`).

---

## Traps (read before each PR)

- `@p1i/types` is shared: a new key list there is visible to the web at once. VC1a adds only
  the list; nothing on the web reads it until VC2.
- VC1a and VC1b regenerate `apps/web/src/generated/graphql.ts`, and VC1b adds one text to
  `en.json` and `tw.json`. T4 (web) may touch the same files. On a rebase conflict, take
  `develop`'s file and run `pnpm codegen` again; merge the locale lines by hand.
- `requireCatalogIds` reads with the global client: call it before the transaction.
- `suggest_vendor_categories` is not a `Mutation` field, so the live-publish guard cannot see
  it. Its own test checks the publish.
- `addVendorCategories` and a person's vendor Save can race: a Save from a form opened
  before the add sends the old list and drops the new key. This is the same "last save wins"
  gap as two people editing one vendor today (issue #676). Known gap; do not add a new
  kind of save.
- Postgres `TEXT[]` is new for this server. Prisma returns `[]` for an empty array; a test
  fake must model the default (`ownedRowFake` ignores `select`). Only the cloud E2E spec of
  VC1a proves the real column.
- A test of "no labels when nothing has a category" must first show a vendor list (assert a
  vendor name is PRESENT), or the loading state passes it.
- A test of a repeated pill needs a fixture vendor with TWO categories, and a second vendor
  with none; with one vendor in one group the test proves nothing.
- The Dexie version (order rule 5): check the last number on `origin/develop` on the day you
  write it, not the number in this plan.

## What the design got wrong or left out

| Design | Finding | What this plan does |
|---|---|---|
| 4.2 places: "New Item dialog, vendor pills" | the New Item dialog has no vendor field | dropped |
| 4.2 places: "Add Shelf dialog, vendor pills" | it uses `VendorFilterDropdown` (a menu) | grouped through the menu |
| 4.3 "a household member sees no review page, like the other review lists" | the other review pages show to a member read only | owner decision D1: read only |
| 5.1 "counts the dropped keys on the import card" (server import) | the server import answers rows, so it cannot count | the web counts (VC2.3) |
| 6.3 skip reasons | no reason for "a pending suggestion exists already". A link suggestion replaces the old one; a category has no title, so there is nothing to replace | new skip `ALREADY_SUGGESTED` |
| 6.3 "the tool description lists the 26 keys with their EN labels" | the EN labels live in the web locales, which the server cannot read | short English hints in the tool file, with a test that each key has one |
| 7 review mutations "for example accept, reject, restore, delete-forever of AI suggestions, and reject and restore of template proposals" | two accept paths and two reject paths for one key are not needed with one model | one add path and one reject path for both sources (VC1b.2) |
| 8 "PR 2: Dexie field and table" | the field needs no Dexie version; the table is needed only by the review | the Dexie version moves to VC4. This also keeps the version close to the sub-locations work in time, so order rule 5 is easy to follow |
| 8 one server PR | about 1500 lines | split into VC1a and VC1b |
| 5.4 `requireOwnRowOrUnclaimed` "only if a new model becomes importable" | no bulk import is needed: the restore uses the reject mutation, as M2b did | not added |

## Owner decisions (ETBlue, 2026-12-25, review of PR #712)

The owner took the recommendation for each of the three plan questions. No question is open.

| # | Question | Decision |
|---|---|---|
| D1 | Who sees the Suggested categories page and the Info tab lines? The design said a member sees nothing, but today a member sees Missing names and Suggested links read only | **A member sees them read only**, with `ReadOnlyNote`, like the other review pages. A manager or owner can act on them |
| D2 | Should some of the 59 template stores get a second category? | **Yes, in a separate data PR (VC5)** for the owner's review, like the T1b batches. VC2 only copies each store's one kind |
| D3 | Release VC2, VC3 and VC4 together, or VC2 and VC3 first? | **One web release (VC-W) with VC2, VC3 and VC4**, so people get the picker, the grouped lists and the way to fill old vendors at the same time |
