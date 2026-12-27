// Verifies the migrations listed in migrationDeploys.ts against a REAL Postgres, because the
// resolver test suite runs entirely against a hand-written Prisma fake and
// cannot exercise SQL at all.
//
// Ten migrations are under test, applied in order:
//   1. 20260830000000_add_location_and_item_stock      (PR 1)  — Location, ItemStock
//   2. 20260916000000_add_location_to_log_and_cart     (PR 3a) — InventoryLog.locationId,
//      Cart.locationId
//   3. 20260917000000_rekey_cart_to_location_vendor    (PR 3b) — splits the shared
//      'no-vendor' cart, then re-keys Cart.id to `${locationId}:${vendorId}`
//   4. 20261004000000_drop_item_stock_state_columns    (PR 5)  — drops Item's five
//      stock state columns, whose home is now ItemStock
//   5. 20261008000000_add_item_note_and_wikidata_url   (#335)  — adds Item.note and
//      Item.wikidataUrl, both nullable
//   6. 20261031000000_add_user                         (households H2) — a new,
//      empty "User" table keyed by the Clerk user id
//   7. 20261104000000_add_households                   (households H3a) — Household,
//      HouseholdMember, LocationMember, User.householdSetupAt, and a nullable
//      householdId on Location and the six catalog models, filled in for every row
//   8. 20261111000000_drop_user_scope                  (households H3a, task 3.14) —
//      re-runs 7's backfill for rows written between the two deploys, cleans up
//      references that cross households, then sets householdId NOT NULL and
//      drops userId (seven tables) and Location.isDefault
//   9. 20261114000000_shared_carts                     (households H3b, task B.3) —
//      merges CartItem rows with the same (cartId, itemId), adds the unique
//      index on that pair, drops CartItem_cartId_idx, and drops Cart.userId
//  10. 20261118000000_add_household_invites            (households H5b, task G.1) —
//      a new, empty "HouseholdInvite" table and a nullable
//      "User"."activeHouseholdId". Additive only
//  11. 20261120000000_add_household_activity           (households H6, task J.1) —
//      one enum and a new, empty "HouseholdActivity" table. Additive only
//  12. 20261120100000_add_ownership_offers             (households H6b, task K.1) —
//      one enum and a new, empty "OwnershipOffer" table. Additive only
//  13. 20261122000000_add_location_preferences         (households H7b, task M.1) —
//      one enum, the nullable "User"."locationSort" and "Location"."dataUpdatedAt",
//      ONE backfill of "dataUpdatedAt" from "ItemStock", and a new, empty
//      "LocationPreference" table
//  14. 20261125000000_add_item_consumable              (2026-11-25) — a NOT NULL
//      "Item"."consumable" with DEFAULT true
//  15. 20261126000000_add_item_stock_is_active         (2026-11-26) — a NOT NULL
//      "ItemStock"."isActive" with DEFAULT true and ONE backfill UPDATE
//  16. 20261130000000_add_catalog_names                (catalog names PR 2, task S.2) —
//      "names" on the six catalog models and two unit maps on "Item", JSONB
//      NOT NULL DEFAULT '{}', the sort and template fill UPDATEs, and a guard
//  17. 20261207000000_add_item_stock_last_checked_at   (MCP plan PR 1b, task 1b.1) —
//      the nullable "ItemStock"."lastCheckedAt" and ONE backfill UPDATE from the
//      newest "InventoryLog"."occurredAt" of the same item at the same location
//  18. 20261208000000_add_household_stock_fresh_days   (MCP plan PR 1c, task 1c.3) —
//      a NOT NULL "Household"."stockFreshDays" with DEFAULT 1
//  19. 20261209000000_add_access_tokens                (MCP plan PR 2a, task 2a.1) —
//      a new, empty "AccessToken" table, CASCADE from "User" and "Household"
// Nineteen migrations, then. This count and the list in migrationDeploys.ts must agree.
// (It said "Eighteen" until MCP plan PR 2a, "Seventeen" until MCP plan PR 1c, and
// "Sixteen" until MCP plan PR 1b.)
// (It said "Thirteen" until catalog names PR 2, after 14 and 15 had been
// added without changing it. It said "Ten" until H7b task M.1, after H6 and H6b had added two more
// without changing it. It said "Eight" until H3b task B.3, and "Nine" until H5b task G.1, while
// the line above it already said "Eight" again.) The comment said "Four"
// for a while after entry 5 was added, so check the array rather than trusting
// this line.
// Migration 7 reads the "User" table that 6 creates. So it is applied in a
// second `migrate deploy`, after a second seed step writes two "User" rows.
// See seedUsersBeforeHouseholds below for why.
// Migration 8 is applied in a THIRD `migrate deploy`. Between 7 and 8 the
// script asserts every block that reads "userId" or "isDefault" (both are gone
// after 8), then writes what the OLD server could write between the two
// deploys in production. See seedBetweenDeploys.
// Migration 9 is applied in a FOURTH `migrate deploy`, after
// seedSharedCartDuplicates writes duplicate cart rows. Those rows cannot be
// written once 9 has run: its unique index refuses them.
// Migration 10 is applied by that same fourth deploy. It needs no seed step
// of its own: it only adds, and its one data claim ("every existing person
// reads NULL") is about the rows the earlier steps wrote. Because it is the
// last to run, every "User" read before the fourth deploy needs an explicit
// `select` (the Prisma client is generated from the final schema).
// Which migration goes in which deploy is listed in `migrationDeploys.ts`,
// and `migrationDeploys.test.ts` checks that list with no database.
// Migration 6 is not a location migration and depends on none of the others.
// It is parked with them anyway. Left unparked, `migrate reset` would apply it
// BEFORE migrations 1-5, which is not the order production applies them in.
// All of them must be parked together. Each one references what the previous one
// creates, so resetting with only some of them parked would fail at reset time.
// Migration 4 depends on 1 in the other direction too: it destroys the data
// that 1's backfill reads, so parking 4 alone would reset to a database where
// Item has no such columns and 1's backfill could not compile.
//
// Destructive: drops and recreates the public schema of TEST_DATABASE_URL —
// via TEST_DIRECT_URL, since Prisma Migrate always issues DDL through
// `directUrl` (see prisma/schema.prisma), never the pooled `url`.
// Refuses to run if TEST_DATABASE_URL or TEST_DIRECT_URL resolve — by parsed
// host + pathname, not raw string equality — to the same database as ANY other
// environment variable whose name ends in `_URL`. Raw equality would miss a
// pooled/direct or query-param variant of the same underlying database. The
// check lives in `scripts/databaseIsolation.ts` and is unit-tested in
// `scripts/databaseIsolation.test.ts`.
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Prisma, PrismaClient } from '@prisma/client'
import { assertNotAnotherDatabase } from './databaseIsolation.js'
import { MIGRATIONS, migrationsOfDeploy } from './migrationDeploys.js'

const TEST_URL = process.env.TEST_DATABASE_URL
const TEST_DIRECT = process.env.TEST_DIRECT_URL

if (!TEST_URL || !TEST_DIRECT) {
  throw new Error('TEST_DATABASE_URL and TEST_DIRECT_URL must be set (see .env.example)')
}

// The guard against dropping the wrong database's schema. Both TEST_* URLs are
// checked, because Prisma Migrate issues all DDL through `directUrl` and uses
// the pooled `url` only for the query engine — so checking only
// TEST_DATABASE_URL against the others (the original guard) misses the
// connection that actually issues the destructive DDL.
//
// See `scripts/databaseIsolation.ts` for which variables are compared and why,
// and `scripts/databaseIsolation.test.ts` for the cases it is proved against.
assertNotAnotherDatabase('TEST_DATABASE_URL', TEST_URL, process.env)
assertNotAnotherDatabase('TEST_DIRECT_URL', TEST_DIRECT, process.env)

const env = { ...process.env, DATABASE_URL: TEST_URL, DIRECT_URL: TEST_DIRECT }
const prisma = new PrismaClient({ datasources: { db: { url: TEST_URL } } })

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`)
  console.log(`  ok — ${message}`)
}

// The five columns PR 5 drops from "Item". "ItemStock" declares the same five
// names and keeps them — see the PR 5 assertions at the end of main().
const STOCK_STATE_COLUMNS = [
  'targetQuantity',
  'refillThreshold',
  'packedQuantity',
  'unpackedQuantity',
  'dueDate',
] as const

// The column names a table actually has, read from the catalog.
//
// A dropped column has to be checked this way round. `SELECT "dueDate" FROM
// "Item"` on a table without it throws Postgres 42703 before `assert` is ever
// reached, so the run fails with a raw driver error instead of a named FAIL —
// and a FAIL that names the column is the whole point of this script.
// The ::text casts matter: information_schema's columns are the
// `sql_identifier` domain, a type Prisma's raw-query mapper does not know.
async function columnNamesOf(table: string): Promise<Set<string>> {
  const rows = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name::text AS column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = ${table}
  `
  return new Set(rows.map((r) => r.column_name))
}

// One column's type and nullability, read from the catalog. Returns undefined
// when the column does not exist, so a caller can assert on "missing" without
// a raw driver error.
//
// Same two rules as `columnNamesOf` above: read the catalog rather than running
// a `SELECT` on a column that may not be there, and cast every identifier
// column with `::text`, because information_schema uses the `sql_identifier`
// domain and Prisma's raw-query mapper does not know it.
async function columnMetaOf(
  table: string,
  column: string,
): Promise<{ dataType: string; isNullable: string } | undefined> {
  const rows = await prisma.$queryRaw<{ data_type: string; is_nullable: string }[]>`
    SELECT data_type::text AS data_type, is_nullable::text AS is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name::text = ${table}
      AND column_name::text = ${column}
  `
  const row = rows[0]
  return row ? { dataType: row.data_type, isNullable: row.is_nullable } : undefined
}

// "Location" as it is BEFORE drop_user_scope, with the two columns that
// migration drops: "userId" and "isDefault". Read with raw SQL because the
// Prisma client is generated from the FINAL schema, which has neither, so
// `prisma.location` cannot select them. Only valid between add_households and
// drop_user_scope: the blocks that call it run in that window (see main()).
interface LegacyLocation {
  id: string
  name: string
  order: number
  isDefault: boolean
  userId: string
  householdId: string | null
}

async function legacyLocations(): Promise<LegacyLocation[]> {
  return prisma.$queryRaw<LegacyLocation[]>`
    SELECT "id", "name", "order", "isDefault", "userId", "householdId"
    FROM "Location" ORDER BY "userId", "id"
  `
}

async function legacyLocationsById(): Promise<Map<string, LegacyLocation>> {
  return new Map((await legacyLocations()).map((l) => [l.id, l]))
}

// "Cart" as it is BEFORE shared_carts, with the "userId" column that
// migration drops. Raw SQL for the same reason as `legacyLocations`: the
// Prisma client is generated from the FINAL schema, so `prisma.cart` cannot
// select "userId". Only valid before shared_carts.
interface LegacyCart {
  id: string
  userId: string
  locationId: string
  lastPurchasedAt: Date | null
}

async function legacyCarts(): Promise<LegacyCart[]> {
  return prisma.$queryRaw<LegacyCart[]>`
    SELECT "id", "userId", "locationId", "lastPurchasedAt" FROM "Cart" ORDER BY "id"
  `
}

// A fixture shaped like production BEFORE the migration: Item still carries
// its five state fields inline, and there is no Location table yet.
//
// THIRTEEN distinct users. Ten cover PR 1's union arms (one per arm, plus
// Item's two owners); three more (user-k, user-l, user-m) exist only to test
// PR 3b's 'no-vendor' split, and are described at the CartItem seed below.
//   user-a, user-b — Item (2 rows + 1 row)
//   user-c         — TagType only (owns no Item)
//   user-d         — Vendor only (standalone)
//   user-e         — Recipe only (standalone)
//   user-f         — Shelf only (standalone)
//   user-g         — Tag only (FK borrows tt-c's TagType, but the Tag row's
//                    OWN userId — what the backfill selects — is distinct)
//   user-h         — CartItem only (FKs borrow cart-i and item-a1; its own
//                    userId is distinct from both)
//   user-i         — Cart only (standalone)
//   user-j         — InventoryLog only (FK borrows item-a1; its own userId is
//                    distinct)
//   user-k         — owns the shared 'no-vendor' Cart, and one CartItem on it
//   user-l         — two CartItems on the shared 'no-vendor' Cart, owns no Cart
//   user-m         — owns 'cart-m' and one CartItem on it; nothing on the
//                    shared row (the control for phase A)
//
// Every one of the nine unioned tables (Item, TagType, Tag, Vendor, Recipe,
// Cart, CartItem, InventoryLog, Shelf) is exercised by an owner who appears
// in NO other table — deleting any single arm from the migration's UNION
// leaves exactly that user without a default location, and the coverage
// assertion below catches it.
const MILK_DUE_DATE = new Date('2026-09-15T00:00:00.000Z')

// Set on the shared 'no-vendor' cart. It belongs to user-k, who owns that row.
// Phase A must NOT create a second cart for user-k: phase B renames their row
// in place, so this timestamp has to survive. A split that created a fresh cart
// for the owner too would lose it (and would also collide on the primary key).
const SHARED_CART_LAST_PURCHASED_AT = new Date('2026-09-10T12:00:00.000Z')

async function seedFixture(): Promise<void> {
  console.log('Seeding thirteen-user pre-migration fixture (nine union arms + the PR 3b split)...')

  // Item — user-a (x2), user-b (x1). item-a1's refillThreshold (1) and
  // unpackedQuantity (5) are deliberately different values, so a swap between
  // those two columns in the backfill is catchable; its dueDate is
  // deliberately non-NULL, so a dropped/NULLed dueDate column is catchable.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Item" ("id","name","targetUnit","targetQuantity","refillThreshold","packedQuantity","unpackedQuantity","consumeAmount","expirationMode","dueDate","userId","createdAt","updatedAt")
    VALUES
      ('item-a1','Milk','package',3,1,2,5,1,'disabled','${MILK_DUE_DATE.toISOString()}','user-a',NOW(),NOW()),
      ('item-a2','Eggs','package',6,2,4,0,1,'disabled',NULL,'user-a',NOW(),NOW()),
      ('item-b1','Rice','package',1,1,1,0,1,'disabled',NULL,'user-b',NOW(),NOW())
  `)

  // TagType — user-c, who otherwise owns nothing.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "TagType" ("id","name","color","userId") VALUES ('tt-c','Storage','blue','user-c')
  `)

  // Vendor — user-d, standalone (no FK dependencies).
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Vendor" ("id","name","userId") VALUES ('vendor-d','Costco','user-d')
  `)

  // Recipe — user-e, standalone.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Recipe" ("id","name","userId") VALUES ('recipe-e','Pancakes','user-e')
  `)

  // Shelf — user-f, standalone.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Shelf" ("id","name","type","order","userId","createdAt","updatedAt")
    VALUES ('shelf-f','Fridge','vendor',0,'user-f',NOW(),NOW())
  `)

  // Tag — user-g. Its FK (typeId) borrows tt-c, but its own userId column —
  // what the backfill's UNION actually selects — is a distinct owner.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Tag" ("id","name","typeId","userId") VALUES ('tag-g','Cold','tt-c','user-g')
  `)

  // Cart — user-i (standalone) and user-a (who also owns items).
  // TWO owners on purpose. With one cart the "backfill picked the right
  // owner's location" assertion cannot fail: any constant location id would
  // satisfy it. See root CLAUDE.md, "Proving a Test Works".
  //
  // Plus the PR 3b fixture (see SHARED_CART_LAST_PURCHASED_AT below):
  //   'no-vendor' — the ONE shared row, owned by user-k. This is the leak
  //                 design §5 describes: the id is a literal, not a cuid, so
  //                 the first user to open it owned it for everybody.
  //   'cart-m'    — user-m's own vendor cart. user-m is the control: they have
  //                 cart items, but NONE on the shared row, so phase A must
  //                 leave them completely alone.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Cart" ("id","userId","lastPurchasedAt") VALUES
      ('cart-i','user-i',NULL),
      ('cart-a','user-a',NULL),
      ('no-vendor','user-k','${SHARED_CART_LAST_PURCHASED_AT.toISOString()}'),
      ('cart-m','user-m',NULL)
  `)

  // CartItem — user-h. FKs borrow cart-i and item-a1, but its own userId is
  // a distinct owner from both.
  //
  // Then the PR 3b split fixture. THREE users touch the shared 'no-vendor'
  // cart in different ways, because a one-user fixture cannot fail here:
  //
  //   user-k  owns the shared row AND has an item on it. Phase A must leave
  //           this pair alone; phase B renames their row to
  //           `${their locationId}:no-vendor` and their item follows.
  //   user-l  has TWO items on the shared row and owns NO cart. Phase A must
  //           create `${their locationId}:no-vendor` and move both items to it.
  //           This is the only assertion that can tell the split apart from
  //           "the re-key ran".
  //   user-m  has an item, but on their own cart. Untouched by phase A.
  //
  // TWO items for user-l, not one, so a split that moved only the first row
  // is catchable.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "CartItem" ("id","cartId","itemId","quantity","userId") VALUES
      ('cartitem-h','cart-i','item-a1',1,'user-h'),
      ('ci-k1','no-vendor','item-a1',2,'user-k'),
      ('ci-l1','no-vendor','item-a1',3,'user-l'),
      ('ci-l2','no-vendor','item-b1',4,'user-l'),
      ('ci-m1','cart-m','item-a1',5,'user-m')
  `)

  // InventoryLog — user-j and user-a. BOTH rows point at item-a1, which
  // user-a owns. Two things ride on that:
  //   - log-j's own userId (user-j) differs from its item's owner (user-a), so
  //     a backfill that joined through "Item"."userId" instead of
  //     "InventoryLog"."userId" puts log-j in user-a's location and the
  //     assertion goes red.
  //   - two logs with two different owners mean a backfill writing one
  //     constant location cannot pass either.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "InventoryLog" ("id","itemId","delta","quantity","occurredAt","userId") VALUES
      ('log-j','item-a1',1,3,NOW(),'user-j'),
      ('log-a','item-a1',2,5,NOW(),'user-a')
  `)
}

// The thirteen users seedFixture writes, each of whom owns data. Module scope
// because assertHouseholdsBackfill reads it as well as main().
const EXPECTED_USER_IDS = [
  'user-a', // Item
  'user-b', // Item
  'user-c', // TagType
  'user-d', // Vendor
  'user-e', // Recipe
  'user-f', // Shelf
  'user-g', // Tag
  'user-h', // CartItem
  'user-i', // Cart
  'user-j', // InventoryLog
  'user-k', // Cart + CartItem — owns the shared 'no-vendor' row (PR 3b)
  'user-l', // CartItem only — two items on the shared row (PR 3b)
  'user-m', // Cart + CartItem — the control, nothing on the shared row (PR 3b)
] as const

// The second seed step, for add_households (households H3a).
//
// seedFixture above runs BEFORE add_user, when there is no "User" table, so it
// cannot write a "User" row. But two of add_households' cases need one:
//
//   user-a      has data AND a "User" row, with a real name that contains an
//               apostrophe: "Ann O'Neil". The migration must keep this row and
//               its name (step 2 adds rows only for ids with no row), and the
//               household must be "Ann O'Neil's Household". Every other seeded
//               user has data and NO "User" row, so they get one named 'User'.
//               With only that kind of user, a migration that renamed every
//               user to 'User', or ignored existing rows, would still pass.
//   user-empty  has a "User" row and NO data at all (decision H2): a person who
//               signed in once and saved nothing. They must get a household and
//               exactly one 'Home' location. No other seeded user can show this,
//               because every one of them owns data, so each already has a
//               location from migration 1's backfill.
//
// So main() applies migrations 1-6, runs this, then applies add_households
// alone. This is the order production sees too: add_user is deployed, users
// sign in and get "User" rows, and only then does add_households run.
//
// Raw SQL on purpose. The Prisma client is generated from the FINAL schema, so
// prisma.user.create would ask for "householdSetupAt" in its RETURNING clause,
// and that column does not exist until add_households runs.
const NAMED_USER_ID = 'user-a'
const NAMED_USER_NAME = "Ann O'Neil"
const NO_DATA_USER_ID = 'user-empty'
const NO_DATA_USER_NAME = 'Nobody'

async function seedUsersBeforeHouseholds(): Promise<void> {
  console.log('Seeding two "User" rows before add_households (one with data, one without)...')
  await prisma.$executeRaw`
    INSERT INTO "User" ("id","displayName","createdAt","updatedAt") VALUES
      (${NAMED_USER_ID}, ${NAMED_USER_NAME}, NOW(), NOW()),
      (${NO_DATA_USER_ID}, ${NO_DATA_USER_NAME}, NOW(), NOW())
  `
}

// References that will cross households after the backfill, for the count
// query in add_households' step 8b. Before 2026-11-04 the server did not check
// that a reference named the caller's own row, so production may hold rows
// like these (docs/global/bugs/2026-11-04-bug-unscoped-catalog-writes.md).
//
// seedFixture already has one: tag-g (user-g) names tt-c (user-c) as its type.
// This step adds one more crossing row for each of the other four kinds, and a
// SAME-household row next to each kind as a control. A query that counted
// every row, not only crossing ones, would then report too many.
//
//   kind          crossing (counted)                     same household (not counted)
//   Tag.typeId    tag-g -> tt-c (seedFixture),           tag-c1, tag-c2 -> tt-c (all user-c)
//                 tag-a1, tag-a2 (user-a) -> tt-c (user-c)
//   Tag.parentId  tag-c1 (user-c) -> tag-g (user-g)      tag-c2 -> tag-c1 (both user-c)
//   ItemTag       item-a1 (user-a) + tag-g (user-g)      item-a1 + tag-a1 (both user-a)
//   ItemVendor    item-b1 (user-b) + vendor-d (user-d)   item-a1 + vendor-a (both user-a)
//   RecipeItem    recipe-e (user-e) + item-b1 (user-b)   recipe-a + item-a1 (both user-a)
//
// Tag.typeId counts 3 and every other kind 1, so a query that put one kind's
// count under another kind's label fails too.
//
// tag-a2 was added for drop_user_scope's cleanup (task 3.14, owner's choice
// A1): tag-a1 and tag-a2 are TWO tags of one household that use ONE foreign
// type, so the cleanup must make one copy of tt-c for user-a's household, not
// two. See assertDropUserScope.
//
// Only existing users, on purpose. A new user would add a "User" row, a
// household and a 'Home' location, and the backfill checks count those. And
// item-a2 gets no reference: the PR 1 block deletes it to test ONE cascade.
// No check deletes the households of user-a, -b, -c, -d, -e or -g, so these
// rows block nothing (a crossing Tag.typeId blocks deleting tt-c's household).
const EXPECTED_CROSS_HOUSEHOLD_COUNTS: Record<string, number> = {
  'Tag.typeId': 3,
  'Tag.parentId': 1,
  ItemTag: 1,
  ItemVendor: 1,
  RecipeItem: 1,
}

async function seedCrossHouseholdReferences(): Promise<void> {
  console.log('Seeding references that cross households after the backfill, and their controls...')
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Tag" ("id","name","typeId","userId","parentId") VALUES
      ('tag-a1','Fresh','tt-c','user-a',NULL),
      ('tag-a2','Ripe','tt-c','user-a',NULL),
      ('tag-c1','Chilled','tt-c','user-c','tag-g'),
      ('tag-c2','Frozen','tt-c','user-c','tag-c1')
  `)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "ItemTag" ("itemId","tagId") VALUES ('item-a1','tag-g'), ('item-a1','tag-a1')
  `)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Vendor" ("id","name","userId") VALUES ('vendor-a','Corner Shop','user-a')
  `)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "ItemVendor" ("itemId","vendorId") VALUES ('item-b1','vendor-d'), ('item-a1','vendor-a')
  `)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Recipe" ("id","name","userId") VALUES ('recipe-a','Omelette','user-a')
  `)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "RecipeItem" ("recipeId","itemId","defaultAmount") VALUES
      ('recipe-e','item-b1',1), ('recipe-a','item-a1',2)
  `)
}

// The count query of add_households' step 8b, read from the migration file
// between its two marker lines. Running the file's own text, not a copy, means
// this check tests the query the migration really runs.
function crossHouseholdQueryFromMigration(): string {
  const sql = readFileSync(join(migrationDir(HOUSEHOLDS_MIGRATION), 'migration.sql'), 'utf8')
  const begin = '-- cross-household-references:begin'
  const end = '-- cross-household-references:end'
  const from = sql.indexOf(begin)
  const to = sql.indexOf(end)
  if (from < 0 || to < from) {
    throw new Error(`FAIL: the markers "${begin}" and "${end}" are missing from ${HOUSEHOLDS_MIGRATION}`)
  }
  return sql.slice(from + begin.length, to)
}

// The seven tables that gain a nullable "householdId" in add_households, and
// the four tables that must NOT gain one. Cart, CartItem and InventoryLog keep
// "userId" (it means the author now), and ItemStock is scoped through its
// location. A migration that added the column to the wrong table would pass a
// "present" check alone (apps/server/prisma/CLAUDE.md, "An ADD COLUMN needs the
// same two halves").
const HOUSEHOLD_SCOPED_TABLES = [
  'Location',
  'Item',
  'Tag',
  'TagType',
  'Vendor',
  'Recipe',
  'Shelf',
] as const
const NOT_HOUSEHOLD_SCOPED_TABLES = ['ItemStock', 'Cart', 'CartItem', 'InventoryLog'] as const

// ══════════════════════════════════════════════════════════════════════
// 20261104000000 — households, part 1: the backfill (households H3a)
// ══════════════════════════════════════════════════════════════════════
//
// Read-only. main() calls this right after add_households is deployed, before
// any other block writes a row, and before drop_user_scope. It reads
// "Location"."userId" and "isDefault", which drop_user_scope removes, through
// `legacyLocations`. Fourteen users exist at this point: the thirteen
// seedFixture users, all with data, and user-empty, with a "User" row and no
// data. Of the thirteen, only user-a had a "User" row before the migration.
async function assertHouseholdsBackfill(): Promise<void> {
  console.log('add_households — the backfill:')
  const allUserIds = [...EXPECTED_USER_IDS, NO_DATA_USER_ID]

  // ── Step 2: a "User" row for every userId in the data ──
  //
  // An explicit `select` on every "User" read that runs before the LAST
  // deploy. The Prisma client is generated from the FINAL schema, so a read
  // with no `select` asks for "activeHouseholdId", which add_household_invites
  // adds, and Postgres refuses it (P2022) at this point.
  const users = await prisma.user.findMany({
    select: { id: true, displayName: true, householdSetupAt: true },
  })
  assert(
    users.length === allUserIds.length && allUserIds.every((id) => users.some((u) => u.id === id)),
    `there is one "User" row for each of the ${allUserIds.length} users and no other (read: ${users.length})`,
  )
  const namedUser = users.find((u) => u.id === NAMED_USER_ID)
  assert(
    namedUser?.displayName === NAMED_USER_NAME,
    `${NAMED_USER_ID}'s existing "User" row keeps its name "${NAMED_USER_NAME}" — the migration adds rows only for ids with no row (read: ${namedUser?.displayName})`,
  )
  const createdUsers = users.filter((u) => u.id !== NAMED_USER_ID && u.id !== NO_DATA_USER_ID)
  assert(
    createdUsers.length === EXPECTED_USER_IDS.length - 1 &&
      createdUsers.every((u) => u.displayName === 'User'),
    `the ${EXPECTED_USER_IDS.length - 1} users found only in the data get a "User" row named 'User' (decision H2)`,
  )

  // ── Step 3: one household per user, named after them, owned by them ──
  // An explicit `select` on every "Household" read that runs before the
  // LAST deploy, for the same reason as the "User" reads above: a read with
  // no `select` asks for "stockFreshDays", which
  // add_household_stock_fresh_days adds (MCP plan PR 1c).
  const households = await prisma.household.findMany({
    select: { id: true, name: true, ownerId: true, members: true },
  })
  assert(
    households.length === allUserIds.length,
    `one Household per "User" row: ${allUserIds.length} (read: ${households.length})`,
  )
  for (const user of users) {
    const own = households.filter((h) => h.ownerId === user.id)
    const household = own[0]
    const expectedName = `${user.displayName}'s Household`
    assert(
      own.length === 1 &&
        household?.name === expectedName &&
        household.members.length === 1 &&
        household.members[0]?.userId === user.id &&
        household.members[0]?.role === 'owner',
      `${user.id} has exactly one household, named "${expectedName}", and is its only member, with role owner (read: ${own.length} household(s), name ${household?.name}, members ${household?.members.map((m) => `${m.userId}/${m.role}`).join(', ')})`,
    )
  }
  const householdOfUser = new Map(households.map((h) => [h.ownerId, h.id]))

  // ── Step 7: every user is marked as set up ──
  assert(
    users.every((u) => u.householdSetupAt !== null),
    'every user with a household has householdSetupAt set, so first sign-in will not make a second one (decision H1)',
  )

  // ── Step 4: user-empty got exactly one 'Home'; nobody else got one ──
  const legacy = await legacyLocations()
  const homes = legacy.filter((l) => l.userId === NO_DATA_USER_ID)
  const home = homes[0]
  assert(
    homes.length === 1 &&
      home?.name === 'Home' &&
      home.order === 0 &&
      home.isDefault &&
      home.householdId === householdOfUser.get(NO_DATA_USER_ID),
    `${NO_DATA_USER_ID}, who has no data, gets exactly one location: 'Home', order 0, isDefault, in their own household (read: ${homes.map((l) => `${l.name}/${l.order}/${l.isDefault}`).join(', ')})`,
  )
  assert(
    (await prisma.location.count({ where: { name: 'Home' } })) === 1,
    "no user who already had a location gets a 'Home' as well",
  )

  // ── Step 5: the seven tables. No null householdId; each row is in its owner's household ──
  //
  // Each table has at least one seeded row, so these checks cannot pass on an
  // empty table. "Location" and "Item" have rows from several owners, so a
  // backfill that wrote one household into every row fails on them. The join
  // compares each row's household owner with the row's own "userId".
  // $queryRawUnsafe because a table name cannot be a bound parameter; the
  // names come from the constant list above, never from input.
  for (const table of HOUSEHOLD_SCOPED_TABLES) {
    const rows = await prisma.$queryRawUnsafe<{ total: bigint; nulls: bigint; wrong: bigint }[]>(`
      SELECT count(*) AS total,
             count(*) FILTER (WHERE t."householdId" IS NULL) AS nulls,
             count(*) FILTER (WHERE h."ownerId" IS DISTINCT FROM t."userId") AS wrong
      FROM "${table}" t
      LEFT JOIN "Household" h ON h."id" = t."householdId"
    `)
    const r = rows[0]
    assert(
      r !== undefined && r.total > 0n && r.nulls === 0n && r.wrong === 0n,
      `"${table}": every row has a householdId, and it is the household its userId owns (read: ${r?.total} rows, ${r?.nulls} null, ${r?.wrong} in the wrong household)`,
    )
  }

  // ── The column itself: nullable text on the seven, absent on the four ──
  for (const table of HOUSEHOLD_SCOPED_TABLES) {
    const meta = await columnMetaOf(table, 'householdId')
    assert(
      meta?.dataType === 'text' && meta?.isNullable === 'YES',
      `"${table}"."householdId" is nullable text until drop_user_scope (decision H16) (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
    assert(
      (await columnNamesOf(table)).has('userId'),
      `"${table}"."userId" is still there — add_households keeps it (decision H16)`,
    )
  }
  for (const table of NOT_HOUSEHOLD_SCOPED_TABLES) {
    assert(
      !(await columnNamesOf(table)).has('householdId'),
      `"${table}" has NO householdId — it is scoped through its location or keeps its userId`,
    )
  }

  // ── Step 6: every location has its owner as organizer, and no one else ──
  const ownerOf = new Map(legacy.map((l) => [l.id, l.userId]))
  // An explicit `select` on every "Location" read that runs before the LAST
  // deploy (households H7b task M.1). The Prisma client is generated from the
  // FINAL schema, so a read or a delete with no `select` asks for
  // "dataUpdatedAt", which add_location_preferences adds, and Postgres refuses
  // it (P2022) at this point. The same rule as for "User" in
  // assertHouseholdsBackfill.
  const locations = await prisma.location.findMany({ select: { id: true, members: true } })
  const badLocations = locations.filter(
    (l) =>
      l.members.length !== 1 ||
      l.members[0]?.userId !== ownerOf.get(l.id) ||
      l.members[0]?.role !== 'organizer',
  )
  assert(
    locations.length === allUserIds.length && badLocations.length === 0,
    `each of the ${allUserIds.length} locations has exactly one LocationMember: its own userId, as organizer${badLocations.length ? ` (wrong: ${badLocations.map((l) => l.id).join(', ')})` : ''}`,
  )

  // ── Step 8b: the count of references that cross households ──
  //
  // The migration reports these counts with RAISE NOTICE, which this script
  // cannot read. So it runs the same query, taken from the migration file, and
  // checks the counts against the rows seedCrossHouseholdReferences wrote. See
  // there for the crossing rows and the same-household controls.
  const crossRows = await prisma.$queryRawUnsafe<{ ref: string; n: number }[]>(
    crossHouseholdQueryFromMigration(),
  )
  const crossCounts = Object.fromEntries(crossRows.map((r) => [r.ref, Number(r.n)]))
  const expectedKinds = Object.keys(EXPECTED_CROSS_HOUSEHOLD_COUNTS).sort()
  assert(
    JSON.stringify(Object.keys(crossCounts).sort()) === JSON.stringify(expectedKinds) &&
      expectedKinds.every((k) => crossCounts[k] === EXPECTED_CROSS_HOUSEHOLD_COUNTS[k]),
    `step 8b's query counts only the references that cross households: ${JSON.stringify(EXPECTED_CROSS_HOUSEHOLD_COUNTS)} (read: ${JSON.stringify(crossCounts)})`,
  )
}

// ══════════════════════════════════════════════════════════════════════
// 20261104000000 — households, part 2: constraints and the race guard
// ══════════════════════════════════════════════════════════════════════
//
// These write rows, so main() calls this at the end, after drop_user_scope. Each check uses users
// and households it creates itself, except the owner-index check, which uses
// user-a's household and a new user.
async function assertHouseholdsConstraints(): Promise<void> {
  console.log('add_households — constraints and the first sign-in race guard:')

  // ── HouseholdMember_one_owner_key: one owner per household (decision H15) ──
  //
  // user-second has no row in user-a's household, so the primary key
  // (householdId, userId) cannot be what rejects the first insert. Only the
  // partial index can.
  const householdA = await prisma.household.findFirstOrThrow({ where: { ownerId: NAMED_USER_ID } })
  await prisma.user.create({ data: { id: 'user-second', displayName: 'Second' } })
  let secondOwnerCode: string | undefined
  try {
    await prisma.householdMember.create({
      data: { householdId: householdA.id, userId: 'user-second', role: 'owner' },
    })
  } catch (err) {
    secondOwnerCode = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined
  }
  assert(
    secondOwnerCode === 'P2002',
    `a second owner row for one household is rejected with P2002 (HouseholdMember_one_owner_key) (read: ${secondOwnerCode})`,
  )
  // The other half: the index is PARTIAL. A unique index on "householdId"
  // alone, or on ("householdId", "role"), would reject this second
  // non-owner row too, or a third.
  await prisma.householdMember.create({
    data: { householdId: householdA.id, userId: 'user-second', role: 'manager' },
  })
  assert(
    (await prisma.householdMember.count({ where: { householdId: householdA.id } })) === 2,
    'a second member who is NOT an owner is allowed — the index covers only role owner',
  )

  // ── The first sign-in race guard (decision H1) ──
  //
  // Two separate PrismaClients, so two separate database connections. One
  // client could run both transactions on one connection, one after the
  // other, and then nothing would race.
  //
  // Transaction A runs the claim and stays open. Transaction B then runs the
  // same claim. Postgres makes B wait for A's row lock. The script waits until
  // it can SEE that A is blocking B, and only then lets A commit. When A
  // commits, B re-checks its WHERE against the committed row and matches 0
  // rows.
  //
  // Each transaction reads its own backend pid with pg_backend_pid() as its
  // first statement. Inside the transaction on purpose: with a pooled
  // connection, the backend is fixed only for the length of one transaction.
  // The script then polls pg_blocking_pids(pid of B) until it contains the pid
  // of A. That names this exact pair. Counting "any lock not granted" in
  // pg_locks would also count a wait in some other session on the shared test
  // database.
  const raceUserId = 'user-race'
  await prisma.user.create({ data: { id: raceUserId, displayName: 'Race' } })
  const clientA = new PrismaClient({ datasources: { db: { url: TEST_URL } } })
  const clientB = new PrismaClient({ datasources: { db: { url: TEST_URL } } })
  let releaseA: () => void = () => {}
  try {
    await Promise.all([clientA.$connect(), clientB.$connect()])
    const aMayCommit = new Promise<void>((resolve) => {
      releaseA = resolve
    })
    let reportPidA: (pid: number) => void = () => {}
    const aClaimed = new Promise<number>((resolve) => {
      reportPidA = resolve
    })
    let reportPidB: (pid: number) => void = () => {}
    const bStarted = new Promise<number>((resolve) => {
      reportPidB = resolve
    })
    const txOptions = { maxWait: 10_000, timeout: 30_000 }
    const backendPid = async (tx: Prisma.TransactionClient): Promise<number> => {
      const rows = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
      const pid = rows[0]?.pid
      if (typeof pid !== 'number') throw new Error(`FAIL: pg_backend_pid() returned ${String(pid)}`)
      return pid
    }
    // The claim, written exactly as ensureHousehold in src/lib/household.ts
    // writes it: Prisma's updateMany with the same where. scripts/ must not
    // import from src, so the call is repeated here. Keep the two the same.
    // If ensureHousehold's claim changes, change this one too, or this proof
    // stops being about the code that runs.
    const claim = (tx: Prisma.TransactionClient) =>
      tx.user.updateMany({
        where: { id: raceUserId, householdSetupAt: null },
        data: { householdSetupAt: new Date() },
      })

    const txA = clientA.$transaction(async (tx) => {
      const pid = await backendPid(tx)
      const { count } = await claim(tx)
      reportPidA(pid)
      await aMayCommit
      return count
    }, txOptions)
    // txA cannot finish before releaseA() is called, so if it wins this race
    // it failed, and the race passes its error on.
    const pidA = await Promise.race([aClaimed, txA])

    let bSettled = false
    const txB = clientB.$transaction(async (tx) => {
      reportPidB(await backendPid(tx))
      const { count } = await claim(tx)
      return count
    }, txOptions)
    txB.then(
      () => {
        bSettled = true
      },
      () => {
        bSettled = true
      },
    )
    // Same shape as above: if txB settles first, it failed before its pid.
    const pidB = await Promise.race([bStarted, txB])

    // At most 50 polls, 200 ms apart: about 10 seconds.
    let aBlocksB = false
    let polls = 0
    for (; polls < 50 && !aBlocksB && !bSettled; polls++) {
      const rows = await prisma.$queryRaw<{ blocked: boolean }[]>`
        SELECT ${pidA}::int = ANY(pg_blocking_pids(${pidB}::int)) AS blocked`
      aBlocksB = rows[0]?.blocked === true
      if (!aBlocksB) await new Promise((resolve) => setTimeout(resolve, 200))
    }
    assert(
      aBlocksB,
      aBlocksB
        ? `the second claim (pid ${pidB}) WAITED for the first transaction (pid ${pidA}), so the two really overlapped`
        : `the second claim (pid ${pidB}) was never seen blocked by the first transaction (pid ${pidA}) after ${polls} polls, about ${polls * 0.2} s. ${bSettled ? 'B finished before A committed, so the claim did not wait for the row lock.' : 'B is still running: it may be waiting on something else.'}`,
    )

    releaseA()
    const [countA, countB] = await Promise.all([txA, txB])
    assert(
      countA === 1 && countB === 0,
      `exactly one of two overlapping claims wins: the first updates 1 row, the second 0 (read: ${countA} and ${countB})`,
    )
    const raced = await prisma.user.findUniqueOrThrow({ where: { id: raceUserId } })
    assert(raced.householdSetupAt !== null, 'the claimed user has householdSetupAt set')
  } finally {
    releaseA()
    await Promise.all([clientA.$disconnect(), clientB.$disconnect()])
  }

  // ── Deleting a household deletes everything in it ──
  //
  // Every householdId foreign key is ON DELETE CASCADE, and the tables below
  // them cascade from those rows. "Tag_typeId_fkey" is NO ACTION (changed from
  // RESTRICT in this migration): the type and its tags go in the same
  // statement. Since H3a task 3.10, `/e2e/cleanup` deletes households too,
  // but it deletes every child row itself first, so it never relies on the
  // cascade. Until H6 this is the only place the cascade itself runs.
  //
  // The fixture has at least one row in each of the 17 tables a household
  // reaches, including a tag with a parent tag. For each table the check:
  //   1. collects the ids of this household's rows BEFORE the delete, and
  //      requires at least one (so no table can pass by being empty);
  //   2. after the delete, counts rows by those ids, which must be 0. By id,
  //      not by householdId: a foreign key that set householdId to NULL instead
  //      of cascading would leave rows that a householdId filter cannot see;
  //   3. checks the table's total went down by exactly that many, so the
  //      cascade removed nothing from other households.
  const cascadeUser = 'user-cascade'
  await prisma.user.create({ data: { id: cascadeUser, displayName: 'Cascade' } })
  const doomed = await prisma.household.create({
    data: {
      name: "Cascade's Household",
      ownerId: cascadeUser,
      members: { create: { userId: cascadeUser, role: 'owner' } },
    },
  })
  // The six catalog models and "Location" carry only "householdId" since
  // drop_user_scope. "CartItem" and "InventoryLog" keep "userId"; "Cart" has
  // none since shared_carts (this runs after it).
  const scope = { householdId: doomed.id }
  const tagType = await prisma.tagType.create({ data: { name: 'Kind', color: 'red', ...scope } })
  const parentTag = await prisma.tag.create({ data: { name: 'Dairy', typeId: tagType.id, ...scope } })
  const childTag = await prisma.tag.create({
    data: { name: 'Cheese', typeId: tagType.id, parentId: parentTag.id, ...scope },
  })
  const item = await prisma.item.create({ data: { name: 'Butter', targetUnit: 'package', ...scope } })
  await prisma.itemTag.create({ data: { itemId: item.id, tagId: childTag.id } })
  const vendor = await prisma.vendor.create({ data: { name: 'Shop', ...scope } })
  await prisma.itemVendor.create({ data: { itemId: item.id, vendorId: vendor.id } })
  const recipe = await prisma.recipe.create({ data: { name: 'Toast', ...scope } })
  await prisma.recipeItem.create({ data: { recipeId: recipe.id, itemId: item.id, defaultAmount: 1 } })
  await prisma.shelf.create({ data: { name: 'Top', type: 'manual', order: 0, itemIds: [], ...scope } })
  // A top location names itself as its top (add_location_tree). This block
  // runs after the last deploy, so the column is there.
  const location = await prisma.location.create({
    data: {
      id: 'loc-cascade-cellar',
      topLocationId: 'loc-cascade-cellar',
      name: 'Cellar',
      order: 0,
      ...scope,
      members: { create: { userId: cascadeUser, role: 'organizer' } },
    },
  })
  await prisma.itemStock.create({ data: { itemId: item.id, locationId: location.id } })
  const cart = await prisma.cart.create({
    data: { id: `${location.id}:no-vendor`, locationId: location.id },
  })
  await prisma.cartItem.create({ data: { cartId: cart.id, itemId: item.id, quantity: 1, userId: cascadeUser } })
  await prisma.inventoryLog.create({
    data: { itemId: item.id, locationId: location.id, delta: 1, quantity: 1, occurredAt: new Date(), userId: cascadeUser },
  })

  // One entry per table: how to count all its rows, and how to count this
  // household's rows by the ids collected before the delete.
  const h = doomed.id
  const ids = {
    tagTypes: (await prisma.tagType.findMany({ where: { householdId: h } })).map((r) => r.id),
    tags: (await prisma.tag.findMany({ where: { householdId: h } })).map((r) => r.id),
    items: (await prisma.item.findMany({ where: { householdId: h } })).map((r) => r.id),
    vendors: (await prisma.vendor.findMany({ where: { householdId: h } })).map((r) => r.id),
    recipes: (await prisma.recipe.findMany({ where: { householdId: h } })).map((r) => r.id),
    shelves: (await prisma.shelf.findMany({ where: { householdId: h } })).map((r) => r.id),
    locations: (await prisma.location.findMany({ where: { householdId: h } })).map((r) => r.id),
  }
  const carts = (await prisma.cart.findMany({ where: { locationId: { in: ids.locations } } })).map((r) => r.id)
  const cartItems = (await prisma.cartItem.findMany({ where: { cartId: { in: carts } } })).map((r) => r.id)
  const logs = (await prisma.inventoryLog.findMany({ where: { locationId: { in: ids.locations } } })).map(
    (r) => r.id,
  )
  const tables: Record<string, { total: () => Promise<number>; mine: () => Promise<number> }> = {
    Household: { total: () => prisma.household.count(), mine: () => prisma.household.count({ where: { id: h } }) },
    HouseholdMember: {
      total: () => prisma.householdMember.count(),
      mine: () => prisma.householdMember.count({ where: { householdId: h } }),
    },
    TagType: { total: () => prisma.tagType.count(), mine: () => prisma.tagType.count({ where: { id: { in: ids.tagTypes } } }) },
    Tag: { total: () => prisma.tag.count(), mine: () => prisma.tag.count({ where: { id: { in: ids.tags } } }) },
    Item: { total: () => prisma.item.count(), mine: () => prisma.item.count({ where: { id: { in: ids.items } } }) },
    ItemTag: { total: () => prisma.itemTag.count(), mine: () => prisma.itemTag.count({ where: { itemId: { in: ids.items } } }) },
    Vendor: { total: () => prisma.vendor.count(), mine: () => prisma.vendor.count({ where: { id: { in: ids.vendors } } }) },
    ItemVendor: {
      total: () => prisma.itemVendor.count(),
      mine: () => prisma.itemVendor.count({ where: { itemId: { in: ids.items } } }),
    },
    Recipe: { total: () => prisma.recipe.count(), mine: () => prisma.recipe.count({ where: { id: { in: ids.recipes } } }) },
    RecipeItem: {
      total: () => prisma.recipeItem.count(),
      mine: () => prisma.recipeItem.count({ where: { recipeId: { in: ids.recipes } } }),
    },
    Shelf: { total: () => prisma.shelf.count(), mine: () => prisma.shelf.count({ where: { id: { in: ids.shelves } } }) },
    Location: {
      total: () => prisma.location.count(),
      mine: () => prisma.location.count({ where: { id: { in: ids.locations } } }),
    },
    LocationMember: {
      total: () => prisma.locationMember.count(),
      mine: () => prisma.locationMember.count({ where: { locationId: { in: ids.locations } } }),
    },
    ItemStock: {
      total: () => prisma.itemStock.count(),
      mine: () => prisma.itemStock.count({ where: { locationId: { in: ids.locations } } }),
    },
    Cart: { total: () => prisma.cart.count(), mine: () => prisma.cart.count({ where: { id: { in: carts } } }) },
    CartItem: { total: () => prisma.cartItem.count(), mine: () => prisma.cartItem.count({ where: { id: { in: cartItems } } }) },
    InventoryLog: {
      total: () => prisma.inventoryLog.count(),
      mine: () => prisma.inventoryLog.count({ where: { id: { in: logs } } }),
    },
  }
  const before: Record<string, { total: number; mine: number }> = {}
  for (const [name, t] of Object.entries(tables)) before[name] = { total: await t.total(), mine: await t.mine() }
  const emptyBefore = Object.entries(before).filter(([, b]) => b.mine === 0)
  assert(
    emptyBefore.length === 0 && before.Tag?.mine === 2,
    `the household to delete has rows in all ${Object.keys(tables).length} tables, and two tags, one the parent of the other${emptyBefore.length ? ` (empty: ${emptyBefore.map(([k]) => k).join(', ')})` : ''}`,
  )

  let deleteError: string | undefined
  try {
    await prisma.household.delete({ where: { id: h } })
  } catch (err) {
    deleteError = err instanceof Error ? err.message : String(err)
  }
  assert(deleteError === undefined, `deleting the household succeeds (error: ${deleteError})`)

  const wrong: string[] = []
  for (const [name, t] of Object.entries(tables)) {
    const b = before[name]
    const mine = await t.mine()
    const total = await t.total()
    if (b === undefined || mine !== 0 || total !== b.total - b.mine) {
      wrong.push(`${name}: ${mine} of its ${b?.mine} rows left, total ${b?.total} -> ${total}`)
    }
  }
  assert(
    wrong.length === 0,
    `deleting a household deletes every one of its rows in all ${Object.keys(tables).length} tables, and no row of any other household${wrong.length ? ` (wrong: ${wrong.join('; ')})` : ''}`,
  )
  assert(
    (await prisma.user.count({ where: { id: cascadeUser } })) === 1,
    'the owner\'s "User" row survives — a household delete never deletes a person',
  )
}

// ══════════════════════════════════════════════════════════════════════
// PR 1, PR 3a and PR 3b — read BEFORE drop_user_scope
// ══════════════════════════════════════════════════════════════════════
//
// These blocks prove which location each row of the oldest migrations went
// to, and they do it by the location's "userId" and "isDefault". Both columns
// are gone after drop_user_scope, and that migration's cleanup deletes most
// of the cart items and one log these blocks check (they name another
// account's item: the PR 3a and PR 3b fixtures need that). So main() runs
// this between add_households and drop_user_scope. It reads the two columns
// through `legacyLocations`, and writes only deletes, which the Prisma client
// of the final schema can still do.
async function assertLocationMigrationsBeforeDrop(): Promise<void> {
  const legacy = await legacyLocationsById()

  // add_households (H3a) adds exactly ONE location: user-empty's 'Home', for
  // the "User" row with no data. That row is not PR 1's work, so it is set
  // aside here, and the block below checks PR 1's backfill as before. The
  // count check first makes sure it is the only row set aside: a stray extra
  // location for any of the thirteen would still fail the assertions below.
  // assertHouseholdsBackfill checks the 'Home' row itself.
  const allLocations = await legacyLocations()
  const locations = allLocations.filter((l) => l.userId !== NO_DATA_USER_ID)
  assert(
    allLocations.length === locations.length + 1,
    `exactly one Location belongs to ${NO_DATA_USER_ID}, the user add_households gave a 'Home' (read: ${allLocations.length - locations.length})`,
  )
  assert(
    locations.length === EXPECTED_USER_IDS.length,
    `one Location per user across all ${EXPECTED_USER_IDS.length} users (all nine union arms plus Item)`,
  )
  assert(
    locations.every((l) => l.isDefault && l.order === 0 && l.name === 'My Home'),
    'every seeded Location is the default, order 0, named My Home',
  )
  assert(
    new Set(locations.map((l) => l.userId)).size === EXPECTED_USER_IDS.length,
    `${EXPECTED_USER_IDS.length} distinct userIds among the Location rows (structural invariant, not independently falsifiable: given assertion 2 above — every row isDefault — the partial unique index already forbids two rows sharing a userId; kept as a sanity check, not as evidence of correct scoping)`,
  )
  assert(
    EXPECTED_USER_IDS.every((userId) => locations.some((l) => l.userId === userId)),
    'every one of the nine union-arm owners (Item, TagType, Tag, Vendor, Recipe, Cart, CartItem, InventoryLog, Shelf) got a default location — deleting any single arm from the UNION leaves exactly that owner missing one',
  )

  const stocks = await prisma.itemStock.findMany({
    // A `select`, not all columns: this runs BEFORE the last deploy, so
    // "ItemStock"."isActive" (add_item_stock_is_active) is not there yet, and
    // the client built from the final schema would ask for it (P2022). For the
    // same reason the location gives only its id: "dataUpdatedAt" is not
    // there yet either (see assertHouseholdsBackfill). Nothing below reads
    // the relation.
    select: {
      itemId: true,
      locationId: true,
      targetQuantity: true,
      refillThreshold: true,
      packedQuantity: true,
      unpackedQuantity: true,
      dueDate: true,
      location: { select: { id: true } },
    },
    orderBy: { itemId: 'asc' },
  })
  assert(stocks.length === 3, 'one ItemStock per Item')
  assert(
    stocks.every((s) => legacy.get(s.locationId)?.isDefault === true),
    'every ItemStock sits under its default location (structural invariant in THIS fixture: no non-default Location exists yet when Backfill 2 runs, so this cannot go red on its own and is NOT evidence for the `AND l."isDefault"` JOIN filter — see the migration-check report for why that filter is unfalsifiable within a single migration file)',
  )
  // The scoping assertion that a single-user fixture could not make.
  const rice = stocks.find((s) => s.itemId === 'item-b1')
  assert(legacy.get(rice?.locationId ?? '')?.userId === 'user-b', "user-b's item is stocked under user-b's location")
  const milk = stocks.find((s) => s.itemId === 'item-a1')
  assert(legacy.get(milk?.locationId ?? '')?.userId === 'user-a', "user-a's item is stocked under user-a's location")
  assert(
    milk?.targetQuantity === 3 &&
      milk?.refillThreshold === 1 &&
      milk?.packedQuantity === 2 &&
      milk?.unpackedQuantity === 5 &&
      milk?.dueDate?.toISOString() === MILK_DUE_DATE.toISOString(),
    'all five state fields (targetQuantity, refillThreshold, packedQuantity, unpackedQuantity, dueDate) copied verbatim — refillThreshold/unpackedQuantity use distinct values so a field swap is catchable, and dueDate is non-NULL so a dropped/nulled column is catchable',
  )

  // There used to be an assertion here that "Item"."targetQuantity" still read
  // 3 — "dropped in PR 5, not here". PR 5 is now in this script's MIGRATIONS
  // list, so the column is gone by the time the assertions run and that
  // SELECT would throw 42703. It is replaced, inverted, by the PR 5 block in
  // main(). The `milk` assertion above is what proves the
  // five values survived the drop: they are read off "ItemStock", their new
  // home, after PR 5 has removed "Item"'s copy.

  // Two checks of PR 1's partial unique index "Location_one_default_per_user_key"
  // stood here: a second default for one user fails with P2002, and a second
  // NON-default location is allowed. drop_user_scope (households H3a task
  // 3.14) drops the index with the "isDefault" column, so both were replaced
  // by assertDropUserScope's "the column and the index are gone" checks.

  // ItemStock_itemId_locationId_key must actually be enforced.
  //
  // Raw SQL, not `prisma.itemStock.create`. This runs before the last deploy,
  // so "ItemStock"."isActive" is not there yet. Prisma 6 writes the
  // `@default(true)` value into its own INSERT, so a Prisma create fails with
  // P2022 (missing column) before the unique key is reached, even with a
  // `select` (measured 2026-11-27). The row gets a new id, so the only key it
  // can break is (itemId, locationId).
  const duplicateCode = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "ItemStock"
        ("id","itemId","locationId","targetQuantity","refillThreshold",
         "packedQuantity","unpackedQuantity","updatedAt")
      VALUES ('dup-stock-check', ${milk!.itemId}, ${milk!.locationId}, 0, 0, 0, 0, NOW())
    `,
  )
  assert(
    duplicateCode === '23505',
    `a duplicate (itemId, locationId) ItemStock is refused with 23505 (ItemStock_itemId_locationId_key) (read: ${duplicateCode ?? 'no error'})`,
  )

  // FK cascade: deleting a Location must cascade-delete its ItemStock rows.
  const riceLocationId = rice!.locationId
  // `select`: a delete returns the row, and "dataUpdatedAt" is not there yet.
  await prisma.location.delete({ where: { id: riceLocationId }, select: { id: true } })
  assert(
    (await prisma.itemStock.count({ where: { locationId: riceLocationId } })) === 0,
    'deleting a Location cascades to delete its ItemStock rows',
  )

  // ══════════════════════════════════════════════════════════════════════
  // PR 3a — InventoryLog.locationId and Cart.locationId
  // ══════════════════════════════════════════════════════════════════════

  // The backfill reached every row. Both columns are NOT NULL by now, so a
  // missed row would have failed the migration itself; these assertions are
  // about WHICH location each row got.
  const logs = await prisma.inventoryLog.findMany({
    // Only the id, for the same reason as the ItemStock read above.
    include: { location: { select: { id: true } } },
    orderBy: { id: 'asc' },
  })
  assert(logs.length === 2, 'both seeded InventoryLog rows survive the migration')

  const logA = logs.find((l) => l.id === 'log-a')
  const logJ = logs.find((l) => l.id === 'log-j')
  assert(
    legacy.get(logA?.locationId ?? '')?.userId === 'user-a' && legacy.get(logA?.locationId ?? '')?.isDefault === true,
    "user-a's log is backfilled to user-a's default location",
  )
  assert(
    legacy.get(logJ?.locationId ?? '')?.userId === 'user-j' && legacy.get(logJ?.locationId ?? '')?.isDefault === true,
    "user-j's log is backfilled to user-j's default location — NOT user-a's, even though the log's item (item-a1) belongs to user-a. This is what catches a backfill that joins through Item instead of through InventoryLog.userId",
  )
  assert(
    logA?.locationId !== logJ?.locationId,
    'the two logs landed in DIFFERENT locations — a backfill writing one constant location id fails here',
  )

  // PR 3b re-keys Cart.id, so these rows can no longer be found by their seeded
  // ids. Each of the five users below owns exactly one cart, so `userId` is an
  // unambiguous handle that survives the re-key.
  //
  // Read with raw SQL (`legacyCarts`): "Cart"."userId" is still in the
  // database here, but the Prisma client no longer knows it since
  // shared_carts.
  const carts = await legacyCarts()

  const cartA = carts.find((c) => c.userId === 'user-a')
  const cartI = carts.find((c) => c.userId === 'user-i')
  assert(
    legacy.get(cartA?.locationId ?? '')?.userId === 'user-a' && legacy.get(cartI?.locationId ?? '')?.userId === 'user-i',
    "each cart is backfilled to its OWN owner's default location",
  )
  assert(
    cartA?.locationId !== cartI?.locationId,
    'the two carts landed in DIFFERENT locations — a constant location id fails here',
  )

  // ══════════════════════════════════════════════════════════════════════
  // PR 3b — the 'no-vendor' split and the Cart.id re-key
  // ══════════════════════════════════════════════════════════════════════

  // ── Counts ──
  //
  // Seeded: 4 carts ('cart-a', 'cart-i', 'no-vendor', 'cart-m') and 5 cart
  // items. Phase A adds exactly ONE cart, user-l's, because user-l is the only
  // user with items on the shared row who does not own it. No cart item is
  // created or destroyed by either phase.
  //
  // NOTE: the PR 3b plan's assertion table says "Cart and cart-item counts are
  // unchanged". That is true of the production rehearsal, where phase A does
  // nothing (0 accounts have items on the shared row), but it is NOT true here
  // and must not be: a fixture where the cart count is unchanged is a fixture
  // where phase A did nothing.
  assert(
    carts.length === 5,
    'cart count is 4 seeded + 1 created by the split (user-l) = 5 — an unchanged count here would mean phase A did nothing',
  )
  assert(
    (await prisma.cartItem.count()) === 5,
    'cart-item count is unchanged at 5 — the split moves rows, it never creates or drops one',
  )

  // ── The shared row is gone under its old id ──
  assert(
    (await prisma.cart.findUnique({ where: { id: 'no-vendor' }, select: { id: true } })) === null,
    "no Cart row is left under the literal id 'no-vendor' — that literal was shared by every user, which is the leak design §5 describes",
  )

  // ── Each user's items point at THEIR OWN no-vendor cart ──
  const cartK = carts.find((c) => c.userId === 'user-k')
  const cartL = carts.find((c) => c.userId === 'user-l')
  const cartM = carts.find((c) => c.userId === 'user-m')
  assert(
    cartK?.id === `${cartK?.locationId}:no-vendor` && legacy.get(cartK?.locationId ?? '')?.userId === 'user-k',
    "user-k (who owned the shared row) ends up with `${their own locationId}:no-vendor`",
  )
  assert(
    cartL?.id === `${cartL?.locationId}:no-vendor` && legacy.get(cartL?.locationId ?? '')?.userId === 'user-l',
    "user-l (who owned no cart at all) gets a NEW `${their own locationId}:no-vendor` — this is the split, and nothing else in this script proves it ran",
  )
  assert(
    cartK?.id !== cartL?.id,
    "user-k's and user-l's no-vendor carts are DIFFERENT rows — one shared row for both is exactly the bug being fixed",
  )

  const ciK1 = await prisma.cartItem.findUnique({ where: { id: 'ci-k1' }, select: { cartId: true } })
  const ciL1 = await prisma.cartItem.findUnique({ where: { id: 'ci-l1' }, select: { cartId: true } })
  const ciL2 = await prisma.cartItem.findUnique({ where: { id: 'ci-l2' }, select: { cartId: true } })
  const ciM1 = await prisma.cartItem.findUnique({ where: { id: 'ci-m1' }, select: { cartId: true } })
  assert(ciK1?.cartId === cartK?.id, "user-k's cart item points at user-k's cart")
  assert(
    ciL1?.cartId === cartL?.id && ciL2?.cartId === cartL?.id,
    "BOTH of user-l's cart items point at user-l's cart — one item moving while the other stays fails here",
  )

  // ── No user's items moved into another user's cart ──
  //
  // Stated as the negative as well as the positive: if the split had not run,
  // phase B would have dragged user-l's two items onto user-k's renamed row and
  // the assertion above would read `cartK.id`, so this restates the same fact
  // from the other side for a reader scanning the output.
  assert(
    ciL1?.cartId !== cartK?.id && ciL2?.cartId !== cartK?.id,
    "user-l's items are NOT in user-k's cart — this is what running phase B before phase A looks like",
  )
  assert(ciK1?.cartId !== cartL?.id, "user-k's item is not in user-l's cart either")

  // ── The control user is untouched ──
  assert(
    cartM?.id === `${cartM?.locationId}:cart-m` && ciM1?.cartId === cartM?.id,
    "user-m, who had no items on the shared row, keeps their own cart and item — phase A left them alone",
  )

  // ── The owner keeps their row, and its lastPurchasedAt with it ──
  //
  // Phase A skips the shared row's own owner. This assertion is what proves it:
  // if phase A created a fresh cart for user-k as well, the new row would carry
  // a NULL timestamp, and phase B's rename of the old row would then collide
  // with it on the primary key.
  assert(
    cartK?.lastPurchasedAt?.toISOString() === SHARED_CART_LAST_PURCHASED_AT.toISOString(),
    "the shared row's owner keeps their lastPurchasedAt — their row was RENAMED, not replaced",
  )
  assert(
    cartL?.lastPurchasedAt === null,
    "user-l's new cart opens with a NULL lastPurchasedAt — it must not inherit the shared row's timestamp, which belonged to user-k",
  )

  // ── Every cart id is EXACTLY the one it should be ──
  //
  // Checked against a table built from each cart's own locationId and its
  // seeded vendor part, not with a `startsWith` test. `startsWith` cannot see a
  // doubled prefix: `${loc}:${loc}:no-vendor` starts with `${loc}:` too.
  const EXPECTED_CART_IDS: Record<string, string> = {
    'user-a': `${cartA?.locationId}:cart-a`,
    'user-i': `${cartI?.locationId}:cart-i`,
    'user-k': `${cartK?.locationId}:no-vendor`,
    'user-l': `${cartL?.locationId}:no-vendor`,
    'user-m': `${cartM?.locationId}:cart-m`,
  }
  assert(
    carts.every((c) => c.id === EXPECTED_CART_IDS[c.userId]),
    'every Cart.id is exactly `${its own locationId}:${its original id}` — catches a missed row and a doubled prefix, which a startsWith test cannot',
  )

  // ── No orphaned cart items ──
  //
  // The FK is back on by the end of the migration, so a true orphan could not
  // survive to here. The join is asserted anyway because the FK is DROPPED for
  // the length of phase B, and an orphan created there is what a wrong
  // statement order produces.
  const allCartIds = new Set(carts.map((c) => c.id))
  const allCartItems = await prisma.cartItem.findMany({ select: { id: true, cartId: true } })
  const orphans = allCartItems.filter((ci) => !allCartIds.has(ci.cartId))
  assert(
    orphans.length === 0,
    `no CartItem points at a missing Cart${orphans.length ? ` (orphans: ${orphans.map((o) => `${o.id}->${o.cartId}`).join(', ')})` : ''}`,
  )

  // FK cascade from Location. Deleting user-i's location must take cart-i and,
  // through Cart -> CartItem, cartitem-h with it.
  await prisma.location.delete({ where: { id: cartI!.locationId }, select: { id: true } })
  assert(
    (await prisma.cart.count({ where: { id: cartI!.id } })) === 0,
    'deleting a Location cascades to delete its Cart rows',
  )
  assert(
    (await prisma.cartItem.count({ where: { id: 'cartitem-h' } })) === 0,
    "deleting a Location cascades through Cart to its CartItem rows (cartitem-h's OWN userId is user-h, not user-i — the cascade follows the FK, not ownership)",
  )

  // Deleting user-j's location must take log-j with it, and must leave
  // user-a's log alone.
  await prisma.location.delete({ where: { id: logJ!.locationId }, select: { id: true } })
  assert(
    (await prisma.inventoryLog.count({ where: { id: 'log-j' } })) === 0,
    'deleting a Location cascades to delete its InventoryLog rows',
  )
  assert(
    (await prisma.inventoryLog.count({ where: { id: 'log-a' } })) === 1,
    "another user's log in another location is untouched by that cascade",
  )

  // FK cascade: deleting an Item must cascade-delete its ItemStock rows.
  // item-a2 (Eggs) has no other FK references (no CartItem/InventoryLog/tags
  // point at it), so deleting it exercises only the ItemStock cascade.
  // `select`: this runs before the "last" deploy, so "Item"."consumable" does
  // not exist yet, and the client built from the final schema would ask for
  // it (P2022). The same rule as for "Location" in this file.
  await prisma.item.delete({ where: { id: 'item-a2' }, select: { id: true } })
  assert(
    (await prisma.itemStock.count({ where: { itemId: 'item-a2' } })) === 0,
    'deleting an Item cascades to delete its ItemStock rows',
  )
}

// ══════════════════════════════════════════════════════════════════════
// 20261111000000 — drop_user_scope: the seed between the two deploys
// ══════════════════════════════════════════════════════════════════════
//
// Each migration file is its own transaction. In production, after
// add_households commits, the OLD server keeps serving until Railway switches
// to the new one. drop_user_scope must handle what it writes in that window
// (plan, task 3.14 step 1). This seed writes those rows the way the old
// server writes them: "userId" only, no "householdId", no role row.
//
//   user-late     a new person: ensureUser made their "User" row, then the
//                 old ensureDefaultLocation made 'My Home' (isDefault) and
//                 they saved one item. Must get a household, an owner row,
//                 an organizer row on 'My Home', and NO second location.
//   user-webhook  a new person the Clerk webhook created, with no data. Must
//                 get a household and one 'Home', like user-empty did in
//                 add_households.
//   user-ghost    wrote a vendor, but has no "User" row (ensureUserOrLog never
//                 fails a request). Must get a "User" row named 'User', a
//                 household, a 'Home', and the vendor in that household.
//   user-a        an EXISTING person, who wrote a tag type, a tag and a new
//                 location 'Garage' after add_households. The three rows must
//                 go into user-a's household, and 'Garage' must get user-a as
//                 organizer.
//   user-removed  has householdSetupAt set and is in NO household: the shape
//                 of a person removed from a household (the E2E member route
//                 on the test database; H5 adds leaving). No data. Must NOT
//                 get a household: first sign-in would not give one either.
//
// Then one row of each kind the cleanup handles (owner's choice A, with A1
// for a tag's type, and Q4 for the three stock-side kinds), each with a
// same-household row next to it that must be KEPT. The five catalog kinds
// were seeded before add_households (seedCrossHouseholdReferences); the rows
// below add the shelf arrays and the stock-side kinds:
//
//   kind                 crossing (cleaned)                    same household (kept)
//   Shelf.itemIds        shelf-mix names item-b1 (user-b)       item-a1; and 'item-gone',
//                                                              which no row holds
//   Shelf.filterConfig   tag-g, vendor-d, recipe-e              tag-a1, vendor-a, recipe-a,
//                                                              'tag-gone', and a "note" key
//   ItemStock            stock-cross: item-b1 at user-a's       item-a1 at user-a's location
//                        location                              (the PR 1 backfill's row)
//   CartItem             ci-cross: item-b1 in user-a's cart     ci-own: item-a1 in the same cart
//   InventoryLog         log-cross: item-b1 at user-a's        log-a (seedFixture)
//                        location
//
// shelf-b-own (user-b) names only item-b1, its own household's item, so it
// must not change at all.
const LATE_USER = 'user-late'
const WEBHOOK_USER = 'user-webhook'
const GHOST_USER = 'user-ghost'
const REMOVED_USER = 'user-removed'
const SHELF_MIX_FILTER = {
  tagIds: ['tag-a1', 'tag-g', 'tag-gone'],
  vendorIds: ['vendor-a', 'vendor-d'],
  recipeIds: ['recipe-a', 'recipe-e'],
  note: 'keep',
}

async function seedBetweenDeploys(): Promise<void> {
  console.log('Seeding what the old server writes between the two deploys, and one row of each kind the cleanup handles...')
  // `select`: this runs before the last deploy (see assertHouseholdsBackfill).
  const householdA = await prisma.household.findFirstOrThrow({ where: { ownerId: 'user-a' }, select: { id: true } })
  const householdB = await prisma.household.findFirstOrThrow({ where: { ownerId: 'user-b' }, select: { id: true } })
  const locationA = (await legacyLocations()).find((l) => l.userId === 'user-a' && l.isDefault)
  if (!locationA) throw new Error("FAIL: user-a's default location is missing before drop_user_scope")
  const cartA = (await legacyCarts()).find((c) => c.userId === 'user-a')
  if (!cartA) throw new Error("FAIL: user-a's cart is missing before drop_user_scope")

  // ── The old server's writes ──
  await prisma.$executeRaw`
    INSERT INTO "User" ("id","displayName","householdSetupAt","createdAt","updatedAt") VALUES
      (${LATE_USER}, 'Late', NULL, NOW(), NOW()),
      (${WEBHOOK_USER}, 'Hook', NULL, NOW(), NOW()),
      (${REMOVED_USER}, 'Removed', NOW(), NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","isDefault","userId","createdAt","updatedAt") VALUES
      ('loc-late', 'My Home', 0, true, ${LATE_USER}, NOW(), NOW()),
      ('loc-a-late', 'Garage', 1, false, 'user-a', NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","userId","createdAt","updatedAt")
    VALUES ('item-late', 'Tea', 'package', 1, 'disabled', ${LATE_USER}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Vendor" ("id","name","userId") VALUES ('vendor-ghost', 'Ghost Mart', ${GHOST_USER})
  `
  await prisma.$executeRaw`
    INSERT INTO "TagType" ("id","name","color","userId") VALUES ('tt-a-late', 'Late Kind', 'green', 'user-a')
  `
  await prisma.$executeRaw`
    INSERT INTO "Tag" ("id","name","typeId","userId") VALUES ('tag-a-late', 'Late Tag', 'tt-a-late', 'user-a')
  `

  // ── One row of each kind the cleanup handles, written as the H3a server
  //    would (with "householdId"), next to a row it must keep ──
  await prisma.$executeRaw`
    INSERT INTO "Shelf" ("id","name","type","order","itemIds","filterConfig","userId","householdId","createdAt","updatedAt") VALUES
      ('shelf-mix', 'Mixed', 'filter', 1, ARRAY['item-a1','item-b1','item-gone'],
       ${JSON.stringify(SHELF_MIX_FILTER)}::jsonb, 'user-a', ${householdA.id}, NOW(), NOW()),
      ('shelf-b-own', 'Own', 'manual', 0, ARRAY['item-b1'], NULL, 'user-b', ${householdB.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "ItemStock" ("id","itemId","locationId","createdAt","updatedAt")
    VALUES ('stock-cross', 'item-b1', ${locationA.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "CartItem" ("id","cartId","itemId","quantity","userId") VALUES
      ('ci-cross', ${cartA.id}, 'item-b1', 1, 'user-a'),
      ('ci-own', ${cartA.id}, 'item-a1', 2, 'user-a')
  `
  await prisma.$executeRaw`
    INSERT INTO "InventoryLog" ("id","itemId","delta","quantity","occurredAt","userId","locationId")
    VALUES ('log-cross', 'item-b1', 1, 1, NOW(), 'user-a', ${locationA.id})
  `
}

// ══════════════════════════════════════════════════════════════════════
// 20261111000000 — drop_user_scope: the final state
// ══════════════════════════════════════════════════════════════════════
//
// Read-only. main() calls this right after drop_user_scope is deployed. Three
// groups of checks:
//   1. the shape: what is gone, and what must still be there
//   2. step 2, the re-run of add_households' backfill (seedBetweenDeploys)
//   3. step 3, the cleanup of references that cross households
async function assertDropUserScope(): Promise<void> {
  console.log('drop_user_scope — the shape:')

  // ── 1. The shape. Each "gone" check has a "still there" half next to it
  //    (apps/server/prisma/CLAUDE.md, "A column DROP inverts the usual
  //    assertion shape") ──
  for (const table of HOUSEHOLD_SCOPED_TABLES) {
    assert(
      !(await columnNamesOf(table)).has('userId'),
      `"${table}"."userId" is gone`,
    )
    const meta = await columnMetaOf(table, 'householdId')
    assert(
      meta?.dataType === 'text' && meta?.isNullable === 'NO',
      `"${table}"."householdId" is NOT NULL text (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }
  for (const table of ['Cart', 'CartItem', 'InventoryLog', 'HouseholdMember', 'LocationMember'] as const) {
    assert(
      (await columnNamesOf(table)).has('userId'),
      `"${table}"."userId" is still there — drop_user_scope drops it from the seven tables only`,
    )
  }
  const locationColumns = await columnNamesOf('Location')
  assert(
    !locationColumns.has('isDefault') && locationColumns.has('order'),
    '"Location"."isDefault" is gone, and "order" stays (decision H5)',
  )

  // Indexes, read from pg_indexes. The partial index went with "isDefault";
  // every index on the seven tables that named "userId" went with that
  // column. The "householdId" indexes beside them must still be there.
  const indexes = await prisma.$queryRaw<{ indexname: string; tablename: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, tablename::text AS tablename, indexdef
    FROM pg_indexes WHERE schemaname = 'public'
  `
  assert(
    !indexes.some((i) => i.indexname === 'Location_one_default_per_user_key'),
    '"Location_one_default_per_user_key" is gone',
  )
  const userIdIndexes = indexes.filter(
    (i) => (HOUSEHOLD_SCOPED_TABLES as readonly string[]).includes(i.tablename) && i.indexdef.includes('"userId"'),
  )
  assert(
    userIdIndexes.length === 0,
    `no index on the seven tables names "userId"${userIdIndexes.length ? ` (left: ${userIdIndexes.map((i) => i.indexname).join(', ')})` : ''}`,
  )
  const householdIndexes = [
    'Location_householdId_order_idx',
    'Item_householdId_updatedAt_idx',
    'Item_householdId_name_idx',
    'Tag_householdId_typeId_idx',
    'TagType_householdId_name_idx',
    'Vendor_householdId_name_idx',
    'Recipe_householdId_name_idx',
    'Shelf_householdId_order_idx',
  ]
  const missingIndexes = householdIndexes.filter((name) => !indexes.some((i) => i.indexname === name))
  assert(
    missingIndexes.length === 0,
    `the eight "householdId" indexes are still there${missingIndexes.length ? ` (missing: ${missingIndexes.join(', ')})` : ''}`,
  )

  console.log('drop_user_scope — step 2, the re-run of the backfill:')

  // ── 2. The re-run (seedBetweenDeploys says what each user stands for) ──
  // `select`: this runs before the last deploy (see assertHouseholdsBackfill).
  const households = await prisma.household.findMany({
    select: { id: true, name: true, ownerId: true, members: true },
  })
  const householdOf = (userId: string) => households.filter((h) => h.ownerId === userId)
  for (const [userId, name] of [
    [LATE_USER, "Late's Household"],
    [WEBHOOK_USER, "Hook's Household"],
    [GHOST_USER, "User's Household"],
  ] as const) {
    const own = householdOf(userId)
    assert(
      own.length === 1 &&
        own[0]?.name === name &&
        own[0].members.length === 1 &&
        own[0].members[0]?.userId === userId &&
        own[0].members[0]?.role === 'owner',
      `${userId} gets exactly one household, "${name}", and is its only member, as owner (read: ${own.length} household(s), ${own.map((h) => `${h.name}: ${h.members.map((m) => `${m.userId}/${m.role}`).join(', ')}`).join('; ')})`,
    )
  }
  // Every "User" read here has an explicit `select`: this runs before
  // add_household_invites, and a read with no `select` would ask for
  // "activeHouseholdId" (see assertHouseholdsBackfill).
  const ghost = await prisma.user.findUnique({ where: { id: GHOST_USER }, select: { displayName: true } })
  assert(
    ghost?.displayName === 'User',
    `${GHOST_USER}, found only in the data, gets a "User" row named 'User' (read: ${ghost?.displayName})`,
  )
  const setUp = await prisma.user.findMany({
    where: { id: { in: [LATE_USER, WEBHOOK_USER, GHOST_USER] } },
    select: { householdSetupAt: true },
  })
  assert(
    setUp.length === 3 && setUp.every((u) => u.householdSetupAt !== null),
    'the three new people are marked as set up, so first sign-in makes no second household',
  )
  const removed = await prisma.user.findUnique({ where: { id: REMOVED_USER }, select: { householdSetupAt: true } })
  assert(
    householdOf(REMOVED_USER).length === 0 &&
      (await prisma.householdMember.count({ where: { userId: REMOVED_USER } })) === 0 &&
      removed?.householdSetupAt !== null,
    `${REMOVED_USER}, set up and in no household (removed from one), gets NO household`,
  )

  const householdIdOf = (userId: string) => householdOf(userId)[0]?.id
  // "dataUpdatedAt" is not there yet: see the note in assertHouseholdsBackfill.
  const locations = await prisma.location.findMany({
    select: { id: true, name: true, order: true, householdId: true, members: true },
  })
  const lateLocations = locations.filter((l) => l.householdId === householdIdOf(LATE_USER))
  assert(
    lateLocations.length === 1 &&
      lateLocations[0]?.id === 'loc-late' &&
      lateLocations[0].members.length === 1 &&
      lateLocations[0].members[0]?.userId === LATE_USER &&
      lateLocations[0].members[0]?.role === 'organizer',
    `${LATE_USER}'s 'My Home' from the old server is in their household with them as organizer, and they get no second location (read: ${lateLocations.map((l) => l.id).join(', ')})`,
  )
  for (const userId of [WEBHOOK_USER, GHOST_USER]) {
    const theirs = locations.filter((l) => l.householdId === householdIdOf(userId))
    assert(
      theirs.length === 1 &&
        theirs[0]?.name === 'Home' &&
        theirs[0].order === 0 &&
        theirs[0].members.length === 1 &&
        theirs[0].members[0]?.userId === userId &&
        theirs[0].members[0]?.role === 'organizer',
      `${userId}, who had no location, gets exactly one 'Home', order 0, as its organizer (read: ${theirs.map((l) => `${l.name}/${l.order}`).join(', ')})`,
    )
  }
  const householdA = householdIdOf('user-a')
  const garage = locations.find((l) => l.id === 'loc-a-late')
  assert(
    garage?.householdId === householdA &&
      garage.members.length === 1 &&
      garage.members[0]?.userId === 'user-a' &&
      garage.members[0]?.role === 'organizer',
    "user-a's 'Garage' from the old server is in user-a's household, with user-a as its only organizer",
  )
  // `select` for the same reason as the `item-a2` delete: no "consumable" yet.
  // The vendor, tag type and tag reads too: "names" (add_catalog_names) is not
  // there yet either, and the final client would ask for it (P2022).
  const lateItem = await prisma.item.findUnique({ where: { id: 'item-late' }, select: { householdId: true } })
  const ghostVendor = await prisma.vendor.findUnique({ where: { id: 'vendor-ghost' }, select: { householdId: true } })
  const lateType = await prisma.tagType.findUnique({ where: { id: 'tt-a-late' }, select: { householdId: true } })
  const lateTag = await prisma.tag.findUnique({
    where: { id: 'tag-a-late' },
    select: { householdId: true, typeId: true },
  })
  assert(
    lateItem?.householdId === householdIdOf(LATE_USER) &&
      ghostVendor?.householdId === householdIdOf(GHOST_USER) &&
      lateType?.householdId === householdA &&
      lateTag?.householdId === householdA &&
      lateTag.typeId === 'tt-a-late',
    'every row the old server wrote with no householdId is filled in with its person\'s household (item, vendor, tag type, tag), and a tag whose type is in its OWN household keeps that type',
  )
  assert(
    (await prisma.location.count({ where: { name: 'Home' } })) === 3,
    "exactly three 'Home' locations: user-empty's from add_households, and the two from this re-run",
  )

  console.log('drop_user_scope — step 3, the cleanup of references that cross households:')

  // ── 3a. Tag.typeId (A1): one copy of the type per household ──
  const householdG = householdIdOf('user-g')
  const householdC = householdIdOf('user-c')
  // `select`: this runs before the last deploy, so "names" is not there yet.
  const storageTypes = await prisma.tagType.findMany({
    where: { name: 'Storage' },
    select: { id: true, householdId: true, color: true },
  })
  const copyA = storageTypes.filter((t) => t.householdId === householdA)
  const copyG = storageTypes.filter((t) => t.householdId === householdG)
  assert(
    storageTypes.length === 3 &&
      storageTypes.some((t) => t.id === 'tt-c' && t.householdId === householdC) &&
      copyA.length === 1 &&
      copyG.length === 1 &&
      storageTypes.every((t) => t.color === 'blue'),
    `tt-c ('Storage', blue) stays in user-c's household, and ONE copy with the same name and color is made in user-a's and in user-g's household: two tags of user-a use it, and they share one copy (read: ${storageTypes.map((t) => `${t.id}/${t.color}`).join(', ')})`,
  )
  const tags = new Map(
    (await prisma.tag.findMany({ select: { id: true, typeId: true, parentId: true } })).map((t) => [t.id, t]),
  )
  assert(
    tags.get('tag-a1')?.typeId === copyA[0]?.id &&
      tags.get('tag-a2')?.typeId === copyA[0]?.id &&
      tags.get('tag-g')?.typeId === copyG[0]?.id,
    "tag-a1 and tag-a2 point at user-a's copy, tag-g at user-g's copy",
  )
  assert(
    tags.get('tag-c1')?.typeId === 'tt-c' && tags.get('tag-c2')?.typeId === 'tt-c',
    "tag-c1 and tag-c2 keep tt-c: it is in their own household (the control)",
  )

  // ── 3b. Tag.parentId ──
  assert(
    tags.get('tag-c1')?.parentId === null && tags.get('tag-c2')?.parentId === 'tag-c1',
    "tag-c1's parent in another household (tag-g) is cleared; tag-c2 keeps its same-household parent tag-c1",
  )

  // ── 3c. The three join tables ──
  const itemTags = await prisma.itemTag.findMany({ where: { itemId: 'item-a1' } })
  assert(
    !itemTags.some((j) => j.tagId === 'tag-g') && itemTags.some((j) => j.tagId === 'tag-a1'),
    'ItemTag: item-a1 + tag-g (another household) is deleted; item-a1 + tag-a1 is kept',
  )
  const itemVendors = await prisma.itemVendor.findMany()
  assert(
    !itemVendors.some((j) => j.itemId === 'item-b1' && j.vendorId === 'vendor-d') &&
      itemVendors.some((j) => j.itemId === 'item-a1' && j.vendorId === 'vendor-a'),
    'ItemVendor: item-b1 + vendor-d is deleted; item-a1 + vendor-a is kept',
  )
  const recipeItems = await prisma.recipeItem.findMany()
  assert(
    !recipeItems.some((j) => j.recipeId === 'recipe-e' && j.itemId === 'item-b1') &&
      recipeItems.some((j) => j.recipeId === 'recipe-a' && j.itemId === 'item-a1'),
    'RecipeItem: recipe-e + item-b1 is deleted; recipe-a + item-a1 is kept',
  )

  // ── 3d and 3e. The shelf arrays ──
  // `select`: this runs before the last deploy, so "names" is not there yet.
  const shelfMix = await prisma.shelf.findUnique({
    where: { id: 'shelf-mix' },
    select: { itemIds: true, filterConfig: true },
  })
  assert(
    JSON.stringify(shelfMix?.itemIds) === JSON.stringify(['item-a1', 'item-gone']),
    `shelf-mix loses item-b1 (another household), and keeps item-a1 and 'item-gone' (no row holds it), in their order (read: ${JSON.stringify(shelfMix?.itemIds)})`,
  )
  const expectedFilter = {
    tagIds: ['tag-a1', 'tag-gone'],
    vendorIds: ['vendor-a'],
    recipeIds: ['recipe-a'],
    note: 'keep',
  }
  const readFilter = shelfMix?.filterConfig as Record<string, unknown> | null | undefined
  assert(
    readFilter !== null &&
      readFilter !== undefined &&
      Object.keys(readFilter).length === Object.keys(expectedFilter).length &&
      Object.entries(expectedFilter).every(([k, v]) => JSON.stringify(readFilter[k]) === JSON.stringify(v)),
    `shelf-mix's filterConfig loses tag-g, vendor-d and recipe-e, and keeps its own ids, 'tag-gone' and the "note" key (read: ${JSON.stringify(readFilter)})`,
  )
  const shelfB = await prisma.shelf.findUnique({
    where: { id: 'shelf-b-own' },
    select: { itemIds: true, filterConfig: true },
  })
  assert(
    JSON.stringify(shelfB?.itemIds) === JSON.stringify(['item-b1']) && shelfB?.filterConfig === null,
    "shelf-b-own, which names only its own household's item, is unchanged",
  )

  // ── 3f. The three stock-side kinds ──
  const myHomeA = locations.find((l) => l.householdId === householdA && l.name === 'My Home')
  // `select`: this runs before the last deploy, so "isActive" is not there yet.
  const stocks = await prisma.itemStock.findMany({ select: { id: true, itemId: true, locationId: true } })
  assert(
    myHomeA !== undefined &&
      !stocks.some((s) => s.id === 'stock-cross') &&
      stocks.some((s) => s.itemId === 'item-a1' && s.locationId === myHomeA.id),
    "ItemStock: stock-cross (item-b1, user-b's item, at user-a's 'My Home') is deleted; item-a1 at that location is kept",
  )
  const cartItems = (await prisma.cartItem.findMany({ select: { id: true } })).map((c) => c.id).sort()
  assert(
    JSON.stringify(cartItems) === JSON.stringify(['ci-own']),
    `CartItem: only ci-own is left. ci-cross is deleted, and so are ci-k1, ci-l1, ci-l2 and ci-m1 from the PR 3b fixture, which put user-a's and user-b's items in other people's carts (read: ${cartItems.join(', ')})`,
  )
  const logs = (await prisma.inventoryLog.findMany()).map((l) => l.id).sort()
  assert(
    JSON.stringify(logs) === JSON.stringify(['log-a']),
    `InventoryLog: log-cross is deleted; log-a, item-a1 at user-a's location, is kept (read: ${logs.join(', ')})`,
  )
}

// ══════════════════════════════════════════════════════════════════════
// The household lock on real Postgres (plan H3a, task 3.16)
// ══════════════════════════════════════════════════════════════════════
//
// `lockHousehold` (src/lib/household.ts) takes a row lock on the "Household"
// row. Every transaction that removes locations takes it FIRST. The unit tests
// run against a Prisma fake, which has no row lock, so they prove only the
// order of the calls. These two checks prove the lock itself:
//
//   1. Two `deleteLocation` transactions on the last two locations of one
//      household (review of task 3.6). The second waits at the lock. Since
//      households H5 task F.7 it no longer refuses: after its own delete it
//      counts the household's locations and must see 0, because the first
//      one's delete has committed. Without the lock it would not wait and
//      would see 1.
//   2. `clearAllData` and `deleteLocation` at the same time (review of task
//      3.10). Both take the lock before their location delete, so the second
//      waits for the first and the two never deadlock.
//
// Both use the same two-connection method as the first sign-in race guard in
// assertHouseholdsConstraints: two PrismaClients, transaction A holds the lock
// and stays open, and the script polls pg_blocking_pids until it SEES that A
// blocks B. Only then does A commit.
//
// main() calls this at the very end. It writes its own users, households and
// locations, so it does not depend on the fixture above.

// The lock, written exactly as `lockHouseholdOrForbid` in src/lib/household.ts
// runs it (through `lockHouseholds`): one `updateMany`, and a count of 0 means
// the household is gone. Since households H6 task J.4 (decision T52) that is
// the lock `deleteLocation` and `clearAllData` take; until then it was
// `lockHousehold`, an `update` of the same row. Both take the same row lock.
// scripts/ must not import from src (see the no-overlap note in the root
// CLAUDE.md), so the call is repeated here. If the lock changes, change this
// one too, or these proofs stop being about the code that runs.
const lockHouseholdCopy = async (tx: Prisma.TransactionClient, householdId: string) => {
  const { count } = await tx.household.updateMany({
    where: { id: householdId },
    data: { updatedAt: new Date() },
  })
  if (count === 0) throw new Error(`FAIL: the household ${householdId} to lock is gone`)
}

// The household role read both bodies make AFTER the lock, through `tx`
// (`requireHouseholdRole(ctx, householdId, role, tx)` in src/lib/authz.ts;
// households H6 task J.4, decision T52). It takes no lock; it is here so the
// statements are the ones that run. The fixture's user is the owner.
const householdRoleCopy = (tx: Prisma.TransactionClient, householdId: string, userId: string) =>
  tx.householdMember.findUnique({
    where: { householdId_userId: { householdId, userId } },
    select: { role: true },
  })

async function backendPidOf(tx: Prisma.TransactionClient): Promise<number> {
  const rows = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
  const pid = rows[0]?.pid
  if (typeof pid !== 'number') throw new Error(`FAIL: pg_backend_pid() returned ${String(pid)}`)
  return pid
}

/**
 * Rejects if `tx` settles while `reached()` is still false. That means the
 * transaction finished, or failed, before it reached the point the caller
 * waits for. Otherwise it never settles, so it only ever loses a
 * Promise.race. Both outcomes of `tx` are handled here, so a later rejection
 * is never unhandled; the caller still awaits `tx` itself for its result.
 */
function failIfSettlesBefore(
  tx: Promise<unknown>,
  reached: () => boolean,
  what: string,
): Promise<never> {
  const never = new Promise<never>(() => {})
  return tx.then(
    () => {
      if (!reached()) throw new Error(`FAIL: ${what} finished before it got there`)
      return never
    },
    (err: unknown) => {
      if (!reached()) throw err
      return never
    },
  )
}

/**
 * Runs `first` and `second` on two separate connections so that they overlap.
 *
 * `first` must call `hold()` at the point where it holds the lock. `hold()`
 * returns only after the script has seen `first`'s backend block `second`'s
 * backend. Then `first` goes on and commits. Returns both results.
 *
 * Fails (throws `FAIL: …`) when:
 *   - `second` is never seen waiting for `first` within about 10 seconds;
 *   - either transaction fails after the overlap. A deadlock is one such
 *     failure: Postgres cancels one side with 40P01, and Prisma reports it.
 */
async function overlapTwoTransactions<RA, RB>(
  label: string,
  first: (tx: Prisma.TransactionClient, hold: () => Promise<void>) => Promise<RA>,
  second: (tx: Prisma.TransactionClient) => Promise<RB>,
): Promise<{ first: RA; second: RB }> {
  const clientA = new PrismaClient({ datasources: { db: { url: TEST_URL } } })
  const clientB = new PrismaClient({ datasources: { db: { url: TEST_URL } } })
  let releaseA: () => void = () => {}
  try {
    await Promise.all([clientA.$connect(), clientB.$connect()])
    const aMayCommit = new Promise<void>((resolve) => {
      releaseA = resolve
    })
    let aHeld = false
    let reportPidA: (pid: number) => void = () => {}
    const aHolding = new Promise<number>((resolve) => {
      reportPidA = resolve
    })
    let bStartedFlag = false
    let reportPidB: (pid: number) => void = () => {}
    const bStarted = new Promise<number>((resolve) => {
      reportPidB = resolve
    })
    const txOptions = { maxWait: 10_000, timeout: 30_000 }

    const txA = clientA.$transaction(async (tx) => {
      const pid = await backendPidOf(tx)
      return first(tx, async () => {
        aHeld = true
        reportPidA(pid)
        await aMayCommit
      })
    }, txOptions)
    const pidA = await Promise.race([
      aHolding,
      failIfSettlesBefore(txA, () => aHeld, `${label}: the first transaction`),
    ])

    let bSettled = false
    const txB = clientB.$transaction(async (tx) => {
      bStartedFlag = true
      reportPidB(await backendPidOf(tx))
      return second(tx)
    }, txOptions)
    txB.then(
      () => {
        bSettled = true
      },
      () => {
        bSettled = true
      },
    )
    const pidB = await Promise.race([
      bStarted,
      failIfSettlesBefore(txB, () => bStartedFlag, `${label}: the second transaction`),
    ])

    // At most 50 polls, 200 ms apart: about 10 seconds. pg_blocking_pids of
    // B must contain A's pid: that names this exact pair, not some other wait
    // on the shared test database.
    let aBlocksB = false
    let polls = 0
    for (; polls < 50 && !aBlocksB && !bSettled; polls++) {
      const rows = await prisma.$queryRaw<{ blocked: boolean }[]>`
        SELECT ${pidA}::int = ANY(pg_blocking_pids(${pidB}::int)) AS blocked`
      aBlocksB = rows[0]?.blocked === true
      if (!aBlocksB) await new Promise((resolve) => setTimeout(resolve, 200))
    }
    assert(
      aBlocksB,
      aBlocksB
        ? `${label}: the second transaction (pid ${pidB}) WAITED for the first (pid ${pidA}), so the two really overlapped`
        : `${label}: the second transaction (pid ${pidB}) was never seen blocked by the first (pid ${pidA}) after ${polls} polls, about ${polls * 0.2} s. ${bSettled ? 'It finished while the first still held the lock, so it did not wait for the lock.' : 'It is still running: it may be waiting on something else.'}`,
    )

    releaseA()
    try {
      const [a, b] = await Promise.all([txA, txB])
      return { first: a, second: b }
    } catch (err) {
      const code = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined
      throw new Error(
        `FAIL: ${label}: a transaction failed after the overlap (Prisma code ${code ?? 'none'}; P2034 is a deadlock or write conflict): ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  } finally {
    releaseA()
    await Promise.all([clientA.$disconnect(), clientB.$disconnect()])
  }
}

/** A user who owns one household with two locations, each with an organizer row. */
async function makeTwoLocationHousehold(
  tag: string,
): Promise<{ userId: string; householdId: string; locationIds: [string, string] }> {
  const userId = `user-lock-${tag}`
  await prisma.user.create({
    data: { id: userId, displayName: `Lock ${tag}`, householdSetupAt: new Date() },
  })
  const household = await prisma.household.create({
    data: {
      name: `Lock ${tag}'s Household`,
      ownerId: userId,
      members: { create: { userId, role: 'owner' } },
    },
  })
  const locationIds: [string, string] = [`loc-lock-${tag}-1`, `loc-lock-${tag}-2`]
  for (const [order, id] of locationIds.entries()) {
    await prisma.location.create({
      data: {
        id,
        // A top location names itself as its top (add_location_tree).
        topLocationId: id,
        name: `Lock ${tag} ${order + 1}`,
        order,
        householdId: household.id,
        members: { create: { userId, role: 'organizer' } },
      },
    })
  }
  // One item, stocked at both locations, so clearAllData's deletes below
  // have rows to delete and the location delete has stock rows to cascade.
  await prisma.item.create({
    data: {
      id: `item-lock-${tag}`,
      name: `Lock ${tag} item`,
      targetUnit: 'package',
      householdId: household.id,
      itemStocks: {
        create: locationIds.map((locationId) => ({ locationId, packedQuantity: 1 })),
      },
    },
  })
  return { userId, householdId: household.id, locationIds }
}

/**
 * The body of deleteLocation's transaction, in the same order, with the same
 * Prisma calls (src/resolvers/location.resolver.ts, `deleteLocation`):
 *
 *   lockHouseholdCopy    ← `await lockHouseholdOrForbid(tx, householdId)`
 *   householdRoleCopy    ← `await requireHouseholdRole(ctx, householdId, 'manager', tx)`
 *   location.findFirst   ← `tx.location.findFirst({ where: { id, householdId }, … })`
 *   location.delete      ← `tx.location.delete({ where: { id } })`
 *
 * Since households H5 task F.7 there is no `location.count` and no
 * `LAST_LOCATION`: the last location may be deleted (decision H13 lifted,
 * owner answer O8). The lock stays (decision T8 of the H5 plan).
 *
 * The resolver throws `forbidden()`. Here it is a result instead, so the
 * script can read which way it went. A thrown error would roll the
 * transaction back too, so nothing else differs.
 *
 * `hold` is called right after the lock, when given.
 */
async function deleteLocationBody(
  tx: Prisma.TransactionClient,
  householdId: string,
  userId: string,
  id: string,
  hold?: () => Promise<void>,
): Promise<{ outcome: 'deleted' | 'forbidden' }> {
  await lockHouseholdCopy(tx, householdId)
  if (hold) await hold()
  const role = await householdRoleCopy(tx, householdId, userId)
  if (!role || role.role === 'member') return { outcome: 'forbidden' }
  const location = await tx.location.findFirst({ where: { id, householdId }, select: { id: true } })
  if (!location) return { outcome: 'forbidden' }
  await tx.location.delete({ where: { id } })
  return { outcome: 'deleted' }
}

async function assertHouseholdLock(): Promise<void> {
  console.log('the household lock (lockHousehold) on real Postgres:')

  // ── 1. Two deletes of the last two locations (review of task 3.6;
  //       rewritten in households H5 task F.7) ──
  //
  // Until F.7 the second delete counted 1 location and refused with
  // LAST_LOCATION. F.7 removed the count: both deletes now succeed and the
  // household is left with no location. What this still proves is that the
  // lock makes the second delete WAIT for the first:
  //
  // - A deletes location 1 and holds its transaction open AFTER the delete.
  // - B then deletes location 2. `overlapTwoTransactions` asserts that B is
  //   blocked by A (pg_blocking_pids), which is the wait at the lock.
  // - When A commits, B goes on. B then counts the household's locations
  //   AFTER its own delete. That count is a new statement, so under READ
  //   COMMITTED it sees A's committed delete: 0.
  //
  // Without the lock, B would not wait at its first statement. It would
  // delete location 2 while A is still open, and its count would see A's
  // location 1 (not committed yet): 1. `overlapTwoTransactions` would also
  // report that B was never blocked.
  {
    const { userId, householdId, locationIds } = await makeTwoLocationHousehold('delete-delete')
    const [loc1, loc2] = locationIds
    const { first, second } = await overlapTwoTransactions(
      'two deleteLocation at once',
      async (tx, hold) => {
        const result = await deleteLocationBody(tx, householdId, userId, loc1)
        // Hold AFTER the delete, so B would see location 1 if it did not wait.
        await hold()
        return result
      },
      async (tx) => {
        const result = await deleteLocationBody(tx, householdId, userId, loc2)
        // Not a statement of the resolver: an observation, read inside B's
        // transaction after its delete.
        const seenAfter = await tx.location.count({ where: { householdId } })
        return { ...result, seenAfter }
      },
    )
    assert(
      first.outcome === 'deleted',
      `two deleteLocation at once: the first deletes its location (read: ${first.outcome})`,
    )
    assert(
      second.outcome === 'deleted' && second.seenAfter === 0,
      `two deleteLocation at once: the second, after the wait, deletes its location and then sees 0 locations, so it ran after the first had committed (read: ${second.outcome}, seen after ${second.seenAfter})`,
    )
    const left = (await prisma.location.findMany({ where: { householdId } })).map((l) => l.id)
    assert(
      left.length === 0,
      `two deleteLocation at once: the household has no location left, which is allowed since H5 task F.7 (read: ${left.join(', ') || 'none'})`,
    )
  }

  // ── 2. clearAllData and deleteLocation at once (review of task 3.10) ──
  //
  // A runs clearAllData's transaction up to and including its location
  // deleteMany, and holds it open there. At that point A holds the household
  // lock AND row locks on both locations. B then runs deleteLocation's
  // transaction on location 2. B's first statement is the household lock, so
  // B waits there and touches no location row. When A goes on (makes "Home")
  // and commits, B gets the lock, its findFirst no longer finds location 2,
  // and it refuses with forbidden. No deadlock: a deadlock needs each side to
  // hold a lock the other wants, and B holds none while it waits.
  //
  // If clearAllData took the household lock AFTER its location deleteMany,
  // and deleteLocation took a location row lock before the household lock,
  // the two could wait on each other. Postgres would then cancel one with
  // 40P01, and overlapTwoTransactions fails with the Prisma error.
  //
  // If deleteLocation took no household lock at all, B would still wait, on
  // location 2's row lock, but only at its delete. After A commits, that
  // delete finds no row, Prisma raises P2025, and this check fails too.
  //
  // The statements are clearAllData's, in its order, with the same Prisma
  // calls (src/resolvers/import.resolver.ts, `clearAllData`, the body of its
  // `prisma.$transaction`). Since households H6 task J.4 the deletes (fifteen
  // since notes plan PR 2, and more since: names, rejections, reference rows)
  // live in `deleteHouseholdData` (src/lib/household.ts), which clearAllData
  // calls; the copy below is of that function's body, unchanged. Each line
  // below names the source line it mirrors.
  // Since J.4 the owner check is inside the transaction, after the lock
  // (decision T52), so it is copied too. It takes no lock.
  {
    const { userId, householdId, locationIds } = await makeTwoLocationHousehold('clear-delete')
    const [, loc2] = locationIds
    const { first, second } = await overlapTwoTransactions(
      'clearAllData and deleteLocation at once',
      async (tx, hold) => {
        // `await lockHouseholdOrForbid(tx, householdId)`
        await lockHouseholdCopy(tx, householdId)
        // `await requireHouseholdRole(ctx, householdId, 'owner', tx)`
        const role = await householdRoleCopy(tx, householdId, userId)
        if (role?.role !== 'owner') throw new Error(`FAIL: the fixture user is not the owner (read: ${role?.role})`)
        // `await tx.inventoryLog.deleteMany({ where: { location: { householdId } } })`
        await tx.inventoryLog.deleteMany({ where: { location: { householdId } } })
        // `await tx.locationNote.deleteMany({ where: { location: { householdId } } })` (notes plan PR 2)
        await tx.locationNote.deleteMany({ where: { location: { householdId } } })
        // `await tx.cartItem.deleteMany({ where: { cart: { location: { householdId } } } })`
        await tx.cartItem.deleteMany({ where: { cart: { location: { householdId } } } })
        // `await tx.cart.deleteMany({ where: { location: { householdId } } })`
        await tx.cart.deleteMany({ where: { location: { householdId } } })
        // The name suggestions and the rejected proposals (catalog templates plan PR M1, M1b)
        await tx.nameSuggestion.deleteMany({ where: { householdId } })
        await tx.nameProposalRejection.deleteMany({ where: { householdId } })
        // `await tx.recipeItem.deleteMany({ where: { recipe: { householdId } } })`
        await tx.recipeItem.deleteMany({ where: { recipe: { householdId } } })
        // `await tx.recipe.deleteMany({ where: { householdId } })`
        await tx.recipe.deleteMany({ where: { householdId } })
        // `await tx.itemTag.deleteMany({ where: { item: { householdId } } })`
        await tx.itemTag.deleteMany({ where: { item: { householdId } } })
        // `await tx.itemVendor.deleteMany({ where: { item: { householdId } } })`
        await tx.itemVendor.deleteMany({ where: { item: { householdId } } })
        // `await tx.itemNutrient.deleteMany({ where: { item: { householdId } } })` (catalog templates plan PR N1b)
        await tx.itemNutrient.deleteMany({ where: { item: { householdId } } })
        // `await tx.itemStock.deleteMany({ where: { location: { householdId } } })`
        await tx.itemStock.deleteMany({ where: { location: { householdId } } })
        // `await tx.item.deleteMany({ where: { householdId } })`
        await tx.item.deleteMany({ where: { householdId } })
        // `await tx.tag.deleteMany({ where: { householdId } })`
        await tx.tag.deleteMany({ where: { householdId } })
        // `await tx.tagType.deleteMany({ where: { householdId } })`
        await tx.tagType.deleteMany({ where: { householdId } })
        // `await tx.vendor.deleteMany({ where: { householdId } })`
        await tx.vendor.deleteMany({ where: { householdId } })
        // `await tx.shelf.deleteMany({ where: { householdId } })`
        await tx.shelf.deleteMany({ where: { householdId } })
        // The four household reference deletes (catalog templates plan PR N1b)
        await tx.nutrientEffect.deleteMany({ where: { householdId } })
        await tx.referenceOverride.deleteMany({ where: { householdId } })
        await tx.nutrient.deleteMany({ where: { householdId } })
        await tx.effect.deleteMany({ where: { householdId } })
        // `await tx.location.deleteMany({ where: { householdId } })`
        const { count: locationsDeleted } = await tx.location.deleteMany({
          where: { householdId },
        })
        // Hold here: A now holds the household lock and both location rows.
        await hold()
        // `await createFirstLocation(tx, { householdId, userId, name: … })`,
        // whose body (src/lib/household.ts) is a location.create and a
        // locationMember.create. The name is "Home", firstLocationName('en').
        // newLocationData (src/lib/locationTree.ts) makes the id first, so a
        // top location names itself as its top in the same INSERT.
        const homeId = `loc-lock-home-${householdId}`
        const home = await tx.location.create({
          data: { id: homeId, topLocationId: homeId, name: 'Home', order: 0, householdId },
        })
        await tx.locationMember.create({
          data: { locationId: home.id, userId, role: 'organizer' },
        })
        return { locationsDeleted, homeId: home.id }
      },
      (tx) => deleteLocationBody(tx, householdId, userId, loc2),
    )
    assert(
      first.locationsDeleted === 2,
      `clearAllData and deleteLocation at once: clearAllData deletes both locations (read: ${first.locationsDeleted})`,
    )
    assert(
      second.outcome === 'forbidden',
      `clearAllData and deleteLocation at once: deleteLocation, after the wait, no longer finds ${loc2} and refuses (read: ${second.outcome})`,
    )
    const left = (await prisma.location.findMany({ where: { householdId } })).map((l) => l.id)
    assert(
      JSON.stringify(left) === JSON.stringify([first.homeId]),
      `clearAllData and deleteLocation at once: the household keeps exactly one location, the new "Home" (read: ${left.join(', ') || 'none'})`,
    )
  }
}

const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url))

// The migrations under test, and which `migrate deploy` applies each one, live
// in `migrationDeploys.ts` (since H5b task G.1). A new migration goes into ONE
// group there; `migrationDeploys.test.ts` fails, with no database, while a
// migration folder is in no group. These names are kept for the log lines and
// for the one block that reads add_households' SQL file.
const HOUSEHOLDS_MIGRATION = '20261104000000_add_households'
const DROP_USER_SCOPE_MIGRATION = '20261111000000_drop_user_scope'
const SHARED_CARTS_MIGRATION = '20261114000000_shared_carts'
const HOUSEHOLD_INVITES_MIGRATION = '20261118000000_add_household_invites'
const HOUSEHOLD_ACTIVITY_MIGRATION = '20261120000000_add_household_activity'
const OWNERSHIP_OFFERS_MIGRATION = '20261120100000_add_ownership_offers'
const LOCATION_PREFERENCES_MIGRATION = '20261122000000_add_location_preferences'
const ITEM_CONSUMABLE_MIGRATION = '20261125000000_add_item_consumable'
const ITEM_STOCK_IS_ACTIVE_MIGRATION = '20261126000000_add_item_stock_is_active'
const CATALOG_NAMES_MIGRATION = '20261130000000_add_catalog_names'
const LAST_CHECKED_MIGRATION = '20261207000000_add_item_stock_last_checked_at'
const HOUSEHOLD_STOCK_FRESH_DAYS_MIGRATION = '20261208000000_add_household_stock_fresh_days'
const ACCESS_TOKENS_MIGRATION = '20261209000000_add_access_tokens'
const CART_ITEM_TIMES_MIGRATION = '20261210000000_cart_item_times'
const DESCRIPTIONS_MIGRATION = '20261211000000_add_descriptions'
const LOCATION_NOTES_MIGRATION = '20261212000000_add_location_notes'
const DROP_ITEM_NOTE_MIGRATION = '20261213000000_drop_item_note'
const LINKS_MIGRATION = '20261214000000_add_links'
const REFERENCE_MODELS_MIGRATION = '20261215000000_add_reference_models'
const NAME_SUGGESTIONS_MIGRATION = '20261217000000_add_name_suggestions'
const NAME_SUGGESTION_KEEP_REJECTED_MIGRATION = '20261219000000_name_suggestion_keep_rejected'
const CART_DESCRIPTION_MIGRATION = '20261220000000_add_cart_description'
const VENDOR_CATEGORIES_MIGRATION = '20261226000000_add_vendor_categories'
const LOCATION_TREE_MIGRATION = '20261227000000_add_location_tree'
const VENDOR_CATEGORY_SUGGESTIONS_MIGRATION = '20261228000000_add_vendor_category_suggestions'
const ITEM_GROUPS_MIGRATION = '20261229000000_add_item_groups'

const PARKED_ROOT = join(SERVER_DIR, '.migration-under-test')
const migrationDir = (name: string) => join(SERVER_DIR, 'prisma/migrations', name)
const parkedDir = (name: string) => join(PARKED_ROOT, name)

// Idempotent by construction: safe to call from a startup self-heal check,
// from the normal finally block, and from a SIGINT/SIGTERM handler, in any
// combination, without throwing on a directory that isn't there.
function restoreIfParked(): void {
  if (!existsSync(PARKED_ROOT)) return
  for (const name of MIGRATIONS) {
    const parked = parkedDir(name)
    if (!existsSync(parked)) continue
    if (existsSync(migrationDir(name))) {
      // Both exist — a previous restore already succeeded but the parked copy
      // was never cleaned up (e.g. two restore calls raced). Trust the live
      // migration directory and discard the stale parked copy.
      console.log(`Both ${name} and a stale parked copy exist — discarding the parked copy.`)
      rmSync(parked, { recursive: true, force: true })
      continue
    }
    console.log(`Restoring parked ${name}...`)
    renameSync(parked, migrationDir(name))
  }
  rmSync(PARKED_ROOT, { recursive: true, force: true })
}

let parked = false

// Put back the parked migrations of ONE deploy group (see migrationDeploys.ts).
// Only the names the group lists: a migration in no group, or in a later
// group, stays parked. That is what keeps a new migration out of an early
// deploy.
function restoreDeploy(label: Parameters<typeof migrationsOfDeploy>[0]): void {
  const names = migrationsOfDeploy(label)
  console.log(`Applying the "${label}" deploy: ${names.join(', ')}...`)
  for (const name of names) renameSync(parkedDir(name), migrationDir(name))
}

// A SIGINT (Ctrl-C) or SIGTERM delivered while the migration is parked would,
// with no handler registered, kill the process immediately at the OS level —
// bypassing the try/finally entirely, since Node's default disposition for
// these signals is unconditional termination, not "run pending finally
// blocks". Registering a handler overrides that default, so the process
// instead waits for in-flight synchronous work (e.g. execSync) to return
// before this handler runs, giving the restore a chance to happen.
function handleFatalSignal(signal: NodeJS.Signals): void {
  console.error(`\nReceived ${signal}.`)
  if (parked) restoreIfParked()
  process.exit(1)
}
process.on('SIGINT', handleFatalSignal)
process.on('SIGTERM', handleFatalSignal)

// ══════════════════════════════════════════════════════════════════════
// 20261114000000 — shared_carts (households H3b, task B.3)
// ══════════════════════════════════════════════════════════════════════
//
// main() calls `seedSharedCartDuplicates` after drop_user_scope and BEFORE
// shared_carts, then `assertSharedCarts` after it. The duplicate rows can only
// be written before: the migration's unique index refuses them after.
//
// Its own location, carts and items, so the expected numbers do not depend on
// what the older blocks deleted. In user-a's household. Raw SQL, because
// "Cart"."userId" is still NOT NULL here and the Prisma client no longer
// knows the column.
//
// | Cart          | Rows (id: item, quantity, userId)                       | Expected after              |
// |---------------|---------------------------------------------------------|-----------------------------|
// | sc:cart-dup   | sc-dup-b: item-sc-1, 3.5, user-b (written FIRST)        | deleted                     |
// |               | sc-dup-a: item-sc-1, 2,   user-a (written second)       | kept: 5.5, userId user-a    |
// |               | sc-tri-2: item-sc-2, 10,  user-a                        | deleted                     |
// |               | sc-tri-1: item-sc-2, 1,   user-b                        | kept: 111, userId user-b    |
// |               | sc-tri-3: item-sc-2, 100, user-m                        | deleted                     |
// | sc:cart-clean | sc-clean-1: item-sc-1, 4; sc-clean-2: item-sc-2, 6      | both unchanged              |
// | sc:cart-other | sc-other-1: item-sc-1, 7                                | unchanged, not merged       |
//
// Why each one:
//   - the pair has DIFFERENT amounts and DIFFERENT userIds, so "kept the sum"
//     and "kept its own userId" can each fail on their own. The lowest id,
//     sc-dup-a, is written SECOND: a merge that kept the first row written
//     (by ctid) instead of the lowest id fails here.
//   - the group of THREE catches a merge that only handles pairs, or that
//     deletes only one other row.
//   - sc:cart-clean holds the same two items with no duplicates: a merge that
//     touched every row of a cart that has duplicates elsewhere fails here.
//   - sc:cart-other holds item-sc-1 too, in a DIFFERENT cart: a merge grouped
//     by "itemId" alone would fold it into sc:cart-dup.
const SC_LOCATION = 'loc-sc'
const SC_CART_DUP = `${SC_LOCATION}:cart-dup`
const SC_CART_CLEAN = `${SC_LOCATION}:cart-clean`
const SC_CART_OTHER = `${SC_LOCATION}:cart-other`

interface CartItemSnapshot {
  id: string
  cartId: string
  itemId: string
  quantity: number
  userId: string
}

// Every CartItem row before shared_carts, keyed by id. Filled by
// seedSharedCartDuplicates, read by assertSharedCarts.
let cartItemsBeforeSharedCarts = new Map<string, CartItemSnapshot>()

async function seedSharedCartDuplicates(): Promise<void> {
  console.log('Seeding duplicate cart rows for shared_carts...')
  // `select`: this runs before the last deploy (see assertHouseholdsBackfill).
  const householdA = await prisma.household.findFirstOrThrow({ where: { ownerId: 'user-a' }, select: { id: true } })
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","createdAt","updatedAt")
    VALUES (${SC_LOCATION}, 'Shared carts', 9, ${householdA.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      ('item-sc-1', 'Eggs', 'package', 1, 'disabled', ${householdA.id}, NOW(), NOW()),
      ('item-sc-2', 'Flour', 'package', 1, 'disabled', ${householdA.id}, NOW(), NOW()),
      ('item-sc-3', 'Sugar', 'package', 1, 'disabled', ${householdA.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Cart" ("id","userId","locationId","lastPurchasedAt") VALUES
      (${SC_CART_DUP}, 'user-a', ${SC_LOCATION}, NULL),
      (${SC_CART_CLEAN}, 'user-b', ${SC_LOCATION}, NULL),
      (${SC_CART_OTHER}, 'user-a', ${SC_LOCATION}, NULL)
  `
  // One statement per row, so the rows are written in this order. sc-dup-b
  // goes in before sc-dup-a on purpose (see the table above).
  const rows: CartItemSnapshot[] = [
    { id: 'sc-dup-b', cartId: SC_CART_DUP, itemId: 'item-sc-1', quantity: 3.5, userId: 'user-b' },
    { id: 'sc-dup-a', cartId: SC_CART_DUP, itemId: 'item-sc-1', quantity: 2, userId: 'user-a' },
    { id: 'sc-tri-2', cartId: SC_CART_DUP, itemId: 'item-sc-2', quantity: 10, userId: 'user-a' },
    { id: 'sc-tri-1', cartId: SC_CART_DUP, itemId: 'item-sc-2', quantity: 1, userId: 'user-b' },
    { id: 'sc-tri-3', cartId: SC_CART_DUP, itemId: 'item-sc-2', quantity: 100, userId: 'user-m' },
    { id: 'sc-clean-1', cartId: SC_CART_CLEAN, itemId: 'item-sc-1', quantity: 4, userId: 'user-b' },
    { id: 'sc-clean-2', cartId: SC_CART_CLEAN, itemId: 'item-sc-2', quantity: 6, userId: 'user-a' },
    { id: 'sc-other-1', cartId: SC_CART_OTHER, itemId: 'item-sc-1', quantity: 7, userId: 'user-a' },
  ]
  for (const r of rows) {
    await prisma.$executeRaw`
      INSERT INTO "CartItem" ("id","cartId","itemId","quantity","userId")
      VALUES (${r.id}, ${r.cartId}, ${r.itemId}, ${r.quantity}, ${r.userId})
    `
  }

  // `prisma.cartItem` is safe here: "CartItem" loses no column in shared_carts.
  // The `select` is needed since cart_item_times: this runs BEFORE the last
  // deploy, and the final client would ask for "addedAt" (P2022).
  const all = await prisma.cartItem.findMany({
    select: { id: true, cartId: true, itemId: true, quantity: true, userId: true },
  })
  cartItemsBeforeSharedCarts = new Map(all.map((r) => [r.id, { ...r }]))
  assert(
    all.filter((r) => r.cartId === SC_CART_DUP && r.itemId === 'item-sc-1').length === 2 &&
      all.filter((r) => r.cartId === SC_CART_DUP && r.itemId === 'item-sc-2').length === 3,
    'before shared_carts: the duplicate pair and the group of three are really in the table — without them the merge checks below would prove nothing',
  )
}

async function assertSharedCarts(): Promise<void> {
  console.log('shared_carts — the merge:')
  // The same five columns as the snapshot. Since cart_item_times a whole row
  // also holds "addedAt" and "updatedAt", and the JSON compare below would
  // call every row changed.
  const after = new Map(
    (
      await prisma.cartItem.findMany({
        select: { id: true, cartId: true, itemId: true, quantity: true, userId: true },
      })
    ).map((r) => [r.id, r]),
  )

  // ── The pair ──
  const dupA = after.get('sc-dup-a')
  assert(
    dupA?.quantity === 5.5 && dupA.userId === 'user-a' && dupA.cartId === SC_CART_DUP && dupA.itemId === 'item-sc-1',
    `the pair: the lowest id (sc-dup-a) stays, with the sum 2 + 3.5 = 5.5 and its OWN userId user-a (read: ${JSON.stringify(dupA)})`,
  )
  assert(!after.has('sc-dup-b'), 'the pair: the other row (sc-dup-b, written first) is gone — a merge by write order instead of by lowest id fails here')

  // ── The group of three ──
  const tri1 = after.get('sc-tri-1')
  assert(
    tri1?.quantity === 111 && tri1.userId === 'user-b',
    `the group of three: sc-tri-1 stays with 1 + 10 + 100 = 111 and its own userId user-b (read: ${JSON.stringify(tri1)})`,
  )
  assert(!after.has('sc-tri-2') && !after.has('sc-tri-3'), 'the group of three: both other rows are gone')

  // ── No other row changed ──
  //
  // Every row that was in the table before, except the four merged away and
  // the two that got a new sum, must be exactly as it was. This covers the
  // cart with no duplicates (sc:cart-clean), the other cart holding the same
  // item (sc:cart-other), and every row the older blocks left behind.
  const merged = new Set(['sc-dup-a', 'sc-dup-b', 'sc-tri-1', 'sc-tri-2', 'sc-tri-3'])
  const changed: string[] = []
  for (const [id, before] of cartItemsBeforeSharedCarts) {
    if (merged.has(id)) continue
    const now = after.get(id)
    if (!now || JSON.stringify({ ...now }) !== JSON.stringify(before)) changed.push(id)
  }
  assert(
    changed.length === 0 && after.size === cartItemsBeforeSharedCarts.size - 3,
    `every row outside the two groups is unchanged, and the table lost exactly 3 rows (read: ${cartItemsBeforeSharedCarts.size} -> ${after.size}${changed.length ? `, changed: ${changed.join(', ')}` : ''})`,
  )
  assert(
    after.get('sc-other-1')?.quantity === 7 && after.get('sc-other-1')?.cartId === SC_CART_OTHER,
    'sc-other-1 holds the same item in ANOTHER cart and is not merged — a merge grouped by itemId alone fails here',
  )
  assert(
    after.get('sc-clean-1')?.quantity === 4 && after.get('sc-clean-2')?.quantity === 6,
    'the cart with no duplicates (sc:cart-clean) is unchanged',
  )

  console.log('shared_carts — the shape:')

  // ── "Cart"."userId" is gone; "CartItem"."userId" stays ──
  //
  // Both halves (apps/server/prisma/CLAUDE.md, "A column DROP inverts the
  // usual assertion shape"): the two tables share the column name, and
  // CartItem's means "added by" and must survive.
  const cartColumns = await columnNamesOf('Cart')
  assert(
    !cartColumns.has('userId') && cartColumns.has('locationId') && cartColumns.has('lastPurchasedAt'),
    `"Cart"."userId" is gone, and "locationId" and "lastPurchasedAt" stay (read: ${[...cartColumns].sort().join(', ')})`,
  )
  assert(
    (await columnNamesOf('CartItem')).has('userId'),
    '"CartItem"."userId" is still there — it means "added by" and shared_carts keeps it',
  )

  // ── Indexes ──
  const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('Cart', 'CartItem')
  `
  const pair = indexes.find((i) => i.indexname === 'CartItem_cartId_itemId_key')
  assert(
    !!pair && pair.indexdef.includes('UNIQUE') && pair.indexdef.includes('("cartId", "itemId")'),
    `"CartItem_cartId_itemId_key" is a UNIQUE index on ("cartId", "itemId") (read: ${pair?.indexdef ?? 'missing'})`,
  )
  assert(
    !indexes.some((i) => i.indexname === 'CartItem_cartId_idx'),
    '"CartItem_cartId_idx" is gone — the unique index starts with "cartId" and serves those lookups (plan decision P2)',
  )
  assert(
    !indexes.some((i) => i.indexname === 'Cart_userId_idx'),
    '"Cart_userId_idx" is gone with its column',
  )
  assert(
    indexes.some((i) => i.indexname === 'CartItem_itemId_idx'),
    '"CartItem_itemId_idx" is still there — shared_carts must not drop the other index',
  )

  // ── The unique index refuses a second row ──
  //
  // A new item in the same cart is accepted FIRST, so the refusal below
  // cannot pass because every write fails.
  await prisma.cartItem.create({
    data: { id: 'sc-new', cartId: SC_CART_DUP, itemId: 'item-sc-3', quantity: 1, userId: 'user-b' },
  })
  let duplicateCode: string | undefined
  try {
    await prisma.cartItem.create({
      data: { cartId: SC_CART_DUP, itemId: 'item-sc-1', quantity: 1, userId: 'user-b' },
    })
  } catch (err) {
    duplicateCode = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined
  }
  assert(
    duplicateCode === 'P2002',
    `a second CartItem row for (sc:cart-dup, item-sc-1) is refused with P2002, while a new item in the same cart was accepted (read: ${duplicateCode ?? 'no error'})`,
  )

  // ── A cart is written with no "userId" now ──
  await prisma.cart.create({ data: { id: `${SC_LOCATION}:cart-new`, locationId: SC_LOCATION } })
  assert(
    (await prisma.cart.findUnique({ where: { id: `${SC_LOCATION}:cart-new` } }))?.locationId === SC_LOCATION,
    'a Cart row is created with no "userId", the way the H3b server writes it',
  )
}

// ══════════════════════════════════════════════════════════════════════
// 20261118000000 — add_household_invites (households H5b, task G.1)
// ══════════════════════════════════════════════════════════════════════
//
// Additive only: a new, empty "HouseholdInvite" table and a nullable
// "User"."activeHouseholdId" (decisions T14 and T26 of
// docs/global/permissions/2026-11-18-households-plan-h5b.md). What is checked:
//
//   1. the table has the design's eleven columns, with the right type and
//      nullability for each;
//   2. "token" is unique: a second row with a NEW token is accepted first,
//      then a row with a token already used fails with 23505;
//   3. "User"."activeHouseholdId" is nullable text, every "User" row that
//      existed before reads NULL, and the column refuses a household id that
//      does not exist (so the foreign key is really there);
//   4. the column is NOT on "HouseholdMember" (the "two halves" rule in
//      apps/server/prisma/CLAUDE.md: a migration aimed at the wrong table must
//      fail here);
//   5. deleting a household sets "activeHouseholdId" to NULL (SetNull) and
//      deletes its invites (Cascade), while another household's person and
//      invite are untouched;
//   6. deleting a "User" that "usedById" names sets it to NULL and keeps the
//      invite; deleting a "User" that "createdById" names FAILS with 23503.
//
// Raw SQL for the writes, so a refused write reports the Postgres code. Every
// row this block writes has an id starting with "hi-", and the block deletes
// them all at the end.

// The Postgres error code of a failed write, or undefined when it did not
// fail. Prisma reports a failed raw query as P2010 with the Postgres code in
// `meta.code`. If that shape ever changes, the code is looked for in the
// message, so the FAIL line still says what happened.
async function postgresCodeOf(write: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await write()
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      const metaCode = (err.meta as { code?: unknown } | undefined)?.code
      if (typeof metaCode === 'string') return metaCode
    }
    const message = err instanceof Error ? err.message : String(err)
    return /\b(23\d{3})\b/.exec(message)?.[1] ?? `unexpected error: ${message.slice(0, 200)}`
  }
  return undefined
}

async function insertInvite(
  id: string,
  householdId: string,
  token: string,
  createdById: string,
  usedById: string | null,
): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "HouseholdInvite"
      ("id","householdId","token","householdRole","locationRoles","createdById","expiresAt","usedAt","usedById")
    VALUES (${id}, ${householdId}, ${token}, 'member'::"HouseholdRole",
            '[{"locationId":"hi-loc","role":"viewer"}]'::jsonb, ${createdById},
            NOW() + INTERVAL '7 days',
            CASE WHEN ${usedById}::text IS NULL THEN NULL ELSE NOW() END, ${usedById})
  `
}

async function assertHouseholdInvites(): Promise<void> {
  console.log('add_household_invites — the shape:')

  // ── 1. The table and its columns ──
  const expected: Record<string, { type: string; nullable: 'YES' | 'NO' }> = {
    id: { type: 'text', nullable: 'NO' },
    householdId: { type: 'text', nullable: 'NO' },
    token: { type: 'text', nullable: 'NO' },
    householdRole: { type: 'USER-DEFINED', nullable: 'NO' },
    locationRoles: { type: 'jsonb', nullable: 'NO' },
    createdById: { type: 'text', nullable: 'NO' },
    createdAt: { type: 'timestamp without time zone', nullable: 'NO' },
    expiresAt: { type: 'timestamp without time zone', nullable: 'NO' },
    usedAt: { type: 'timestamp without time zone', nullable: 'YES' },
    usedById: { type: 'text', nullable: 'YES' },
    revokedAt: { type: 'timestamp without time zone', nullable: 'YES' },
  }
  const inviteColumns = await columnNamesOf('HouseholdInvite')
  assert(
    inviteColumns.size === Object.keys(expected).length,
    `"HouseholdInvite" has exactly ${Object.keys(expected).length} columns (read: ${[...inviteColumns].sort().join(', ') || 'no table'})`,
  )
  for (const [column, want] of Object.entries(expected)) {
    const meta = await columnMetaOf('HouseholdInvite', column)
    assert(
      meta?.dataType === want.type && meta.isNullable === want.nullable,
      `"HouseholdInvite"."${column}" is ${want.type}, nullable=${want.nullable} (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // `data_type` says only USER-DEFINED for an enum. `udt_name` names the type,
  // so a column of the wrong enum (LocationRole) fails here.
  const roleType = await prisma.$queryRaw<{ udt_name: string }[]>`
    SELECT udt_name::text AS udt_name FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name::text = 'HouseholdInvite'
      AND column_name::text = 'householdRole'
  `
  assert(
    roleType[0]?.udt_name === 'HouseholdRole',
    `"HouseholdInvite"."householdRole" is of the type "HouseholdRole" (read: ${roleType[0]?.udt_name ?? 'column missing'})`,
  )

  // ── The three indexes ──
  const inviteIndexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('HouseholdInvite', 'User')
  `
  const indexDef = (name: string) => inviteIndexes.find((i) => i.indexname === name)?.indexdef
  const tokenIndex = indexDef('HouseholdInvite_token_key')
  // Postgres quotes a column name in `indexdef` only when it must. "token" is
  // all lower case, so it reads `(token)` with no quotes. The two camelCase
  // columns below read with quotes. (The first run against the test database,
  // 2026-11-18, failed here on `("token")`.)
  assert(
    !!tokenIndex && tokenIndex.includes('UNIQUE') && tokenIndex.includes('(token)'),
    `"HouseholdInvite_token_key" is a UNIQUE index on (token) (read: ${tokenIndex ?? 'missing'})`,
  )
  const householdIndex = indexDef('HouseholdInvite_householdId_idx')
  assert(
    !!householdIndex && !householdIndex.includes('UNIQUE') && householdIndex.includes('("householdId")'),
    `"HouseholdInvite_householdId_idx" is a plain index on ("householdId") — it lists a household's invites and serves the ON DELETE CASCADE (read: ${householdIndex ?? 'missing'})`,
  )
  const activeIndex = indexDef('User_activeHouseholdId_idx')
  assert(
    !!activeIndex && !activeIndex.includes('UNIQUE') && activeIndex.includes('("activeHouseholdId")'),
    `"User_activeHouseholdId_idx" is a plain index on ("activeHouseholdId") — it serves the ON DELETE SET NULL (read: ${activeIndex ?? 'missing'})`,
  )

  // ── 3 (first half). Every existing person reads NULL ──
  //
  // Runs before this block writes anything. The earlier blocks left many
  // "User" rows, so a count of 0 cannot pass on an empty table.
  const userRows = await prisma.user.count()
  const withActive = await prisma.user.count({ where: { activeHouseholdId: { not: null } } })
  assert(
    userRows > 0 && withActive === 0,
    `every "User" row that existed before reads "activeHouseholdId" NULL — no backfill, the server falls back to the oldest membership (read: ${withActive} of ${userRows} set)`,
  )
  const activeMeta = await columnMetaOf('User', 'activeHouseholdId')
  assert(
    activeMeta?.dataType === 'text' && activeMeta.isNullable === 'YES',
    `"User"."activeHouseholdId" is nullable text (read: ${activeMeta ? `${activeMeta.dataType}, nullable=${activeMeta.isNullable}` : 'column missing'})`,
  )

  // ── 4. Not on the other table ──
  assert(
    !(await columnNamesOf('HouseholdMember')).has('activeHouseholdId'),
    '"activeHouseholdId" is NOT on "HouseholdMember" — it belongs to the person, not to one membership',
  )

  // ── Fixture: two households, four people ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES
      ('hi-house-1','Invites One',NOW(),NOW()),
      ('hi-house-2','Invites Two',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "User" ("id","displayName","createdAt","updatedAt") VALUES
      ('hi-creator','Creator',NOW(),NOW()),
      ('hi-joiner','Joiner',NOW(),NOW()),
      ('hi-other','Other',NOW(),NOW()),
      ('hi-gone','Gone',NOW(),NOW())
  `

  // ── 3 (second half). The foreign key on "activeHouseholdId" ──
  //
  // A real household first, so the refusal below cannot pass because every
  // write fails.
  await prisma.$executeRaw`UPDATE "User" SET "activeHouseholdId" = 'hi-house-1' WHERE "id" = 'hi-joiner'`
  await prisma.$executeRaw`UPDATE "User" SET "activeHouseholdId" = 'hi-house-2' WHERE "id" = 'hi-other'`
  const unknownHousehold = await postgresCodeOf(
    () => prisma.$executeRaw`UPDATE "User" SET "activeHouseholdId" = 'hi-no-such-house' WHERE "id" = 'hi-gone'`,
  )
  assert(
    unknownHousehold === '23503',
    `"activeHouseholdId" accepts a real household and refuses one that does not exist with 23503 (read: ${unknownHousehold ?? 'no error'})`,
  )

  // ── 2. "token" is unique ──
  await insertInvite('hi-inv-1', 'hi-house-1', 'hi-token-1', 'hi-creator', null)
  await insertInvite('hi-inv-2', 'hi-house-1', 'hi-token-2', 'hi-creator', null)
  await insertInvite('hi-inv-3', 'hi-house-2', 'hi-token-3', 'hi-creator', 'hi-gone')
  const duplicateToken = await postgresCodeOf(() =>
    insertInvite('hi-inv-dup', 'hi-house-2', 'hi-token-1', 'hi-creator', null),
  )
  assert(
    duplicateToken === '23505',
    `a second invite with the token of another is refused with 23505, after two invites with new tokens were accepted (read: ${duplicateToken ?? 'no error'})`,
  )
  const roles = await prisma.$queryRaw<{ locationRoles: unknown }[]>`
    SELECT "locationRoles" FROM "HouseholdInvite" WHERE "id" = 'hi-inv-1'
  `
  assert(
    JSON.stringify(roles[0]?.locationRoles) === '[{"role":"viewer","locationId":"hi-loc"}]' ||
      JSON.stringify(roles[0]?.locationRoles) === '[{"locationId":"hi-loc","role":"viewer"}]',
    `"locationRoles" stores and returns a JSON list (read: ${JSON.stringify(roles[0]?.locationRoles)})`,
  )

  console.log('add_household_invites — the deletes:')

  // ── 5. Deleting a household: SetNull on the person, Cascade on invites ──
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'hi-house-1'`
  const people = await prisma.$queryRaw<{ id: string; activeHouseholdId: string | null }[]>`
    SELECT "id", "activeHouseholdId" FROM "User" WHERE "id" IN ('hi-joiner','hi-other')
  `
  const joiner = people.find((p) => p.id === 'hi-joiner')
  const other = people.find((p) => p.id === 'hi-other')
  assert(
    joiner !== undefined && joiner.activeHouseholdId === null,
    `deleting a household sets "activeHouseholdId" to NULL and keeps the person (read: ${JSON.stringify(joiner)})`,
  )
  assert(
    other?.activeHouseholdId === 'hi-house-2',
    `a person whose active household is ANOTHER household is untouched (read: ${JSON.stringify(other)})`,
  )
  const invitesLeft = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "HouseholdInvite" WHERE "id" LIKE 'hi-%' ORDER BY "id"
  `
  assert(
    invitesLeft.map((r) => r.id).join(',') === 'hi-inv-3',
    `deleting a household deletes its invites and keeps another household's (read: ${invitesLeft.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── 6. Deleting a "User": SetNull on usedById, Restrict on createdById ──
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" = 'hi-gone'`
  const used = await prisma.$queryRaw<{ usedById: string | null; createdById: string }[]>`
    SELECT "usedById", "createdById" FROM "HouseholdInvite" WHERE "id" = 'hi-inv-3'
  `
  assert(
    used.length === 1 && used[0]?.usedById === null && used[0]?.createdById === 'hi-creator',
    `deleting the person who used an invite sets "usedById" to NULL and keeps the invite (read: ${JSON.stringify(used)})`,
  )
  const creatorDelete = await postgresCodeOf(
    () => prisma.$executeRaw`DELETE FROM "User" WHERE "id" = 'hi-creator'`,
  )
  const creatorLeft = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM "User" WHERE "id" = 'hi-creator'
  `
  assert(
    creatorDelete === '23503' && Number(creatorLeft[0]?.n) === 1,
    `deleting a person who created an invite fails with 23503 and the person stays (read: ${creatorDelete ?? 'no error'}, rows left: ${creatorLeft[0]?.n})`,
  )

  // ── Clean up every row this block wrote ──
  await prisma.$executeRaw`DELETE FROM "HouseholdInvite" WHERE "id" LIKE 'hi-%'`
  await prisma.$executeRaw`UPDATE "User" SET "activeHouseholdId" = NULL WHERE "id" LIKE 'hi-%'`
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" LIKE 'hi-%'`
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" LIKE 'hi-%'`
}

// The values of "ActivityAction", in the order the migrations create them:
// the 19 of households H6 (decision T51; the H6b values are in it from the
// start), then the 3 of catalog templates plan PR N1c-1 (#606, migration
// 20261216000000_add_reference_activity), then NAMES_FILLED of plan PR M1
// (#608, migration 20261217000000_add_name_suggestions): 23 in all. Until
// 2026-12-11 this list held only the 19, so a run on a database with N1c-1
// stopped here; plan PR N1d added NAMES_FILLED for the same reason.
const ACTIVITY_ACTIONS = [
  'LOCATION_ROLE_SET',
  'LOCATION_ROLE_REMOVED',
  'LOCATION_LEFT',
  'HOUSEHOLD_ROLE_CHANGED',
  'INVITE_CREATED',
  'INVITE_REVOKED',
  'MEMBER_JOINED',
  'MEMBER_LEFT',
  'MEMBER_REMOVED',
  'HOUSEHOLD_CLEARED',
  'LOCATIONS_DELETED',
  'LOCATION_ITEMS_REMOVED',
  'IMPORT',
  'OWNERSHIP_OFFERED',
  'OWNERSHIP_OFFER_CANCELLED',
  'OWNERSHIP_DECLINED',
  'OWNERSHIP_ACCEPTED',
  'HANDOVER_STARTED',
  'ACCOUNT_DELETED',
  // add_reference_activity (catalog templates plan PR N1c-1)
  'REFERENCE_OVERRIDDEN',
  'REFERENCE_RESTORED',
  'NUTRIENTS_CONVERTED',
  // add_name_suggestions (catalog templates plan PR M1)
  'NAMES_FILLED',
  // add_link_suggestions
  'LINKS_ADDED',
  // add_location_items_unstocked
  'LOCATION_ITEMS_UNSTOCKED',
  // add_location_tree (sub-locations plan PR S1)
  'LOCATION_MOVED',
  // add_vendor_category_suggestions (vendor categories plan PR VC1b)
  'VENDOR_CATEGORIES_ADDED',
] as const

/** The values migration 20261216000000_add_reference_activity adds. */
const REFERENCE_ACTIVITY_ACTIONS = ['REFERENCE_OVERRIDDEN', 'REFERENCE_RESTORED', 'NUTRIENTS_CONVERTED'] as const

// add_household_activity (households H6, task J.1, decision T46). Written on
// 2026-11-20 and NOT run yet when it was written: no subagent may reach a
// database. The main session runs it with the owner's consent.
async function assertHouseholdActivity(): Promise<void> {
  console.log('add_household_activity — the shape:')

  // ── 1. The table, its columns, types and nullability ──
  const expected: Record<string, { type: string; nullable: 'YES' | 'NO' }> = {
    id: { type: 'text', nullable: 'NO' },
    householdId: { type: 'text', nullable: 'NO' },
    actorId: { type: 'text', nullable: 'NO' },
    action: { type: 'USER-DEFINED', nullable: 'NO' },
    targetUserId: { type: 'text', nullable: 'YES' },
    locationId: { type: 'text', nullable: 'YES' },
    details: { type: 'jsonb', nullable: 'YES' },
    createdAt: { type: 'timestamp without time zone', nullable: 'NO' },
  }
  const columns = await columnNamesOf('HouseholdActivity')
  assert(
    columns.size === Object.keys(expected).length,
    `"HouseholdActivity" has exactly ${Object.keys(expected).length} columns (read: ${[...columns].sort().join(', ') || 'no table'})`,
  )
  for (const [column, want] of Object.entries(expected)) {
    const meta = await columnMetaOf('HouseholdActivity', column)
    assert(
      meta?.dataType === want.type && meta.isNullable === want.nullable,
      `"HouseholdActivity"."${column}" is ${want.type}, nullable=${want.nullable} (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // `data_type` says only USER-DEFINED for an enum; `udt_name` names it.
  const actionType = await prisma.$queryRaw<{ udt_name: string }[]>`
    SELECT udt_name::text AS udt_name FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name::text = 'HouseholdActivity'
      AND column_name::text = 'action'
  `
  assert(
    actionType[0]?.udt_name === 'ActivityAction',
    `"HouseholdActivity"."action" is of the type "ActivityAction" (read: ${actionType[0]?.udt_name ?? 'column missing'})`,
  )

  // ── 2. The enum holds the values of decision T51, of N1c-1 and of M1, in order ──
  const enumValues = await prisma.$queryRaw<{ value: string }[]>`
    SELECT e.enumlabel::text AS value
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'ActivityAction'
    ORDER BY e.enumsortorder
  `
  assert(
    enumValues.map((v) => v.value).join(',') === ACTIVITY_ACTIONS.join(','),
    `"ActivityAction" holds exactly the ${ACTIVITY_ACTIONS.length} values of ACTIVITY_ACTIONS (read: ${enumValues.map((v) => v.value).join(', ') || 'no type'})`,
  )

  // ── 3. Foreign keys: ONE, on "householdId", to "Household", CASCADE ──
  //
  // Read from information_schema by COLUMN NAME, never with
  // `LIKE '%Id%'`: the H3a rehearsal matched an unrelated foreign key that
  // way and reported a false FAIL (apps/server/prisma/CLAUDE.md).
  const foreignKeys = await prisma.$queryRaw<
    { column_name: string; foreign_table: string; delete_rule: string }[]
  >`
    SELECT kcu.column_name::text AS column_name,
           ccu.table_name::text AS foreign_table,
           rc.delete_rule::text AS delete_rule
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints rc
      ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name::text = 'HouseholdActivity'
      AND tc.constraint_type = 'FOREIGN KEY'
  `
  const fkText = foreignKeys.map((f) => `${f.column_name}->${f.foreign_table} ${f.delete_rule}`).join(', ')
  assert(
    foreignKeys.length === 1 &&
      foreignKeys[0]?.column_name === 'householdId' &&
      foreignKeys[0]?.foreign_table === 'Household' &&
      foreignKeys[0]?.delete_rule === 'CASCADE',
    `"HouseholdActivity" has exactly one foreign key: "householdId" to "Household", ON DELETE CASCADE (read: ${fkText || 'none'})`,
  )
  for (const column of ['actorId', 'targetUserId', 'locationId']) {
    assert(
      !foreignKeys.some((f) => f.column_name === column),
      `"HouseholdActivity"."${column}" has NO foreign key — a log outlives the person and the location it names (read: ${fkText || 'none'})`,
    )
  }

  // ── 4. The index the Activity page reads ──
  const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'HouseholdActivity'
  `
  const pageIndex = indexes.find(
    (i) => i.indexname === 'HouseholdActivity_householdId_createdAt_id_idx',
  )?.indexdef
  // "id" is lower case, so Postgres prints it with no quotes (the H5b run
  // found the same for "token").
  assert(
    !!pageIndex &&
      !pageIndex.includes('UNIQUE') &&
      pageIndex.includes('("householdId", "createdAt" DESC, id)'),
    `"HouseholdActivity_householdId_createdAt_id_idx" is a plain index on ("householdId", "createdAt" DESC, id) (read: ${pageIndex ?? 'missing'})`,
  )

  // ── Fixture: two households, no "User" rows at all ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES
      ('ha-house-1','Activity One',NOW(),NOW()),
      ('ha-house-2','Activity Two',NOW(),NOW())
  `

  console.log('add_household_activity — the writes and the deletes:')

  // ── 5. Ids that name no row are accepted: no hidden foreign key ──
  //
  // Neither "ha-nobody" nor "ha-no-location" is a row anywhere. A foreign key
  // on any of the three columns would refuse this insert with 23503.
  const plainIds = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "HouseholdActivity" ("id","householdId","actorId","action","targetUserId","locationId","details")
      VALUES ('ha-act-1','ha-house-1','ha-nobody','LOCATION_ROLE_SET'::"ActivityAction",
              'ha-nobody-else','ha-no-location','{"locationName":"Gone","from":null,"to":"viewer"}'::jsonb)
    `,
  )
  assert(
    plainIds === undefined,
    `a row whose actor, target and location name no row is accepted (read: ${plainIds ?? 'no error'})`,
  )

  // ── 6. Defaults, and NULL for the optional columns ──
  await prisma.$executeRaw`
    INSERT INTO "HouseholdActivity" ("id","householdId","actorId","action")
    VALUES ('ha-act-2','ha-house-1','ha-nobody','HOUSEHOLD_CLEARED'::"ActivityAction"),
           ('ha-act-3','ha-house-2','ha-nobody','MEMBER_JOINED'::"ActivityAction")
  `
  const bare = await prisma.$queryRaw<
    { targetUserId: string | null; locationId: string | null; details: unknown; createdAt: Date | null }[]
  >`
    SELECT "targetUserId", "locationId", "details", "createdAt" FROM "HouseholdActivity" WHERE "id" = 'ha-act-2'
  `
  assert(
    bare.length === 1 &&
      bare[0]?.targetUserId === null &&
      bare[0]?.locationId === null &&
      bare[0]?.details === null &&
      bare[0]?.createdAt instanceof Date,
    `a row with no optional column reads them back NULL, and "createdAt" is filled in (read: ${JSON.stringify(bare)})`,
  )

  // ── 7. The enum refuses a value it does not hold ──
  const badAction = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "HouseholdActivity" ("id","householdId","actorId","action")
      VALUES ('ha-act-bad','ha-house-1','ha-nobody','NOT_AN_ACTION'::"ActivityAction")
    `,
  )
  assert(
    badAction !== undefined,
    `an action outside "ActivityAction" is refused (read: ${badAction ?? 'no error'})`,
  )

  // ── 8. A household that does not exist is refused ──
  const unknownHousehold = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "HouseholdActivity" ("id","householdId","actorId","action")
      VALUES ('ha-act-orphan','ha-no-such-house','ha-nobody','MEMBER_LEFT'::"ActivityAction")
    `,
  )
  assert(
    unknownHousehold === '23503',
    `a row for a household that does not exist is refused with 23503 (read: ${unknownHousehold ?? 'no error'})`,
  )

  // ── 9. Deleting a household deletes its rows, and no others ──
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'ha-house-1'`
  const left = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "HouseholdActivity" WHERE "id" LIKE 'ha-%' ORDER BY "id"
  `
  assert(
    left.map((r) => r.id).join(',') === 'ha-act-3',
    `deleting a household deletes its activity rows and keeps another household's (read: ${left.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── Clean up every row this block wrote ──
  await prisma.$executeRaw`DELETE FROM "HouseholdActivity" WHERE "id" LIKE 'ha-%'`
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" LIKE 'ha-%'`
}

// add_ownership_offers (households H6b, task K.1, decision T58). Written on
// 2026-11-20 and NOT run yet when it was written: no subagent may reach a
// database. The main session runs it with the owner's consent.
async function assertOwnershipOffers(): Promise<void> {
  console.log('add_ownership_offers — the shape:')

  // ── 1. The table, its columns, types and nullability ──
  const expected: Record<string, { type: string; nullable: 'YES' | 'NO' }> = {
    id: { type: 'text', nullable: 'NO' },
    householdId: { type: 'text', nullable: 'NO' },
    toUserId: { type: 'text', nullable: 'NO' },
    fromUserId: { type: 'text', nullable: 'YES' },
    kind: { type: 'USER-DEFINED', nullable: 'NO' },
    createdAt: { type: 'timestamp without time zone', nullable: 'NO' },
    dismissedAt: { type: 'timestamp without time zone', nullable: 'YES' },
  }
  const columns = await columnNamesOf('OwnershipOffer')
  assert(
    columns.size === Object.keys(expected).length,
    `"OwnershipOffer" has exactly ${Object.keys(expected).length} columns (read: ${[...columns].sort().join(', ') || 'no table'})`,
  )
  for (const [column, want] of Object.entries(expected)) {
    const meta = await columnMetaOf('OwnershipOffer', column)
    assert(
      meta?.dataType === want.type && meta.isNullable === want.nullable,
      `"OwnershipOffer"."${column}" is ${want.type}, nullable=${want.nullable} (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // `data_type` says only USER-DEFINED for an enum; `udt_name` names it.
  const kindType = await prisma.$queryRaw<{ udt_name: string }[]>`
    SELECT udt_name::text AS udt_name FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name::text = 'OwnershipOffer'
      AND column_name::text = 'kind'
  `
  assert(
    kindType[0]?.udt_name === 'OfferKind',
    `"OwnershipOffer"."kind" is of the type "OfferKind" (read: ${kindType[0]?.udt_name ?? 'column missing'})`,
  )

  // ── 2. The enum holds exactly transfer and handover, in that order ──
  const enumValues = await prisma.$queryRaw<{ value: string }[]>`
    SELECT e.enumlabel::text AS value
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'OfferKind'
    ORDER BY e.enumsortorder
  `
  assert(
    enumValues.map((v) => v.value).join(',') === 'transfer,handover',
    `"OfferKind" holds exactly transfer, handover (read: ${enumValues.map((v) => v.value).join(', ') || 'no type'})`,
  )

  // ── 3. Foreign keys: TWO, both CASCADE, and none on "fromUserId" ──
  //
  // Read from information_schema by COLUMN NAME, never with `LIKE '%Id%'`:
  // the H3a rehearsal matched an unrelated foreign key that way and reported
  // a false FAIL (apps/server/prisma/CLAUDE.md).
  const foreignKeys = await prisma.$queryRaw<
    { column_name: string; foreign_table: string; delete_rule: string }[]
  >`
    SELECT kcu.column_name::text AS column_name,
           ccu.table_name::text AS foreign_table,
           rc.delete_rule::text AS delete_rule
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints rc
      ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name::text = 'OwnershipOffer'
      AND tc.constraint_type = 'FOREIGN KEY'
    ORDER BY kcu.column_name
  `
  const fkText = foreignKeys.map((f) => `${f.column_name}->${f.foreign_table} ${f.delete_rule}`).join(', ')
  assert(
    fkText === 'householdId->Household CASCADE, toUserId->User CASCADE',
    `"OwnershipOffer" has exactly two foreign keys: "householdId" to "Household" and "toUserId" to "User", both ON DELETE CASCADE (read: ${fkText || 'none'})`,
  )
  assert(
    !foreignKeys.some((f) => f.column_name === 'fromUserId'),
    `"OwnershipOffer"."fromUserId" has NO foreign key — it only names who offered (read: ${fkText || 'none'})`,
  )

  // ── 4. The unique pair and the index by person ──
  const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'OwnershipOffer'
  `
  const pairIndex = indexes.find((i) => i.indexname === 'OwnershipOffer_householdId_toUserId_key')?.indexdef
  assert(
    !!pairIndex &&
      pairIndex.includes('UNIQUE') &&
      pairIndex.includes('("householdId", "toUserId")'),
    `"OwnershipOffer_householdId_toUserId_key" is a UNIQUE index on ("householdId", "toUserId") (read: ${pairIndex ?? 'missing'})`,
  )
  const personIndex = indexes.find((i) => i.indexname === 'OwnershipOffer_toUserId_idx')?.indexdef
  assert(
    !!personIndex && !personIndex.includes('UNIQUE') && personIndex.includes('("toUserId")'),
    `"OwnershipOffer_toUserId_idx" is a plain index on ("toUserId") (read: ${personIndex ?? 'missing'})`,
  )

  // ── Fixture: two households, three people ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES
      ('oo-house-1','Offers One',NOW(),NOW()),
      ('oo-house-2','Offers Two',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "User" ("id","displayName","createdAt","updatedAt") VALUES
      ('oo-owner','Owner',NOW(),NOW()),
      ('oo-taker','Taker',NOW(),NOW()),
      ('oo-other','Other',NOW(),NOW())
  `

  console.log('add_ownership_offers — the writes and the deletes:')

  // ── 5. Defaults, and a "fromUserId" that names no row is accepted ──
  const plainFrom = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "OwnershipOffer" ("id","householdId","toUserId","fromUserId","kind")
      VALUES ('oo-offer-1','oo-house-1','oo-taker','oo-nobody','transfer'::"OfferKind")
    `,
  )
  assert(
    plainFrom === undefined,
    `an offer whose "fromUserId" names no row is accepted (read: ${plainFrom ?? 'no error'})`,
  )
  const bare = await prisma.$queryRaw<{ dismissedAt: Date | null; createdAt: Date | null }[]>`
    SELECT "dismissedAt", "createdAt" FROM "OwnershipOffer" WHERE "id" = 'oo-offer-1'
  `
  assert(
    bare.length === 1 && bare[0]?.dismissedAt === null && bare[0]?.createdAt instanceof Date,
    `a new offer reads "dismissedAt" NULL and "createdAt" filled in (read: ${JSON.stringify(bare)})`,
  )

  // ── 6. One offer per person per household ──
  const samePair = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "OwnershipOffer" ("id","householdId","toUserId","kind")
      VALUES ('oo-offer-dup','oo-house-1','oo-taker','handover'::"OfferKind")
    `,
  )
  assert(
    samePair === '23505',
    `a second offer to the same person in the same household is refused with 23505, whatever its kind (read: ${samePair ?? 'no error'})`,
  )
  const otherPairs = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "OwnershipOffer" ("id","householdId","toUserId","fromUserId","kind") VALUES
        ('oo-offer-2','oo-house-2','oo-taker','oo-owner','transfer'::"OfferKind"),
        ('oo-offer-3','oo-house-1','oo-other',NULL,'handover'::"OfferKind"),
        ('oo-offer-4','oo-house-2','oo-other','oo-owner','transfer'::"OfferKind")
    `,
  )
  assert(
    otherPairs === undefined,
    `the same person in another household, and another person in the same household, are accepted (read: ${otherPairs ?? 'no error'})`,
  )

  // ── 7. The enum and the two foreign keys refuse what they must ──
  const badKind = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "OwnershipOffer" ("id","householdId","toUserId","kind")
      VALUES ('oo-offer-bad','oo-house-2','oo-owner','owner'::"OfferKind")
    `,
  )
  assert(badKind !== undefined, `a kind outside "OfferKind" is refused (read: ${badKind ?? 'no error'})`)
  const noHousehold = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "OwnershipOffer" ("id","householdId","toUserId","kind")
      VALUES ('oo-offer-orphan','oo-no-such-house','oo-taker','transfer'::"OfferKind")
    `,
  )
  assert(
    noHousehold === '23503',
    `an offer in a household that does not exist is refused with 23503 (read: ${noHousehold ?? 'no error'})`,
  )
  const noPerson = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "OwnershipOffer" ("id","householdId","toUserId","kind")
      VALUES ('oo-offer-nobody','oo-house-2','oo-no-such-user','transfer'::"OfferKind")
    `,
  )
  assert(
    noPerson === '23503',
    `an offer to a person with no "User" row is refused with 23503 (read: ${noPerson ?? 'no error'})`,
  )

  // ── 8. The cascades, and the absence of one ──
  const offerIds = async () =>
    (
      await prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "OwnershipOffer" WHERE "id" LIKE 'oo-%' ORDER BY "id"
      `
    )
      .map((r) => r.id)
      .join(',')

  // The person who MADE two offers goes: both offers stay (no foreign key).
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" = 'oo-owner'`
  const afterFrom = await offerIds()
  assert(
    afterFrom === 'oo-offer-1,oo-offer-2,oo-offer-3,oo-offer-4',
    `deleting the "User" who made an offer keeps the offer (read: ${afterFrom || 'none'})`,
  )

  // The person an offer is made TO goes: their offers go, in both households.
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" = 'oo-taker'`
  const afterTo = await offerIds()
  assert(
    afterTo === 'oo-offer-3,oo-offer-4',
    `deleting the "User" an offer is made to deletes their offers in every household, and no other (read: ${afterTo || 'none'})`,
  )

  // A household goes: its offers go, the other household's stay.
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'oo-house-1'`
  const afterHousehold = await offerIds()
  assert(
    afterHousehold === 'oo-offer-4',
    `deleting a household deletes its offers and keeps another household's (read: ${afterHousehold || 'none'})`,
  )

  // ── Clean up every row this block wrote ──
  await prisma.$executeRaw`DELETE FROM "OwnershipOffer" WHERE "id" LIKE 'oo-%'`
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" LIKE 'oo-%'`
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" LIKE 'oo-%'`
}

// ══════════════════════════════════════════════════════════════════════
// 20261122000000_add_location_preferences (households H7b, task M.1,
// decisions T74, T75 and T79). Written on 2026-11-22 and NOT run yet when it
// was written: no subagent may reach a database. The main session runs it
// with the owner's consent.
// ══════════════════════════════════════════════════════════════════════
//
// The migration has ONE backfill: "Location"."dataUpdatedAt" gets the newest
// "ItemStock"."updatedAt" of the location, and a location with no stock row
// keeps NULL. To prove that, the database needs, BEFORE the deploy, a
// location with several stock rows of different times, a second location
// with a stock row of its own (so the newest time must be read per
// location, not over the whole table), and a location with no stock row.
// seedLocationPreferenceBackfill writes them, with fixed times.
const LP_HOUSEHOLD_OWNER = 'user-a'
const LP_LOC_STOCK = 'lp-loc-stock'
const LP_LOC_OTHER = 'lp-loc-other'
const LP_LOC_EMPTY = 'lp-loc-empty'
// The newest of lp-loc-stock's two rows, and lp-loc-other's only row.
// lp-loc-other's row is NEWER than both of lp-loc-stock's, so a backfill that
// took the newest time of the whole table, or of the wrong location, gives
// lp-loc-stock the wrong value. A backfill that took the OLDEST time gives
// 2026-01-02, which is wrong too.
// The same times are written as SQL literals in seedLocationPreferenceBackfill.
const LP_STOCK_NEWEST = new Date('2026-03-04T05:06:07.123Z')
const LP_OTHER_ONLY = new Date('2026-05-06T00:00:00.000Z')

async function seedLocationPreferenceBackfill(): Promise<void> {
  console.log('Seeding stock rows for the add_location_preferences backfill...')
  const household = await prisma.household.findFirstOrThrow({
    where: { ownerId: LP_HOUSEHOLD_OWNER },
    select: { id: true },
  })
  // Raw SQL: the Prisma client knows "dataUpdatedAt", which is not there yet.
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","createdAt","updatedAt") VALUES
      (${LP_LOC_STOCK}, 'LP stock', 20, ${household.id}, NOW(), NOW()),
      (${LP_LOC_OTHER}, 'LP other', 21, ${household.id}, NOW(), NOW()),
      (${LP_LOC_EMPTY}, 'LP empty', 22, ${household.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      ('item-lp-1', 'LP one', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-lp-2', 'LP two', 'package', 1, 'disabled', ${household.id}, NOW(), NOW())
  `
  // The times are SQL literals, not `Date` parameters, so the session's time
  // zone cannot shift them. A "timestamp without time zone" reads back as
  // that time in UTC, which is what the three constants above say.
  await prisma.$executeRaw`
    INSERT INTO "ItemStock" ("id","itemId","locationId","createdAt","updatedAt") VALUES
      ('lp-stock-1', 'item-lp-1', ${LP_LOC_STOCK}, '2026-01-02 00:00:00', '2026-03-04 05:06:07.123'),
      ('lp-stock-2', 'item-lp-2', ${LP_LOC_STOCK}, '2026-01-02 00:00:00', '2026-01-02 00:00:00'),
      ('lp-stock-3', 'item-lp-1', ${LP_LOC_OTHER}, '2026-01-02 00:00:00', '2026-05-06 00:00:00')
  `
}

// Runs right after the last deploy, BEFORE every other block, so no later
// write has moved an "ItemStock"."updatedAt" yet.
async function assertLocationDataUpdatedAtBackfill(): Promise<void> {
  console.log('add_location_preferences — the backfill of "dataUpdatedAt":')
  const rows = await prisma.$queryRaw<{ id: string; dataUpdatedAt: Date | null }[]>`
    SELECT "id", "dataUpdatedAt" FROM "Location"
    WHERE "id" IN (${LP_LOC_STOCK}, ${LP_LOC_OTHER}, ${LP_LOC_EMPTY})
  `
  const at = (id: string) => rows.find((r) => r.id === id)?.dataUpdatedAt
  const show = (value: Date | null | undefined) =>
    value === undefined ? 'row missing' : value === null ? 'NULL' : value.toISOString()
  assert(
    at(LP_LOC_STOCK)?.getTime() === LP_STOCK_NEWEST.getTime(),
    `a location with two stock rows gets the NEWER "updatedAt" of its own rows, ${LP_STOCK_NEWEST.toISOString()} (read: ${show(at(LP_LOC_STOCK))})`,
  )
  assert(
    at(LP_LOC_OTHER)?.getTime() === LP_OTHER_ONLY.getTime(),
    `a second location gets the time of its own stock row, ${LP_OTHER_ONLY.toISOString()} (read: ${show(at(LP_LOC_OTHER))})`,
  )
  assert(
    at(LP_LOC_EMPTY) === null,
    `a location with no stock row keeps NULL (read: ${show(at(LP_LOC_EMPTY))})`,
  )

  // And the same rule for EVERY location of the fixture, not only the three
  // seeded above. IS DISTINCT FROM treats NULL = NULL as equal, so a location
  // with no stock row passes only when it reads NULL.
  const wrong = await prisma.$queryRaw<{ id: string }[]>`
    SELECT l."id" FROM "Location" l
    WHERE l."dataUpdatedAt" IS DISTINCT FROM (
      SELECT max(s."updatedAt") FROM "ItemStock" s WHERE s."locationId" = l."id"
    )
  `
  const total = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Location"`
  assert(
    wrong.length === 0,
    `every one of the ${total[0]?.n ?? '?'} locations reads the newest "updatedAt" of its own stock rows, or NULL when it has none (wrong: ${wrong.map((r) => r.id).join(', ') || 'none'})`,
  )

  // Clean up the seeded rows, so no later block counts them.
  await prisma.$executeRaw`DELETE FROM "ItemStock" WHERE "id" LIKE 'lp-stock-%'`
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'item-lp-%'`
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" LIKE 'lp-loc-%'`
}

async function assertLocationPreferences(): Promise<void> {
  console.log('add_location_preferences — the shape:')

  // ── 1. The enum holds exactly the four sorts, in that order ──
  const enumValues = await prisma.$queryRaw<{ value: string }[]>`
    SELECT e.enumlabel::text AS value
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'LocationSort'
    ORDER BY e.enumsortorder
  `
  const enumText = enumValues.map((v) => v.value).join(',')
  assert(
    enumText === 'name,lastUpdated,lastVisited,custom',
    `"LocationSort" holds exactly name, lastUpdated, lastVisited, custom (read: ${enumText || 'no type'})`,
  )

  // ── 2. The two new columns on existing tables are nullable, and on the
  //       right table ──
  const sortMeta = await columnMetaOf('User', 'locationSort')
  const sortType = await prisma.$queryRaw<{ udt_name: string }[]>`
    SELECT udt_name::text AS udt_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = 'User' AND column_name::text = 'locationSort'
  `
  assert(
    sortMeta?.dataType === 'USER-DEFINED' &&
      sortMeta.isNullable === 'YES' &&
      sortType[0]?.udt_name === 'LocationSort',
    `"User"."locationSort" is a nullable "LocationSort" (read: ${sortMeta ? `${sortMeta.dataType} ${sortType[0]?.udt_name ?? '?'}, nullable=${sortMeta.isNullable}` : 'column missing'})`,
  )
  const userRows = await prisma.user.count()
  const withSort = await prisma.user.count({ where: { locationSort: { not: null } } })
  assert(
    withSort === 0,
    `every existing "User" row reads "locationSort" NULL — no backfill, the server fills in the default (read: ${withSort} of ${userRows} set)`,
  )
  const dataMeta = await columnMetaOf('Location', 'dataUpdatedAt')
  assert(
    dataMeta?.dataType === 'timestamp without time zone' && dataMeta.isNullable === 'YES',
    `"Location"."dataUpdatedAt" is a nullable timestamp (read: ${dataMeta ? `${dataMeta.dataType}, nullable=${dataMeta.isNullable}` : 'column missing'})`,
  )
  assert(
    !(await columnNamesOf('ItemStock')).has('dataUpdatedAt') &&
      !(await columnNamesOf('Household')).has('locationSort'),
    '"dataUpdatedAt" is NOT on "ItemStock" and "locationSort" is NOT on "Household" — each is on its own table only',
  )

  // ── 3. The table, its columns, types and nullability ──
  // The whole "last" group is deployed before this block, so it reads the
  // final table: 20261227000000_add_location_tree added the two nullable
  // "includeSub…" columns.
  const expected: Record<string, { type: string; nullable: 'YES' | 'NO' }> = {
    userId: { type: 'text', nullable: 'NO' },
    locationId: { type: 'text', nullable: 'NO' },
    customOrder: { type: 'integer', nullable: 'YES' },
    lastVisitedAt: { type: 'timestamp without time zone', nullable: 'YES' },
    updatedAt: { type: 'timestamp without time zone', nullable: 'NO' },
    includeSubLocations: { type: 'boolean', nullable: 'YES' },
    includeSubLocationWarnings: { type: 'boolean', nullable: 'YES' },
  }
  const columns = await columnNamesOf('LocationPreference')
  assert(
    columns.size === Object.keys(expected).length,
    `"LocationPreference" has exactly ${Object.keys(expected).length} columns (read: ${[...columns].sort().join(', ') || 'no table'})`,
  )
  for (const [column, want] of Object.entries(expected)) {
    const meta = await columnMetaOf('LocationPreference', column)
    assert(
      meta?.dataType === want.type && meta.isNullable === want.nullable,
      `"LocationPreference"."${column}" is ${want.type}, nullable=${want.nullable} (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // ── 4. The primary key and the index on "locationId" ──
  const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'LocationPreference'
  `
  const pkey = indexes.find((i) => i.indexname === 'LocationPreference_pkey')?.indexdef
  assert(
    !!pkey && pkey.includes('UNIQUE') && pkey.includes('("userId", "locationId")'),
    `"LocationPreference_pkey" is the primary key on ("userId", "locationId") (read: ${pkey ?? 'missing'})`,
  )
  const byLocation = indexes.find((i) => i.indexname === 'LocationPreference_locationId_idx')?.indexdef
  assert(
    !!byLocation && !byLocation.includes('UNIQUE') && byLocation.includes('("locationId")'),
    `"LocationPreference_locationId_idx" is a plain index on ("locationId") (read: ${byLocation ?? 'missing'})`,
  )
  assert(
    indexes.length === 2,
    `"LocationPreference" has exactly two indexes (read: ${indexes.map((i) => i.indexname).join(', ') || 'none'})`,
  )

  // ── 5. Foreign keys: exactly TWO, both CASCADE ──
  //
  // Read from information_schema by COLUMN NAME, never with `LIKE '%Id%'`:
  // the H3a rehearsal matched an unrelated foreign key that way and reported
  // a false FAIL (apps/server/prisma/CLAUDE.md).
  const foreignKeys = await prisma.$queryRaw<
    { column_name: string; foreign_table: string; delete_rule: string }[]
  >`
    SELECT kcu.column_name::text AS column_name,
           ccu.table_name::text AS foreign_table,
           rc.delete_rule::text AS delete_rule
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints rc
      ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name::text = 'LocationPreference'
      AND tc.constraint_type = 'FOREIGN KEY'
    ORDER BY kcu.column_name
  `
  const fkText = foreignKeys.map((f) => `${f.column_name}->${f.foreign_table} ${f.delete_rule}`).join(', ')
  assert(
    fkText === 'locationId->Location CASCADE, userId->User CASCADE',
    `"LocationPreference" has exactly two foreign keys: "locationId" to "Location" and "userId" to "User", both ON DELETE CASCADE (read: ${fkText || 'none'})`,
  )

  // ── Fixture: one household, two locations, two people ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt")
    VALUES ('lp-house','Preferences',NOW(),NOW())
  `
  // "topLocationId" is NOT NULL since 20261227000000_add_location_tree. A
  // top location names itself as its top.
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","topLocationId","createdAt","updatedAt") VALUES
      ('lp-loc-1','One',0,'lp-house','lp-loc-1',NOW(),NOW()),
      ('lp-loc-2','Two',1,'lp-house','lp-loc-2',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "User" ("id","displayName","createdAt","updatedAt") VALUES
      ('lp-mia','Mia',NOW(),NOW()),
      ('lp-bea','Bea',NOW(),NOW())
  `

  console.log('add_location_preferences — the writes and the deletes:')

  // ── 6. A new row: NULL order and visit; one row per person per location ──
  const first = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "LocationPreference" ("userId","locationId","updatedAt") VALUES
        ('lp-mia','lp-loc-1',NOW()),
        ('lp-mia','lp-loc-2',NOW()),
        ('lp-bea','lp-loc-1',NOW()),
        ('lp-bea','lp-loc-2',NOW())
    `,
  )
  assert(first === undefined, `four preference rows, two people x two locations, are accepted (read: ${first ?? 'no error'})`)
  const bare = await prisma.$queryRaw<{ customOrder: number | null; lastVisitedAt: Date | null }[]>`
    SELECT "customOrder", "lastVisitedAt" FROM "LocationPreference"
    WHERE "userId" = 'lp-mia' AND "locationId" = 'lp-loc-1'
  `
  assert(
    bare.length === 1 && bare[0]?.customOrder === null && bare[0]?.lastVisitedAt === null,
    `a new row reads "customOrder" and "lastVisitedAt" NULL (read: ${JSON.stringify(bare)})`,
  )
  const samePair = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "LocationPreference" ("userId","locationId","customOrder","updatedAt")
      VALUES ('lp-mia','lp-loc-1',3,NOW())
    `,
  )
  assert(
    samePair === '23505',
    `a second row for the same person and location is refused with 23505 (read: ${samePair ?? 'no error'})`,
  )
  const noLocation = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "LocationPreference" ("userId","locationId","updatedAt")
      VALUES ('lp-mia','lp-no-such-location',NOW())
    `,
  )
  assert(
    noLocation === '23503',
    `a row for a location that does not exist is refused with 23503 (read: ${noLocation ?? 'no error'})`,
  )
  const noPerson = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "LocationPreference" ("userId","locationId","updatedAt")
      VALUES ('lp-no-such-user','lp-loc-1',NOW())
    `,
  )
  assert(
    noPerson === '23503',
    `a row for a person with no "User" row is refused with 23503 (read: ${noPerson ?? 'no error'})`,
  )

  // ── 7. The two cascades ──
  const prefKeys = async () =>
    (
      await prisma.$queryRaw<{ k: string }[]>`
        SELECT "userId" || '@' || "locationId" AS k FROM "LocationPreference"
        WHERE "userId" LIKE 'lp-%' ORDER BY 1
      `
    )
      .map((r) => r.k)
      .join(',')

  // A location goes: its rows go, the other location's stay.
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" = 'lp-loc-1'`
  const afterLocation = await prefKeys()
  assert(
    afterLocation === 'lp-bea@lp-loc-2,lp-mia@lp-loc-2',
    `deleting a location deletes its preference rows and keeps another location's (read: ${afterLocation || 'none'})`,
  )

  // A person goes: their rows go, the other person's stay.
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" = 'lp-mia'`
  const afterUser = await prefKeys()
  assert(
    afterUser === 'lp-bea@lp-loc-2',
    `deleting a "User" deletes their preference rows and keeps another person's (read: ${afterUser || 'none'})`,
  )

  // ── Clean up every row this block wrote ──
  await prisma.$executeRaw`DELETE FROM "LocationPreference" WHERE "userId" LIKE 'lp-%'`
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" LIKE 'lp-loc-%'`
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'lp-house'`
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" LIKE 'lp-%'`
}

// ══════════════════════════════════════════════════════════════════════
// 20261125000000 — "Item"."consumable"
// ══════════════════════════════════════════════════════════════════════
//
// One NOT NULL column with DEFAULT true and no backfill: Postgres fills every
// existing row with the default while it adds the column. So the checks are:
//
//   1. the column is on "Item" and NOT on "ItemStock" (the two tables share
//      field names, so "present on Item" alone cannot catch the wrong table)
//   2. it is a NOT NULL boolean with DEFAULT true
//   3. every "Item" row written BEFORE the migration reads true. The ids are
//      read before the last deploy, in `itemIdsBeforeConsumable`
//   4. a row inserted without the column reads true, an explicit NULL is
//      refused (23502), and false is stored as false, so check 3 cannot pass
//      by the column being unwritable

// Read in the pre-deploy phase. Raw SQL: the Prisma client knows
// "consumable", which is not there yet.
async function itemIdsBeforeConsumable(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Item"`
  return rows.map((r) => r.id)
}

async function assertItemConsumable(idsBefore: readonly string[]): Promise<void> {
  console.log('add_item_consumable:')

  // ── 1. On the right table ──
  assert((await columnNamesOf('Item')).has('consumable'), '"Item"."consumable" exists')
  assert(
    !(await columnNamesOf('ItemStock')).has('consumable'),
    '"consumable" is NOT on "ItemStock" — it is global item configuration, not per-location state',
  )

  // ── 2. NOT NULL boolean, DEFAULT true ──
  const meta = await columnMetaOf('Item', 'consumable')
  const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
    SELECT column_default::text AS column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = 'Item' AND column_name::text = 'consumable'
  `
  const columnDefault = defaults[0]?.column_default ?? null
  assert(
    meta?.dataType === 'boolean' && meta.isNullable === 'NO',
    `"Item"."consumable" is a NOT NULL boolean (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
  )
  assert(columnDefault === 'true', `"Item"."consumable" defaults to true (read: ${columnDefault ?? 'no default'})`)

  // ── 3. Every row written before the migration reads true ──
  // Some of those rows were deleted by later checks, so read the ones left.
  const before = await prisma.$queryRaw<{ id: string; consumable: boolean | null }[]>`
    SELECT "id", "consumable" FROM "Item" WHERE "id" = ANY(${[...idsBefore]})
  `
  assert(
    before.length > 0,
    `at least one "Item" row written before the migration is still there to check (read: ${before.length} of ${idsBefore.length})`,
  )
  const notTrue = before.filter((r) => r.consumable !== true).map((r) => `${r.id}=${String(r.consumable)}`)
  assert(
    notTrue.length === 0,
    `every "Item" row written before the migration reads consumable = true (${before.length} rows; not true: ${notTrue.join(', ') || 'none'})`,
  )

  // ── 4. Writes after the migration ──
  const householdId = (
    await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Household" WHERE "ownerId" = 'user-a'`
  )[0]?.id
  assert(householdId !== undefined, "user-a's household exists, for the consumable write checks")
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt")
    VALUES ('item-consumable-default','Rice','package',1,'disabled',${householdId},NOW(),NOW())
  `
  const omitted = await prisma.$queryRaw<{ consumable: boolean | null }[]>`
    SELECT "consumable" FROM "Item" WHERE "id" = 'item-consumable-default'
  `
  assert(
    omitted[0]?.consumable === true,
    `an "Item" inserted without "consumable" reads true (read: ${String(omitted[0]?.consumable)})`,
  )
  const nullCode = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","consumable","householdId","createdAt","updatedAt")
      VALUES ('item-consumable-null','Cup','package',1,'disabled',NULL,${householdId},NOW(),NOW())
    `,
  )
  assert(nullCode === '23502', `an explicit NULL "consumable" is refused with 23502 (read: ${nullCode ?? 'no error'})`)
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","consumable","householdId","createdAt","updatedAt")
    VALUES ('item-consumable-false','Cup','package',1,'disabled',false,${householdId},NOW(),NOW())
  `
  const stored = await prisma.item.findUnique({ where: { id: 'item-consumable-false' }, select: { consumable: true } })
  assert(stored?.consumable === false, `an "Item" written with consumable = false reads false (read: ${String(stored?.consumable)})`)

  // Clean up, so no later block counts these rows.
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'item-consumable-%'`
}

// ══════════════════════════════════════════════════════════════════════
// 20261126000000 — "ItemStock"."isActive"
// ══════════════════════════════════════════════════════════════════════
//
// Design: docs/features/items/2026-11-26-item-stock-active-design.md. Written
// on 2026-11-27 and NOT run yet when it was written: no subagent may reach a
// database. The main session runs it with the owner's consent.
//
// One NOT NULL column with DEFAULT true, then ONE backfill UPDATE: a row with
// target 0 gets false, because "target 0" meant "inactive here" until now.
// So the checks are:
//
//   1. the column is on "ItemStock" and NOT on "Item" (the two tables share
//      field names, so "present on ItemStock" alone cannot catch the wrong
//      table)
//   2. it is a NOT NULL boolean with DEFAULT true
//   3. the three rows seeded BEFORE the deploy, read back by id: target 0
//      reads false, target 5 and target 0.5 read true. 0.5 is there so a
//      backfill that compared with `< 1` or rounded the target is caught
//   4. every "ItemStock" row of the fixture follows the old rule, not only
//      the three seeded ones
//   5. a row inserted without the column reads true, even with target 0 (the
//      default is the constant true, not the old rule), and an explicit NULL
//      is refused (23502)
//
// Removing the UPDATE from the migration must make check 3 fail on the
// target 0 row (it would read true). That mutation needs a database, so the
// main session runs it.
const IA_LOC = 'ia-loc'
const IA_STOCK_ZERO = 'ia-stock-0'
const IA_STOCK_FIVE = 'ia-stock-5'
const IA_STOCK_HALF = 'ia-stock-half'

// Runs in the pre-deploy phase. Raw SQL: the Prisma client knows "isActive",
// which is not there yet.
async function seedItemStockIsActiveBackfill(): Promise<void> {
  console.log('Seeding stock rows for the add_item_stock_is_active backfill...')
  const household = await prisma.household.findFirstOrThrow({
    where: { ownerId: 'user-a' },
    select: { id: true },
  })
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","createdAt","updatedAt")
    VALUES (${IA_LOC}, 'IA location', 30, ${household.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      ('item-ia-0', 'IA zero', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-ia-5', 'IA five', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-ia-half', 'IA half', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-ia-new', 'IA new', 'package', 1, 'disabled', ${household.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "ItemStock" ("id","itemId","locationId","targetQuantity","createdAt","updatedAt") VALUES
      (${IA_STOCK_ZERO}, 'item-ia-0', ${IA_LOC}, 0, NOW(), NOW()),
      (${IA_STOCK_FIVE}, 'item-ia-5', ${IA_LOC}, 5, NOW(), NOW()),
      (${IA_STOCK_HALF}, 'item-ia-half', ${IA_LOC}, 0.5, NOW(), NOW())
  `
}

// Runs right after the last deploy, after assertLocationDataUpdatedAtBackfill
// (which must be first) and before every other block, so no later write has
// changed a stock row yet.
async function assertItemStockIsActive(): Promise<void> {
  console.log('add_item_stock_is_active:')

  // ── 1. On the right table ──
  assert((await columnNamesOf('ItemStock')).has('isActive'), '"ItemStock"."isActive" exists')
  assert(
    !(await columnNamesOf('Item')).has('isActive'),
    '"isActive" is NOT on "Item" — it is per-location state, not global item configuration',
  )

  // ── 2. NOT NULL boolean, DEFAULT true ──
  const meta = await columnMetaOf('ItemStock', 'isActive')
  const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
    SELECT column_default::text AS column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = 'ItemStock' AND column_name::text = 'isActive'
  `
  const columnDefault = defaults[0]?.column_default ?? null
  assert(
    meta?.dataType === 'boolean' && meta.isNullable === 'NO',
    `"ItemStock"."isActive" is a NOT NULL boolean (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
  )
  assert(columnDefault === 'true', `"ItemStock"."isActive" defaults to true (read: ${columnDefault ?? 'no default'})`)

  // ── 3. The three seeded rows, read back by id ──
  const seeded = await prisma.$queryRaw<{ id: string; isActive: boolean | null }[]>`
    SELECT "id", "isActive" FROM "ItemStock"
    WHERE "id" IN (${IA_STOCK_ZERO}, ${IA_STOCK_FIVE}, ${IA_STOCK_HALF})
  `
  const activeOf = (id: string) => {
    const row = seeded.find((r) => r.id === id)
    return row === undefined ? 'row missing' : String(row.isActive)
  }
  assert(
    activeOf(IA_STOCK_ZERO) === 'false',
    `a stock row with target 0 before the migration reads isActive = false (read: ${activeOf(IA_STOCK_ZERO)})`,
  )
  assert(
    activeOf(IA_STOCK_FIVE) === 'true',
    `a stock row with target 5 before the migration reads isActive = true (read: ${activeOf(IA_STOCK_FIVE)})`,
  )
  assert(
    activeOf(IA_STOCK_HALF) === 'true',
    `a stock row with target 0.5 before the migration reads isActive = true (read: ${activeOf(IA_STOCK_HALF)})`,
  )

  // ── 4. Every stock row of the fixture follows the old rule ──
  const wrong = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "ItemStock" WHERE "isActive" IS DISTINCT FROM ("targetQuantity" <> 0)
  `
  const total = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "ItemStock"`
  assert(
    wrong.length === 0,
    `every one of the ${total[0]?.n ?? '?'} stock rows reads isActive = (targetQuantity <> 0) (wrong: ${wrong.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── 5. Writes after the migration ──
  await prisma.$executeRaw`
    INSERT INTO "ItemStock" ("id","itemId","locationId","targetQuantity","createdAt","updatedAt")
    VALUES ('ia-stock-default', 'item-ia-new', ${IA_LOC}, 0, NOW(), NOW())
  `
  const omitted = await prisma.$queryRaw<{ isActive: boolean | null }[]>`
    SELECT "isActive" FROM "ItemStock" WHERE "id" = 'ia-stock-default'
  `
  assert(
    omitted[0]?.isActive === true,
    `a stock row inserted without "isActive", with target 0, reads true (read: ${String(omitted[0]?.isActive)})`,
  )
  await prisma.$executeRaw`DELETE FROM "ItemStock" WHERE "id" = 'ia-stock-default'`
  const nullCode = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "ItemStock" ("id","itemId","locationId","isActive","createdAt","updatedAt")
      VALUES ('ia-stock-null', 'item-ia-new', ${IA_LOC}, NULL, NOW(), NOW())
    `,
  )
  assert(nullCode === '23502', `an explicit NULL "isActive" is refused with 23502 (read: ${nullCode ?? 'no error'})`)

  // Clean up, so no later block counts these rows.
  await prisma.$executeRaw`DELETE FROM "ItemStock" WHERE "id" LIKE 'ia-stock-%'`
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'item-ia-%'`
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" = ${IA_LOC}`
}

// ══════════════════════════════════════════════════════════════════════
// 20261130000000 — "names" on the six catalog models (catalog names PR 2)
// ══════════════════════════════════════════════════════════════════════
//
// Design: docs/features/items/2026-11-28-catalog-name-i18n-design.md. Plan:
// docs/features/items/2026-11-29-catalog-name-i18n-plan.md, task S.2. Written
// on 2026-11-29 and NOT run yet when it was written: no subagent may reach a
// database. The main session runs it with the owner's consent.
//
// The shape is "a constant default PLUS backfill UPDATEs PLUS a guard"
// (apps/server/prisma/CLAUDE.md). So the checks are:
//
//   1. the eight columns are jsonb, NOT NULL, DEFAULT '{}', on the right
//      tables, and "ItemStock" has none of them
//   2. the sort: each name is under 'tw' when it holds a Han character, else
//      under 'en', TRIMMED with the same 25 characters as JS trim(); a blank
//      name keeps '{}'; the "name" mirror column is NOT changed
//   3. the template fill: a whole template name gets the other language; a
//      name that only CONTAINS one ("Organic Milk", "Kirkland 牛奶") gets
//      nothing; recipes and shelves get nothing (no templates)
//   4. the units: EN from TW with all 44 unit rows, TW from EN only for an EN
//      name that one unit row uses, so "piece" and "bunch" get no 'tw'
//   5. no other row of the fixture is left with '{}' (the guard's rule, read
//      back). Names only: no older fixture row has a unit, so the units are
//      checked on the seeded rows alone
//
// Mutation checks for the main session's run (plan, task S.2):
//   - delete the EN-from-TW UPDATE of "Item": the 牛奶 check fails
//   - add ('piece', '個') to the EN-to-TW unit lists: the piece check fails
//   - delete the sort UPDATE of "Vendor": the migration's guard raises and
//     names "Vendor"
//
// Every row this block writes has an id starting with "cn-", and the block
// deletes them all at the end.

// Items whose name is checked: [id, name as stored before the migration].
const CN_ITEMS = [
  ['cn-item-milk', 'Milk'],
  ['cn-item-niunai', '牛奶'],
  ['cn-item-kirkland', 'Kirkland 牛奶'],
  ['cn-item-organic', 'Organic Milk'],
  ['cn-item-spaced', ' milk '],
  // Ends in U+3000, the full-width space a Zhuyin keyboard types.
  ['cn-item-ideo-space', '牛奶\u3000'],
  ['cn-item-tab-end', 'Milk\t'],
  ['cn-item-tab', '\t'],
] as const

// Items whose units are checked: [id, unit]. The same value is written to
// "packageUnit" AND "measurementUnit", so both columns are checked.
const CN_UNIT_ITEMS = [
  ['cn-unit-bottle', 'bottle'],
  ['cn-unit-ml', 'ML'],
  ['cn-unit-ke', '顆'],
  ['cn-unit-piece', 'piece'],
  ['cn-unit-bunch', 'bunch'],
  ['cn-unit-empty', ''],
  ['cn-unit-null', null],
] as const

// Runs in the pre-deploy phase. Raw SQL: the Prisma client knows "names",
// which is not there yet, and Prisma would write its default into its own
// INSERT (the rule in apps/server/prisma/CLAUDE.md).
async function seedCatalogNames(): Promise<void> {
  console.log('Seeding catalog rows for the add_catalog_names sort and fill...')
  const household = await prisma.household.findFirstOrThrow({
    where: { ownerId: 'user-a' },
    select: { id: true },
  })
  const h = household.id
  for (const [id, name] of CN_ITEMS) {
    await prisma.$executeRaw`
      INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt")
      VALUES (${id}, ${name}, 'package', 1, 'disabled', ${h}, NOW(), NOW())
    `
  }
  for (const [id, unit] of CN_UNIT_ITEMS) {
    await prisma.$executeRaw`
      INSERT INTO "Item" ("id","name","packageUnit","measurementUnit","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt")
      VALUES (${id}, ${`Unit ${id}`}, ${unit}, ${unit}, 'package', 1, 'disabled', ${h}, NOW(), NOW())
    `
  }
  await prisma.$executeRaw`
    INSERT INTO "Vendor" ("id","name","householdId") VALUES
      ('cn-vendor-ikea', 'IKEA', ${h}),
      ('cn-vendor-711', '7-ELEVEN', ${h})
  `
  await prisma.$executeRaw`
    INSERT INTO "TagType" ("id","name","color","householdId") VALUES ('cn-tagtype', 'Kind of thing', 'red', ${h})
  `
  await prisma.$executeRaw`
    INSERT INTO "Tag" ("id","name","typeId","householdId") VALUES ('cn-tag-snacks', 'Snacks', 'cn-tagtype', ${h})
  `
  await prisma.$executeRaw`
    INSERT INTO "Recipe" ("id","name","householdId") VALUES ('cn-recipe-toast', 'Toast', ${h})
  `
  await prisma.$executeRaw`
    INSERT INTO "Shelf" ("id","name","type","order","householdId","createdAt","updatedAt")
    VALUES ('cn-shelf-top', 'Top', 'manual', 0, ${h}, NOW(), NOW())
  `
}

// The same map, with no regard to key order. JSON from Postgres is a plain
// object; `expected` lists every key it must have and no other.
function sameNames(read: unknown, expected: Record<string, string>): boolean {
  if (read === null || typeof read !== 'object' || Array.isArray(read)) return false
  const got = read as Record<string, unknown>
  const keys = Object.keys(expected)
  return Object.keys(got).length === keys.length && keys.every((k) => got[k] === expected[k])
}

const CATALOG_NAME_COLUMNS = [
  ['Item', 'names'],
  ['Item', 'packageUnitNames'],
  ['Item', 'measurementUnitNames'],
  ['Tag', 'names'],
  ['TagType', 'names'],
  ['Vendor', 'names'],
  ['Recipe', 'names'],
  ['Shelf', 'names'],
] as const

async function assertCatalogNames(): Promise<void> {
  console.log('add_catalog_names:')

  // ── 1. The columns ──
  for (const [table, column] of CATALOG_NAME_COLUMNS) {
    const meta = await columnMetaOf(table, column)
    const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
      SELECT column_default::text AS column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name::text = ${table} AND column_name::text = ${column}
    `
    const columnDefault = defaults[0]?.column_default ?? null
    assert(
      meta?.dataType === 'jsonb' && meta.isNullable === 'NO',
      `"${table}"."${column}" is a NOT NULL jsonb (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
    assert(
      columnDefault === "'{}'::jsonb",
      `"${table}"."${column}" defaults to '{}' (read: ${columnDefault ?? 'no default'})`,
    )
  }
  const stockColumns = await columnNamesOf('ItemStock')
  const onStock = ['names', 'packageUnitNames', 'measurementUnitNames'].filter((c) => stockColumns.has(c))
  assert(
    onStock.length === 0,
    `no names column is on "ItemStock" — names are catalog data, not per-location state${onStock.length ? ` (found: ${onStock.join(', ')})` : ''}`,
  )

  // ── 2 and 3. Item names: the sort, the trim and the fill ──
  const items = await prisma.$queryRaw<
    { id: string; name: string; names: unknown; packageUnitNames: unknown; measurementUnitNames: unknown }[]
  >`
    SELECT "id", "name", "names", "packageUnitNames", "measurementUnitNames" FROM "Item" WHERE "id" LIKE 'cn-%'
  `
  const item = (id: string) => items.find((r) => r.id === id)
  const show = (v: unknown) => (v === undefined ? 'row missing' : JSON.stringify(v))
  const expectedItemNames: [string, Record<string, string>, string][] = [
    ['cn-item-milk', { en: 'Milk', tw: '牛奶' }, '"Milk" is sorted to en and gets the template TW'],
    ['cn-item-niunai', { tw: '牛奶', en: 'Milk' }, '"牛奶" is sorted to tw and gets the template EN'],
    ['cn-item-kirkland', { tw: 'Kirkland 牛奶' }, '"Kirkland 牛奶" holds a Han character, so it goes to tw, and gets no EN: only a WHOLE name matches'],
    ['cn-item-organic', { en: 'Organic Milk' }, '"Organic Milk" gets no TW: only a WHOLE name matches'],
    ['cn-item-spaced', { en: 'milk', tw: '牛奶' }, '" milk " is stored trimmed and matches "Milk" without case'],
    ['cn-item-ideo-space', { tw: '牛奶', en: 'Milk' }, '"牛奶" + U+3000 is trimmed like JS trim(), so it matches, the same as the Dexie upgrade'],
    ['cn-item-tab-end', { en: 'Milk', tw: '牛奶' }, '"Milk" + a tab is trimmed and matches'],
    ['cn-item-tab', {}, 'a name that is only a tab keeps {}'],
  ]
  for (const [id, expected, what] of expectedItemNames) {
    assert(sameNames(item(id)?.names, expected), `${what} (read: ${show(item(id)?.names)})`)
  }
  const mirrorsKept = CN_ITEMS.filter(([id, name]) => item(id)?.name !== name).map(([id]) => id)
  assert(
    mirrorsKept.length === 0,
    `the "name" mirror column is not changed by the trim: every seeded name reads back exactly as written (changed: ${mirrorsKept.join(', ') || 'none'})`,
  )

  // ── 4. The units, in both columns ──
  const expectedUnits: [string, Record<string, string>, string][] = [
    ['cn-unit-bottle', { en: 'bottle', tw: '瓶' }, '"bottle" gets TW 瓶'],
    ['cn-unit-ml', { en: 'ML', tw: '毫升' }, '"ML" keeps its own case and gets TW 毫升 (matched without case on "mL")'],
    ['cn-unit-ke', { tw: '顆', en: 'piece' }, '"顆" gets EN "piece" from the 44-row TW-to-EN list'],
    ['cn-unit-piece', { en: 'piece' }, '"piece" gets NO tw: 14 unit rows use it, so it is not in the EN-to-TW list'],
    ['cn-unit-bunch', { en: 'bunch' }, '"bunch" gets NO tw: 2 unit rows use it'],
    ['cn-unit-empty', {}, "an empty unit '' keeps {}"],
    ['cn-unit-null', {}, 'a NULL unit keeps {}'],
  ]
  for (const [id, expected, what] of expectedUnits) {
    const row = item(id)
    assert(sameNames(row?.packageUnitNames, expected), `packageUnitNames: ${what} (read: ${show(row?.packageUnitNames)})`)
    assert(
      sameNames(row?.measurementUnitNames, expected),
      `measurementUnitNames: ${what} (read: ${show(row?.measurementUnitNames)})`,
    )
  }

  // ── The other five tables ──
  const namesOf = async (table: string, id: string): Promise<unknown> => {
    const rows = await prisma.$queryRawUnsafe<{ names: unknown }[]>(
      `SELECT "names" FROM "${table}" WHERE "id" = $1`,
      id,
    )
    return rows[0]?.names
  }
  const expectedOther: [string, string, Record<string, string>, string][] = [
    ['Vendor', 'cn-vendor-ikea', { en: 'IKEA', tw: 'IKEA' }, '"IKEA" gets TW "IKEA": the fill also runs when the two template names are the same (D9)'],
    ['Vendor', 'cn-vendor-711', { en: '7-ELEVEN', tw: '7-ELEVEN' }, '"7-ELEVEN" keeps its own EN and gets the template TW "7-ELEVEN" (matched without case on "7-Eleven")'],
    ['Tag', 'cn-tag-snacks', { en: 'Snacks', tw: '零食' }, 'the tag "Snacks" gets TW 零食'],
    ['TagType', 'cn-tagtype', { en: 'Kind of thing' }, 'a tag type that is not a template keeps EN only'],
    ['Recipe', 'cn-recipe-toast', { en: 'Toast' }, 'the recipe "Toast" keeps EN only: there are no recipe templates'],
    ['Shelf', 'cn-shelf-top', { en: 'Top' }, 'the shelf "Top" keeps EN only: there are no shelf templates'],
  ]
  for (const [table, id, expected, what] of expectedOther) {
    const read = await namesOf(table, id)
    assert(sameNames(read, expected), `${what} (read: ${show(read)})`)
  }

  // ── 5. No other fixture row is left with {} ──
  // The fixture's own names are plain words with no blank character at either
  // end, so btrim() with no list is enough here. The seeded "cn-" rows are
  // checked one by one above, the blank ones included.
  for (const table of ['Item', 'Tag', 'TagType', 'Vendor', 'Recipe', 'Shelf'] as const) {
    const left = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT "id" FROM "${table}" WHERE btrim("name") <> '' AND "names" = '{}'::jsonb AND "id" NOT LIKE 'cn-%'`,
    )
    const total = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"`)
    assert(
      left.length === 0,
      `every "${table}" row of the fixture with a name has a non-empty "names" (${total[0]?.n ?? '?'} rows; empty: ${left.map((r) => r.id).join(', ') || 'none'})`,
    )
  }
  // Clean up, so no later block counts these rows. The tag before its type.
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'cn-%'`
  await prisma.$executeRaw`DELETE FROM "Vendor" WHERE "id" LIKE 'cn-%'`
  await prisma.$executeRaw`DELETE FROM "Tag" WHERE "id" LIKE 'cn-%'`
  await prisma.$executeRaw`DELETE FROM "TagType" WHERE "id" LIKE 'cn-%'`
  await prisma.$executeRaw`DELETE FROM "Recipe" WHERE "id" LIKE 'cn-%'`
  await prisma.$executeRaw`DELETE FROM "Shelf" WHERE "id" LIKE 'cn-%'`
}

// ══════════════════════════════════════════════════════════════════════
// 20261207000000 — "ItemStock"."lastCheckedAt" (MCP plan PR 1b, task 1b.1)
// ══════════════════════════════════════════════════════════════════════
//
// Design: docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 5.3.
// Written on 2026-12-07 and NOT run yet when it was written: no subagent may
// reach a database. The main session runs it with the owner's consent.
//
// One nullable column, then ONE backfill UPDATE: each stock row gets the
// newest "occurredAt" of the logs of the SAME item at the SAME location. So
// the checks are:
//
//   1. the column is on "ItemStock" and NOT on "Item"; it is a nullable
//      "timestamp without time zone" with no default
//   2. the rows seeded BEFORE the deploy, read back by id:
//      (a) lc-stock-two-logs has two logs at its own location: the NEWER
//          one wins. It also has a log at ANOTHER location that is newer
//          still, so a backfill that ignores the location gives a third,
//          wrong value
//      (b) lc-stock-other-only has its only log at ANOTHER location: NULL
//          (the location trap of the root CLAUDE.md)
//      (c) lc-stock-no-log has no log: NULL
//   3. every "ItemStock" row of the fixture follows the rule, not only the
//      three seeded ones
//   4. a row inserted after the deploy without the column reads NULL
//
// Mutation checks for the main session's run (plan, task 1b.1):
//   - drop `AND s."locationId" = l."locationId"` from the WHERE: check 2 (b)
//     fails (it reads the other location's time), and so does (a)
//   - `MIN` instead of `MAX`: check 2 (a) fails (it reads the older time)
//
// Every row this block writes has an id starting with "lc-" or "item-lc-",
// and the block deletes them all at the end.
const LC_LOC = 'lc-loc'
const LC_LOC_OTHER = 'lc-loc-other'
const LC_STOCK_TWO_LOGS = 'lc-stock-two-logs'
const LC_STOCK_OTHER_ONLY = 'lc-stock-other-only'
const LC_STOCK_NO_LOG = 'lc-stock-no-log'
// The newer of lc-stock-two-logs' two logs at lc-loc. The older one is
// 2026-02-01; the log of the same item at lc-loc-other is 2026-06-01, newer
// than both. The same times are SQL literals in seedLastCheckedBackfill.
const LC_TWO_LOGS_NEWEST = new Date('2026-03-04T05:06:07.123Z')

// Runs in the pre-deploy phase. Raw SQL: the Prisma client knows
// "lastCheckedAt", which is not there yet.
async function seedLastCheckedBackfill(): Promise<void> {
  console.log('Seeding stock rows and logs for the add_item_stock_last_checked_at backfill...')
  const household = await prisma.household.findFirstOrThrow({
    where: { ownerId: 'user-a' },
    select: { id: true },
  })
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","createdAt","updatedAt") VALUES
      (${LC_LOC}, 'LC location', 40, ${household.id}, NOW(), NOW()),
      (${LC_LOC_OTHER}, 'LC other location', 41, ${household.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      ('item-lc-a', 'LC two logs', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-lc-b', 'LC other only', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-lc-c', 'LC no log', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      ('item-lc-new', 'LC new', 'package', 1, 'disabled', ${household.id}, NOW(), NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "ItemStock" ("id","itemId","locationId","createdAt","updatedAt") VALUES
      (${LC_STOCK_TWO_LOGS}, 'item-lc-a', ${LC_LOC}, NOW(), NOW()),
      (${LC_STOCK_OTHER_ONLY}, 'item-lc-b', ${LC_LOC}, NOW(), NOW()),
      (${LC_STOCK_NO_LOG}, 'item-lc-c', ${LC_LOC}, NOW(), NOW())
  `
  // The times are SQL literals, not `Date` parameters, so the session's time
  // zone cannot shift them. The NEWER log is inserted first, so a backfill
  // that took the first or the last row by insertion order is not right by
  // luck. "InventoryLog"."userId" has no foreign key.
  await prisma.$executeRaw`
    INSERT INTO "InventoryLog" ("id","itemId","delta","quantity","occurredAt","userId","locationId") VALUES
      ('lc-log-a-new', 'item-lc-a', 1, 2, '2026-03-04 05:06:07.123', 'user-a', ${LC_LOC}),
      ('lc-log-a-old', 'item-lc-a', 1, 1, '2026-02-01 00:00:00', 'user-a', ${LC_LOC}),
      ('lc-log-a-elsewhere', 'item-lc-a', 1, 9, '2026-06-01 00:00:00', 'user-a', ${LC_LOC_OTHER}),
      ('lc-log-b-elsewhere', 'item-lc-b', 1, 1, '2026-05-01 00:00:00', 'user-a', ${LC_LOC_OTHER})
  `
}

// Runs right after the last deploy, after assertItemStockIsActive and before
// every later block, so no later write has added a log or a stock row yet.
// It only reads until its own clean-up.
async function assertLastCheckedBackfill(): Promise<void> {
  console.log('add_item_stock_last_checked_at:')

  // ── 1. On the right table, nullable, no default ──
  assert(
    (await columnNamesOf('ItemStock')).has('lastCheckedAt'),
    '"ItemStock"."lastCheckedAt" exists',
  )
  assert(
    !(await columnNamesOf('Item')).has('lastCheckedAt'),
    '"lastCheckedAt" is NOT on "Item" — it is per-location state, not global item configuration',
  )
  const meta = await columnMetaOf('ItemStock', 'lastCheckedAt')
  assert(
    meta?.dataType === 'timestamp without time zone' && meta.isNullable === 'YES',
    `"ItemStock"."lastCheckedAt" is a nullable timestamp (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
  )
  const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
    SELECT column_default::text AS column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = 'ItemStock' AND column_name::text = 'lastCheckedAt'
  `
  assert(
    (defaults[0]?.column_default ?? null) === null,
    `"ItemStock"."lastCheckedAt" has no default (read: ${defaults[0]?.column_default ?? 'none'})`,
  )

  // ── 2. The three seeded rows, read back by id ──
  const rows = await prisma.$queryRaw<{ id: string; lastCheckedAt: Date | null }[]>`
    SELECT "id", "lastCheckedAt" FROM "ItemStock"
    WHERE "id" IN (${LC_STOCK_TWO_LOGS}, ${LC_STOCK_OTHER_ONLY}, ${LC_STOCK_NO_LOG})
  `
  const at = (id: string) => {
    const row = rows.find((r) => r.id === id)
    return row === undefined ? undefined : row.lastCheckedAt
  }
  const show = (value: Date | null | undefined) =>
    value === undefined ? 'row missing' : value === null ? 'NULL' : value.toISOString()
  assert(
    at(LC_STOCK_TWO_LOGS)?.getTime() === LC_TWO_LOGS_NEWEST.getTime(),
    `a stock row with two logs at its location gets the NEWER "occurredAt", ${LC_TWO_LOGS_NEWEST.toISOString()}, not the older one and not the other location's (read: ${show(at(LC_STOCK_TWO_LOGS))})`,
  )
  assert(
    at(LC_STOCK_OTHER_ONLY) === null,
    `a stock row whose only log is at ANOTHER location keeps NULL (read: ${show(at(LC_STOCK_OTHER_ONLY))})`,
  )
  assert(
    at(LC_STOCK_NO_LOG) === null,
    `a stock row with no log keeps NULL (read: ${show(at(LC_STOCK_NO_LOG))})`,
  )

  // ── 3. Every stock row of the fixture follows the rule ──
  // IS DISTINCT FROM treats NULL = NULL as equal, so a row with no log at its
  // location passes only when it reads NULL.
  const wrong = await prisma.$queryRaw<{ id: string }[]>`
    SELECT s."id" FROM "ItemStock" s
    WHERE s."lastCheckedAt" IS DISTINCT FROM (
      SELECT max(l."occurredAt") FROM "InventoryLog" l
      WHERE l."itemId" = s."itemId" AND l."locationId" = s."locationId"
    )
  `
  const total = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "ItemStock"`
  assert(
    wrong.length === 0,
    `every one of the ${total[0]?.n ?? '?'} stock rows reads the newest log time of its own item and location, or NULL (wrong: ${wrong.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── 4. A row written after the deploy, without the column ──
  await prisma.$executeRaw`
    INSERT INTO "ItemStock" ("id","itemId","locationId","createdAt","updatedAt")
    VALUES ('lc-stock-new', 'item-lc-new', ${LC_LOC}, NOW(), NOW())
  `
  const omitted = await prisma.$queryRaw<{ lastCheckedAt: Date | null }[]>`
    SELECT "lastCheckedAt" FROM "ItemStock" WHERE "id" = 'lc-stock-new'
  `
  assert(
    omitted.length === 1 && omitted[0]?.lastCheckedAt === null,
    `a stock row inserted without "lastCheckedAt" reads NULL (read: ${show(omitted[0]?.lastCheckedAt)})`,
  )

  // Clean up, so no later block counts these rows. Logs and stock rows also
  // go with their location (ON DELETE CASCADE); deleted by id anyway.
  await prisma.$executeRaw`DELETE FROM "InventoryLog" WHERE "id" LIKE 'lc-log-%'`
  await prisma.$executeRaw`DELETE FROM "ItemStock" WHERE "id" LIKE 'lc-stock-%'`
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'item-lc-%'`
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" IN (${LC_LOC}, ${LC_LOC_OTHER})`
}

// ══════════════════════════════════════════════════════════════════════
// 20261208000000 — "Household"."stockFreshDays"
// ══════════════════════════════════════════════════════════════════════
//
// MCP plan PR 1c, task 1c.3 (design 2026-12-06, M5 and section 7). Written
// on 2026-12-07 and NOT run yet when it was written: no subagent may reach a
// database. The main session runs it with the owner's consent.
//
// One NOT NULL integer with DEFAULT 1 and no backfill: Postgres fills every
// existing row with the default while it adds the column. So the checks are:
//
//   1. the column is on "Household", a NOT NULL integer with DEFAULT 1
//   2. every "Household" row written BEFORE the migration reads 1. The ids
//      are read before the last deploy, in `householdIdsBeforeStockFreshDays`
//   3. a row inserted without the column reads 1, an explicit NULL is
//      refused (23502), and 7 is stored as 7, so check 2 cannot pass by the
//      column being unwritable
//
// A mutation that proves check 1 and check 2 can fail: write `DEFAULT 2`
// instead of `DEFAULT 1` in the migration. Check 1 must then fail with
// `defaults to 1 (read: 2)`, and check 2 with `not 1: <id>=2, ...`.

// Read in the pre-deploy phase. Raw SQL: the Prisma client knows
// "stockFreshDays", which is not there yet.
async function householdIdsBeforeStockFreshDays(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Household"`
  return rows.map((r) => r.id)
}

async function assertHouseholdStockFreshDays(idsBefore: readonly string[]): Promise<void> {
  console.log('add_household_stock_fresh_days:')

  // ── 1. NOT NULL integer, DEFAULT 1 ──
  const meta = await columnMetaOf('Household', 'stockFreshDays')
  const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
    SELECT column_default::text AS column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = 'Household' AND column_name::text = 'stockFreshDays'
  `
  const columnDefault = defaults[0]?.column_default ?? null
  assert(
    meta?.dataType === 'integer' && meta.isNullable === 'NO',
    `"Household"."stockFreshDays" is a NOT NULL integer (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
  )
  assert(columnDefault === '1', `"Household"."stockFreshDays" defaults to 1 (read: ${columnDefault ?? 'no default'})`)

  // ── 2. Every household written before the migration reads 1 ──
  // Some of them may have been deleted by later checks, so read the ones left.
  const before = await prisma.$queryRaw<{ id: string; stockFreshDays: number | null }[]>`
    SELECT "id", "stockFreshDays" FROM "Household" WHERE "id" = ANY(${[...idsBefore]})
  `
  assert(
    before.length > 0,
    `at least one "Household" row written before the migration is still there to check (read: ${before.length} of ${idsBefore.length})`,
  )
  const notOne = before.filter((r) => r.stockFreshDays !== 1).map((r) => `${r.id}=${String(r.stockFreshDays)}`)
  assert(
    notOne.length === 0,
    `every "Household" row written before the migration reads stockFreshDays = 1 (${before.length} rows; not 1: ${notOne.join(', ') || 'none'})`,
  )

  // ── 3. Writes after the migration ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt")
    VALUES ('hh-fresh-default','Fresh default',NOW(),NOW())
  `
  const omitted = await prisma.$queryRaw<{ stockFreshDays: number | null }[]>`
    SELECT "stockFreshDays" FROM "Household" WHERE "id" = 'hh-fresh-default'
  `
  assert(
    omitted[0]?.stockFreshDays === 1,
    `a "Household" inserted without "stockFreshDays" reads 1 (read: ${String(omitted[0]?.stockFreshDays)})`,
  )
  const nullCode = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "Household" ("id","name","stockFreshDays","createdAt","updatedAt")
      VALUES ('hh-fresh-null','Fresh null',NULL,NOW(),NOW())
    `,
  )
  assert(nullCode === '23502', `an explicit NULL "stockFreshDays" is refused with 23502 (read: ${nullCode ?? 'no error'})`)
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","stockFreshDays","createdAt","updatedAt")
    VALUES ('hh-fresh-seven','Fresh seven',7,NOW(),NOW())
  `
  const stored = await prisma.household.findUnique({
    where: { id: 'hh-fresh-seven' },
    select: { stockFreshDays: true },
  })
  assert(
    stored?.stockFreshDays === 7,
    `a "Household" written with stockFreshDays = 7 reads 7 (read: ${String(stored?.stockFreshDays)})`,
  )

  // Clean up, so no later block counts these rows (the households checks
  // count one household per "User" row).
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" LIKE 'hh-fresh-%'`
}

// ══════════════════════════════════════════════════════════════════════
// 20261209000000 — "AccessToken"
// ══════════════════════════════════════════════════════════════════════
//
// MCP plan PR 2a, task 2a.1 (design 2026-12-06, section 9.1). Written on
// 2026-12-07 and NOT run yet when it was written: no subagent may reach a
// database. The main session runs it with the owner's consent.
//
// A new, empty table, so no seed step. The checks:
//
//   1. the table, its 10 columns, their types and nullability
//   2. exactly two foreign keys, "householdId" to "Household" and "userId"
//      to "User", both ON DELETE CASCADE (read by column name)
//   3. "AccessToken_tokenHash_key" is a UNIQUE index on ("tokenHash"), and
//      the two plain indexes on ("userId") and ("householdId") exist
//   4. a second row with the same "tokenHash" is refused (23505); a row for
//      a household or a person that does not exist is refused (23503)
//   5. a new row reads "createdAt" filled in and the three nullable times
//      NULL
//   6. deleting a household deletes its tokens and no other; deleting a
//      "User" row deletes that person's tokens and no other
//
// Mutations that prove the checks can fail (run by the main session):
//   - in migration.sql, change the "householdId" foreign key's
//     `ON DELETE CASCADE` to `ON DELETE RESTRICT`. Check 2 must fail with
//     `read: householdId->Household RESTRICT, userId->User CASCADE`, and
//     check 6 must fail (the household delete raises 23503).
//   - delete the `CREATE UNIQUE INDEX "AccessToken_tokenHash_key"` line.
//     Check 3 must fail with `(read: missing)`, and check 4 with
//     `refused with 23505 (read: no error)`.
/**
 * cart_item_times (MCP "added by" PR, 2026-12-07): two nullable timestamps
 * on "CartItem", with NO default and NO backfill. Every row written before
 * the deploy must read NULL ("unknown"), not the migration time.
 */
async function assertCartItemTimes(): Promise<void> {
  console.log('cart_item_times:')
  const cartItemColumns = await columnNamesOf('CartItem')
  const cartColumns = await columnNamesOf('Cart')
  for (const column of ['addedAt', 'updatedAt']) {
    assert(cartItemColumns.has(column), `"CartItem"."${column}" exists`)
    assert(!cartColumns.has(column), `"${column}" is NOT on "Cart": it is the time of one cart row`)
    const meta = await columnMetaOf('CartItem', column)
    assert(
      meta?.dataType === 'timestamp without time zone' && meta.isNullable === 'YES',
      `"CartItem"."${column}" is a nullable timestamp (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
    const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
      SELECT column_default::text AS column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name::text = 'CartItem' AND column_name::text = ${column}
    `
    assert(
      (defaults[0]?.column_default ?? null) === null,
      `"CartItem"."${column}" has no default (read: ${defaults[0]?.column_default ?? 'none'})`,
    )
  }
  // The rows written before the deploy (seedSharedCartDuplicates and the
  // older blocks) must still be there, and must read NULL in both columns:
  // "unknown", not the migration time.
  const before = [...cartItemsBeforeSharedCarts.keys()]
  const kept = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM "CartItem" WHERE "id" = ANY(${before})
  `
  assert(
    (kept[0]?.n ?? 0) > 0,
    `some cart rows from before the deploy are still there to check (read: ${kept[0]?.n ?? 0})`,
  )
  const stamped = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "CartItem"
    WHERE "id" = ANY(${before}) AND ("addedAt" IS NOT NULL OR "updatedAt" IS NOT NULL)
  `
  assert(
    stamped.length === 0,
    `every cart row from before the deploy reads NULL in both columns (read: ${stamped.map((r) => r.id).join(', ') || 'none'})`,
  )
}

/**
 * add_cart_description (cart description plan PR 1): "Cart"."description" is
 * a nullable text and "Cart"."links" is a NOT NULL jsonb with DEFAULT '[]'.
 * No backfill. Every cart row written before the deploy must read NULL and
 * '[]'. Neither column is on "CartItem".
 */
async function assertCartDescription(): Promise<void> {
  console.log('add_cart_description:')
  const cartColumns = await columnNamesOf('Cart')
  const cartItemColumns = await columnNamesOf('CartItem')
  for (const column of ['description', 'links']) {
    assert(cartColumns.has(column), `"Cart"."${column}" exists`)
    assert(!cartItemColumns.has(column), `"${column}" is NOT on "CartItem": it belongs to the cart`)
  }
  const description = await columnMetaOf('Cart', 'description')
  assert(
    description?.dataType === 'text' && description.isNullable === 'YES',
    `"Cart"."description" is a nullable text (read: ${description ? `${description.dataType}, nullable=${description.isNullable}` : 'column missing'})`,
  )
  const links = await columnMetaOf('Cart', 'links')
  assert(
    links?.dataType === 'jsonb' && links.isNullable === 'NO',
    `"Cart"."links" is a NOT NULL jsonb (read: ${links ? `${links.dataType}, nullable=${links.isNullable}` : 'column missing'})`,
  )
  // No block before this one writes a cart description or links, and none
  // writes a cart row since the deploy, so every row here is an old row.
  const rows = await prisma.$queryRaw<{ total: number; unchanged: number }[]>`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE "description" IS NULL AND "links" = '[]'::jsonb)::int AS unchanged
    FROM "Cart"
  `
  const total = rows[0]?.total ?? 0
  assert(total > 0, `some cart rows from before the deploy are still there to check (read: ${total})`)
  assert(
    rows[0]?.unchanged === total,
    `every cart row from before the deploy reads description NULL and links '[]' (read: ${rows[0]?.unchanged ?? 0} of ${total})`,
  )
}

/**
 * add_vendor_categories (vendor categories plan PR VC1a, task VC1a.2):
 * "Vendor"."categories" is a NOT NULL text[] with DEFAULT '{}'. No backfill.
 * Every vendor row written before the deploy must read '{}'.
 */
async function assertVendorCategories(): Promise<void> {
  console.log('add_vendor_categories:')
  const meta = await columnMetaOf('Vendor', 'categories')
  assert(
    meta?.dataType === 'ARRAY' && meta.isNullable === 'NO',
    `"Vendor"."categories" is a NOT NULL array (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
  )
  // No block before this one writes a vendor's categories, so every vendor
  // row here is an old row.
  const rows = await prisma.$queryRaw<{ total: number; empty: number }[]>`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE "categories" = '{}'::text[])::int AS empty
    FROM "Vendor"
  `
  const total = rows[0]?.total ?? 0
  assert(total > 0, `some vendor rows from before the deploy are still there to check (read: ${total})`)
  assert(
    rows[0]?.empty === total,
    `every vendor row from before the deploy reads categories '{}' (read: ${rows[0]?.empty ?? 0} of ${total})`,
  )
}

/**
 * add_location_tree (sub-locations plan PR S1, task S1.1): every location from
 * before the deploy is a top location (`parentId` NULL, `topLocationId` =
 * its own id) with every warning switch off and 180 days; every household
 * reads `maxLocationDepth` 4; every preference row reads NULL for the two
 * view choices. Reads only: it runs right after the deploy, before any block
 * writes a location.
 */
async function assertLocationTreeBackfill(): Promise<void> {
  console.log('add_location_tree:')
  const top = await columnMetaOf('Location', 'topLocationId')
  assert(
    top?.isNullable === 'NO',
    `"Location"."topLocationId" is NOT NULL (read: ${top ? `nullable=${top.isNullable}` : 'column missing'})`,
  )
  const parent = await columnMetaOf('Location', 'parentId')
  assert(
    parent?.isNullable === 'YES',
    `"Location"."parentId" is nullable (read: ${parent ? `nullable=${parent.isNullable}` : 'column missing'})`,
  )
  const rows = await prisma.$queryRaw<{ total: number; old: number }[]>`
    SELECT count(*)::int AS total,
           count(*) FILTER (
             WHERE "parentId" IS NULL AND "topLocationId" = "id"
               AND NOT "warnExpiring" AND NOT "warnNotChecked" AND NOT "warnLowStock"
               AND "notCheckedDays" = 180
           )::int AS old
    FROM "Location"
  `
  const total = rows[0]?.total ?? 0
  assert(total > 0, `some location rows from before the deploy are still there to check (read: ${total})`)
  assert(
    rows[0]?.old === total,
    `every location from before the deploy is a top location with its switches off and 180 days (read: ${rows[0]?.old ?? 0} of ${total})`,
  )
  const households = await prisma.$queryRaw<{ total: number; four: number }[]>`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE "maxLocationDepth" = 4)::int AS four
    FROM "Household"
  `
  const householdTotal = households[0]?.total ?? 0
  assert(householdTotal > 0, `some households from before the deploy are still there (read: ${householdTotal})`)
  assert(
    households[0]?.four === householdTotal,
    `every household from before the deploy reads maxLocationDepth 4 (read: ${households[0]?.four ?? 0} of ${householdTotal})`,
  )
  const preferences = await prisma.$queryRaw<{ total: number; unset: number }[]>`
    SELECT count(*)::int AS total,
           count(*) FILTER (
             WHERE "includeSubLocations" IS NULL AND "includeSubLocationWarnings" IS NULL
           )::int AS unset
    FROM "LocationPreference"
  `
  assert(
    preferences[0]?.unset === preferences[0]?.total,
    `every preference row from before the deploy reads NULL for both view choices (read: ${preferences[0]?.unset ?? 0} of ${preferences[0]?.total ?? 0})`,
  )
}

/**
 * add_location_tree, the foreign keys and checks (design 2.1, risk R3). A
 * household with House › Go bag › Power:
 *
 * - a single DELETE of a parent that still has a child fails with 23503;
 * - one DELETE of the whole household's locations passes (NO ACTION checks
 *   at the end of the statement);
 * - `notCheckedDays` 0 and `maxLocationDepth` 9 fail with 23514.
 *
 * It writes its own rows, so it runs last.
 */
async function assertLocationTreeForeignKeys(): Promise<void> {
  console.log('add_location_tree, foreign keys:')
  const household = await prisma.household.create({ data: { name: 'Tree household' } })
  const householdId = household.id
  await prisma.location.create({
    data: { id: 'loc-tree-house', topLocationId: 'loc-tree-house', name: 'House', order: 0, householdId },
  })
  await prisma.location.create({
    data: {
      id: 'loc-tree-bag',
      parentId: 'loc-tree-house',
      topLocationId: 'loc-tree-house',
      name: 'Go bag',
      order: 0,
      householdId,
    },
  })
  await prisma.location.create({
    data: {
      id: 'loc-tree-power',
      parentId: 'loc-tree-bag',
      topLocationId: 'loc-tree-house',
      name: 'Power',
      order: 0,
      householdId,
    },
  })
  const single = await postgresCodeOf(
    () => prisma.$executeRaw`DELETE FROM "Location" WHERE "id" = 'loc-tree-bag'`,
  )
  assert(single === '23503', `a single DELETE of a parent with a child fails with 23503 (read: ${single ?? 'no error'})`)
  const days = await postgresCodeOf(
    () => prisma.$executeRaw`UPDATE "Location" SET "notCheckedDays" = 0 WHERE "id" = 'loc-tree-house'`,
  )
  assert(days === '23514', `notCheckedDays 0 fails the CHECK with 23514 (read: ${days ?? 'no error'})`)
  const depth = await postgresCodeOf(
    () => prisma.$executeRaw`UPDATE "Household" SET "maxLocationDepth" = 9 WHERE "id" = ${householdId}`,
  )
  assert(depth === '23514', `maxLocationDepth 9 fails the CHECK with 23514 (read: ${depth ?? 'no error'})`)
  const all = await postgresCodeOf(
    () => prisma.$executeRaw`DELETE FROM "Location" WHERE "householdId" = ${householdId}`,
  )
  assert(all === undefined, `one DELETE of every location of the household passes (read: ${all ?? 'no error'})`)
  const left = await prisma.location.count({ where: { householdId } })
  assert(left === 0, `the one DELETE removed all three locations (left: ${left})`)
  await prisma.household.delete({ where: { id: householdId } })
}

// ══════════════════════════════════════════════════════════════════════
// add_descriptions (notes plan PR 1, task 1.2)
// ══════════════════════════════════════════════════════════════════════
//
// Eight nullable "description" columns, and ONE backfill: "Item"."description"
// from "Item"."note" (design 2026-12-07, 5.1a step 1). The three items cover
// the three cases of the backfill's WHERE: a note, an empty note (which stays
// '' in SQL; cleanText runs only on writes) and no note.
//
// Since notes PR 8 the same "last" deploy also runs drop_item_note, so
// "Item"."note" is GONE when these checks run. The "note" of every item is
// read just before the deploy instead (itemNotesBeforeDrop), and the checks
// compare each "description" with that text.
const DESC_ITEM_NOTE = 'item-desc-note'
const DESC_ITEM_EMPTY = 'item-desc-empty'
const DESC_ITEM_NULL = 'item-desc-null'
const DESCRIPTION_TABLES = [
  'Household',
  'Location',
  'Item',
  'Vendor',
  'Recipe',
  'Shelf',
  'Tag',
  'TagType',
] as const

// Runs BEFORE the last deploy. Raw SQL only: the Prisma client is built on
// the final schema, so `prisma.item.create` would ask for "description" in
// its RETURNING and fail with P2022 on a table that does not have it yet.
async function seedItemDescriptionBackfill(): Promise<void> {
  console.log('Seeding items for the add_descriptions backfill...')
  const household = await prisma.household.findFirstOrThrow({
    where: { ownerId: 'user-a' },
    select: { id: true },
  })
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","note","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      (${DESC_ITEM_NOTE}, 'Desc with note', 'Buy organic', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      (${DESC_ITEM_EMPTY}, 'Desc empty note', '', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      (${DESC_ITEM_NULL}, 'Desc no note', NULL, 'package', 1, 'disabled', ${household.id}, NOW(), NOW())
  `
}

// Runs BEFORE the last deploy, after every seed step that writes an item:
// the "note" of every "Item" row, by id. Raw SQL: the Prisma client is built
// on the final schema, which has no `note`.
async function itemNotesBeforeDrop(): Promise<Map<string, string | null>> {
  const rows = await prisma.$queryRaw<{ id: string; note: string | null }[]>`
    SELECT "id", "note" FROM "Item"
  `
  return new Map(rows.map((r) => [r.id, r.note]))
}

// Runs after the last deploy. It only reads, then deletes its own rows.
async function assertItemDescriptionBackfill(notesBefore: ReadonlyMap<string, string | null>): Promise<void> {
  console.log('add_descriptions:')

  // ── 1. The eight columns: nullable text, no default ──
  for (const table of DESCRIPTION_TABLES) {
    const meta = await columnMetaOf(table, 'description')
    assert(
      meta?.dataType === 'text' && meta.isNullable === 'YES',
      `"${table}"."description" is a nullable text column (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
    const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
      SELECT column_default::text AS column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name::text = ${table} AND column_name::text = 'description'
    `
    assert(
      (defaults[0]?.column_default ?? null) === null,
      `"${table}"."description" has no default (read: ${defaults[0]?.column_default ?? 'none'})`,
    )
  }

  // ── 2. The three seeded items: description equals the old note ──
  const rows = await prisma.$queryRaw<{ id: string; description: string | null }[]>`
    SELECT "id", "description" FROM "Item"
    WHERE "id" IN (${DESC_ITEM_NOTE}, ${DESC_ITEM_EMPTY}, ${DESC_ITEM_NULL})
  `
  const byId = new Map(rows.map((r) => [r.id, r]))
  const show = (id: string) => JSON.stringify(byId.get(id) ?? 'row missing')
  assert(
    byId.get(DESC_ITEM_NOTE)?.description === 'Buy organic',
    `an item with a note gets it as its description (read: ${show(DESC_ITEM_NOTE)})`,
  )
  assert(
    byId.get(DESC_ITEM_EMPTY)?.description === '',
    `an item with an empty note gets '' as its description, as stored (read: ${show(DESC_ITEM_EMPTY)})`,
  )
  assert(
    byId.has(DESC_ITEM_NULL) && byId.get(DESC_ITEM_NULL)?.description === null,
    `an item with no note keeps a NULL description (read: ${show(DESC_ITEM_NULL)})`,
  )

  // ── 3. Every item row from before the deploy: description equals its old note ──
  // A row deleted by an earlier block after the deploy is skipped. The seed
  // steps wrote at least one item with a note, so the map cannot be empty.
  const after = await prisma.$queryRaw<{ id: string; description: string | null }[]>`
    SELECT "id", "description" FROM "Item"
  `
  const differ = after.filter((r) => notesBefore.has(r.id) && notesBefore.get(r.id) !== r.description)
  const compared = after.filter((r) => notesBefore.has(r.id)).length
  assert(
    compared > 0 && differ.length === 0,
    `every "Item" row from before the deploy has its old "note" as its "description" (compared: ${compared}; differ: ${differ.map((r) => r.id).join(', ') || 'none'})`,
  )

  // Clean up its own rows, like the other backfill blocks. Nothing names
  // these items (no stock row, tag, vendor or recipe link).
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'item-desc-%'`
}

// ══════════════════════════════════════════════════════════════════════
// drop_item_note (notes plan PR 8, task 8.2)
// ══════════════════════════════════════════════════════════════════════
//
// A column DROP needs two halves (apps/server/prisma/CLAUDE.md): "note" is
// gone from "Item", and the column that keeps the text, "description", is
// still there and kept the text. Read from information_schema: a SELECT of a
// dropped column throws 42703 before `assert` is reached. Runs BEFORE
// assertItemDescriptionBackfill, which deletes the seeded items.
async function assertItemNoteDropped(notesBefore: ReadonlyMap<string, string | null>): Promise<void> {
  console.log('drop_item_note:')
  const itemColumns = await columnNamesOf('Item')
  assert(!itemColumns.has('note'), '"Item"."note" is gone')
  assert(itemColumns.has('description'), '"Item"."description" is still there')
  assert(
    notesBefore.get(DESC_ITEM_NOTE) === 'Buy organic',
    `the seeded item had the note 'Buy organic' before the drop (read: ${JSON.stringify(notesBefore.get(DESC_ITEM_NOTE) ?? 'row missing')})`,
  )
  const kept = await prisma.$queryRaw<{ description: string | null }[]>`
    SELECT "description" FROM "Item" WHERE "id" = ${DESC_ITEM_NOTE}
  `
  assert(
    kept[0]?.description === 'Buy organic',
    `"description" kept the text of the dropped "note" (read: ${JSON.stringify(kept[0] ?? 'row missing')})`,
  )
}

// ══════════════════════════════════════════════════════════════════════
// add_links (catalog templates plan PR L1, task L1.2)
// ══════════════════════════════════════════════════════════════════════
//
// "links" JSONB NOT NULL DEFAULT '[]' on "Item" and "Vendor", ONE backfill
// (an item's "wikidataUrl" becomes its one link, trimmed; a blank gives
// none), and a guard (design 2026-12-10, 5.3 step S1). The four seeded items
// cover the backfill's WHERE: a URL, a URL with white space around it, a
// blank, and NULL.
const LINKS_ITEM_URL = 'item-links-url'
const LINKS_ITEM_PADDED = 'item-links-padded'
const LINKS_ITEM_BLANK = 'item-links-blank'
const LINKS_ITEM_NULL = 'item-links-null'
const LINKS_WIKIDATA = 'https://www.wikidata.org/wiki/Q8495'

// Runs BEFORE the last deploy. Raw SQL only: the Prisma client is built on
// the final schema, so `prisma.item.create` would name "links" in its
// INSERT and fail with P2022 on a table that does not have it yet.
async function seedItemLinks(): Promise<void> {
  console.log('Seeding items for the add_links backfill...')
  const household = await prisma.household.findFirstOrThrow({
    where: { ownerId: 'user-a' },
    select: { id: true },
  })
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","wikidataUrl","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      (${LINKS_ITEM_URL}, 'Links url', ${LINKS_WIKIDATA}, 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      (${LINKS_ITEM_PADDED}, 'Links padded', ${`  ${LINKS_WIKIDATA}\n`}, 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      (${LINKS_ITEM_BLANK}, 'Links blank', '   ', 'package', 1, 'disabled', ${household.id}, NOW(), NOW()),
      (${LINKS_ITEM_NULL}, 'Links none', NULL, 'package', 1, 'disabled', ${household.id}, NOW(), NOW())
  `
}

// Runs after the last deploy, before any later block writes an item.
async function assertItemLinks(): Promise<void> {
  console.log('add_links:')

  // ── 1. The two columns: JSONB, NOT NULL, DEFAULT '[]'; none on "ItemStock" ──
  for (const table of ['Item', 'Vendor'] as const) {
    const meta = await columnMetaOf(table, 'links')
    assert(
      meta?.dataType === 'jsonb' && meta.isNullable === 'NO',
      `"${table}"."links" is a NOT NULL jsonb column (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
    const defaults = await prisma.$queryRaw<{ column_default: string | null }[]>`
      SELECT column_default::text AS column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name::text = ${table} AND column_name::text = 'links'
    `
    assert(
      (defaults[0]?.column_default ?? '').startsWith("'[]'"),
      `"${table}"."links" defaults to '[]' (read: ${defaults[0]?.column_default ?? 'none'})`,
    )
  }
  assert(!(await columnNamesOf('ItemStock')).has('links'), '"links" is NOT on "ItemStock"')
  assert((await columnNamesOf('Item')).has('wikidataUrl'), '"Item"."wikidataUrl" is still there (the mirror)')

  // ── 2. The four seeded items ──
  const rows = await prisma.$queryRaw<{ id: string; links: unknown }[]>`
    SELECT "id", "links" FROM "Item"
    WHERE "id" IN (${LINKS_ITEM_URL}, ${LINKS_ITEM_PADDED}, ${LINKS_ITEM_BLANK}, ${LINKS_ITEM_NULL})
  `
  const byId = new Map(rows.map((r) => [r.id, JSON.stringify(r.links)]))
  const one = JSON.stringify([{ url: LINKS_WIKIDATA }])
  assert(byId.get(LINKS_ITEM_URL) === one, `an item with a wikidataUrl gets it as its one link (read: ${byId.get(LINKS_ITEM_URL) ?? 'row missing'})`)
  assert(byId.get(LINKS_ITEM_PADDED) === one, `the URL is trimmed (read: ${byId.get(LINKS_ITEM_PADDED) ?? 'row missing'})`)
  assert(byId.get(LINKS_ITEM_BLANK) === '[]', `a blank wikidataUrl gives no link (read: ${byId.get(LINKS_ITEM_BLANK) ?? 'row missing'})`)
  assert(byId.get(LINKS_ITEM_NULL) === '[]', `no wikidataUrl gives no link (read: ${byId.get(LINKS_ITEM_NULL) ?? 'row missing'})`)

  // ── 3. Every item and vendor row: the rule holds ──
  const wrong = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Item"
    WHERE "links" <> CASE
      WHEN "wikidataUrl" IS NOT NULL AND btrim("wikidataUrl", E' \t\n\r') <> ''
        THEN jsonb_build_array(jsonb_build_object('url', btrim("wikidataUrl", E' \t\n\r')))
      ELSE '[]'::jsonb END
  `
  assert(wrong.length === 0, `every "Item" row's links follow its wikidataUrl (wrong: ${wrong.map((r) => r.id).join(', ') || 'none'})`)
  const vendors = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Vendor" WHERE "links" <> '[]'::jsonb`
  const vendorCount = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Vendor"`
  assert(
    (vendorCount[0]?.n ?? 0) > 0 && vendors.length === 0,
    `every "Vendor" row reads '[]' (vendors: ${vendorCount[0]?.n ?? 0}; not empty: ${vendors.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── 4. A NULL is refused (23502) ──
  const code = await postgresCodeOf(() => prisma.$executeRaw`UPDATE "Item" SET "links" = NULL WHERE "id" = ${LINKS_ITEM_NULL}`)
  assert(code === '23502', `"Item"."links" refuses NULL with 23502 (read: ${code ?? 'no error'})`)

  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" LIKE 'item-links-%'`
}

async function assertAccessTokens(): Promise<void> {
  console.log('add_access_tokens — the shape:')

  // ── 1. The table, its columns, types and nullability ──
  const expected: Record<string, { type: string; nullable: 'YES' | 'NO' }> = {
    id: { type: 'text', nullable: 'NO' },
    userId: { type: 'text', nullable: 'NO' },
    householdId: { type: 'text', nullable: 'NO' },
    name: { type: 'text', nullable: 'NO' },
    tokenHash: { type: 'text', nullable: 'NO' },
    lastFour: { type: 'text', nullable: 'NO' },
    createdAt: { type: 'timestamp without time zone', nullable: 'NO' },
    expiresAt: { type: 'timestamp without time zone', nullable: 'YES' },
    lastUsedAt: { type: 'timestamp without time zone', nullable: 'YES' },
    revokedAt: { type: 'timestamp without time zone', nullable: 'YES' },
  }
  const columns = await columnNamesOf('AccessToken')
  assert(
    columns.size === Object.keys(expected).length,
    `"AccessToken" has exactly ${Object.keys(expected).length} columns (read: ${[...columns].sort().join(', ') || 'no table'})`,
  )
  for (const [column, want] of Object.entries(expected)) {
    const meta = await columnMetaOf('AccessToken', column)
    assert(
      meta?.dataType === want.type && meta.isNullable === want.nullable,
      `"AccessToken"."${column}" is ${want.type}, nullable=${want.nullable} (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // ── 2. Foreign keys: exactly two, both CASCADE ──
  // Read by COLUMN NAME, never with `LIKE '%Id%'` (prisma/CLAUDE.md).
  const foreignKeys = await prisma.$queryRaw<
    { column_name: string; foreign_table: string; delete_rule: string }[]
  >`
    SELECT kcu.column_name::text AS column_name,
           ccu.table_name::text AS foreign_table,
           rc.delete_rule::text AS delete_rule
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints rc
      ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name::text = 'AccessToken'
      AND tc.constraint_type = 'FOREIGN KEY'
    ORDER BY kcu.column_name
  `
  const fkText = foreignKeys.map((f) => `${f.column_name}->${f.foreign_table} ${f.delete_rule}`).join(', ')
  assert(
    fkText === 'householdId->Household CASCADE, userId->User CASCADE',
    `"AccessToken" has exactly two foreign keys: "householdId" to "Household" and "userId" to "User", both ON DELETE CASCADE (read: ${fkText || 'none'})`,
  )

  // ── 3. The unique hash, and the two plain indexes ──
  const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'AccessToken'
  `
  const hashIndex = indexes.find((i) => i.indexname === 'AccessToken_tokenHash_key')?.indexdef
  assert(
    !!hashIndex && hashIndex.includes('UNIQUE') && hashIndex.includes('("tokenHash")'),
    `"AccessToken_tokenHash_key" is a UNIQUE index on ("tokenHash") (read: ${hashIndex ?? 'missing'})`,
  )
  for (const column of ['userId', 'householdId']) {
    const def = indexes.find((i) => i.indexname === `AccessToken_${column}_idx`)?.indexdef
    assert(
      !!def && !def.includes('UNIQUE') && def.includes(`("${column}")`),
      `"AccessToken_${column}_idx" is a plain index on ("${column}") (read: ${def ?? 'missing'})`,
    )
  }

  // ── Fixture: two households, two people ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES
      ('at-house-1','Tokens One',NOW(),NOW()),
      ('at-house-2','Tokens Two',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "User" ("id","displayName","createdAt","updatedAt") VALUES
      ('at-mia','Mia',NOW(),NOW()),
      ('at-bea','Bea',NOW(),NOW())
  `

  console.log('add_access_tokens — the writes and the deletes:')

  // ── 5. A new row: "createdAt" filled in, the three times NULL ──
  await prisma.$executeRaw`
    INSERT INTO "AccessToken" ("id","userId","householdId","name","tokenHash","lastFour") VALUES
      ('at-tok-1','at-mia','at-house-1','Laptop','hash-1','AbCd'),
      ('at-tok-2','at-mia','at-house-2','Phone','hash-2','EfGh'),
      ('at-tok-3','at-bea','at-house-1','Agent','hash-3','IjKl')
  `
  const bare = await prisma.$queryRaw<
    { createdAt: Date | null; expiresAt: Date | null; lastUsedAt: Date | null; revokedAt: Date | null }[]
  >`
    SELECT "createdAt", "expiresAt", "lastUsedAt", "revokedAt" FROM "AccessToken" WHERE "id" = 'at-tok-1'
  `
  assert(
    bare.length === 1 &&
      bare[0]?.createdAt instanceof Date &&
      bare[0].expiresAt === null &&
      bare[0].lastUsedAt === null &&
      bare[0].revokedAt === null,
    `a new token reads "createdAt" filled in and "expiresAt", "lastUsedAt", "revokedAt" NULL (read: ${JSON.stringify(bare)})`,
  )

  // ── 4. The refusals ──
  const sameHash = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "AccessToken" ("id","userId","householdId","name","tokenHash","lastFour")
      VALUES ('at-tok-dup','at-bea','at-house-2','Copy','hash-1','AbCd')
    `,
  )
  assert(
    sameHash === '23505',
    `a second token with the same "tokenHash" is refused with 23505 (read: ${sameHash ?? 'no error'})`,
  )
  const noHousehold = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "AccessToken" ("id","userId","householdId","name","tokenHash","lastFour")
      VALUES ('at-tok-orphan-h','at-mia','at-no-such-house','X','hash-orphan-h','XXXX')
    `,
  )
  assert(
    noHousehold === '23503',
    `a token for a household that does not exist is refused with 23503 (read: ${noHousehold ?? 'no error'})`,
  )
  const noUser = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "AccessToken" ("id","userId","householdId","name","tokenHash","lastFour")
      VALUES ('at-tok-orphan-u','at-nobody','at-house-1','X','hash-orphan-u','XXXX')
    `,
  )
  assert(
    noUser === '23503',
    `a token for a person who does not exist is refused with 23503 (read: ${noUser ?? 'no error'})`,
  )

  // ── 6. The two cascades ──
  const deleteHousehold = await postgresCodeOf(
    () => prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'at-house-2'`,
  )
  assert(
    deleteHousehold === undefined,
    `deleting a household that has a token is allowed (read: ${deleteHousehold ?? 'no error'})`,
  )
  const afterHousehold = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "AccessToken" WHERE "id" LIKE 'at-tok-%' ORDER BY "id"
  `
  assert(
    afterHousehold.map((r) => r.id).join(',') === 'at-tok-1,at-tok-3',
    `deleting a household deletes its tokens and keeps another household's (read: ${afterHousehold.map((r) => r.id).join(', ') || 'none'})`,
  )
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" = 'at-mia'`
  const afterUser = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "AccessToken" WHERE "id" LIKE 'at-tok-%' ORDER BY "id"
  `
  assert(
    afterUser.map((r) => r.id).join(',') === 'at-tok-3',
    `deleting a "User" row deletes that person's tokens and keeps another person's (read: ${afterUser.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── Clean up every row this block wrote ──
  await prisma.$executeRaw`DELETE FROM "AccessToken" WHERE "id" LIKE 'at-tok-%'`
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" LIKE 'at-house-%'`
  await prisma.$executeRaw`DELETE FROM "User" WHERE "id" LIKE 'at-%'`
}

// ══════════════════════════════════════════════════════════════════════════
// add_location_notes (notes plan PR 2, task 2.2; design
// docs/global/notes/2026-12-07-notes-design.md, section 5.2)
// ══════════════════════════════════════════════════════════════════════════
//
// One new, empty table. No seed step: nothing is copied. Checks the columns,
// the UNIQUE ("locationId", "targetKey") index (a string key, because NULLs
// are different in a unique index), the three plain indexes, the four
// CASCADE foreign keys, and the cascades themselves: a vendor delete takes
// only its own note, and a location delete takes the rest.
async function assertLocationNotes(): Promise<void> {
  console.log('add_location_notes — the shape:')

  // ── 1. The table, its columns, types and nullability ──
  const expected: Record<string, { type: string; nullable: 'YES' | 'NO' }> = {
    id: { type: 'text', nullable: 'NO' },
    locationId: { type: 'text', nullable: 'NO' },
    targetKey: { type: 'text', nullable: 'NO' },
    vendorId: { type: 'text', nullable: 'YES' },
    shelfId: { type: 'text', nullable: 'YES' },
    recipeId: { type: 'text', nullable: 'YES' },
    text: { type: 'text', nullable: 'NO' },
    updatedAt: { type: 'timestamp without time zone', nullable: 'NO' },
    updatedById: { type: 'text', nullable: 'YES' },
  }
  const columns = await columnNamesOf('LocationNote')
  assert(
    columns.size === Object.keys(expected).length,
    `"LocationNote" has exactly ${Object.keys(expected).length} columns (read: ${[...columns].sort().join(', ') || 'no table'})`,
  )
  for (const [column, want] of Object.entries(expected)) {
    const meta = await columnMetaOf('LocationNote', column)
    assert(
      meta?.dataType === want.type && meta.isNullable === want.nullable,
      `"LocationNote"."${column}" is ${want.type}, nullable=${want.nullable} (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // ── 2. Foreign keys: exactly four, all CASCADE ──
  // Read by COLUMN NAME, never with `LIKE '%Id%'` (prisma/CLAUDE.md).
  const foreignKeys = await prisma.$queryRaw<
    { column_name: string; foreign_table: string; delete_rule: string }[]
  >`
    SELECT kcu.column_name::text AS column_name,
           ccu.table_name::text AS foreign_table,
           rc.delete_rule::text AS delete_rule
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints rc
      ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name::text = 'LocationNote'
      AND tc.constraint_type = 'FOREIGN KEY'
    ORDER BY kcu.column_name
  `
  const fkText = foreignKeys.map((f) => `${f.column_name}->${f.foreign_table} ${f.delete_rule}`).join(', ')
  assert(
    fkText ===
      'locationId->Location CASCADE, recipeId->Recipe CASCADE, shelfId->Shelf CASCADE, vendorId->Vendor CASCADE',
    `"LocationNote" has exactly four foreign keys, to "Location", "Recipe", "Shelf" and "Vendor", all ON DELETE CASCADE (read: ${fkText || 'none'})`,
  )

  // ── 3. The unique key, and the three plain indexes ──
  const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname::text AS indexname, indexdef
    FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'LocationNote'
  `
  const keyIndex = indexes.find((i) => i.indexname === 'LocationNote_locationId_targetKey_key')?.indexdef
  assert(
    !!keyIndex && keyIndex.includes('UNIQUE') && keyIndex.includes('("locationId", "targetKey")'),
    `"LocationNote_locationId_targetKey_key" is a UNIQUE index on ("locationId", "targetKey") (read: ${keyIndex ?? 'missing'})`,
  )
  for (const column of ['vendorId', 'shelfId', 'recipeId']) {
    const def = indexes.find((i) => i.indexname === `LocationNote_${column}_idx`)?.indexdef
    assert(
      !!def && !def.includes('UNIQUE') && def.includes(`("${column}")`),
      `"LocationNote_${column}_idx" is a plain index on ("${column}") (read: ${def ?? 'missing'})`,
    )
  }

  // ── Fixture: one household, one location, a vendor, a shelf, a recipe ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES ('ln-house','Notes',NOW(),NOW())
  `
  // "topLocationId" is NOT NULL since 20261227000000_add_location_tree. A
  // top location names itself as its top.
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","topLocationId","createdAt","updatedAt")
    VALUES ('ln-loc','Notes Home',0,'ln-house','ln-loc',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Vendor" ("id","name","householdId") VALUES ('ln-vendor','Notes Mart','ln-house')
  `
  await prisma.$executeRaw`
    INSERT INTO "Shelf" ("id","name","type","order","householdId","createdAt","updatedAt")
    VALUES ('ln-shelf','Notes Shelf','selection',0,'ln-house',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Recipe" ("id","name","householdId") VALUES ('ln-recipe','Notes Soup','ln-house')
  `

  console.log('add_location_notes — the writes and the deletes:')

  // ── 4. Writes: a location note, a vendor note, a shelf, a recipe and a "none" note ──
  await prisma.$executeRaw`
    INSERT INTO "LocationNote" ("id","locationId","targetKey","vendorId","shelfId","recipeId","text","updatedAt","updatedById") VALUES
      ('ln-n-loc','ln-loc','location',NULL,NULL,NULL,'Back door sticks',NOW(),'someone'),
      ('ln-n-vendor','ln-loc','vendor:ln-vendor','ln-vendor',NULL,NULL,'Bring bags',NOW(),NULL),
      ('ln-n-shelf','ln-loc','shelf:ln-shelf',NULL,'ln-shelf',NULL,'Top row first',NOW(),NULL),
      ('ln-n-recipe','ln-loc','recipe:ln-recipe',NULL,NULL,'ln-recipe','Half salt',NOW(),NULL),
      ('ln-n-none','ln-loc','vendor:none',NULL,NULL,NULL,'Any shop',NOW(),NULL)
  `
  const written = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "LocationNote" WHERE "id" LIKE 'ln-n-%' ORDER BY "id"
  `
  assert(
    written.length === 5,
    `five notes at one location, with five different target keys, are written (read: ${written.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── 5. The refusals ──
  const sameKey = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "LocationNote" ("id","locationId","targetKey","text","updatedAt")
      VALUES ('ln-n-dup','ln-loc','location','Again',NOW())
    `,
  )
  assert(
    sameKey === '23505',
    `a second note with the same ("locationId", "targetKey") is refused with 23505 (read: ${sameKey ?? 'no error'})`,
  )
  const noLocation = await postgresCodeOf(
    () => prisma.$executeRaw`
      INSERT INTO "LocationNote" ("id","locationId","targetKey","text","updatedAt")
      VALUES ('ln-n-orphan','ln-no-such-loc','location','X',NOW())
    `,
  )
  assert(
    noLocation === '23503',
    `a note at a location that does not exist is refused with 23503 (read: ${noLocation ?? 'no error'})`,
  )

  // ── 6. The cascades ──
  await prisma.$executeRaw`DELETE FROM "Vendor" WHERE "id" = 'ln-vendor'`
  const afterVendor = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "LocationNote" WHERE "id" LIKE 'ln-n-%' ORDER BY "id"
  `
  assert(
    afterVendor.map((r) => r.id).join(',') === 'ln-n-loc,ln-n-none,ln-n-recipe,ln-n-shelf',
    `deleting a vendor deletes its note and keeps the location, "none", shelf and recipe notes (read: ${afterVendor.map((r) => r.id).join(', ') || 'none'})`,
  )
  await prisma.$executeRaw`DELETE FROM "Shelf" WHERE "id" = 'ln-shelf'`
  await prisma.$executeRaw`DELETE FROM "Recipe" WHERE "id" = 'ln-recipe'`
  const afterShelfRecipe = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "LocationNote" WHERE "id" LIKE 'ln-n-%' ORDER BY "id"
  `
  assert(
    afterShelfRecipe.map((r) => r.id).join(',') === 'ln-n-loc,ln-n-none',
    `deleting a shelf and a recipe deletes their notes (read: ${afterShelfRecipe.map((r) => r.id).join(', ') || 'none'})`,
  )
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" = 'ln-loc'`
  const afterLocation = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "LocationNote" WHERE "id" LIKE 'ln-n-%'
  `
  assert(
    afterLocation.length === 0,
    `deleting a location deletes the rest of its notes (read: ${afterLocation.map((r) => r.id).join(', ') || 'none'})`,
  )

  // ── Clean up every row this block wrote ──
  await prisma.$executeRaw`DELETE FROM "LocationNote" WHERE "id" LIKE 'ln-n-%'`
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'ln-house'`
}

// ══════════════════════════════════════════════════════════════════════════
// add_reference_models (catalog templates plan PR N1b, task N1b.1)
// ══════════════════════════════════════════════════════════════════════════
//
// Five new, empty tables, three enums and four hand-written CHECKs. The
// fakes model the CHECKs and the unique keys (src/test/referenceFake.ts);
// only this block proves the SQL does the same. Every row it writes has an
// id starting with "rm-", and it deletes them at the end.
// add_reference_activity (catalog templates plan PR N1c-1, #606). Only ADD
// VALUE, so the check is that each of the three values exists, and that a row
// can use one (the migration itself may not use a new value in its own
// transaction, so this is the first use).
async function assertReferenceActivity(): Promise<void> {
  console.log('add_reference_activity — the three activity actions:')
  const values = await prisma.$queryRaw<{ value: string }[]>`
    SELECT e.enumlabel::text AS value
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'ActivityAction'
  `
  const have = new Set(values.map((v) => v.value))
  for (const action of REFERENCE_ACTIVITY_ACTIONS) {
    assert(have.has(action), `"ActivityAction" has the value ${action}`)
  }
  let castError: string | null = null
  try {
    await prisma.$queryRaw`SELECT 'NUTRIENTS_CONVERTED'::"ActivityAction"`
  } catch (err) {
    castError = err instanceof Error ? err.message : String(err)
  }
  assert(castError === null, `'NUTRIENTS_CONVERTED' casts to "ActivityAction" (read: ${castError ?? 'ok'})`)
}

async function assertReferenceModels(): Promise<void> {
  console.log('add_reference_models:')

  // ── 1. The tables ──
  for (const table of ['ReferenceOverride', 'Nutrient', 'Effect', 'NutrientEffect', 'ItemNutrient']) {
    const columns = await columnNamesOf(table)
    assert(columns.has('id'), `"${table}" exists (read: ${[...columns].sort().join(', ') || 'no table'})`)
  }

  // ── Fixture: one household, one item, one own nutrient and effect ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES ('rm-house','Reference',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt")
    VALUES ('rm-item','Olive oil','package',1,'disabled','rm-house',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Nutrient" ("id","householdId","updatedAt") VALUES ('rm-nut','rm-house',NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Effect" ("id","householdId","updatedAt") VALUES ('rm-eff','rm-house',NOW())
  `

  // ── 2. The CHECKs refuse with 23514 ──
  const bothParents = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "Nutrient" ("id","householdId","parentKey","parentId","updatedAt")
    VALUES ('rm-nut-2','rm-house','omega-3','rm-nut',NOW())
  `)
  assert(bothParents === '23514', `an own nutrient with a built-in AND an own parent is refused with 23514 (read: ${bothParents ?? 'no error'})`)
  const noNutrient = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NutrientEffect" ("id","householdId","effectKey","direction","updatedAt")
    VALUES ('rm-ne-x','rm-house','inflammation','lowers',NOW())
  `)
  assert(noNutrient === '23514', `an own link with no nutrient end is refused with 23514 (read: ${noNutrient ?? 'no error'})`)
  const twoEffects = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NutrientEffect" ("id","householdId","nutrientKey","effectKey","effectId","direction","updatedAt")
    VALUES ('rm-ne-y','rm-house','vitamin-c','inflammation','rm-eff','lowers',NOW())
  `)
  assert(twoEffects === '23514', `an own link with two effect ends is refused with 23514 (read: ${twoEffects ?? 'no error'})`)
  const itemBoth = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "ItemNutrient" ("id","itemId","nutrientKey","nutrientId") VALUES ('rm-in-x','rm-item','vitamin-c','rm-nut')
  `)
  assert(itemBoth === '23514', `an item nutrient with a key AND an id is refused with 23514 (read: ${itemBoth ?? 'no error'})`)

  // ── 3. One link per nutrient and effect, in each of the four shapes ──
  await prisma.$executeRaw`
    INSERT INTO "NutrientEffect" ("id","householdId","nutrientKey","nutrientId","effectKey","effectId","direction","updatedAt") VALUES
      ('rm-ne-1','rm-house','vitamin-c',NULL,'inflammation',NULL,'lowers',NOW()),
      ('rm-ne-2','rm-house','vitamin-c',NULL,NULL,'rm-eff','lowers',NOW()),
      ('rm-ne-3','rm-house',NULL,'rm-nut','inflammation',NULL,'lowers',NOW()),
      ('rm-ne-4','rm-house',NULL,'rm-nut',NULL,'rm-eff','lowers',NOW())
  `
  const shapes = [
    ['key-key', `'vitamin-c'`, 'NULL', `'inflammation'`, 'NULL'],
    ['key-id', `'vitamin-c'`, 'NULL', 'NULL', `'rm-eff'`],
    ['id-key', 'NULL', `'rm-nut'`, `'inflammation'`, 'NULL'],
    ['id-id', 'NULL', `'rm-nut'`, 'NULL', `'rm-eff'`],
  ] as const
  for (const [label, nKey, nId, eKey, eId] of shapes) {
    const code = await postgresCodeOf(() =>
      prisma.$executeRawUnsafe(
        `INSERT INTO "NutrientEffect" ("id","householdId","nutrientKey","nutrientId","effectKey","effectId","direction","updatedAt")
         VALUES ('rm-ne-dup','rm-house',${nKey},${nId},${eKey},${eId},'raises',NOW())`,
      ),
    )
    assert(code === '23505', `a second ${label} link for the same nutrient and effect is refused with 23505 (read: ${code ?? 'no error'})`)
  }
  await prisma.$executeRaw`
    INSERT INTO "ItemNutrient" ("id","itemId","nutrientKey","nutrientId") VALUES
      ('rm-in-1','rm-item','vitamin-c',NULL),
      ('rm-in-2','rm-item',NULL,'rm-nut')
  `
  for (const [label, key, id] of [['built-in', `'vitamin-c'`, 'NULL'], ['own', 'NULL', `'rm-nut'`]] as const) {
    const code = await postgresCodeOf(() =>
      prisma.$executeRawUnsafe(
        `INSERT INTO "ItemNutrient" ("id","itemId","nutrientKey","nutrientId") VALUES ('rm-in-dup','rm-item',${key},${id})`,
      ),
    )
    assert(code === '23505', `a second item link to the same ${label} nutrient is refused with 23505 (read: ${code ?? 'no error'})`)
  }
  await prisma.$executeRaw`
    INSERT INTO "ReferenceOverride" ("id","householdId","kind","key","baseRev","updatedById","updatedAt")
    VALUES ('rm-ro-1','rm-house','nutrient','vitamin-c',1,'rm-user',NOW())
  `
  const twoVersions = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "ReferenceOverride" ("id","householdId","kind","key","baseRev","updatedById","updatedAt")
    VALUES ('rm-ro-2','rm-house','nutrient','vitamin-c',1,'rm-user',NOW())
  `)
  assert(twoVersions === '23505', `a second household version of one built-in row is refused with 23505 (read: ${twoVersions ?? 'no error'})`)

  // ── 4. The cascades: an own nutrient takes its links; the household the rest ──
  await prisma.$executeRaw`DELETE FROM "Nutrient" WHERE "id" = 'rm-nut'`
  const afterNutrient = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "NutrientEffect" WHERE "id" LIKE 'rm-%'
    UNION ALL SELECT "id" FROM "ItemNutrient" WHERE "id" LIKE 'rm-%'
    ORDER BY 1
  `
  assert(
    afterNutrient.map((r) => r.id).join(',') === 'rm-in-1,rm-ne-1,rm-ne-2',
    `deleting an own nutrient deletes its own links and item links only (read: ${afterNutrient.map((r) => r.id).join(',') || 'none'})`,
  )
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'rm-house'`
  const left = await prisma.$queryRaw<{ n: number }[]>`
    SELECT (
      (SELECT count(*) FROM "ReferenceOverride" WHERE "id" LIKE 'rm-%') +
      (SELECT count(*) FROM "Effect" WHERE "id" LIKE 'rm-%') +
      (SELECT count(*) FROM "NutrientEffect" WHERE "id" LIKE 'rm-%') +
      (SELECT count(*) FROM "ItemNutrient" WHERE "id" LIKE 'rm-%')
    )::int AS n
  `
  assert((left[0]?.n ?? -1) === 0, `deleting the household deletes every reference row of it (left: ${left[0]?.n ?? 'unknown'})`)
}

// ══════════════════════════════════════════════════════════════════════════
// add_name_suggestions (catalog templates plan PR M1, task M1.1; checks added
// in plan PR N1d)
// ══════════════════════════════════════════════════════════════════════════
//
// One new, empty table, three enums, one activity action and one hand-written
// CHECK. The fake models the CHECK and the unique keys
// (src/test/nameSuggestionFake.ts); only this block proves the SQL does the
// same. The unique keys are the FINAL ones of
// 20261219000000_name_suggestion_keep_rejected (one pending row per slot, any
// number of rejected rows, the same text once per slot), because the whole
// "last" group is deployed before this block runs. The first version of this
// block (2026-12-11) expected the old key and stopped on the first run
// (2026-12-14). Every row it writes has an id starting with "ns-", and it deletes them
// at the end. Written on 2026-12-11 and NOT run when it was written: no
// subagent may reach a database. The main session runs it with the owner's
// consent.
async function assertNameSuggestions(): Promise<void> {
  console.log('add_name_suggestions:')

  // ── 1. The table and its three enums ──
  const columns = await columnNamesOf('NameSuggestion')
  for (const column of ['id', 'householdId', 'itemId', 'nutrientId', 'effectId', 'field', 'lang', 'text', 'source', 'suggestedById', 'state', 'rejectedAt', 'pendingSlot']) {
    assert(columns.has(column), `"NameSuggestion"."${column}" exists (read: ${[...columns].sort().join(', ') || 'no table'})`)
  }
  const enums = await prisma.$queryRaw<{ name: string; value: string }[]>`
    SELECT t.typname::text AS name, e.enumlabel::text AS value
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname IN ('NameSuggestionField', 'NameSuggestionSource', 'NameSuggestionState')
    ORDER BY t.typname, e.enumsortorder
  `
  const valuesOf = (name: string) => enums.filter((e) => e.name === name).map((e) => e.value).join(',')
  assert(valuesOf('NameSuggestionField') === 'names,packageUnitNames,measurementUnitNames', `"NameSuggestionField" is names, packageUnitNames, measurementUnitNames (read: ${valuesOf('NameSuggestionField') || 'no type'})`)
  assert(valuesOf('NameSuggestionSource') === 'mcp,api', `"NameSuggestionSource" is mcp, api (read: ${valuesOf('NameSuggestionSource') || 'no type'})`)
  assert(valuesOf('NameSuggestionState') === 'pending,rejected', `"NameSuggestionState" is pending, rejected (read: ${valuesOf('NameSuggestionState') || 'no type'})`)

  // ── 2. NAMES_FILLED is an activity action, and a row can use it ──
  // (The exact list, ACTIVITY_ACTIONS, is checked in assertHouseholdActivity.)
  let castError: string | null = null
  try {
    await prisma.$queryRaw`SELECT 'NAMES_FILLED'::"ActivityAction"`
  } catch (err) {
    castError = err instanceof Error ? err.message : String(err)
  }
  assert(castError === null, `'NAMES_FILLED' casts to "ActivityAction" (read: ${castError ?? 'ok'})`)

  // ── Fixture: one household, two items, one own nutrient ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES ('ns-house','Suggestions',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      ('ns-item','Milk','package',1,'disabled','ns-house',NOW(),NOW()),
      ('ns-item-2','Rice','package',1,'disabled','ns-house',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Nutrient" ("id","householdId","updatedAt") VALUES ('ns-nut','ns-house',NOW())
  `

  // ── 3. The CHECK "NameSuggestion_one_target": exactly one target ──
  const noTarget = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","field","lang","text","source","suggestedById","updatedAt")
    VALUES ('ns-x','ns-house','names','tw','牛奶','mcp','ns-user',NOW())
  `)
  assert(noTarget === '23514', `a suggestion with no target is refused with 23514 (read: ${noTarget ?? 'no error'})`)
  const twoTargets = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","nutrientId","field","lang","text","source","suggestedById","updatedAt")
    VALUES ('ns-y','ns-house','ns-item','ns-nut','names','tw','牛奶','mcp','ns-user',NOW())
  `)
  assert(twoTargets === '23514', `a suggestion with two targets is refused with 23514 (read: ${twoTargets ?? 'no error'})`)
  const checks = await prisma.$queryRaw<{ name: string }[]>`
    SELECT conname::text AS name FROM pg_constraint
    WHERE conrelid = '"NameSuggestion"'::regclass AND contype = 'c'
  `
  assert(
    checks.some((c) => c.name === 'NameSuggestion_one_target'),
    `the CHECK is named "NameSuggestion_one_target" (read: ${checks.map((c) => c.name).join(', ') || 'none'})`,
  )

  // ── 4. The unique keys: one PENDING row per slot, the same text once ──
  //
  // A slot is a target, a field and a language. Since
  // 20261219000000_name_suggestion_keep_rejected there are two keys per target
  // column, and the script reads the final rule only (the whole "last" group
  // is deployed before this block):
  //   (<target>, "field", "lang", "pendingSlot"): "pendingSlot" is TRUE for a
  //     pending row and NULL for a rejected one. NULLs are distinct in a
  //     unique index, so there is at most ONE pending row per slot and any
  //     number of rejected rows;
  //   (<target>, "field", "lang", "text"): the same text once per slot, in
  //     any state.
  await prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","updatedAt") VALUES
      ('ns-1','ns-house','ns-item','names','tw','牛奶','mcp','ns-user',NOW()),
      ('ns-2','ns-house','ns-item','names','en','Milk','mcp','ns-user',NOW()),
      ('ns-3','ns-house','ns-item','packageUnitNames','tw','瓶','mcp','ns-user',NOW()),
      ('ns-4','ns-house','ns-item-2','names','tw','米','mcp','ns-user',NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","nutrientId","field","lang","text","source","suggestedById","updatedAt")
    VALUES ('ns-5','ns-house','ns-nut','names','tw','組織胺','mcp','ns-user',NOW())
  `
  // ns-1 is the pending row of the slot (ns-item, names, tw).
  const secondPending = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","updatedAt")
    VALUES ('ns-dup','ns-house','ns-item','names','tw','鮮奶','api','ns-user-2',NOW())
  `)
  assert(
    secondPending === '23505',
    `a second PENDING suggestion for the same item, field and language is refused with 23505, even with another text, source and person (read: ${secondPending ?? 'no error'})`,
  )
  // Rejected rows of the same slot are kept, one per text.
  const firstRejected = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","state","rejectedAt","updatedAt")
    VALUES ('ns-rej-1','ns-house','ns-item','names','tw','鮮奶','api','ns-user-2','rejected',NOW(),NOW())
  `)
  assert(
    firstRejected === undefined,
    `a REJECTED suggestion with another text is accepted in a slot that already has a pending one (read: ${firstRejected ?? 'no error'})`,
  )
  const secondRejected = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","state","rejectedAt","updatedAt")
    VALUES ('ns-rej-2','ns-house','ns-item','names','tw','全脂奶','api','ns-user-2','rejected',NOW(),NOW())
  `)
  assert(
    secondRejected === undefined,
    `a second REJECTED suggestion with a third text is accepted in the same slot, so the rejected rows pile up (read: ${secondRejected ?? 'no error'})`,
  )
  // The text key. A rejected row has "pendingSlot" NULL, so only the text key
  // can refuse these two.
  const sameTextAsRejected = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","state","rejectedAt","updatedAt")
    VALUES ('ns-rej-3','ns-house','ns-item','names','tw','鮮奶','api','ns-user-2','rejected',NOW(),NOW())
  `)
  assert(
    sameTextAsRejected === '23505',
    `the same text again in the same slot is refused with 23505 when the new row is rejected too (read: ${sameTextAsRejected ?? 'no error'})`,
  )
  const sameTextAsPending = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","state","rejectedAt","updatedAt")
    VALUES ('ns-rej-4','ns-house','ns-item','names','tw','牛奶','api','ns-user-2','rejected',NOW(),NOW())
  `)
  assert(
    sameTextAsPending === '23505',
    `a rejected row with the text of the pending row of its slot is refused with 23505 (read: ${sameTextAsPending ?? 'no error'})`,
  )
  // The same text in another language or on another item is a different slot.
  const otherSlot = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","state","rejectedAt","updatedAt")
    VALUES ('ns-rej-5','ns-house','ns-item-2','names','tw','鮮奶','api','ns-user-2','rejected',NOW(),NOW())
  `)
  assert(
    otherSlot === undefined,
    `the same text on another item is another slot and is accepted (read: ${otherSlot ?? 'no error'})`,
  )
  // "pendingSlot" follows "state" by itself.
  const slotRows = await prisma.$queryRaw<{ id: string; pendingSlot: boolean | null }[]>`
    SELECT "id", "pendingSlot" FROM "NameSuggestion" WHERE "id" IN ('ns-1','ns-rej-1') ORDER BY "id"
  `
  assert(
    slotRows.length === 2 && slotRows[0]?.id === 'ns-1' && slotRows[0]?.pendingSlot === true && slotRows[1]?.pendingSlot === null,
    `"pendingSlot" is true for a pending row and NULL for a rejected one (read: ${JSON.stringify(slotRows)})`,
  )
  const generated = await prisma.$queryRaw<{ is_generated: string }[]>`
    SELECT is_generated::text AS is_generated FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name::text = 'NameSuggestion' AND column_name::text = 'pendingSlot'
  `
  assert(
    generated[0]?.is_generated === 'ALWAYS',
    `"NameSuggestion"."pendingSlot" is a generated column (read: ${generated[0]?.is_generated ?? 'column missing'})`,
  )
  const writeSlot = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "NameSuggestion" ("id","householdId","itemId","field","lang","text","source","suggestedById","pendingSlot","updatedAt")
    VALUES ('ns-slot','ns-house','ns-item','names','en','Fresh milk','mcp','ns-user',TRUE,NOW())
  `)
  assert(
    writeSlot === '428C9',
    `writing "pendingSlot" by hand is refused with 428C9 (generated_always) (read: ${writeSlot ?? 'no error'})`,
  )

  // ── 5. The cascades: an item takes its suggestions; the household the rest ──
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" = 'ns-item'`
  const afterItem = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "NameSuggestion" WHERE "id" LIKE 'ns-%' ORDER BY 1
  `
  assert(
    afterItem.map((r) => r.id).join(',') === 'ns-4,ns-5,ns-rej-5',
    `deleting an item deletes its suggestions only (read: ${afterItem.map((r) => r.id).join(',') || 'none'})`,
  )
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'ns-house'`
  const left = await prisma.$queryRaw<{ n: number }[]>`
    SELECT (
      (SELECT count(*) FROM "NameSuggestion" WHERE "id" LIKE 'ns-%') +
      (SELECT count(*) FROM "Item" WHERE "id" LIKE 'ns-%') +
      (SELECT count(*) FROM "Nutrient" WHERE "id" LIKE 'ns-%')
    )::int AS n
  `
  assert((left[0]?.n ?? -1) === 0, `deleting the household deletes every suggestion of it (left: ${left[0]?.n ?? 'unknown'})`)
}

/**
 * add_vendor_category_suggestions (vendor categories plan PR VC1b, task
 * VC1b.1): the table, its two enums and the activity action; ONE row per
 * vendor and category in every state and from both sources (23505 for a
 * second one); a deleted vendor takes its rows, a deleted household the rest.
 * Writes only its own fixture rows (ids `vcs-…`) and deletes them again.
 */
async function assertVendorCategorySuggestions(): Promise<void> {
  console.log('add_vendor_category_suggestions:')
  const columns = await columnNamesOf('VendorCategorySuggestion')
  for (const column of ['id', 'householdId', 'vendorId', 'category', 'source', 'state', 'suggestedById', 'rejectedById', 'rejectedAt', 'createdAt', 'updatedAt']) {
    assert(columns.has(column), `"VendorCategorySuggestion"."${column}" exists (read: ${[...columns].sort().join(', ') || 'no table'})`)
  }
  const enums = await prisma.$queryRaw<{ name: string; value: string }[]>`
    SELECT t.typname::text AS name, e.enumlabel::text AS value
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname IN ('VendorCategorySuggestionSource', 'VendorCategorySuggestionState')
    ORDER BY t.typname, e.enumsortorder
  `
  const valuesOf = (name: string) => enums.filter((e) => e.name === name).map((e) => e.value).join(',')
  assert(valuesOf('VendorCategorySuggestionSource') === 'template,agent', `"VendorCategorySuggestionSource" is template, agent (read: ${valuesOf('VendorCategorySuggestionSource') || 'no type'})`)
  assert(valuesOf('VendorCategorySuggestionState') === 'pending,rejected', `"VendorCategorySuggestionState" is pending, rejected (read: ${valuesOf('VendorCategorySuggestionState') || 'no type'})`)
  let castError: string | null = null
  try {
    await prisma.$queryRaw`SELECT 'VENDOR_CATEGORIES_ADDED'::"ActivityAction"`
  } catch (err) {
    castError = err instanceof Error ? err.message : String(err)
  }
  assert(castError === null, `'VENDOR_CATEGORIES_ADDED' casts to "ActivityAction" (read: ${castError ?? 'ok'})`)

  // ── Fixture: one household, two vendors ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES ('vcs-house','Categories',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Vendor" ("id","name","householdId") VALUES
      ('vcs-v1','PX Mart','vcs-house'),
      ('vcs-v2','Costco','vcs-house')
  `
  const first = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "VendorCategorySuggestion" ("id","householdId","vendorId","category","source","suggestedById","updatedAt")
    VALUES ('vcs-1','vcs-house','vcs-v1','supermarket','agent','vcs-user',NOW())
  `)
  assert(first === undefined, `an agent suggestion is accepted, with "state" defaulting (read: ${first ?? 'no error'})`)
  const state = await prisma.$queryRaw<{ state: string }[]>`SELECT "state"::text AS state FROM "VendorCategorySuggestion" WHERE "id" = 'vcs-1'`
  assert(state[0]?.state === 'pending', `"state" defaults to pending (read: ${state[0]?.state ?? 'no row'})`)
  const template = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "VendorCategorySuggestion" ("id","householdId","vendorId","category","source","state","rejectedAt","updatedAt")
    VALUES ('vcs-2','vcs-house','vcs-v1','online','template','rejected',NOW(),NOW())
  `)
  assert(template === undefined, `a template rejection with no "suggestedById" is accepted (read: ${template ?? 'no error'})`)
  const sameKey = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "VendorCategorySuggestion" ("id","householdId","vendorId","category","source","state","updatedAt")
    VALUES ('vcs-3','vcs-house','vcs-v1','supermarket','template','rejected',NOW())
  `)
  assert(sameKey === '23505', `a second row for the same vendor and category is refused with 23505, from another source and state (read: ${sameKey ?? 'no error'})`)
  const otherVendor = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "VendorCategorySuggestion" ("id","householdId","vendorId","category","source","suggestedById","updatedAt")
    VALUES ('vcs-4','vcs-house','vcs-v2','supermarket','agent','vcs-user',NOW())
  `)
  assert(otherVendor === undefined, `the same category on another vendor is accepted (read: ${otherVendor ?? 'no error'})`)

  // ── The cascades ──
  await prisma.$executeRaw`DELETE FROM "Vendor" WHERE "id" = 'vcs-v1'`
  const afterVendor = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "VendorCategorySuggestion" WHERE "id" LIKE 'vcs-%' ORDER BY 1
  `
  assert(
    afterVendor.map((r) => r.id).join(',') === 'vcs-4',
    `deleting a vendor deletes its rows only (read: ${afterVendor.map((r) => r.id).join(',') || 'none'})`,
  )
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'vcs-house'`
  const left = await prisma.$queryRaw<{ n: number }[]>`
    SELECT (
      (SELECT count(*) FROM "VendorCategorySuggestion" WHERE "id" LIKE 'vcs-%') +
      (SELECT count(*) FROM "Vendor" WHERE "id" LIKE 'vcs-%')
    )::int AS n
  `
  assert((left[0]?.n ?? -1) === 0, `deleting the household deletes every row of it (left: ${left[0]?.n ?? 'unknown'})`)
}

// add_item_groups (interchangeable groups plan PR G1a, order rule 6): four
// new, empty tables. Checks: the tables and their columns; no old table got
// a new column; no household has a group row after the deploy; the unique
// "itemId" refuses a second group for one item; the four CHECKs; and the
// cascades (item, group, location, recipe, household). Raw SQL only, its own
// fixture rows (prefix 'ig-').
async function assertItemGroups(): Promise<void> {
  console.log('add_item_groups:')
  const expected: Record<string, string[]> = {
    ItemGroup: ['id', 'name', 'names', 'description', 'unit', 'unitNames', 'householdId', 'createdAt', 'updatedAt'],
    ItemGroupMember: ['groupId', 'itemId', 'countsAs', 'order', 'updatedAt'],
    ItemGroupStock: ['id', 'groupId', 'locationId', 'isActive', 'targetQuantity', 'refillThreshold', 'createdAt', 'updatedAt'],
    RecipeGroupLine: ['recipeId', 'groupId', 'defaultAmount', 'order'],
  }
  for (const [table, wanted] of Object.entries(expected)) {
    const columns = await columnNamesOf(table)
    const read = [...columns].sort().join(', ') || 'no table'
    assert(
      wanted.length === columns.size && wanted.every((c) => columns.has(c)),
      `"${table}" has exactly ${wanted.join(', ')} (read: ${read})`,
    )
  }
  // The old tables keep their columns: a group lives in its own tables, never
  // in a column on Item, ItemStock, Recipe or Location.
  for (const table of ['Item', 'ItemStock', 'Recipe', 'Location']) {
    const columns = await columnNamesOf(table)
    const stray = [...columns].filter((c) => /group|countsAs/i.test(c))
    assert(stray.length === 0, `"${table}" has no group column (read: ${stray.join(', ') || 'none'})`)
  }
  const groupRows = await prisma.$queryRaw<{ n: number }[]>`
    SELECT (
      (SELECT count(*) FROM "ItemGroup") + (SELECT count(*) FROM "ItemGroupMember") +
      (SELECT count(*) FROM "ItemGroupStock") + (SELECT count(*) FROM "RecipeGroupLine")
    )::int AS n
  `
  assert((groupRows[0]?.n ?? -1) === 0, `no household has a group row after the deploy (read: ${groupRows[0]?.n ?? 'unknown'})`)
  const checks = await prisma.$queryRaw<{ name: string }[]>`
    SELECT conname::text AS name FROM pg_constraint
    WHERE contype = 'c' AND conrelid::regclass::text IN ('"ItemGroupMember"', '"ItemGroupStock"', '"RecipeGroupLine"')
    ORDER BY 1
  `
  assert(
    checks.map((c) => c.name).join(',') ===
      'ItemGroupMember_countsAs_positive,ItemGroupStock_refillThreshold_not_negative,ItemGroupStock_targetQuantity_not_negative,RecipeGroupLine_defaultAmount_positive',
    `the four CHECK constraints exist (read: ${checks.map((c) => c.name).join(',') || 'none'})`,
  )
  const fks = await prisma.$queryRaw<{ name: string; rule: string }[]>`
    SELECT tc.constraint_name::text AS name, rc.delete_rule::text AS rule
    FROM information_schema.table_constraints tc
    JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name
    WHERE tc.table_name::text IN ('ItemGroup', 'ItemGroupMember', 'ItemGroupStock', 'RecipeGroupLine')
      AND tc.constraint_type = 'FOREIGN KEY'
    ORDER BY 1
  `
  assert(
    fks.length === 7 && fks.every((f) => f.rule === 'CASCADE'),
    `seven foreign keys, all ON DELETE CASCADE (read: ${fks.map((f) => `${f.name} ${f.rule}`).join(', ') || 'none'})`,
  )

  // ── Fixture: one household, two locations, three items, one recipe ──
  await prisma.$executeRaw`
    INSERT INTO "Household" ("id","name","createdAt","updatedAt") VALUES ('ig-house','Groups',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Location" ("id","name","order","householdId","topLocationId","createdAt","updatedAt") VALUES
      ('ig-house-loc','House',0,'ig-house','ig-house-loc',NOW(),NOW()),
      ('ig-car-loc','Car',1,'ig-house','ig-car-loc',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt") VALUES
      ('ig-napa','napa cabbage','package',1,'disabled','ig-house',NOW(),NOW()),
      ('ig-cabbage','cabbage','package',1,'disabled','ig-house',NOW(),NOW()),
      ('ig-spinach','spinach','measurement',1,'disabled','ig-house',NOW(),NOW())
  `
  await prisma.$executeRaw`
    INSERT INTO "Recipe" ("id","name","householdId") VALUES ('ig-recipe','Soup','ig-house')
  `
  await prisma.$executeRaw`
    INSERT INTO "ItemGroup" ("id","name","householdId","updatedAt") VALUES
      ('ig-leafy','leafy greens','ig-house',NOW()),
      ('ig-roots','roots','ig-house',NOW())
  `
  const member = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "ItemGroupMember" ("groupId","itemId","countsAs","updatedAt") VALUES
      ('ig-leafy','ig-napa',4,NOW()),
      ('ig-leafy','ig-cabbage',4,NOW()),
      ('ig-leafy','ig-spinach',0.004,NOW())
  `)
  assert(member === undefined, `three members are accepted, "order" defaulting (read: ${member ?? 'no error'})`)
  const secondGroup = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "ItemGroupMember" ("groupId","itemId","countsAs","updatedAt") VALUES ('ig-roots','ig-napa',1,NOW())
  `)
  assert(secondGroup === '23505', `an item in a second group is refused with 23505 (read: ${secondGroup ?? 'no error'})`)
  const zero = await postgresCodeOf(() => prisma.$executeRaw`
    UPDATE "ItemGroupMember" SET "countsAs" = 0 WHERE "itemId" = 'ig-napa'
  `)
  assert(zero === '23514', `"countsAs" 0 is refused with 23514 (read: ${zero ?? 'no error'})`)
  const stock = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "ItemGroupStock" ("id","groupId","locationId","targetQuantity","refillThreshold","updatedAt") VALUES
      ('ig-s-house','ig-leafy','ig-house-loc',8,4,NOW()),
      ('ig-s-car','ig-leafy','ig-car-loc',2,0,NOW())
  `)
  assert(stock === undefined, `a group stock row per location is accepted (read: ${stock ?? 'no error'})`)
  const active = await prisma.$queryRaw<{ isActive: boolean }[]>`SELECT "isActive" FROM "ItemGroupStock" WHERE "id" = 'ig-s-car'`
  assert(active[0]?.isActive === true, `"isActive" defaults to true (read: ${String(active[0]?.isActive ?? 'no row')})`)
  const sameLocation = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "ItemGroupStock" ("id","groupId","locationId","updatedAt") VALUES ('ig-s-dup','ig-leafy','ig-house-loc',NOW())
  `)
  assert(sameLocation === '23505', `a second group stock row at one location is refused with 23505 (read: ${sameLocation ?? 'no error'})`)
  const negativeTarget = await postgresCodeOf(() => prisma.$executeRaw`
    UPDATE "ItemGroupStock" SET "targetQuantity" = -1 WHERE "id" = 'ig-s-house'
  `)
  assert(negativeTarget === '23514', `a negative target is refused with 23514 (read: ${negativeTarget ?? 'no error'})`)
  const negativeRefill = await postgresCodeOf(() => prisma.$executeRaw`
    UPDATE "ItemGroupStock" SET "refillThreshold" = -1 WHERE "id" = 'ig-s-house'
  `)
  assert(negativeRefill === '23514', `a negative refill level is refused with 23514 (read: ${negativeRefill ?? 'no error'})`)
  const line = await postgresCodeOf(() => prisma.$executeRaw`
    INSERT INTO "RecipeGroupLine" ("recipeId","groupId","defaultAmount") VALUES ('ig-recipe','ig-leafy',1)
  `)
  assert(line === undefined, `a recipe group line is accepted (read: ${line ?? 'no error'})`)
  const zeroLine = await postgresCodeOf(() => prisma.$executeRaw`
    UPDATE "RecipeGroupLine" SET "defaultAmount" = 0 WHERE "recipeId" = 'ig-recipe'
  `)
  assert(zeroLine === '23514', `a recipe group line of 0 is refused with 23514 (read: ${zeroLine ?? 'no error'})`)

  // ── The cascades ──
  const count = async (sql: Prisma.Sql) => (await prisma.$queryRaw<{ n: number }[]>(sql))[0]?.n ?? -1
  await prisma.$executeRaw`DELETE FROM "Item" WHERE "id" = 'ig-napa'`
  const membersLeft = await count(Prisma.sql`SELECT count(*)::int AS n FROM "ItemGroupMember" WHERE "groupId" = 'ig-leafy'`)
  assert(membersLeft === 2, `deleting an item deletes its member row only (members left: ${membersLeft})`)
  await prisma.$executeRaw`DELETE FROM "Location" WHERE "id" = 'ig-car-loc'`
  const stocksLeft = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "ItemGroupStock" WHERE "id" LIKE 'ig-%' ORDER BY 1`
  assert(
    stocksLeft.map((r) => r.id).join(',') === 'ig-s-house',
    `deleting a location deletes its group stock rows only (read: ${stocksLeft.map((r) => r.id).join(',') || 'none'})`,
  )
  await prisma.$executeRaw`
    INSERT INTO "RecipeGroupLine" ("recipeId","groupId","defaultAmount") VALUES ('ig-recipe','ig-roots',2)
  `
  await prisma.$executeRaw`DELETE FROM "ItemGroup" WHERE "id" = 'ig-leafy'`
  const afterGroup = await count(Prisma.sql`
    SELECT (
      (SELECT count(*) FROM "ItemGroupMember" WHERE "groupId" = 'ig-leafy') +
      (SELECT count(*) FROM "ItemGroupStock" WHERE "groupId" = 'ig-leafy') +
      (SELECT count(*) FROM "RecipeGroupLine" WHERE "groupId" = 'ig-leafy')
    )::int AS n
  `)
  assert(afterGroup === 0, `deleting a group deletes its members, stock rows and recipe lines (left: ${afterGroup})`)
  const itemsKept = await count(Prisma.sql`SELECT count(*)::int AS n FROM "Item" WHERE "id" IN ('ig-cabbage','ig-spinach')`)
  assert(itemsKept === 2, `deleting a group keeps its member items (read: ${itemsKept})`)
  await prisma.$executeRaw`DELETE FROM "Recipe" WHERE "id" = 'ig-recipe'`
  const linesLeft = await count(Prisma.sql`SELECT count(*)::int AS n FROM "RecipeGroupLine" WHERE "groupId" = 'ig-roots'`)
  assert(linesLeft === 0, `deleting a recipe deletes its group lines (left: ${linesLeft})`)
  await prisma.$executeRaw`DELETE FROM "Household" WHERE "id" = 'ig-house'`
  const left = await count(Prisma.sql`
    SELECT (
      (SELECT count(*) FROM "ItemGroup" WHERE "id" LIKE 'ig-%') +
      (SELECT count(*) FROM "Item" WHERE "id" LIKE 'ig-%') +
      (SELECT count(*) FROM "Location" WHERE "id" LIKE 'ig-%')
    )::int AS n
  `)
  assert(left === 0, `deleting the household deletes every row of it (left: ${left})`)
}

async function main(): Promise<void> {
  // Self-heal: if a previous run was killed between parking and restoring,
  // recover instead of throwing on the renameSync below.
  restoreIfParked()

  let itemIdsBeforeLastDeploy: string[] = []
  let householdIdsBeforeLastDeploy: string[] = []
  let itemNotesBeforeLastDeploy = new Map<string, string | null>()

  // `prisma migrate reset` applies EVERY committed migration — including the
  // one under test. Seeding after that would run the backfill against an
  // empty database and make `migrate deploy` a no-op, so the assertions below
  // would verify nothing. Park the migration, reset to the state before it,
  // seed a production-shaped fixture, then restore and apply it.
  //
  // This is also the property apps/server/prisma/CLAUDE.md demands — "a
  // migration must be valid on a DB built only from committed history" — so
  // the harness now tests that directly rather than assuming it.
  console.log(`Parking ${MIGRATIONS.join(', ')}...`)
  mkdirSync(PARKED_ROOT, { recursive: true })
  for (const name of MIGRATIONS) renameSync(migrationDir(name), parkedDir(name))
  parked = true

  try {
    console.log('Resetting test database to pre-migration history...')
    execSync('pnpm exec prisma migrate reset --force --skip-seed --skip-generate', {
      cwd: SERVER_DIR,
      env,
      stdio: 'inherit',
    })
    await seedFixture()

    // Apply migrations 1-6 first, then seed the "User" rows that only exist
    // once add_user has run. See seedUsersBeforeHouseholds for why.
    //
    // Only the names of the "first" group. Until H5b task G.1 this loop put
    // back "every migration except three named ones", so add_household_invites
    // was put back here too and would have failed: its CREATE TABLE needs the
    // "HouseholdRole" type, which add_households creates in the next deploy.
    restoreDeploy('first')
    execSync('pnpm exec prisma migrate deploy', { cwd: SERVER_DIR, env, stdio: 'inherit' })
    await seedUsersBeforeHouseholds()
    await seedCrossHouseholdReferences()

    restoreDeploy('households')
    execSync('pnpm exec prisma migrate deploy', { cwd: SERVER_DIR, env, stdio: 'inherit' })

    console.log(`Asserting, before ${DROP_USER_SCOPE_MIGRATION}...`)

    // Runs FIRST, before the older blocks below, because those blocks delete
    // three locations and an item. Read now, the database is exactly what
    // add_households left.
    await assertHouseholdsBackfill()

    // Reads "Location"."userId" and "isDefault", and checks cart items and a
    // log that drop_user_scope's cleanup deletes, so it must run now.
    await assertLocationMigrationsBeforeDrop()

    // What the old server could write after add_households commits and
    // before the new server takes traffic, plus one row of each kind
    // drop_user_scope's cleanup handles.
    await seedBetweenDeploys()

    // Inside the `try` since H3b task B.3: shared_carts must stay parked
    // during this deploy, and `restoreIfParked` in `finally` restores every
    // parked migration. So drop_user_scope is restored on its own here.
    restoreDeploy('drop user scope')
    execSync('pnpm exec prisma migrate deploy', { cwd: SERVER_DIR, env, stdio: 'inherit' })

    console.log(`Asserting, after ${DROP_USER_SCOPE_MIGRATION}...`)
    await assertDropUserScope()

    // Duplicate cart rows, which only a database before shared_carts can hold.
    await seedSharedCartDuplicates()

    // Stock rows with fixed times, which add_location_preferences' backfill
    // reads (households H7b task M.1). Raw SQL only: see the function.
    await seedLocationPreferenceBackfill()

    // Stock rows with target 0, 5 and 0.5, which add_item_stock_is_active's
    // backfill reads. Before itemIdsBeforeConsumable, so its items are also
    // checked by assertItemConsumable. Raw SQL only: see the function.
    await seedItemStockIsActiveBackfill()

    // Catalog rows with known names and units, which add_catalog_names' sort
    // and fill read (catalog names PR 2, task S.2). Raw SQL only: see the
    // function. Before itemIdsBeforeConsumable, so its items are also checked
    // by assertItemConsumable.
    await seedCatalogNames()

    // Stock rows and logs with known times, which
    // add_item_stock_last_checked_at's backfill reads (MCP plan PR 1b, task
    // 1b.1). Raw SQL only: see the function. Before itemIdsBeforeConsumable,
    // so its items are also checked by assertItemConsumable.
    await seedLastCheckedBackfill()

    // Items with a note, an empty note and no note, which add_descriptions'
    // backfill reads (notes plan PR 1, task 1.2). Raw SQL only: see the
    // function. Before itemIdsBeforeConsumable, so its items are also checked
    // by assertItemConsumable.
    await seedItemDescriptionBackfill()

    // Items with a "wikidataUrl" (a URL, a padded URL, a blank, none), which
    // add_links' backfill reads (catalog templates plan PR L1, task L1.2).
    // Raw SQL only: see the function. Before itemIdsBeforeConsumable, so its
    // items are also checked by assertItemConsumable.
    await seedItemLinks()

    // The "Item" rows that exist before add_item_consumable, so its check can
    // prove each of them reads true after the deploy.
    itemIdsBeforeLastDeploy = await itemIdsBeforeConsumable()

    // The "note" of every "Item" row, which drop_item_note removes in the
    // same deploy. assertItemNoteDropped and assertItemDescriptionBackfill
    // compare each "description" with it after the deploy.
    itemNotesBeforeLastDeploy = await itemNotesBeforeDrop()

    // The "Household" rows that exist before add_household_stock_fresh_days,
    // so its check can prove each of them reads 1 after the deploy.
    householdIdsBeforeLastDeploy = await householdIdsBeforeStockFreshDays()
  } finally {
    restoreIfParked()
    parked = false
  }

  // The "last" group: restoreIfParked put back every migration still parked,
  // and `migrationDeploys.ts` says those are exactly this group.
  console.log(`Applying the "last" deploy: ${migrationsOfDeploy('last').join(', ')}...`)
  execSync('pnpm exec prisma migrate deploy', { cwd: SERVER_DIR, env, stdio: 'inherit' })

  // FIRST after the deploy: it compares "dataUpdatedAt" with the stock rows'
  // times, so it must run before any later block writes a stock row.
  console.log(`Asserting the backfill of ${LOCATION_PREFERENCES_MIGRATION}...`)
  await assertLocationDataUpdatedAtBackfill()

  // SECOND after the deploy: its "every stock row follows the old rule" check
  // must run before any later block writes a stock row. It reads no
  // "updatedAt" and writes its own rows only after that check, so it does not
  // disturb the block above.
  console.log(`Asserting the backfill of ${ITEM_STOCK_IS_ACTIVE_MIGRATION}...`)
  await assertItemStockIsActive()

  // THIRD after the deploy: its "every stock row follows the rule" check
  // must run before any later block writes a log or a stock row. The two
  // blocks above add no log, and assertItemStockIsActive deletes its own
  // rows, so they do not disturb it.
  console.log(`Asserting the backfill of ${LAST_CHECKED_MIGRATION}...`)
  await assertLastCheckedBackfill()

  // FOURTH after the deploy, before assertSharedCarts merges or writes any
  // cart row: every row from before the deploy is still there to read.
  console.log(`Asserting, after ${CART_ITEM_TIMES_MIGRATION}...`)
  await assertCartItemTimes()

  // Right after assertCartItemTimes: still before assertSharedCarts writes or
  // merges any cart row, so every "Cart" row is one from before the deploy.
  console.log(`Asserting, after ${CART_DESCRIPTION_MIGRATION}...`)
  await assertCartDescription()

  // Right after assertCartDescription: no block before it writes a vendor's
  // categories, so every "Vendor" row reads the column default.
  console.log(`Asserting, after ${VENDOR_CATEGORIES_MIGRATION}...`)
  await assertVendorCategories()

  // Right after assertVendorCategories: reads only, before any block below
  // writes a location or a household.
  console.log(`Asserting, after ${LOCATION_TREE_MIGRATION}...`)
  await assertLocationTreeBackfill()

  // FIFTH after the deploy: drop_item_note, before the next block deletes
  // the seeded items it reads.
  console.log(`Asserting, after ${DROP_ITEM_NOTE_MIGRATION}...`)
  await assertItemNoteDropped(itemNotesBeforeLastDeploy)

  // SIXTH after the deploy: its "every item row has its old note as its
  // description" check must run before any later block writes an item.
  console.log(`Asserting the backfill of ${DESCRIPTIONS_MIGRATION}...`)
  await assertItemDescriptionBackfill(itemNotesBeforeLastDeploy)

  // SEVENTH after the deploy: its "every item row follows its wikidataUrl"
  // check must run before any later block writes an item.
  console.log(`Asserting the backfill of ${LINKS_MIGRATION}...`)
  await assertItemLinks()

  console.log(`Asserting, after ${SHARED_CARTS_MIGRATION}...`)
  await assertSharedCarts()

  // Before every later block: its check that every existing "User" row reads
  // NULL must run before anything writes "activeHouseholdId".
  console.log(`Asserting, after ${HOUSEHOLD_INVITES_MIGRATION}...`)
  await assertHouseholdInvites()

  console.log(`Asserting, after ${HOUSEHOLD_ACTIVITY_MIGRATION}...`)
  await assertHouseholdActivity()

  console.log(`Asserting, after ${OWNERSHIP_OFFERS_MIGRATION}...`)
  await assertOwnershipOffers()

  console.log(`Asserting, after ${LOCATION_PREFERENCES_MIGRATION}...`)
  await assertLocationPreferences()

  console.log(`Asserting, after ${ITEM_CONSUMABLE_MIGRATION}...`)
  await assertItemConsumable(itemIdsBeforeLastDeploy)

  console.log(`Asserting, after ${CATALOG_NAMES_MIGRATION}...`)
  await assertCatalogNames()

  console.log(`Asserting, after ${HOUSEHOLD_STOCK_FRESH_DAYS_MIGRATION}...`)
  await assertHouseholdStockFreshDays(householdIdsBeforeLastDeploy)

  console.log(`Asserting, after ${ACCESS_TOKENS_MIGRATION}...`)
  await assertAccessTokens()

  console.log(`Asserting, after ${LOCATION_NOTES_MIGRATION}...`)
  await assertLocationNotes()

  console.log(`Asserting, after ${REFERENCE_MODELS_MIGRATION}...`)
  await assertReferenceModels()

  // add_reference_activity (catalog templates plan PR N1c-1).
  await assertReferenceActivity()

  // Reads the rule of NAME_SUGGESTIONS_MIGRATION as KEEP_REJECTED_MIGRATION
  // changed it: both are in the "last" group, so only the final rule exists.
  console.log(`Asserting, after ${NAME_SUGGESTIONS_MIGRATION} and ${NAME_SUGGESTION_KEEP_REJECTED_MIGRATION}...`)
  await assertNameSuggestions()

  // After assertNameSuggestions; its own fixture rows only.
  console.log(`Asserting, after ${VENDOR_CATEGORY_SUGGESTIONS_MIGRATION}...`)
  await assertVendorCategorySuggestions()

  // After assertVendorCategorySuggestions; its own fixture rows only.
  console.log(`Asserting, after ${ITEM_GROUPS_MIGRATION}...`)
  await assertItemGroups()

  // ══════════════════════════════════════════════════════════════════════
  // PR 5 — Item's five stock state columns are gone, ItemStock's are not
  // ══════════════════════════════════════════════════════════════════════
  //
  // BOTH halves are required, and the second is the one that earns its place.
  // "Item" and "ItemStock" declare the SAME five field names, so a migration
  // that dropped them from the wrong table is indistinguishable from the right
  // one when you only look at "Item". Checking "Item" alone would pass against
  //   ALTER TABLE "ItemStock" DROP COLUMN ...
  // as happily as against the real migration.
  //
  // Row deletions earlier in this script cannot affect either answer — these
  // read the catalog, not the data.
  const itemColumns = await columnNamesOf('Item')
  const itemStockColumns = await columnNamesOf('ItemStock')

  const leftOnItem = STOCK_STATE_COLUMNS.filter((c) => itemColumns.has(c))
  assert(
    leftOnItem.length === 0,
    `none of the five state columns is left on "Item"${leftOnItem.length ? ` (still present: ${leftOnItem.join(', ')})` : ''}`,
  )

  const missingOnItemStock = STOCK_STATE_COLUMNS.filter((c) => !itemStockColumns.has(c))
  assert(
    missingOnItemStock.length === 0,
    `all five state columns are still on "ItemStock", their real home — this is the half that catches a drop aimed at the wrong table${missingOnItemStock.length ? ` (missing: ${missingOnItemStock.join(', ')})` : ''}`,
  )

  // The inverse control inside "Item" itself. "consumeAmount" sits between
  // "unpackedQuantity" and "dueDate" in the model and looks like one of the
  // five, but it is global configuration — one step size per item, the same in
  // every location. A drop that took one column too many fails here.
  assert(
    itemColumns.has('consumeAmount'),
    '"Item"."consumeAmount" survives — it sits among the five in the model but is global configuration, not per-location state',
  )

  // ══════════════════════════════════════════════════════════════════════
  // 20261008000000 — Item."wikidataUrl" and Item."note" (issue #335)
  // ══════════════════════════════════════════════════════════════════════
  //
  // Additive, so the assertion is "present", the opposite of the PR 5 block
  // above. Three things are checked, because "the column exists" alone is a
  // weak claim:
  //
  //   1. the column is on "Item" — and NOT on "ItemStock", because it is
  //      global item configuration, not per-location state. A migration
  //      aimed at the wrong table would pass a presence-only check on the
  //      wrong half, exactly as PR 5's comment describes.
  //   2. it is nullable TEXT. A NOT NULL column would have failed the
  //      migration itself on this seeded fixture, but the type and the
  //      nullability are what the resolvers rely on, so name them.
  //   3. an INSERT that does not set it reads back NULL, not ''. This is the
  //      one a `DEFAULT ''` on the column would fail.
  //
  // Only "wikidataUrl" since notes PR 8: drop_item_note removes "note" in the
  // same last deploy (assertItemNoteDropped checks that).
  const itemColumnsAfterAdd = await columnNamesOf('Item')
  const itemStockColumnsAfterAdd = await columnNamesOf('ItemStock')

  for (const column of ['wikidataUrl'] as const) {
    assert(
      itemColumnsAfterAdd.has(column),
      `"Item"."${column}" is present — the Info tab field that had nowhere to go in cloud mode before issue #335`,
    )
    assert(
      !itemStockColumnsAfterAdd.has(column),
      `"${column}" is NOT on "ItemStock" — it is global item configuration, so a migration that added it to the per-location table would be wrong`,
    )
    const meta = await columnMetaOf('Item', column)
    assert(
      meta?.dataType === 'text' && meta?.isNullable === 'YES',
      `"Item"."${column}" is nullable text (read: ${meta ? `${meta.dataType}, nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // user-a still owns item-a1 (Milk); item-a2 was deleted by the cascade check
  // in assertLocationMigrationsBeforeDrop, so insert a fresh row rather than
  // reusing one. In user-a's household: "Item" has no "userId" since
  // drop_user_scope, and "householdId" is NOT NULL.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Item" ("id","name","targetUnit","consumeAmount","expirationMode","householdId","createdAt","updatedAt")
    VALUES ('item-note-none','Plain','package',1,'disabled',
            (SELECT "id" FROM "Household" WHERE "ownerId" = 'user-a'),NOW(),NOW())
  `)
  const plain = await prisma.item.findUnique({ where: { id: 'item-note-none' } })
  assert(
    plain !== null && plain.wikidataUrl === null,
    'an Item inserted without "wikidataUrl" reads back NULL — not the empty string',
  )

  // And a row that DOES set it keeps the exact string, so the assertion
  // above cannot pass by the column being unwritable.
  await prisma.item.update({
    where: { id: 'item-note-none' },
    data: { wikidataUrl: 'https://www.wikidata.org/wiki/Q8495' },
  })
  const written = await prisma.item.findUnique({ where: { id: 'item-note-none' } })
  assert(
    written?.wikidataUrl === 'https://www.wikidata.org/wiki/Q8495',
    '"wikidataUrl" stores and returns the exact string it was given',
  )

  // ══════════════════════════════════════════════════════════════════════
  // 20261031000000 — the "User" table (households H2)
  // ══════════════════════════════════════════════════════════════════════
  //
  // A new table with no backfill, so the checks are about its shape:
  //
  //   1. the table exists with all seven columns. "User" is a reserved word in
  //      Postgres, so an unquoted name in the migration would fail or create
  //      something else.
  //   2. "email", "lastSeenAt" and "deletedAt" are nullable. A Clerk account
  //      may have no email, and user.deleted carries none (decision P10 in
  //      docs/global/permissions/2026-10-31-households-plan.md).
  //   3. "id" and "displayName" are NOT nullable. This is the other half of 2:
  //      a migration that made every column nullable would pass 2 alone.
  //   4. a second insert with the same "id" fails with P2002. This proves only
  //      that the id is unique. It is NOT the first sign-in race guard: since
  //      H2 the row exists before first sign-in, so H3a uses householdSetupAt
  //      instead (decision H1).
  const userColumns = await columnNamesOf('User')
  const expectedUserColumns = [
    'id',
    'displayName',
    'email',
    'lastSeenAt',
    'deletedAt',
    'createdAt',
    'updatedAt',
  ] as const
  const missingOnUser = expectedUserColumns.filter((c) => !userColumns.has(c))
  assert(
    userColumns.size > 0 && missingOnUser.length === 0,
    `the "User" table exists with all seven columns${missingOnUser.length ? ` (missing: ${missingOnUser.join(', ')})` : ''}`,
  )

  for (const column of ['email', 'lastSeenAt', 'deletedAt'] as const) {
    const meta = await columnMetaOf('User', column)
    assert(
      meta?.isNullable === 'YES',
      `"User"."${column}" is nullable (read: ${meta ? `nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }
  for (const column of ['id', 'displayName'] as const) {
    const meta = await columnMetaOf('User', column)
    assert(
      meta?.isNullable === 'NO',
      `"User"."${column}" is NOT nullable (read: ${meta ? `nullable=${meta.isNullable}` : 'column missing'})`,
    )
  }

  // The first insert must succeed, or the P2002 check below could pass for
  // the wrong reason. It sets no email, which the column must accept.
  await prisma.user.create({ data: { id: 'user_clerk_1', displayName: 'Ada' } })
  const ada = await prisma.user.findUnique({ where: { id: 'user_clerk_1' } })
  assert(
    ada?.displayName === 'Ada' && ada?.email === null && ada?.deletedAt === null,
    'a User inserted without an email reads back with email NULL and deletedAt NULL',
  )

  let duplicateUserCode: string | undefined
  try {
    await prisma.user.create({ data: { id: 'user_clerk_1', displayName: 'Someone Else' } })
  } catch (err) {
    duplicateUserCode = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined
  }
  assert(
    duplicateUserCode === 'P2002',
    'a second User with the same Clerk id is rejected with P2002 (User_pkey) — this proves only that the id is unique; the first sign-in race guard is householdSetupAt (decision H1), checked in assertHouseholdsConstraints',
  )

  await assertHouseholdsConstraints()

  // Last: it writes its own households and locations.
  await assertHouseholdLock()

  // After the lock checks: it writes (and deletes) its own household.
  await assertLocationTreeForeignKeys()

  console.log('\nMigration verified.')
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
