# Prisma Migrations — Agent Rules

Guidance for editing the schema and creating migrations in `apps/server/prisma/`.

## Golden rule: a migration must be valid on a database built **only** from committed migration history

Every `migration.sql` is replayed, in order, against databases that have **only** seen the other committed migrations — never your local dev DB's hidden state. A statement that depends on a column/table/index/enum that no *committed* migration created will pass locally and fail on every clean database (dev reset, CI, production).

Before committing any migration, verify each `ALTER`/`DROP`/`CREATE` references only objects that an **earlier committed migration** created. Do not rely on what happens to exist in your dev database.

## The trap: squashing uncommitted `migrate dev` migrations

`prisma migrate dev` creates a migration **and applies it to your dev DB** immediately. If you then iterate — delete or rename those throwaway migrations, hand-edit, or squash several into one "clean" migration — your dev DB still carries the **applied** originals (and their schema changes) in `_prisma_migrations`. The squashed migration is now written against state that only your dev DB has.

This is exactly how the `vendorId` P3018 deploy failure happened (see `docs/global/backend/2026-04-13-deployment-troubleshooting.md` §10): a deleted `add_vendor_cart_fields` migration had added `Cart.vendorId` on dev; the squashed replacement dropped it; production never had the column.

## Required workflow when you squash, delete, or rewrite uncommitted migrations

1. Finalize the committed migration `.sql` files.
2. **Reset the dev DB so it replays only the committed history:**
   ```bash
   cd apps/server && pnpm prisma migrate reset
   ```
   This is destructive (wipes dev data) and Prisma's AI guardrail requires explicit user consent — ask the user first, then pass their exact confirming words via `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`.
3. Confirm clean state:
   ```bash
   pnpm prisma migrate status   # expect "Database schema is up to date!" with no orphan/uncommitted migrations
   ```
   If `migrate status` reports migrations "from the database are not found locally," your dev DB has orphans — it has drifted and a hand-written migration may be unsafe.

## Transaction forms: array vs interactive (callback)

Prisma supports two `prisma.$transaction` forms. Every use before this branch
was the **array form** — `prisma.$transaction([...])`, a list of independent
queries Prisma batches into one transaction with no logic between them:
`apps/server/src/resolvers/import.resolver.ts:499`,
`apps/server/src/resolvers/purge.resolver.ts:22`, and
`apps/server/src/lib/e2eCleanup.ts` (the E2E-only cleanup endpoint).
(`purge.resolver.ts` was removed in households H3a task 3.10, and the same
task moved `clearAllData` in `import.resolver.ts` to the interactive form.
`e2eCleanup.ts` used the array form until E2E speed plan task S.2, 2026-11-22.
It now calls ONE Postgres function, `e2e_cleanup`, with one `$queryRaw`; see
`apps/server/src/lib/e2eCleanupSql.ts`. So no source file uses the array form
today: `git grep -n '\$transaction(\[' -- apps/server/src` finds only the
test fake `src/test/stockFake.ts`, which refuses it, and its test.)

`apps/server/src/resolvers/shelf.resolver.ts:89`'s `applyShelfFilterPicks`
resolver introduces the first **interactive (callback) form** —
`prisma.$transaction(async (tx) => { ... })` — because it needs to read the
current `Item`/`Recipe` rows and branch on them (union ids, check for
already-having a recipe) before deciding what to write, which the array form
cannot express.

**Implication for pooled connections:** the interactive form holds one
database connection open for the duration of the callback (every query inside
it must run sequentially against the same `tx`). The array form does NOT
save round trips either. Measured 2026-11-22 on the Neon test branch (one round
trip about 52 ms): the old `/e2e/cleanup`, one read plus an array-form
`$transaction` of 22 `deleteMany`, took **1.33 s** (p50 of 20 calls). That is
about 25 × 52 ms, so Prisma sent each statement, plus `BEGIN` and `COMMIT`, on
its own. The same deletes in one SQL function took **56–68 ms**. When the
number of round trips matters, put the statements in the database (a function
or one SQL statement), not in a Prisma transaction. `schema.prisma:5-8` already
configures a `directUrl` alongside the pooled `DATABASE_URL` — an interactive
transaction is exactly the kind of pattern that benefits from a non-pooled
connection, since it ties up a connection from the pool for the whole
callback rather than for one statement. Keep interactive transactions short
and free of any `await` that isn't itself a `tx.*` call.

## Adding a `NOT NULL` column to a table that already has rows

Use four phases, in this order, in **one** migration file. This is the shape PR 1's
`20260830000000_add_location_and_item_stock` and PR 3a's
`20260916000000_add_location_to_log_and_cart` both use.

| Phase | Statement | Why |
|---|---|---|
| 1 | `ALTER TABLE ... ADD COLUMN "x" TEXT` — **nullable** | No existing row can satisfy `NOT NULL` yet |
| 2 | `UPDATE ... SET "x" = ...` — the backfill | Gives every existing row a value |
| 3 | A `DO $$ ... RAISE EXCEPTION` guard | Fails loudly and names the bad rows |
| 4 | `SET NOT NULL`, then the FK, then the index | Only now can the constraint hold |

**Phase 3 is the one people skip.** Without it, a backfill that missed rows fails at phase 4
with Postgres error `23502` (`column "x" of relation "y" contains null values`). That message
names the column but not which rows, not which users, and not why. A `RAISE EXCEPTION` that
counts the leftover rows and lists the owning `userId`s turns a guessing job into a fix.
Postgres runs the whole file in one transaction, so raising leaves the schema untouched.

Write into the SQL comment **what the guard protects against**, not just that it guards. The
message describes a real-world cause, so read it as a diagnosis and not as a claim that the
migration file was edited.

Order inside phase 4 matters: `SET NOT NULL` first, then the FK, then the index. A FK on a
nullable column is legal but says less, and building the index last means it is built once,
over final data.

## Adding a NULLABLE column — the simplest case, and it needs none of the four phases

`20261008000000_add_item_note_and_wikidata_url` (cloud-parity PR B, issue #335) is the model.
It is two statements and nothing else:

```sql
ALTER TABLE "Item" ADD COLUMN     "wikidataUrl" TEXT,
ADD COLUMN     "note" TEXT;
```

**No `UPDATE` backfill and no `RAISE EXCEPTION` guard.** Those two belong only to the
`NOT NULL` shape above. Every existing row simply gets `NULL`, which no constraint rejects, so
there is nothing to backfill and nothing for a guard to count. Adding either one here would be
noise a later reader has to work out the purpose of.

**Write into the SQL comment why the column is nullable, in data terms.** For these two fields
the local Dexie `Item` declares both optional (`wikidataUrl?: string`, `note?: string`), so
"absent" is how local mode already stores "no note", and SQL `NULL` is the same thing. That is
why the resolvers map an absent input to `NULL` and never to `''` — see
`apps/server/src/resolvers/item.resolver.ts`, where `createItem` uses the `strOr` helper and
`buildItemUpdateData` on purpose does **not**, so an explicit `null` can clear the column.

**It still needs its own `verify-migration.ts` assertions**, and "the column is present" alone
is a weak claim. See the *ADD COLUMN needs the same two halves* bullet below.

**One named exception: a nullable column that carries real history.**
`20261122000000_add_location_preferences` (households H7b task M.1, decision T79) adds the
nullable `"Location"."dataUpdatedAt"` AND fills it once with one `UPDATE`: the newest
`"ItemStock"."updatedAt"` of each location. A location with no stock row keeps `NULL`. The
reason is in data terms: the "Last updated" sort reads the column, and that history already
exists in `ItemStock`. Without the backfill every location would read `NULL` after the
deploy, and the sort would show no order until each location's next write. There is still
no `RAISE EXCEPTION` guard: `NULL` is a valid answer, so there is nothing to count. Use this
exception only when the value is real data that the new column must show from day one, and
say so in the SQL comment, as that migration does. Its `verify-migration.ts` checks seed
stock rows with known times BEFORE the last deploy (`seedLocationPreferenceBackfill`) and
read them back first after it (`assertLocationDataUpdatedAtBackfill`). The same migration's
other new column, `"User"."locationSort"`, follows the plain rule above: `NULL` means "the
default", and it gets no backfill.

The second use of the exception: `20261207000000_add_item_stock_last_checked_at` (MCP plan
PR 1b, task 1b.1; design `docs/global/mcp/2026-12-06-mcp-shopping-design.md`, 5.3). It adds
the nullable `"ItemStock"."lastCheckedAt"` (`NULL` = "never checked") and fills it once
with the newest `"InventoryLog"."occurredAt"` of the SAME item at the SAME location. A row
with no log there keeps `NULL`; no guard. Both join keys matter: a log at another location
says nothing about this row. Its checks are `seedLastCheckedBackfill` (before the last
deploy) and `assertLastCheckedBackfill` (third after it, before any block writes a log or
a stock row).

The third use of the exception: `20261211000000_add_descriptions` (notes plan PR 1, task
1.2; design `docs/global/notes/2026-12-07-notes-design.md`, 5.1a). It adds a nullable
`"description"` column to eight tables (`Household`, `Location`, `Item`, `Vendor`,
`Recipe`, `Shelf`, `Tag`, `TagType`). Seven follow the plain rule: no backfill. Only
`"Item"."description"` is filled once: `UPDATE "Item" SET "description" = "note" WHERE
"note" IS NOT NULL`. The item note is text people wrote, and the description must show it
from day one. The text is copied as stored: an empty note stays `''`, and a note over
1000 characters is kept (decision D5). No guard. Its checks are
`seedItemDescriptionBackfill` (three items before the last deploy: a note, an empty note,
no note; raw SQL) and `assertItemDescriptionBackfill` (fifth after the deploy: the eight
columns, the three items, and every `"Item"` row has `"description" IS NOT DISTINCT FROM
"note"`). **Verified on the test database, 2026-12-14.** Until notes PR 8, every item writer wrote both columns
(`itemDescriptionForWrite`, `apps/server/src/lib/longText.ts`). Since notes PR 8 the
`"note"` column is dropped in the same last deploy, so `assertItemDescriptionBackfill`
compares each `"description"` with the `"note"` read just before that deploy
(`itemNotesBeforeDrop`), not with the column.

## Adding a `NOT NULL` column WITH a constant default — one statement

`20261125000000_add_item_consumable` is the model. `20261208000000_add_household_stock_fresh_days`
(MCP plan PR 1c, `"Household"."stockFreshDays" INTEGER NOT NULL DEFAULT 1`) is a second one:

```sql
ALTER TABLE "Item" ADD COLUMN "consumable" BOOLEAN NOT NULL DEFAULT true;
```

**This is not the four-phase shape above.** Postgres fills every existing row with the
constant default while it adds the column, so no row can be left `NULL`: there is nothing
to backfill and nothing for a guard to count. Use the four phases only when the value
depends on other data (a backfill `UPDATE`), or when there is no sensible constant.

Two rules from it:

- **The resolvers still write the value themselves** (`consumable ?? true`). The Prisma
  fakes do not apply column defaults, so a value left to the database is one no test can
  see or miss.
- **An optional GraphQL input on a `NOT NULL` column must never pass `null` to Prisma.**
  `null` and an omitted key both mean "the default" on create and "leave it" on update.

**One named exception: a constant default PLUS one backfill `UPDATE` from another column.**
`20261126000000_add_item_stock_is_active` is the model (design
`docs/features/items/2026-11-26-item-stock-active-design.md`). Two statements in one file:

```sql
ALTER TABLE "ItemStock" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
UPDATE "ItemStock" SET "isActive" = false WHERE "targetQuantity" = 0;
```

The reason is in data terms: before this column, "inactive at this location" was
`targetQuantity = 0`. Every row that showed as inactive must still show as inactive on the
first request after the deploy. Without the `UPDATE`, all of them would turn active at once.
It is still not the four-phase shape: the column is added `NOT NULL DEFAULT true` in one
step, so no row can be left `NULL`, and there is no `RAISE EXCEPTION` guard (nothing to
count). Use this exception only when the new column must copy a rule that another column
held until now, and say so in the SQL comment. Its `verify-migration.ts` check seeds raw-SQL
stock rows with target 0, 5 and 0.5 BEFORE the last deploy
(`seedItemStockIsActiveBackfill`) and reads them back by id after it
(`assertItemStockIsActive`). The two rules above still hold: every writer writes `isActive`
itself, and an optional input never passes `null`.

**A second named shape: a constant default PLUS backfill `UPDATE`s PLUS a guard.**
`20261130000000_add_catalog_names` is the model (design
`docs/features/items/2026-11-28-catalog-name-i18n-design.md`, plan task S.2 in
`2026-11-29-catalog-name-i18n-plan.md`). It adds `"names" JSONB NOT NULL DEFAULT '{}'` to
the six catalog models (and two unit maps to `"Item"`), then fills them, all in one file:

| Step | What | Why |
|---|---|---|
| 1. `ADD COLUMN … NOT NULL DEFAULT '{}'` | Postgres fills every row with `'{}'` | no row can be left `NULL` |
| 2. the sort `UPDATE`s | copy each `name` into `names`, under `tw` or `en` | the new web reads `names`; every row with a name must have it on the first request after the deploy |
| 3. the fill `UPDATE … FROM (VALUES …)` | a template name gets its other language, once | a frozen list printed from the web's template data, pasted into the SQL |
| 4. a `DO $$ … RAISE EXCEPTION` guard | fails when a row with a name still has `'{}'` | the `'{}'` default looks the same as "no name", so it can hide a sort `UPDATE` that missed rows |

How it differs from the `isActive` exception above: the backfill is SEVERAL statements, and
the default (`'{}'`) is also the value a missed row would quietly keep. That is why this
shape has a guard and the `isActive` one does not: there, one `UPDATE` with one exact
condition is the whole backfill, so `verify-migration.ts` alone checks it. Use this shape when a new column must be filled from other data AND its default would
hide a row the fill missed. Name the table and the count in the guard's message, so the
Railway deploy log says which table failed. The rules it adds:

- **One trim expression, written the same way everywhere.** This migration trims with
  `btrim(x, U&'\0020\0009…\FEFF')`, the 25 characters JS `trim()` removes, so the SQL and
  the Dexie upgrade in the web give the same result. Write each character as a `U&'\XXXX'`
  escape. Never `E'\v'`: Postgres escape strings do not know `\v`, so it is the letter `v`.
  Never a regular expression `\s`: it is not the same set.
- **Write non-ASCII ranges in a regular expression as `\uXXXX` escapes**, not as the
  characters. Unicode normalisation (NFC) turns U+F900 into U+8C48, so a file an editor
  normalises would change the range.
- **A frozen list is pasted as printed**, and the SQL comment names the command and the
  commit it was printed on. No test compares it with its source later: a migration never
  changes after it ships.
- **`verify-migration.ts` seeds the rows the fill must handle BEFORE the last deploy, with
  raw SQL** (`seedCatalogNames`), and reads them back after it (`assertCatalogNames`). The
  guard itself is proved by a mutation in the main session's run: delete one sort
  `UPDATE`, and the migration must fail and name the table.
- **The guard sees only rows that NO statement filled.** The fill matches on the stored
  `"name"`, not on `names`. So with the sort of `"Vendor"` deleted, a template vendor such
  as `IKEA` still gets `{ tw: 'IKEA' }` from the fill, and the guard does not count it. The
  guard raises because of the vendors that are not template names. A missed sort on a
  template row is caught by `assertCatalogNames`, which expects both languages.

## Re-keying a primary key

`20260917000000_rekey_cart_to_location_vendor` rewrote `Cart.id` from the bare vendor id to
`${locationId}:${vendorId | 'no-vendor'}`. Four rules came out of it.

**1. Update the child table first, while it can still join on the OLD id.** The FK is
`ON UPDATE CASCADE`, so it must be dropped first or the child update sets a value that does
not exist yet and fails immediately. The order is: drop the FK, `UPDATE "CartItem"`,
`UPDATE "Cart"`, guard, add the FK back with **exactly** the clauses the original migration
declared, or `prisma migrate diff` reports drift against `schema.prisma`.

**2. Any row the migration itself creates must be excluded from the re-key.** That file's
phase A inserts carts whose ids are already in the new shape. Without a clause skipping them
the re-key ran twice over them and produced `loc:loc:no-vendor`. Write the exclusion as an
**exact** predicate (`"id" = "locationId" || ':no-vendor'`), never as a guess about the shape
(`"id" NOT LIKE '%:%'`) — a vendor id containing `':'` would be skipped by the guess and left
un-re-keyed.

**3. Guard on three things, not one.** Every id has the separator; every id starts with its
**own** `locationId`; every child row still names a parent. The second check is the one that
catches a doubled prefix, which a `startsWith` test cannot see. The third catches the parent
being updated before the child — without it that mistake surfaces as Postgres `23503`, which
names the constraint and nothing else.

**4. A re-key cannot be deployed independently of the code that reads it.** Old server code
looks the row up by the old id, finds nothing, and falls into its `create` branch. Whether
that fails loudly or silently inserts a duplicate depends on which old code is running.
**Write a deploy runbook before you deploy**, and take a database branch first, because a
re-key has no `migrate down` — the rollback is a restore, and it loses every write made
after the snapshot. The one for this migration is
`docs/global/backend/2026-09-18-deploy-runbook-cart-rekey.md`.

## Defensive SQL

For destructive operations whose target may not exist on every database, prefer the idempotent forms — `DROP COLUMN IF EXISTS`, `DROP INDEX IF EXISTS`, `DROP TABLE IF EXISTS`. They make a migration safe to replay across drifted databases without changing the end-state.

## Dev and prod are different Neon databases

Local `apps/server/.env` points at the **dev** Neon endpoint; production is a **different** endpoint (visible in the Railway deploy log). A column present on dev says nothing about prod. Never assume prod's schema from your local DB — check `migrate status` against the actual target.

## Recovering a failed production migration

A migration that fails mid-deploy is left in a *failed* state and blocks all later migrations. Postgres runs each migration file in one transaction, so a failed migration rolled back atomically — the schema is untouched. After fixing the SQL:
```bash
pnpm prisma migrate resolve --rolled-back <migration_name>   # against the prod DB, then redeploy
```
Use `--rolled-back` (not `--applied`) because the failed migration left no partial changes.

## Verifying a migration against real SQL

**Nothing in the automated gate executes a migration.** Every server test runs against a
hand-written Prisma fake, so a fake cannot exercise SQL at all, and `pnpm test` / `pnpm check`
/ `build-storybook` never touch a database. A migration that is wrong in a way `tsc` cannot
see ships unnoticed.

`pnpm --filter server verify:migration` (`scripts/verify-migration.ts`) closes that gap:

1. Parks the migration under test outside `prisma/migrations/`,
2. `migrate reset` — rebuilding from **committed history only**, which is also how it enforces
   the golden rule above,
3. seeds a deliberately **multi-user** fixture (one user owning only a `TagType`, so a union
   that reads just `Item` fails),
4. restores the migration, `migrate deploy`, asserts.

**How to run it, measured 2026-11-01 (households H2):**

- **`tsx` does not read `.env`, and a relative `--env-file` fails.** `pnpm --filter server exec tsx
  --env-file=.env …` printed `node: .env: not found`. Pass the **absolute** path:
  `pnpm --filter server exec tsx --env-file=<absolute path>/apps/server/.env scripts/verify-migration.ts`.
- **Prisma 6 refuses `migrate reset` when an AI agent runs it.** It prints "Prisma Migrate detected
  that it was invoked by Claude Code" and exits 1. The script then restores every parked
  migration, so nothing changes. To run it, the agent must show the user the warning, get an
  explicit "yes" **after** it, and pass that reply's exact text in
  `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`. A "yes" given before the warning does not count.
- **The script also runs `migrate deploy`**, so afterwards the test database is fully migrated.
  `migrate status` then says "Database schema is up to date!".

**It is not reachable from any gate** — it needs a live database — so it will bit-rot between
manual runs. Run it whenever you touch a migration, and treat a stale failure as a real signal
rather than assuming the script rotted.

These things about it are easy to get wrong. The list grows; count the bullets rather
than trusting a number here — it said **four** when there were seven.

- **It parks migrations by NAME, and puts them back by deploy GROUP.** Since households H5b
  task G.1 the names live in `scripts/migrationDeploys.ts`, one list per `migrate deploy`
  (`first`, `households`, `drop user scope`, `last`), and `scripts/migrationDeploys.test.ts`
  fails, with no database, while a folder under `prisma/migrations` is in no group or the
  groups are out of name order. **Put a new migration into ONE group there.** Before G.1 the
  first deploy put back "every migration except three named ones", so a new migration ran in
  the first deploy by default; G.1's `add_household_invites` did, and would have failed
  there (it needs the `HouseholdRole` type of `add_households`). The `last` group is applied
  after `restoreIfParked`, so it is everything still parked at that point. **Ten** entries
  since G.1 (`20261118000000_add_household_invites`, in the `last` group with `shared_carts`).
  So the **fourth** `migrate deploy` applied two migrations, `shared_carts` and then
  `add_household_invites` (measured 2026-11-18 by the G.1 Step 7 run on the test database).
  **Eleven** entries since households H6 task J.1 (`20261120000000_add_household_activity`,
  also in the `last` group: it needs no seed step and names only `"Household"`). So the
  fourth `migrate deploy` now applies three migrations. The main session ran the script on
  the test database on 2026-11-20, with the owner's consent: "Migration verified.", every
  line `ok` (H6 plan, task J.9 Step 2).
  **Twelve** entries since households H6b task K.1 (`20261120100000_add_ownership_offers`,
  in the `last` group too: one enum and one empty table that names only `"Household"` and
  `"User"`). So the fourth `migrate deploy` now applies four migrations. Its
  `assertOwnershipOffers` checks the 7 columns, the `OfferKind` values, the two `CASCADE`
  foreign keys (`householdId`, `toUserId`) and none on `fromUserId`, the unique
  `(householdId, toUserId)` and the `toUserId` index, the `23505`, `22P02` and `23503`
  refusals, and the three deletes. The main session ran the script on the test database on
  2026-11-20, before task K.8, with the owner's consent: "Migration verified.", every line
  `ok` (H6 plan, the top of task K.8). No file under `apps/server/prisma/` changed after that
  run (`git log --oneline e0b7f585..HEAD -- apps/server/prisma/` is empty at `5cd82bf4`).
  **Thirteen** entries since households H7b task M.1 (`20261122000000_add_location_preferences`,
  in the `last` group too: one enum, two nullable columns, one backfill `UPDATE` and one
  empty table that names `"User"` and `"Location"`). So the fourth `migrate deploy` now
  applies five migrations. Two things were new for this group. (1) Five `Location` reads and
  deletes in `verify-migration.ts` run BEFORE the last deploy, and the Prisma client built
  from the final schema would ask for `dataUpdatedAt` before it exists (`P2022`). Each got a
  `select`. A later column on a table those early steps read needs the same care.
  (2) The backfill needs rows with known times before the deploy, so
  `seedLocationPreferenceBackfill` writes them, and `assertLocationDataUpdatedAtBackfill`
  runs first after the deploy. `assertLocationPreferences` checks the rest: the enum's four
  values, the two nullable columns, the table's columns, the primary key
  `("userId", "locationId")`, the `locationId` index, exactly two `CASCADE` foreign keys, the
  `23505` and `23503` refusals, and the two deletes. The main session ran the script on the
  test database on 2026-11-22, at `415cbf02`, with the owner's consent: "Migration
  verified.", 284 lines `ok`, 0 failed. Removing the backfill `UPDATE` made it fail with
  `FAIL: a location with two stock rows gets the NEWER "updatedAt" of its own rows,
  2026-03-04T05:06:07.123Z (read: NULL)` (H7 plan, task M.1). No file under
  `apps/server/prisma/` or `apps/server/scripts/` changed after that run
  (`git log --oneline 415cbf02..HEAD -- apps/server/prisma/ apps/server/scripts/` is empty at
  `14f9501c`).
  **Fourteen** entries since 2026-11-25 (`20261125000000_add_item_consumable`, design
  `docs/features/items/2026-11-25-item-consumable-design.md`, in the `last` group too: one
  `NOT NULL` boolean column with `DEFAULT true` on `"Item"`, no seed step). So the fourth
  `migrate deploy` now applies six migrations. It hit the same trap as H7b's `Location`
  reads: two `Item` calls run BEFORE the last deploy (the `item-a2` delete in
  `assertLocationMigrationsBeforeDrop` and the `item-late` read in `assertDropUserScope`),
  and the client built from the final schema would ask for `consumable` (`P2022`). Both got
  a `select`. The ids of every `"Item"` row are read before the last deploy
  (`itemIdsBeforeConsumable`), and `assertItemConsumable` checks after it that each one
  still there reads `true`, plus the column's place (on `"Item"`, not on `"ItemStock"`),
  its type, `NOT NULL`, `DEFAULT true`, a `23502` for an explicit `NULL`, and a stored
  `false`. Passed on the Neon test branch on 2026-11-27, in the run below.
  **Fifteen** entries since 2026-11-26 (`20261126000000_add_item_stock_is_active`, in the
  `last` group too: one `NOT NULL` boolean with `DEFAULT true` on `"ItemStock"` and one
  backfill `UPDATE` from `"targetQuantity"`). So the fourth `migrate deploy` now applies seven
  migrations. It hit the same trap again: three `ItemStock` calls run BEFORE the last deploy
  (a `findMany` and a `create` in `assertLocationMigrationsBeforeDrop`, a `findMany` in
  `assertDropUserScope`), and the client built from the final schema would ask for
  `isActive` (`P2022`). All three got a `select`. **For the `create` a `select` is NOT
  enough**, measured on the Neon test branch on 2026-11-27: Prisma 6 writes the
  `@default(true)` value into its own `INSERT`, so the create still failed with `P2022`
  and the "duplicate is refused" check failed. That check is now a raw `INSERT` through
  `postgresCodeOf`, refused with `23505`. A raw `INSERT` names only the columns it lists.
  **Rule: before the last deploy, write a new row with raw SQL whenever its model gains a
  column with a `@default` in this release**; a `select` is enough only for reads.
  `seedItemStockIsActiveBackfill` writes three stock rows (target 0, 5 and 0.5) before the
  deploy, and `assertItemStockIsActive` runs second after it. The whole script passed on
  2026-11-27 (304 `ok` lines). Mutation check the same day: with the backfill `UPDATE`
  deleted, it failed with "a stock row with target 0 before the migration reads isActive =
  false (read: true)".
  **Sixteen** entries since catalog names PR 2, task S.2 (2026-11-29,
  `20261130000000_add_catalog_names`, in the `last` group too: eight JSONB columns with
  `DEFAULT '{}'`, the sort and fill `UPDATE`s and a guard). So the fourth `migrate deploy`
  now applies eight migrations. It hit the same trap a third time, and wider: the final
  client asks for `names` on EVERY read of `Item`, `Tag`, `TagType`, `Vendor`, `Recipe` and
  `Shelf`. Of the 45 calls on those six models in `verify-migration.ts`, **9** run before
  the last deploy (in `assertLocationMigrationsBeforeDrop` and `assertDropUserScope`): 2
  already had a `select`, and the other 7 (`vendor-ghost`, `tt-a-late`, `tag-a-late`, the
  `Storage` tag types, every tag, `shelf-mix`, `shelf-b-own`) got one. No Prisma `create`
  on these models runs before the last deploy. `seedCatalogNames` writes its rows with raw
  SQL before the deploy, and `assertCatalogNames` reads them after it. Run on the
  `TEST_*` databases on 2026-11-29 (main session): exit 0, **356** `ok` lines. Three
  mutation checks the same day, each exit 1: the `"Item"` EN-from-TW fill deleted
  (`FAIL: "牛奶" is sorted to tw and gets the template EN`), `('piece','個')` added to the
  EN → TW unit list (`FAIL: packageUnitNames: "piece" gets NO tw`), and the `"Vendor"`
  sort deleted (`P3018`, the guard: `Vendor: 2 rows with a name have no names after the
  backfill`).
  **Seventeen** entries since MCP plan PR 1b, task 1b.1 (2026-12-07,
  `20261207000000_add_item_stock_last_checked_at`, in the `last` group too: one nullable
  `TIMESTAMP(3)` column on `"ItemStock"` and one backfill `UPDATE` from `"InventoryLog"`). So
  the fourth `migrate deploy` now applies nine migrations. No new P2022 trap: every Prisma
  `itemStock` read before the last deploy already has a `select` (added for `isActive`), and
  the column has no `@default`, so Prisma does not name it in an `INSERT`. Its rows are
  written with raw SQL anyway. `seedLastCheckedBackfill` writes two locations, three stock
  rows and four logs (two at the row's own location, the newer one inserted first; one of
  the same item at ANOTHER location, newer than both; one for a row whose only log is
  elsewhere). `assertLastCheckedBackfill` checks the column's table, type, `NULL`-ability and
  no default; the three rows by id; every stock row of the fixture against
  `max("occurredAt")` of its own item and location; and a new row reading `NULL`. The main
  session ran the script on the test database on 2026-12-07, with the owner's consent (branch
  tip `b67ae00f`): "Migration verified.", 365 lines `ok`, the 8 lines of
  `add_item_stock_last_checked_at:` among them. Both mutations went red, then a clean run
  left the test database fully migrated. Drop `AND s."locationId" = l."locationId"`: `FAIL:
  a stock row whose only log is at ANOTHER location keeps NULL (read:
  2026-05-01T00:00:00.000Z)`. Without the location key, which of the joined rows the
  `UPDATE … FROM` takes is not fixed, so row (a) may pass and row (b) catches it. `MIN`
  instead of `MAX`: `FAIL: a stock row with two logs at its location gets the NEWER
  "occurredAt" … (read: 2026-02-01T00:00:00.000Z)`.
  **Eighteen** entries since MCP plan PR 1c, task 1c.3 (2026-12-07,
  `20261208000000_add_household_stock_fresh_days`, in the `last` group too: one `NOT NULL`
  integer with `DEFAULT 1` on `"Household"`, no seed step). So the fourth `migrate deploy`
  now applies ten migrations. It hit the P2022 trap on a new table: four `Household` reads
  run BEFORE the last deploy (two `findMany` in `assertHouseholdsBackfill` and
  `assertDropUserScope`, two `findFirstOrThrow` in `seedBetweenDeploys` and
  `seedSharedCartDuplicates`), and the final client would ask for `stockFreshDays`. All four
  got a `select`. No Prisma `household.create` runs before the last deploy (the two in
  `assertHouseholdsConstraints` and `makeTwoLocationHousehold` run after it), so the
  raw-SQL rule above needs nothing new. The ids of every `"Household"` row are read before
  the deploy (`householdIdsBeforeStockFreshDays`), and `assertHouseholdStockFreshDays`
  checks after it that each one reads `1`, plus the type, `NOT NULL`, `DEFAULT 1`, a `23502`
  for an explicit `NULL`, and a stored `7`. The main session ran the script on the
  test database on 2026-12-07, with the owner's consent (branch tip `fd485879`): "Migration
  verified.", 372 lines `ok`, the 7 lines of `add_household_stock_fresh_days:` among them.
  The mutation `DEFAULT 1` → `DEFAULT 2` went red with `FAIL: "Household"."stockFreshDays"
  defaults to 1 (read: 2)`; a clean run after it left the test database fully migrated.
  **Nineteen** entries since MCP plan PR 2a, task 2a.1 (2026-12-07,
  `20261209000000_add_access_tokens`, in the `last` group too: one new, empty table,
  `"AccessToken"`, that names only `"User"` and `"Household"`, no seed step). So the
  fourth `migrate deploy` now applies eleven migrations. Its SQL is the output of
  `prisma migrate diff --from-schema-datamodel <the schema before> --to-schema-datamodel
  prisma/schema.prisma --script`. No P2022 trap: the table is new, and no Prisma read of
  `User` or `Household` before the last deploy names a relation. `assertAccessTokens` runs
  last after the deploy and checks the 10 columns, exactly two `CASCADE` foreign keys
  (`householdId`, `userId`), the UNIQUE `"AccessToken_tokenHash_key"` and the two plain
  indexes, the `23505` and two `23503` refusals, a new row's defaults, and both cascades
  (a household delete and a `User` delete each take only their own tokens). The main
  session ran it on 2026-12-07 with the owner's consent (branch tip `add99799`): "Migration
  verified.", 394 lines `ok`. Mutation `ON DELETE RESTRICT` on the household key went red
  (`read: householdId->Household RESTRICT, userId->User CASCADE`); mutation "unique index on
  `tokenHash` deleted" went red (`read: missing`). A clean run after them left the test
  database migrated. `pnpm --filter server e2e:db:migrate` applied the migration to the
  local E2E database (real Postgres), and `access-tokens-api.spec.ts` ran on it.
  **Twenty** entries since 2026-12-07 (`20261210000000_cart_item_times`, branch
  `feature/mcp-cart-added-by`, in the `last` group too: two nullable `TIMESTAMP(3)`
  columns on `"CartItem"`, `addedAt` and `updatedAt`, no default and NO backfill, because
  NULL means "unknown"). So the fourth `migrate deploy` now applies twelve migrations. It
  hit the P2022 trap on `CartItem`: the final client asks for both columns on every whole
  row. Four reads before the last deploy got a `select` (the four `findUnique` and the
  orphan `findMany` in `assertLocationMigrationsBeforeDrop`, the `findMany` in
  `assertDropUserScope`, the `findMany` in `seedSharedCartDuplicates`). **A second trap,
  after the deploy:** `assertSharedCarts` compares each row with its snapshot by
  `JSON.stringify`, so a whole row (now with two more keys) would read as "changed". Its
  `findMany` selects the snapshot's five columns. `assertCartItemTimes` runs fourth after
  the deploy, before `assertSharedCarts` writes any cart row: both columns on `"CartItem"`
  and not on `"Cart"`, nullable timestamps, no default, and every row from before the
  deploy reads NULL in both. **Verified on the test database, 2026-12-14.** The SQL matches
  `prisma migrate diff --from-schema-datamodel <the schema before> --to-schema-datamodel
  prisma/schema.prisma --script` exactly. `pnpm --filter server e2e:db:migrate` applied it
  to the local E2E database, and the cart and MCP cloud specs ran on it.
  **Twenty-one** entries since notes plan PR 1, task 1.2 (2026-12-08,
  `20261211000000_add_descriptions`, in the `last` group too: eight nullable `TEXT`
  columns and one backfill `UPDATE` of `"Item"."description"` from `"Item"."note"`). So
  the fourth `migrate deploy` now applies thirteen migrations. No P2022 trap: every Prisma
  read of the eight models before the last deploy already has a `select` (checked by hand
  on 2026-12-08: the reads in `assertHouseholdsBackfill`, `assertLocationMigrationsBeforeDrop`,
  `seedBetweenDeploys`, `assertDropUserScope` and the `seed*` steps), and the new items are
  written with raw SQL. The SQL is the output of `prisma migrate diff
  --from-schema-datamodel <the schema before> --to-schema-datamodel prisma/schema.prisma
  --script`, plus the backfill and the comments. **Verified on the test database, 2026-12-14.** `pnpm --filter server
  e2e:db:migrate` applied it to the local E2E database.
  **Twenty-two** entries since notes plan PR 2, task 2.2 (2026-12-08,
  `20261212000000_add_location_notes`, in the `last` group too: one new, empty table,
  `"LocationNote"`, that names only `"Location"`, `"Vendor"`, `"Shelf"` and `"Recipe"`, no
  seed step). So the fourth `migrate deploy` now applies fourteen migrations. The SQL is the
  output of `prisma migrate diff --from-schema-datamodel <the schema before>
  --to-schema-datamodel prisma/schema.prisma --script`, plus the comments. No P2022 trap: the
  table is new and the four back-relations add no column. `assertLocationNotes` runs last
  after the deploy: the 9 columns, exactly four `CASCADE` foreign keys, the UNIQUE
  `("locationId", "targetKey")` and the three plain indexes, the `23505` and `23503`
  refusals, and the cascades (a vendor delete takes only its own note; shelf, recipe, then
  location take the rest). `assertHouseholdLock`'s copy of `deleteHouseholdData` gained the
  `locationNote` line. **Verified on the test database, 2026-12-14.** `pnpm --filter server e2e:db:migrate` applied it to the local
  E2E database.
  **Twenty-three** entries since notes plan PR 8, task 8.2 (2026-12-10,
  `20261213000000_drop_item_note`, in the `last` group too: `ALTER TABLE "Item" DROP COLUMN
  "note"`, no seed step of its own). So the fourth `migrate deploy` now applies fifteen
  migrations. The SQL equals `prisma migrate diff --from-schema-datamodel <the schema
  before> --to-schema-datamodel prisma/schema.prisma --script`. **A drop in the `last`
  group kills every check after that deploy that reads the column** (the rule *An existing
  assertion can be killed by a later migration joining the list*, below): two blocks read
  `"Item"."note"`. `itemNotesBeforeDrop` reads each item's `note` with raw SQL BEFORE the
  last deploy; `assertItemNoteDropped` (fifth after the deploy) checks the column is gone,
  `"description"` is there and kept the seeded text, and `assertItemDescriptionBackfill`
  (sixth) compares every `"description"` with the saved `note`. The issue #335 block now
  checks `wikidataUrl` only. **Verified on the test database, 2026-12-14.** `pnpm --filter server e2e:db:migrate` applied it to
  the local E2E database (which every worktree shares: a worktree on an older `develop`
  gets `P2022` on `Item` reads in cloud E2E until it rebases).
  **Twenty-four** entries since catalog templates plan PR L1, task L1.2 (2026-12-10,
  `20261214000000_add_links`, in the `last` group too: `"links" JSONB NOT NULL DEFAULT
  '[]'` on `"Item"` and `"Vendor"`, ONE backfill `UPDATE` that copies a non-blank
  `"Item"."wikidataUrl"` (trimmed) as the item's one link `[{ "url": … }]`, and a guard
  that fails when an item with a non-blank `"wikidataUrl"` still has `'[]'`). It is the
  *constant default PLUS backfill PLUS guard* shape above: the `'[]'` default looks the
  same as "no link", so it could hide a missed row. So the fourth `migrate deploy` now
  applies sixteen migrations. The two `ALTER TABLE` lines equal `prisma migrate diff
  --from-schema-datamodel <the schema before> --to-schema-datamodel prisma/schema.prisma
  --script` (run with no database). No P2022 trap: every Prisma read of `Item` and
  `Vendor` before the last deploy already has a `select` (added for `names`), and the
  seed items are raw SQL. `seedItemLinks` writes four items (a URL, a URL with white
  space around it, a blank, NULL) before the deploy; `assertItemLinks` runs seventh after
  it: both columns `jsonb`, `NOT NULL`, default `'[]'`; none on `"ItemStock"`; the four
  items; every `"Item"` row's list follows its `"wikidataUrl"`; every `"Vendor"` reads
  `'[]'`; a `NULL` is refused with `23502`. The URL is NOT checked for `https` in SQL (an
  old web form took `http://`); a later write runs `linksForWrite`. **Verified on the test database, 2026-12-14.**
  `pnpm --filter server e2e:db:migrate` applied it to the local E2E database (real
  Postgres, the backfill and the guard included).
  **Twenty-five** entries since catalog templates plan PR N1b, task N1b.1 (2026-12-10,
  `20261215000000_add_reference_models`, in the `last` group too: three enums, five new,
  empty tables that name only `"Household"` and `"Item"`, and four hand-written CHECK
  constraints; no seed step). So the fourth `migrate deploy` now applies seventeen
  migrations. The `CREATE` statements equal `prisma migrate diff --from-schema-datamodel
  <the schema before> --to-schema-datamodel prisma/schema.prisma --script` (no database).
  **Two things are new here.** (1) The first CHECK constraints of the schema
  (`"Nutrient_one_parent"`, `"NutrientEffect_one_nutrient"`, `"NutrientEffect_one_effect"`,
  `"ItemNutrient_one_nutrient"`). Prisma has no syntax for a CHECK and does not read one,
  so `migrate diff` never shows them and `schema.prisma` names them in comments only.
  (2) "One link per nutrient and effect" WITHOUT `NULLS NOT DISTINCT`: one plain unique
  index per end shape (four on `"NutrientEffect"`, two on `"ItemNutrient"`). With the
  CHECKs, only the index of a row's own shape has both its end columns set, so together
  they equal one `NULLS NOT DISTINCT` index, and Prisma reads them (the design asked for
  `NULLS NOT DISTINCT`; it works on Neon's Postgres 17.12, but Prisma 6 cannot say it).
  No P2022 trap: the tables are new, and the two back-relations add no column.
  `assertReferenceModels` runs last after the deploy: the five tables, a `23514` for each
  CHECK, a `23505` for a second link in each of the four shapes, for a second item link
  (built-in and own) and for a second household version, and the cascades (an own nutrient
  takes only its links; the household the rest). `assertHouseholdLock`'s copy of
  `deleteHouseholdData` gained the five deletes. **Verified on the test database, 2026-12-14.** `pnpm --filter server
  e2e:db:migrate` applied it to the local E2E database, and the same CHECKs and unique
  keys were tried there by hand with `psql` inside a rolled-back transaction (each refused
  as above; two links of different nutrients were accepted).
  **Twenty-six** entries since catalog templates plan PR N1c-1 (2026-12-11,
  `20261216000000_add_reference_activity`, in the `last` group too: three `ALTER TYPE
  "ActivityAction" ADD VALUE` lines, `REFERENCE_OVERRIDDEN`, `REFERENCE_RESTORED`,
  `NUTRIENTS_CONVERTED`; no row changes). Postgres 12 and later allow `ADD VALUE` inside a
  transaction; the migration does not USE a new value in it. So the fourth `migrate
  deploy` now applies eighteen migrations. No new assertion in `verify-migration.ts`: an
  enum value has no data to check, and `nutrients-api.spec.ts` writes both new activity
  rows on the local E2E database. **Verified on the test database, 2026-12-14.** `pnpm --filter server e2e:db:migrate` applied it to the local E2E
  database.
  **Twenty-seven** entries since catalog templates plan PR M1 (2026-12-11,
  `20261217000000_add_name_suggestions`, in the `last` group too: three enums, one
  `ADD VALUE` (`NAMES_FILLED`), one new, empty table `"NameSuggestion"` with eight optional
  target columns, and the hand-written CHECK `"NameSuggestion_one_target"`
  (`num_nonnulls(…) = 1`). "One live row per target, field and language" uses N1b's idea:
  one plain unique index per target column, `(<target>, "field", "lang")`, so Prisma can
  name each key in an upsert (`itemId_field_lang`, …). So the fourth `migrate deploy` now
  applies nineteen migrations. `assertNameSuggestions` in `verify-migration.ts` checks it
  (added in plan PR N1d); it stopped on its first run on 2026-12-14 because it expected the
  old key, and it now checks the final key of the next entry. `pnpm --filter server
  e2e:db:migrate` applied it to the local E2E database, and `mcp-suggestions-api.spec.ts`
  writes and cascades rows there.
  **Twenty-eight** entries since catalog templates plan PR M1b (2026-12-13,
  `20261218000000_add_name_proposal_rejections`, in the `last` group too: one new, empty
  table `"NameProposalRejection"` with the same eight optional target columns, the enum
  `"NameSuggestionField"` of M1, one unique index per target column on
  `(<target>, "field", "lang", "text")`, and the hand-written CHECK
  `"NameProposalRejection_one_target"`). So the fourth `migrate deploy` now applies twenty
  migrations. No new assertion in `verify-migration.ts` (not run by an agent);
  `pnpm --filter server e2e:db:migrate` applied it to the local E2E database, and
  `mcp-suggestions-api.spec.ts` test 4 writes and cascades rows there.
  **Twenty-nine** entries since PR M1b's option A (2026-12-13,
  `20261219000000_name_suggestion_keep_rejected`, in the `last` group too): it drops the
  eight `(<target>, "field", "lang")` keys of `"NameSuggestion"`, adds the GENERATED column
  `"pendingSlot"` (`CASE WHEN "state" = 'pending' THEN TRUE END`, edited by hand after
  `migrate diff`, because Prisma 6 has no syntax for a generated column; the code never
  writes it) and two keys per target column, `(<target>, "field", "lang", "pendingSlot")`
  and `(<target>, "field", "lang", "text")`. No backfill: the old key allowed one row per
  slot. So the fourth `migrate deploy` now applies twenty-one migrations. Applied to the
  local E2E database (Postgres 17.12, the same as Neon). Section 4 of
  `assertNameSuggestions` checks it (the whole `last` group is deployed first, so the
  script sees only this final rule): a second pending row is refused (23505), rejected rows
  with other texts are accepted, the same text twice in a slot is refused (23505), and
  `pendingSlot` is true or NULL by state and refuses a written value (428C9).
  **Thirty** entries since the cart description plan PR 1 (2026-12-14,
  `20261220000000_add_cart_description`, in the `last` group too): `"Cart"."description"`
  is nullable text, `"Cart"."links"` is JSONB NOT NULL DEFAULT '[]'. No backfill. So the
  fourth `migrate deploy` now applies twenty-two migrations. The Cart read of `'no-vendor'`
  in `verify-migration.ts` runs before that deploy, so it got a `select` (the new Prisma
  client asks for the new columns and would stop with P2022). `assertCartDescription`
  checks the columns and that every old cart row reads NULL and `[]`. **Verified on the test database, 2026-12-14.**
  **Thirty-one** entries since vendor links plan PR V1b (2026-12-17,
  `20261221000000_add_link_suggestions`, in the `last` group too: the enum
  `"LinkSuggestionState"`, one `ADD VALUE` (`LINKS_ADDED`), and one new, empty table
  `"LinkSuggestion"` with the plain unique index `("vendorId", "urlKey")` and two `CASCADE`
  foreign keys). The SQL is the output of `prisma migrate diff --from-schema-datamodel <the
  schema before> --to-schema-datamodel prisma/schema.prisma --script`, made with no database.
  No new assertion in `verify-migration.ts` (not run by an agent). `pnpm --filter server
  e2e:db:migrate` applied it to the local E2E database, and
  `mcp-link-suggestions-api.spec.ts` writes, replaces (by the unique key) and cascades rows there.
  **Thirty-two** entries since location Items tab plan PR L1 (2026-12-18,
  `20261222000000_add_location_items_unstocked`, in the `last` group too: one `ADD VALUE`,
  `LOCATION_ITEMS_UNSTOCKED`). Made with `prisma migrate diff`, no database. No new assertion
  in `verify-migration.ts`. `pnpm --filter server e2e:db:migrate` applied it to the local E2E
  database, and `location-items-api.spec.ts` writes and reads the new action there.
  The history below said the list was in `scripts/verify-migration.ts`, as a `MIGRATIONS` list —
  **nine** entries since households H3b task B.3 (2026-11-15; eight on 2026-11-11). The
  ninth, `20261114000000_shared_carts`, is applied in a **fourth** `migrate deploy`, after
  `seedSharedCartDuplicates` writes duplicate cart rows that its unique index would refuse.
  The eight before it:
  `20260830000000_add_location_and_item_stock`,
  `20260916000000_add_location_to_log_and_cart`,
  `20260917000000_rekey_cart_to_location_vendor`,
  `20261004000000_drop_item_stock_state_columns` (cloud locations PR 5, three assertions),
  `20261008000000_add_item_note_and_wikidata_url` (cloud-parity PR B, issue #335, four
  assertions — see the additive section below) and
  `20261031000000_add_user` (households H2, a new empty `"User"` table, five checks),
  `20261104000000_add_households` (households H3a) and `20261111000000_drop_user_scope`
  (households H3a task 3.14). `add_households` is applied in a **second** `migrate deploy`,
  after a second seed step writes two `"User"` rows: the first seed runs before `add_user`,
  so it cannot write one. See `seedUsersBeforeHouseholds` in the script. `drop_user_scope`
  is applied in a **third** `migrate deploy`. Before it, the script asserts every block that
  reads `Location.userId` or `isDefault` (both are gone after it), then writes the rows the
  old server could write between the two deploys (`seedBetweenDeploys`).
  **Count the array rather than trusting this line.** It said **four** until 2026-10-08:
  ```bash
  grep -o "'2026[0-9]*_[a-z_]*'" apps/server/scripts/migrationDeploys.ts | wc -l   # 20 since cart_item_times (19 since add_access_tokens, 18 since add_household_stock_fresh_days, 17 since add_item_stock_last_checked_at, 16 since add_catalog_names, 15 since add_item_stock_is_active, 14 since add_item_consumable, 13 since H7b task M.1, 12 since H6b task K.1, 11 since H6 task J.1, 10 since H5b task G.1)
  ```
  (The command was `grep -c "^  '2026" apps/server/scripts/verify-migration.ts` until G.1. It
  prints 0 now.)
  **Add your new migration to a group in `migrationDeploys.ts`.** A
  migration missing from it is not parked, so `migrate reset` replays it against a database
  that has not yet seen the migrations it depends on. Add assertions for it too: without new
  assertions the script re-proves the old migration and says nothing about yours.
- **A column DROP inverts the usual assertion shape, and one assertion is not enough.** For
  an additive migration you assert the new column is **present**. For a drop you need two
  halves:
  1. the columns are **absent** from the table that lost them, and
  2. they are still **present** on the table that keeps them.

  `Item` and `ItemStock` declare the **same five field names**
  (`targetQuantity`, `refillThreshold`, `packedQuantity`, `unpackedQuantity`, `dueDate`), so
  checking one table alone passes just as happily against a migration that dropped them from
  the **wrong** table. Half 2 is the only assertion that can tell those two apart. PR 5 adds
  a third for the same reason in the other direction: `Item`.`consumeAmount` must **survive**,
  because it sits among the five in the model and is global configuration, not per-location
  state — that assertion catches a drop that took one column too many.

  Read the columns from `information_schema`, not with a `SELECT`. `SELECT "dueDate" FROM
  "Item"` throws Postgres `42703` before `assert` is reached, and a raw driver error is not
  the named `FAIL` the script exists to print. Cast both identifier columns with `::text` —
  `information_schema` uses the `sql_identifier` domain, which Prisma's raw mapper does not
  know.
- **An ADD COLUMN needs the same two halves, for the same reason.** "Assert the new column is
  present" is not enough when two tables share field names. The second half is: assert the
  column is **absent** from the table that must not have it.

  `20261008000000_add_item_note_and_wikidata_url` (issue #335) adds `note` and `wikidataUrl`
  to `Item`. (Notes PR 8 dropped `note` again, `20261213000000_drop_item_note`; the block
  now checks `wikidataUrl` only, because the drop runs in the same last deploy.) `Item` and `ItemStock` are the pair that shares field names here, so checking
  `Item` alone would pass just as happily against a migration that wrote
  `ALTER TABLE "ItemStock" ADD COLUMN` by mistake. Both fields are global item configuration,
  never per-location state, so `ItemStock` must not carry them.

  That migration's block in `verify-migration.ts` has **four** assertions per field, and the
  last two are worth copying for any nullable text column:

  | # | Assertion | What it catches |
  |---|---|---|
  | 1 | the column is on `Item` | the migration did nothing |
  | 2 | the column is **not** on `ItemStock` | the migration hit the wrong table |
  | 3 | `information_schema` reports `text` and `is_nullable = YES` | a `NOT NULL`, or the wrong type |
  | 4 | a row inserted with neither column set reads back `NULL`, not `''` | a `DEFAULT ''` on the column |

  Assertion 4 matters because `NULL` and `''` are **different stored values**. `NULL` means
  "no note was ever set", which is what local mode stores by leaving the optional field off
  the Dexie row. `''` would mean "the user typed a note and then cleared it". A `DEFAULT ''`
  would make every pre-existing row look like the second one. One more write-then-read
  assertion follows it, so assertion 4 cannot pass by the columns simply being unwritable.
- **An existing assertion can be killed by a later migration joining the list.** PR 5 had to
  delete `assert(items[0]?.targetQuantity === 3, …)`: once PR 5 is in `MIGRATIONS`, that
  `SELECT` throws `42703`. Following "add yours, and write assertions for it" literally would
  have left the script broken. When you add a migration, re-read every assertion already
  there.
- **The root `pnpm build` type-checks this script** — since 2026-10-07. `apps/server`'s
  `build` runs `tsc --noEmit && tsc -p tsconfig.scripts.json` before it bundles (see the root
  `CLAUDE.md`), and the second pass covers `scripts/`. Before that nothing ran it, so a type error here passed the whole gate.
  Proved by mutation: a deliberate `const x: number = "s"` gives
  `scripts/verify-migration.ts(698,7): error TS2322` and pnpm exits 2.
- **It is destructive**, and Prisma's own AI guardrail requires the user's real-time consent
  passed via `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`. Ask first.
- **It refuses to run** unless `TEST_DATABASE_URL` *and* `TEST_DIRECT_URL` both resolve — by
  parsed host + path, not string equality — to a different database from **every other
  environment variable whose name ends in `_URL`**. Guarding only the pooled URL is
  insufficient: **Prisma Migrate issues DDL through `directUrl`**, so that is the connection
  that actually drops the schema.

  The check (`assertNotAnotherDatabase`, with `databaseIdentity`) lives in
  `src/lib/databaseUrl.ts` since E2E speed plan task S.6 (2026-11-23), so the E2E server can
  share it. `scripts/databaseIsolation.ts` (issue #333) re-exports it, so
  `verify-migration.ts` imports it from there as before. It is unit-tested in
  `scripts/databaseIsolation.test.ts` — 15 tests, all against fabricated URLs. The script
  itself calls it at module top level, before any DDL. Since the same date the local E2E
  database variable, `E2E_LOCAL_DATABASE_URL`, ends in `_URL` too, so the guard also refuses
  a `TEST_*` URL that names the local E2E database.

  **It used to compare `DATABASE_URL` and `DIRECT_URL` only**, a hardcoded pair. The same
  `apps/server/.env` also holds `PROD_COPY_DATABASE_URL` and `PROD_COPY_DIRECT_URL`, so
  pasting one of those into `TEST_DATABASE_URL` dropped the schema of a copy of production
  without complaint. Measured 2026-10-08 with fabricated URLs: the old guard printed
  `OLD GUARD: allowed the run`; the new one throws
  `TEST_DATABASE_URL resolves to the same database (fake-host-prodcopy/dbProdCopy) as
  PROD_COPY_DATABASE_URL — refusing to run, this script drops the schema`.

  Two names are excluded from the comparison: `TEST_DATABASE_URL` and `TEST_DIRECT_URL`
  themselves. On Neon the pooled host and the direct host are often different names for the
  same database, so those two sharing an identity is a correct setup, not a mistake. Both are
  still checked as targets.

  A value that does not parse as a URL is skipped rather than crashing the run — an unrelated
  variable ending in `_URL` may hold anything, and `new URL()` throws on a malformed value.
- **It also proves two things that are not migrations** (households H3a). At the end of
  `main()`, after the migrations, `assertHouseholdsConstraints` proves the first sign-in claim
  race on real Postgres, and `assertHouseholdLock` (task 3.16) proves `lockHousehold`: two
  `deleteLocation` transactions on the last two locations, and `clearAllData` with
  `deleteLocation` at once. Both use two `PrismaClient`s and read `pg_blocking_pids` to SEE
  that the second transaction waits. Each keeps a copy of the code it proves, because
  `scripts/` must not import from `src`: the `updateMany` claim of `ensureHousehold`, the
  household lock, and the statements of `deleteLocation` and `clearAllData`.
  **When you change one of those in `src`, change the copy too**, or the proof stops being
  about the code that runs. Since households H6 task J.4 the lock copy is the `updateMany`
  of `lockHouseholdOrForbid` (it was the `update` of `lockHousehold`), both bodies read the
  household role after the lock, and `clearAllData`'s fourteen deletes are copied from
  `deleteHouseholdData` in `src/lib/household.ts`. **That changed script was run against the
  test database on 2026-11-20** (the main session, with the owner's consent, H6 plan task
  J.9 Step 2): the household delete across 17 tables and the household lock tests passed
  again, every line `ok`. (The lock proof was written on 2026-11-11; see the H3a runbook,
  section 8, for its first result.)
- **`RAISE NOTICE` lines do not show in its output.** Measured 2026-11-11: the `RAISE NOTICE`
  counts of `drop_user_scope` step 3 did not appear when the script ran `migrate deploy`. A
  rehearsal must count with plain SQL queries instead. The H3a runbook gives one query per
  cleanup kind.
- **Never point it at a copy of production.** For that, use an additive-only rehearsal:
  `migrate deploy` plus read-only assertions. See the *Production-data rehearsals* section of
  `docs/features/locations/2026-08-30-cloud-locations-design.md` §7. Since #333 the guard
  enforces this for the `PROD_COPY_*` variables, so it is no longer a written rule only.

### Prove the env override before you write to any copy

A rehearsal against a production copy redirects `DATABASE_URL` / `DIRECT_URL` at the copy for
one command. **Prove that redirect is real before the first write.** Run
`prisma migrate status` twice, once with the override and once without, and confirm the two
runs report **different hosts**.

If the override silently falls back, the migration is applied to the dev database and the
command still prints success. The rehearsal then reports green while having tested nothing,
which is worse than a failure. PR 3a's rehearsal (2026-09-17) did this check first; the
result is recorded in `docs/features/locations/cloud-locations-status.md`.

**To stop between two migrations on a copy, park the later one.** `prisma migrate deploy`
applies every pending migration. The H3a rehearsal needs counts AFTER `add_households` and
BEFORE `drop_user_scope`, so it moves the `drop_user_scope` folder to
`apps/server/.migration-under-test/` (in `.gitignore`) for one `migrate deploy`, then moves it
back and checks `git status`. See section 3.3 of
`docs/global/backend/2026-11-11-deploy-runbook-households-h3a.md`.

Two more rules from that run:

- **Use a fresh copy for every rehearsal.** A rehearsal writes to its target, so a copy that
  has already had a migration applied cannot rehearse the next one.
- **Check the assertion script as carefully as the migration.** One assertion there matched
  foreign keys with `LIKE '%locationId%'`, which also caught an unrelated FK from an earlier
  migration and reported a false FAIL. A green rehearsal with a broken assertion is worse
  than a red one.

## Deferred data repair: cloud items with `consumeAmount = 0`

**Status: deliberately not done (2026-08-24). Do this before cloud has real users.**

For roughly 24 hours (`6302ee97` → `9e323fa6`) `createItem` in
`src/resolvers/item.resolver.ts` defaulted `consumeAmount` to **0**, meaning
"unconfigured". The resolver always sends an explicit value, so Prisma's
`consumeAmount Float @default(1)` never applied — any cloud `Item` created in
that window holds a genuine `0` in Postgres.

Those rows are **broken, not merely unusual**: `ItemForm` refuses to save
`consumeAmount <= 0`, so a user cannot save that item's Info tab at all until
they fix the field by hand. Local mode repairs the equivalent rows in Dexie
**v17** (`apps/web/src/db/index.ts`); cloud has no counterpart, so the two data
modes currently diverge.

The repair, when it is time:

```sql
-- Count first. If this is 0, write no migration at all.
SELECT count(*) FROM "Item" WHERE "consumeAmount" = 0;

UPDATE "Item" SET "consumeAmount" = 1 WHERE "consumeAmount" = 0;
```

It is naturally idempotent and depends on no schema object a later migration
created, so it satisfies the golden rule above trivially. Run it against the
**dev** Neon endpoint first — dev and prod are different databases (see above),
and the cloud E2E suite shares dev.

Three things to get right:

- **No `createdAt` scoping.** Tempting, but worse: it would require
  reconstructing real deploy timestamps (not commit timestamps). Unnecessary
  anyway — no UI path can produce a `0`, because the form rejects it, so every
  `0` came from that window or from a direct API call.
- **Do NOT add a `CHECK` constraint forbidding 0.** The resolver deliberately
  uses `??`, not `||`, so an explicit `0` from a client is stored on purpose. A
  constraint would turn that into a 500 rather than a stored value. Keep the
  repair a one-off `UPDATE`.
- **This is safe only while `ItemForm` keeps its `consumeAmount > 0`
  validation.** The two decisions are coupled. Since 2026-08-24 the frontend
  treats `0` as a *meaningful* "no step size" value — it renders `step="any"`
  and suppresses rounding (`quantityStep` in `ItemForm.tsx`). `0` is therefore
  representable but not saveable. If that validation is ever dropped so users
  can genuinely choose "no step", a blanket `WHERE "consumeAmount" = 0` would
  be destroying real intent, and this repair must be reconsidered rather than
  run as written.

Unlike Dexie — one user's browser — this rewrites rows in a **shared,
multi-user** database. That is the reason it is cheap now (no real users) and
expensive later.
