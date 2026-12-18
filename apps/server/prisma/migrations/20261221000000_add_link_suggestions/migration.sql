-- Link suggestions (vendor links design 2026-12-17, 4.2 and 4.4; plan PR V1b).
--
-- An AI agent proposes vendor links through the MCP tool `suggest_links`; a
-- household owner or manager reviews them. This migration adds:
--   1. the enum "LinkSuggestionState" (pending, rejected);
--   2. one new activity action, LINKS_ADDED (acceptLinkSuggestions, design 4.4);
--   3. one new, empty table "LinkSuggestion": one row per vendor and address
--      key, in every state (the plain unique index "vendorId", "urlKey"), and
--      both foreign keys ON DELETE CASCADE (a deleted vendor or household takes
--      its suggestions).
--
-- Additive only: no existing row or column changes, no backfill. The SQL is
-- the output of `prisma migrate diff --from-schema-datamodel <the schema
-- before> --to-schema-datamodel prisma/schema.prisma --script`, plus these
-- comments.

-- CreateEnum
CREATE TYPE "LinkSuggestionState" AS ENUM ('pending', 'rejected');

-- AlterEnum
ALTER TYPE "ActivityAction" ADD VALUE 'LINKS_ADDED';

-- CreateTable
CREATE TABLE "LinkSuggestion" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "urlKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT,
    "suggestedById" TEXT NOT NULL,
    "state" "LinkSuggestionState" NOT NULL DEFAULT 'pending',
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinkSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LinkSuggestion_householdId_state_idx" ON "LinkSuggestion"("householdId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "LinkSuggestion_vendorId_urlKey_key" ON "LinkSuggestion"("vendorId", "urlKey");

-- AddForeignKey
ALTER TABLE "LinkSuggestion" ADD CONSTRAINT "LinkSuggestion_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkSuggestion" ADD CONSTRAINT "LinkSuggestion_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

