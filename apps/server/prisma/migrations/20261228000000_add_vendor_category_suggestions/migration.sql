-- Vendor category suggestions and rejections (vendor categories design
-- 2026-12-19, 5.2 to 5.4; plan PR VC1b, decision P3: one model).
--
-- An AI agent proposes vendor categories through the MCP tool
-- `suggest_vendor_categories`; a household owner or manager adds or rejects
-- them. A rejected template proposal is stored in the same table
-- (source = template, always rejected). This migration adds:
--   1. the enums "VendorCategorySuggestionSource" (template, agent) and
--      "VendorCategorySuggestionState" (pending, rejected);
--   2. one new activity action, VENDOR_CATEGORIES_ADDED (addVendorCategories);
--   3. one new, empty table "VendorCategorySuggestion": one row per vendor and
--      category, in every state and from both sources (the plain unique index
--      "vendorId", "category"), and both foreign keys ON DELETE CASCADE (a
--      deleted vendor or household takes its rows).
--
-- Additive only: no existing row or column changes, no backfill. The SQL is
-- the output of `prisma migrate diff --from-schema-datamodel <the schema
-- before> --to-schema-datamodel prisma/schema.prisma --script`, plus these
-- comments.

-- CreateEnum
CREATE TYPE "VendorCategorySuggestionSource" AS ENUM ('template', 'agent');

-- CreateEnum
CREATE TYPE "VendorCategorySuggestionState" AS ENUM ('pending', 'rejected');

-- AlterEnum
ALTER TYPE "ActivityAction" ADD VALUE 'VENDOR_CATEGORIES_ADDED';

-- CreateTable
CREATE TABLE "VendorCategorySuggestion" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "source" "VendorCategorySuggestionSource" NOT NULL,
    "state" "VendorCategorySuggestionState" NOT NULL DEFAULT 'pending',
    "suggestedById" TEXT,
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VendorCategorySuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VendorCategorySuggestion_householdId_state_idx" ON "VendorCategorySuggestion"("householdId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "VendorCategorySuggestion_vendorId_category_key" ON "VendorCategorySuggestion"("vendorId", "category");

-- AddForeignKey
ALTER TABLE "VendorCategorySuggestion" ADD CONSTRAINT "VendorCategorySuggestion_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorCategorySuggestion" ADD CONSTRAINT "VendorCategorySuggestion_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

