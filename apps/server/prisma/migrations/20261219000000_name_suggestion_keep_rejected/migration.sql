-- Keep every rejected name suggestion, and at most ONE pending suggestion per
-- target, field and language (catalog templates plan PR M1b; owner decision
-- 2026-12-13, option A). See
-- docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
-- section 9.6.
--
-- Until now the key was (<target>, "field", "lang"): one row of ANY state per
-- slot, so a new AI text replaced a rejected row and its "no" was lost.
--
-- What it does:
--   1. drops the eight (<target>, "field", "lang") unique indexes of
--      20261217000000_add_name_suggestions;
--   2. adds "pendingSlot", a GENERATED column: TRUE while "state" is
--      'pending', NULL when it is 'rejected';
--   3. adds two unique indexes per target column:
--      (<target>, "field", "lang", "pendingSlot") - one pending row per slot
--      (NULLs are distinct, so rejected rows never clash), and
--      (<target>, "field", "lang", "text") - the same text once per slot.
--
-- WHY A GENERATED COLUMN, AND NOT A PARTIAL INDEX
--
-- A partial unique index (... WHERE "state" = 'pending') says the same rule,
-- but Prisma 6 has no syntax for it, so an upsert could not name the key and
-- "schema.prisma" would not say what the database does. A plain column that
-- the code sets could drift from "state" (a missed write would break the
-- rule). A generated column follows "state" on every write by itself, also
-- for an older server in the deploy window, and Prisma reads it as an
-- ordinary nullable column. The code never writes it (Postgres refuses a
-- value for a generated column).
--
-- DATA: no backfill is needed. The old key allowed one row per slot, so the
-- rows already stored fit both new keys. Every committed migration made the
-- objects used here (the table, the enum "NameSuggestionState" and the eight
-- indexes it drops, all in 20261217000000_add_name_suggestions).
--
-- THE DEPLOY WINDOW: an older server still running after this migration
-- cannot run `suggest_names`: its upsert names the dropped key. Its reject,
-- restore and apply still work. The window is the few minutes Railway needs
-- to start the new server.
--
-- The statements below are the output of `prisma migrate diff
-- --from-schema-datamodel <the schema before> --to-schema-datamodel
-- prisma/schema.prisma --script` (no database needed), unchanged except the
-- one ADD COLUMN marked "EDITED BY HAND".

-- DropIndex
DROP INDEX "NameSuggestion_itemId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_tagId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_tagTypeId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_vendorId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_recipeId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_shelfId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_nutrientId_field_lang_key";

-- DropIndex
DROP INDEX "NameSuggestion_effectId_field_lang_key";

-- AlterTable (EDITED BY HAND: Prisma wrote a plain BOOLEAN column)
ALTER TABLE "NameSuggestion" ADD COLUMN "pendingSlot" BOOLEAN
  GENERATED ALWAYS AS (CASE WHEN "state" = 'pending' THEN TRUE END) STORED;

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_itemId_field_lang_pendingSlot_key" ON "NameSuggestion"("itemId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_itemId_field_lang_text_key" ON "NameSuggestion"("itemId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_tagId_field_lang_pendingSlot_key" ON "NameSuggestion"("tagId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_tagId_field_lang_text_key" ON "NameSuggestion"("tagId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_tagTypeId_field_lang_pendingSlot_key" ON "NameSuggestion"("tagTypeId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_tagTypeId_field_lang_text_key" ON "NameSuggestion"("tagTypeId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_vendorId_field_lang_pendingSlot_key" ON "NameSuggestion"("vendorId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_vendorId_field_lang_text_key" ON "NameSuggestion"("vendorId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_recipeId_field_lang_pendingSlot_key" ON "NameSuggestion"("recipeId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_recipeId_field_lang_text_key" ON "NameSuggestion"("recipeId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_shelfId_field_lang_pendingSlot_key" ON "NameSuggestion"("shelfId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_shelfId_field_lang_text_key" ON "NameSuggestion"("shelfId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_nutrientId_field_lang_pendingSlot_key" ON "NameSuggestion"("nutrientId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_nutrientId_field_lang_text_key" ON "NameSuggestion"("nutrientId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_effectId_field_lang_pendingSlot_key" ON "NameSuggestion"("effectId", "field", "lang", "pendingSlot");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_effectId_field_lang_text_key" ON "NameSuggestion"("effectId", "field", "lang", "text");
