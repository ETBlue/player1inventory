-- Descriptions and notes, PR 1 (task 1.2). See
-- docs/global/notes/2026-12-07-notes-design.md (decisions D1 and D4,
-- sections 5.1 and 5.1a) and docs/global/notes/2026-12-08-notes-plan.md.
--
-- What it does, in this order:
--   1. one nullable column, "description", on eight tables: "TagType", "Tag",
--      "Vendor", "Item", "Recipe", "Shelf", "Location", "Household";
--   2. ONE backfill: "Item"."description" from "Item"."note".
--
-- WHY THE COLUMNS ARE NULLABLE
--
-- NULL means "no description". The server's text rule (cleanText in
-- packages/types/src/longText.ts) turns an empty text into NULL, so an empty
-- string is never written by a new writer. No default and no index: nothing
-- sorts or filters by a description (apps/server/prisma/CLAUDE.md, "Adding a
-- NULLABLE column").
--
-- Generated with `prisma migrate diff --from-schema-datamodel <the schema
-- before> --to-schema-datamodel prisma/schema.prisma --script`, plus the
-- backfill and these comments.

-- AlterTable
ALTER TABLE "TagType" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Tag" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Recipe" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Shelf" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Location" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "description" TEXT;

-- One backfill: Item.note holds text people wrote, and the item description
-- must show it from day one (prisma/CLAUDE.md, "a nullable column that carries
-- real history"). No guard: NULL is valid.
--
-- The text is copied as it is stored. An empty string stays '' (cleanText runs
-- only on writes), and a note over 1000 characters is kept (decision D5).
-- Until notes PR 8 every item writer writes both columns with the same text
-- (itemDescriptionForWrite in apps/server/src/lib/longText.ts).
UPDATE "Item" SET "description" = "note" WHERE "note" IS NOT NULL;
