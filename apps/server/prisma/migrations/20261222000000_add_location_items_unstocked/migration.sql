-- Location Items tab (design 2026-12-18, section 5; plan PR L1).
--
-- One new activity action, LOCATION_ITEMS_UNSTOCKED: one `setLocationItems`
-- call removed items from a location. (LOCATION_ITEMS_REMOVED already means
-- "Remove all items".)
--
-- Additive only: no row, column or table changes, no backfill. The SQL is the
-- output of `prisma migrate diff --from-schema-datamodel <the schema before>
-- --to-schema-datamodel prisma/schema.prisma --script`, plus these comments.

-- AlterEnum
ALTER TYPE "ActivityAction" ADD VALUE 'LOCATION_ITEMS_UNSTOCKED';
