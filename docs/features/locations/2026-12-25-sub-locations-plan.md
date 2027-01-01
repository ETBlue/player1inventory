# Sub-locations — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief passes down the four *Owner rules* of the root `CLAUDE.md`, the plain-English rule,
> and the report format of `docs/global/ai-sop/2026-12-14-pr-and-report-format.md`,
> including **What the plan got wrong**.

**Goal:** A location can sit inside another location (a mini bag in a go bag, the go bag in
House or Car). Each sub-location has its own stock, dates, targets, log and notes, but no
members: every role comes from its top location. Moving a location moves everything inside
it.

**Architecture:** Two new self relations on `Location`: `parentId` (null = a top location)
and `topLocationId` (a stored copy of the top of the chain, so a role check stays one read).
Only `lib/locationTree.ts` (server) and the Dexie tree operations (web) write them. Every
role check still goes through `apps/server/src/lib/authz.ts`, which now reads the role at
the TOP location. The web builds the tree in memory with one shared pure module,
`packages/types/src/locationTree.ts`, in both modes.

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), the MCP endpoint; React 19,
Apollo Client, TanStack Query, Dexie; Vitest, React Testing Library, Storybook, Playwright,
Astro/Starlight (design guide).

Design: [`2026-12-25-sub-locations-design.md`](2026-12-25-sub-locations-design.md) (approved by
the owner, 2026-12-25; owner answers N1 to N15 in its section 10). Earlier owner answers:
[emergency supplies addendum](../../global/catalog-templates/2026-12-10-emergency-supplies-addendum.md),
section 8. Written from `develop` at `acb86513d` (2026-12-25, the design merged). The owner
asked for this plan on 2026-12-25.

In this plan, "Qnn" is an owner answer from the addendum, "Nn" an owner answer from the
design, "Pn" a decision this plan makes, and "SQn" an owner decision on this plan (the last
section).

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| R1 server | S1 tree and access: migration, `lib/locationTree.ts`, tree-aware `authz.ts`, create inside, move, delete with children, depth setting, `LOCATION_MOVED`, import, MCP | `feature/sub-locations-s1-tree-server` | `origin/develop` after VC1a MERGED | this plan merged; VC1a merged (shared server files, order rule 3) | ~1200 | ✅ merged (#718) |
| R1 server | S2 views, targets and warnings: `includeSubLocations` reads, checkout and cooking target locations, view preferences, the warning switches, `locationWarnings` | `feature/sub-locations-s2-views-server` | after S1 MERGED | S1 | ~800 | ✅ PR open |
| R2 web | W1a the tree: Dexie version, local tree operations, documents, the tree in the switchers and Settings › Locations, paths | `feature/sub-locations-w1a-tree-web` | after T4 MERGED and R1 ACTIVE on Railway | S1, S2 deployed; T4 merged | ~900 | 🔲 |
| R2 web | W1b moves: Move to…, promotion and demotion, delete with sub-locations, Add a location inside, the depth setting, a bag's People | `feature/sub-locations-w1b-moves-web` | after W1a merged | W1a | ~1100 | ✅ PR open |
| R3 web | W2 the total view, Pantry: the Q44 / Q56 choices, Pantry lines, the `QuickUpdateDialog` rows (N6), notes | `feature/sub-locations-w2-total-view-web` | after W1b merged | W1b | ~1100 | ✅ merged (#747) |
| R3 web | W2b the total view, Shopping and Cooking: the needs of the tree, checkout to the cart's location, cooking from the ticked places in expiry order, the choice on those two pages | `feature/sub-locations-w2b-shopping-cooking-web` | after W2 merged | W2 | ~600 | ✅ PR open |
| R3 web | W3 warnings: the switches, the `!` mark, local `lastCheckedAt`, Mark as checked | `feature/sub-locations-w3-warnings-web` | after BE-W merged (owner order, 2026-12-28) | W1a (W2 for the Q56 switch) | ~800 | 🔲 |
| R3 web | W4 the T4 third choice: "Inside {location}" in the pack's "where" step | `feature/sub-locations-w4-pack-inside-web` | after W3 merged | W1b, T4 | ~300 | 🔲 |

Sizes count changed lines of code, not tests, stories, docs or generated files. A PR that
grows past its target is split at a task boundary, and the PR says so. The design had one
W1; this plan splits it in two (W1a, W1b), because one PR would be about 2000 lines.

### Release order

| Order | Release | Content | Needs |
|---|---|---|---|
| 1 | R1, server | VC1a, S1, S2, and whatever else is on `develop` (T4 too, if it is merged: it is web only and needs no new server field) | The release PR into `main` runs the full gate and `pnpm gate:e2e:all` (root `CLAUDE.md`), plus `pnpm gate:e2e:all:neon` (owner decision SQ3). After the merge, check that Railway started a deploy of that commit and that it is ACTIVE |
| 2 | R2, web | W1a, W1b. Also VC1b if it is merged by then (server additions only; nothing in R2 uses it) | R1 ACTIVE on Railway. A web bundle that selects `parentId` or calls `moveLocation` fails GraphQL validation on an older server |
| 3 | R3, web | W2, W3, W4 | R2 merged into `main`. R3 may join R2 when W2 to W4 are ready within a few days of R2 (owner decision SQ2) |

### Order rules

1. **The server goes first, with additions only:** new fields, optional arguments, optional
   input fields, a new query, new mutations, one new enum value (`LOCATION_MOVED`).
2. **`CLIENT_API_LEVEL` does not change** (it is 2 today). Nothing here removes or changes a
   field, argument or input field that a deployed web bundle uses. If a PR finds it must,
   it stops, bumps the level by hand (`packages/types/src/clientApiLevel.ts`), and this plan
   gets a new row. `MIN_CLIENT_API_LEVEL` stays as it is (design 7: not needed).
3. **Server PRs run one at a time, in one queue.** S1, S2, VC1a and VC1b all change
   `schema.prisma`, add a migration, change `apps/server/scripts/migrationDeploys.ts`,
   `scripts/verify-migration.ts`, the generated GraphQL types, `live-publish.guard.test.ts`,
   and (S1, VC1a) `import.resolver.ts`, `import.graphql` and `lib/mcp/documents.ts`; (S1,
   VC1b) the `ActivityAction` enum and `lib/mcp/server.ts`. So two of them never run at the
   same time. The queue (P1, owner order: sub-locations before vendor categories):

   | Step | PR | Starts when | May run beside |
   |---|---|---|---|
   | 1 | VC1a (in progress) | now | T4 (web, in owner review), this plan (docs) |
   | 2 | S1 | VC1a MERGED | T4 (web) |
   | 3 | S2 | S1 MERGED | T4 (web) |
   | 4 | release R1 | S2 MERGED, owner OK | — |
   | 5 | VC1b | S2 MERGED | W1a to W4 (web only). Not beside S1 or S2 |
   | 6 | W1a, W1b, W2, W2b, one by one | T4 MERGED and R1 ACTIVE | VC1b (server only) |
   | 6b | BE-W (bulk edit tags and vendors, web; issue #715) | W2b MERGED (owner order, 2026-12-28) | — |
   | 6c | W3, then W4 | BE-W MERGED | — |
   | 7 | VC2, VC3, VC4 | W4 MERGED (owner order) and VC-S ACTIVE | — |

   Server PR beside web PR: the shared files are few (`en.json`, `tw.json`, the generated web
   types, `activitySentence.ts`). On a rebase conflict take `develop`'s generated file and
   run `pnpm codegen` again; merge locale lines by hand. The owner chose this queue (SQ1).
4. **Migration names.** Each migration folder is named `<YYYYMMDDhhmmss>_<topic>`, and the
   name must sort AFTER the last migration on `origin/develop` on the day it is built (today
   `20261225000000_add_effect_good_direction`). Before you name it, run
   `ls apps/server/prisma/migrations | tail -2` on the current `origin/develop`. If another
   migration merges first with a later name, rename your folder (while it is unmerged) so it
   sorts last, and update its line in `migrationDeploys.ts`. Never rename or edit a merged
   migration (`apps/server/prisma/CLAUDE.md`). Every new migration goes in the `last` group
   of `migrationDeploys.ts`, after the ones already there; `migrationDeploys.test.ts` fails
   otherwise. Because the queue is serial (rule 3), two branches never hold an unmerged
   migration at the same time.
5. **The Dexie version number.** W1a adds a Dexie version (the `parentId` index). VC4 adds
   one too. **The PR that is built later takes the next free version number at the time it
   is built** (today the last one is v27, so the first of the two takes v28). Before you
   write the version, run `grep -n "version(" apps/web/src/db/index.ts | tail -1` on the
   current `origin/develop`, and rebase if another PR merged in the meantime. Never edit a
   version that is on `develop` (`apps/web/src/db/CLAUDE.md`). With the queue of rule 3, W1a
   comes first and should get v28; check anyway.
6. **A web PR must not merge into `develop` before R1 is ACTIVE.** The next release would
   carry it to `main` without its server.
7. **W4 builds on T4** (PR #713). It starts only after T4 is merged, and changes the T4
   "where" step only.
8. One feature PR at a time (root `CLAUDE.md`), except the server-beside-web cases of rule
   3. Every PR targets `develop`. Each starts in its own worktree in `.worktrees/`; check the
   base with `git log --oneline -1`, and copy both `.env` files if the worktree was made by
   hand.

---

## What today's code says (checked on `acb86513d`)

| Topic | Today | What this plan does |
|---|---|---|
| `Location` (Prisma) | no `parentId`; `order`, `dataUpdatedAt`; ids are `@default(cuid())` | S1 adds the columns of design 2.1 |
| Writers of `location.create` | `location.resolver.ts` (`createLocation`), `import.resolver.ts` (bulk import), `lib/household.ts` (the first location of a new household), and three seed calls in `scripts/verify-migration.ts` | every one sets `topLocationId` through `lib/locationTree.ts` (S1.3). The required column makes TypeScript list them |
| Making a top location's id | Postgres makes the id | P2: the writer makes the id first with `crypto.randomUUID()` and writes `topLocationId: id` in the same `INSERT` (a row may point to itself in one statement). Imported local ids are already `randomUUID` values, and the cart id `<locationId>:<vendor>` still splits on `:` |
| `locationMember.` outside `authz.ts` | reads: `location.resolver.ts` (`peopleOfLocation`, `roleOfPerson`), `household.resolver.ts` (`peopleWithLocationRole`). Writes: `location.resolver.ts` (create, `setLocationRole`, `removeLocationRole`, `leaveLocation`), `invite.resolver.ts` (join), `import.resolver.ts`, `lib/household.ts`, `lib/handover.ts`, `lib/e2eHouseholds.ts` | S1.6 adds the guard test with this list; each entry is moved into a helper or marked "reads the top on purpose" |
| Lock helpers | `lockUser`, `lockHouseholds`, `lockHouseholdOrForbid` in `lib/household.ts` | every tree write takes `lockHouseholdOrForbid` first (S1) |
| Bulk location deletes | `deleteHouseholdData` (`tx.location.deleteMany({ where: { householdId } })`), `deleteAllLocations`, the `/e2e/cleanup` SQL (`DELETE FROM "Location" WHERE "householdId" = ANY(owned)`), the `Household` cascade | each is ONE statement, so `onDelete: NoAction` lets it pass. Cloud E2E proves it (S1.10) |
| Activity actions on the web | `activitySentence.ts`: `KEY_BY_ACTION: Record<ActivityAction, string>`, and a `default` branch that shows `unknownAction` ("{{actor}} made a change" / 「{{actor}} 做了一項變更」) | risk R5 is covered: an old bundle shows "made a change". `Record<ActivityAction, …>` makes the codegen commit of S1 fail to type-check until `LOCATION_MOVED` has a text |
| `markStockChecked(locationId, itemIds)` | exists on the server, `participant`; no web document calls it | S2 needs no server change; W3 adds the web document and hook |
| `ItemStock.lastCheckedAt` | cloud writers are pinned by `resolvers/lastCheckedWriters.guard.test.ts`; local mode never writes it | W3 adds local writes with the same rule (M1) |
| Expiry warning | computed inline in `ItemCard.tsx` (`daysUntilExpiration <= item.expirationThreshold`); no shared function | S2.1 adds `isExpiringSoon` to `packages/types/src/quantity.ts` next to `isStockStale` and `getStockStatus`; W3 moves `ItemCard` to it |
| Local preferences | location sort in `localStorage` (`lib/locationSort.ts`); pantry views in `lib/viewPreference.ts` (`localStorage`) | P3: local Q44 / Q56 choices and fold states go in `localStorage` too. The local depth setting goes in `localStorage` AND in the local backup file (it is household data, design 5.2) |
| `LocationSwitcher`, `EntitySwitcher` | `components/shared/LocationSwitcher/`, `components/shared/EntitySwitcher/`, `lib/entitySwitcherGroups.ts` | W1a |
| `QuickUpdateDialog` | `components/item/QuickUpdateDialog/`, edits one stock row | W2 (N6) |
| T4 (PR #713, open) | changes `routes/settings/household/template.tsx`, `lib/emergencyPack.ts`, `lib/addFromTemplate.ts`, `components/template/TemplatePack*`, the locales | W4 only; no earlier PR here touches those files |
| Migrations | last: `20261225000000_add_effect_good_direction`; `migrationDeploys.ts` group `last` | order rule 4 |
| Dexie | last: v27 | order rule 5 |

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
5. Commit (code + tests + stories in one commit, scope `locations`, for example
   `feat(locations): …`). After the commit, check with `git show <sha> -- <file> | grep
   '<the line>'` that `lint-staged` did not undo a line.

### Fixtures for location-scoped tests

**Every location-scoped test needs a fixture stocked at ANOTHER location.** For this
feature that means, as a minimum:

- a tree `House › Go bag › Power` AND a second top location `Car` with its own stock of the
  same item, so a test that ignores the tree, or reads the wrong tree, goes red;
- for role tests: a bag under a top where the caller has NO role, and a bag under another
  household's top (design R1);
- for "own view" tests: the item stocked in the bag only, so the own view must show nothing;
- for "total view" tests: the item stocked in the parent AND the bag with different
  amounts, so a total that reads only one place goes red.

A server tree test ends with `assertTreeConsistent` (S1.2).

### The gate

**Every PR here goes into `develop`, so it ends with the focused `pnpm gate` from the
worktree root. Never `pnpm gate --full`** (owner rule, 2026-12-15). The full gate (and
`pnpm gate:e2e:all`) is only for the release PR into `main`. Do not copy "Gate: full" from
an older plan.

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
when the UI changed, light and dark. Run `pnpm --filter server e2e:db:migrate` after every
new migration. A new spec that must run against real SQL goes into `CLOUD_SPECS`
(`e2e/playwright.config.ts`).

### Rules every PR checks (root `CLAUDE.md`)

These are easy to miss. Each row names the PR that does it.

| Rule | Where it applies |
|---|---|
| Every authorization check goes through a helper in `authz.ts`; a read across locations uses `locationIdsWithRole`; inside a transaction pass `tx` | S1 (all helpers read the top), S2 (`itemStocks(includeSubLocations)`, checkout and cooking targets) |
| A guard test pins every `locationMember.` access outside `authz.ts` | S1.6 |
| Lock order (T16): `lockUser` first only when a `User` row is written (none here); every tree write and every role write takes `lockHouseholdOrForbid` FIRST in its transaction | S1: `createLocation` with a parent, `moveLocation`, delete with children, `setMaxLocationDepth`, invite join |
| A new model goes into `emptyHouseholdWhere`, `deleteHouseholdData`, the `/e2e/cleanup` SQL and `CLEANUP_MODEL_KEYS` | **No new model** (design 2.1). S1 still runs `purge-coverage.test.ts` and `e2eCleanup.test.ts` unchanged and proves the bulk deletes in cloud E2E (S1.10). New columns need no entry |
| `recordActivity(tx, entry)` is the LAST step of the transaction | S1: `moveLocation` writes `LOCATION_MOVED`; delete with children keeps `LOCATIONS_DELETED` with the full count |
| An old bundle meets a new activity action | already safe (`unknownAction`, see the table above). S1 adds the `LOCATION_MOVED` text in EN and TW in the codegen commit |
| Publish after the commit; one call per mutation; nothing when nothing changed; every `Mutation` field in `publishes` or `publishesNothing` (`live-publish.guard.test.ts`) | S1 (`moveLocation`, `setMaxLocationDepth`: `LOCATION`), S2 (`setLocationViewPreference`: `publishesNothing`; `updateLocation` with switches: `LOCATION`) |
| `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) lists every new query, with a row in its comment table | W3: `LocationWarnings` under `STOCK` and `CATALOG` (`LOCATION` is `'all'` already) |
| Backups hold everything the household made | S1 (cloud import inputs), W1a (local and cloud export / import of `parentId`), W3 (the switch fields), W1b (the depth setting). View preferences are personal: not in backups |
| MCP: read tools read only through `runQuery`; documents in `lib/mcp/documents.ts` and `readOnly.test.ts`; `SERVER_INSTRUCTIONS` and `server.test.ts`; the MCP as-built doc | S1.9: `list_locations` gains `parentId` and `path`; one instructions line |
| Dexie: forward-only, a new version instead of an edit, `on('populate')` must seed what an upgrade would write | W1a (the index; the upgrade writes nothing, so `on('populate')` needs no change; say so in `apps/web/src/db/CLAUDE.md`) |
| Notes: build keys only with `noteTargetKey` / `parseNoteTarget` | W2: the total view reads the parent's notes only (N7); no new target kind. A bag's notes keep `noteTargetKey({ kind: 'location' })` with the bag's id |
| New texts in `en.json` and `tw.json`; TW uses 據點 for location and 子據點 for sub-location (N8); never "here" or "this location" (`locales.test.ts`); colours only from design tokens (`colorTokens.guard.test.ts`) | S1 (one activity text), W1a, W1b, W2, W3, W4 |
| Location names never get `capitalize`; the path form "House › Go bag › Power" where a name may repeat (design 4.1) | W1a (`locationPath`), all web PRs |
| The design guide is the only place for a design rule; code notes link to it | W1a (*Entity Switcher*, *Copy Guidelines*), W1b (*Permissions*, *Dialog*), W2 (*List Toolbars*), W3 (*Entity Switcher*: the `!` exception) |
| Every new component gets a `.stories.tsx` and a `.stories.test.tsx`; every changed component updates its stories and tests; code reference entries (`docs/global/code-reference/components-*.md`, `hooks-*.md`) | every web PR |
| A server schema change and the web documents that use it go in ONE commit (`pnpm codegen` is all-or-nothing) | S1, S2 |
| New migration in the `last` group of `migrationDeploys.ts`, assertions in `scripts/verify-migration.ts` | S1, S2 |
| No new third-party package | all PRs |

---

## PR S1 — tree and access, server (release R1)

Design 2.1, 2.3, 2.4, 2.5, 3, 5.1 (tree rows), 5.2 (cloud import), 5.3, 5.4. Server and
`packages/types` only, apart from the generated web types and one activity text.

- [x] **S1.1 Migration.** `apps/server/prisma/migrations/<date>_add_location_tree/migration.sql`
  (order rule 4): add `parentId TEXT NULL`, `topLocationId TEXT NULL`, the four switch
  columns of design 2.1 (`warnExpiring`, `warnNotChecked`, `notCheckedDays` default 180,
  `warnLowStock`; the switches are only stored in S1 and used in S2), `Household.maxLocationDepth INT NOT NULL DEFAULT 4`,
  `LocationPreference.includeSubLocations BOOLEAN NULL` and
  `includeSubLocationWarnings BOOLEAN NULL`; `UPDATE "Location" SET "topLocationId" = "id"`;
  `ALTER … SET NOT NULL`; both self foreign keys `ON DELETE NO ACTION`; the two indexes; a
  `CHECK ("notCheckedDays" BETWEEN 1 AND 365)` and `CHECK ("maxLocationDepth" BETWEEN 1 AND 8)`;
  `ALTER TYPE "ActivityAction" ADD VALUE 'LOCATION_MOVED'` (not used in the same migration).
  `schema.prisma` as in design 2.1, with a comment that only `lib/locationTree.ts` writes
  `parentId` and `topLocationId`. Make the SQL with `prisma migrate diff` (no database);
  apply it to the local E2E database only (`pnpm --filter server e2e:db:migrate`).
  `migrationDeploys.ts`: the `last` group. `verify-migration.ts`: an old location reads
  `parentId = null`, `topLocationId = id`, switches off, 180 days; a household reads depth 4.
  **Trap:** `verify-migration.ts` has three `prisma.location.create` seed calls. Check
  which ones run before the new migration exists; those must not send `topLocationId`
  (use raw SQL there if the client type forces it).
  Proof: `migrationDeploys.test.ts` is red before the folder is listed.
- [x] **S1.2 Tree helpers, pure.** `packages/types/src/locationTree.ts` (+ export from the
  package index), shared by the server and both web modes: `buildLocationTree(rows)`,
  `levelOf`, `heightOf`, `subtreeIds`, `topOf`, `locationPath(rows, id)` (names joined with
  " › "), `canMoveTo(rows, id, newParentId, maxDepth)` → `ok` or a reason
  (`LOCATION_CYCLE`, `LOCATION_TREE_TOO_DEEP`), `deepestTree(rows)`.
  Test `packages/types/src/locationTree.test.ts`: the depth rule of design 2.3 at the limit
  and one over; a move into its own child is a cycle; a move to itself is a cycle; the path
  of a level-2 row; a row whose parent is missing is treated as a top row (an old or broken
  file never crashes the tree).
  Test helper `apps/server/src/test/assertTreeConsistent.ts`: on every row,
  `topLocationId` equals the top of the `parentId` chain, and no chain is longer than 9.
  Mutations: count the top as level 1 → the limit test is red; walk only one step up in the
  cycle check → the grandchild case is red; drop the height of the moved subtree → red.
- [x] **S1.3 One writer: `apps/server/src/lib/locationTree.ts`.** `newLocationData(tx, {
  householdId, parentId })` (P2: makes the id, sets `topLocationId`), `moveSubtree(tx, id,
  newParentId)` (updates `parentId` of the row and `topLocationId` of the whole subtree, in
  at most two statements), `promote`, `demote`, `deleteWithChildren(tx, id, mode)`.
  Every function reads the tree through `tx` and expects the caller to hold the household
  lock. `createLocation`, `import.resolver.ts` (bulk location import), `lib/household.ts`
  (the first location) call `newLocationData`.
  Test `lib/locationTree.test.ts` with the shared fakes in `apps/server/src/test/` (extend
  the location fake to model the two self foreign keys: a single `delete` of a parent with
  children throws; `deleteMany` of a whole subtree passes).
  Mutations: `moveSubtree` updates only the moved row's `topLocationId` → `assertTreeConsistent`
  red on the grandchild; `newLocationData` leaves `topLocationId` empty for a top row → red.
- [x] **S1.4 `authz.ts` reads the top.** Design 3.2 table: `requireLocationRole`,
  `locationRoleOf`, `locationIdsWithRole` (one query on `Location`: `top: { members: { some:
  … } }`), `locationRolesByLocation` (an entry for every sub-location with the top's role),
  `countedOrganizerIds`, `locationIdsWithOrganizer`; `writableLocationIds` and `cartVerdict`
  follow. New `requireTopLocation(ctx, locationId, db)` → `BAD_USER_INPUT`,
  `SUB_LOCATION_HAS_NO_MEMBERS`. New `requireLocationInTree(ctx, locationId, topLocationId,
  db)` → `BAD_USER_INPUT`, `LOCATION_NOT_IN_TREE` (used by S2 for checkout and cooking).
  Tests: extend `resolvers/location-roles.resolver.test.ts` and the authz tests: a
  participant of House may read and write stock in Go bag and Power; a person with a role at
  Car only is `FORBIDDEN` at Power; a household owner with no role at House is `FORBIDDEN`
  at Power; a bag under ANOTHER household's top never appears in `locationIdsWithRole`;
  `Location.myRole` on a bag is the top's role; `hasOrganizer` on a bag is the top's.
  Mutations: `requireLocationRole` reads the bag's own member row → red (nobody has one);
  `locationIdsWithRole` drops the household filter → the two-household test is red;
  `locationRolesByLocation` leaves sub-locations out → the `myRole` test is red.
- [x] **S1.5 Role writers refuse a sub-location.** `setLocationRole`, `removeLocationRole`,
  `leaveLocation` call `requireTopLocation` under the household lock. The invite writers
  check each id in `HouseholdInvite.locationRoles` when the invite is MADE (refuse) and when
  it is USED (skip the row; design 3.2: an invite made before a demotion gives no role
  there). `canChangeLocationRole` gains no case.
  Tests in `location-roles.resolver.test.ts` and `invite-join.resolver.test.ts`.
  Mutations: drop `requireTopLocation` from `setLocationRole` → red; the join writes a row
  for a now-sub-location → red.
- [x] **S1.6 The guard test.** `apps/server/src/resolvers/locationMember.guard.test.ts`, built
  like `lastCheckedWriters.guard.test.ts`: reads the source as text, finds every
  `locationMember.` call outside `lib/authz.ts` and the test files, and requires each to be
  in ONE list with a reason (`writes on a top location`, `reads the top on purpose`). Start
  list: the entries of *What today's code says*. Fails on a new entry, an entry in both
  lists, or a stale entry. Move `peopleOfLocation` and `roleOfPerson` so they read the top
  (a bag's People list is its top's people, design 4.6).
  Mutation: add a `prisma.locationMember.findFirst` call to `itemStock.resolver.ts` → red.
- [x] **S1.7 Schema and mutations.** `location.graphql` (additions only):
  `Location.parentId: ID`, `Location.topLocationId: ID!`, the four switch fields,
  `Household.maxLocationDepth: Int!`; `createLocation(name, description, parentId: ID)`;
  `deleteLocation(id, withSubLocations: Boolean)` (absent = move up, design 7);
  `moveLocation(id: ID!, parentId: ID, expectedGain: [ID!]!, expectedLoss: [ID!]!, members:
  [LocationMemberInput!])`; `setMaxLocationDepth(depth: Int!)`.
  Rules (design 2.3, 2.4, 3.3, 3.4):

  | Mutation | Role | Lock | Refusals |
  |---|---|---|---|
  | `createLocation` with `parentId` | `organizer` of the parent's top | `lockHouseholdOrForbid` first | `LOCATION_TREE_TOO_DEEP`; no member row for a sub-location |
  | `moveLocation` inside one tree | `organizer` of the top | first | `LOCATION_CYCLE`, `LOCATION_TREE_TOO_DEEP`, `LOCATION_MOVE_CHANGED`; the local default rule (N11) is local only |
  | `moveLocation` to another tree, demotion | `organizer` at BOTH tops | first | as above. Demotion deletes the row's own `LocationMember` rows (N4) |
  | `moveLocation` promotion (`parentId: null`) | `organizer` of the current top | first | writes `members` as sent (all kept by default, Q47) |
  | `deleteLocation` of a sub-location | household `manager`/`owner`, or `organizer` of the top (N2) | first | — |
  | `deleteLocation` of a top location | household `manager`/`owner` (today) | first | children moving up get the deleted top's members with the same roles (N3) |
  | `setMaxLocationDepth` | household `owner`/`manager` | first | 1 to 8; below the deepest tree → `LOCATION_TREE_TOO_DEEP` with `extensions.locationName` and `extensions.depth` |

  `moveLocation` computes gain and loss from the member rows read through `tx`, compares
  them as sets with `expectedGain` and `expectedLoss`, and refuses with
  `LOCATION_MOVE_CHANGED` before any write. `reorderLocations` keeps accepting a flat list
  and sorts within each parent (design 7, old bundles).
  Tests: `resolvers/location-tree.resolver.test.ts` (new), every row of the table, each with
  `assertTreeConsistent` at the end; `location.resolver.test.ts` (delete with and without
  children); `location-order.resolver.test.ts` (a flat list from an old bundle).
  Mutations: skip the lock → the lock-order test (the existing pattern that checks the first
  `tx` call) is red; drop the second-top organizer check on a move between trees → red;
  skip the `expectedLoss` compare → red; demotion keeps the member rows → red; children of a
  deleted top get no members → red; `setMaxLocationDepth` allows a value below the deepest
  tree → red.
- [x] **S1.8 Activity and live updates.** `moveLocation` calls `recordActivity` LAST with
  `LOCATION_MOVED`, `details: { locationName, fromName, toName, gained, lost }` (`toName:
  null` for a promotion). A delete with children records `LOCATIONS_DELETED` with the count
  of every deleted row. `publishHouseholdChange(…, ['LOCATION'])` after the commit for
  `createLocation` (any), `moveLocation`, `deleteLocation`, `setMaxLocationDepth` (only when
  the value changed). `live-publish.guard.test.ts`: add `moveLocation` and
  `setMaxLocationDepth` to `publishes`. Web, in the codegen commit:
  `activitySentence.ts` `KEY_BY_ACTION.LOCATION_MOVED`, and the texts in `en.json` and
  `tw.json` (EN "{{actor}} moved {{location}} to {{to}}", "{{actor}} made {{location}} a top
  location"; TW 「{{actor}} 把 {{location}} 移到 {{to}}」, 「{{actor}} 把 {{location}} 改成最上層據點」;
  check against the other activity texts). Tests: `location-live-publish.resolver.test.ts`,
  an activity order test (the `recordActivity` call comes after the last write),
  `ActivityList.test.tsx`.
  Mutations: `recordActivity` before `moveSubtree` → the order test is red; publish inside
  the transaction callback → red; `setMaxLocationDepth` publishes when the value did not
  change → red.
- [x] **S1.9 Import and MCP.** `import.graphql`: optional `parentId` and the switch fields on
  the location input. `import.resolver.ts`: writes parents before children (sorts the input
  by level), refuses a cycle and a parent that is neither in the input nor in the household,
  refuses a tree deeper than the setting with a reason that names the tree (N12), gives a
  sub-location NO member row and a top location the importer as organizer (today's rule).
  Still starts with `requireCatalogRole(ctx, 'manager')`. MCP: `lib/mcp/documents.ts`
  `LOCATIONS` selects `parentId`; the `list_locations` tool adds `path`;
  `SERVER_INSTRUCTIONS` gets the line of design 5.3. Tests:
  `import-location.resolver.test.ts`, `readOnly.test.ts`, `server.test.ts` (spells out the
  new line), the `list_locations` tool test.
  Mutations: write children before parents → red (the fake models the foreign key); give a
  sub-location a member row → red; drop the depth check on import → red; drop the
  instructions line → red.
- [x] **S1.10 Cloud E2E: real SQL.** New `e2e/tests/location-tree-api.spec.ts` (add to
  `CLOUD_SPECS`), through `makeGql`:
  - create House › Go bag › Power, read the rows back: `topLocationId` is right on every row;
  - move Go bag to Car (a second top with a different member): the subtree's `topLocationId`
    changes, a House-only participant is refused at Power, a Car participant is allowed;
  - promote Power with its members; demote Car; delete House with "move up" and with
    "delete them too";
  - **the bulk deletes:** with a 3-level tree in place, `deleteAllLocations` passes,
    `clearAllData` (which runs `deleteHouseholdData`) passes, and the `/e2e/cleanup` call of
    the next test's `beforeEach` passes with no foreign key error (design, "What the plan
    must check"; risk R3);
  - a single delete of a parent that bypasses the resolver is not possible through the API,
    so the "single delete fails" case is a unit test with the fake (S1.3) plus one check in
    `verify-migration.ts` (a raw `DELETE` of a parent with a child raises `23503`).
  Also run: `e2e/tests/cloud-roles.spec.ts`, `location-people.spec.ts`,
  `location-scoped-writes.spec.ts`, `household-invites.spec.ts`,
  `household-activity-purges.spec.ts`, `purge-two-households.spec.ts`,
  `cleanup-endpoint.spec.ts`, `settings/import-export-cloud.spec.ts`,
  `settings/import-households.spec.ts`, `mcp-shopping-api.spec.ts` (it pins the
  `list_locations` answer: add `parentId: null` and `path`), and `settings/locations.spec.ts`
  in `local` and `cloud` (today's web still creates, renames and deletes a location).
- [x] **S1.11 Docs.** The households as-built doc
  (`docs/global/permissions/2026-12-06-households-as-built.md`): helpers read the top;
  `requireTopLocation`, `requireLocationInTree`; the guard test. Root `CLAUDE.md`
  *Authorization*: ONE line, "A role on a sub-location is the role on its top location
  (`Location.topLocationId`); only `lib/locationTree.ts` writes the tree." The MCP as-built
  doc: `list_locations`. `apps/server/prisma/CLAUDE.md` if it counts migrations. This plan:
  tick the tasks, add *As built (S1)*.
- Gate: focused (`pnpm gate`).

### As built (PR S1)

Built as planned, except:

| Plan said | As built |
|---|---|
| Tests for `packages/types/src/locationTree.ts` beside it | in `apps/server/src/lib/locationTreeRules.test.ts`: the package has no test runner |
| `promote` and `demote` helpers in `lib/locationTree.ts` | one `moveSubtree` (at most two statements); `moveLocation` writes and deletes the member rows |
| The activity sentence names the new parent | "{{actor}} moved {{location}}" for now: no web document may select `toName` before release R1 is live. W1a can use `fromName` and `toName` |
| `Household.maxLocationDepth` on every household answer | a field resolver (`ownership.resolver.ts`), so the household answers did not change |
| An import may move a stored location | an upsert never changes a stored row's `parentId`; only new rows get a parent |
| `locationIdsWithRole` as one nested query | one membership read plus one `Location` read of the trees, with the household filter on both |
| `reorderLocations` changes | none: it stores a personal order and already takes a flat list |
| `verify-migration.ts` seeds unchanged | its three `location.create` seeds now send `id` and `topLocationId`: they run after the last migration |

The households as-built doc has the role rules and the mutation table
(*Sub-locations: the tree and its roles*). The migration is
`20261227000000_add_location_tree`.

## PR S2 — views, targets and warnings, server (release R1)

Design 2.1 (preferences, switches), 4.3, 4.4, 4.7, 5.1. Server and `packages/types` only,
apart from the generated web types. No migration: S1 added every column (P4). If S2 finds
it needs one, follow order rule 4.

- [x] **S2.1 Shared warning rules.** `packages/types/src/quantity.ts`: `isExpiringSoon(
  dueDate, expirationThreshold, now)` with the same rule as `ItemCard.tsx` today, and
  `locationWarningCounts(stocks, items, switches, now)` → `{ expiring, notChecked, low }`
  (design 4.7 table: low = `getStockStatus` is `error`, exactly at the refill level is not
  counted). Test `packages/types/src/quantity.test.ts`.
  Mutations: count "at the refill level" as low → red; count a switch that is off → red;
  `isExpiringSoon` uses `<` where `ItemCard` uses `<=` → red.
- [x] **S2.2 Tree reads.** `itemStocks(locationId, includeSubLocations: Boolean)`: one
  `requireLocationRole` on `locationId` (it covers the tree), then the stock rows of
  `subtreeIds`. Each row keeps its own `locationId`. Absent = today's answer.
  Test `resolvers/itemStock-tree.resolver.test.ts` with the fixture of *Fixtures*: the
  parent's own rows only without the argument; parent + bags with it; never Car's rows.
  Mutations: read the whole household instead of the subtree → red (Car's rows appear);
  ignore the argument → red.
- [x] **S2.3 Checkout and cooking targets.** `CheckoutItemInput.locationId: ID` (optional;
  absent = the cart's location, as today) and the same optional field on
  `ConsumeRecipesItemInput`. Each given id goes through `requireLocationInTree` (same top
  as the cart's or the recipe run's location) inside the transaction, through `tx`. The
  stock write and its `InventoryLog` row go to that location; the `lastCheckedAt` rules
  stay as `lastCheckedWriters.guard.test.ts` pins them (update the guard's entries if a
  write moves).
  Tests: `checkout` and `consumeRecipes` resolver tests: a line with a bag id changes the
  bag's stock only; a Car id is refused with `LOCATION_NOT_IN_TREE` and writes nothing.
  `publishChange` sends `STOCK` and `LOG` for EVERY location that changed (one call, all
  kinds), so the bag's viewers get the event.
  Mutations: drop `requireLocationInTree` → red; write the stock to the cart's location
  even with a `locationId` → red; publish only the cart's location → red.
- [x] **S2.4 View preferences.** `setLocationViewPreference(locationId, includeSubLocations:
  Boolean, includeSubLocationWarnings: Boolean)`: any role at the location's top; writes
  the caller's `LocationPreference` row only; `null` resets to the default (N5).
  `Location.includeSubLocations: Boolean!` and `includeSubLocationWarnings: Boolean!` read
  the caller's row with the default applied. `live-publish.guard.test.ts`:
  `publishesNothing`. Tests: one person's choice does not change another's; the default
  is `true`/`true`.
  Mutations: write another person's row → red; default `false` → red.
- [x] **S2.5 The warning switches.** `UpdateLocationInput` gains optional `warnExpiring`,
  `warnNotChecked`, `notCheckedDays` (1 to 365, else `BAD_USER_INPUT`,
  `NOT_CHECKED_DAYS_INVALID`), `warnLowStock`; `organizer` of the top (Q64). An update that
  changes a switch publishes `LOCATION`. Mutations: a `viewer` can set a switch → red; 0
  days accepted → red.
- [x] **S2.6 `locationWarnings`.** New query `locationWarnings: [LocationWarning!]!`, one
  row per location the caller can see (`locationIdsWithRole`), with the OWN counts of the
  switches that are on (`locationWarningCounts`). One read of the stock rows and items of
  those locations. Test `resolvers/location-warnings.resolver.test.ts`: counts per switch;
  a switch off counts nothing; a bag's counts are not added to its parent (the web adds
  them, design 4.7); a location in a tree where the caller has no role is not listed.
  Mutations: add bag counts on the server → red; list every household location → red.
- [x] **S2.7 Docs.** Households as-built doc (the new query and preference fields); live
  updates as-built doc (`setLocationViewPreference` publishes nothing); this plan.
- E2E (cloud): extend `e2e/tests/location-tree-api.spec.ts`: `itemStocks` with
  `includeSubLocations`; checkout with a bag `locationId`; `consumeRecipes` with a bag
  line; `locationWarnings` after a stock write. Also `stock-checked-api.spec.ts`,
  `shared-cart.spec.ts`, `cooking.spec.ts`, `shopping.spec.ts`, `live-pantry.spec.ts` in
  `local` and `cloud` (today's web unchanged).
- Gate: focused (`pnpm gate`).

---

### As built (PR S2)

Built as planned, with no migration and no `CLIENT_API_LEVEL` change, except:

| Plan said | As built |
|---|---|
| S2.1 moves only `isExpiringSoon` into `packages/types` | the expiry date rule (`computeExpiryDate`, `inferExpirationMode`) moved too, to `packages/types/src/expiration.ts`; `apps/web/src/lib/expiration.ts` re-exports it. Without it the server could not find the expiry date of a "days from purchase" item. The web shows the same thing |
| `locationWarningCounts(stocks, items, switches, now)` | a fifth, optional argument: the newest purchase date per item, for "days from purchase" items. The server reads it with one `inventoryLog.groupBy` (the log fake gained that one shape) |
| Tests in `packages/types/src/quantity.test.ts` | in `apps/server/src/lib/locationWarnings.test.ts`: the package has no test runner (as in S1) |
| Refusal reason `NOT_CHECKED_DAYS_INVALID` | `NOT_CHECKED_DAYS_RANGE`, the reason the S1 import already uses for the same rule. One reason for the web to translate |
| (not said) which rows count | only rows active at the location (`isStockActive`). A non-consumable item counts whole packs for "Low" and never counts as expiring, as its card shows |
| S2.3 tests in the `checkout` and `consumeRecipes` resolver tests | new files `cart-checkout-tree.resolver.test.ts` and `recipe-consume-tree.resolver.test.ts`, with the tree fixture; the old files are unchanged and green |
| `setLocationViewPreference` returns (not said) | `Location!`, so the web cache gets the new values. An argument left out keeps the saved value; null resets it |

`locationWarnings` is not in `QUERIES_BY_KIND` yet: no web document uses it. W3 adds it.
Rules as built: the households as-built doc, *Sub-locations: views, targets and warnings*.

## PR W1a — the tree, web (release R2)

Design 2.2, 4.1, 4.2, 4.6 (list, entity switcher), 5.2 (local backups). Starts only after
T4 is merged and R1 is ACTIVE (order rules 6, 7).

- [x] **W1a.1 Types and documents.** `packages/types` `Location` gains `parentId?: string`
  and the four switch fields (optional). The web location documents select `parentId`,
  `topLocationId` (cloud), the switches and `Household.maxLocationDepth`. Grep the test
  files for untyped location mocks (root rule: an extra or missing key is not caught).
- [x] **W1a.2 Dexie.** The next free version (order rule 5) adds the `parentId` index to
  `locations`. The upgrade writes nothing; `on('populate')` needs no change (say why in the
  version comment and in `apps/web/src/db/CLAUDE.md`, one line; also the root `CLAUDE.md`
  Dexie pointer line). Test `db/upgradeV<n>.test.ts`: an old row reads as a top location;
  a fresh database opens with the index.
  Mutation: drop the index from the new version → the `where('parentId')` test is red.
- [x] **W1a.3 Local tree operations.** `db/operations.ts`: `createLocation(name, { parentId
  })`, `moveLocation(id, parentId)`, `deleteLocation(id, { withSubLocations })`, all inside
  one Dexie transaction, all using `canMoveTo` from `packages/types`. The local default
  "My Home" (`isDefault`) may hold sub-locations but cannot move inside another (N11), and
  still cannot be deleted. `deleteLocation` with sub-locations deletes the stock, logs,
  carts and notes of every deleted row (the existing cascade, run for each id). Local
  depth setting: `localStorage` (P3). Test `db/operations.test.ts` with the *Fixtures*
  tree. Mutations: allow "My Home" inside another → red; delete with "move up" deletes the
  children → red; the cascade runs only for the top id → the bag's notes stay → red.
- [x] **W1a.4 Hooks.** `useLocations` (both modes) answers the rows plus `tree` and
  `pathOf(id)`; new hooks `useMoveLocation`, `useSetMaxLocationDepth`, and `useCreateLocation`
  takes `parentId`. Cloud writes send `expectedGain` / `expectedLoss` (W1b fills them).
  Tests in `hooks/*.test.ts` for both modes.
- [x] **W1a.5 The tree in the switchers.** `components/shared/LocationSwitcher` (sidebar and
  mobile) and the location `EntitySwitcher`: a foldable, indented tree, folded by default,
  the branch with the active location open, fold states in `localStorage` per device; a
  search shows matches with indent and path. A new shared `components/shared/LocationTree`
  (rows, fold button with `aria-expanded`) if the two switchers and Settings › Locations can
  share it. Stories (flat, 3 levels, active row deep, search) and `.stories.test.tsx`.
  Mutations: fold the branch with the active row → red; a search result without its path
  → red.
- [x] **W1a.6 Settings › Locations list.** The same tree; drag reorders among the rows of
  one parent only (a drop on another parent's row is ignored). Route test.
  Mutation: allow a drop across parents → red.
- [x] **W1a.7 Backups.** Local and cloud export carry `parentId` and (W3 fills the UI, but
  the fields travel now) the switch fields; local import writes parents first and refuses
  a cycle or a too-deep tree with a message naming the tree (N12); an old file has no
  `parentId`, so every location is a top location. Cloud import sends `parentId`.
  Tests `lib/importData.test.ts`, `lib/exportData.test.ts`.
  Mutations: import children first → red; accept a too-deep tree → red.
- [x] **W1a.8 Words and design guide.** `en.json`, `tw.json` (TW: 據點 for location, 子據點
  for sub-location, N8; `locales.test.ts` stays green). *Patterns › Entity Switcher*: location rows
  as a tree. *Voice & Tone › Copy Guidelines*: the path form and when to use it.
  Code reference entries; `routes/settings/household/locations/CLAUDE.md` (one line and a
  link).
- E2E: `e2e/tests/location-switcher.spec.ts`, `location-sort.spec.ts`,
  `entity-switcher.spec.ts`, `settings/locations.spec.ts`,
  `settings/import-export-local.spec.ts`, `item-stock-pager.spec.ts` (the path as the page
  name), `a11y.spec.ts` (local) with a tree in the switcher; cloud for the files in the
  cloud list, plus `settings/import-export-cloud.spec.ts`. A new local spec
  `e2e/tests/sub-locations.spec.ts` (seed a tree, fold, open, search).
- Before and after screenshots at 390 px: the switcher, Settings › Locations.
- Gate: focused (`pnpm gate`).

## PR W1b — moves, delete, add inside, depth, a bag's People, web (release R2)

Design 2.4, 3.3, 4.6, 4.8.

- [x] **W1b.1 Move to… picker.** New component `components/location/MoveLocationPicker`: the
  tree with "No parent (top level)" first; the location itself and its subtree are not
  offered; a too-deep target, or one where the person is not an organizer, is disabled
  with its reason (*Patterns › Permissions*). Stories and story test.
  Mutations: offer the location's own child → red; hide a disabled row instead of showing
  it → red. *As built after the owner review of #732: the picker became the Info form's
  **Parent location** field (`ParentLocationField`); see "As built" below.*
- [x] **W1b.2 Move confirm.** New `components/location/MoveLocationConfirm`: shown only when
  access changes; "Gain access" and "Lose access" lists; promotion lists the people with
  role pickers, all kept by default. Sends the shown lists as `expectedGain` /
  `expectedLoss`; on `LOCATION_MOVE_CHANGED` it reloads the lists and says so. A pick with
  no access change moves at once (two taps, Q46). Stories, story test, `.test.tsx` for the
  `LOCATION_MOVE_CHANGED` phase (a module mock; a story cannot `vi.mock`).
  Mutations: move at once even when access changes → red; send empty expected lists → the
  hook test is red.
- [x] **W1b.3 Delete confirm.** The location delete dialog lists the sub-locations with
  "Move them up to {parent}" (default) and "Delete them too". A top location's children:
  "They keep the people of {name}" (N3). Test per option.
  Mutation: default to "Delete them too" → red.
- [x] **W1b.4 Add a location inside {name}.** A quick action on the location page; opens the
  existing create dialog with the parent set. Hidden for a non-organizer; disabled with the
  reason when the tree is at the depth limit. *As built after the owner review round 2 of
  #732: no quick action. The Add location dialog of Settings › Locations has a **Parent
  location** field instead, like a tag's parent.*
- [x] **W1b.5 The depth setting.** Settings › Locations: "Levels inside a location", 1 to 8,
  for an owner or manager; read only for others; a refused value names the deeper tree
  ("Go bag is 3 levels deep").
- [x] **W1b.6 A bag's People.** The location page People section on a sub-location: read only,
  "People come from {top location}", the top's people, a link to the top's page; no Add
  person, no Leave. Mutation: show Add person on a bag → red.
- [x] **W1b.7 Active location.** After a move that removes the person's access, the existing
  fallback picks another location and says so once (Q53, risk R9). Test: move the active
  bag to a top where the person has no role.
- [x] **W1b.8 Design guide and docs.** *Patterns › Permissions* (a bag's people read only;
  disabled Move targets); *Components › Dialog* (the move confirm). Code reference entries;
  locations `CLAUDE.md`.
- E2E: extend `e2e/tests/sub-locations.spec.ts` (local: add inside, move, delete with both
  options, "My Home" cannot move inside); new cloud spec
  `e2e/tests/sub-locations-cloud.spec.ts` (add to `CLOUD_SPECS`: a move between trees with
  the confirm, a second tab gets the `LOCATION` event, a bag's People read only, an axe
  scan of the move confirm with `checkDialogA11y`); `settings/locations.spec.ts`,
  `location-people.spec.ts`, `cloud-roles.spec.ts`, `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: the location page, the picker, the confirm, the
  delete dialog, a bag's People.
- Gate: focused (`pnpm gate`).

### As built (PR W1b)

Branch `feature/sub-locations-w1b-moves-web`. No server change, no Dexie version.

- **Owner additions in the same PR:** a search box in the location switcher (matches with
  their parents, `searchLocationTreeRows`); the delete confirm on the Info tab names the
  location and asks about the sub-locations; a refused cloud import names the too-deep
  location (`importTreeRefusal`, `settings.import.locationTreeTooDeepCloud`).
- **The location page** gets, in its Info form, **Parent location** (owner review of #732:
  "an input field … like how tags work"). The first version had a tree line ("Inside …"),
  a **Move to…** button with a picker dialog, and an **Add a location inside {name}**
  button; all three are gone. Owner review round 2: "allow user to change the location tree
  via parent location field only, like how tags work".
- **The Add location dialog** (Settings › Locations) gets the same **Parent location**
  field (`newLocationParents`), as the Add Tag dialog has a parent. "None (top location)" is
  the default. A location where one more level does not fit, or (cloud) a tree where the
  person is not an organizer of its top, is turned off with the reason. No other place
  creates a sub-location (the first-location gate has no other location).
- **Parent location** is a Select (`ParentLocationField`): "None (top location)", then the
  tree. A choice that cannot be picked stays, turned off, with its reason (the location
  itself or inside it, too deep, not an organizer of that tree). It is part of the form
  draft (dirty state, the unsaved-changes guard) and the top bar Save moves. Save first
  plans the move (a read). When access changes (cloud), Save opens the move confirm and
  writes nothing; Cancel keeps every draft. Then it writes in this order: the name and the
  description, then the move. A failed name write stops before the move. A refused move
  keeps the parent draft (the new name is already saved), so Save can try again. Who: the
  same people who may rename (organizer of the top in cloud; local: everyone). Local "My
  Home" shows the field turned off with the reason (N11).
- **A promotion with people always shows the confirm** (the role pickers, all kept by
  default). The plan read "shown only when access changes"; a promotion with all kept
  changes nothing, but the pickers are the only place to change the roles (Q47). With
  nobody at the old top it moves at once.
- **`LOCATION_MOVE_CHANGED`** plans again and shows the confirm with the new lists and a
  line that says so. If the new plan needs no confirm, a toast says so and nothing moves.
- **Local backups carry the depth setting** (`maxLocationDepth`): `clear` takes the file's
  value; `skip` and `replace` keep the higher one.
- **W1b.7 needed no code.** The existing fallback already handles a lost bag; a test pins
  it (`useActiveLocation.lostAccess.test.tsx`).
- **The `LOCATION_MOVE_CHANGED` phase is tested on the real route** with real Apollo
  (`$id/index.cloud.test.tsx`), not with a module mock as the plan said.
- **Known gap:** the server compares people with `peopleOfTop`, which does not leave out
  deleted accounts; `locationPeople` does. A deleted account with a role row could make
  every move between those trees answer `LOCATION_MOVE_CHANGED`. Needs a server fix.

## PR W2 — the total view, web (release R3)

Design 4.3, 4.4, 4.5.

- [x] **W2.1 The choice.** The settings menu of the Pantry, Shopping and Cooking toolbars:
  "Include sub-locations" / "{name} only" (TW 「包含子據點」/「只看 {name}」), and with the
  first, "Show warnings from sub-locations". Shown only on a location with sub-locations.
  Cloud: `setLocationViewPreference`; local: `localStorage` (P3). Default N5. Test in
  each toolbar's test file; `locales.test.ts` stays green.
  Mutation: show the choice on a location with no sub-locations → red.
- [x] **W2.2 Pantry lines.** One line per item with the total of every place in the tree and
  the bag names; status = the worst of its places; "stocked" = stocked anywhere in the
  tree for groups, filters and search (the filter pipeline in `routes/CLAUDE.md`).
  Tests with the *Fixtures* tree (parent 1, bag 3, Car 5: the total is 4, never 9).
  Mutations: total only the parent's own stock → red; best status instead of worst → red;
  include Car → red.
- [x] **W2.3 `QuickUpdateDialog` (N6).** One row per place: the location's own stock first,
  then each sub-location below it, each with its own amount and its path. A change in a
  row writes that place only. In one place only, the dialog works as today. The +/− on the
  line opens the dialog when the item is in more than one place. Update
  `QuickUpdateDialog.stories.tsx` (one place, three places) and its story test; route test.
  Mutations: write every row's change to the parent → red; show bag rows on the own view →
  red.
- [x] **W2.4 Shopping and checkout.** The list shows the needs of every place, each line
  naming its bag; the cart is the parent's (Q52). ~~Checkout sends `locationId` per line:
  the place with the item's target; when more than one place has a target, the checkout
  dialog asks (Q55).~~ Changed by the owner on 2026-12-28: checkout always writes to the
  cart's location (see *As built (PR W2b)*). Mutation: send a sub-location → red.
- [x] **W2.5 Cooking.** Uses what the tree holds; ~~takes from the parent's own stock first,
  then the place whose date comes first; the person may pick another place (N6)~~ the
  person ticks the places, taken in expiry order (owner, 2026-12-28; see *As built (PR
  W2b)*). Sends the per-line `locationId`. Mutations: put the parent first → red; ignore an
  unticked parent → red.
- [x] **W2.6 Notes.** The total view's notes panel shows the parent's own notes only (N7).
  Test: a bag note is not shown on the parent's total view. Mutation: show the subtree's
  notes → red.
- [x] **W2.7 Design guide and docs.** *Patterns › List Toolbars*: the choice in the settings
  menu. `routes/CLAUDE.md` (the total view in the filter pipeline, one line and a link);
  code reference entries.
- E2E: `e2e/tests/sub-locations.spec.ts` (local: the choice, a total, a QuickUpdate row
  change, checkout to a bag), `sub-locations-cloud.spec.ts` (cloud: the choice is per
  person, a second person sees the default), `shopping.spec.ts`, `cooking.spec.ts`,
  `shared-cart.spec.ts`, `quick-edit-stock-settings.spec.ts`, `live-pantry.spec.ts`,
  `location-not-stocked-here.spec.ts`, `notes.spec.ts`, `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: Pantry total view, the dialog with three rows,
  the toolbar menu, the checkout question.
- Gate: focused (`pnpm gate`).

### As built (PR W2)

Branch `feature/sub-locations-w2-total-view-web`. No server change, no Dexie version, no
`CLIENT_API_LEVEL` change. **Split at a task boundary:** this PR is the Pantry (W2.1, W2.2,
W2.3, W2.6, W2.7). W2.4 (Shopping and checkout) and W2.5 (Cooking) move to a new PR **W2b**
(row in *Status*), because the Pantry part alone is about 900 lines of code.

| Plan said | As built |
|---|---|
| W2.1 the choice in "the settings menu" of the Pantry, Shopping and Cooking toolbars | the Pantry has no settings menu (the list has no settings button; the detail views' settings button is a link). A new **Sub-locations** icon button (`ActiveSubLocationViewMenu`) in row 1, before Notes, on the four Pantry list and detail views. Shopping and Cooking get it in W2b, when the choice changes something there |
| W2.1 cloud reads the choice from `Location` | a separate query, `LocationViewPreferences`, run only on a location with sub-locations. Two more fields in `GetLocations` would have to be in every location mutation and in every test mock of it |
| W2.2 "status = the worst of its places" | yes, and with "Show warnings from sub-locations" off the colour and the expiry come from the location's own row only (design 4.3 table: bag warnings on lines follow the switch) |
| W2.2 "the bag names" | the line names every place, the location itself too ("In House, Go bag"), with the path below the location where a sub-location is deeper ("Go bag › Power") |
| W2.3 "one row per place, each with its own amount" | one button per place (its path, amount and bar); the picked place's fields show below. A pick seeds the fields from that place's row, so a draft for one place is never saved at another |
| W2.3 "the +/− on the line opens the dialog when the item is in more than one place" | the Pantry card has no +/−: its quick edit button already opens the dialog |
| W2.6 a mutation | no code: the notes panel already reads the active location only. The test pins it; there is no branch to mutate |

Known gaps: Select mode's "At {location}" fields write the active location's own rows, also
for a line whose stock is in a sub-location.

Fixed in the same PR after the owner's review: the total view first cost two cloud
`PantryData` requests (`useItems` kept the own view for the search tail), and a quick edit
save read the pantry twice (the place's own list and the total list). Now `useItems` asks
with the total view's variables and joins only the location's own rows: one request. A
save reads only the total list: one read. On the server, `itemStocks` with
`includeSubLocations` runs four SQL queries one after another (the role check, the
location's top, the tree's rows, the stock rows); the own view runs two. The middle two
could become one; no server change was made in W2.

### As built (PR W2b)

Branch `feature/sub-locations-w2b-shopping-cooking-web` (W2.4, W2.5). No server change, no
Dexie version, no `CLIENT_API_LEVEL` change. Still one cloud `PantryData` request per view.

| Plan said | As built |
|---|---|
| W2.4 "the list shows the needs of every place, each line naming its bag" | a cart has one row per item, so the cart lists one line per item: the Pantry's total line (the total, the places, the worst colour). The Shopping list's counts include the items of the tree |
| W2.4 "Checkout sends `locationId` per line: the place with the item's target" (Q55) | **changed by the owner (review of PR #749, 2026-12-28):** the new stock always goes to the cart's location, the root location the person shops for. No line sends `locationId`, the confirm asks nothing, and it says "New stock goes to {location}. You can move it to a sub-location later." People move stock to a sub-location by hand. Local `checkout` takes no place |
| W2.4, W2.5 "the choice on those two pages" (Status row) | the **Sub-locations** button in row 2 (the list filter row), after the search button, on the Pantry (moved from row 1 in this PR), a cart and Cooking. The Shopping page (the list of carts) has no button: it follows the choice |
| W2.5 "takes from the parent's own stock first, then the place whose date comes first; the person may pick another place" (N6) | **changed by the owner (same review):** the person ticks the places by hand. The places are in expiry order, and the parent has no fixed first place: a later date puts it later. A place with no date comes last, in tree order. All places that hold the item are ticked at first; one ticked place gives all of it; the parent can be unticked; the last ticked place cannot. The amount is SPLIT over the ticked places in that order (one item may become several cook lines; the server allows it). "The date" is the place's stored `dueDate` only: a "days from purchase" item has no date per place, so its places keep the tree order |
| (not said) the recipe card count | on the total view it says "{n} / {m} in {location} and its sub-locations" and "Not stocked in {location} or its sub-locations"; with "{name} only" today's text |
| (not said) the local writer | local `consumeRecipesBatch` takes a place per line and refuses a place in another tree (`LocationNotInTreeError`) before the first write, like the server's `LOCATION_NOT_IN_TREE` |
| (not said) where the question sits | a new component, `PlaceChoiceList`, in the cook confirm: one group of place checkboxes under each item name |

Known gap: the cook's expiry order uses only a stored `dueDate`. The owner is asked about the
"days from purchase" items.

## PR W3 — warnings, web (release R3)

Design 2.2 (local `lastCheckedAt`), 4.7, N9, N10, N14, N15.

- [x] **W3.1 Local `lastCheckedAt`.** Local stock writes set `lastCheckedAt` with the cloud
  rule M1 (a count sets it, a conversion does not). A web guard test like the server's
  `lastCheckedWriters.guard.test.ts` lists every local `itemStocks` write. Test in
  `db/operations.test.ts`. Mutation: a conversion sets it → red.
- [x] **W3.2 Mark as checked.** In the Pantry of a location whose "Not checked" switch is on
  (selected items, or all; design N10 names a bag, but a top location can have the switch too):
  `participant` or higher. Cloud: a new document for `markStockChecked`; local: a Dexie
  write. Test per mode. Mutation: a `viewer` sees the action → red.
- [x] **W3.3 The switches.** The location page: three switches and the "Not checked" days
  (default 180, 1 to 365) for an organizer, read only for others.
- [x] **W3.4 The `!` mark.** New component `components/location/LocationWarningMark`: a
  plain `!` in the warning colour token (never `TriangleAlert`, never a custom colour),
  with an accessible name and a tooltip that give the counts ("Needs attention: 2
  expiring, 1 not checked"); a tap does nothing new (N15). Shown in the switchers,
  Settings › Locations and the location page title. Counts: cloud `locationWarnings` plus
  the bag counts per the person's choice (only with "Include sub-locations" AND "Show
  warnings from sub-locations"); local computes the same from Dexie with
  `locationWarningCounts`. `LocationWarnings` in `QUERIES_BY_KIND` (`STOCK`, `CATALOG`)
  and its comment table. `ItemCard` moves to `isExpiringSoon`. Stories (none, one kind,
  all three) and story test.
  Mutations: add bag counts with "{name} only" → red; add them with the warnings switch
  off → red; drop `aria-label` → red; leave `LocationWarnings` out of `QUERIES_BY_KIND` →
  the live updates test is red.
- [x] **W3.5 Design guide and docs.** *Patterns › Entity Switcher*: **record the one
  exception** to "names only, no counts and no icons": the location `!` mark (N14), with
  why. Code reference entries.
- E2E: `e2e/tests/sub-locations.spec.ts` (local: turn a switch on, the `!` shows with its
  name, Mark as checked clears "not checked"), `sub-locations-cloud.spec.ts` (cloud: a
  stock write in a bag updates the parent's `!` in a second tab), `stock-checked-api.spec.ts`,
  `item-stock-input.spec.ts`, `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: the switcher with a `!`, the switches.
- Gate: focused (`pnpm gate`).

### As built (PR W3)

Branch `feature/sub-locations-w3-warnings`. Web only: no server change, no Dexie version, no
`CLIENT_API_LEVEL` change. Two new web documents, `LocationWarnings` and `MarkStockChecked`.

| Plan said | As built |
|---|---|
| W3.2 "selected items, or all" | **Mark as checked** is a button in the Select mode bar, before Edit. "All" is the select-all checkbox, then the button. It shows only for a person who may change stock at the active location, and only when a place on screen has "Not checked" on |
| W3.2 (not said) the total view | on the total view the picked items are marked at EVERY place on screen (the parent and its sub-locations), one `markStockChecked` per place |
| W3.4 "`ItemCard` moves to `isExpiringSoon`" | nothing to do: `ItemCard` already used `isExpiringSoon` from `@p1i/types` |
| W3.4 "drop `aria-label` → red" | it was NOT red at first: the `title` alone gives the mark an accessible name in jsdom. The story test now checks the `aria-label` attribute too |
| W3.4 "local computes the same from Dexie" | local reads with a Dexie `liveQuery`, so every local write shows at once. Local mode has no interchangeable groups, so a group never counts there |
| W3.4 "the location page title" | also the rows of the title switcher (`EntitySwitcher` got an `after` slot for location rows) |
| W3.1 (not said) | a new item counts as a stock check; Add from template does not (it passes `counted: false`) |

**Owner review of #763 (2026-12-30), round 2:**

| Owner asked | As built |
|---|---|
| the item card's warning icon instead of the plain `!` | `TriangleAlert`, 16 px, still the warning token; N14 updated in the design doc; spec in the design guide, *Components › Icons* |
| the Pantry pages: the warnings in the notes panel, no new top bar icon | a section after *About {location}* in the notes panel of the seven Pantry views (`useNotesPanel(…, { warnings: true })`) |
| the location page: an icon in the top bar that opens a warning panel | a button left of Save, only while the location has a warning; the overlay `NotesPanel` with only the warnings; the icon after the page title is gone. Design guide *Patterns › Notes*, *The warning panel* |
| the panel content | one section per warning that is on, item links, an item in a sub-location named by its place. A new cloud document `LocationWarningStock`; `stockWarningFlags` in `@p1i/types` judges each row as the counts do |

**Owner review of #763 (2026-12-30), round 3:**

| Owner asked | As built |
|---|---|
| a solid warning-colour dot, not the icon, on the switcher button and the notes button | `WarningDot` (10 px, `bg-status-warning-background`, top-right corner inside the button). The compact switcher shows it while `countsOf(active)` is set; the notes button while the panel's warnings section has items. Both names end in ", needs attention". The notes "new" dot moves to the top-left corner then |
| a rule in the design guide: a button with the dot shows the warning in more detail | *Components › Icons*, *The warning dot* (the rule, the dot or the icon, the look), linked from *Patterns › Notes* |

**Round 4:** the dot still covered the switcher's letter. Both dots (warning and "new note") are now centred ON the button's corner, half outside the button (`translate-x-1/2 -translate-y-1/2`), 10 px each.

**Round 5:** a new note and a warning share ONE dot, split in half (left "new", right warning). The notes button is an outline button, inverted only when a note shows; a warning alone does not invert it. The filled icon stays.

**Round 6:** the notes button keeps the OUTLINE icon when inverted (has a note): the same graphic in both states, drawn in the inverted colour, like the view toggle. The filled icon is gone from the button.

**Round 7:** the card note mark (`NoteMark`, on group cards and cart cards) uses the outline icon too. No place uses the filled note icon any more.

**Round 8:** in a top bar, inverted means "active" (the current view or an open panel). The notes button and the location page's warning button are inverted only while their panel is open. The note icon is lucide `StickyNote` with no note and `Sticker` with one or more, on the button and on `NoteMark`. Rules in the design guide: *List toolbars › Inverted means active* and *Notes*.

**Round 9:** both location switcher triggers (compact and sidebar) are outline while closed and inverted while the list is open. The filter dropdowns stay inverted while a filter is chosen: the owner counts a chosen filter as part of the current view. Both written in *List toolbars › Inverted means active*.

Known gaps:

- A low interchangeable group counts in the icon (cloud) but is not listed in the panel.
- The compact switcher button and the notes button say "needs attention" in their names,
  but not the counts. The counts are on the switcher rows and in the panel.
- In cloud `markStockChecked` also moves the row's `updatedAt` (Prisma `@updatedAt`); the local
  write keeps `updatedAt`.

## PR W4 — the T4 third choice, web (release R3)

Design 6. Starts after T4 is merged (order rule 7).

- [x] **W4.1 "Inside {location}".** The pack's "where" step gets the third choice; it shows
  only when the person may create a sub-location somewhere (cloud: organizer of a top
  location; local: always). The choice of the parent reuses `moveTargets`
  (`lib/locationMove.ts`) and `ParentLocationField` (W1b) with the same disabled rows. The run: `createLocation(name, description, parentId)`, then
  `addFromTemplate({ stockAt })` at the new location. A location made by a pack turns its
  three switches on and keeps 180 days (N9). Tests in the T4 files
  (`routes/settings/household/template.pack.test.tsx`, `lib/emergencyPack.test.ts`).
  Mutations: show the choice to a person who is organizer nowhere → red; leave the
  switches off on a pack location → red.
- [x] **W4.2 Docs.** The emergency packs design guide page (from T4): the third choice. The
  addendum's Q30 row: built. This plan; the design status line; `docs/INDEX.md` (✅ when
  R3 is merged).
- E2E: `e2e/tests/catalog-templates.spec.ts` (local and cloud where listed),
  `a11y.spec.ts` (local).
- Before and after screenshots at 390 px: the "where" step.
- Gate: focused (`pnpm gate`).

### As built (PR W4)

Branch `feature/sub-locations-w4-pack-inside-web`. Web only: no server change, no Dexie
version, no new web document (it reuses `CreateLocation` with `parentId`, and
`UpdateLocation` for the switches). What people see: design guide *Patterns › Emergency
Packs*, *A new sub-location* and *A location the pack makes shows its warnings*.

| Plan said | As built |
|---|---|
| the third choice "Inside {location}" | **no third choice** (owner review round 1 of #764). The new location's form has an optional **Parent location** field, "None (top location)" by default, for both packs. The home stockpile keeps its two choices; the go bag keeps none. The pack box and the preview name the parent: "Stocked at a new sub-location, Go bag, inside Car". (The first version of #764 had a third button, **A new sub-location**.) |
| the picker reuses `moveTargets` | `moveTargets` is for a location that exists (it needs its id). A new location uses `newLocationParents` (same file, added by W1b round 2 for the Add location dialog), with its "None (top location)" row |
| `createLocation(name, description, parentId)` | the pack sends no description, as T4 did |
| (not said) the switches on a pack location | they go on for EVERY location a pack creates, the T4 "A new location" choice too (N9). `createLocation` takes no switches, so the writers send them right after it (local `updateLocation`, cloud `UpdateLocation`). The plan keeps `warningsAt`, so a second Add after a failure sends them again and creates no second location. A location the pack only reuses keeps its own switches |
| (not said) the same name twice | with a parent, only a location with the same name inside that parent is reused |
| (not said) the TW texts | the pack texts said 地點 for location; they now say 據點, like the rest of the app |

---

## Traps (read before each PR)

- `topLocationId` is a copy. A writer that skips `lib/locationTree.ts` makes it wrong, and
  a wrong copy gives wrong access. Every tree test ends with `assertTreeConsistent`.
- `NoAction`, not `Restrict`: `Restrict` checks each row at once and breaks the one-statement
  bulk deletes. Only cloud E2E proves the real behaviour (S1.10).
- A self relation in Prisma needs a relation name on both sides (`"LocationParent"`,
  `"LocationTop"`). `prisma format` adds the back fields if they are missing; check the diff.
- The shared fakes must model the two self foreign keys, or a unit test passes a delete that
  Postgres refuses.
- `verify-migration.ts` seeds locations at older states of the schema (S1.1 trap).
- The role caches (`forgetRolesAroundEach`) already clear around every `Mutation` field. A
  test that calls two helpers in one context after a move must call `forgetLocationRoles`.
- The old web bundle sends a flat list to `reorderLocations` (design 7). Keep that path.
- A test of "the own view hides bag items" must first show a parent item (assert PRESENT),
  or the loading state passes it.
- S1, S2 and the VC server PRs regenerate `apps/web/src/generated/graphql.ts` and touch the
  locales. On a rebase conflict, take `develop`'s file and run `pnpm codegen` again.
- The Dexie version (order rule 5): check the last number on `origin/develop` on the day you
  write it, not the number in this plan.

## What the design got wrong or left out

| Design | Finding | What this plan does |
|---|---|---|
| 2.1 "The plan picks one" (id of a new top location) | — | P2: make the id first with `crypto.randomUUID()`; one `INSERT` |
| 2.2 "the plan reads `lib/viewPreference.ts` first" | local preferences live in `localStorage` (`viewPreference.ts`, `locationSort.ts`) | P3: local choices and fold states in `localStorage`; the local depth setting in `localStorage` and in the local backup |
| 4.7 "the item's existing expiry warning" | the rule is inline in `ItemCard.tsx`; the server cannot reuse it | S2.1 moves it to `packages/types` (`isExpiringSoon`) |
| 3.2 the guard test lists "reads" | there are also writes outside `authz.ts` (invite join, import, handover, first location) | the guard lists reads AND writes, each with a reason |
| 3.2 invites "when used" | not said whether making an invite that names a sub-location is refused | refuse when made, skip when used (S1.5) |
| 4.4 checkout and cooking write to a bag | not said how the server checks that the target is in the same tree | new `requireLocationInTree` in `authz.ts` (S1.4), reason `LOCATION_NOT_IN_TREE` |
| 5.4 R5 "check the web's fallback for an unknown action" | the fallback exists (`unknownAction`) | nothing to fix; S1 adds the text |
| 2.1 the switch fields in S2 | S1 adds every column, so S2 has no migration | P4: one migration for the feature (fewer clashes with the VC migrations) |
| 9 one W1 | about 2000 lines | split into W1a (display) and W1b (writes and dialogs) |
| 9 S2 "server `markStockChecked` reuse" | it exists and needs no change | nothing in S2; W3 adds the web document |
| 6 "The picker is the Move to… picker" (W4.1 says `moveTargets`) | `moveTargets` needs the id of a location that exists | W4 uses `newLocationParents`, the Add location dialog's list. And no third choice: a Parent field in the new location's form (owner review of #764) |
| N10 "a bag's Pantry gets Mark as checked" | a top location can have the "Not checked" switch too | Mark as checked shows on every location whose switch is on (W3.2) |
| 2.2 "v28 today; T4 may take one first" | T4 adds no Dexie version; VC4 adds one | order rule 5 |

## Owner decisions (ETBlue, 2026-12-25, review of PR #714)

The owner took the recommendation for each of the three plan questions. No question is open.

| # | Question | Decision |
|---|---|---|
| SQ1 | The server queue: VC1a → S1 → S2 → VC1b, or VC1b right after VC1a? | **VC1a → S1 → S2 → VC1b** (order rule 3). Release R1 holds VC1a, S1 and S2. VC1b may run beside the sub-locations web PRs (W1a to W4), never beside S1 or S2 |
| SQ2 | Two web releases (R2, then R3) or one? | **Two releases, R2 then R3.** They may join when W2 to W4 are ready within a few days of R2 |
| SQ3 | Should release R1 also run `pnpm gate:e2e:all:neon`? | **Yes.** R1 runs the full gate, `pnpm gate:e2e:all` and `pnpm gate:e2e:all:neon` |
