-- Links, server (catalog templates plan, PR L1, task L1.2). See
-- docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
-- sections 5.1 to 5.3 (step S1), and the plan beside it.
--
-- What it does, in this order:
--   1. one column, "links", on "Item" and on "Vendor": a JSON array of
--      `{ url, kind? }` objects, NOT NULL, DEFAULT '[]';
--   2. ONE backfill: an item with a "wikidataUrl" gets it as its one link;
--   3. a guard: the migration fails (and rolls back) when an item with a
--      "wikidataUrl" still has an empty list.
--
-- WHY NOT NULL WITH A DEFAULT
--
-- An empty list means "no links", so there is no second "no value". A row
-- written by an old server, or by a writer that does not name the column,
-- gets '[]'. Postgres 11 and later add a column with a constant default
-- without a table rewrite.
--
-- The column is never written from the input as it came: every writer runs
-- it through `linksForWrite` (apps/server/src/lib/links.ts). "wikidataUrl"
-- stays, as the mirror for old web bundles (the first Wikidata link), until
-- plan PR L4 drops it.
--
-- The two ALTER TABLE lines are the output of `prisma migrate diff
-- --from-schema-datamodel <the schema before> --to-schema-datamodel
-- prisma/schema.prisma --script` (no database needed), in table order. The
-- backfill, the guard and these comments are added by hand.

-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "links" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "links" JSONB NOT NULL DEFAULT '[]';

-- The backfill. The link has no "kind": an item link's kind is read from the
-- host (`linkKindOf` in packages/types/src/links.ts), so www.wikidata.org
-- reads as `wikidata`. The URL is trimmed of white space; a blank one gives
-- no link. The URL is NOT checked for https here: the old web form took
-- http:// too. A later write of the list runs the check (an import drops
-- such a link; a direct write refuses it).
UPDATE "Item"
SET "links" = jsonb_build_array(jsonb_build_object('url', btrim("wikidataUrl", E' \t\n\r')))
WHERE "wikidataUrl" IS NOT NULL AND btrim("wikidataUrl", E' \t\n\r') <> '';

-- The guard. The '[]' default can hide a backfill that missed rows, so every
-- item with a non-blank "wikidataUrl" must have a link now. A failure rolls
-- back the whole migration, and the message names the count.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM "Item"
  WHERE "wikidataUrl" IS NOT NULL AND btrim("wikidataUrl", E' \t\n\r') <> '' AND jsonb_array_length("links") = 0;
  IF n > 0 THEN RAISE EXCEPTION 'Item: % rows with a wikidataUrl have no links after the backfill', n; END IF;
END $$;
