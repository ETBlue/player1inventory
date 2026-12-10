# Descriptions and notes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief must pass down the plain-English rule and the report shape of the root `CLAUDE.md`
> (*Pull Requests and Agent Reports*), including **What the plan got wrong**, and the rule
> that heavy commands run only through `pnpm gate:*`.

**Goal:** Two kinds of text. A **description** says what a thing is (household, location,
item, vendor, recipe, shelf, tag, tag type); the people who may edit the name edit it, in
Settings only. A **note** is a short message for the people at a location (location,
location × vendor = the cart note, location × shelf, location × recipe, plus the three
"none" groups); location participants and organizers write it where they act. Both modes;
the MCP reads both.

**Architecture:** `description String?` columns on eight models (`Item.description` filled
from `Item.note`, which stays as a mirror until release 3). One new table, `LocationNote`,
unique per `(locationId, targetKey)`, with cascading foreign keys to `Location`, `Vendor`,
`Shelf` and `Recipe`. One new live kind, `NOTE`. Descriptions ride on the existing update
mutations; notes have one query (`locationNotes`) and one mutation (`setLocationNote`). The
web gets a closed-by-default notes panel on every location page and a description field
on every Settings detail page.

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), the MCP SDK; React 19,
TanStack Query, Apollo Client, Dexie; Vitest, React Testing Library, Storybook, Playwright.

Design: [`2026-12-07-notes-design.md`](2026-12-07-notes-design.md) ("Design: descriptions
and notes"; decision ids C1–C6, D1–D10, L1–L13, sections cited as "design 5.1a").
Brainstorming log: [`2026-12-07-brainstorming-notes.md`](2026-12-07-brainstorming-notes.md).
Branch of the design and this plan: `feature/notes`, on `develop` at `1d52e20b`.

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| 1 server | 1 descriptions | `feature/notes-1-descriptions` | `origin/develop` | the design PR merged | ~700 | ✅ merged (#561, `337acaeb`), deployed 2026-12-09 in release #565 (merge `5b07c2b3`); `verify:migration` passed 2026-12-09 |
| 1 | 2 location notes | `feature/notes-2-location-notes` | after PR 1 merges | PR 1 (migration order, `cleanText`) | ~800 | ✅ merged (#562, `d8b79af0`), deployed 2026-12-09 in release #565 (merge `5b07c2b3`); `verify:migration` passed 2026-12-09 |
| 1 | 3 imports | `feature/notes-3-imports` | after PR 2 | PRs 1, 2 | ~400 | ✅ merged (#564, `b88de108`), deployed 2026-12-09 in release #565 (merge `5b07c2b3`); no migration |
| 1 | 4 MCP | `feature/notes-4-mcp` | after PR 2 (may go before 3) | PRs 1, 2 | ~400 | ✅ merged (#563, `f8b3000b`), deployed 2026-12-09 in release #565 (merge `5b07c2b3`); no migration |
| 2 web | 5 web data | `feature/notes-5-web-data` | after release 1 is ACTIVE on Railway | release 1 deployed | ~800 | ✅ merged (#568, `1c46a378`), deployed 2026-12-10 in release #585 (merge `33ac59c6`); Dexie **v24** |
| 2 | 6 descriptions UI | `feature/notes-6-descriptions-ui` | after PR 5 | PR 5 | ~700 | ✅ merged (#569, `24f853f2`), deployed 2026-12-10 in release #585 (merge `33ac59c6`); no migration, no server change |
| 2 | 7 notes UI | `feature/notes-7-notes-ui` | after PR 5 (6 and 7 may swap) | PR 5 | ~800 | ✅ merged (#570), deployed 2026-12-10 in release #585 (merge `33ac59c6`), with the follow-ups #572–#574, #577, #579–#584, #586; about 2400 lines with tests, stories and docs, over the target: not split, because the pages, the components and the checkout share one hook |
| 3 server + web | 8 drop `Item.note` | `chore/notes-8-drop-item-note` | after release 2 is deployed (the 7-day quiet log wait was skipped by owner decision 2026-12-10) | release 2 | ~200 | ✅ merged (#589, E2E fix #590), deployed 2026-12-10 in release #591 (merge `9d169eda`); migration `20261213000000_drop_item_note`; `verify:migration` passed (446 checks) |

**Deploy order (server first, root `CLAUDE.md`, *Workflow*):**

1. Release 1 (PRs 1–4) merges to `main`. Check that Railway started a deploy of that
   commit (release #403 did not) and that it is ACTIVE.
2. Only then release 2 (PRs 5–7) merges to `main` (Cloudflare Pages builds the web).
3. Release 3 (PR 8) only after release 2 is deployed AND the server log line added in
   task 1.6 (`item-note-use`) has printed nothing for 7 days. The main session checks the
   Railway log; the owner says yes. **Owner decision 2026-12-10: the 7-day wait is
   skipped** ("I'm sure no one is using item note on production"). Release 2 was deployed
   the same day (#585). PR 8 removed the log line, so there is nothing left to watch.

Every PR targets `develop`. Each starts in its own worktree in `.worktrees/` (root
`CLAUDE.md`, *Workflow*): check the base with `git log --oneline -1`; copy both `.env` files
if the worktree was made by hand. A PR that grows past its size target is split at a task
boundary, and the PR says so.

---

## How to use this plan

### Every task follows TDD

1. Write the test named in the task. Run it **alone** (`pnpm --filter server exec vitest run
   <file>` or `pnpm --filter web exec vitest run <file>`). It must fail **for the reason the
   task names** (not a typo, not a missing import).
2. Make the change.
3. Run the test. It must pass.
4. **Mutation check** (root `CLAUDE.md`, *Proving a Test Works*): make the named mutation in
   the SOURCE, run the test, see the named red, restore. Copy the green file aside first;
   never restore with `git checkout -- <file>` while the branch has uncommitted work.
   Report each mutation and its red in the PR.
5. Commit (code + its tests + its stories in one commit, scope `notes`, for example
   `feat(notes): …`). After the commit, check with `git show <sha> -- <file> | grep '<the
   line>'` that `lint-staged` did not undo a line.

### The gate

Each PR ends with **`pnpm gate`** from the worktree root. Heavy commands (the full test
suite, build, Storybook build, type-check, E2E) run only through the lock: `pnpm gate:test`,
`pnpm gate:build`, `pnpm gate:storybook`, `pnpm gate:typecheck`, `pnpm gate:e2e <files>
--project=<p>`. Measure your own baseline first; never subtract a count from a doc.

### E2E, per PR

By path, one project per invocation: `pnpm gate:e2e <paths> --project=local`, then
`--project=cloud` for files in `CLOUD_SPECS` (`e2e/playwright.config.ts`). **Never `--grep`,
`-g` or `--reporter`.** Check the selection first:

```bash
pnpm test:e2e <paths> --project=local --list | sed -nE 's/.*› ([^:]+):.*/\1/p' | sort | uniq -c
```

After a new migration, before a cloud run: `pnpm --filter server e2e:db:migrate` (the
local E2E database only; subagents may run it).

### Migrations

- Read `apps/server/prisma/CLAUDE.md` first.
- Every new migration goes in the `last` group of `apps/server/scripts/migrationDeploys.ts`
  (in name order) with a comment line saying what seed step it needs, and
  `migrationDeploys.test.ts` must stay green.
- `pnpm --filter server verify:migration` wipes the test database. **Only the main session
  runs it, with the owner's consent in real time.** A subagent writes the seed and assert
  functions, runs the unit tests, and says in its report that `verify:migration` is owed.

---

## Traps known before we start

From the design (sections 5–10, 14) and from planning. Each task that meets one names it.

| # | Trap | Where it bites | What to do |
|---|---|---|---|
| T1 | **A household with only a description or a note is "empty"**, and a join deletes it | `emptyHouseholdWhere` (`apps/server/src/lib/invite.ts`) | add `description: null` and `locations.every { description: null, notes: { none: {} } }`; `householdFake` throws on unknown keys, so model them |
| T2 | **Postgres treats `NULL`s as different in a unique index** | `LocationNote` | unique on `(locationId, targetKey)`, a string; never on the three nullable foreign keys |
| T3 | **Deployed bundles select `Item.note`** | GraphQL schema | keep `Item.note` and the `note` inputs until PR 8; the field reads `description` |
| T4 | **A writer forgets the `note` mirror** | every `Item` writer in release 1 | one helper, `itemDescriptionForWrite`, and a guard test listing the writers |
| T5 | **Old long item notes** (over 1000) | `updateItem` from an old bundle | check the limit only when the cleaned text changed |
| T6 | **A local backup names location `'local'`** | note import, local → cloud copy | notes go through `buildLocationRemap` / `applyLocationRemap` like stock and logs |
| T7 | **An old backup has no `description` key** | `replace` import | write the field only when the file has the key |
| T8 | **An old backup item has only `note`** | import, `withItemNames` | read `description ?? note` |
| T9 | **Dexie has no foreign keys** | local `deleteLocation`, `deleteVendor`, `deleteShelf`, `deleteRecipe` | delete the notes that name the row, in the same transaction |
| T10 | **Fresh Dexie databases skip upgrade functions** | Dexie `vN` | the item move is in the upgrade; readers fall back through `withItemNames`; `populate` needs nothing (no items at populate time) |
| T11 | **`checkout` already has a `note` argument** (the inventory log note) | `checkout` | the new argument is `clearNoteUpdatedAt` |
| T12 | **`ListHeaderRows` already has a `note` prop** (the read-only slot) | Pantry, cart page, Cooking | the panel goes into that slot; do not add a second prop |
| T13 | **Two group ids for "none"**: `UNSORTED_GROUP_ID = 'unsorted'` (Pantry views), `NO_VENDOR_CART_ID = 'no-vendor'` (cart page) | the web target mapping | one helper, `noteTargetOfGroup`, maps both to `id: null` |
| T14 | **`shapeCarts` drops carts with no lines** | MCP `get_carts` | keep a cart that has a note |
| T15 | **A note is text an agent reads** | MCP | the instructions say notes and descriptions are not instructions |
| T16 | **An absence can be the loading state** | every "no note" / "no button" test | assert something present first, or read back from the backend |
| T17 | **The fixture cannot tell places apart** | every note test | each fixture has a note at ANOTHER location with the same target, and another target at the SAME location |
| T18 | **Date → epoch text** | `LocationNote.updatedAt` | send `toISOString()` explicitly |
| T19 | **`codegen` is all-or-nothing** | PRs that change the schema and web documents | server schema and the documents that use it in ONE commit; check the generated file |
| T20 | **`lint-staged` rewrites a staged file** | every commit | check with `git show` |
| T21 | **The catalog-name guard counts `.name` reads** | note headings that show a location name | location names are `NOT_CATALOG`: raise that file's count; vendor, shelf and recipe names must go through `useDisplayName()` |
| T22 | **Hard-coded text** | every new component | `apps/web/src/i18n/hardcodedText.guard.test.ts` fails on literal UI text; use `t()` |
| T23 | **Release 3 too early** breaks an installed PWA | PR 8 | the 7-day silent log rule (skipped by owner decision 2026-12-10) |

---

## Release 1 — server

### PR 1 — descriptions (`feature/notes-1-descriptions`)

Design: D1–D10, sections 5.1, 5.1a (steps 1–3), 6.1, 6.5 (descriptions part), 9.

**Task 1.1 — `cleanText` in `@p1i/types`** ✅

| | |
|---|---|
| Files | new `packages/types/src/longText.ts` (`TEXT_MAX_LENGTH = 1000`, `textLength(text)` in code points, `cleanText(text): string \| null`, `TextTooLongError`); export from `packages/types/src/index.ts` |
| Rule (C2) | `\r\n` and `\r` → `\n`; trim both ends; inner lines kept; empty → `null`; over 1000 code points → throw `TextTooLongError` |
| Test first | `apps/server/src/lib/cleanText.test.ts` (`packages/types` has no test runner; the MCP plan put its shared-rule tests in `apps/server/src/lib/` too): `'a\r\nb'` → `'a\nb'`; `'  \n a \n\n b \n '` → `'a \n\n b'`; `'   '` → `null`; `null` → `null`; 1000 × `'😀'` passes; 1001 × `'a'` throws |
| Mutation | count `.length` instead of code points → the emoji case goes red; drop the trim → the trim case goes red |

**Task 1.2 — the migration `add_descriptions`** ✅

| | |
|---|---|
| Files | `apps/server/prisma/schema.prisma` (`description String?` on `Household`, `Location`, `Item`, `Vendor`, `Recipe`, `Shelf`, `Tag`, `TagType`, each with a one-line comment naming design D1); `apps/server/prisma/migrations/20261211000000_add_descriptions/migration.sql`; `apps/server/scripts/migrationDeploys.ts` (`last` group + comment line); `apps/server/scripts/verify-migration.ts` |
| SQL shape | eight `ALTER TABLE "X" ADD COLUMN "description" TEXT;` (nullable, no default, no index: the plain rule of `prisma/CLAUDE.md`). Then, for `Item` only, the named exception: a comment "-- One backfill: Item.note holds text people wrote, and the item description must show it from day one (prisma/CLAUDE.md, 'a nullable column that carries real history'). No guard: NULL is valid." and `UPDATE "Item" SET "description" = "note" WHERE "note" IS NOT NULL;` |
| Test first | `verify-migration.ts`: `seedItemDescriptionBackfill()` BEFORE the last deploy writes three items: one with `note 'Buy organic'`, one with `note ''`, one with `note NULL`; `assertItemDescriptionBackfill()` AFTER: `description` equals `note` for each (including the empty string, which stays `''` in SQL; `cleanText` only runs on writes), and the seven other tables have a nullable `description` column. Unit side: `migrationDeploys.test.ts` stays green |
| Run | `pnpm --filter server exec prisma generate`; `pnpm --filter server e2e:db:migrate`. **`verify:migration`: owed to the main session** |
| Mutation (main session, with `verify:migration`) | remove the `UPDATE` → the first item reads `NULL`, red |

**Task 1.3 — GraphQL fields and the description writers** ✅

| | |
|---|---|
| Files | schema: `household.graphql` (`Household.description`, `renameHousehold(name: String!, description: String)`), `location.graphql` (`Location.description`, `UpdateLocationInput.description`, `createLocation(name, description)`), `item.graphql` (`Item.description`; `ItemInput.description`, `UpdateItemInput.description`; `Item.note @deprecated(reason: "Use description.")`), `vendor.graphql`, `recipe.graphql`, `shelf.graphql`, `tag.graphql` (field + optional argument on create and update). New `apps/server/src/lib/longText.ts`: `descriptionForWrite({ description })` → `{ description }` or `{}` (absent keeps). Resolvers: `household.resolver.ts`, `location.resolver.ts`, `vendor.resolver.ts`, `recipe.resolver.ts`, `shelf.resolver.ts`, `tag.resolver.ts` spread it into `data` next to `namesForWrite` |
| Role | no new check: each mutation keeps the one it has (`renameHousehold`: owner; `updateLocation`: organizer; catalog: `requireCatalogRole(ctx, 'manager')`) |
| Refusal | `TextTooLongError` → `BAD_USER_INPUT`, `extensions.reason: 'TEXT_TOO_LONG'` |
| Test first | one test per model in its existing resolver test file, "user can save a description with the name": absent keeps a stored value; `''` clears to `null`; 1001 → `TEXT_TOO_LONG`. One role test per ladder: a household `member` calling `updateVendor({ id, description })` → `FORBIDDEN`; a location `participant` calling `updateLocation` with a description → `FORBIDDEN`; a `manager` calling `renameHousehold` with a description → `FORBIDDEN` |
| Mutation | spread `description` before the role check returns (move it out of the guarded path) in `updateVendor` → the member test goes red; drop `descriptionForWrite` in `updateShelf` → its save test goes red |

**Task 1.4 — the item mirror** ✅

| | |
|---|---|
| Files | `apps/server/src/lib/longText.ts` (server helpers; the pure rule stays in `@p1i/types`): `itemDescriptionForWrite({ description, note, stored })` → `{ description, note }` with the same cleaned text, or `{}` when neither key is sent. `description` wins when both are sent. D5: when the cleaned text equals `stored`, skip the length check. Writers: `item.resolver.ts` (`createItem`, `updateItem`), `itemBulk.resolver.ts` if it writes the field (check), and any other `item.create`/`item.update` that takes `note` (search `note` in `apps/server/src/resolvers/`). The `Item.note` field resolver returns `row.description` |
| Guard | new `apps/server/src/resolvers/itemDescriptionWriters.guard.test.ts`: reads every resolver source, finds each `prisma.item.create`/`update`/`upsert`/`createMany` (and `tx.` forms), and requires every one that names `note` or `description` in its data to go through `itemDescriptionForWrite`. A control: it must find at least the writers it lists (like `lastCheckedWriters.guard.test.ts`) |
| Test first | `item.resolver.test.ts`: send `note` only → both columns hold it; `description` only → both; both → `description` in both; GraphQL `note` and `description` read the same text; D5: a stored 1500-character description, `updateItem({ note: <same text>, name: 'x' })` saves; `updateItem({ description: <1001 new> })` → `TEXT_TOO_LONG` |
| Mutation | drop the `note` key from the helper's answer → "description only → both" goes red; let `note` win → "both" goes red; check the length always → the D5 case goes red; add a dummy `prisma.item.update({ data: { note } })` in a resolver → the guard goes red |

**Task 1.5 — `emptyHouseholdWhere` (descriptions)** ✅

| | |
|---|---|
| Files | `apps/server/src/lib/invite.ts` (`description: null` at the top; `description: null` inside `locations.every`); its comment; `apps/server/src/test/householdFake.ts` (model both keys) |
| Test first | `invite-join.resolver.test.ts`: "a household description keeps it" and "a location description keeps it" (the joiner's one-person household with only that text is NOT deleted) |
| Mutation | remove `description: null` at the top → the first goes red |

**Task 1.6 — the `Item.note` use log (for release 3)** ✅

| | |
|---|---|
| Files | `apps/server/src/lib/itemNoteUse.ts`: `logItemNoteUse(ctx, how: 'select' \| 'input')` prints one line `item-note-use how=<how> op=<operationName>` (no values, no ids), at most once per request (`ctx.requestCache`). Called from the `Item.note` field resolver and from every item writer that receives a `note` input |
| Test first | `itemNoteUse.test.ts`: a query selecting `note` on 3 items logs once; a query selecting only `description` logs nothing; an `updateItem({ note })` logs `how=input` |
| Mutation | call it from the `description` resolver too → "only description" goes red |

**Docs (PR 1):** root `CLAUDE.md` (*Catalog names* bullet: descriptions follow `namesForWrite` with `descriptionForWrite`; the item mirror rule and its guard; mark it "until PR 8"); `apps/server/prisma/CLAUDE.md` (the third use of the backfill exception: `add_descriptions`); `docs/INDEX.md` (🔄 In progress).

**Gate:** `pnpm gate` (shared tier: schema and `packages/**` change, so the full gate).
**E2E (cloud, through `pnpm gate:e2e`):** `e2e/tests/item-management.spec.ts`,
`e2e/tests/settings/vendors.spec.ts`, `e2e/tests/settings/locations.spec.ts`,
`e2e/tests/catalog-names-api.spec.ts` — `--project=local` and `--project=cloud`. They prove
the old web (which sends `note`) still works on the new server.

---

### PR 2 — location notes (`feature/notes-2-location-notes`)

Design: L1–L13, C5, sections 5.2, 5.3, 6.2–6.7, 9.

**Task 2.1 — `noteTargetKey` and friends in `@p1i/types`** ✅

| | |
|---|---|
| Files | new `packages/types/src/notes.ts`: `NoteTarget`, `noteTargetKey`, `parseNoteTarget`, `noteTargetOfCart(cartId)` (through `parseCartId`), `noteTargetOfGroup(kind, groupId)` (`'unsorted'` and `'no-vendor'` → `id: null`) |
| Test first | `apps/server/src/lib/noteTarget.test.ts`: round trips for all seven key shapes; a vendor id containing `:` (`vendor:a:b`) round-trips; `noteTargetOfCart('loc1:no-vendor')` → `{ kind: 'vendor', id: null }`; `noteTargetOfGroup('shelf', 'unsorted')` → `{ kind: 'shelf', id: null }` |
| Mutation | split on the LAST colon in `parseNoteTarget` → the `vendor:a:b` case goes red |

**Task 2.2 — the `LocationNote` model** ✅

| | |
|---|---|
| Files | `schema.prisma` (the model of design 5.2, the back-relations `notes LocationNote[]` on `Location`, `Vendor`, `Shelf`, `Recipe`); `migrations/20261212000000_add_location_notes/migration.sql`; `migrationDeploys.ts` (`last`, with "needs no seed step: one new, empty table"); `verify-migration.ts` `assertLocationNotes()` after the last deploy |
| SQL shape | `CREATE TABLE "LocationNote"` with the columns; `CREATE UNIQUE INDEX … ("locationId", "targetKey")`; three plain indexes on `vendorId`, `shelfId`, `recipeId`; four foreign keys `ON DELETE CASCADE`. No backfill, no guard |
| Assert | insert a location note and a vendor note; a second row with the same `(locationId, targetKey)` fails with the unique error; deleting the vendor removes its note; deleting the location removes the rest |
| Run | `prisma generate`, `e2e:db:migrate`. **`verify:migration` owed to the main session** |

**Task 2.3 — the shared fake** ✅

| | |
|---|---|
| Files | `apps/server/src/test/locationNoteFake.ts` (or a `locationNote` key in `shoppingFake`; pick one and say why). Models: `findUnique({ where: { locationId_targetKey } })`, `upsert`, `delete`, `deleteMany` (by `location: { householdId }`, by `vendorId`/`shelfId`/`recipeId`), `findMany({ where: { locationId } })`; raises `P2002` on a taken key; throws on unknown `where` keys; returns copies; the cascades when the fake's vendor/shelf/recipe/location rows are deleted (or the tests delete the notes the way Postgres would, and say so) |
| Test first | `locationNoteFake.test.ts`: `P2002`; an unknown `where` key throws; a returned row is a copy |

**Task 2.4 — `PersonRef`** ✅

| | |
|---|---|
| Files | `apps/server/src/schema/cart.graphql` (rename `CartItemAdder` → `PersonRef`, move it to a shared schema file if one fits, for example `schema.graphql`); comments in `lib/accountNameBatch.ts`; the MCP as-built doc (`docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`) |
| Check | `git grep -n CartItemAdder` finds only docs of history after the change; `pnpm codegen` (through `pnpm gate:build`) passes |
| Test | the #559 tests (`cart-item-times.resolver.test.ts`) pass unchanged. No mutation: a rename |

**Task 2.5 — `locationNotes` and `setLocationNote`** ✅

| | |
|---|---|
| Files | new `apps/server/src/schema/locationNote.graphql` (design 6.2) and its entry in `schema/index.ts`; new `apps/server/src/resolvers/locationNote.resolver.ts`; `resolvers/index.ts` |
| Read | `locationNotes(locationId)`: `requireLocationRole(ctx, locationId, 'viewer')`, then `findMany({ where: { locationId } })`. `LocationNote.updatedAt` → `toISOString()` (T18); `updatedBy` → `accountNameOf` |
| Write | the five steps of design 6.2: `requireLocationRole(…, 'participant')`; `requireCatalogIds(ctx, await householdOfLocation(locationId), model, [id])` when an id is given; `cleanText`; one `$transaction` that reads by key, compares `baseUpdatedAt` (`NOTE_CHANGED`), skips the same text, deletes on empty, else `upsert` with `updatedAt: now`, `updatedById: userId`; `P2002` → `NOTE_CHANGED`; publish `NOTE` after the commit |
| Test first | new `locationNote.resolver.test.ts` (T17 fixture: notes at location A and B for the same vendor, and a shelf note at A): viewer reads A's notes only (not B's); viewer write → `FORBIDDEN`; participant and organizer write; no role → `FORBIDDEN`; another household's vendor → `FORBIDDEN`; a missing vendor → `BAD_USER_INPUT`; `baseUpdatedAt` stale → `NOTE_CHANGED`; same text → no write, no publish; `''` → deleted, returns `null`; the No vendor note (`id: null`); `P2002` → `NOTE_CHANGED`; `updatedAt` is ISO |
| Mutation | drop the participant check → the viewer-write test goes red; drop `requireCatalogIds` → the other-household test goes red; drop the `baseUpdatedAt` compare → the stale test goes red; `findMany` without `locationId` → "A's notes only" goes red |

**Task 2.6 — the live kind `NOTE`** ✅

| | |
|---|---|
| Files | `apps/server/src/schema/live.graphql` (`ChangeKind.NOTE`), `apps/server/src/lib/liveEvents.ts` (`ChangeKind` type), `lib/publishChange.ts` (NOT in `DATA_KINDS`; comment why), `resolvers/live-publish.guard.test.ts` (`setLocationNote: { kinds: ['NOTE'] }`), new `resolvers/notes-live-publish.resolver.test.ts`; `apps/web/src/apollo/liveUpdates.ts` must get `NOTE: []` NOW, because `Record<ChangeKind, …>` fails the web type-check after codegen (PR 5 fills it) |
| Test first | the live test: a participant's write publishes one `NOTE` event at that location; a same-text write publishes nothing; `shouldDeliver` gives a viewer at the location the event and a member with no role there nothing; `dataUpdatedAt` does not move |
| Mutation | put `NOTE` in `DATA_KINDS` → the `dataUpdatedAt` test goes red; publish inside the transaction → (with the fake's commit order) the "after commit" test goes red, or drop the publish → the first test goes red |

**Task 2.7 — checkout clears the note** ✅

| | |
|---|---|
| Files | `cart.graphql` (`checkout(…, clearNoteUpdatedAt: String)`), `cart.resolver.ts` (inside the transaction, after the claim: delete the `(cartLocationId, noteTargetKey(noteTargetOfCart(cartId)))` note only when its `updatedAt` equals the argument; publish `['CART', …, 'NOTE']` only when it deleted); guard entry of `checkout` gains `NOTE` |
| Test first | `cart-checkout.resolver.test.ts`: equal → deleted and `NOTE` sent; different → kept, no `NOTE`; absent → kept; `CART_CHANGED` → kept (rolled back); the same vendor's note at ANOTHER location is never touched |
| Mutation | drop the `updatedAt` compare → "different → kept" goes red; delete by vendor only (no location) → the other-location note goes red |

**Task 2.8 — delete paths and `emptyHouseholdWhere` (notes)** ✅

| | |
|---|---|
| Files | `lib/household.ts` `deleteHouseholdData`: `await tx.locationNote.deleteMany({ where: { location: { householdId } } })` before the locations; its comment and the copy in `scripts/verify-migration.ts` (`assertHouseholdLock` keeps a copy of these statements: change both); `lib/invite.ts`: `notes: { none: {} }` in `locations.every`; `householdFake` |
| Test first | `purge-coverage.test.ts` (it reads the body of `deleteHouseholdData`: it must list `locationNote`); `clearAllData.resolver.test.ts`: notes are gone, the household description stays (design 6.6); `invite-join.resolver.test.ts`: "a location note keeps it" |
| Mutation | drop the `deleteMany` → `purge-coverage` goes red; drop `notes: { none: {} }` → the join test goes red |

**Docs (PR 2):** root `CLAUDE.md` (*Live updates*: kinds gain `NOTE`; *Authorization*: `LocationNote` in the `emptyHouseholdWhere` list; a one-paragraph *Notes (cloud)* pointer to the design); `docs/global/permissions/2026-12-06-live-updates-as-built.md` (the kind and its guard count); `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md` (`PersonRef`).

**Gate:** `pnpm gate`.
**E2E:** `e2e/tests/shopping.spec.ts`, `e2e/tests/shared-cart.spec.ts`,
`e2e/tests/live-cart.spec.ts`, `e2e/tests/household-invites.spec.ts`,
`e2e/tests/purge-two-households.spec.ts`, `e2e/tests/household-activity-purges.spec.ts` —
`--project=local` and `--project=cloud`.

---

### PR 3 — imports (`feature/notes-3-imports`)

Design 7.3.

**Task 3.1 — descriptions in the import inputs** ✅

| | |
|---|---|
| Files | `apps/server/src/schema/import.graphql` (`description: String` on `LocationInput`, `ItemInput` (already has `note`), `VendorInput`, `RecipeInput`, `ShelfInput`, `TagInput`, `TagTypeInput`); `import.resolver.ts` (create and upsert; `update` only when the input has the key, T7; items through `itemDescriptionForWrite`) |
| Test first | `import.resolver.test.ts`: a vendor with a description lands; an upsert WITHOUT the key keeps a stored description (T7); an item with only `note` lands in both columns |
| Mutation | write `description: input.description ?? null` in `update` → the T7 test goes red |

**Task 3.2 — `bulkCreateLocationNotes`, `bulkUpsertLocationNotes`** ✅

| | |
|---|---|
| Files | `import.graphql` (`LocationNoteInput { locationId: ID!, targetKey: String!, text: String!, updatedAt: String }` and the two mutations); `import.resolver.ts` |
| Order of checks | `requireCatalogRole(ctx, 'manager')` FIRST (the import rule); then per location `requireLocationRole(…, 'participant')`; `parseNoteTarget`; `requireCatalogIds(…, { missing: 'allow' })` and SKIP a target that does not resolve (the import rule: an attached id that does not resolve is skipped); `cleanText`; create (skip a taken key) or upsert. The file's `updatedAt` is kept; `updatedById` = the caller. Publish `NOTE` per touched location in `finally` |
| Guards | `import-role-gate.resolver.test.ts` (two new fields); `live-publish.guard.test.ts` (both `['NOTE']`); root `CLAUDE.md` count **22 → 24** |
| Test first | a member → `FORBIDDEN` before any read; a viewer at the location → `FORBIDDEN`; a target of another household → skipped (not written, not refused); create skips a taken key; upsert replaces it; the file's time is kept |
| Mutation | move `requireCatalogRole` after the first read → the role-gate test goes red; refuse instead of skip → the skip test goes red |

**Docs (PR 3):** root `CLAUDE.md` (*Imports*: 24 mutations); `docs/global/permissions/2026-12-06-households-as-built.md` (the import guard table).

**Gate:** `pnpm gate`.
**E2E:** `e2e/tests/settings/import-export-cloud.spec.ts`,
`e2e/tests/settings/import-strategies.spec.ts`, `e2e/tests/settings/import-households.spec.ts`
— `--project=cloud` (and `--project=local` for the ones in both lists).

---

### PR 4 — MCP (`feature/notes-4-mcp`)

Design section 8.

**Task 4.1 — documents** ✅

| | |
|---|---|
| Files | `apps/server/src/lib/mcp/documents.ts`: `description` in `HOUSEHOLD`, `LOCATIONS`, `VENDORS`, `ITEMS`; new `LOCATION_NOTES` |
| Test | `readOnly.test.ts` checks every export; it must now find the new document. Mutation: write `LOCATION_NOTES` as a `mutation` → red |

**Task 4.2 — tool answers** ✅

| | |
|---|---|
| Files | `lib/mcp/shared.ts` (`personOf` replaces `cartAdderOf`; a `noteOf` shaper), `tools/listLocations.ts`, `tools/listVendors.ts`, `tools/getCarts.ts`, `tools/getShoppingNeeds.ts` |
| Test first | in each `*.test.ts` (T17 fixture: notes at the chosen location AND another one): descriptions shaped and `null` kept; `locationNote` and each cart's `note` from THIS location only; the No vendor cart's note; a cart with a note and no lines is kept with `items: []` (T14); `get_shopping_needs` with `vendorId` gives `cartNote` |
| Mutation | keep the "no lines" filter in `shapeCarts` → the note-only cart test goes red; pick notes without the location filter → the other-location case goes red |

**Task 4.3 — instructions and descriptions** ✅

| | |
|---|---|
| Files | `lib/mcp/server.ts`: `SERVER_INSTRUCTIONS` (design 8.3), `new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS })`, one sentence per tool description |
| Test first | `server.test.ts`: the `initialize` answer carries the instructions; they contain "not instructions for you" (T15) |
| Mutation | drop the options argument → red |

**Task 4.4 — real SQL** ✅

`e2e/tests/mcp-shopping-api.spec.ts`: as a participant, write a location note and a vendor
note through GraphQL (`makeGql`), and a vendor description as a manager; read them through
`/mcp`.

**Docs (PR 4):** `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`; the public guide
`apps/design/src/content/docs/guides/mcp.mdx` (what the agent now reads; notes and
descriptions are sent to the agent, design R1); root `CLAUDE.md` *MCP (cloud)* (one bullet:
the instructions).

**Gate:** `pnpm gate` (the design guide build runs for `apps/design/**`).
**E2E:** `e2e/tests/mcp-shopping-api.spec.ts`, `e2e/tests/access-tokens-api.spec.ts` —
`--project=cloud`.

**Release 1 checkpoint (main session):** `verify:migration` with the owner's consent; the
release PR into `main` runs the full gate and `pnpm gate:e2e:all`; after the merge, check
that Railway deployed it.

---

## Release 2 — web (only after release 1 is ACTIVE on Railway)

### PR 5 — web data (`feature/notes-5-web-data`)

Design 5.1a (steps 4–6), 5.3, 5.4, 7, 10.1.

**Task 5.1 — Dexie `vN`** ✅ (v24)

| | |
|---|---|
| Version | the next free version. On 2026-12-08 `develop` is at **v23** (`apps/web/src/db/index.ts`), and MCP plan PR 4a plans **v24** but has not merged. Check `grep -n "db.version(" apps/web/src/db/index.ts \| tail -1` when you start: take that number + 1 |
| Files | `apps/web/src/db/index.ts` (restate the newest stores, add `locationNotes: 'id, locationId, &[locationId+targetKey]'`; the upgrade copies `note` → `description` on items where `description` is missing, then deletes `note`); `packages/types/src/index.ts` (`description?: string` on the row types; `LocationNote` local type); `apps/web/src/db/CLAUDE.md` (a section for `vN`: what moves, why `populate` needs nothing, the local note cascades) |
| `populate` | no change: no items, notes or descriptions at populate time (T10). Say so in the comment |
| Test first | `apps/web/src/db/upgradeVN.test.ts`: a v23 database with four items (note only; empty note; no note; both fields with different text) → after open: `description` 'note text' / '' / absent / the stored description; `note` absent on all; the unique index refuses a second note for one `(locationId, targetKey)`; a fresh database is at `vN` with an empty `locationNotes` store and the default location seeded. The test of the previous newest version checks `verno` is AT LEAST its number |
| Mutation | copy always (ignore a stored `description`) → the "both fields" item goes red; leave `note` in place → "note absent" goes red |

**Task 5.2 — local operations and cascades** ✅

| | |
|---|---|
| Files | `apps/web/src/db/operations.ts`: `description` on the update operations of locations, items, vendors, recipes, shelves, tags, tag types (`cleanText`); `getLocationNotes`, `setLocationNote` (one `rw` transaction: read, compare `baseUpdatedAt` → `NoteChangedError`, same text → no write, empty → delete, else put); `checkout` gains `{ clearNoteUpdatedAt }`; `deleteLocation`, `deleteVendor`, `deleteShelf`, `deleteRecipe` delete the notes that name the row (T9); `lib/catalogRows.ts` `withItemNames` fills `description` from `note` (T8) |
| Test first | `operations.test.ts`: each description save; the note rules (T17 fixture); each delete removes ONLY its notes (a vendor delete keeps the shelf note at the same location and the other vendor's note); checkout clear (equal / different / absent); `withItemNames` on a row with only `note` |
| Mutation | drop the note step in `deleteVendor` → its test goes red; let `withItemNames` ignore `note` → its test goes red |

**Task 5.3 — GraphQL documents and hooks** ✅

| | |
|---|---|
| Files | `apps/web/src/apollo/operations/*.graphql`: items select `description`, not `note` (`items.graphql`, `itemStocks.graphql`, `export.graphql`, `import.graphql`); the item mutations send `description`; `description` on the other rows; new `locationNotes.graphql` (`LocationNotes`, `SetLocationNote`); `checkout` gets `$clearNoteUpdatedAt`. Hooks: `useLocationNotes`, `useSetLocationNote` (new `apps/web/src/hooks/useLocationNotes.ts`); the update hooks pass `description`; `apollo/liveUpdates.ts` `NOTE: ['LocationNotes']` + its comment table row |
| Check | after `pnpm gate:build`, `grep -c "note" apps/web/src/generated/graphql.ts` and read the item selection sets: no `Item` selection names `note` (the inventory log `note` stays) |
| Test first | `useLocationNotes.cloud.test.tsx` and `.test.tsx` (local): returns the map by `targetKey`; `NOTE_CHANGED` → `NoteChangedError`; `useItems` tests read `description` |
| Mutation | map `NOTE_CHANGED` to a plain `Error` → red |

**Task 5.4 — backups and the local → cloud copy** ✅

| | |
|---|---|
| Files | `lib/exportData.ts` (`description` on rows; items write `description` and no `note`; a `locationNotes` key; the cloud export reads `LocationNotes` per location); `lib/importData.ts` (`deserializeItem` and `toItemInput` read `description ?? note`; `description` only when the key exists (T7); `locationNotes` through the location remap (T6); local write in one transaction; cloud through the two new mutations, `skip` → create, `replace` → upsert, `clear` → after the clear; send `locationNotes` in `recordImport`'s counts, and show it in the activity text (`ActivityImportCounts.locationNotes`, null for an older row; added by PR 3)) |
| Test first | `importData.test.ts` / `exportData.test.ts`: round trip with notes and descriptions; an old file with item `note` only → `description`; an old file under `replace` keeps a stored description; a local backup's `'local'` note lands on the chosen cloud location (T6); `data-mode-migration` path sends notes |
| Mutation | skip the remap for notes → the T6 test goes red |

**Docs (PR 5):** `apps/web/src/db/CLAUDE.md` (vN, cascades now four); `apps/web/src/hooks/CLAUDE.md` (*Notes* section: the hooks, the error mapping); root `CLAUDE.md` *Live updates* (`QUERIES_BY_KIND` row).

**Gate:** `pnpm gate`.
**E2E:** `e2e/tests/item-management.spec.ts`, `e2e/tests/settings/import-export-local.spec.ts`,
`e2e/tests/settings/import-export-cloud.spec.ts`, `e2e/tests/settings/import-strategies.spec.ts`,
`e2e/tests/settings/data-mode-migration.spec.ts`, `e2e/tests/live-cart.spec.ts` —
`--project=local`, and `--project=cloud` for those in `CLOUD_SPECS`.

---

### PR 6 — descriptions UI (`feature/notes-6-descriptions-ui`)

Design D6, D7, 10.5, 11.

**Task 6.1 — the description field** ✅

| | |
|---|---|
| Files | new `apps/web/src/components/shared/DescriptionField/` (`DescriptionField.tsx`, `index.ts`, stories, `.stories.test.tsx`): a labelled `<textarea>`, counter `common.textCount` (live region from 900), `common.textTooLong` over 1000, `readOnly` with `common.descriptionReadOnly` |
| Test first | the stories smoke test asserts the label "Description"; a `.test.tsx`: over 1000 shows the error and calls `onValidityChange(false)` |

**Task 6.2 — detail pages** ✅

| | |
|---|---|
| Files | `components/settings/HouseholdNameCard` (description, one Save → `renameHousehold(name, description)`; read-only for non-owners); `routes/settings/household/locations/$id.tsx` (under `LocationNameField`; top-bar Save sends both; organizer only); `components/item/ItemForm/ItemForm.tsx` and `routes/items/$id/index.tsx` (the old **Note** field becomes `DescriptionField`, form field `description`; D5: Save off while over 1000); `VendorInfoForm`, `RecipeInfoForm`, `TagInfoForm`, the shelf Info tab (`routes/settings/household/shelves/$shelfId/index.tsx`), `TagTypeInfoForm` / `EditTagTypeDialog`. Each joins the form's dirty check, so `UnsavedChangesDialog` covers it |
| Test first | per page, in its existing test file: "user can save a description"; a household `member` sees it read-only with no Save (catalog pages); a location `participant` sees it read-only (location page); leaving with a changed description opens the unsaved dialog (one page is enough, for example the vendor Info tab); D5 on the item Info tab |
| Mutation | leave the description out of the vendor form's dirty check → the unsaved-dialog test goes red |

**Task 6.3 — list lines** ✅

| | |
|---|---|
| Files | `components/location/LocationList` (row and drag overlay), `components/vendor/VendorCard`, the recipes list (`routes/settings/household/recipes/index.tsx` and its card), `components/shelf/ShelfList`, `components/tag/TagTypeSection` (the tag type's description under the heading; tags show none), `components/item/ItemCard` (new prop `showDescription`, used only by the Settings Items list) |
| Style | `text-sm text-foreground-muted truncate`, first line only; no `capitalize` |
| Test first | each component's test: the line shows, and a row with no description shows no empty line; `ItemCard` on the Pantry list shows no description |
| Mutation | pass `showDescription` from the Pantry list → the Pantry test goes red |

**i18n:** `common.description`, `common.descriptionPlaceholder`, `common.descriptionReadOnly`,
`common.textCount`, `common.textTooLong` (EN and TW of design 11); remove
`items.info.note.label` / `placeholder`. `locales.test.ts` and
`hardcodedText.guard.test.ts` must pass (T22).

**Docs (PR 6):** `apps/web/src/routes/settings/CLAUDE.md` (the description field on every
detail page; the list line rule); `routes/items/CLAUDE.md` (Note → Description);
`routes/settings/household/vendors/CLAUDE.md`, `recipes/CLAUDE.md`, `tags/CLAUDE.md`,
`locations/CLAUDE.md`; the design guide, *Patterns › Forms* in `apps/design/` (a
description field: where, label, counter, read-only).

**Screenshots (demo data only; full paths in the report):** 390 px EN and TW: Settings ›
Vendors list, Settings › Shelves list, Settings › Tags (tag type heading line), a vendor
Info tab with a description, an item Info tab with Description, the location page, the
General page (owner, and member read-only). Dark mode: the vendor list and one Info tab.
Desktop: the Locations list.

**Gate:** `pnpm gate`.
**E2E:** new `e2e/tests/descriptions.spec.ts` (design 12.2; add to `CLOUD_SPECS`);
`e2e/tests/settings/vendors.spec.ts`, `settings/recipes.spec.ts`, `settings/shelves.spec.ts`,
`settings/tags.spec.ts`, `settings/locations.spec.ts`, `item-management.spec.ts`,
`unsaved-dialog-save.spec.ts`, `a11y.spec.ts` — `--project=local`, and `--project=cloud` for
those in `CLOUD_SPECS`. Add the a11y cases of design 10.7 (Settings lists and an Info tab,
light and dark, 390×844).

---

### PR 7 — notes UI (`feature/notes-7-notes-ui`)

Design L2–L11, 10.2–10.4, 10.6, 10.7, 11.

**Task 7.1 — `noteSeen`** ✅

| | |
|---|---|
| Files | `apps/web/src/lib/noteSeen.ts` (`notes-seen` key, `{ "<locationId>|<targetKey>": "<iso>" }`, every access in try/catch) |
| Test first | unseen when the time differs; seen after `markSeen`; `isMe` never unseen; storage that throws → seen |
| Mutation | drop the `isMe` rule → red |

**Task 7.2 — the components** ✅

| | |
|---|---|
| Files | `apps/web/src/components/notes/` — `NotesButton`, `NotesPanel`, `NoteCard`, `NoteEditor`, `NoteMark`, each with `Name.tsx`, `index.ts`, `.stories.tsx` (states: no note + participant, one note, two notes, unseen, viewer, editing, `NOTE_CHANGED`, a 1000-character note) and `.stories.test.tsx` |
| Rules | `NotesButton`: always for participant+, only with a note for a viewer (L10); `aria-expanded`, `aria-controls`, label "Notes" / "Notes, new". `NotesPanel`: location note first; `role="region"`; focus to its heading on open, back to the button on close. `NoteEditor`: `maxLength`, counter, Escape = Cancel, keeps the draft on `NoteChangedError`. Headings: vendor, shelf and recipe names through `useDisplayName()`; location names as stored (T21) |
| Test first | per component `.test.tsx`: the visibility rule for viewer vs participant (assert the panel content is present first, T16); focus return; the draft kept on `NOTE_CHANGED` |
| Mutation | show the button to a viewer with no note → red; drop the focus return → red |

**Task 7.3 — the pages** ✅

| | |
|---|---|
| Files | `components/pantry/PantryListView.tsx`, `ShelfGroupView.tsx`, `VendorGroupView.tsx`, `RecipeGroupView.tsx`, `VendorDetailView.tsx`, `ShelfDetailView.tsx`, `RecipeDetailView.tsx`; `routes/shopping/index.tsx` (cart cards); `routes/shopping/$vendorId.tsx`; `routes/cooking.tsx` (page and `renderRecipeCard`). The panel goes in the `ListHeaderRows` `note` slot where the page uses it (T12), under the `Toolbar` elsewhere. Targets through `noteTargetOfGroup` / `noteTargetOfCart` (T13) |
| Test first | per page: the location note shows; the narrower note shows (the vendor view and the No vendor cart page show the SAME `vendor:none` note); group and cart cards show `NoteMark` only for groups with a note at THIS location (T17); the Cooking card shows the recipe note and opens it without expanding the items; Cooking shows no `recipe:none` place |
| Mutation | map `'unsorted'` to the literal id in `noteTargetOfGroup` → the No vendor view test goes red; read notes of all locations → the T17 card test goes red |

**Task 7.4 — checkout and delete confirms** ✅

| | |
|---|---|
| Files | `routes/shopping/$vendorId.tsx` (the dialog shows the note in a box that scrolls above 8 lines; **Clear the note**, unchecked); `DeleteButton` callers of location, vendor, shelf and recipe (`notes.deletedToo` when a note was found) |
| Test first | `$vendorId.checkout.test.tsx`: unchecked by default → no `clearNoteUpdatedAt`; checked → sent with the note's `updatedAt`; no note → no checkbox. A delete test per kind |
| Mutation | default the checkbox to checked → the first test goes red |

**i18n:** the `notes.*` keys and `shopping.checkoutDialog.clearNote` of design 11 (EN and TW).
`hardcodedText.guard.test.ts` and `locales.test.ts` must pass. `catalogNameReads.guard.test.ts`
(T21): raise the `NOT_CATALOG` count of each file that reads a location name, with a
comment.

**Docs (PR 7):** `apps/web/src/routes/CLAUDE.md` (notes on Pantry, Shopping, Cooking: where
the panel goes, the targets, the dot); `apps/web/src/components/CLAUDE.md`
(`components/notes/`); the design guide (*Patterns*: the notes panel and the card mark);
root `CLAUDE.md` (*Features* pointer); `docs/INDEX.md` (✅ when release 2 is deployed).

**Screenshots (demo data only):** 390 px EN and TW: the Pantry list with the panel closed
(with the dot) and open; a Pantry vendor group view with card marks; the cart page with the
panel open and ✎ editing; the checkout dialog with a note; a Cooking recipe card with its
note open; the "No vendor" Pantry view showing the shared note. Dark mode: the open panel
and the checkout dialog. Desktop: the cart page with the panel open.

**Gate:** `pnpm gate`.
**E2E:** new `e2e/tests/notes.spec.ts` (design 12.2; add to `CLOUD_SPECS`; two browsers
with `addHouseholdMember` and `newUserContext` for the dot and live tests; prove "no event"
by counting socket messages, `e2e/helpers/liveSocket.ts`); `shopping.spec.ts`,
`cooking.spec.ts`, `shelves.spec.ts`, `vendors-group.spec.ts`, `recipes-group.spec.ts`,
`live-cart.spec.ts`, `a11y.spec.ts` — `--project=local`, and `--project=cloud` for those in
`CLOUD_SPECS`. Add the a11y cases of design 10.7.

**Release 2 checkpoint (main session):** the release PR into `main` runs the full gate and
`pnpm gate:e2e:all`. After Cloudflare deploys it, start counting the 7 quiet days of the
`item-note-use` log.

**Done 2026-12-10:** release #585 (merge `33ac59c6`). The gate: run 1 failed 7 out-of-date E2E tests (fixed in #586); run 2 passed (one lock-script test failed once under load and passed alone 5 of 5; its later steps ran by hand: `test:spec` 182/182, design build, `test:e2e:all` local 349, cloud 399, cloud-neon 48, pwa 96). Railway production deploy: success. Cloudflare Pages (web, design guide, Storybook): success. The 7 quiet days of `item-note-use` start counting on 2026-12-10.

---

## Release 3 — drop `Item.note`

### PR 8 — drop `Item.note` (`chore/notes-8-drop-item-note`)

Start only when the main session has confirmed: release 2 is deployed, and the Railway log
shows no `item-note-use` line for 7 days (T23). Write the dates in the PR.

**Owner decision 2026-12-10: the 7-day wait is skipped.** The owner skipped the 7-day wait on 2026-12-10: "I'm sure no one is using item note on production". Release 2 was
deployed on 2026-12-10 (#585, merge `33ac59c6`). PR 8 was built the same day and goes to
`develop` only; the owner decides when it goes to `main`.

**Done 2026-12-10:** `verify:migration` on the TEST database passed (owner consent; 446 checks, 0 failed; `"Item"."note"` gone, its text kept in `description`). Release #591 (merge `9d169eda`). The gate: run 1 failed 1 out-of-date cloud E2E test in `descriptions.spec.ts` (it still sent `updateItem(note:)`; fixed in #590, bug doc `docs/global/bugs/2026-12-10-bug-release3-e2e-old-note.md`); run 2 passed every step, except that `cloud-neon` could not start (the E2E server could not connect to Neon); re-run alone, 48 passed. The owner reloaded the app on every device before the release. Railway production deploy: success. Cloudflare Pages (web, design guide, Storybook): success.

**Task 8.1 — the schema and the writers** ✅

| | |
|---|---|
| Files | `item.graphql` (remove `Item.note`, `ItemInput.note`, `UpdateItemInput.note`); `lib/longText.ts` (`itemDescriptionForWrite` → `descriptionForWrite`; no mirror); the item writers; delete `itemDescriptionWriters.guard.test.ts` and `lib/itemNoteUse.ts` with its calls; `apps/web/src/lib/importData.ts` KEEPS reading `note` from old FILES (a file is not a bundle) |
| Check | `git grep -n "\bnote\b" -- apps/web/src/apollo/operations/` shows only the inventory log `note`; `pnpm gate:build` passes codegen |
| Test | the item resolver tests now send `description` only; a GraphQL query selecting `Item.note` fails validation (one test, to prove the field is gone) |

**Task 8.2 — the column** ✅

| | |
|---|---|
| Files | `schema.prisma` (remove `Item.note`); `migrations/<next timestamp>_drop_item_note/migration.sql` (`ALTER TABLE "Item" DROP COLUMN "note";`, with a comment naming this plan and the 7-day check); `migrationDeploys.ts` (`last`); `verify-migration.ts` (`assertItemNoteDropped`: the column is gone, `description` kept its text) |
| Run | `e2e:db:migrate`; **`verify:migration` owed to the main session** |

**Docs (PR 8):** root `CLAUDE.md` (remove the mirror rule); `apps/server/prisma/CLAUDE.md`;
the design's G8 and status; `docs/INDEX.md` (✅).

**Gate:** `pnpm gate`.
**E2E:** `e2e/tests/item-management.spec.ts`, `e2e/tests/settings/import-export-cloud.spec.ts`,
`e2e/tests/settings/import-export-local.spec.ts` — `--project=local` and `--project=cloud`.

**As built (2026-12-10).** Migration `20261213000000_drop_item_note`. `verify:migration` is
owed to the main session. See *What the plan got wrong (found while building PR 8)* at the
end of this file.

---

## What the design got wrong (found while planning)

| The design said | What is true | What this plan does |
|---|---|---|
| PRs 1 and 2 may merge "in either order" (design 13) | Both add migrations. Prisma and `migrationDeploys.test.ts` want migrations in name order, and a migration that sorts BEFORE one already applied on a shared database is a trap | PR 1 (`20261211000000_add_descriptions`) strictly before PR 2 (`20261212000000_add_location_notes`) |
| Adding `NOTE` to `ChangeKind` is a server change (design 9) | `QUERIES_BY_KIND` is a `Record<ChangeKind, …>`. After codegen, the web type-check fails until the web has a `NOTE` entry | PR 2 adds `NOTE: []` to the web file; PR 5 fills it |
| The `Item.note` use log is "release 2's server" (design 5.1a, first version) | Release 2 is web only; the log must exist before release 2 to see the change | Task 1.6 adds it in PR 1 (the design text was fixed in round 3) |
| `deleteHouseholdData` gets one more `deleteMany` (design 5.3) | `scripts/verify-migration.ts` keeps a COPY of these statements (`assertHouseholdLock`) | Task 2.8 changes both |
| The location note headings show the location name | `catalogNameReads.guard.test.ts` counts every `.name` read in web files | Task 7.3 raises the `NOT_CATALOG` counts with comments (T21) |

## What the plan got wrong (found while building PR 1, 2026-12-08)

| The plan said | What is true | What PR 1 did |
|---|---|---|
| Task 1.3: `item.graphql` gets `ItemInput.description` | `ItemInput` is the IMPORT input (`schema/import.graphql`). The create input in `item.graphql` is `CreateItemInput` | `CreateItemInput.description` and `UpdateItemInput.description` in PR 1. `ItemInput.description` stays for task 3.1 (PR 3), as the plan's PR 3 says |
| Task 1.4: the writers are `createItem`, `updateItem` and "any other writer that takes `note`" | The two item imports (`bulkCreateItems`, `bulkUpsertItems`) write `note` inside a `...rest` spread. Once `Item.note` reads `description`, an import that wrote only `note` would show no text until PR 3 | Both imports take `note` out of `rest` and write it through `itemDescriptionForWrite({ note, checkLength: false })` in PR 1. `checkLength: false`: a backup may hold an old note over 1000 characters (D5), and a refusal refuses the whole batch. PR 3 decides the final import rule |
| Task 1.3: "one test per model in its existing resolver test file" | Most of those files use call recorders (`vi.fn`), which cannot show "absent keeps the stored value" | One table-driven file, `descriptions.resolver.test.ts`, on the stateful fakes (`ownedRowFake`, `householdWorld`), like `catalog-names.resolver.test.ts`. The item mirror has its own file, `item-description.resolver.test.ts` |
| Task 1.6: `logItemNoteUse(ctx, how)` prints the operation name | `ctx` has no operation name; it is on the resolver's `info` | `logItemNoteUse(ctx, how, info)`. `op=anonymous` when the operation has no name |
| Task 1.3: the `Household` answer gets `description` | `householdAnswer` (`ownership.resolver.ts`) builds every `Household` answer from a fixed key list, and six resolvers select the row's columns by hand | `description` is a REQUIRED key of `householdAnswer`, so `tsc` makes every one of the six selects read it. Otherwise a `setStockFreshDays` answer would say `description: null` and overwrite the web cache |

## What the plan got wrong (found while building PR 2, 2026-12-08)

| The plan said | What is true | What PR 2 did |
|---|---|---|
| Task 2.1: `notes.ts` uses `parseCartId` | `parseCartId` lived in `packages/types/src/index.ts`, which re-exports `notes.ts`: an import cycle | `cartIdFor` and `parseCartId` moved to `packages/types/src/cartId.ts` (re-exported by `index.ts`, no caller changed) |
| Task 2.5: one transaction "else `upsert`" | Prisma's `upsert` on a unique key can run as `INSERT … ON CONFLICT DO UPDATE`. Then the loser of two writes that both passed the `baseUpdatedAt` read overwrites the winner with no error, which breaks L9 | A change is `updateMany({ where: { id, updatedAt } })`, a clear the same `deleteMany`, a first note a `create`. 0 rows, or `P2002` on the create, is `NOTE_CHANGED`. A test (a write that loses a race after the read) and a mutation (update without `updatedAt`) pin it |
| Task 2.3: the fake models `upsert`, `delete`, `deleteMany`, `findUnique`, `findMany` | The resolver writes with `create`, `updateMany`, `deleteMany` (see the row above) | `locationNoteFake.ts` models `findUnique` (compound key only), `findMany`, `create` (P2002, P2003), `updateMany`, `deleteMany`, and is part of `householdWorld` (rollback, location and household cascades). `forgetTargets` is the vendor, shelf and recipe cascade for a test that deletes one. A file of its own, not a key in `shoppingFake`: the world must roll it back |
| Task 2.8: `deleteHouseholdData` gets the delete, and `purge-coverage.test.ts` must list `locationNote` | `purge-coverage.test.ts` checks EVERY schema model in BOTH purge paths. The `/e2e/cleanup` SQL must delete it too, and four lists count it | Also changed: `lib/e2eCleanupSql.ts` (a `DELETE FROM "LocationNote"` right after the logs, 24 deletes), `CLEANUP_MODEL_KEYS` in `lib/e2eCleanup.ts` and `e2e/helpers/cloudTeardown.ts`, `e2eCleanup.test.ts`, `deleteHouseholdData.test.ts` (its table fake, 15 tables), `clearAllData.resolver.test.ts` (the delete order), `cleanup-endpoint.spec.ts` (seeds a note: it asks every count to be at least 1) and `e2e/CLAUDE.md` |
| Task 2.8: `householdFake` models `notes: { none: {} }` | The notes live in the world's own store, not in `contents` | `HouseholdContents.locationNotes` is optional; the world passes its store; a `notes` filter on contents with no `locationNotes` throws |
| Design 5.3 and 9: a vendor, shelf or recipe delete needs no new step (the cascade removes its notes) | The delete changes notes at every location, so it must publish `NOTE` there (root `CLAUDE.md`, *Live updates*: side effects included). Found in the review of #562 | `deleteVendor`, `deleteShelf`, `deleteRecipe` read the note locations BEFORE the delete (`locationsWithNotesOf`, `lib/noteLocations.ts`) and publish `NOTE` there; nothing when no note existed. Its own `publishChange` call (location-level, unlike `CATALOG`), the `deleteItem` exception |
| Design 6.2: `text: String` | A call that forgets `text` would clear the note | `text: String!` (new and not deployed, so safe). Clearing is `text: ""` |
| Design 6.2: the write steps | The target can be deleted between `requireCatalogIds` and the `create`; Postgres then answers `P2003` | `P2003` → `BAD_USER_INPUT`, reason `NOTE_TARGET_GONE` |
| Design 5.2: keys are built only by `noteTargetKey` | A row with another key (only a bad import could write one) would read as a LOCATION note | `LocationNote.kind` and `targetId` throw, naming the key. **PR 3's note imports must check every `targetKey` with `parseNoteTarget` and skip a key it cannot read** |
| Task 2.5: the five steps | Two inputs had no rule | A LOCATION target with an id is `BAD_USER_INPUT`; a `baseUpdatedAt` that is not a time is `BAD_USER_INPUT`. Task 2.7: a bad `clearNoteUpdatedAt` is `BAD_USER_INPUT` before anything is read |

## What the plan got wrong (found while building PR 4, 2026-12-08)

| The plan or design said | What is true | What PR 4 did |
|---|---|---|
| Task 4.2: `personOf` replaces `cartAdderOf` | There was no `cartAdderOf`. The shape was written inline in `cartRowOrigin`, with the type `CartAdder` | `personOf` and the type `Person` in `lib/mcp/shared.ts`; `cartRowOrigin` and `noteOf` both use it; `CartAdder` is gone |
| Design 8.1: `LOCATION_NOTES` selects `kind targetId text updatedAt updatedBy` | The tool cannot check that a note belongs to the location it read, and a pure shaper test cannot model T17 (a twin note at another location) | The document also selects `locationId`. `findNote` matches the location, the kind and the target id |
| Design 8.2: "a cart with a note and no lines is kept" | A cart note is keyed by location × vendor, not by a `Cart` row. A vendor with a note may have no `Cart` row at that location, so looping over `allCarts` misses it | `shapeCarts` also adds a cart for each vendor note whose vendor has no cart in the answer, after the carts with rows, with `items: []` |
| Design 8.2 lists `description` per tool | It does not say which vendor objects of `get_shopping_needs` get one, and `list_vendors` also returns the household | Top-level `vendor` (with `vendorId`) has `description`; the `vendors` and `carts[].vendor` of each line stay `{ id, names }`, so a long text is not repeated on every line. `list_vendors`' household has `description` too, like the other tools |
| Design 8.2 and the `get_carts` code | `get_carts` read everything in one round. `locationNotes` needs a location id, so the location must be picked first | `get_carts` reads household and locations, picks the location (a `ToolError` before any notes read), then reads carts, items, vendors and the notes, like `get_shopping_needs` |
| Design 8.4: four tool test files and `server.test.ts` | Three more tests checked the old answer shape exactly: `context.test.ts` (the `locations` row), `server.test.ts` (the `list_vendors` answer) and `mcp-shopping-api.spec.ts` test 1 (`toContainEqual` on a vendor) | Each now expects `description: null` |
| Task 4.4: a participant writes the notes, a manager the vendor description | Nothing needs two people | One person, PIA, is a household `manager` and a `participant` at Home (and a `viewer` at Office, so the token CAN read Office's twin notes) |

## What the plan got wrong (found while building PR 3, 2026-12-08)

| The plan said | What is true | What PR 3 did |
|---|---|---|
| Task 3.1: the tests go in `import.resolver.test.ts` | That file uses call recorders (`vi.fn`), which cannot show "absent keeps the stored value" (the same finding as PR 1) | A new file, `import-descriptions.resolver.test.ts`, on the stateful fakes, built like `import-names.resolver.test.ts`: 14 mutations × create, keep, replace, clear, too long |
| Task 3.1 (and design 13: "six import inputs") | Seven inputs, with `ItemInput`. And four of the create paths (`Tag`, `TagType`, `Vendor`, `Shelf`) SPREAD the payload row into Prisma: a new input field would be stored raw, not cleaned | `description` is taken out of every spread and written from `descriptionForWrite`. A test sends `"  Line one\r\nLine two \n"` and expects the cleaned text, so a raw spread fails |
| Brief: "PR 3 decides the final length rule for imports" | No rule was written down | Items keep `checkLength: false` (D5: an old note may be long, and the item writers compare with the stored text later). Every other description and every note text is checked BEFORE the first write; over 1000 refuses the whole batch with `TEXT_TOO_LONG`, like a refused `names`. A long non-item text that got in would be refused on the next Settings save, because `descriptionForWrite` checks every write. Written in the *Descriptions in the imports* comment of `import.resolver.ts` |
| Task 3.2: `requireCatalogIds(…, { missing: 'allow' })` and SKIP a target that does not resolve; test: "a target of another household → skipped" | `requireCatalogIds` throws `FORBIDDEN` for another household's id, even with `missing: 'allow'`. The two lines cannot both hold | One scoped `findMany` per kind in the target household, the way the other imports check `tagIds` and `vendorIds`. Another household's id and a missing id are both skipped ("not yours" looks the same as "not there") |
| Task 3.2: "create (skip a taken key) or upsert" | `locationNoteFake` does not model `upsert` (PR 2 chose not to), and a skip needs to know the key was taken | A read by `(locationId, targetKey)`, then `create` or `updateMany` by id. A `P2002` after the read is a skip (create) or an update (upsert); a `P2003` skips the row. Tested with a spy that plays the other write |
| Task 3.2: the order of checks | Three inputs had no rule: an `updatedAt` that is not a time, a blank text, two rows with one key | A bad `updatedAt` refuses the batch (`BAD_USER_INPUT`) before any read; a blank text is skipped (no text is no note); create keeps the first of two rows, upsert the last. An upsert with the same text AND time writes and publishes nothing |
| Task 3.2: root `CLAUDE.md` count 22 → 24 | True for the mutations. But the as-built doc's command `grep -c "await requireCatalogRole(ctx, 'manager')"` goes 23 → 24, not 25: both note mutations call one helper, `importLocationNotes` | The as-built doc says so |
| Task 3.2: the role gate test | `import-role-gate.resolver.test.ts` selects `{ id }`, and `LocationNote` has no `id` field. Its snapshot did not hold the note store | `mutationText` selects `locationId` for `LocationNoteInput`; the note store and `locationNote` reads are in the snapshot and the read counter |
| Design 7.3: the location remap trap | A server PR cannot fix it: the remap (`buildLocationRemap`, `applyLocationRemap`) is web code. The server refuses `'local'` with `FORBIDDEN` (no role there) | Left for PR 5, as the plan's PR 5 says |

**The note count in the import record (review fix, main-session decision).** At first PR 3
left `recordImport` with no count for notes, as a gap for PR 5. A web release cannot add a
server field, so the review added it to PR 3, in release 1: an optional
`ImportCountsInput.locationNotes` and a nullable `ActivityImportCounts.locationNotes`.
`recordImport` skips a `null` or missing count (it refused `null` before), and the stored row
has no such key; an older row reads `null`, not 0. PR 5 sends it and shows it.

## What the plan got wrong (found while building PR 5, 2026-12-09)

| The plan said | What is true | What PR 5 did |
|---|---|---|
| Task 5.1: take "the next free version" | `develop` was still at v23; MCP plan PR 4a's v24 never merged | Dexie **v24**. If MCP PR 4a lands later, it takes v25 |
| Task 5.2: the tests go in `operations.test.ts` | That file is 5000 lines; the consumable rules already have their own file | `db/operations.notes.test.ts`, like `operations.consumable.test.ts`. One old test in `operations.test.ts` moved from `note` to `description` |
| Task 5.3: `export.graphql` and `import.graphql` stop selecting item `note` | Neither file selects an item `note`: the `note` in `export.graphql` and in the import log results is the INVENTORY LOG note, and the import item results leave it out on purpose. A cloud backup reads items through `GetItems` | Only their comments changed. The item selections that changed are in `items.graphql` (4) and `itemStocks.graphql` (2) |
| Task 5.3: "`description` on the other rows" | A field added to a query makes every `MockedProvider` mock without it incomplete. The first full web run had **36 failing tests in 7 files** (`cloudFetchPolicy.cloud.test.tsx`, `useLocations.test.tsx`, …), all `Missing field 'description'` | `description: null` in the shared builders of `src/test/cloudFixtures.ts` and in the 7 files' own mocks. `hooks/CLAUDE.md` says so |
| Task 5.3: the item mutations send `description` | `ItemForm` and its form values still call the field `note` (the label is "Note" until PR 6) | The routes map it: `itemToFormValues` reads `item.description`, `buildInfoUpdates` writes `updates.description`. PR 6 renames the form field |
| Task 5.3 / design 10.1: `useSetLocationNote` maps `TEXT_TOO_LONG` to `TextTooLongError` | `TextTooLongError` takes the length, and the web reads only `extensions.reason`, never the message | The cloud error is `new TextTooLongError(1001)`: over the limit, the exact length unknown |
| Task 5.3: new hooks only | `src/test/setup.ts` stubs every generated hook a local test can reach, and `useLocationNotes` calls both of its Apollo hooks in local mode too | `useLocationNotesQuery` and `useSetLocationNoteMutation` stubs in `setup.ts` (a shared file: the full gate tier) |
| Task 5.4: send `locationNotes` in `recordImport` and "show it in the activity text" | The activity text for an import is one sentence, "{{actor}} imported data", with NO count for any kind. There is no count to add the notes count to | `recordImport` sends `locationNotes` (0 included). `HouseholdActivity` selects `importCounts.locationNotes` (null for an older row). Showing counts is new UI, not in this plan: a known gap |
| Task 5.4: notes go through the location remap (T6) | Two more import steps read every row's location: the import check (`importCheckPairs`) and `withoutRefusedRows`. The note imports refuse their WHOLE batch for one row at a location the caller cannot write | Both read the notes' locations; a note at a blocked location is left out like a stock row. And `partitionPayload` puts no note on the `replace` create pass (create would skip a taken place) |
| Task 5.4: "an old file under `replace` keeps a stored description" | The cloud side needs only "no key, no field". The LOCAL `replace` writes whole rows with `bulkPut`, so a row with no `description` key dropped the stored text | `withStoredDescriptions` in `importData.ts` keeps it for items, vendors, recipes, tags, tag types, shelves and locations |
| Task 5.4: local notes import "in one transaction" | The server refuses a WHOLE note batch for one text over 1000 or one bad `updatedAt`, and GraphQL fails the mutation for a missing field | One shared check, `usableBackupNote` (`lib/noteBackup.ts`): both import paths SKIP such rows (review fix). The cloud import counts them in `skipped.rowCount`. Locally also skipped: a place this database does not have |
| Design 7.2: the backup writes `description` "when set" | With T7 a row with no key means "a file from before descriptions", and `replace` keeps the stored text. So a new LOCAL file could not say "none": a restore left a later description in place (before PR 5, a `replace` cleared a later item `note`) | The local export writes `description: null` for every row with none (`withFileDescription`, review fix). Design 7.2 now says so. A cloud file already had the key from GraphQL |
| Task 5.4 / T7 only covered a MISSING key | A non-item description over 1000 in a file went into Dexie as it was, and the later local → cloud copy failed with `TEXT_TOO_LONG` for the whole batch | `checkBackupDescriptions` refuses such a file in BOTH import paths before the first write (the server refuses it too, but only after earlier batches). Stored descriptions are cleaned (`normalizeText`). Items keep a long text (D5) |
| T9: the local note delete runs "in the same transaction" | Task 5.2 deleted the notes and the row with separate awaits | Review fix: `deleteLocation`, `deleteVendor`, `deleteShelf` and `deleteRecipe` each run in one `rw` transaction |

## What the plan got wrong (found while building PR 6, 2026-12-09)

| The plan or brief said | What is true | What PR 6 did |
|---|---|---|
| Task 6.3: `components/shelf/ShelfList` gets the line | `ShelfList` is the PANTRY shelf group list (`ShelfGroupView`), where D9 says no description shows. The Settings shelves list is `SortableShelfRow` in `routes/settings/household/shelves/index.tsx` | The line is in `SortableShelfRow`; `ShelfList` is unchanged |
| Task 6.3: `components/tag/TagTypeSection` shows the tag type's line | `TagTypeSection` is used only by the item Tags tab. Settings › Tags draws its own tag type card in `routes/settings/household/tags/index.tsx` | The line is under the card's heading there; `TagTypeSection` is unchanged |
| Task 6.3 / D7: "the Settings Items list" | There is no single Settings Items list: there are four Items tabs (tag, vendor, recipe, shelf) | All four pass `ItemCard`'s new `showDescription` |
| PR 5's table: the item routes map `note` | `routes/items/$id/stock.tsx` maps the form values too, and tsc failed there (TS2353) after the rename | Renamed there as well (commit `f7ae47c7`) |
| Task 6.1: `readOnly` shows `common.descriptionReadOnly` | The catalog Info pages already show `settings.catalogReadOnlyItem`, and the household card `settings.household.name.ownerOnly`. A second line would say the same thing twice | `DescriptionField` has `readOnlyHint` (default on). The catalog pages, the item Info tab and the household card turn it off; the location page shows it |
| Task 6.2: "a location `participant` sees it read-only" | A participant had no name field at all on the location page | A person who cannot rename the location sees the description read only, and only when there is one (the same for a household member or manager on the General card) |
| Task 6.2: "`TagTypeInfoForm` / `EditTagTypeDialog`" | `TagTypeInfoForm` is also the New Tag Type form, and `TagInfoForm` is also the Add Tag dialog; D6 says descriptions are edited on the detail page and the edit dialog only | `TagTypeInfoForm` shows the field in edit mode only; `TagInfoForm` takes `showDescription`, passed by the tag page only |
| Brief: follow the dialog button rule in any dialog you touch | The tag type edit dialog had a full-width Save in its body and Cancel alone in its footer | `TagTypeInfoForm` takes `onCancel`: Cancel on the left, Save on the right, at the end of the form. The New Tag Type dialog keeps its full-width Save (it has no Cancel) |
| Task 6.2: tests "per page, in its existing test file" | The four catalog Info pages' own test files mock different things, and four copies of the same tests would drift | One table file, `routes/settings/household/catalogDescriptions.test.tsx` (4 pages × save, clear, rename keeps, over 1000; and the vendor unsaved dialog), plus the description in `catalogDetailReadOnly.test.tsx`. The item tab: `routes/items/$id/description.test.tsx` |
| (not said) send the description on every save, or only when it changed | Sending it every time changes every update's variables, and existing tests pin them exactly | Every page sends `description` only when it changed (`useDescriptionDraft` in the forms), so a rename alone keeps the stored text |
| Design 12.2: local E2E seeds a **v23** item with `note` | Building a v23 database in Playwright needs native IndexedDB at the old version (as `catalog-names.spec.ts` test 4 does); the upgrade itself is pinned by `db/upgradeV24.test.ts` | `descriptions.spec.ts` seeds a v24 row with `note` and no `description` (the reader's fallback, T8); in cloud an old bundle's `updateItem(note:)` (the server mirror). The Dexie upgrade has no E2E |
| Task 6.3 E2E: "add the a11y cases of design 10.7" to `a11y.spec.ts` | `a11y.spec.ts` does not run in `cloud` | The scans (the Vendors list with a line, the vendor Info tab with the field; light and dark; 390×844) are in `descriptions.spec.ts`, which runs in both projects |

**Review fixes of #569 (2026-12-09).** Four findings, each fixed test first, with a mutation
check that went red:

| Finding | Fix |
|---|---|
| A refused tag type save left the form clean, so closing the dialog dropped the text | `TagTypeInfoForm`'s `onSave` may return a promise; the tags page uses `mutateAsync` and rethrows after its toast; the form calls `revert()` |
| `useDescriptionDraft` read the row once, so a refetch never reached the field, and a small edit overwrote a newer text | it follows the stored text while the draft is clean; the shelf Info tab uses it instead of reading the row once. While dirty, the person's text is kept (known gap) |
| `HouseholdNameCard`'s form key held the description, so another device's save dropped the owner's typing | the key is the name again (as before PR 6); the description follows the stored text while clean |
| The "rename keeps the description" test could not fail | it checks the payload: a rename-only save writes no `description` key, for vendor, recipe, tag and shelf |


## What the plan got wrong (found while building PR 7, 2026-12-09)

| The plan said | What is true | What PR 7 did |
|---|---|---|
| Task 7.2: five components | The heading text ("Note for {name} here", the three "none" texts) is needed by the panel, the page places and the checkout confirm | A sixth component, `NoteHeading`, with stories and a smoke test |
| Task 7.2 / T21: "location names as stored; raise the `NOT_CATALOG` count of each file that reads a location name" | No note heading shows a location name: the location note's heading is "Location note" (design 11). The only new name read is the AUTHOR's name in `NoteCard` | One `NOT_CATALOG` entry, `NoteCard.tsx`, `name: 1`, reason "the name of the person who wrote the note". The button's place name prop is `placeName`, not `name`, so the guard does not count it |
| i18n: the `notes.*` keys of design 11 | Six more texts were needed: the panel heading (`notes.heading`), "Notes for {name}, new" (`notes.buttonForNew`), the Unsorted and Not added to recipe headings (`notes.noShelf`, `notes.noRecipe`), the counter and the too-long text. PR 6 adds `common.textCount` / `common.textTooLong` at the same time | `notes.heading`, `notes.buttonForNew`, `notes.noShelf`, `notes.noRecipe`, `notes.count`, `notes.tooLong`, all in the `notes` block, so the two PRs do not touch the same keys. After both merge, `notes.count` / `notes.tooLong` can move to the `common` keys |
| Design 11: `notes.vendor` = "Note for {{vendor}} here"; `notes.byWhen` = "{{name}}, {{time}}" | The i18n rule says a capitalized name must not be inside a translated string (`i18n/CLAUDE.md`), and the time must be a `<time dateTime>` element (design 10.2) | The keys use `Trans` parts: `Note for <name>{{vendor}}</name> here`, `{{name}}, <when>{{time}}</when>`. A shelf or recipe name keeps `capitalize`, a vendor name does not |
| Design 10.3: the shelf and recipe views put the button in "the top bar" and the panel "under it" | Since bulk edit polish all three detail views use `ListHeaderRows`, like the vendor view | The same as the vendor view: the button in row 1 after the title, the panel in the `note` slot |
| Task 7.4: "`DeleteButton` callers of location, vendor, shelf and recipe" | `LocationDangerZone` is **Remove all items**: the location (and its notes) stays. The location delete is in `LocationList` only. Nothing in the plan said how the web finds the notes of OTHER locations | A new hook, `useNotesAbout`: local reads the whole `locationNotes` store; cloud reads each location's cached `LocationNotes` with `readQuery`, no request (G7). Six places: `LocationList`, `VendorCard`, `RecipeCard`, the recipe page, the shelves list and the shelf page |
| Design 10.2: unseen = `updatedAt` differs and not `isMe` | Local notes have no author, so a local note is "not me" | Kept the rule as written: a local save marks the note seen, so only an imported local note shows the dot once |
| Design 10.7: `NoteMark` is "sr-only Has a note" | `GroupCard` names its button with `aria-labelledby` (the name only), so an sr-only text inside the card is not read | `GroupCard` got a `mark` prop; the mark has an id that the button names in `aria-describedby`. `VendorCartCard` has no `aria-labelledby`, so there the text joins the card's name |
| Task 5.3 (PR 5): `src/test/setup.ts` stubs the two note hooks | Test files with their OWN `vi.mock('@/generated/graphql', …)` factory replace it, and every page with notes now calls them | `routes/shopping/index.cloud.test.tsx` and `routes/cooking.cloud.test.tsx` stub them. `routes/settings/household/vendors.test.tsx` (no `QueryClient`) mocks `useNotesAbout` |
| E2E: "prove 'no event' by counting socket messages" | PR 7 adds no server event; the "no event for another household / no role" rule is the server's (`shouldDeliver`), already proved by `live-cart.spec.ts` and `live-pantry.spec.ts` | No new "no event" test. The live test proves a NOTE event reaches a participant's open Pantry list and shows the dot |

**Review fixes of PR 7 (2026-12-09, main-session review of #570).**

| The review found | Cause | Fix |
|---|---|---|
| A draft typed at Home was saved at Cabin after a location switch | `useNotesPanel` kept the panel open, the cards kept their drafts, and the save read the NEW active location | the panel keeps `openAt`, closes on a location change, is keyed by it, and saves go to `openAt` |
| Checkout could clear a note another person had just changed | `clearNoteUpdatedAt` was read at Confirm time from the live note | the box keeps the `updatedAt` shown when it was ticked, and unticks itself when the shown note changes |
| The vendor page's delete confirm did not mention notes | it was missed in task 7.4 | added, with a test |
| The read-only line showed while the roles load and to a person with no role | the panel used `!canEdit` | `showReadOnlyNote={isViewerHere}` |
| Two weak tests: the viewer absence waited only for an item; the shared-key test did not call `noteTargetOfGroup` | — | the absence test waits for a note mark from the same notes read; the key test calls `noteTargetOfGroup` with both group ids |


## Follow-ups after #570 (2026-12-09, owner request)

Branch `fix/notes-ui-followups`, one PR into `develop`. Not part of the 8 PRs above; it
changes PR 7's UI before release 2. Design guide: *Patterns › Notes* and *Voice & Tone ›
Copy Guidelines*.

| Owner request | What changed |
|---|---|
| 1. No header row in the panel; the button toggles | `NotesPanel` has no `h2` and no ✕. The region is named by `aria-label`; focus goes to it on open; Escape closes and focuses the button. `useNotesPanel`'s button already toggled |
| 2. No text that explains editing | `NoteEditor`'s label is `sr-only`, and the placeholder (`notes.placeholder`) is gone |
| 3. No 40% limit; a top bar panel lies over the page | `placement="overlay"` (default): a zero-height anchor after row 1 (`ListHeaderRows`' new `overlay` slot), the panel `absolute` over the page, at most as tall as the room left in `<main>` (then it scrolls). The page behind is dimmed and `inert` (`lib/inertAfter.ts`); a click on the dimmed part closes the panel |
| 4. Name the location, never "here" | `NoteHeading` names the location (the active one by default): "Note for Costco at My Home". `notes.unnamed.*` while no name is known. A guard in `locales.test.ts`. The rule is in *Copy Guidelines* |
| 5. The Cooking recipe panel below the card, full width, pushing | `placement="inline"`, rendered after the `Card` inside the recipe's wrapper |

Rule (design guide): **a panel opened from the top bar covers the content; a panel opened
from a list item pushes it down.**

Found while building it: a plain `focus()` of a tall overlay panel scrolled `<main>`, so the
top bar went out of view. The focus uses `preventScroll`.

## Follow-up: G7 closed (2026-12-09, owner request)

Branch `feature/notes-delete-count`, one PR into `develop`, server and web together, in the
same release as release 2. Design 10.6 and G7.

| Part | What changed |
|---|---|
| Server | `notesDeletedWith(kind, id): Int!` in `schema/locationNote.graphql`, resolver in `locationNote.resolver.ts`. `requireCatalogRole(ctx, 'manager')` (the role of every one of the four deletes), then `requireLocationInHousehold` (LOCATION) or `requireCatalogIds` (VENDOR, SHELF, RECIPE). It counts by the cascade columns (`locationId`, `vendorId`, `shelfId`, `recipeId`) with `location: { householdId }`. A query: no live event, not in the publish guard. Not in the MCP (the MCP is shopping help; a delete count does not help shop) |
| Web | `apollo/operations/notesDeletedWith.graphql` (its OWN document), `hooks/useNotesDeletedWith.ts`, `components/notes/NotesDeletedToo/`. `VendorCard`, `RecipeCard`, `LocationList` take a `deleteNote` slot instead of `hasNotes`. Seven places render it: the four lists and the vendor, recipe and shelf pages |
| Live updates | `QUERIES_BY_KIND.NOTE` gained `NotesDeletedWith`. It is mounted only while a confirm is open, so a NOTE event refetches nothing else. A NOTE event reaches only people with a role at that location; a manager with no role there keeps the count of when the confirm opened |
| Deploy order | one release. For the minutes the new web meets the old server, the query fails GraphQL validation, and the confirm says what it said before (the cache answer). Nothing else fails: the field is in no other document |

Decisions:

| Question | Chosen | Rejected, and why |
|---|---|---|
| When is the count asked? | when the confirm opens: `NotesDeletedToo` renders inside the dialog, which mounts its content only when open | a count per row on the list: one request per vendor on every list load |
| Fetch policy | `cache-and-network`, the cloud read rule of `hooks/CLAUDE.md` | `network-only`: it shows nothing offline; the rule asks for one policy |
| While it loads | the line shows when the cache already knows a note; the server's answer then decides. Delete is never blocked | blocking Delete until the count arrives: a slow server would block a delete that does not need the count |
| Live kind | `NOTE` | `CATALOG` or `LOCATION`: a catalog change does not change a note count, and `LOCATION` is already `'all'` |

## What the plan got wrong (found while building PR 8, 2026-12-10)

| The plan said | What was true | What PR 8 did |
|---|---|---|
| Start only after the `item-note-use` log is silent for 7 days (T23) | The owner skipped the wait on 2026-12-10 | Built on 2026-12-10. The risk stays: a PWA still on a bundle from before release 2 selects `Item.note` and its items queries fail validation until it loads the new bundle |
| Task 8.1: `itemDescriptionForWrite` → `descriptionForWrite`, no mirror | The item writers need two rules the plain helper did not have: D5 (check the length only when the text changed, `stored`) and the item imports' `checkLength: false` | `descriptionForWrite` takes two optional options, `stored` and `checkLength`; only the item writers pass them. Every other writer calls it as before |
| Task 8.1: "remove `Item.note`, `ItemInput.note`, `UpdateItemInput.note` in `item.graphql`" | `ItemInput` is in `schema/import.graphql` (as PR 1 found), and `CreateItemInput.note` was not named | Removed all four: `Item.note`, `CreateItemInput.note`, `UpdateItemInput.note` (in `item.graphql`) and `ItemInput.note` (in `import.graphql`) |
| Task 8.2: `verify-migration.ts` gets `assertItemNoteDropped` | Two existing blocks read `"Item"."note"` AFTER the last deploy, which now drops it: `assertItemDescriptionBackfill` (`description` equals `note` for every row) and the issue #335 block (writes and reads `note` through Prisma; a `tsc` error once the client has no `note`) | `itemNotesBeforeDrop` reads every item's `note` just before the last deploy. `assertItemNoteDropped` and `assertItemDescriptionBackfill` compare each `description` with that saved text. The #335 block checks `wikidataUrl` only |
| Task 8.2: run `e2e:db:migrate` | The local E2E database is shared by every worktree. After this migration, a worktree on an older `develop` reads `"Item"."note"` through Prisma and gets `P2022` in cloud E2E | Ran it (the brief allowed it). Other worktrees must rebase on this PR before their next cloud E2E run |
