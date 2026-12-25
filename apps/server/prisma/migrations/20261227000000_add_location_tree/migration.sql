-- The location tree (sub-locations design 2026-12-25, 2.1; plan PR S1, task
-- S1.1). A location may sit inside another location. Every role on a
-- sub-location is the role on its TOP location, so each row keeps a copy of
-- the top of its "parentId" chain in "topLocationId". Only
-- src/lib/locationTree.ts writes "parentId" and "topLocationId".
--
-- The SQL started as the output of `prisma migrate diff --from-schema-datamodel
-- <the schema before> --to-schema-datamodel prisma/schema.prisma --script`.
-- Changed by hand: "topLocationId" is added nullable, filled, guarded and only
-- then made NOT NULL (prisma/CLAUDE.md, "Adding a NOT NULL column"), and the
-- two CHECK constraints are added.

-- A new activity action. Not used in this migration (Postgres refuses a new
-- enum value in the same transaction that adds it).
ALTER TYPE "ActivityAction" ADD VALUE 'LOCATION_MOVED';

-- Phase 1: the columns. "parentId" NULL = a top location, so every existing
-- row is a top location. The warning switches are off by default (owner
-- answer N9); "notCheckedDays" is 180 days by default (Q65).
ALTER TABLE "Location" ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "topLocationId" TEXT,
ADD COLUMN     "warnExpiring" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "warnNotChecked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notCheckedDays" INTEGER NOT NULL DEFAULT 180,
ADD COLUMN     "warnLowStock" BOOLEAN NOT NULL DEFAULT false;

-- Phase 2: every existing row is a top location, so its top is itself.
UPDATE "Location" SET "topLocationId" = "id" WHERE "topLocationId" IS NULL;

-- Phase 3: the guard. The UPDATE above covers every row, so a row left
-- without a top here means a location was written between the UPDATE and
-- this line, which one migration transaction does not allow. It names the
-- count, so a failure is not a bare 23502.
DO $$
DECLARE
  missing INTEGER;
BEGIN
  SELECT count(*) INTO missing FROM "Location" WHERE "topLocationId" IS NULL;
  IF missing > 0 THEN
    RAISE EXCEPTION 'add_location_tree: % location rows have no topLocationId after the backfill', missing;
  END IF;
END $$;

-- Phase 4: NOT NULL, then the foreign keys, then the indexes.
ALTER TABLE "Location" ALTER COLUMN "topLocationId" SET NOT NULL;

-- NO ACTION, not RESTRICT: Postgres checks a NO ACTION key at the END of the
-- statement, so a one-statement delete of every location of a household
-- (deleteHouseholdData, deleteAllLocations, the /e2e/cleanup SQL, the
-- Household cascade) passes. A single DELETE of a parent that still has a
-- child fails with 23503, so a resolver must move or delete the children
-- first. A row may point to itself ("topLocationId" = "id") in one INSERT.
ALTER TABLE "Location" ADD CONSTRAINT "Location_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Location"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Location" ADD CONSTRAINT "Location_topLocationId_fkey" FOREIGN KEY ("topLocationId") REFERENCES "Location"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE INDEX "Location_parentId_idx" ON "Location"("parentId");
CREATE INDEX "Location_topLocationId_idx" ON "Location"("topLocationId");

-- Q65: "Not checked" after 1 to 365 days.
ALTER TABLE "Location" ADD CONSTRAINT "Location_notCheckedDays_check" CHECK ("notCheckedDays" BETWEEN 1 AND 365);

-- Q43: how many levels of sub-locations a top location may hold, 1 to 8,
-- default 4. Existing households read 4.
ALTER TABLE "Household" ADD COLUMN     "maxLocationDepth" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "Household" ADD CONSTRAINT "Household_maxLocationDepth_check" CHECK ("maxLocationDepth" BETWEEN 1 AND 8);

-- Q44 / Q56: each person's view choices for one location. Null = the default
-- (owner answer N5). Nullable, so no backfill.
ALTER TABLE "LocationPreference" ADD COLUMN     "includeSubLocations" BOOLEAN,
ADD COLUMN     "includeSubLocationWarnings" BOOLEAN;
