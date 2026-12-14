-- Cart description and links (cart description plan, PR 1, task 1.2). See
-- docs/global/notes/2026-12-14-cart-description-design.md, section 5.2.
--
-- What it does: two columns on "Cart".
--   1. "description": text, nullable. NULL means no description.
--   2. "links": a JSON array of `{ url, kind? }` objects, NOT NULL,
--      DEFAULT '[]', as "Item"."links" and "Vendor"."links" (migration
--      20261214000000_add_links). An empty list means "no links".
--
-- No backfill. Postgres 11 and later add both columns without a table
-- rewrite. The columns are written only through `descriptionForWrite` and
-- `linksForWrite` (apps/server/src/lib).

-- AlterTable
ALTER TABLE "Cart" ADD COLUMN     "description" TEXT,
ADD COLUMN     "links" JSONB NOT NULL DEFAULT '[]';
