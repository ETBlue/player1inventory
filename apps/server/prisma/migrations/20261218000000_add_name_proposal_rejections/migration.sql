-- Rejected TEMPLATE name proposals (catalog templates plan, PR M1b; owner
-- decision 2026-12-13). See
-- docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
-- section 9.6, and the plan beside it.
--
-- What it does:
--   1. one new, empty table, "NameProposalRejection", with eight optional
--      target columns (the same eight as "NameSuggestion");
--   2. one CHECK constraint, added by hand at the end: EXACTLY one target.
--
-- It uses only objects that committed migrations made: the enum
-- "NameSuggestionField" (20261217000000_add_name_suggestions) and the nine
-- tables the foreign keys point at. No backfill and no guard: the table is
-- new and empty, and no existing column changes.
--
-- The keys follow "NameSuggestion": one plain unique index per target
-- column, here (<target>, "field", "lang", "text"). With the CHECK, only the
-- index of a row's own target has no NULL in it, so every other index
-- ignores the row. The text is in the key: one row per rejected text.
--
-- The statements below, up to the CHECK, are the output of `prisma migrate
-- diff --from-schema-datamodel <the schema before> --to-schema-datamodel
-- prisma/schema.prisma --script` (no database needed), unchanged. The CHECK
-- and these comments are added by hand.

-- CreateTable
CREATE TABLE "NameProposalRejection" (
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
    "rejectedById" TEXT NOT NULL,
    "rejectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NameProposalRejection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NameProposalRejection_householdId_idx" ON "NameProposalRejection"("householdId");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_itemId_field_lang_text_key" ON "NameProposalRejection"("itemId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_tagId_field_lang_text_key" ON "NameProposalRejection"("tagId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_tagTypeId_field_lang_text_key" ON "NameProposalRejection"("tagTypeId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_vendorId_field_lang_text_key" ON "NameProposalRejection"("vendorId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_recipeId_field_lang_text_key" ON "NameProposalRejection"("recipeId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_shelfId_field_lang_text_key" ON "NameProposalRejection"("shelfId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_nutrientId_field_lang_text_key" ON "NameProposalRejection"("nutrientId", "field", "lang", "text");

-- CreateIndex
CREATE UNIQUE INDEX "NameProposalRejection_effectId_field_lang_text_key" ON "NameProposalRejection"("effectId", "field", "lang", "text");

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_tagTypeId_fkey" FOREIGN KEY ("tagTypeId") REFERENCES "TagType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_effectId_fkey" FOREIGN KEY ("effectId") REFERENCES "Effect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Exactly one target (the "NameSuggestion_one_target" pattern). Written by
-- hand: Prisma has no syntax for a CHECK and does not read one, so `migrate
-- diff` never reports it. The fake models it
-- (src/test/nameProposalRejectionFake.ts).
ALTER TABLE "NameProposalRejection" ADD CONSTRAINT "NameProposalRejection_one_target" CHECK (
  num_nonnulls("itemId", "tagId", "tagTypeId", "vendorId", "recipeId", "shelfId", "nutrientId", "effectId") = 1
);
