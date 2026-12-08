-- Adds "LocationNote": a short message for the people at one location.
-- Design: docs/global/notes/2026-12-07-notes-design.md, section 5.2.
-- Plan: docs/global/notes/2026-12-08-notes-plan.md, PR 2, task 2.2.
--
-- A new, empty table. It is additive only: no existing row changes, so the
-- server deployed before this migration keeps working against the new
-- database. It names only "Location", "Vendor", "Shelf" and "Recipe", which
-- earlier migrations created. No backfill, no guard: there is nothing to copy.
--
-- One row per location x target. "targetKey" is a string ('location',
-- 'vendor:<id>', 'vendor:none', ...), and the UNIQUE index is on
-- ("locationId", "targetKey"). Not on the three nullable foreign keys:
-- Postgres treats NULLs as different in a unique index, so that index would
-- allow two location notes at one location.
--
-- All four foreign keys are ON DELETE CASCADE, so a note goes with its
-- location, vendor, shelf or recipe, and no delete path has to remember it.
-- The three plain indexes serve the cascade lookups.
--
-- The SQL below is the output of
--   prisma migrate diff --from-schema-datamodel <schema before this PR>
--     --to-schema-datamodel prisma/schema.prisma --script

-- CreateTable
CREATE TABLE "LocationNote" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "vendorId" TEXT,
    "shelfId" TEXT,
    "recipeId" TEXT,
    "text" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "LocationNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LocationNote_vendorId_idx" ON "LocationNote"("vendorId");

-- CreateIndex
CREATE INDEX "LocationNote_shelfId_idx" ON "LocationNote"("shelfId");

-- CreateIndex
CREATE INDEX "LocationNote_recipeId_idx" ON "LocationNote"("recipeId");

-- CreateIndex
CREATE UNIQUE INDEX "LocationNote_locationId_targetKey_key" ON "LocationNote"("locationId", "targetKey");

-- AddForeignKey
ALTER TABLE "LocationNote" ADD CONSTRAINT "LocationNote_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationNote" ADD CONSTRAINT "LocationNote_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationNote" ADD CONSTRAINT "LocationNote_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationNote" ADD CONSTRAINT "LocationNote_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
