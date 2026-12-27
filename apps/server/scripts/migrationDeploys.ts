// Which migration `verify-migration.ts` applies in which `migrate deploy`.
//
// `verify-migration.ts` parks every migration under test, resets the test
// database, then puts the migrations back in GROUPS, one `migrate deploy` per
// group, with seed steps between the groups. Each group is listed here by name.
//
// WHY AN EXPLICIT LIST PER GROUP
//
// Until households H5b task G.1 the first deploy restored "every migration
// EXCEPT the ones named for a later deploy". So a NEW migration fell into the
// first deploy by default, and ran before the migrations it needs. G.1's
// add_household_invites did exactly that: it would have run right after
// add_user, and its CREATE TABLE fails because the "HouseholdRole" type that
// add_households creates did not exist yet. A reviewer found it by reading the
// code; no test could, because the script needs a database.
//
// Now each group names its migrations, so a new migration is in NO group until
// someone puts it in one. `migrationDeploys.test.ts` checks, with no database:
// every folder under prisma/migrations that sorts after the first one listed
// is in exactly one group, and the groups are in the same order as the names
// (Prisma applies pending migrations in name order, so a group must not hold a
// migration that sorts before one in an earlier group).
//
// This module imports nothing, so the unit test can load it without touching
// the database guard at the top of `verify-migration.ts`.

export const MIGRATION_DEPLOYS = [
  {
    // Deploy 1, after seedFixture. Migration 6 (add_user) depends on none of
    // the others, but it is parked with them so it runs in production order.
    label: 'first',
    migrations: [
      '20260830000000_add_location_and_item_stock',
      '20260916000000_add_location_to_log_and_cart',
      '20260917000000_rekey_cart_to_location_vendor',
      '20261004000000_drop_item_stock_state_columns',
      '20261008000000_add_item_note_and_wikidata_url',
      '20261031000000_add_user',
    ],
  },
  {
    // Deploy 2, after seedUsersBeforeHouseholds and
    // seedCrossHouseholdReferences: it reads the "User" rows they write.
    label: 'households',
    migrations: ['20261104000000_add_households'],
  },
  {
    // Deploy 3, after seedBetweenDeploys.
    label: 'drop user scope',
    migrations: ['20261111000000_drop_user_scope'],
  },
  {
    // Deploy 4, after seedSharedCartDuplicates. The duplicate cart rows can
    // only be written before shared_carts: its unique index refuses them.
    // add_household_invites (H5b task G.1) needs no seed step of its own, so
    // it rides in the same deploy, after shared_carts by name.
    // add_household_activity (H6 task J.1) needs no seed step either: it
    // only adds an enum and an empty table, and it names only "Household".
    // add_ownership_offers (H6b task K.1) is the same: one enum and one empty
    // table, naming only "Household" and "User".
    // add_location_preferences (H7b task M.1) has no seed step of its own
    // either. Its one backfill reads "ItemStock" rows, and
    // seedLocationPreferenceBackfill in verify-migration.ts writes the rows
    // it needs before this deploy.
    // add_item_consumable (2026-11-25) needs no seed step of its own: one
    // NOT NULL column with DEFAULT true. Its "an old row reads true" check
    // uses Item rows the earlier seed steps already wrote.
    // add_item_stock_is_active (2026-11-26) has no seed step of its own
    // either. Its one backfill UPDATE reads "ItemStock"."targetQuantity", and
    // seedItemStockIsActiveBackfill in verify-migration.ts writes the rows it
    // needs before this deploy.
    // add_catalog_names (catalog names PR 2, task S.2) has no seed step of
    // its own either. Its sort, fill and guard read the six catalog tables,
    // and seedCatalogNames in verify-migration.ts writes the rows they need
    // before this deploy.
    // add_item_stock_last_checked_at (MCP plan PR 1b, task 1b.1) has no seed
    // step of its own either. Its one backfill UPDATE reads "InventoryLog",
    // and seedLastCheckedBackfill in verify-migration.ts writes the stock
    // rows and logs it needs before this deploy.
    // add_household_stock_fresh_days (MCP plan PR 1c, task 1c.3) needs no
    // seed step of its own: one NOT NULL column with DEFAULT 1. Its "an old
    // household reads 1" check uses the "Household" rows the earlier seed
    // steps already wrote (households H3a's backfill makes them).
    // add_access_tokens (MCP plan PR 2a, task 2a.1) needs no seed step
    // either: one new, empty table that names only "User" and "Household".
    // cart_item_times (MCP "added by", 2026-12-07) needs no seed step: two
    // nullable columns on "CartItem", no default, no backfill. Its check
    // reads the cart rows seedSharedCartDuplicates already wrote.
    // add_descriptions (notes plan PR 1, task 1.2) needs one seed step:
    // seedItemDescriptionBackfill writes three items (a note, an empty note,
    // no note) before this deploy, for its one backfill UPDATE of
    // "Item"."description" from "Item"."note".
    // add_location_notes (notes plan PR 2, task 2.2) needs no seed step: one
    // new, empty table that names only "Location", "Vendor", "Shelf" and
    // "Recipe".
    // drop_item_note (notes plan PR 8, task 8.2) needs no seed step of its
    // own: it drops "Item"."note". itemNotesBeforeDrop in verify-migration.ts
    // reads the "note" of every item just before this deploy, and
    // assertItemNoteDropped checks that each "description" kept that text.
    // add_links (catalog templates plan PR L1, task L1.2) needs one seed step:
    // seedItemLinks writes items with a "wikidataUrl" (a URL, a blank, none)
    // before this deploy, for its one backfill UPDATE of "Item"."links".
    // add_reference_models (catalog templates plan PR N1b, task N1b.1) needs
    // no seed step: three enums and five new, empty tables that name only
    // "Household" and "Item", plus four CHECK constraints.
    // add_cart_description (cart description plan PR 1) needs no seed step:
    // a nullable column and a NOT NULL column with DEFAULT '[]' on "Cart",
    // no backfill. Its check reads cart rows the earlier steps wrote.
    // add_location_items_unstocked (location Items tab plan PR L1) needs no
    // seed step: one new ActivityAction value.
    // add_vendor_categories (vendor categories plan PR VC1a) needs no seed
    // step: one NOT NULL column with DEFAULT '{}' on "Vendor", no backfill.
    // Its check reads vendor rows the earlier steps wrote.
    // add_vendor_category_suggestions (vendor categories plan PR VC1b) needs
    // no seed step: two enums, one activity action and one new, empty table.
    // add_item_groups (interchangeable groups plan PR G1a) needs no seed
    // step: four new, empty tables and four CHECK constraints.
    // This deploy runs AFTER the `finally` in main(), where restoreIfParked
    // has put back every parked migration. So the LAST group is whatever is
    // still parked at that point, and it must be the last group here.
    label: 'last',
    migrations: [
      '20261114000000_shared_carts',
      '20261118000000_add_household_invites',
      '20261120000000_add_household_activity',
      '20261120100000_add_ownership_offers',
      '20261122000000_add_location_preferences',
      '20261125000000_add_item_consumable',
      '20261126000000_add_item_stock_is_active',
      '20261130000000_add_catalog_names',
      '20261207000000_add_item_stock_last_checked_at',
      '20261208000000_add_household_stock_fresh_days',
      '20261209000000_add_access_tokens',
      '20261210000000_cart_item_times',
      '20261211000000_add_descriptions',
      '20261212000000_add_location_notes',
      '20261213000000_drop_item_note',
      '20261214000000_add_links',
      '20261215000000_add_reference_models',
      '20261216000000_add_reference_activity',
      '20261217000000_add_name_suggestions',
      '20261218000000_add_name_proposal_rejections',
      '20261219000000_name_suggestion_keep_rejected',
      '20261220000000_add_cart_description',
      '20261221000000_add_link_suggestions',
      '20261222000000_add_location_items_unstocked',
      '20261225000000_add_effect_good_direction',
      '20261226000000_add_vendor_categories',
      '20261227000000_add_location_tree',
      '20261228000000_add_vendor_category_suggestions',
      '20261229000000_add_item_groups',
    ],
  },
] as const

/** Every migration under test, in apply order. */
export const MIGRATIONS: readonly string[] = MIGRATION_DEPLOYS.flatMap((d) => d.migrations)

/** The migrations one deploy restores, by its label. Throws on an unknown label. */
export function migrationsOfDeploy(label: (typeof MIGRATION_DEPLOYS)[number]['label']): readonly string[] {
  const deploy = MIGRATION_DEPLOYS.find((d) => d.label === label)
  if (!deploy) throw new Error(`no deploy labelled ${label}`)
  return deploy.migrations
}
