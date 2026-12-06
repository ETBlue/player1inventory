-- Adds "ItemStock"."lastCheckedAt": when a person or an event last stated
-- this row's on-hand amount (a manual save with a quantity, a bulk amount
-- write, a checkout, a cook, or "Mark as checked").
-- Design: docs/global/mcp/2026-12-06-mcp-shopping-design.md, sections 5.1
-- and 5.3, rules M1, M3 and M4.
--
-- Nullable: NULL means "never checked" (M3). It is a real answer, not a
-- missing value, so there is no default and no RAISE EXCEPTION guard: there
-- is nothing to count.
--
-- The UPDATE is the named exception "a nullable column that carries real
-- history" of apps/server/prisma/CLAUDE.md (precedent: "Location"."dataUpdatedAt"
-- in add_location_preferences). The history already exists: the newest
-- inventory log of the SAME item at the SAME location (M4). Without the
-- backfill every row would read "Not checked yet" after the deploy. A row
-- with no log keeps NULL.
--
-- Both join keys matter. A log of the same item at ANOTHER location says
-- nothing about this row's amount, so it must not count.
--
-- Additive only: the server deployed before this migration keeps working
-- against the new table. The index "InventoryLog"(itemId, locationId,
-- occurredAt DESC) serves the GROUP BY.

-- AlterTable
ALTER TABLE "ItemStock" ADD COLUMN "lastCheckedAt" TIMESTAMP(3);

-- Backfill: the newest log of the same item at the same location.
UPDATE "ItemStock" s
SET "lastCheckedAt" = l."newest"
FROM (
  SELECT "itemId", "locationId", MAX("occurredAt") AS "newest"
  FROM "InventoryLog"
  GROUP BY "itemId", "locationId"
) l
WHERE s."itemId" = l."itemId" AND s."locationId" = l."locationId";
