-- Name suggestions from an AI agent (catalog templates plan, PR M1, task
-- M1.1). See
-- docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
-- sections 9.1 and 9.2, and the plan beside it.
--
-- What it does:
--   1. three enums: "NameSuggestionField", "NameSuggestionSource",
--      "NameSuggestionState";
--   2. one new activity action, NAMES_FILLED (applyNames, design 9.2);
--   3. one new, empty table, "NameSuggestion", with eight optional target
--      columns (six catalog models, and the own "Nutrient" and "Effect" rows
--      of PR N1b, which merged first);
--   4. one CHECK constraint, added by hand at the end: EXACTLY one target.
--
-- No backfill and no guard: the table is new and empty, and no existing
-- column changes. ADD VALUE runs in a transaction on Postgres 12 and later;
-- this migration does not USE the new value, so that is allowed.
--
-- WHY NO "NULLS NOT DISTINCT"
--
-- The design (9.1) asked for one unique index with NULLS NOT DISTINCT on
-- ("householdId", the target columns, "field", "lang"). Neon runs Postgres
-- 17.12, so it would work, but Prisma 6 has no syntax for it, so
-- "schema.prisma" would not say what the database does, and an upsert could
-- not name the key. The same rule, with plain unique indexes (the idea of
-- PR N1b, migration 20261215000000_add_reference_models):
--
--   - The CHECK below says EXACTLY one target column is set.
--   - There is one unique index per target column: (<target>, "field",
--     "lang"). Only the index of a row's own target has no NULL in it.
--     Postgres treats a NULL as distinct, so every other index ignores the
--     row.
--   - "householdId" is not in the keys: a target row belongs to one
--     household, so the target id already decides it. Each key starts with
--     its target column, so it also serves that ON DELETE CASCADE.
--
-- The statements below, up to the CHECK, are the output of `prisma migrate
-- diff --from-schema-datamodel <the schema before> --to-schema-datamodel
-- prisma/schema.prisma --script` (no database needed), unchanged. The CHECK
-- and these comments are added by hand.

-- CreateEnum
CREATE TYPE "NameSuggestionField" AS ENUM ('names', 'packageUnitNames', 'measurementUnitNames');

-- CreateEnum
CREATE TYPE "NameSuggestionSource" AS ENUM ('mcp', 'api');

-- CreateEnum
CREATE TYPE "NameSuggestionState" AS ENUM ('pending', 'rejected');

-- AlterEnum
ALTER TYPE "ActivityAction" ADD VALUE 'NAMES_FILLED';

-- CreateTable
CREATE TABLE "NameSuggestion" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "itemId" TEXT,
    "tagId" TEXT,
    "tagTypeId" TEXT,
    "vendorId" TEXT,
    "recipeId" TEXT,
    "shelfId" TEXT,
    "nutrientId" TEXT,
    "effectId" TEXT,
    "field" "NameSuggestionField" NOT NULL,
    "lang" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "source" "NameSuggestionSource" NOT NULL,
    "suggestedById" TEXT NOT NULL,
    "state" "NameSuggestionState" NOT NULL DEFAULT 'pending',
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NameSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NameSuggestion_householdId_state_rejectedAt_idx" ON "NameSuggestion"("householdId", "state", "rejectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_itemId_field_lang_key" ON "NameSuggestion"("itemId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_tagId_field_lang_key" ON "NameSuggestion"("tagId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_tagTypeId_field_lang_key" ON "NameSuggestion"("tagTypeId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_vendorId_field_lang_key" ON "NameSuggestion"("vendorId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_recipeId_field_lang_key" ON "NameSuggestion"("recipeId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_shelfId_field_lang_key" ON "NameSuggestion"("shelfId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_nutrientId_field_lang_key" ON "NameSuggestion"("nutrientId", "field", "lang");

-- CreateIndex
CREATE UNIQUE INDEX "NameSuggestion_effectId_field_lang_key" ON "NameSuggestion"("effectId", "field", "lang");

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_tagTypeId_fkey" FOREIGN KEY ("tagTypeId") REFERENCES "TagType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_effectId_fkey" FOREIGN KEY ("effectId") REFERENCES "Effect"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Exactly one target (design 9.1, the LocationNote pattern). num_nonnulls
-- counts the set columns. Written by hand: Prisma has no syntax for a CHECK
-- and does not read one, so `migrate diff` never reports it. The fake
-- models it (src/test/nameSuggestionFake.ts).
ALTER TABLE "NameSuggestion" ADD CONSTRAINT "NameSuggestion_one_target" CHECK (
  num_nonnulls("itemId", "tagId", "tagTypeId", "vendorId", "recipeId", "shelfId", "nutrientId", "effectId") = 1
);
