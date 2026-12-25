# Catalog templates, missing names, nutrients and effects — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief must pass down the plain-English rule and the report shape of the root `CLAUDE.md`
> (*Pull Requests and Agent Reports*), including **What the plan got wrong**, and the rule
> that heavy commands run only through `pnpm gate:*`.

**Goal:** Fill missing EN and TW catalog names in one place, give a Taiwan household a
starting catalog with store links, and add built-in nutrients and effects that a person and
an AI agent can filter and cite (owner requests, 2026-12-10).

**Architecture:** Phase 0 gives every entity with links one shape, `{ url, kind? }`
(`Item.links` replaces `Item.wikidataUrl` by expand and contract; `Vendor.links` is new).
Phase 1 is web only: template v2 data loaded on demand, one "add from template" function
with a local path (`db/operations.ts`) and a cloud path (the existing bulk imports), and a
"Missing names" page. Phase 2 adds one review table, `NameSuggestion`, and the first MCP
write tool, `suggest_names`, which calls a server function, never a GraphQL mutation.
Phase 3 puts the built-in nutrient and effect data in code (`packages/types/src/reference/`),
adds household models for overrides, own rows and item links, and one pure function for the
value in force and one for the effect groups (main, "Both ways", hidden).

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), the MCP endpoint
(`apps/server/src/lib/mcp/`); React 19, Apollo Client, TanStack Query, Dexie; Vitest, React
Testing Library, Storybook, Playwright, Astro/Starlight (design guide).

Design: [`2026-12-10-catalog-templates-design.md`](2026-12-10-catalog-templates-design.md)
(sections 1 to 17; questions Q1 to Q27, all answered).
Brainstorming log: [`2026-12-10-brainstorming-catalog-templates.md`](2026-12-10-brainstorming-catalog-templates.md).
Branch of the design and this plan: `docs/catalog-templates-design` (PR #597), rebased on
`develop` at `b06bb419`.

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| A server | L1 links, server | `feature/templates-l1-links-server` | `origin/develop` | PR #597 merged | ~700 | deployed (#604, release #611) |
| G server (early, Q19) | N1a built-in data and pure functions | `feature/templates-n1a-reference-data` | `origin/develop` | PR #597 merged; may start in parallel with L1 | ~900 (data excluded) | deployed (#603), release #611 |
| G | N1b household models and reads | `feature/templates-n1b-models` | after N1a and L1 merged | N1a (`packages/types`), L1 (`linksForWrite`) | ~900 | deployed (#605), release #611 |
| G | N1c-1 writes: overrides, own rows, item links (tasks N1c.1 to N1c.3, the 12 fields of N1c.6) | `feature/templates-n1c-writes` | after N1b | N1b | ~1000 | deployed (#606), release #611 |
| G | N1c-2 writes: merges, tag conversion, imports (tasks N1c.4, N1c.5, the other 5 fields of N1c.6) | `feature/templates-n1c2-writes` | after N1c-1 MERGED | N1c-1 | ~1000 | deployed (#607), release #611 |
| G | N1d MCP tools and instructions for nutrients | `feature/templates-n1d-mcp` | after N1c | N1c | ~500 | deployed (#609, release #611) |
| B web | L2 links, web | `feature/templates-l2-links-web` | after release A is ACTIVE on Railway | A deployed | ~800 | deployed (#610, release #617) |
| B web | L2b links UI follow-up: two-row link layout, delete icon, vendor kind dropdown, the item test gap of L2 | `feature/templates-l2b-links-ui` | after L2 merged | L2 | ~400 | deployed (#613, `b26023a5`, release #617) |
| B server | L1b link title, server and `@p1i/types` (owner request 2026-12-11) | `feature/templates-l1b-link-title` | `origin/develop` | L1 deployed | ~150 | deployed (#612, release #617, with L2) |
| B2 web | L2c link title UI | `feature/templates-l2c-link-title-ui` | after release B (L1b) is ACTIVE on Railway | L1b deployed, L2, L2b | ~200 | deployed (#618, `c606fc03`, release #621) |
| B2 web | L2d link kind dropdown with Custom (owner request 2026-12-12) | `feature/templates-l2d-link-kind-custom` | after L2c merged | L2c | ~300 | deployed (#620, release #621) |
| C web | T1a template v2 format, loader, first content batch | `feature/templates-t1a-template-v2` | after L2 merged | L2 (the link fields) | ~700 (data excluded) | deployed (#619, release #621); the store rename was run on production 2026-12-12 |
| C | T1b template content, the rest (owner review) | `feature/templates-t1b-content` | after T1a | T1a; owner review of each batch (Q28) | data only | 🚧 義美 and healthy items deployed (#643, release #654 (merge `a954b0267`, 2026-12-14)); the emergency batch merged (#693, 2026-12-19); the household goods batch merged (#697, 2026-12-19); the personal care batch merged (#698, 2026-12-21); the more food batch merged (#699, 2026-12-21); the baby, kids, pets and snacks batch merged (#700, merge `3e65e4952`, 2026-12-23); the medicine, drinks and kitchen batch merged (#701, merge `2f0fd0c20`, 2026-12-23); the frozen food, sauces and supplements batch merged (#702, merge `f9013ed4c`, 2026-12-24); the stationery and home tools batch, the last planned batch, PR #703 open (2026-12-24), owner review round 1 applied ([batch doc](2026-12-24-stationery-tools-batch-sources.md)) |
| C | T2 "Add from template", onboarding (#347) | `feature/templates-t2-add-from-template` | after T1a | T1a | ~1000 | deployed (#628, release #632; see *As built (PR T2)*) |
| C | T3 "Missing names" page | `feature/templates-t3-missing-names` | after T1a (may go before T2) | T1a | ~800 | deployed (#626, release #632) |
| C or later web | T4 emergency packs (go bag, home stockpile; added 2026-12-10, [addendum](2026-12-10-emergency-supplies-addendum.md)) | `feature/templates-t4-emergency-packs` | after T2 | T2 (`addFromTemplate`, `stockAt`), the T1b emergency batch (owner answered Q30 to Q41 and Q63 on 2026-12-11) | ~700 | 🟡 PR open 2026-12-25 (web only, no server change; owner reviews the screenshots before merge), see *As built (PR T4)* |
| D server | M1 name suggestions, MCP write tool | `feature/templates-m1-suggestions-server` | `origin/develop` (after L1 merged) | L1 (item answers carry `links`) | ~900 | deployed (#608), release #611 |
| E web | M2 the review list | `feature/templates-m2-suggestions-web` | after release D is ACTIVE | D deployed, T3 merged; released with M1b or after it | ~700 | deployed (#636, release #638 (merge `7f9224e7`, 2026-12-13); see *As built (PR M2)*) |
| D2 server | M1b keep rejected suggestions (option A: one pending row per slot), delete forever, remember rejected template proposals (owner decisions 2026-12-13) | `feature/templates-m1b-suggestions-keep` | `origin/develop` | M1 deployed | ~500 | deployed (#637, release #638 (merge `7f9224e7`, 2026-12-13)) |
| E2 web | M2b "Delete forever", stored template rejections in cloud, a local Dexie store for template rejections with backups | `feature/templates-m2b-suggestions-keep-web` | after M1b is ACTIVE on Railway and M2 merged | M1b deployed, M2 | ~600 | deployed (#641, release #654 (merge `a954b0267`, 2026-12-14); see *As built (PR M2b)*) |

| E or later web | M2c AI and template name suggestions in a dropdown on each entity's name fields (Info tabs, tag type dialog, unit fields), with source and the New mark; reuses `SuggestionList` (owner clarification of #636, 2026-12-13; the v2 dropdown of the Missing names page, commit `af273e84`, is a start) | `feature/templates-m2c-name-dropdown` | after #636 is merged (one feature PR at a time) | M2 merged, M1b | ~500 | deployed (#639, release #654 (merge `a954b0267`, 2026-12-14); see *As built (PR M2c)*) |
| F | L3 drop `Item.wikidataUrl` from GraphQL, bump `CLIENT_API_LEVEL` | `feature/templates-l3-drop-wikidata-field` | after release B is in production for at least one release | B deployed | ~300 | ✅ PR #692 open (see *As built (PR L3)*) |
| H web | N2 web data: Dexie, hooks, backups | `feature/templates-n2-web-data` | after release G is ACTIVE | G deployed | ~900 | deployed (#627, Dexie v26, release #632) |
| H | N3a Settings › Nutrients and Effects (task N3.1 and its part of N3.4) | `feature/templates-n3-pages` | after N2 and T2 | N2, T2 | ~1000 (built: about 1,460 code lines without comments) | ✅ deployed (#664) in release #671 (merge `a1851fc8c`, 2026-12-18), see *As built (PR N3a)* |
| H | N3b item nutrients from the template (owner change 2026-12-17: tasks N3.2 and N3.3 as changed, the rest of N3.4) | `feature/templates-n3b-item-nutrients` | after N3a merged | N3a | ~1000 | ✅ deployed (#666) in release #671 (merge `a1851fc8c`, 2026-12-18), see *As built (PR N3b)* |
| H | ~~N3c the N3a gaps: link writes on the nutrient and effect pages (household version, Hide, Add link), the Items tab of a nutrient, the item count on the list~~ | — | — | — | — | ❌ dropped 2026-12-17 (owner: nutrients are a side feature, more for AI agents than for people; nobody manages them by hand) |
| H | N4 the tag conversion step | `feature/templates-n4-conversion` | after N2 | N2 | ~700 | ✅ merged 2026-12-24 (#706, web only, no server change), see *As built (PR N4)* |
| H | N5 the effect filter, "Both ways", evidence counts | `feature/templates-n5-effect-filter` | after N2 | N2 | ~900 | 🟡 PR open 2026-12-24 (web only, no server change), see *As built (PR N5)* |
| later | L4 raise `MIN_CLIENT_API_LEVEL`, drop the `wikidataUrl` column | `feature/templates-l4-drop-wikidata-column` | after F, when the level log shows no level 1 | F deployed + log | ~200 | 🔲 |
| later | AI item creation; the API-key route | own designs (design section 11) | – | – | – | 🔲 |

Sizes count changed lines of code, not tests, stories, docs or template data. A PR that
grows past its target is split at a task boundary, and the PR says so.

**Release order (server first, root `CLAUDE.md`, *Workflow*):**

| Order | Release | Content | Gate before it merges to `main` |
|---|---|---|---|
| 1 | A | L1 (deployed with G and D in release #611, merge `58a15e74`, 2026-12-11) | full gate + `pnpm gate:e2e:all`; after the merge, check that Railway started a deploy of that commit and that it is ACTIVE |
| 2 | G | N1a to N1d (server early, owner answer Q19; deployed in release #611 with A and D) | as above. Adds models, fields and optional arguments only |
| 3 | B | L2, L2b, L1b (deployed in release #617, merge `2aa04bde`, 2026-12-11, with the icon rule PRs #614 and #615 and the docs PRs #601 and #616) | needs A ACTIVE. A web that sends `links` to a server without the input field fails GraphQL validation for the whole mutation. L1b may ship with L2: L2's web documents do not select or send `title` |
| 3b | B2 | L2c | needs L1b ACTIVE: a web that selects or sends `title` fails GraphQL validation on a server without it |
| 4 | C | T1a, T1b, T2, T3 (and T4 if it is ready). T1a deployed in release #621; T2 and T3 deployed in release #632 (merge `6e26e798`, 2026-12-13) | web only. T1b ships only the batches the owner has reviewed. T4 needs T2 and the T1b emergency batch; it may go in a later web release instead |
| 5 | D | M1 (deployed in release #611) | adds a model and fields only. MCP changes are live at once |
| 6 | E | M2 | needs D ACTIVE |
| 6a | D2 | M1b | **releases with M2 (#636) or before it.** Adds a model, fields and mutations only. The M2 page must not show "deleted after 30 days" in a release where the server no longer deletes |
| 6b | E2 | M2b | needs D2 ACTIVE: a web that selects `rejectedNameProposals` or sends `deleteNameSuggestions` fails GraphQL validation on an older server |
| 7 | F | L3 | at least one release after B (deployed bundles before B still select `wikidataUrl`) |
| 8 | H | N2 to N5 (N2 deployed in release #632, merge `6e26e798`, 2026-12-13) | needs G ACTIVE, and C merged (N3 shows suggestions in "Add from template") |
| later | – | L4 | after the hourly `client-api-level` log lines show no level below 2 |

G may also go with A in one release, if both are ready: both are server-only additions.
D and G do not depend on each other. C may ship before or after G.

**Where `CLIENT_API_LEVEL` is bumped.** Only in **L3**: it removes `Item.wikidataUrl` and the
`wikidataUrl` item input fields, which every bundle before release B uses. `CLIENT_API_LEVEL`
in `packages/types/src/clientApiLevel.ts` goes from `1` to `2` in the same PR.
`MIN_CLIENT_API_LEVEL` (`apps/server/src/lib/clientApiLevel.ts`) is raised to `2` only in L4, a
later release, after the level log shows level 1 is gone. Every other PR here only adds
fields, types, queries, mutations and OPTIONAL input fields, so no other bump is needed. If a
PR finds it must change or remove a field a deployed bundle uses, it stops and the plan gets
a new row (see *What the design may have got wrong*).

Every PR targets `develop`. Each starts in its own worktree in `.worktrees/` (root
`CLAUDE.md`, *Workflow*): check the base with `git log --oneline -1`; copy both `.env` files
if the worktree was made by hand.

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
   restore with `git checkout -- <file>` while the branch has uncommitted work. Report each
   mutation and its red in the PR.
5. Commit (code + tests + stories in one commit, scope `catalog-templates`, for example
   `feat(catalog-templates): …`, subject at most 100 characters). After the commit, check
   with `git show <sha> -- <file> | grep '<the line>'` that `lint-staged` did not undo a line.

### The gate

Each PR ends with **`pnpm gate`** from the worktree root. Heavy commands run only through
the lock (`pnpm gate:test`, `gate:build`, `gate:storybook`, `gate:typecheck`,
`gate:e2e <files> --project=<p>`). Wait for a background run with the tool's completion
notice, never with `pgrep -f`. Measure your own baseline first; never subtract a count from a
doc. Every PR that touches `packages/**`, the GraphQL schema or documents,
`apps/server/prisma/**` or `apps/web/src/i18n/**` runs the FULL gate (all PRs here except
T1b, which is data only, and maybe T1a).

### Rules every PR checks (root `CLAUDE.md`)

| Rule | Where it applies |
|---|---|
| A new Prisma model that belongs to a household goes into `emptyHouseholdWhere` (`apps/server/src/lib/invite.ts`), or is left out ON PURPOSE with a pinning test | N1b: `ReferenceOverride`, `Nutrient`, `Effect`, `NutrientEffect` IN; `ItemNutrient` hangs off items. M1: `NameSuggestion` OUT on purpose (design 9.2), pinned in `invite-join.resolver.test.ts` |
| Every new `Mutation` field goes into `publishes` or `publishesNothing` in `apps/server/src/resolvers/live-publish.guard.test.ts`, and a `*-live-publish.resolver.test.ts` proves it really publishes | M1 (3 fields), N1c (17 fields) |
| Every MCP read tool runs a document from `lib/mcp/documents.ts` through `runQuery`; `readOnly.test.ts` checks every document | M1 (`list_tags`, `list_missing_names`, the item answers), N1d (`list_nutrients`, `list_effects`, `get_items_by_effect`, `get_shopping_needs` with `effects`) |
| `suggest_names` is the one MCP write. It calls a server function, NOT a GraphQL mutation through `runQuery` (the household pin holds only for a query) | M1 |
| Every authorization check goes through `lib/authz.ts` | all server PRs |
| `publishChange` / `publishHouseholdChange` AFTER the transaction; imports publish in `finally` | all server writers |
| `recordActivity(tx, …)` is the LAST step of the write's own transaction | M1 (`NAMES_FILLED`), N1c (`NUTRIENTS_CONVERTED`, `REFERENCE_OVERRIDDEN`, `REFERENCE_RESTORED`) |
| `deleteHouseholdData`, the `/e2e/cleanup` SQL (`lib/e2eCleanupSql.ts`) and `purge-coverage.test.ts` know every new model | M1, N1b |
| `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) lists every new query, with a row in its comment table | E (`NameSuggestions`), H (`Nutrients`, `Effects`, `ItemsByEffect`) |
| A server schema change and the web documents that use it go in ONE commit (`pnpm codegen` is all-or-nothing) | L1, M1, N1b to N1d, L3 |
| New text in `en.json` and `tw.json`; never "here" or "this location" (`locales.test.ts`); colours only from design tokens (`colorTokens.guard.test.ts`) | all web PRs |
| Every new component gets a `.stories.tsx` and a `.stories.test.tsx`; every new page a test in `e2e/tests/a11y.spec.ts`, light and dark, 390 px | all web PRs with UI |
| A new spec that must run against real SQL goes into `CLOUD_SPECS` (`e2e/playwright.config.ts`) | L1, T2, T3, M1, M2, N1b, N1c, N5 |
| Do not add a package | all PRs. The template loader uses `import()`; the list format uses `Intl.ListFormat` |

### E2E, per PR

By path, one project per invocation, through the lock: `pnpm gate:e2e <paths> --project=local`
then `--project=cloud`. Never `--grep`. Check the selection with `--list`. Copy
`test-results/` aside before any re-run. Always add `e2e/tests/a11y.spec.ts` (local) when UI
changed. Each PR section names its spec files.

---

## PR L1 — links, server (release A)

Design 5.1 to 5.3, step S1.

- [x] **L1.1 Link rules in `packages/types`.** `packages/types/src/links.ts` (+ export from
  the package index): `Link`, `LINK_KINDS` (entity → allowed kinds; design 5.1), `linkKindOf(url)`
  (the host table), `linkLabel(link)` (an unknown kind gives the host name), and the pure
  part of the check, `checkLinks(input, { entity, strictKinds, keepUnknownKinds })`.
  Test `links.test.ts`: every host row of the table; `http://` refused (`LINK_URL_INVALID`);
  2001 characters refused; 11 links refused (`LINKS_TOO_MANY`); trim, empty dropped, a
  repeated URL dropped (first kept), order kept; a vendor link without a kind refused
  (`LINK_KIND_INVALID`); `"future-kind"` kept when `keepUnknownKinds`, refused when
  `strictKinds`. Mutations: accept `http://` → red; keep the second of two equal URLs → red;
  make `linkLabel` throw on an unknown kind → red.
- [x] **L1.2 Migration.** `apps/server/prisma/migrations/<date>_add_links/migration.sql`:
  `ADD COLUMN "links" JSONB NOT NULL DEFAULT '[]'` on `Item` and `Vendor`; the copy of
  `wikidataUrl` (design 5.3 S1); the guard that fails when a row with a `wikidataUrl` has an
  empty list. `schema.prisma` gets `links Json @default("[]")` on both. Run it on the local E2E
  database only (`pnpm --filter server e2e:db:migrate`). `apps/server/scripts/verify-migration.ts`
  gets the checks of design 5.3. Follow `apps/server/prisma/CLAUDE.md`.
- [x] **L1.3 `linksForWrite`.** `apps/server/src/lib/links.ts`: wraps `checkLinks`, throws
  `BAD_USER_INPUT` with the reason; `{ forImport: true }` drops an invalid link and counts it
  (design 5.2). Test `links.test.ts` (server). Mutation: in import mode, throw instead of
  drop → the import test is red.
- [x] **L1.4 Schema.** `type Link`, `input LinkInput` (new `schema/link.graphql` or in
  `schema.graphql`); `Item.links`, `Vendor.links`; an OPTIONAL `links` on the item and vendor
  create, update, bulk create and bulk upsert inputs (`item.graphql`, `vendor.graphql`,
  `import.graphql`). Only additions. `pnpm codegen`; check `grep -c LinkInput
  apps/server/src/generated/graphql.ts`.
- [x] **L1.5 The item mirror.** `item.resolver.ts`, `itemBulk.resolver.ts`,
  `import.resolver.ts`: a write with `links` writes `wikidataUrl` = the first link whose kind
  (given or read) is `wikidata`, else `null`; a write with ONLY `wikidataUrl` replaces the
  Wikidata entries of the stored list and keeps the others; `null` or `''` removes them.
  Test `resolvers/item-links.resolver.test.ts`. Mutations: mirror the FIRST link, not the
  first Wikidata link (a list with a FoodData Central link first) → red; let an old-bundle
  write replace the whole list (a list with two kinds, then a `wikidataUrl`-only write) →
  red.
- [x] **L1.6 Vendor links.** `vendor.resolver.ts` and the vendor imports spread
  `linksForWrite({ links }, { entity: 'vendor' })`. Test `resolvers/vendor-links.resolver.test.ts`:
  kind required; unknown kind refused on a direct write; an import drops an `http://` link
  and keeps the row. Mutation: skip the kind check → red.
- [x] **L1.7 Real SQL.** New `e2e/tests/links-api.spec.ts` (cloud; add to `CLOUD_SPECS`):
  create an item with two links through `makeGql`, write `wikidataUrl` only, read back the
  list; create a vendor with three kinds; an import with an `http://` link. JSONB has never
  been written by this server before, so this is the only proof against real SQL.
- [x] **L1.8 Docs.** `apps/server/prisma/CLAUDE.md` (the migration), root `CLAUDE.md` (a short
  *Links* note under *Catalog names*: `linksForWrite` next to `namesForWrite`).
- E2E: `e2e/tests/links-api.spec.ts`, `e2e/tests/item-management.spec.ts`,
  `e2e/tests/settings/vendors.spec.ts`, `e2e/tests/settings/import-export-cloud.spec.ts`
  (cloud): an old web still saves.
- Gate: full.

**As built (PR L1, 2026-12-10).** Where the code differs from the tasks above:

| The plan said | What was built, and why |
|---|---|
| `checkLinks(input, { entity, strictKinds, keepUnknownKinds })` | ONE flag, `keepUnknownKinds` (default `false` = strict). Two booleans could disagree. `checkLinks` never throws: it returns `{ links, problems }` |
| `linksForWrite` with `{ forImport: true }` "drops an invalid link and counts it" | it drops; it does not count. The import mutations answer rows, not a summary, so the server has nowhere to put a count. The web (L2) counts with the same `checkLinks` before it sends |
| design 5.2: `linksForWrite(input, { kinds, kindRequired })` | `linksForWrite({ links }, { entity, forImport })`; the kinds and "kind required" come from `LINK_KINDS` and `LINK_KIND_REQUIRED`. The phase 3 entities are already in both tables |
| L1.4: `schema/link.graphql` or `schema.graphql` | `schema.graphql`, next to `LocalizedName`: a new file would also need `schema/index.ts` and the build copy |
| L1.5: `itemBulk.resolver.ts` | no change: `bulkUpdateItems` takes no `wikidataUrl` or `links`. `buildItemUpdateData` now throws when a `wikidataUrl`-only write comes without the stored list, so a future caller cannot erase the other links by mistake |
| Traps: "JSONB is new to this server" | not true: the `names` maps have been JSONB since catalog names PR 2. What IS new is a JSON ARRAY, and a stored list read through `select`, which `ownedRowFake` ignores. That is what `links-api.spec.ts` tests 2 and 6 prove |
| an old bundle's `wikidataUrl` | written to the column as sent (never refused: the old form took `http://`). The list gets the URL only when it is a valid `https://` link and there is room (10); else the list has no Wikidata link and differs from the mirror until the next `links` write |
| `null` for `links` | means "keep", like `tagIds`; `[]` clears |

## PR L1b — link title, server (release B, with L2)

Owner request, 2026-12-11: "Give a link another optional field (maybe "title") to save
custom information for the link. It is shown above the link kind when it exists." Design
5.1 and 5.2. Server and `@p1i/types` only; the web UI is L2c. Written while release A was
not deployed; release #611 deployed A, G and D first, so L1b ships in the next release with
L2 (#610). That is safe: L2's documents do not select `title`, and no L2 screen writes one.

- [x] **L1b.1 The rule.** `packages/types/src/links.ts`: `Link.title?`, `LinkInputLike.title?`,
  `LINK_TITLE_MAX_LENGTH = 100`, reason `LINK_TITLE_TOO_LONG`. `checkLinks` cleans the
  title with `normalizeText` (the description text rule), drops a blank one, and on a title
  over 100 code points KEEPS the link without the title and reports a problem. Tests in
  `apps/server/src/lib/linkRules.test.ts`.
- [x] **L1b.2 The writers.** `apps/server/src/lib/links.ts`: `linksForWrite` refuses a direct
  write with `LINK_TITLE_TOO_LONG`; `forImport` keeps the link. `storedLinksOf` reads the
  title. `itemLinksForWrite`: an old bundle's `wikidataUrl` keeps every stored title, and
  the Wikidata link keeps its title when the URL is the same. Tests in `links.test.ts`.
- [x] **L1b.3 Schema.** `type Link { title: String }`, `input LinkInput { title: String }`,
  both optional. No web document changes. No migration: `links` is JSONB.
- [x] **L1b.4 Reference rows.** `nutrient.resolver.ts` `linksOf` returns `title`;
  `referenceOverrideForWrite` compares titles (`sameLinks`), so a title added to a
  built-in link is stored as a replaced value. Tests in `referenceOverride.test.ts`,
  `nutrient-reads.resolver.test.ts`.
- [x] **L1b.5 MCP.** The item and nutrient documents select `title`; `linkAnswers` gives
  `title` only on a link that has one; one new line in `SERVER_INSTRUCTIONS` says a link
  title is text a person wrote. Tests in `readOnly.test.ts`, `server.test.ts`, the tool
  tests.
- [x] **L1b.6 Real SQL.** `e2e/tests/links-api.spec.ts` tests 7 and 8.
- Gate: full (`packages/**` changed).

## PR L2c — link title UI (release B2)

Needs L1b ACTIVE on Railway: a web that selects or sends `title` fails GraphQL validation
on a server without it. Starts after L2 (#610) and the L2 follow-up L2b (two-row link
layout, delete icon, vendor kind dropdown), because it edits the same `LinksField`.

What L2 does with a title today, once L1b is merged (`checkLinks`, `storedLinksOf` and
`linksWithWikidataUrl` are shared code in `@p1i/types`):

| Place | What happens to a `title` |
|---|---|
| a backup file read by the web (`lib/linkBackup.ts`, `checkLinks`) | kept, cleaned; over 100 code points the link is kept without it, and is not counted as a dropped link on the import card |
| a local Dexie row (`lib/linkWrites.ts`, `catalogRows.ts`) | kept on every write and read |
| the cloud `links` variable (`lib/linkInput.ts`, `storedLinksOf`) | sent when the row in memory has one. Today a cloud row never has one: the web documents do not select `title` |
| a cloud Info tab Save that changes the list | the list is rebuilt from rows read WITHOUT `title`, so stored titles are lost. Nothing in the web writes a title before L2c, so only a title from the API or a backup import can be lost |
| the dirty check (`linkField.ts` `sameLinks`) | ignores the title |

- [x] **L2c.1** The web documents select `links { url kind title }` and send `title`. This
  closes the "cloud Save loses the title" row above. `apollo/linkSelections.test.ts` reads
  every generated document: a `MockedProvider` read test passed the mock's `title` through
  even when the document did not select it (measured), so it could not guard this.
- [x] **L2c.2** `LinksField` gets an optional title input per link (100 characters, the count
  shown near the limit). The link list shows the title ABOVE the kind label when it exists.
  The input: a link with no title shows a small **Add title** text button in row 1; it opens
  a one-line input above row 1 and focuses it; an empty input closes when the focus leaves
  it. One line (`<input>`): a title is a short label like a name; a stored line break is kept
  until the person edits it, and the read-only text shows it. The count shows from 80, the
  error over 100 (the `DescriptionField` pattern, with the count only near the limit, like
  `NoteEditor`'s live region).
- [x] **L2c.3** `linkField.ts` `sameLinks` compares the title, so a title edit turns Save on.
  Dexie and backups already keep the title (table above); add tests that pin it, and an
  export test that writes `title`. No new Dexie version: `links` is a JSON field of the row.
  `sameLinks` compares the CLEANED title (`normalizeText`), so an opened empty field is no
  change; `linkTitleError` refuses over 100 and `linksHaveError` counts it.
- [x] **L2c.4** Stories, story tests, an a11y scan with a title, screenshots at 390 px, EN and TW.
  E2E: `item-management.spec.ts` (a title saved and read back; *a save of another field
  keeps a stored link title*) and `settings/vendors.spec.ts` (a title, then a rename keeps
  it), local and cloud; `a11y.spec.ts` *links field a11y* with titles, the counter and the
  error.

## PR L2d — the kind dropdown with Custom (release B2, owner request 2026-12-12)

Web only. Goes after L2c (#618) and replaces its title UI. No server, schema or Dexie
change, so it can ship in any release after L2c.

The owner's design: every link is always exactly two rows, for items and vendors. Row 1 is
a kind dropdown (the entity's kinds plus **Custom**) and the trash button; row 2 is the
address and the Open icon. Custom shows a title input in row 1. Read only shows the title
of a Custom link, else the kind. The Open icon is named by the title of a Custom link.

**How Custom is stored (decided in the PR, no server change):** Custom is a link WITH a
title. No kind "custom" is stored. Rejected: a new `custom` kind in `LINK_KINDS` (a
server-first release, and an older server refuses the kind on a vendor link, which needs
one); using the item kind `other` (it already means "a host not in the table", read from
the address).

| Stored link | The dropdown shows | A save that does not touch it |
|---|---|---|
| a known kind and a title (possible since L1b, L2c) | Custom, with the title | keeps the kind and the title |
| an item link with no kind | the kind read from the host, or "New link" before the address is valid | keeps no kind |
| a kind this app does not know | not in the dropdown: listed under Other links, row 1 is its title or its kind | kept as it is |

Picking a kind on a Custom link removes the title. A vendor link keeps its stored kind
under Custom. An item pick equal to the host kind stores no kind.

- [x] **L2d.1** `linkField.ts`: `CUSTOM_LINK_KIND`, `isCustomLink`, `linkKindChoice`,
  `withLinkKind`; `linkTitleError` gives `'missing'` for a blank Custom title. Tests in
  `linkField.test.ts`.
- [x] **L2d.2** `LinksField`: the dropdown for items too, Custom and its title input in row
  1, the focus moves to the title, read only and Other links show the title in row 1, the
  Open icon named by the title. The Add title button and the title row are removed, with
  `links.addTitle` and `links.addTitleTo`. New keys `links.kinds.custom`,
  `links.kinds.other`, `links.error.titleMissing`; `links.titlePlaceholder` is now "Type a
  title".
- [x] **L2d.3** Tests (`LinksField.test.tsx`, `links.test.tsx`), stories (`ItemCustomTitle`,
  `VendorCustomBlank`), E2E (`item-management`, `settings/vendors`, `a11y` with the open
  item dropdown), screenshots at 390 px, EN and TW. Mutation checks: 9, all red.
- [x] **L2d.4** Owner review of #620 (2026-12-12). Edit mode: a visible label on each row,
  **Title** and **URL** (real `<label>`s; names "Title of link {n}", "Custom title of link
  {n}", "URL of link {n}"; keys `links.rowTitle`, `rowUrl`, `titleOf`, `customTitleOf`,
  `urlOf`, which replace `kindOf`, `title` and `address`), and a thin design-token line
  between links. Read only and Other links: the address is a real link
  (`target="_blank"`, `rel="noopener noreferrer"`, `break-all`, a `sr-only` "(opens in a new
  tab)", key `links.opensNewTab`) described by row 1's text; the separate Open icon button
  is gone there (the address itself opens). Cloud E2E: a household member sees vendor
  links as real links, with no sideways scroll at 390 px and an axe scan.

## PR N1a — built-in data and pure functions (release G, early)

Design 10.2 to 10.5, 10.11. No server or web code reads it yet.

- [x] **N1a.1 Types.** `packages/types/src/reference/types.ts`: `BuiltInNutrient`,
  `BuiltInEffect`, `BuiltInNutrientEffect`, `NutrientLimits`, `EvidenceLevel`,
  `ReferenceKind`, refs (`b:<key>`, `h:<id>`) with `parseRef` / `refOf`.
  Test `refs.test.ts`. Mutation: let `parseRef` accept `x:1` → red.
- [x] **N1a.2 The data.** `reference/nutrients.ts` (34 nutrients, design 10.3.3, with limits
  from 10.3.5 and descriptions in EN and TW), `reference/effects.ts` (10 effects, 10.4.3,
  with "Inflammatory markers" / 「發炎指標」), `reference/nutrientEffects.ts` (25 links,
  10.4.4), `NUTRIENT_ALIASES` (10.8), `REFERENCE_VERSION = 1`. Check the TFDA table 4 numbers
  against the final 2024-02-19 text (design 10.3.2) and the † INFOODS ids; write what was
  checked in the PR.
- [x] **N1a.3 Content test.** `reference/reference.test.ts`: unique keys; a frozen list of
  every key ever shipped (`reference/shippedKeys.ts`; a key may be retired, never removed);
  every row has at least one link; every `parentKey`, `nutrientKey`, `effectKey` exists; a
  hash per row is pinned, and the test fails when the content changed but `rev` did not;
  no link to `inflammation` has evidence `authorised` (design 10.4.1). Mutations: remove a
  key from the data → red; change a description without a `rev` bump → red.
- [x] **N1a.4 `effectiveReference`.** `reference/effective.ts` (design 10.2.1): built-in +
  overrides + own rows → the value in force, `origin`, the built-in value, and
  `builtInChangedSince`. Test `effective.test.ts`. Mutations: ignore an override → red;
  compare `rev >= baseRev` instead of `>` → the "same rev" case is red; let a household
  version keep the built-in evidence level → red (it must be `household`).
- [x] **N1a.5 `effectsOfItem` and `effectGroupsOf`.** `packages/types/src/effects.ts`
  (design 10.11.1, 10.11.2): the group rule goes down only; `declined` and hidden and retired
  links never count; `minEvidence` on both directions; three groups (`main`, `bothWays`,
  hidden) per pick; OR across picks; an item is listed once; counts per strongest level.
  Test `effects.test.ts`, one fixture per row of the tables in 10.11.1. Mutations (each must
  go red): drop the group rule ("EPA and DHA" must get the links of "Omega-3 fatty acids");
  apply it upwards ("Polyphenols" must NOT get the links of "Catechins"); put a "both ways"
  item in `main`; hide a "both ways" item; apply `minEvidence` to the lowering side only;
  count a `declined` link; list an item twice under two picks; count the strongest level as
  the weakest.
- [x] **N1a.6 `nutrientSuggestion`.** `packages/types/src/nutrientLimits.ts` (design 10.3.5).
  Test: above "high" gives `high`; between gives `contains`; below gives nothing; a text rule
  gives nothing. Mutation: ignore the "high in" limit → red.
- Gate: full (touches `packages/**`). No E2E.
- **Done in N1a (notes for the next PRs).**
  - The tests of `packages/types` run from the server: `apps/server/src/lib/reference/*.test.ts`
    (the package has no test runner). The row hash pins are in `referencePins.ts` beside the
    content test; print new pins with `P1I_PRINT_REFERENCE_PINS=1`.
  - 35 nutrients, not 34: the design table has 35 rows (8 groups, 24 under them, 3 on their own).
  - TW table 4 is no longer the "source of" level in the final 2024-02-19 text. It is the amount a
    package needs to state the nutrient's body function (point 4(4)). The numbers did not change.
  - The link type is `ReferenceLink` (`{ url, kind? }`), the same structure as L1's `Link`. N1b
    may switch to `Link` once both are merged.
  - `standardIds.infoods` is a list (some nutrients have two tagnames). Five tagnames that no FAO
    file holds are in `standardIds.infoodsUnverified`.

## PR N1b — household models and reads (release G)

Design 10.5 to 10.7 (reads), 10.2.6.

- [x] **N1b.1 Migration.** Models `ReferenceOverride`, `Nutrient`, `Effect`,
  `NutrientEffect`, `ItemNutrient` and the enums (design 10.5). The CHECK constraints (exactly
  one end) and the unique indexes with `NULLS NOT DISTINCT` (check the Neon Postgres version
  first; else a generated key column, design 9.1). Local E2E database only.
- [x] **N1b.2 Household rules.** `emptyHouseholdWhere` gets `referenceOverrides`,
  `nutrients`, `effects`, `nutrientEffects` (`{ none: {} }`). `deleteHouseholdData`,
  `lib/e2eCleanupSql.ts` (five `DELETE` in the order of design 10.6), `purge-coverage.test.ts`.
  Tests: `invite-join.resolver.test.ts` joins a household that holds only one
  `ReferenceOverride` row and checks it is kept; `e2eCleanup.test.ts` counts the deletes.
  Mutations: remove `referenceOverrides` from the `where` → the join test is red; drop one
  cleanup `DELETE` → red.
- [x] **N1b.3 Fakes.** `apps/server/src/test/referenceFake.ts` (+ test): the unique key and
  `P2002`, the CHECK, `NULLS NOT DISTINCT`, the cascades, copies returned. `householdFake`
  models the new keys; `ownedRowFake` gets `Nutrient` and `Effect`. Model the constraint, not
  the happy path.
- [x] **N1b.4 authz.** `requireCatalogIds` learns `nutrient` and `effect`;
  `requireReferenceKeys(keys)` (unknown → `BAD_USER_INPUT`, `REFERENCE_KEY_UNKNOWN`);
  `requireOwnRowOrUnclaimed` learns the four models (nine become thirteen). Tests in
  `authz.test.ts`. Mutation: let another household's own nutrient id pass → red.
- [x] **N1b.5 Reads.** `schema/nutrient.graphql` (design 10.7: types, `nutrients`, `effects`,
  `referenceVersion`, `Item.nutrients`, `itemsByEffect` with `ItemsByEffectResult`),
  `resolvers/nutrient.resolver.ts`. Reads ask `requireCatalogRole(ctx, 'member')`;
  `itemsByEffect` gives stock fields only for locations from `locationIdsWithRole(ctx,
  'viewer')`. Uses `effectiveReference` and `effectGroupsOf`. Tests
  `resolvers/nutrient-reads.resolver.test.ts` and `two-households-reads.resolver.test.ts`
  (add a case). Mutations: skip the role check → the "no household" test is red; return
  stock of a location without a role → red.
- [x] **N1b.6 Real SQL.** New `e2e/tests/nutrients-api.spec.ts` (cloud; `CLOUD_SPECS`): read
  `nutrients` and `effects` (34 and 10 built-in rows, no database rows), and
  `itemsByEffect` on an empty household.
- E2E: `e2e/tests/nutrients-api.spec.ts`, `e2e/tests/household-invites.spec.ts`,
  `e2e/tests/cleanup-endpoint.spec.ts`, `e2e/tests/purge-two-households.spec.ts` (cloud).
- Gate: full.

**As built (PR N1b, 2026-12-10).** Where the code differs from the tasks above, and notes
for PR N1c:

| The plan or design said | What was built, and why |
|---|---|
| unique indexes with `NULLS NOT DISTINCT` (or a generated key column) | plain unique indexes, ONE PER END SHAPE: four on `NutrientEffect` (key-key, key-id, id-key, id-id), two on `ItemNutrient`. With the "exactly one" CHECKs, only the index of a row's own shape has both end columns set, so together they equal one `NULLS NOT DISTINCT` index. Neon is Postgres 17.12 (`e2e/CLAUDE.md`), so `NULLS NOT DISTINCT` would work, but Prisma 6 has no syntax for it and `schema.prisma` would not say what the database does |
| "34 and 10 built-in rows" (N1b.6) | 35 nutrients (as the N1a note says) and 10 effects |
| `requireReferenceKeys(keys)` | `requireReferenceKeys(kind, keys)`: a key is only known within its kind (a nutrient key is not an effect key) |
| design 10.7: `names: Names!`, `description: String` | `names: [LocalizedName!]!` like every catalog row, and `description: [ReferenceText!]!`: a built-in text has two entries (`en`, `tw`), a household text one entry with `lang: null`, none an empty list. A built-in description is in two languages, so one `String` could not hold it |
| design 10.7: `enum NutrientOrigin` | `enum ReferenceOrigin`: the same three values are used by `Effect` and `NutrientEffect` too |
| design 10.7: `ItemEffectMatch` (fields not listed) | `item`, `strongestEvidence`, `matches` (per pick: `effectRef`, `direction`, `lowers`, `raises`, each a link and the item's nutrient refs that reach it) and `stock` (the row at `locationId`, else null) |
| `itemsByEffect` "stock only for locations from `locationIdsWithRole(ctx, 'viewer')`" | the same helper with `{ householdId }`; a `locationId` not in the answer is `FORBIDDEN`, like every other location read, not a silent `null` |
| `ownedRowFake` gets `Nutrient` and `Effect` | nothing to add: the fake is generic, so the tests build stores with `model: 'Nutrient'` / `'Effect'`, `scope: 'householdId'` |
| N1a's `ReferenceLink` | now `type ReferenceLink = Link` (`packages/types/src/links.ts`): one link type in the package |
| `cleanup-endpoint.spec.ts` checks every count is at least 1 | no GraphQL writer exists yet, so the spec cannot seed the five new models. It skips them in that check (`NOT_SEEDABLE_UNTIL_N1C`) and checks they are answered as numbers. **PR N1c must seed one row of each and empty that list** (done in N1c-1). Their deletes are checked by `assertReferenceModels` and the unit tests |

Notes for PR N1c:

- `referenceFake` (`apps/server/src/test/referenceFake.ts`) throws on `update`, `upsert` and
  `updateMany` on purpose. Add each one when a writer needs it, with a test. It applies
  `select`, unlike `ownedRowFake`.
- `householdWorld` keeps the four reference stores only as `contents` rows (for
  `emptyHouseholdWhere`). A test that writes those models through a store must also push
  rows into `world.contents.rows.<key>`, as for every other model.
- `Item.nutrients` reads one item at a time. No web query selects it yet; decide in N2 if
  a list needs a batch read.
- The JSON columns are read defensively (`storedReferenceNames`, `storedLimits`, the
  override `data` filter in `lib/reference.ts`): a wrong shape reads as "nothing". The
  writers must keep the shapes.

## PR N1c — writes (release G)

Design 10.2.3, 10.7 (mutations), 10.8 (server side).

**Split (2026-12-11).** Tasks N1c.1 to N1c.3 alone came to about 1000 changed lines of
code, so this PR is split at a task boundary: **N1c-1** (this branch) does N1c.1 to N1c.3,
the guards and real SQL for their 12 fields, and the cleanup seed; **N1c-2** does N1c.4,
N1c.5, the other 5 fields of N1c.6 and the conversion part of N1c.7. N1c-2 starts from
`origin/develop` only after N1c-1 has MERGED.

- [x] **N1c.1 Overrides.** (N1c-1) `setReferenceOverride`, `keepReferenceOverride`,
  `restoreReference` in `resolvers/reference.resolver.ts`, with `referenceOverrideForWrite`
  (`lib/referenceOverride.ts`: only the allowed fields of design 10.2.2; names go through
  `namesForWrite` without a mirror; links through `linksForWrite`; description through
  `descriptionForWrite`). Each asks `manager`, takes one transaction, records
  `REFERENCE_OVERRIDDEN` or `REFERENCE_RESTORED` last, publishes `CATALOG` after.
  Tests `resolvers/reference-override.resolver.test.ts`. Mutations: let a `member` write →
  red; store the whole built-in row in `data` → the "later built-in change reaches an
  unreplaced field" test is red; restore without deleting → red.
- [x] **N1c.2 Own rows.** (N1c-1) `createNutrient`, `updateNutrient`, `deleteNutrient` (cascade or
  orphan, like tags), `createEffect`, `updateEffect`, `deleteEffect`, `setNutrientEffect`,
  `removeNutrientEffect`. Tests `resolvers/nutrient-own.resolver.test.ts`. Mutation: let
  `setNutrientEffect` take an own nutrient id of another household → red.
- [x] **N1c.3 Item links.** (N1c-1) `setItemNutrients(itemId, nutrients)` replaces the list,
  including `declined` rows; `requireCatalogIds` on the item; refs checked. Test in the same
  file. Mutation: keep old rows not in the new list → red.
- [x] **N1c.4 Merges and conversion.** (N1c-2) `mergeTags`, `mergeNutrients`,
  `convertTagsToNutrients` (design 10.7, 10.8): one transaction each; at most 200 ids
  (`TOO_MANY_IDS`); `NUTRIENTS_CONVERTED` last. Tests `resolvers/merge-tags.resolver.test.ts`,
  `resolvers/convert-tags.resolver.test.ts`. Mutations: delete the tag before adding the item
  links, with a failing link write inside the transaction → the tag-still-exists test is red;
  skip `requireCatalogIds` in `mergeTags` (fixture of TWO households) → red; ignore "Keep my
  name" → red.
- [x] **N1c.5 Imports.** (N1c-2) `bulkCreateNutrientData`, `bulkUpsertNutrientData` (design 10.14):
  `requireCatalogRole(ctx, 'manager')` first (24 import mutations become 26); unknown
  built-in keys skipped and counted; `IMPORT` activity; publish in `finally`. Tests in
  `import-nutrients.resolver.test.ts` and the role gate in `import-role-gate.resolver.test.ts`.
  Mutation: refuse the batch on an unknown key → red.
- [x] **N1c.6 Guards.** (12 of 17 done in N1c-1; the merges, the conversion and the two
  imports in N1c-2) The 17 new fields in `publishes` (`CATALOG`), and
  `resolvers/nutrients-live-publish.resolver.test.ts` proves each publishes after the commit
  and a refused write publishes nothing. Mutation: publish inside the transaction → red.
- [x] **N1c.7 Real SQL.** (all but `convertTagsToNutrients` done in N1c-1) `e2e/tests/nutrients-api.spec.ts`: make, keep and restore a
  household version; an own link; `setItemNutrients`; `convertTagsToNutrients` on two tags;
  read back. A transactional resolver no cloud spec reaches has never touched SQL.
- [x] **N1c.8 Docs.** (the writes of N1c-1 done; the 26 imports in N1c-2) Root `CLAUDE.md`, *Authorization*: the thirteen models of
  `requireOwnRowOrUnclaimed`, the 26 imports, `requireReferenceKeys`; *A new model…*: the
  four new keys of `emptyHouseholdWhere`.
- E2E: as N1b, plus `e2e/tests/settings/tags.spec.ts` (cloud: tags still work).
- Gate: full.

**As built (PR N1c-1, 2026-12-11).** Where the code differs from the tasks and the design:

| The plan or design said | What was built, and why |
|---|---|
| one PR N1c, ~1000 lines | split: N1c-1 (N1c.1 to N1c.3) already came to ~1000 changed lines of code (schema, resolver, `referenceOverrideForWrite`, `referenceFake` and the new `referenceWorld` test helper) |
| design 10.7 `deleteNutrient(id, children: ChildAction!)` | `deleteNutrient(id, deleteChildren: Boolean)`, the same argument as `deleteTag`: no new enum, and the web already knows the form |
| design 10.7 `keepReferenceOverride` and `restoreReference` return `Boolean!` | as designed; `false` (and no event, no activity row) when the household has no version |
| design 10.2.3 "a household version and a restore each record one row" | `keepReferenceOverride` records nothing: the value in force does not change |
| `ReferenceOverrideResult` (fields not listed) | `kind`, `key`, and the merged `nutrient`, `effect` or `nutrientEffect` (one set, by `kind`), read back through `householdReference` |
| "a version stores only the changed fields" | each `setReferenceOverride` writes the WHOLE version: a field left out is not replaced. A field equal to the built-in value is not stored either (`referenceOverrideForWrite`), so the web may send the whole form |
| a version may replace `limits` (design 10.2.2) | not writable yet: the input has no `limits`. Adding an OPTIONAL input field later is safe. N3 (the Settings pages) needs it |
| own `Nutrient` input (not listed) | `names`, `description`, `parentRef` (`b:<key>` or `h:<id>`), `links`. No `standardIds` or `limits` input yet, for the same reason |
| `setNutrientEffect` between two built-in rows | allowed only when the app has NO built-in link for that pair; else `BAD_USER_INPUT`, reason `BUILT_IN_LINK_EXISTS` (the household makes a version of that link instead) |
| the activity action values | a migration was needed: `20261216000000_add_reference_activity` adds `REFERENCE_OVERRIDDEN`, `REFERENCE_RESTORED` and (for N1c-2) `NUTRIENTS_CONVERTED` to Prisma and GraphQL. The web's activity list got one sentence each (EN and TW drafts); an older web bundle shows them as "{actor} made a change" |

Notes for PR N1c-2 and N1d:

- Use `src/test/referenceWorld.ts` for resolver tests: it wires `Item`, own `Nutrient` and
  `Effect`, `referenceFake` and the world into one `$transaction`, and models the delete
  cascades. Delete a nutrient or effect with `deleteMany` (the helper's `delete` throws on
  purpose, so the cascade cannot be skipped).
- `referenceFake` now has `upsert` (by `id` or one whole compound key), `updateMany`,
  `findFirst` and `findUnique` (by `id`). `ItemNutrient` has no `upsert` and no
  `createMany`: `setItemNutrients` creates row by row (at most 100). An import of many rows
  may want `createMany`; add it to the fake on purpose.
- The answer of every writer is read back through `householdReference`, so it equals what
  a read gives. The converters `nutrientToGraphQL`, `effectToGraphQL`, `linkToGraphQL` are
  exported from `nutrient.resolver.ts`.
- `NUTRIENTS_CONVERTED` already exists in Prisma, GraphQL and the web sentences.
- The cleanup spec now seeds all five reference models; keep it that way.

**As built (PR N1c-2, 2026-12-11).** Where the code differs from the tasks and the design:

| The plan or design said | What was built, and why |
|---|---|
| design 10.7 `mergeNutrients(…): Nutrient!`, and "the answer lists" the `into` links that won | `MergeNutrientsResult { nutrient, keptLinks }`: one `Nutrient!` cannot list the links. A built-in `into` link (`b:<nutrient>><effect>`) wins too: an own link may not repeat it (`BUILT_IN_LINK_EXISTS`) |
| design 10.7 `mergeNutrients` moves item links and effect links | it also moves the own CHILDREN of the merged rows under `intoRef` (built-in: `parentKey`), and refuses an `intoRef` under a merged row (`PARENT_CYCLE`). Of several merged rows on one item, the first in `fromIds` moves; an item that has `intoRef` keeps its own row |
| design 10.7 `mergeTags`: "cycle check like `updateTag`" | `updateTag` has no cycle check. `mergeTags` refuses an `intoId` under a merged tag (`PARENT_CYCLE`); `intoId` in `fromIds` is ignored; the tags may be of different types |
| design 10.8 `TagConversionAction { CONVERT OWN KEEP DELETE }` | lower case (`convert own keep delete`), like every other enum of `nutrient.graphql`. `names` with `convert` is allowed only for a BUILT-IN nutrient ("Keep my name"); for an own one rename the row. A `delete` of a tag that has items is skipped (in `skipped`), not refused |
| design 10.8 "per CONVERT or OWN row, add the links, then remove the item tag links, then delete the tag" | the tag delete removes its `ItemTag` rows by ON DELETE CASCADE (and orphans its children by SET NULL), so there is no separate step. The item ids are read BEFORE the delete; that order is what the mutation check pins |
| design 10.8 "Keep my name" writes a version "with only the names replaced" | an existing version keeps its description and links, and its `baseRev` |
| design 10.6 activity `{ converted, deleted }` | `{ converted, created, deleted }`; no row when nothing changed |
| design 10.7 `ImportResult!`; plan N1c.5 "`IMPORT` activity" | `NutrientImportResult` (rows written per model, `skipped`, `unknownKeys`). No `ImportResult` type exists. The imports write NO activity row: an import's one `IMPORT` row comes from the web's `recordImport`, as for every import. `ImportCountsInput` has no nutrient count yet (see the notes below) |
| plan N1c.5 "publish in `finally`" | in `finally`, but only after the ONE transaction committed and only when a row was written: a rolled-back call changed nothing |
| the imports | an id is checked with `requireOwnRowOrUnclaimed` (another household's id refuses the call); a version is found by (household, kind, key) and an own link by its ends, so a file id that differs from the stored row's replaces the stored row (`replace`) under the stored id. A `parentRef` may name a row LATER in the file. A unit, basis or amount that is not valid is dropped (null), not refused |
| `referenceOverrideForWrite` | an `{ forImport }` option: drops a broken link; when EVERY link of the file was dropped, the built-in links stay (an empty list would read as "no sources") |
| plan N1c.4 mutation "delete the tag before adding the item links, with a failing link write inside the transaction" | two tests: the read-before-delete order (the item lost its link) and the transaction (the SECOND link write fails). A failure on the FIRST write could not tell a transaction from none: nothing was written yet either way |

Notes for PR N1d and N2:

- `ImportCountsInput` (`recordImport`) has no key for the nutrient models. N2 (backups)
  should add optional counts (adding an optional input field is safe), or send them in an
  existing one.
- A converted tag whose item already has a `declined` row for that nutrient keeps the
  `declined` row (`createMany` with `skipDuplicates`). N4 may want "convert" to turn it into
  `contains`.
- The imports check a parent loop only inside the file, not through stored rows.

## PR N1d — MCP for nutrients (release G)

Design 10.2.5, 10.14.

- [x] **N1d.1 Documents.** `lib/mcp/documents.ts`: `NUTRIENTS`, `EFFECTS`, `ITEMS_BY_EFFECT`;
  item answers add `nutrients`. `readOnly.test.ts` covers them.
- [x] **N1d.2 Tools.** `lib/mcp/tools/listNutrients.ts`, `listEffects.ts`,
  `getItemsByEffect.ts` (answers `main`, `bothWays`, counts, `hiddenCount`), and the
  `effects` argument of `getShoppingNeeds.ts` (the `bothWays` needs in a separate list). Each
  through `runQuery`. Tests beside each tool (`apps/server/src/test/mcpRpc.ts`). Mutation:
  merge `bothWays` into `main` in the tool → red.
- [x] **N1d.3 Instructions.** `SERVER_INSTRUCTIONS` (`lib/mcp/server.ts`) gets the lines of
  design 10.14; `server.test.ts` checks each sentence. Mutation: drop the "not medical
  advice" sentence → red.
- [x] **N1d.4 Guide.** `apps/design/src/content/docs/guides/mcp.mdx`: the new tools.
- E2E: `e2e/tests/mcp-shopping-api.spec.ts` (cloud) with new cases for the three tools.
- Gate: full (the design guide build too).

**As built (PR N1d, 2026-12-11).** Where the code differs from the tasks and the design:

| The plan or design said | What was built, and why |
|---|---|
| (not in the plan) | `Item.nutrients` reads every item of one list in ONE query (`lib/itemNutrientBatch.ts`, `requestCache.itemNutrientBatch`). The item answers select `nutrients` on EVERY item of the household; one read per item would be one query per item. No answer is kept after its batch, so a later field of a mutation reads fresh rows |
| design 10.14 `get_items_by_effect` "the counts per level of `main`, the count of `bothWays` and `hiddenCount`" | one `counts` object: `mainByLevel` (a map, not the GraphQL list), `bothWays`, `hidden`; with `lowStockOnly` also `notLow`, and `mainByLevel` and `bothWays` counted again from what is kept (the server counted every match) |
| design 10.14 `lowStockOnly` | needs a location: with no `locationId` it reads the default location (rule M10), like the other tools. It keeps only items with a stock row there whose status is not `ok`, in BOTH groups |
| design 10.14 `get_shopping_needs` "the `bothWays` items in a separate list" | `bothWays` has the shape of the answer: a list without `vendorId`, the three vendor groups with it. Each kept line gets `effects` (the picks that matched, both sides named). Also `effectPicks` (the picks with effect names) and `leftOutByEffects` (lines no pick matched) |
| design 10.7 `description: String` | in the MCP answers a text is `{ en, tw }` for built-in text, one string for text the household wrote, `null` for none (`textOf` in `lib/mcp/nutrientShapes.ts`); the GraphQL field is a `ReferenceText` list (as built in N1b) |
| (not in the design) | an effect ref the household does not have is a tool error ("No effect has the ref … Use a "ref" from list_effects."). The `itemsByEffect` query itself answers "nothing matches" for it, which an agent could read as "no item helps" |
| (not in the plan) | `readOnly.test.ts` validates every document against the schema. `runQuery` validates at call time, so before this a typo failed only when a tool ran |
| N1d.2 "tests beside each tool" | `list_effects` is tested in `listNutrients.test.ts` (one fixture for both); the fixture is `src/test/mcpEffectFixtures.ts`. Shared shapes are in `lib/mcp/nutrientShapes.ts` |
| E2E: `mcp-shopping-api.spec.ts` | test 6 there. `account-tokens.spec.ts` pins the tool names too, so it was updated (ten tools) |
| (extra task of the main session) | `scripts/verify-migration.ts` gets `assertNameSuggestions` for M1's migration, and the exact `ActivityAction` list now has 23 values (`NAMES_FILLED`). Not run in this PR: only the main session runs `verify:migration` |

Notes for PR N2:

- `Item.nutrients` can now be selected on a list (one query per list). The web documents may
  select it instead of a new batch read.
- The MCP reads `NUTRIENTS`, `EFFECTS` and `ITEMS_BY_EFFECT` only through `runQuery`; nothing
  in `QUERIES_BY_KIND` changes for the MCP.

## PR L2 — links, web (release B)

Design 5.3 S2, 5.1.2.

- [x] **L2.1 Dexie.** The next free version (v25 today; check `apps/web/src/db/index.ts`
  first): items copy `wikidataUrl` into `links` in the upgrade function AND in the
  `on('populate')` rule of `apps/web/src/db/CLAUDE.md`; vendors get `links: []`. Test in
  `db/migrations.test.ts` (or the file the repo uses) with a v24 database. Mutation: skip
  the copy → red.
- [x] **L2.2 Local writers.** `db/operations.ts`: `createItem`, `updateItem`, `createVendor`,
  `updateVendor` write `links` through `checkLinks` (strict only for links the person
  edited), and the item mirror rule. Tests in `operations.test.ts`. Mutation: drop an
  unknown kind on a save that did not touch it → red (`"future-kind"`).
- [x] **L2.3 Documents and hooks.** `apollo/operations/items.graphql`, `vendors.graphql`,
  `import.graphql`, `export.graphql`, `itemStocks.graphql` select `links`, not
  `wikidataUrl`. `hooks/useItems.ts`, `useVendors` map them. Grep the test files for
  untyped mocks of the old field (root `CLAUDE.md`).
- [x] **L2.4 The link field.** `components/shared/LinksField/` (+ story, story test, test):
  a list of URLs; for vendors a kind select (`LINK_KINDS.vendor`); unknown kinds listed
  under "Other links" and kept. Item Info tab (`routes/items/$id/index.tsx`, `ItemForm`)
  replaces "Wikidata URL"; vendor Info tab gets the field. Screenshots before and after,
  390 px, EN and TW.
- [x] **L2.5 Backups.** `lib/exportData.ts` writes `links`; `lib/importData.ts` reads an old
  file's `wikidataUrl` as a one-link list, drops an invalid link and counts it. Tests in
  `exportData.test.ts`, `importData.test.ts`. Mutation: refuse the file on an `http://`
  link → red.
- [x] **L2.6 Docs.** `apps/web/src/db/CLAUDE.md` (v25), `routes/items/CLAUDE.md`,
  `routes/settings/household/vendors/CLAUDE.md`.
- E2E: `e2e/tests/item-management.spec.ts` (local, cloud; add and remove item links, read
  back), `e2e/tests/settings/vendors.spec.ts` (local, cloud; one link per kind),
  `e2e/tests/settings/import-export-local.spec.ts` (local),
  `e2e/tests/settings/import-export-cloud.spec.ts` (cloud), `e2e/tests/a11y.spec.ts` (local).
- Gate: full.

**As built (PR L2, 2026-12-11).** Where the code differs from the tasks above:

| The plan said | What was built, and why |
|---|---|
| L2.1: copy `wikidataUrl` into `links` "in the upgrade function AND in the `on('populate')` rule" | the upgrade only. A fresh database has no items or vendors, and every writer of a new row writes `links`, so populate has nothing to seed (the v21 to v24 case, `apps/web/src/db/CLAUDE.md`). `upgradeV25.test.ts` checks a fresh database too |
| L2.2: "strict only for links the person edited" | the local writers keep EVERY unknown kind (`checkLinks(…, { keepUnknownKinds: true })`, `lib/linkWrites.ts`). The forms offer only known kinds, so a link the person edited always has one; a link with an unknown kind is shown under "Other links" and cannot be edited. The server stays strict with its own list |
| L2.2: the item mirror rule in the local writers | needed the server's list rule for a `wikidataUrl`-only write. `storedLinksOf` and a new `linksWithWikidataUrl` moved to `packages/types/src/links.ts`; the server's `itemLinksForWrite` calls it (a refactor of `apps/server/src/lib/links.ts` in this web PR; its 93 tests stay green) |
| L2.3: `import.graphql`, `export.graphql` select `links` | neither selects an item or vendor row to keep: a cloud export reads `GetItems` and `GetVendors` (which select `links` now), and the import mutations' answers are thrown away. Only the comments of `import.graphql` changed. `CreateVendor` also takes `$links` and selects `links` (for plan PR T2) |
| L2.3 (not in the plan) | the web never SENDS `wikidataUrl` any more: `toUpdateItemInput` drops the key and `toItemInput` sends `links` instead. Without this, PR L3's removal of the input field would break this bundle |
| L2.4: "for vendors a kind select" | a group of three buttons (Website, Online shop, Store list): the design guide's rule *A choice of 2 or 3 options* (owner request 2026-12-10). The design guide got a section, *Patterns › Forms › A links field* |
| L2.4 (not in the plan) | the item Info tab and the vendor Info tab send `links` only when the list changed, so a rename never rewrites the links (and never sends a kind an older server might not know). An `http://` address or a repeated one shows an error and turns Save off; the old Wikidata URL field took `http://` and never turned Save off |
| L2.5: "drops an invalid link and counts it" | the count shows on the import card after the import, in both modes: "{n} links were not imported, because they are not https:// links or have no kind." (`settings.import.droppedLinks`). It counts every link of the file's items and vendors, also of a row a `skip` conflict leaves out. An old file's `wikidataUrl: null` or `''` gives no list, so `replace` keeps the stored links |

## PR L2b — links field follow-up (release B)

The owner's review of PR L2 (#610), 2026-12-11. Web only: no server, schema or GraphQL
change. The link `title` field is NOT here: it needs a server change first, and its web part
comes in a later PR.

- [x] **L2b.1 Two rows per link.** Row 1: the kind, and Remove on the right. Row 2: the
  address, and an "Open … in a new tab" icon link on the right (`rel="noopener noreferrer"`).
  An item's kind is the source name read from the address, or "New link" (`links.newLink`).
  The "Other links" rows have the same two rows.
- [x] **L2b.2 The delete icon.** Remove uses `Trash2` with `destructive-ghost`, the icon
  every delete button in the app uses (`DeleteButton` callers). The design guide got the
  rule *Components › Button › Delete or close*. Follow-up #614 (docs only, merged
  2026-12-11, `c7e481d2`) added the owner's rules for the pill X, the top bar cancel X and
  specific delete icons.
- [x] **L2b.3 The vendor kind is a dropdown** (`components/ui/select`). Three buttons were
  easy to tap by accident, and the change went unseen. The design guide's *A choice of 2 or 3
  options* got an exception for a choice repeated on every row of a list.
- [x] **L2b.4 The item test gap of L2.** *a save of another field sends no links* in
  `routes/items/$id/links.test.tsx` wraps `updateItem` in a spy; it goes red when the Info
  tab always sends `links`.
- [x] **L2b.5 Docs and E2E.** `e2e/pages/LinksField.ts` (`getKindSelect`, `pickKind`),
  `settings/vendors.spec.ts`, an axe scan of the open dropdown in `a11y.spec.ts`, the
  CLAUDE.md files.

## PR T1a — template v2 format and loader (release C)

Design 6.2 to 6.4.

- [x] **T1a.1 Measure.** Build once on `develop` and write down the main chunk size (through
  `pnpm gate:build`). The plan's number is the one you measure, not a doc's.
- [x] **T1a.2 Split.** `apps/web/src/data/template/` (`vendors.ts`, `tags.ts`,
  `items/<area>.ts`, `index.ts`). Today's 84 items (the plan said 85) keep their keys and names (never change
  them in place: `catalogNameFillSql()` and Dexie v23 depend on them). *Changed 2026-12-14
  (PR T1b, owner): the template may change or remove any row; the fill reads its own frozen
  copy. Design 6.2 and 6.3.1.* New types of design 6.2
  (`StoreKind`, `VendorLinkKind`, `ShoppingKind`, `fixedVendorKeys`, `nutrients` with
  `source`). `apps/web/src/data/template.ts` becomes a re-export until every reader moves.
- [x] **T1a.3 Loader.** `lib/templateLoader.ts`: `loadTemplate()` with `import()`. Onboarding
  and the new pages use it. Decide per reader whether `lib/catalogNameFill.ts` and
  `lib/templateSuggestions.ts` may stay static (measure). Measure again; write both numbers
  in the PR.
- [x] **T1a.4 Content tests.** `data/template/template.test.ts`: both names on every row;
  unit keys exist in `data/units.ts`; every nutrient entry has an `https` source; every
  vendor link has a kind; no store in the "left out" list of design 6.6.2 (a fixed list in the
  test); the raw brown rice amount is per 100 g as sold (fibre 3.6 g). Mutations: an entry
  without a source → red; add Shopee → red.
- [x] **T1a.5 Match rule.** `lib/templateMatch.ts`, `templateMatchKey(text)` (design 6.4).
  Test: "‼️Omega-6" matches "omega-6"; case and spaces ignored. Mutation: do not strip the
  leading emoji → red.
- [x] **T1a.6 First content batch.** The stores of design 6.6.1 with their links (official
  domains only), and one item area (produce). Owner review before merge (Q28).
- [x] **T1a.7 Emergency fields** (added 2026-12-10, addendum section 4.7). `TemplateItem`
  gains `consumable`, `expirationMode`, `expirationThreshold` and `emergency` (packs,
  per-person amounts, care group, sources), and `emergencySources`. Content tests: every
  `emergency` entry has a source; an amount never rests only on `kuma-news`. Mutations: drop a
  source → red; an amount sourced only from `kuma-news` → red. No rows yet: they come in the
  T1b emergency batch.
- E2E: `e2e/tests/onboarding.spec.ts` (local), `e2e/tests/catalog-names.spec.ts` (local).
- Gate: as `pnpm gate` picks (web; full if `packages/**` changed).

### As built (PR T1a, 2026-12-11)

| Part | What was built |
|---|---|
| Main chunk (T1a.1, T1a.3) | `pnpm gate:build`, `dist/assets/index-*.js`: before 1,880.07 kB (gzip 552.01 kB); after 1,869.37 kB (gzip 551.74 kB), 10.70 kB smaller although the template grew. The template chunk: `index-*.js`, 33.88 kB (gzip 6.76 kB), loaded on demand |
| Split (T1a.2) | `apps/web/src/data/template/`: `types.ts`, `tags.ts`, `tagIcons.ts`, `vendors.ts`, `emergencySources.ts`, `items/{produce,food,personalCare,household}.ts`, `index.ts`. `data/template.ts` is DELETED, not a re-export: every reader moved in this PR |
| The one-time name fill | `lib/catalogNameFill.ts` reads a FROZEN copy, `data/catalogNameFillPairs.ts` (132 pairs of 2026-11-29), not the template. `catalogNameFill.test.ts` checks the printed lists against the migration file |
| Loader (T1a.3) | `lib/templateLoader.ts`: `loadTemplate()` (`import()`), `loadedTemplate()`, `useTemplate()`. Readers: onboarding (route, both browsers, `useOnboardingSetup`), `suggest` (item and store rows only once loaded). Static: `tags.ts` (`applyTemplate`, `templateTagCreate`, the tag suggestions). Guard: `lib/templateLoader.guard.test.ts`. Tests load the template once in `src/test/setup.ts` |
| Content tests (T1a.4, T1a.7) | `data/template/template.test.ts` |
| Match rule (T1a.5) | `lib/templateMatch.ts`, `templateMatchKey` |
| Content (T1a.6) | 47 stores (design 6.6.1; HOLA and 特力屋 are two rows), 40 new produce rows, brown rice with two FDC amounts. 125 items in all. After the owner's review (2026-12-12): the 14 stores kept from v1 use the brand's own names (POYA, NITORI, COSMED, 7-ELEVEN, momo, PChome 24h, LOPIA, I-Mei 義美, IKEA宜家家居, 宜得利家居), and three stores got EN names (Funcom Supermarket, GAKUDEN Bakery, Cheese Duke). Renaming the vendor rows a household already has: a one-off script, below (owner decision 2026-12-12, option B) |
| Category icons (Q51) | `TemplateTag.icon`, a union of the 39 names in `tagIcons.ts` (lucide kebab-case names); every template tag has one. Data only |

**Renaming one household's store rows** (owner decision 2026-12-12, option B; no migration,
no Dexie upgrade, no deploy: a person runs it by hand with the owner's consent).
`apps/server/scripts/rename-template-vendors.ts`, with its rule and map in
`apps/server/scripts/vendorRename.ts` (unit tests `vendorRename.test.ts`):

| Step | Command (from the repo root) | What it does |
|---|---|---|
| Dry run | `VENDOR_RENAME_DATABASE_URL=<url> pnpm --filter server rename:vendors <householdId>` | Prints every row it would rename (id, old and new `names` and `name`) and every row it skips, with the reason (`no-match`, `two-stores`, `already-official`). Writes nothing |
| Apply | the same, plus `--apply` | Writes all renames in ONE transaction, `names` and the mirror `name` together; prints the undo JSON and saves it as `apps/server/vendor-rename-<household>-<time>.json` |
| Undo | the same, plus `--undo <file>` | Restores the old values, in one transaction, only on rows that still hold exactly what `--apply` wrote |

The rule: trim and lower-case; a row matches a store when any language or the mirror is one
of its spellings; a language holding anything else is never changed; an empty language
gets the official name; a row matching two stores is skipped. The URL comes only from
`VENDOR_RENAME_DATABASE_URL` (never `.env`); no message prints a URL or host. No activity
row (`updateVendor` writes none) and no live event (open tabs refetch later). Local Dexie
data is not covered.

**Run on production, 2026-12-12.** The owner ran it on their household: 4 stores were
renamed. Many rows were skipped as `no-match`, because the owner writes both names in ONE
field (all in `names.tw`, the mirror `name` the same), for example `Poya 寶雅`. PR #623
(`chore/vendor-rename-combined-names`) adds those combined spellings to the map for 10
template stores (`PX Mart 全聯`, `I-Mei Food 義美食品`, `Nitori 宜得利家居`, `Poya 寶雅`,
`Costco 好市多`, `Cosmed 康是美`, `Simple Mart 美廉社`, `Muji 無印良品`,
`Uni-Prosperity 樂家康`, `Daiso 大創`), plus `馬可先生烘焙坊` for Mr. Mark (owner answer on
#623; that row holds it in `names.en`). MUJI, DAISO, Uni-PROSPERiTY and Mr. Mark are new to
the map. The rule did not change: a match on one language sets it to the official name, and
the empty language is filled. A second run reports the renamed rows as `already-official`.
Left out: names that are not template stores, and `Family Mart 全家（天和鮮物）`, which the
owner renamed by hand on production.

**Later, its own PR (Q51):** SHOWING the category icons (tags, filters, onboarding) and
letting a person pick an icon for their own tag (the hand-picked set of 80 to 120 lucide
icons, searchable in EN and TW) need a server field (`Tag.icon`, Dexie, backups, GraphQL).
Not planned yet.

## PR T1b — template content, the rest (release C)

Data only, in batches by area (design 6.1: about 400 to 600 items). Each batch: both names,
units, tags, `shopping`, item links, and the nutrient amounts with their TFDA or FDC source
(design 10.3). The content test of T1a.4 must pass. Owner review per batch (Q28). The
plan's content task writes the batch; the code PRs do not wait for it.

**The emergency batch** (added 2026-12-10, addendum section 3): 98 rows in 10 groups (88 new,
10 linked to today's rows), the "Emergency supplies 防災用品" tag branch (Q37), and the
ownership check of any new outdoor or hardware store (Q40). Each row names its sources
(`emergencySources`). The owner answered Q30 to Q41 on 2026-12-11 (addendum section 6). Q35 and Q63: the batch
sets no fixed 90-day warning and no new `expirationThreshold`.

*As built (PR #693, 2026-12-19, branch `feature/templates-t1b-emergency`; waiting for the
owner's review):* 87 new items at first (`data/template/items/emergency.ts`), an `emergency` entry on
11 older items (the addendum's 10, plus `instant-rice` and `unsalted-mixed-nuts`, which
came in #643), the 7 tags, and two stores that pass the Q40 check (Showba 小北百貨,
home-goods; DECATHLON 迪卡儂, a new store kind `sports-outdoor`). 264 items after it. After
the owner's first review: candy added (design 6.3.1 now names the exception), names put the
variant last in brackets (design guide, *Copy Guidelines*), a new item kind `outdoor`, and
14 new units (58; the one-time fill keeps its frozen 44, `FILL_UNITS`). After the second review: only a small difference is a variant;
older items renamed to the rule with no list of old names (one active household); 6
joined rows split into 14; "jar" is a second EN word of 罐. After the third review: an
item uses its own name (草莓果醬, 保久乳 back), 3 general categories left out: 6 older
items renamed, 92 new items. After the fourth review: 防災食品 broken into real items (餅乾
added); 11 general entries keep a description that asks for a real product (a new
`TemplateItem.description`, written by "Add from template"); a new tag Medicines 藥品: 95
new items, 272 in all, 35 tags. Then 止痛藥, 止瀉藥, 胃藥 and 軟便劑 (Ready.gov; owner
decision 2026-12-19, over Q41 for these four): 99 new items, 276 in all. No emergency type
change: T1a already had the fields. Older rows are not renamed yet: the template matches
household items by name. Rows, names, sources and open questions:
[`2026-12-19-emergency-batch-sources.md`](2026-12-19-emergency-batch-sources.md).

**The household goods batch** (PR #697, 2026-12-19, branch `feature/templates-t1b-household`; merged
2026-12-19): 51 new items in `data/template/items/household.ts` (kitchen
cleaning, laundry, cleaners by surface, cleaning tools, damp and pests, paper goods, kitchen
wraps and bags, small home supplies) and a new child tag Laundry 洗衣用品 under Household
(icon `washing-machine`). Every row is `shopping: 'household'`; tools are
`consumable: false`; only the 環境用藥 rows (殺蟲劑, 蚊香, 液體電蚊香, 蟑螂藥) track a date.
After the owner's first review (2026-12-19): 衛生紙 split into 抽取式 and 捲筒式, 14 more
rows the owner asked for, a Worship Supplies 祭祀用品 tag, and `household` items also link
drugstores and warehouse stores (`SHOPPING_STORE_KINDS`, design 6.2). Second round: 酒精（75%）
and the batteries track a date, both 衛生紙 rows are Household Supplies, and a new item kind
`worship` (祭祀用品: supermarket, hypermarket; 小北百貨 fixed) for 線香 and 金紙. 342 items and
37 tags after it. No nutrients, links or descriptions. Rows,
sources and open questions:
[`2026-12-19-household-batch-sources.md`](2026-12-19-household-batch-sources.md).

**The personal care batch** (PR #698, 2026-12-20, branch `feature/templates-t1b-personal-care`; merged
2026-12-21): 54 new items in `data/template/items/personalCare.ts` (hair, bath
and body, skin and face, oral care, shaving, period care, hands and small health supplies).
Every row is `shopping: 'personal-care'`; no new tag, store or unit; tools are
`consumable: false`; five sterile or medical rows and 防蚊液 track a date, the cosmetics do
not. After the owner's first review (2026-12-21): `personal-care` items also link
supermarkets, hypermarkets and warehouse stores (`SHOPPING_STORE_KINDS`, design 6.2); 6 more
rows (吸油面紙, 修眉刀, 髮圈, 爽身粉, 身體乳, 保險套 with a date); 乳液 is Face Lotion in EN.
402 items after it. Rows, sources and answers:
[`2026-12-20-personal-care-batch-sources.md`](2026-12-20-personal-care-batch-sources.md).

**The more food batch** (PR #699, 2026-12-21, branch `feature/templates-t1b-food`; waiting for the
owner's review): 100 new items at the end of `data/template/items/food.ts` (seasonings and
sauces, baking and cooking powders, noodles and dry goods, eggs, tofu and dairy, meat and
seafood, frozen vegetables and wrappers, canned food, drinks, bread). No new store, unit or
item kind; 15 perishable rows track a date. After the owner's first review (2026-12-21): a
Baking Supplies 烘焙材料 tag (flours, starches, yeast, baking powder; butter and cream too),
5 more rows (烏龍茶（茶葉）, 綠茶（茶包）, 紅茶（茶包）, 雜糧麵包, 藍莓（冷凍）), 乾香菇 is 香菇（乾）, and 8 older
fresh food rows (牛奶, 雞蛋, 豆腐, 豆干, 豆漿, 優格（無糖）, 仙草茶, 甜粿) track their date.
After round 2: 紅茶（茶葉）, 綠茶（茶葉） added, the tea rows named by tea with the form in brackets, the older 紅茶 drink is 紅茶（鋁箔包）; bread keeps no date.
502 items and 38 tags after it. Rows, sources and open questions:
[`2026-12-21-food-batch-sources.md`](2026-12-21-food-batch-sources.md).

**The frozen food, sauces and supplements batch** (PR #702, 2026-12-24, branch
`feature/templates-t1b-frozen-sauces-supplements`; waiting for the owner's review): new
items in three new files, `data/template/items/frozenReady.ts` (frozen vegetables, fruit
and fish, dumplings, hot pot foods, ready-to-eat food), `items/seasonings.ts` (sauces,
Taiwanese pickles, oils, spices, stock powders) and `items/supplements.ts`. No new tag,
unit, store or item kind. Supplements are food under TW law, so they keep `personal-care`
(design 6.3.1 rule 10); every supplement, old and new, tracks its date. After the owner's
first review (2026-12-24): no convenience store food (no row uses `ready-meal`), more hot
pot foods, sweet dressings, MSG and stock powders; 納豆激酶 out. 107 new items, 735 items
after it. Rows, sources and answers:
[`2026-12-24-frozen-sauces-supplements-batch-sources.md`](2026-12-24-frozen-sauces-supplements-batch-sources.md).

**The 義美 batch and the health rule** (PR #643, 2026-12-14). 41 items named after 義美
products and 16 healthy everyday items, each with a source
([`2026-12-14-imei-name-sources.md`](2026-12-14-imei-name-sources.md)). The owner also
removed 5 unhealthy items of the first template (donut, castella, pineapple-bun,
red-bean-bun, frozen-waffles; sports-drink and instant-noodles were removed, then kept by
the owner) and replaced the v1 frozen-name rule with the content guideline of design 6.3.1.
The template has 177 items after it.

## PR T4 — emergency packs (release C or a later web release)

Addendum [`2026-12-10-emergency-supplies-addendum.md`](2026-12-10-emergency-supplies-addendum.md),
sections 4.3 to 4.5 and 5.1 (tasks T4.1 to T4.4 are listed there). Web only, both modes, no
server change: the location comes from the existing `createLocation` (local and cloud).
Gate: full (i18n changes). E2E: `e2e/tests/catalog-templates.spec.ts` (local, cloud),
`e2e/tests/a11y.spec.ts` (local).

### As built (PR T4, 2026-12-25)

Web only, both modes, no server change, no Dexie version. What people see: design guide
`patterns/emergency-packs.mdx` (a new page: the guide had no "Add from template" page).

| Part | What was built |
|---|---|
| T4.1 the pure rule | `lib/emergencyPack.ts`: `packItems` (the rows of a pack; care rows only with their box on), `packStockTarget` (the target, refill = target, the rule for the preview, the sources), `templateItemUnits` (the home water bottle size), `validPackSettings`, `packLocationTarget` (reuse a visible, stockable location with the same name) |
| T4.2 the plan and the writers | `planTemplateAdd` takes `pack`, `newLocationName` and `alreadyStocked` (and, since round 3 below, `packItemKeys` and `packAt`). With a pack it stocks every ticked pack row at the pack location, the household's matching items too, with the pack targets; with `newLocationName` it stocks at `NEW_LOCATION_ID` and sets `plan.newLocation`. `runTemplatePlanLocal` and `runTemplatePlanCloud` create the location first (local `createLocation`, cloud the existing `CreateLocation` mutation), move the plan there (`planAtLocation`) and call `onLocationCreated`. Local writes a household item's row with `upsertItemStock` only when none is there; cloud's `bulkCreateItemStocks` already skips an existing pair |
| T4.3 the page | **Go bag** and **Home stockpile** in the Emergency packs view (`TemplatePackStart`; a view since the owner review, below), the settings (`TemplatePackSettings`: where, people, days, bottle size, Also for), the pack box in the place of the stock box (`TemplatePackSummary`), the location line and one target line per row in `TemplatePreview`, the stocked count in `TemplateProgress`. EN and TW texts under `addFromTemplate.pack` |
| T4.4 E2E | `catalog-templates.spec.ts`: a go bag into a new location (local, cloud), read back from the backend; `a11y.spec.ts`: the pack settings, the pack box and the preview, light and dark |

**Left out on purpose (owner brief for T4):** the sub-location choice of Q30, the warning
switches beside a location name (section 4.5 of the addendum, Q35, Q63 to Q66), and the later
items of Q39. They belong to the sub-locations feature.

**What the plan got wrong.**

- *"Water target 2"* (T4.4). The water rows count in mL or L (`targetUnit: 'measurement'`,
  set in the T1b batch), and a target is stored in the tracking unit. So the go bag water
  target for one person is **1200** (mL), shown as "1,200 mL (2 bottle)".
- *"Stock rows only for new items"* (T2's plan, reused by T4). A pack must also stock the
  household's own matching items at the pack location, or a household that has water gets a
  go bag with no water. T4 adds this, only for a pack.
- *Tools at the home stockpile.* The addendum says "1 per bag" for tools; for the home
  stockpile the pack gives 1 for the household (not 1 per person).
- *A failed run after the location was made* would make a second location on Add again.
  The page keeps the made location's id (`onLocationCreated`) and the error line names it.

**Owner review, round 1 (2026-12-25).**

- *Decided as recommended:* a go bag counts 3 days for a per-day row; in the home
  stockpile a tool gets 1 for the household; the default names are "Go bag" / 緊急避難包
  and "Emergency stockpile" / 防災儲備; the go bag water is 1200 mL for one person.
- *Owner decision: the overview becomes a menu.* Items, Vendors, **Emergency packs** and
  **Nutrients** are rows with a one-line summary, each opening its own view
  (`TemplateSectionView`). The pack buttons, the pack settings and the pack box moved into
  the Emergency packs view; "Nutrients for items you have" and the composition tag
  conversion (N3b, N4) moved into the Nutrients view. The overview keeps the stock box
  (gone while a pack is in use) and Back / Preview. Design guide
  `patterns/add-from-template.mdx` (new page).

**Owner review, round 2 (2026-12-25).** The preview said "Set your own amount" on every
row with no sourced amount. Now the targets come in two groups: **Amounts from the
national guides** (each row keeps its rule and sources) and **Set your own amount** (ONE
note under the group name, then name and target only). Design guide
`patterns/emergency-packs.mdx`, *The targets*.

**Owner review, round 3 (2026-12-25).** Two known gaps of the PR were fixed:

- *The preview count.* A pack that reused a location that was not the active one counted
  the rows that were there already. The page now reads the stock of the pack location
  (`useStockedItemIdsAt`, local Dexie or cloud `PantryData`) and passes it as
  `alreadyStocked` for every existing pack location. Preview waits until it has loaded.
- *Owner decision: a pack's rows are picked like items, and a pack no longer replaces the
  normal picks.* The pack box opens the pack's rows in `TemplateItemsBrowser` (new props
  `onlyKeys` and `householdKeys`: "In the household", still pickable). All rows start
  ticked. `planTemplateAdd` takes `packItemKeys` and `packAt`: pack rows go to the pack
  location with the pack targets; the Items view picks go to `stockAt` (the active
  location, stock box on) as without a pack. An item in both, at the same place, gets one
  row (the pack's). The stock box stays on the overview with a pack. The preview and the
  done screen count each place apart. Design guide `patterns/emergency-packs.mdx`, *The
  pack's rows are picked like items* and *Each pick goes to its own place*.

## PR T2 — "Add from template", onboarding (release C)

Design 7, 7.3.1.

- [x] **T2.1 The function.** `lib/addFromTemplate.ts`: one input (picked items, picked
  stores, `stockAt?: locationId`), a local path (`db/operations.ts`) and a cloud path (the
  bulk imports in the order of design 7.3, ids made on the client). Matching by
  `templateMatchKey`; tag types by the rule of 6.4; vendors with no links get the template
  links (added, never replaced); links by `shopping` kind (6.2). Tests
  `addFromTemplate.test.ts` (local) and `addFromTemplate.cloud.test.tsx`. Mutations: skip the
  match → the "run twice, no second row" test is red; write stock when `stockAt` is absent →
  red; write a quantity other than 0 → red; stock at `DEFAULT_LOCATION_ID` instead of
  `stockAt` → red.
- [x] **T2.2 The page.** `routes/settings/household/template.tsx` and the card on
  `/settings/household`; components in `components/template/` (pick items, pick stores, the
  stock box, the preview, the progress). Cloud: `owner` or `manager` only; the stock box only
  for `participant` or above at the active location; the box text names the location.
  Stories and story tests for each component.
- [x] **T2.3 Onboarding.** `hooks/useOnboardingSetup.ts` calls `addFromTemplate`. The box is
  on by default when an active location exists and the person may write stock there; the
  step waits for the cloud location list; a cloud `member` skips the template steps and sees
  `onboarding.templateManagersOnly` and "Continue" (design 7.3.1, Q23). Tests in
  `routes/onboarding.test.tsx` and `useOnboardingSetup.test.ts`. Mutation: write at the
  `'local'` sentinel in cloud → red.
- [x] **T2.4 Cloud E2E for onboarding (#347).** Add `e2e/tests/onboarding.spec.ts` to
  `CLOUD_SPECS`, with a backend read-back. Update the root `CLAUDE.md` line "Do not add
  `onboarding.spec.ts`" (the reason is gone), and close issue #347 in the PR.
- [x] **T2.5 Docs.** `routes/settings/CLAUDE.md`, `i18n/CLAUDE.md` (onboarding), the design
  guide if a new pattern appears.
- E2E: new `e2e/tests/catalog-templates.spec.ts` (local, cloud; a household with "‼️Omega-6"
  and one vendor; preview; no duplicates; box off and on; read back),
  `e2e/tests/onboarding.spec.ts` (local, cloud), `e2e/tests/a11y.spec.ts` (local).
- Gate: full.

### As built (PR T2, 2026-12-12)

| Part | What was built |
|---|---|
| The plan (T2.1) | `lib/addFromTemplate.ts`: `planTemplateAdd(template, household, input)` is pure and gives the rows to write, with ids made on the client. The preview reads the same plan, so the preview and the write cannot differ. `templateKeysInHousehold` gives the picked items that are "Already added" and the stores that start ticked |
| Local writer | `runTemplatePlanLocal(plan, cartLocationId)`: `createTagType`, `createTag`, `createVendor` (with links), `updateVendor` (links of a store that had none), `createItem` (stock only with `stockAt`) |
| Cloud writer | `runTemplatePlanCloud(client, plan)`: `bulkCreateTagTypes`, `bulkCreateTags`, `bulkCreateVendors`, one `updateVendor` per store that gets links, `bulkCreateItems`, then `bulkCreateItemStocks` only with `stockAt`; at most 50 rows a call. No server change. A failed call stops the run; the rows already sent stay, and a second run matches them |
| Existing stores get links (owner request 2026-12-12) | a picked template store that matches a household store with NO links gets the template links (`vendorLinks` in the plan; `updateVendor` in cloud, `updateVendor` in Dexie). A store with links keeps them. The household's matching stores start ticked, so they are picked unless the person unticks them |
| The match | `templateMatchKey` on every name of both sides. A tag type with no match goes under the household type that holds the matched tags of that template type, when they are all under one type. A new tag with a parent takes the parent's type. The first match by creation date wins; the preview names a template row that matched more than one household row |
| Hooks | `hooks/useAddFromTemplate.ts`: `useTemplateHousehold` (the four lists; `read()` reads Dexie again in local), `useTemplateStockTarget` (`waiting`, `none`, or `ready` with the location; never the `'local'` sentinel in cloud), `useRunTemplatePlan` (the writer of the mode, then the reads again) |
| The page (T2.2) | `routes/settings/household/template.tsx`, a card on General (`AddFromTemplateCard`, owner or manager only). Steps: overview with the stock box (off), the item and store pickers (the onboarding browsers, with "Already added", "In the household" and the link count), the preview, the progress and a summary. A household `member` sees a read-only note. Components in `components/template/`: `TemplateStockBox`, `TemplatePreview`, `TemplateProgress` |
| Onboarding (T2.3) | `useOnboardingSetup` runs the same plan and writer in both modes. The stock box is on by default and names the location; Confirm waits while the cloud location list loads. A cloud `member` sees `onboarding.templateManagersOnly` and Continue. Onboarding now makes only the tags the picked items use, links the items to the picked stores of their kind, and writes the store links |
| Bug found (T2.4) | a new cloud account was never sent to onboarding: the redirect read `useItems()` above `ActiveLocationProvider` and got the `'local'` sentinel. Fixed (`OnboardingRedirect`, not on Settings pages). Bug doc: `2026-12-12-bug-cloud-onboarding-redirect.md` |
| Cloud E2E (T2.4) | `onboarding.spec.ts` is in `CLOUD_SPECS` with a backend read-back (closes #347). New `catalog-templates.spec.ts` (local, cloud): an existing store with no links gets the template links, the "‼️Grains" tag is used and not copied, no duplicate after a second visit, the box off and on |

**The stock target is one package, not 0.** Design 7.2 says "the template's
`targetQuantity` and `refillThreshold` (0 when the template has none)", but the template has
no target field. Onboarding has given one package since decision D25 of the catalog names
design (`amountPerPackage` for a measurement item, else 1). T2 keeps D25
(`oneTemplatePackage`) and refill 0, so onboarding does not change its stock numbers.

**The pickers stayed in `components/onboarding/`.** The plan put "pick items, pick stores"
in `components/template/`; the two onboarding browsers already did it, so they gained
optional props instead of moving.

**Five imports for one Add.** `catalog-templates.spec.ts` (cloud) counts the IMPORT activity
rows of one Add and prints them; it fails above 5. Measured: **0**. The bulk imports record
no activity row themselves (the backup import calls `recordImport` for that), and
`updateVendor` records none. Design 7.3 expected one IMPORT row per import. The live events
are still one per import call (each publishes `CATALOG` or `STOCK` in `finally`).

## PR T3 — "Missing names" page (release C)

Design 8.

- [x] **T3.1 The list.** `lib/missingNames.ts`: every row with an empty language, both
  directions, units included; template proposals by `templateMatchKey`; the unit rule of
  `lib/catalogNameFill.ts`; a copy is dropped except for vendors. Test `missingNames.test.ts`.
  Mutations: propose for a filled language → red; keep a TW copy of the EN name on an item →
  red.
- [x] **T3.2 The page.** `routes/settings/household/names.tsx`, the sidebar entry with a
  count, filters by kind and language, Approve / Reject, the bulk actions (at most 50 per
  click in cloud through the update mutations). A `member` sees it read only
  (`settings.catalogReadOnly`). Labels name the row and the language ("TW name of Milk").
  Stories, story tests.
- E2E: new `e2e/tests/missing-names.spec.ts` (local, cloud; both directions; a member read
  only in cloud), `e2e/tests/catalog-names.spec.ts` (local, cloud), `e2e/tests/a11y.spec.ts`
  (local).
- Gate: full (i18n).

### As built (PR T3, 2026-12-12)

| Part | What was built |
|---|---|
| The list (T3.1) | `lib/missingNames.ts`: `missingNames(catalog, template?)`, one line per row and empty language (`key`, `kind`, `rowId`, `field`, `names`, `existing`, `missing`, `ownerNames` for a unit, `proposal`, `source`). Kinds in page order: item, unit, tag, tag type, vendor, recipe, shelf. The system shelf is left out (its name is a translated text). A unit with an EMPTY map is "no unit" and is not listed. A row with no name at all is not listed. Two template rows that match with different names give no proposal. Units use `catalogNameFill()`'s two lists (`unitsEnToTw`, `unitsTwToEn`). Without the template, no line has a proposal (units too), so the sidebar count never loads the template chunk. Test `missingNames.test.ts`, 10 tests |
| Data and writes | `hooks/useMissingNames.ts`: `useMissingNames(template?)` reads the six catalog hooks; `useApproveMissingName()` sends the stored map plus the one new language through `newNames` of the existing update hook of the row (`useUpdateItem` for items and units, then tag, tag type, vendor, recipe, shelf); `approveBatch(lines, mode)` caps cloud at 50 (`CLOUD_BULK_LIMIT`). Test `useMissingNames.test.tsx` |
| The page (T3.2) | `routes/settings/household/names.tsx`: filters (kind, language) as toggle button groups, one `h2` section per kind with a count, "Approve all shown" and "Reject all shown", a status line ("Saved 3 names."; in cloud, "N more names wait…"). One line is `components/settings/MissingNameLine`. A member gets `ReadOnlyNote` (`settings.catalogReadOnly`) and lines with the proposal as text. Labels name the row and the language ("TW name of Milk"; a unit: "TW name of bottle, the package unit of Juice") |
| The sidebar entry | `HOUSEHOLD_SETTINGS_PAGES` gains `/settings/household/names` after Tags, in both modes, with `countsMissingNames: true`. `MissingNamesCount` (`components/settings/`) shows the count after the link in `HouseholdSidebar` and on the mobile `/settings` card (`SettingsNavCard`'s new `badge` prop). It is hidden at 0 and while loading |
| i18n | one new top-level block, `missingNames.*` (EN and TW drafts) |

**Differs from the plan or the design:**

- The read-only text is the existing `settings.catalogReadOnly`, "Only a household owner or
  manager can add or change these." The design quotes "…can change these.", which is no
  existing key. The plan names the key, so the key won.
- "Approve all shown" saves only the shown lines that have a text (the proposal, or what the
  person typed). A line with an empty field stays.
- Reject hides the proposal and empties the field; the line stays, because the name is still
  missing. Reject shows only on a line with a proposal.
- Local mode has no cap: all shown lines are saved in one click, one write each.
- Nutrients and effects are not listed yet: the web has no nutrient data until plan PR N2.

## PR M1 — name suggestions, server (release D)

Design 9.

- [x] **M1.1 Migration and model.** `NameSuggestion` (design 9.1) with the CHECK and the
  unique index (`NULLS NOT DISTINCT` or a generated key). Phase 3's two keys (`nutrientId`,
  `effectId`) are added in this migration only if N1b has merged; else N3 adds them.
- [x] **M1.2 Household rules.** NOT in `emptyHouseholdWhere`, on purpose (design 9.2); a test
  in `invite-join.resolver.test.ts` pins it. `deleteHouseholdData`, `e2eCleanupSql.ts` (one
  more `DELETE` before the catalog deletes), `purge-coverage.test.ts`. A
  `nameSuggestionFake` in `apps/server/src/test/` (the CHECK, the unique key, `P2002`).
- [x] **M1.3 GraphQL.** `schema/nameSuggestion.graphql`: `nameSuggestions(state)` (member),
  `applyNames`, `rejectNameSuggestions`, `restoreNameSuggestions` (manager).
  `resolvers/nameSuggestion.resolver.ts`. The 30-day delete of rejected rows inside every
  write (no job). `NAMES_FILLED` last. Tests `resolvers/name-suggestions.resolver.test.ts`.
  Mutations: `applyNames` writes a filled language (a row filled before the call) → red;
  drop the role check → the `member` test is red; remove the 30-day delete (rows of 31 and
  29 days) → red; restore a row whose language is now filled → red.
- [x] **M1.4 Guards.** The three fields in `publishes` (`CATALOG`);
  `resolvers/names-live-publish.resolver.test.ts`.
- [x] **M1.5 `suggest_names`.** `lib/nameSuggestions.ts`, `createNameSuggestions(prisma,
  caller, input)` with the token's `householdId` passed in; checks with
  `requireHouseholdRole(…, 'member', tx)` and `requireCatalogIds(…, { missing: 'allow' })`;
  the skip rules and limits of design 9.5; `publishHouseholdChange` after the transaction.
  Tool `lib/mcp/tools/suggestNames.ts`. Tests: `nameSuggestions.test.ts` and a new test that
  runs `suggest_names` with a Prisma client whose write methods throw for every model but
  `nameSuggestion`. Mutations: skip `requireCatalogIds` (a fixture of TWO households) → red;
  write another model → red; forget the publish → red.
- [x] **M1.6 Read tools.** `documents.ts`: item answers add `tagIds` and `links`; new
  `list_tags`, `list_missing_names` (at most 200, a cursor). `readOnly.test.ts` covers every
  new document.
- [x] **M1.7 Instructions.** Replace "Every tool only reads…" with the lines of design 9.5;
  `server.test.ts` checks each. Mutation: keep the old line → red.
- E2E: new `e2e/tests/mcp-suggestions-api.spec.ts` (cloud; `CLOUD_SPECS`),
  `e2e/tests/mcp-shopping-api.spec.ts`, `e2e/tests/access-tokens-api.spec.ts`,
  `e2e/tests/household-invites.spec.ts` (cloud).
- Gate: full.

**As built (PR M1, 2026-12-11).** Where the code differs from the tasks and the design:

| The plan or design said | What was built, and why |
|---|---|
| M1.1: one unique index with `NULLS NOT DISTINCT` or a generated key | N1b's idea: the CHECK `"NameSuggestion_one_target"` (`num_nonnulls(…) = 1`, by hand in the migration) and one plain unique index per target column, `(<target>, "field", "lang")`. Prisma reads them, so an upsert names one (`itemId_field_lang`). `householdId` is not in the keys: a target row belongs to one household |
| design 9.1 `@@index([householdId, state, createdAt])` | `@@index([householdId, state, rejectedAt])`: the 30-day delete filters on `rejectedAt` |
| M1.1: add `nutrientId` and `effectId` only if N1b merged | added (N1b merged as #605). `applyNames` writes an own nutrient's or effect's `names` with no mirror column; built-in rows are never listed (both names are in code) |
| design 9.3 `NameSuggestion` (no state fields) | also `state` and `rejectedAt` (the Rejected list of M2 shows "when it was rejected"). Additions only |
| design 9.3 `ApplyNamesResult.skipped: [ID!]` (whose ids?) | the fill's `suggestionId` when given, else its `targetId` |
| design 9.4 "skip a filled language" | also: two fills of one row in one call build on each other (the second one for the same language is skipped). Input rules: a unit field on a non-item (`FIELD_NOT_ON_KIND`), an unknown language (`UNKNOWN_NAME_LANGUAGE`), a text that is empty, over 100 code points or has a line break (`NAME_TEXT_INVALID`) refuse the call; over 500 fills `TOO_MANY_FILLS`; reject and restore take at most 500 ids (`TOO_MANY_IDS`) |
| design 9.5 skip rules | the answer's `skipped[].reason` values: `TARGET_NOT_FOUND`, `FIELD_NOT_ON_KIND`, `UNKNOWN_LANGUAGE`, `TEXT_INVALID`, `ALREADY_FILLED`, `REJECTED_BEFORE` (same text, case and outer spaces ignored), `COPY_OF_OTHER_LANGUAGE` (not for vendors), `ALREADY_PENDING` (the same text waits), `DUPLICATE_IN_CALL` |
| design 9.5 "pending ≤ 2000; over it the call is refused" | the call is refused when the pending rows NOW plus the new pending rows it would add pass 2000 |
| M1.5 `requireHouseholdRole(…, 'member', tx)` | as planned. `requireCatalogIds` runs before the transaction: it reads with the global client (it has no `db` argument) |
| M1.6 `list_missing_names` | computed in the tool from one query document (`CATALOG_NAMES`: every name map plus `nameSuggestions`), so no new GraphQL field. A field empty in BOTH languages (an item with no unit) is left out. The cursor is the position in a fixed order |
| M1.2 `deleteHouseholdData` and the SQL | the delete runs right after the carts, before every catalog delete (30 cleanup deletes). `cleanup-endpoint.spec.ts` seeds the row through the real `suggest_names` |
| activity sentence (not in the plan) | the web's activity list got `namesFilled` (EN, and a TW draft: "{{actor}} 補上了 {{count}} 個缺少的名稱"), because the generated `ActivityAction` type needs a key for every value. An older bundle shows "{actor} made a change" |
| E2E: `access-tokens-api.spec.ts`, `household-invites.spec.ts` | also `account-tokens.spec.ts` and `mcp-shopping-api.spec.ts`: both pinned the four tool names |

Notes for PR M2:

- The page reads `nameSuggestions(state: pending | rejected)`; a pending row whose language
  is filled now is already hidden by the server. `applyNames` answers `skipped` ids for the
  "filled by someone else" count.
- Add `NameSuggestions` to `QUERIES_BY_KIND.CATALOG` and its comment table.
- `suggestedBy` is a `PersonRef` (null for a gone account row).

## PR M2 — the review list, web (release E)

Design 9.6.

- [x] **M2.1** The page shows stored suggestions next to template proposals; Approve and
  "Approve all shown" call `applyNames`; Reject calls `rejectNameSuggestions`; "Waiting" and
  "Rejected" filters, Restore, "Rejected suggestions are deleted after 30 days."; the
  skipped count ("3 names were filled by someone else in the meantime"). `NameSuggestions` in
  `QUERIES_BY_KIND.CATALOG` and its comment table. Tests on the page and the hook.
  Mutation: Approve skips `applyNames` for a template proposal → red.
- [x] **M2.2** The Access tokens card text and `apps/design/src/content/docs/guides/mcp.mdx`:
  a token can send name suggestions.
- E2E: new `e2e/tests/mcp-suggestions.spec.ts` (cloud: `suggest_names` through `/mcp`, reject,
  Rejected, Restore, approve, live update in a second tab), `e2e/tests/missing-names.spec.ts`,
  `e2e/tests/account-tokens.spec.ts` (cloud), `e2e/tests/a11y.spec.ts` (local).
- Gate: full.

## PR M1b — keep rejected suggestions, delete forever, rejected template proposals, server (release D2)

Design 9.6, owner decisions of 2026-12-13 (review of PR #636). Server only.

- [x] **M1b.1 No 30 days.** Remove the 30-day delete from every write, the 30-day filter of
  `nameSuggestions`, `REJECTED_KEEP_DAYS`, `deleteOldRejected`, `rejectedStillKept`.
  Mutations: put the delete back in `rejectNameSuggestions`, in `suggest_names`, and the
  filter in the query → each red.
- [x] **M1b.2 Delete forever.** `deleteNameSuggestions(ids)`: `manager`; rejected rows only
  (a pending row is skipped); another household's id is skipped; at most 500 ids; `CATALOG`
  only when something was deleted; in `publishes` of `live-publish.guard.test.ts` and in
  `names-live-publish.resolver.test.ts`. Mutations: no `state` filter, no `householdId`
  filter, role `member`, no publish → each red.
- [x] **M1b.3 Model.** `NameProposalRejection`, migration
  `20261218000000_add_name_proposal_rejections` (hand-written CHECK). `deleteHouseholdData`,
  the `/e2e/cleanup` SQL (31 deletes), `CLEANUP_MODEL_KEYS` (server and `e2e/`),
  `purge-coverage.test.ts`; NOT in `emptyHouseholdWhere` (pinned in
  `invite-join.resolver.test.ts`). A shared fake, `src/test/nameProposalRejectionFake.ts`
  (CHECK, unique key, `P2002`), in `nameSuggestionWorld`.
- [x] **M1b.4 GraphQL.** `rejectedNameProposals` (member), `rejectNameProposals(proposals)`
  (manager; `requireCatalogIds`, `missing: 'allow'`; the input rules of `applyNames`; at most
  500, `TOO_MANY_PROPOSALS`), `restoreNameProposals(ids)` (manager). `CATALOG` when changed.
  Mutations: each role check, no `requireCatalogIds`, no dedupe of a stored text → each red.
- [x] **M1b.5 `suggest_names`.** Skip a text equal to a rejected template proposal of the same
  row, field and language (`REJECTED_BEFORE`). Mutations: no skip; a key without the field →
  each red.
- [x] **M1b.6 Words.** One more line in `SERVER_INSTRUCTIONS`, the `suggest_names`
  description; `server.test.ts` checks both and that neither says "30 days".
- [x] **M1b.7 Option A** (owner answer Q68, 2026-12-13): every rejected row stays beside at
  most one pending row per slot. Migration `20261219000000_name_suggestion_keep_rejected` (the
  generated `pendingSlot` column, two keys per target column; design 9.6, decision 6).
  `suggest_names` upserts by `<target>_field_lang_pendingSlot`; any rejected text of the slot
  is `REJECTED_BEFORE`. `applyNames` deletes the pending row and the `suggestionId` row only.
  Restore skips a row whose slot has a pending row or whose language is filled. The fake
  models the generated column and both keys. Mutations: check only the first rejected text;
  a new text removes the slot's rejected rows; no `ALREADY_PENDING`; `applyNames` without the
  `state` filter; without the `suggestionId` delete; Restore without the pending check;
  Restore deleting a filled row → each red.
- E2E: `mcp-suggestions-api.spec.ts` test 4, `cleanup-endpoint.spec.ts` (the rejection is
  seeded through the real `rejectNameProposals`), both `cloud`.
- Gate: full (schema and migration changed).

**The new GraphQL fields (for PR M2b):**

```graphql
type NameProposalRejection {
  id: ID!  kind: CatalogKind!  targetId: ID!  field: NameField!  lang: String!  text: String!
  rejectedBy: PersonRef  rejectedAt: String!
}
input NameProposalInput { kind: CatalogKind!  targetId: ID!  field: NameField!  lang: String!  text: String! }
extend type Query { rejectedNameProposals: [NameProposalRejection!]! }
extend type Mutation {
  deleteNameSuggestions(ids: [ID!]!): Int!
  rejectNameProposals(proposals: [NameProposalInput!]!): Int!
  restoreNameProposals(ids: [ID!]!): Int!
}
```

Notes for PR M2b: add `RejectedNameProposals` to `QUERIES_BY_KIND.CATALOG` and its comment
table. A slot can now list several rejected AI rows (option A); Restore answers 0 for a row
whose slot already has a waiting suggestion, so the page should say why. Compare a template proposal with a rejection by kind, target id, field, language and
the TRIMMED text (the server stores `cleanNameText(text)`).

## PR M2b — "Delete forever" and remembered template rejections, web (release E2)

Design 9.6. Built 2026-12-13 (M1b ACTIVE in release #638, M2 and M2c merged).

- [x] **M2b.1** Rejected list: "Delete forever" on an AI suggestion (`deleteNameSuggestions`),
  with a confirm; no "deleted after 30 days" line.
- [x] **M2b.2** Cloud: Reject on a template proposal calls `rejectNameProposals`; the page
  hides a proposal that `rejectedNameProposals` lists, and lists it under "Rejected" with
  "Restore" (`restoreNameProposals`). `RejectedNameProposals` in `QUERIES_BY_KIND.CATALOG`.
- [x] **M2b.3** Local mode: a Dexie store for template rejections (a new version, forward
  only; `apps/web/src/db/CLAUDE.md`), the same hook shape in both modes, cascades with the
  catalog row, and a backup key (export, import with skip and replace, cloud restore through
  a bulk mutation or `rejectNameProposals`).
- [x] **M2b.4** Tests on the page and the hooks; E2E `missing-names.spec.ts` (local and
  cloud) and `a11y.spec.ts`.

**As built (PR M2, 2026-12-13).** Where the code differs from the tasks and the design:

| The plan or design said | What was built, and why |
|---|---|
| design 9.6 "the person picks one" (AI text or template text) | every proposal is a VISIBLE line under the row's name: "Proposal: 鮮奶 · AI: Bea", "Proposal: 牛奶 · Template" ("AI" alone for a gone account). The field starts with the AI text, else the template text. A proposal whose text is not in the field has a **Use** button that puts it there: with two different proposals, the one not in the field; with ONE proposal, after the person typed something else (the way back). When both texts are the same (case and outer spaces ignored), ONE line names both sources ("AI: Bea · Template"). The button says **Use**, not "Apply": it only fills the field, and **Approve** is the save; "Apply" next to Approve reads like a second save. Owner clarification of #636 (2026-12-13): "for the bulk suggestions in settings > missing names page, render suggestions and the apply button in a plain list so that user can see all suggestions at a glance, no extra click or keypress for each entry" |
| owner review v2 of #636 (2026-12-13), reversed the same day | v2 put the proposals in a dropdown under the field (the shared `useSuggestionCombobox`), with a muted source line under it. The owner then said the dropdown is for the single name fields elsewhere, not for this page, so v3 went back to the list. The v2 code is in commit `af273e84` (`MissingNameLine.tsx`, its stories and tests, `names.cloud.test.tsx`, `mcp-suggestions.spec.ts`); plan PR M2c starts from it. No shared piece was added for v2, so nothing shared was removed |
| not in the plan (owner review of #636) | a suggestion that arrives live after the person typed in that field gets a **New** mark on its line (a badge, "New" / 「新」), and the field names that line in its `aria-describedby`, so a screen reader hears "Proposal: 鬆餅 · AI: Bea New"; the field keeps the typed text. The page keeps, per line, the suggestion (`id:text`) present at the first key or the last Use of the AI text; a different one is new. Use of the AI text clears the mark |
| design 8 "at most 50 per click" (phase 1) | `CLOUD_BULK_LIMIT` is 500, the limit of one `applyNames` call (`NAME_WRITE_LIMIT`). The hooks split a longer list into calls of 500 |
| M2.1 "Approve calls `applyNames`" | `useApproveMissingNames` (`hooks/useMissingNames.ts`): cloud sends ONE `applyNames` for every line, template proposals too, with `suggestionId` only for a line that holds a stored suggestion; local keeps the update hooks. It never rejects: a failure is in `error`, so the page keeps the local "saved before the failure" count |
| M2.1 Reject | Reject on a line hides the template proposal for this visit (not stored, as in T3) AND rejects the stored suggestion (`rejectNameSuggestions`). "Reject all shown" sends the ids in one call |
| design 9.6 the Rejected list | only a rejected suggestion whose language is still empty is listed (`rejectedSuggestions`): one filled in the meantime would be deleted by a restore anyway (design 9.3). Each line: the text, "Sent by {name}" (or "Sent by a deleted account" for `suggestedBy: null`), "rejected on {date}", and Restore for an owner or manager |
| design 9.6 "Rejected suggestions are deleted after 30 days." | owner decision 2026-12-13: a rejected AI suggestion is kept until someone deletes it (server PR M1b removes the 30-day delete; "Delete forever" comes in web PR M2b). So the page and the guide no longer say "30 days". **Order rule: #636 is released in the same release as M1b, or after it**, because the page no longer says rejected suggestions expire. Reject of a template proposal still only hides it for the visit; M2b stores it on the server |
| not in the plan | a suggestion for an own nutrient or effect is not shown: the page has no nutrient lines yet (plan PR N3). It stays on the server until a write deletes it |
| not in the plan | the Waiting / Rejected filter is cloud only: local mode has no stored suggestions |
| not in the plan | a failed read of the suggestions shows "Could not load the AI suggestions. The template proposals still show." The page itself still works |
| E2E `mcp-suggestions.spec.ts` "live update in a second tab" | the page is the second tab: the member's agent sends through `/mcp` while the owner's page is open, and the page shows the suggestion with no reload (warm-up first, `stillSameDocument` after) |

**As built (PR M2b, 2026-12-13).** Where the code differs from the tasks, the design or the
brief:

| The plan, design or brief said | What was built, and why |
|---|---|
| M2b.1 "Delete forever on an AI suggestion, with a confirm" | `RejectedSuggestionLine` takes `onDelete`: a `DeleteButton` (`Trash2` + "Delete forever"), the confirm "Delete this suggestion forever?" with the text and "You cannot restore it, and an AI agent may suggest it again." Then "The suggestion was deleted.", or, when the server answers 0 (the row was deleted or is pending again), "Nothing was deleted: …". A failed delete shows `common.deleteFailed` (the `DeleteButton` rule). A member gets no button. `useNameSuggestionWrites().deleteForever(ids)`, 500 per call, reads `NameSuggestions` again |
| brief: "is Delete forever also needed for a template rejection?" | **No** (the smallest option). Design 9.6 names "Delete forever" for an AI suggestion only, and `restoreNameProposals` already DELETES the rejection row: a second button would do the same thing as Restore |
| M2b.2 "Cloud: Reject on a template proposal calls `rejectNameProposals`" | both modes (`useNameProposalRejectionWrites().reject`, `hooks/useNameProposalRejections.ts`). Reject on a line sends the AI reject (cloud) and the template reject together (`Promise.allSettled`); "Reject all shown" sends one call of each (500 per call). The line hides at once; a failed template write shows the proposal again with `missingNames.rejectFailed` |
| M2b.2 "the page hides a proposal that `rejectedNameProposals` lists" | `withoutRejectedProposals` (`lib/missingNames.ts`). The match is the row (a unit line is its item with the unit field), the field, the language and the TRIMMED text, case kept: the server's unique key (`cleanNameText`), not the case-blind rule of `REJECTED_BEFORE`. A rejection of another text does not hide the proposal. **No template proposal shows until the rejections have loaded** (the page shows its spinner, the Info tab dropdown shows the AI option only), so a rejected text never flashes; a failed read shows every proposal, as before M2b |
| M2b.2 "lists it under Rejected with Restore" | the Waiting / Rejected filter shows in BOTH modes now (it was cloud only in M2). A template row says "From the template · rejected by {name} on {date}" (local, or a gone account: "rejected on {date}"). Restore of a template row: `restoreNameProposals`, then "The template proposal is back in Waiting.", or "Nothing to restore: someone restored it already." when it answers 0 |
| brief: "Restore can answer 0; the page must say why" | Restore of an AI row that answers 0 says "Not restored: another suggestion for this name is waiting, or the name was filled in the meantime. Approve or reject the waiting one first." The row stays in Rejected |
| M2b.3 "a Dexie store, a new version" | **Dexie v27**, `nameProposalRejections: 'id, targetId, &[kind+targetId+field+lang+text]'` (`db/nameProposalRejections.ts`): `rejectNameProposalsLocal` skips what the server refuses (a unit field on a non-item, an unknown language, a blank or multi-line text, a row that is gone) and a stored text; `restoreNameProposalsLocal` deletes. No upgrade function; `on('populate')` unchanged |
| M2b.3 "cascades with the catalog row" | `deleteItem` (names and both units), `deleteTag`, `deleteTagType` (its tags too), `deleteVendor`, `deleteRecipe`, `deleteShelf`, and the tag delete of the local tag conversion (`convertTagsToNutrients`). The three deletes that had a transaction list the new table |
| M2b.3 "a backup key … cloud restore through a bulk mutation or `rejectNameProposals`" | `nameProposalRejections` (`lib/nameProposalRejectionBackup.ts`): rows `{ kind, targetId, field, lang, text, rejectedAt }`, no id, no person. Local import: skip keeps a stored row, replace and clear write the file's time; a row whose catalog row is missing is skipped. Cloud restore: `rejectNameProposals`, at most 500 per call, after every bulk pass, ONLY for rows whose catalog row is in the file (an id of another household would refuse the whole call with `FORBIDDEN`). No bulk import exists for this model and no server change was made |
| not in the plan (a gap of #639) | the M2c dropdown on the Info tabs hides a rejected template proposal too: `useNameProposals` reads `useNameProposalRejections` and passes them to `rowNameProposals` |
| plan notes for M2b | `RejectedNameProposals` is in `QUERIES_BY_KIND.CATALOG` and its comment table |
| not in the plan: the TW words | owner review of #641 (2026-12-14): 模版 for template (it was 範例 or 範本), 模版提供 for "from the template", 候選詞 for a proposal, 建議用詞 for a name suggestion, no word for "the". Applied to every TW text that uses them, also older ones (the Missing names page, the M2c dropdown, Add from template, onboarding). A second review the same day: 採用 for Approve (it was 核准), 駁回 for Reject (it was 拒絕), and 「<動作>失敗」 for a failed action (it was 「沒有<動作>：」 or 「無法<動作>」), in the name suggestion, template and access token texts. The glossary is in `apps/web/src/i18n/CLAUDE.md`; `locales.test.ts` fails on 範本 or 範例 in `tw.json`, and on 核准 or 拒絕 in a `missingNames` or `common.nameProposals` text. The other 「無法X」 messages of the app are candidates only (not changed) |
| not in the plan: the third TW review | owner review of #641, third round (2026-12-14). (1) The Add from template counts say "125 items" / 「125 個品項」 and "47 vendors" / 「47 個供應商」, not "sample items" / 「個模版品項」 (the page already says 模版 many times; EN changed too). (2) A template item is 來自模版的品項 and a template vendor 來自模版的供應商 (the keys `onboarding.itemsBrowser.title` and `onboarding.vendorsBrowser.title`, which no screen shows yet; no other TW text named them). (3) The 36 other 「無法X」 failure messages of the app now say 「X失敗」 (for example 儲存失敗，請再試一次。, 「{{name}}」建立失敗，請再試一次。); 無法 for a state, a rule or a result stays (15 texts, for example 所以無法儲存 after a failed read). (4) Declining an ownership offer is 婉拒 (`ownership.decline`, `settings.household.activity.ownershipDeclined`); 被拒絕 for a server refusal stays. Three new guards in `locales.test.ts`: no 模版品項 or 模版供應商 in `tw.json`; no 拒絕 in an `ownership` text; no TW text whose key names an error or a failure starts with 無法 |
| not in the plan: how the local read works | a Dexie `liveQuery`, not TanStack Query. The read runs inside `useNameProposals`, which the Info forms call, and some forms render with no `QueryClientProvider`: the first full gate failed 102 web tests with "No QueryClient set" (the tag type form stories, the tags page tests). The live query also follows the delete cascades with no key to invalidate |

Known gaps (PR M2b):

| Gap | Why |
|---|---|
| a cloud restore writes the restorer as "rejected by" and the restore time as "rejected at" | `rejectNameProposals` takes no time and no person |
| a cloud restore with `replace` keeps a stored row's time and person | `rejectNameProposals` changes nothing on a stored text |
| a nutrient or effect rejection is not in a cloud backup, and not listed on the page | the web has no nutrient or effect name line yet (plan PR N3) |
| "no template proposal before the rejections load" has no test that can fail | the wait is a moment; a test cannot see a flash without a fixed wait |

Tests: `db/nameProposalRejections.test.ts` (10: v27, the writers, the cascades),
`lib/missingNames.test.ts` (+4), `lib/nameProposals.test.ts` (+1),
`hooks/useNameProposalRejections.test.tsx` (2, local), `lib/nameProposalRejectionBackup.test.ts`
(10), `routes/settings/household/names.test.tsx` (+3, local, Dexie read back),
`names.cloud.test.tsx` (+4, real Apollo), `nameProposals.cloud.test.tsx` (+2),
`RejectedSuggestionLine.stories.test.tsx` (+1, Delete forever in `Manager`),
`names.stories.test.tsx` (+2). E2E: `missing-names.spec.ts` (+1, local and cloud),
`mcp-suggestions.spec.ts` (+1 cloud test; the axe tests also scan a template row and the
Delete forever confirm), `settings/import-export-local.spec.ts` (+1),
`settings/import-export-cloud.spec.ts` (+1). Mutations, each red: the six cascades, the
local dedupe, trim and gone-row skip; Reject not storing the template text; the page and
the Info tab not hiding a rejected text; the match without the trim; Delete forever and a
template Restore sending nothing; the Restore-0 message; the Rejected filter cloud only
again; the local live read keeping only its first answer (2 red); the backup without the clear
write, the export key, the skip rule, the in-file rule, the cloud call, the unit-field rule;
`RejectedNameProposals` out of `QUERIES_BY_KIND`. One stayed green on purpose: the hook's
`text.trim()` in the cloud reject (the page only sends template texts, which have no outer
spaces, and the server trims too).

## PR M2c — name proposals in a dropdown on each name field, web

Owner clarification of #636 (2026-12-13): "for the form inputs not in the settings > missing
names page (e.g. in each entry's info tab), render suggestions in dropdown so that the
suggestions won't take too much space." Web only; no server or schema change.

**As built (PR M2c, 2026-12-13).**

| The plan, design or brief said | What was built, and why |
|---|---|
| "each entity's name fields (Info tabs, tag type dialog, unit fields)" | ONE shared field holds every name: `LocalizedNameField`. It takes `proposals` (by language). An input whose language has proposals gets a dropdown under it: the app-language input, or the input in the **Other languages** fold. Covered: the item Info tab (name, package unit, measurement unit), the tag, vendor, recipe and shelf Info tabs, and the tag type edit dialog |
| the app-language input already has a list (template names, the unit table) | the two hooks (`useTemplateSuggestions`, `useUnitSuggestions`) take `proposals` too and MERGE the app-language ones into their own list: the proposals are the first group, the search rows the second (each with a heading only when both show). The hooks hand the fold languages back as `proposals`, so the spread passes them on to the field. One combobox per input; two lists on one input would fight over the ARIA attributes and the keys |
| the data | `lib/nameProposals.ts`: `rowNameProposals` runs `missingNames` on a catalog of ONE row (the same match, copy and unit rules as the Missing names page) and `withSuggestions` (PENDING AI suggestions only). AI first, then the template; one option names both when the texts are the same (case and outer spaces ignored). `hooks/useNameProposals.ts` reads `useNameSuggestions('pending', { skip })` and `useTemplate({ load })`; a recipe or shelf never loads the template |
| "an EMPTY language field" | empty in the STORED row (the form's saved map: `committedNames` on tag and recipe, `saved` on vendor, `savedNames` on shelf), not the text in the input. So the list stays while the person types (the New mark needs that), and goes after a Save that filled the language |
| "Click or Enter puts it in the field" | `useProposalCombobox` (`components/shared/NameProposals`) on the shared `useSuggestionCombobox`. The list opens on focus and on a click (an Info tab's `autoFocus` input gives no focus event on the first click), on ArrowDown, and while typing; NOT on the `autoFocus` of mount, which would push the page down before the person did anything. A pick fills ONE language (a unit proposal too, unlike a row of the unit table); the page's own Save saves it |
| the source of each option | `NameProposalOption`: "AI: {name}" ("AI" for a gone account), "Template", or "AI: {name} · Template" (the `missingNames.source.*` texts of the Missing names page) |
| the New mark | the same rule as the v2 dropdown (`af273e84`): the first key in the input remembers the AI suggestion there was (`id:text`); a different one later is new. Its option gets "New" (`common.nameProposals.newMark`) and a cue under the input (`common.nameProposals.newCue`) that the input names in `aria-describedby`. A pick of the AI option clears it. The typed text stays |
| members see no dropdown | twice: `useNameProposals({ enabled: canEditCatalog })` (or `!readOnly`) sends no request and gives none, and `LocalizedNameField` ignores `proposals` on a read-only or disabled field |
| local mode | template proposals only (`useNameSuggestions` gives `[]`) |
| `applyNames` with `suggestionId`, or the normal Save | **`applyNames`, like Approve** (owner decision 2026-12-13, which reversed the first build: a pick saved by the normal Save left the pending suggestion in the table). `hooks/useNameProposalFills.ts` remembers each AI pick (`ai` or `both`) by field and language; a template pick forgets it. On Save, `plan(maps)` leaves those languages out of the page's own mutation and makes one fill each (`kind`, `targetId`, `field`, `lang`, the trimmed text, `suggestionId`); after the page's mutation worked, `apply(fills)` sends ONE `applyNames`. The server fills the empty language, deletes the slot's pending suggestion, records `NAMES_FILLED` and publishes `CATALOG`. The language is written once: `applyNames` fills only an EMPTY language, so it must run after the page's write, which therefore leaves it out. Exception: when the `names` map would be empty without it (the other name was cleared), the page's write keeps it and no `applyNames` is sent. Rules matched to the Missing names page (`useApproveMissingNames`): an AI pick that the person then edits still sends `suggestionId` with the edited text; an emptied field sends nothing; a `skipped` answer shows the toast `missingNames.filledMeanwhile`; an error shows `showSaveError(err, { catalog: true })`. One Save, one spinner: Save spins until both writes are done. The page's write fails: nothing more is sent, the usual error. The page's write works and `applyNames` fails: one error toast, the other fields stay saved, and the name is an unsaved change again (the form puts its name baseline back to the map it sent), so Save sends it again. The tag type dialog closes on its own write, so a failure there is only the toast. Items: the three fields (`names`, `packageUnitNames`, `measurementUnitNames`) each have their own picks; all go in one `applyNames` |
| a rejected template proposal | still showed in M2c: rejections were stored only from plan PR M2b. Since M2b the dropdown hides it (see *As built (PR M2b)*) |
| the branch name `feature/templates-m2c-name-field-suggestions` | `feature/templates-m2c-name-dropdown` (the brief's name) |

Left out, on purpose:

| Place | Why |
|---|---|
| the create dialogs (Add Item, New Vendor, New Recipe, Add Shelf, Add Tag, New Tag Type, `AddNameDialog`) | a new row has no stored name, so no language is "missing" |
| the quick edit and bulk edit dialogs (package unit) | not an entity's Info tab; the brief names the Info tabs, the tag type dialog and the item's unit fields there |
| the Missing names page | keeps its plain list (owner clarification of #636) |
| nutrient and effect names | no web field yet (plan PR N3) |

Tests: `lib/nameProposals.test.ts` (9), `hooks/useNameProposalFills.test.tsx` (11), `LocalizedNameField.proposals.test.tsx` (10),
`LocalizedNameField.stories.test.tsx` (+3), `NameProposals.stories.test.tsx` (5),
`routes/settings/household/nameProposals.cloud.test.tsx` (8: recipe, vendor, item, member;
the Save through `applyNames`, an edited pick, a typed name, a failed `applyNames`; real Apollo), the cloud stories `CloudNameProposals` of the item and recipe Info tabs, and
E2E `mcp-suggestions.spec.ts` (3 more tests, cloud: the live New mark on the item Info tab, a
pick saved by the page's own Save, read back as `NAMES_FILLED` and as a deleted pending
suggestion; axe light and dark). Mutations, each red: the pick, the source label, the New
mark, the read-only rule, the "filled language" rule of `missingNames`, and for the Save:
a fill without `suggestionId`, no `applyNames` (the pending row stays), and the language
not left out of the page's write.

A field with proposals is a `combobox`, not a `textbox`: two tests that found an empty name
field by the role `textbox` had to change (`components/catalogNames.form.test.tsx`, a vendor
with an EN name only; `e2e/tests/catalog-names.spec.ts`, Tofu's TW fold input).

## PR L3 — drop `Item.wikidataUrl` from GraphQL (release F)

Design 5.3 S3.

- [x] **L3.1** Check by hand that no deployed bundle after release B selects `wikidataUrl`
  (`git grep wikidataUrl -- apps/web/src/apollo`). Remove `Item.wikidataUrl` and the
  `wikidataUrl` input fields from `item.graphql` and `import.graphql`. Keep the column.
  The resolvers keep writing the mirror column from `links` until L4.
- [x] **L3.2** Bump `CLIENT_API_LEVEL` to `2` in `packages/types/src/clientApiLevel.ts`. Test
  `clientApiLevel` tests and `e2e/tests/client-too-old.spec.ts` still pass (the E2E minimum is
  set by `E2E_MIN_CLIENT_API_LEVEL`).
- [x] **L3.3** Docs: root `CLAUDE.md`, *The client API level*: level 2 and why.
- E2E: `e2e/tests/item-management.spec.ts`, `e2e/tests/settings/import-export-cloud.spec.ts`,
  `e2e/tests/client-too-old.spec.ts` (cloud).
- Gate: full.

**As built (PR L3, 2026-12-19).** Where the code differs from the tasks:

| The plan said | What was built, and why |
|---|---|
| L3.1 "the resolvers keep writing the mirror column from `links`" | done. The old "only `wikidataUrl`" path of `itemLinksForWrite` was removed too: no input can carry the field now, so it was dead code. With it went `storedItemLinksOf` and the `links` read of `readStoredItemNames` |
| L3.1 (not in the plan) | `e2e/tests/links-api.spec.ts` sent and selected `wikidataUrl`. Its old-bundle tests now check that such a request is refused and the stored links stay |
| L3.2 "bump to `2`" | `2`: the level was still `1`. The cloud E2E minimum (`E2E_MIN_CLIENT_API_LEVEL`) went from `1` to `2` too, so every cloud spec checks that the web sends level 2; `client-too-old.spec.ts` now also checks that level 1 is refused |
| L3.3 "root `CLAUDE.md`, *The client API level*" | root `CLAUDE.md` holds only the rule, which did not change. The level table is in `docs/global/permissions/2026-12-06-households-as-built.md`, *The client API level*, and in the comment on `CLIENT_API_LEVEL` |
| Gate: full | the focused `pnpm gate`: a PR into `develop` runs the full gate only for a PR into `main` (owner rule, 2026-12-15) |

## PR N2 — web data for nutrients (release H)

Design 10.13, 10.14 (backups).

- [x] **N2.1 Dexie.** The next free version: the five tables of design 10.13; no upgrade
  function; `on('populate')` unchanged; cascades in `db/operations.ts`. Tests in
  `operations.test.ts`. Mutation: deleting an item keeps its `itemNutrients` → red.
- [x] **N2.2 Local writers.** The local twins of N1c (overrides, own rows, item links,
  conversion in one `rw` transaction), using `effectiveReference` from `packages/types`.
  Tests mirror the server tests by name.
- [x] **N2.3 Hooks.** `useNutrients`, `useEffects`, `useItemNutrients`,
  `useReferenceOverride`, `useConvertTags`, `useItemsByEffect`, both modes (like
  `useLocationNotes`). Documents in `apollo/operations/nutrients.graphql`. `QUERIES_BY_KIND`:
  `Nutrients`, `Effects`, `ItemsByEffect` under `CATALOG`.
- [x] **N2.4 Backups.** Five keys; built-in rows never written; an unknown built-in key
  skipped and counted. Tests in `exportData.test.ts`, `importData.test.ts`.
- E2E: `e2e/tests/settings/import-export-local.spec.ts` (local),
  `e2e/tests/settings/import-export-cloud.spec.ts` (cloud).
- Gate: full.

**As built (PR N2, 2026-12-12).** Where the code differs from the tasks and the design:

| The plan or design said | What was built, and why |
|---|---|
| N2.1 "the next free version" | **Dexie v26.** No open PR added a version (checked #624, #625 and the T3 branch on 2026-12-12) |
| design 10.13 `nutrientEffects`: `id, nutrientRef, effectRef` | also a unique `&[nutrientRef+effectRef]`: the cloud rule "one link per nutrient and effect", and `setNutrientEffect` reads by it |
| design 10.5 (Prisma): a key column and an id column per end | Dexie stores a REF (`b:<key>` or `h:<id>`) per end of a link and an item nutrient: no CHECK constraint in Dexie, and a ref cannot hold both. `getLocalReference` turns refs into the pairs `effectiveReference` reads. The own nutrient keeps `parentKey` / `parentId`, as the design table says |
| N2.1 "cascades in `db/operations.ts`" | the item cascade is in `deleteItem` (`operations.ts`); the nutrient and effect cascades live with their writers in `db/referenceOperations.ts`. Tests: `db/operations.reference.test.ts` (26), not `operations.test.ts` |
| N2.2 "the local twins of N1c" | the twins of N1c-1 and of `convertTagsToNutrients`. **`mergeNutrients` and `mergeTags` have no local twin and no hook**: no N2 task names them; N4 can add them when its conversion step needs them. The rules are in `lib/referenceWrites.ts` (`referenceOverrideForLocalWrite`, `ReferenceWriteError` with the server's reasons) |
| N2.3 hooks list | the eight hooks of the plan, plus `useOwnReferenceWrites()` (own rows and links) and `useSetItemNutrients()`. The cloud writes go through `useApolloClient().mutate`; one answer shape in both modes (`lib/referenceView.ts`). `ItemNutrients` is a new query (`item(id) { nutrients }`); it is in `QUERIES_BY_KIND.CATALOG` with the three the plan names |
| N2.3 `useItemsByEffect` | selects only the item ids and the counted links: no `locationId` and no stock. N5 joins the ids to the lists it already reads, and may add the location |
| N2.4 "an unknown built-in key skipped and counted" | counted on the import card too, like the dropped links: `settings.import.nutrientData.unknownKeys` (EN and TW). The count is read from the file (`countUnknownReferenceKeys`), the same in both modes |
| N2.4 (not in the plan) | a cloud backup is rebuilt from the merged reads (`Nutrients`, `Effects`, a new `AllItemNutrients`): the server sends no version id and no `baseRev`. A household version gets a NEW id on each export (an id is global on the server, so a fixed one would make another household's import `FORBIDDEN`), and `baseRev` is the built-in rev, or one less when `builtInChangedSince`, so the mark comes back after a restore |
| N2.4 (not in the plan) | a cloud restore sends the four row lists in ONE `bulk…NutrientData` call and the item nutrients in batches of 50, after every other bulk pass; they are not in `ENTITY_SPECS`, because `ImportCountsInput` has no nutrient key (no server change in this PR). So the import's activity row does not count nutrient rows |
| N1d notes "N2 may select `Item.nutrients` on a list" | not done: no screen needs it yet. `useItemsByEffect` asks the server, and the export reads `AllItemNutrients` once |
| plan *What the design may have got wrong*: "measure the reference chunk in N2"; "load it lazily, as the template" | measured 2026-12-12: the reference sources are 64,350 bytes (18,808 gzipped; an upper bound, comments included), over the design's "under 30 KB". They are now in the MAIN chunk (`index-*.js`, 1,912 kB, 563 kB gzipped): the backup import (`KNOWN_KEYS`), `lib/referenceWrites.ts` and the hooks import them statically through `@/types`. **Not loaded lazily yet** (a known gap): a lazy load needs every local reader to await the data, which is best done with N3, the first screen that reads it |

**The owner's review of #627 (2026-12-12).** The owner's words: "I want the built-in
template of items, tags, nutrient, effects separated from user's own data. The built-in ones
should not be added to user's data until user adds them to user's household. For a nutrient
not linked to any item in user's household, it should be excluded from user's backup,
because the backup and restore feature is for user's inventory data, not for system built-in
data."

| Rule | What was true, or what changed |
|---|---|
| built-in nutrients, effects and links never enter the household's data until a person adds them | already true in both modes: they are code (`@p1i/types`), and no Dexie upgrade, `on('populate')`, read or import writes one; the server has no table for them. Now pinned by `db/upgradeV26.test.ts` (a fresh database, a read) |
| built-in template ITEMS enter only through onboarding and Add Item (a person picks them) | true. Onboarding (`useOnboardingSetup`) creates only the items and stores the person picked; Add Item creates one item per Create |
| built-in template TAGS | **not true today, and not changed in this PR**: onboarding's template setup creates EVERY template tag type and tag (2 + all `templateTags`), even those no picked item uses. This is the onboarding of before plan PR T2; T2 replaces it with "Add from template" and should create only the tags the picked items use (and their parents and types). Add Item's template pick already creates only the tags the person keeps on |
| the backup writes a nutrient-side row only when an item uses it | **reversed the next day** (below) |

**The owner's corrected backup rule (2026-12-13).** The owner's words: "an own nutrient I
created, or a built-in one I edited, should be included in the backup. sorry for the wrong
direction earlier". So the backup holds **everything the household made, and nothing that
is only built in**: every own nutrient, own effect and own link, every household version of
a built-in nutrient, effect or link, and every item nutrient, whether or not an item uses
it. A built-in row the household never edited is never written. A restore brings all of
these back. The `onlyUsedByItems` filter of 2026-12-12 was removed from both exports; the
tests that prove built-in data is never copied into the household's data
(`db/upgradeV26.test.ts`) stay.

**The built-in data in the main chunk: not moved behind a lazy load in this PR.** It is
reached through `@/types`, which re-exports all of `@p1i/types` (`export * from
'./reference'`). Rollup cannot put a module that is in the static import graph into its own
chunk, even when only a dynamic `import()` uses its values, so a lazy load needs either a
separate entry of `@p1i/types` for the data (the server imports it from the same barrel) or
every web reader of `BUILT_IN_REFERENCE` behind an `await` (the local writers' key checks,
`KNOWN_KEYS` of the backup, `countUnknownReferenceKeys` on the import card). Left for N3,
the first screen that reads the data.

Notes for PRs N3 to N5:

- The hooks are not used by any screen yet. `src/test/setup.ts` stubs the four query hooks.
- `getItemNutrients` sorts by `nutrientRef`; neither mode keeps the order a list was saved in.
- `importCheck` does not know the nutrient models: another household's own nutrient id in a
  file refuses the nutrient call (`FORBIDDEN`) AFTER the other rows were written.

## PR N3 — Settings pages, item tab, suggestions (release H)

Design 10.3.5, 10.9, 10.10, 10.12.

- [x] **N3.1** Settings › Nutrients and Effects (design 10.9): origin marks, "Make a household
  version", the side-by-side view, "Keep the household version", "Restore the built-in
  value" with a confirm, own rows, "The built-in value changed" with the sidebar count.
  Components with stories and story tests.
- [x] **N3.2** ~~The item Nutrients tab (design 10.10)~~ **Changed 2026-12-17:** a folded,
  read-only "Nutrients" section on the item Info tab, only when the item has nutrients: the
  nutrients, the caution line, the derived effects.
- [x] **N3.3** ~~"Add from template": the "Nutrients" step~~ **Changed 2026-12-17:** a picked
  template item gets its template nutrients with it (also in Add Item and onboarding);
  "Add nutrients" for the household's items with none; items follow the template when a new
  app version changes it. Mutations: a picked item gets no nutrients → red; the section shows
  for an item with none → red; "Add nutrients" writes on load → red.
- [x] **N3.4** i18n keys of design 10.12; `routes/settings/CLAUDE.md`; the design guide
  page for the caution line and the origin marks. (N3a and N3b. The link writes of the
  nutrient pages were moved to PR N3c, which was dropped on 2026-12-17.)
- E2E: new `e2e/tests/nutrients.spec.ts` (local, cloud: a household version made and
  restored; Accept and Decline), `e2e/tests/catalog-templates.spec.ts`, `e2e/tests/a11y.spec.ts`
  (local: the new pages, light and dark, 390 px).
- Gate: full.

## PR N4 — the tag conversion step (release H)

Design 10.8.

- [x] **N4.1** The section in "Add from template": find the composition type, the mapping
  with `NUTRIENT_ALIASES`, the actions, "Use the built-in names" and "Keep my name", the
  preview, Confirm, one call (cloud) or one `rw` transaction (local). Tests: run it twice
  (the second run finds only what is left); cancel at the preview (tags unchanged).
  Mutations: write before Confirm → red; ignore "Keep my name" → red.
- E2E: `e2e/tests/nutrients.spec.ts` (local, cloud: "Tocopherols (Vitamin E)" on one item,
  "polyphenols & Flavonoids" on another, one "Keep my name" row, read back),
  `e2e/tests/settings/tags.spec.ts` (local, cloud).
- Gate: full. (Owner rule of 2026-12-15 wins: a PR into `develop` runs the focused
  `pnpm gate`; the full gate runs on the release PR.)

### As built (PR N4)

| Plan or design said | Built |
|---|---|
| a server or local write for the conversion | none new: `useConvertTags` and both writers existed since N1c-2 and N2, so N4 is web only. `mergeNutrients` and `mergeTags` still have no local twin: the step did not need them |
| "Merge into a nutrient" as an action (design 10.8 step 2) | not an action of its own: two `convert` rows with one nutrient. The preview names them "Merge into a nutrient" |
| the match keys | `NUTRIENT_ALIASES`, then the built-in nutrients' names, then the OWN nutrients' names (a tag named like an own nutrient converts into it). A retired nutrient is never a target. The match drops a leading mark like "‼️" |
| per-row "Use the built-in names" / "Keep my name" | a dropdown in each row, not two buttons (design guide, *Forms › A choice of 2 or 3 options*: a choice in every row of a list is a dropdown). "Use the built-in names for all" is a switch |
| a tag with a `declined` item nutrient (note of N1c-2) | unchanged: the item keeps its stored row (`skipDuplicates` in cloud, the same rule in local). Item nutrients now come from the template only, so a `declined` row is rare |
| E2E | also `a11y.spec.ts` (the section, the step and the preview, light and dark, 390 px). No new dialog, so no `checkDialogA11y` |
| "Keep my name" writes the tag's names (design 10.8 step 3) | owner answer on PR #706 (2026-12-24): the version holds the tag's names AND the built-in name for each language the tag does not have (`keptNames`). A tag with only an EN name keeps the built-in TW name |
| where the section sits (not in the design) | owner answer on PR #706 (2026-12-24): keep it under "Nutrients for items you have", above the overview's Back and Preview |

## PR N5 — the effect filter (release H)

Design 10.11, 10.12.

- [x] **N5.1 The axis.** `ItemFilters` gets "Effects" after Recipes; URL param `effects`;
  `minEvidence` choice; OR within the axis, AND with the others. Tests in `ItemFilters`
  and the filter pipeline (`routes/CLAUDE.md`, *filter pipeline*).
- [x] **N5.2 Both ways.** Flat lists: the "Both ways" section with heading and intro; grouped
  lists: the label strip, the end of the group and the group line; the "Lowers: … Raises: …"
  line with `Intl.ListFormat`; both badges with words. Tests: a card test reads both sides;
  the section heading is a heading. Mutation: put a "both ways" item in the main list → red.
- [x] **N5.3 Evidence coverage.** The badge word, the popover, the line under the filter with
  the "Both ways" link that moves focus. Mutation: count the strongest level as the weakest →
  red.
- [x] **N5.4** The caution line; the design guide page *Patterns › Effects*.
- E2E: new `e2e/tests/effect-filter.spec.ts` (local, cloud: "Inflammatory markers ↓", a "both
  ways" item in its section with the line, "authorised only" moves it),
  `e2e/tests/shelves.spec.ts`, `e2e/tests/vendors-group.spec.ts`,
  `e2e/tests/recipes-group.spec.ts` (grouped views), `e2e/tests/shopping.spec.ts`,
  `e2e/tests/a11y.spec.ts` (local).
- Gate: full.

### As built (PR N5)

| Plan or design said | Built |
|---|---|
| a server change for N5 | none: `itemsByEffect` and `useItemsByEffect` existed since N1b and N2. N5 is web only; `CLIENT_API_LEVEL` stays |
| URL param `effects` (design 10.11) | `f_effects`, plus `f_evidence` (the `minEvidence` of every pick) and `f_strongest` (the level button). Filters live as `f_…` keys, so **Clear filter** removes them too |
| `minEvidence` per pick | one choice for the whole axis, in the Effects menu. The design's menu (10.11.3) has one choice too |
| grouped lists: the label strip, the end of the group, the group line (N5.2, design 10.11.2) | **not built**: no list in this app shows the items of several groups at once. A group view (`/?groupBy=…`) shows group cards only, and the shelf, vendor and recipe views have no filter row, except the unsorted shelf. So every list with the filter is flat and gets the section. The `effects.bothWays.label` and `groupLine` keys were not added |
| the ↑ badge in the warning colour (design 10.11.2) | the badge against the pick is the filled `neutral` badge, with its direction in words. axe measured the `warning-inverse` badge at 4.47:1 and the filled `warning` at 3.23:1, at 12 px in light mode (WCAG AA needs 4.5:1) |
| E2E: "authorised only moves it" | no built-in link to inflammatory markers is `authorised` (`reference.test.ts`), so "authorised only" hides every item. The E2E uses **Systematic review or better**: the household's own histamine link no longer counts, and the cheese moves from Both ways to the main list |
| E2E: `shelves.spec.ts`, `vendors-group.spec.ts`, `recipes-group.spec.ts` "(grouped views)" | run as regression only: those views have no filter row. The new spec covers the pantry and the cart page (local, cloud); the Settings Items tabs and the unsorted shelf are covered by unit tests |
| the menu counts each choice (design guide *List toolbars*, every filter) | no count per choice: a count needs one more `itemsByEffect` request per choice |
| (not in the plan) the popover scan | the household evidence badge and the Own badge (`secondary-outline`) measure 4.06:1 on `--background-surface` at 12 px in light mode. A token colour, older than N5 | the dialog scan allows it as `KNOWN_SECONDARY_OUTLINE_BADGE_CONTRAST` (`e2e/helpers/axe.ts`); the token fix is an owner question |
| a choice per effect | only the effect and direction pairs that a shown link reaches (`effectChoicesOf`): the 10 built-in effects give 10 choices today (each has links in one direction only), not 20 |

#### Owner review of PR #707, round 1 (2026-12-25)

| Owner decision | Built |
|---|---|
| the badge against the pick has the warning colour | `warning-inverse`; the scans allow it by name (`KNOWN_EFFECT_AGAINST_BADGE_CONTRAST`) until the token is fixed |
| the level is an icon, not text, with a legend | `EvidenceIcon`, `EvidenceLegend` (`components/reference/EvidenceIcon`) |
| explaining texts go into a bubble on an info icon | `InfoBubble` (`components/shared/InfoBubble`): the count line, the Both ways intro, the card's "Lowers: … Raises: …" line. The caution line stays visible (design 10.12) until the owner says otherwise |
| healthy and unhealthy choices in colour groups, the same colour on the badge | `EffectTone` and `toneOf` (`lib/effectFilter.ts`). The good direction comes from server PR #708 (merged 2026-12-25); the web reads it and the Settings effect form sets it (Lowers / Raises / None). The web backup keeps it. No Dexie version: the field is not indexed |
| a count per Effects choice | `effectChoiceCounts`: the list's items with the tag filters applied, from `useAllItemNutrients` and the nutrient links. No request per choice, no server change |
| Settings Items tabs: Both ways rows keep the ticked state | they also use the assigned-first order and the divider |

**Release order:** N5 must NOT ship before #708 is live in production.

#### Owner review of PR #707, round 2 (2026-12-25)

| Owner decision | Built |
|---|---|
| hide the count line and the level buttons: people see the levels in the list | `EffectFilterSummary` and `f_strongest` removed |
| hide every explaining text on the list pages, the caution line too; show them in Settings | `EffectFilterAbout` on *Settings › Effects*, folded, under the caution line. `InfoBubble` removed. Design 10.12 and the design guide changed |
| menu group titles like 有益健康 | drafts: 有益健康 / 不利健康 / 其他, "Good for health" / "Bad for health" / "Other" |
| do not sort or group items by effect | `useEffectFilter().filter`: one list in the normal order. `EffectBothWaysSection` and the Settings both-ways buckets removed |
| evidence icons | `BadgeCheck`, `BookOpenCheck`, `NotepadText` (mixed and household share it) |
| badge colour = the menu group colour | the warning colour for the badge against the pick and its axe allow-list entry removed |

#### Owner review of PR #707, round 3 (2026-12-25)

| Owner decision | Built |
|---|---|
| evidence icons: `message-circle-check` for systematic review, `message-circle-dashed-check` for mixed or weak, `text-pen` for added by the household | `EVIDENCE_ICON`: `BadgeCheck`, `MessageCircleCheck`, `MessageCircleDashedCheck`, `TextPen`. Each level has its own icon. Two of them exist only in lucide-react 1.x, so the upgrade to 1.72.0 went first, in its own PR (#710) |

#### Owner review of PR #707, round 4 (2026-12-25)

| Owner decision | Built |
|---|---|
| "About the effect filter" is too long: remove or shorten the descriptions; then it need not be folded | `EffectFilterAbout` is an open section: the icon legend, one line on the colours, one line on badges in both directions. The texts on what the filter does and on the evidence choices are removed (EN and TW). The caution line stays above it |

The N5.2 mutation "put a both ways item in the main list → red" no longer applies. Its
replacement: "drop the both-ways ids from `filterByEffect` → the item with links in both
directions is missing → red".

## PR L4 — contract (later)

- [ ] Read the hourly `client-api-level via=… level=… requests=… refused=…` lines; no level
  below 2 for the agreed time. Raise `MIN_CLIENT_API_LEVEL` to `2`. A migration drops
  `Item.wikidataUrl`. The next Dexie version stops writing it. Backups keep reading an old
  file's `wikidataUrl` forever. Gate: full + the release gate.

## Later (design section 11)

- **Not planned yet: sub-locations** (owner decisions 2026-12-11, emergency supplies
  addendum section 8). A location with a parent, for bags inside bags; no members of its
  own. It is a separate feature, with its own design and plan later. T4 does not wait for it.
  The category icons of Q51 went into the T1a format (`TemplateTag.icon`, data only); the
  T1b emergency batch gives its tags icons from the same list. Showing icons and a
  user-picked icon need their own PR with a server field (see *As built (PR T1a)*).

- AI-assisted item creation (`ItemSuggestion`), its own design.
- The API-key route (`source: api` into `NameSuggestion`), its own design.
- Recipe links, kinds `source` and `video` (owner answer Q26), a small design.

---

**As built (PR N3a, 2026-12-15).** N3 was split at a task boundary: N3.1 alone came to
about 1,460 changed code lines (without comments and blank lines), so N3.2, N3.3 and the
rest of N3.4 move to PR N3b. Where the code differs from the task and design 10.9:

| The plan or design said | What was built, and why |
|---|---|
| design 10.9: list pages, a detail page with Info and tabs | ONE set of components for both kinds (`components/reference/`): `ReferenceListPage`, `ReferenceDetailLayout`, `ReferenceInfoTab`, `ReferenceLinksTab`. The route files only pass the kind. The pages sit between Tags and Missing names in `HOUSEHOLD_SETTINGS_PAGES` |
| design 10.9 `…/$ref/effects`: "Make a household version" and "Hide" on a built-in link, edit and remove on an own link, "Add link" | **read only in N3a**: each link shows its direction, evidence level, origin, hidden or retired mark, wording and sources. The link writes move to N3b |
| design 10.9 `…/$id/items` (a checklist of items) and the item count on the list | **not built**: the item links have no screen until the item Nutrients tab (N3b). The list shows the effect count only |
| design 10.2.2: a household version may replace the limits | the hooks' `ReferenceOverrideFields` (PR N2) have no limits field, so the limits, parent and standard ids show read only (`NutrientFacts`). Names, description and sources can be replaced |
| design 10.9: own nutrient "edited like a tag" (with a parent) | names, description and sources only; no parent select yet. Delete moves the children to the top level (no cascade-or-orphan question yet) |
| design 10.2.3: "Save writes one row with only the changed fields" | the form sends the names and links every time (the write keeps only what differs) and the description only when it changed, or when the version already has its own text: a version is stored whole, so leaving that text out would drop it (test *user can rename a household version and keep its own description*) |
| N2 known gap: the built-in data sits in the main chunk, "left for N3" | **left as a known gap.** A lazy load needs every web reader of `BUILT_IN_REFERENCE` behind an `await` (local writers, backup import, the import card); that work does not fit the size of this PR |
| design 5.2: a built-in link stores a URL; the page shows the source name | **owner review of #664 (2026-12-16):** a link title says what the link is about. `packages/types/src/reference/sourceLinks.ts` holds, per built-in URL, a title in EN and TW (drafts for the owner's review) and the page's own title, looked up once (else the site or organization name). The server's merged reads carry no title, so the web finds it by URL (`sourceLinkInfo`); no schema change. Every read-only link (items, vendors, carts, the nutrient and effect pages) shows its title AS the link, then the source or host in small text; the address shows only where it can be edited (round 2, 2026-12-17). Every source list is folded (`SourceList`, a "3 sources" button with `aria-expanded`), and a full-width line (`NotesSeparator`) separates a nutrient's links from its limits. A person's stored link is unchanged |

**As built (PR N3b, 2026-12-17).** The PR first built the item Nutrients tab and the
"Nutrients" step with Accept and Decline. After the owner's review the same PR was reworked:
item nutrients come from the template, as a whole (design 10.3.5 and 10.10, marked superseded;
brainstorming log, *2026-12-17: item nutrients come from the template*). PR N3c was dropped.

| The plan or design said | What was built, and why |
|---|---|
| 10.10: an item Nutrients tab with Accept, Decline, Restore, Add, Remove and a level choice | a folded, read-only "Nutrients" section at the end of the item Info tab, shown only when the item has a row (`ItemNutrientsSection`). Owner: nutrients are a side feature, more for AI agents than for people |
| 10.3.5: suggestions a person accepts or declines; a "Nutrients" step | `lib/templateNutrients.ts`: a picked template item gets every template nutrient that reaches a level, written after the items in one call (`useRunTemplatePlan`, so "Add from template" AND onboarding), and in Add Item after Create. A nutrient under both limits gets no row |
| (new) items the household has | "Add nutrients" in "Add from template" (`TemplateAddNutrients`): the items that match a template item with nutrients and have no row, ONE call for all. Nothing is written before the press |
| (new) the template changes in a later app version | items follow it. `useTemplateNutrientSync` runs once per new `TEMPLATE_NUTRIENTS_VERSION` (a hash of the template's nutrients and the built-in limits) at app start, for a person who may write the catalog; it rewrites the STORED rows, so the MCP tools see them. Web only: no server change |
| the write | `useReplaceItemNutrients`: local one `rw` transaction; cloud one `bulkUpsertNutrientData` (existing, `itemNutrients` only), plus `setItemNutrients` for an item that loses a row (only when a new version removes a template nutrient) |
| "follows the template" | the item matches a template item by name AND a row has an amount (only the template writes amounts now). A renamed item, and a row from a tag conversion, are left alone |
| N3c (N3a gaps) | dropped (Status table) |
| the template data | only `brown-rice` carries nutrient amounts so far (fibre 3.6 g and protein 7.54 g per 100 g, both "contains") |

## Traps (read before each PR)

- **`pnpm codegen` is all-or-nothing.** A server schema change and the web documents that
  use it go in one commit. Check the generated file, not the "✔" line.
- **An untyped mock does not catch a renamed field** (`wikidataUrl` → `links`). Grep the test
  files in L2 and L3.
- **JSONB is new to this server.** The fakes cannot show how Prisma writes `Json`; only the
  cloud spec of L1.7 can.
- **The template must not grow the main bundle.** Measure in T1a before and after.
- **Never change the data of a migration.** The one-time name fill reads a frozen copy,
  `data/catalogNameFillPairs.ts` (since PR T1a), and `catalogNameFill.test.ts` checks it
  against the migration. The template rows themselves MAY change or go (owner, 2026-12-14,
  design 6.3.1). Until 2026-12-14 the 84 v1 item names were frozen too, and `template.test.ts`
  checked the v1 name pairs; that test was removed in PR T1b.
- **The household pin holds only for queries.** `suggest_names` must not be a GraphQL
  mutation through `runQuery`.
- **A built-in key is never removed.** Retire it. The frozen key list test catches a removal.
- **Dexie versions are shared with other open work.** Take the next free number when the PR
  starts, not the number in this plan.
- **`lint-staged` can undo a line inside its own commit.** Check with `git show`.

## What the design may have got wrong (check during the first PR of each phase)

| Design said | Check | If wrong |
|---|---|---|
| `NULLS NOT DISTINCT` works on Neon (design 9.1, 10.5) | the Postgres version of the Neon project and the local E2E database | use a generated key column. **Checked in N1b (2026-12-10):** both are 17.12, so it works; N1b uses one plain unique index per end shape instead, because Prisma 6 cannot express `NULLS NOT DISTINCT` (see *As built (PR N1b)*). M1's `NameSuggestion` can use the same idea |
| The phase 1 cloud path needs no server change (design 7.3) | `bulkCreateItems` and `bulkCreateVendors` accept `links` after L1, and `bulkCreateItemStocks` takes the template's target and refill | add the optional input field in a server PR first |
| `NameSuggestion` can gain `nutrientId` and `effectId` later (design 9.1) | whether M1 merges before or after N1b | add the two keys in whichever PR comes second. **Checked in M1 (2026-12-11):** N1b merged first, so M1 adds both keys |
| Five imports for one "Add" is acceptable (design 7.3) | count the activity rows and live events in T2's E2E | propose one `addFromTemplate` mutation to the owner |
| TFDA table 4 numbers come from the draft (design 10.3.2) | the final 2024-02-19 text, in N1a.2 | fix the data and say so in the PR. **Checked in N1a (2026-12-10):** the numbers match; the MEANING of table 4 changed (no "source of" claim any more; it is the level to state a body function). The descriptions say so |
| The data in `packages/types` is under 30 KB (design 10.2.1) | measure the reference chunk in N2 | load it lazily in the web, as the template |

## Questions for the owner (new with this plan)

Both answered by the owner on 2026-12-10: Q28 yes, Q29 yes. Since the emergency supplies
request (2026-12-10), Q30 to Q41 are open: see the addendum, section 6. They block only the
T1b emergency batch and T4.

| # | Question | Recommendation | Owner answer |
|---|---|---|---|
| Q28 | The template content (about 400 to 600 items with nutrient amounts and sources) is large. Ship it in batches by area, each reviewed by you before it merges (T1a has the stores and produce; T1b the rest)? | **Yes, in batches.** Each batch is useful on its own, and a review of 50 to 100 items at a time is easier than one of 600 | Yes (2026-12-10) |
| Q29 | Release G goes out early (Q19), so the MCP nutrient tools are live before the app shows nutrients. An agent can then read the built-in nutrients and effects, but items have no nutrient links until release H. Is that fine? | **Yes.** The tools only read, the data is reviewed, and the owner's agent can already answer "what is in olive oil" from the built-in data | Yes (2026-12-10) |
