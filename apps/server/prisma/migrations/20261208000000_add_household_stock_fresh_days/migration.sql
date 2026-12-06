-- Adds "Household"."stockFreshDays": how many days a stock status stays
-- fresh. A stock row whose "lastCheckedAt" is older shows a label in the
-- pantry, and the MCP tools report it as stale.
-- Design: docs/global/mcp/2026-12-06-mcp-shopping-design.md, M5 and section 7.
-- Plan: docs/global/mcp/2026-12-06-mcp-shopping-plan.md, PR 1c, task 1c.3.
--
-- NOT NULL with DEFAULT 1, in one statement: the "NOT NULL column WITH a
-- constant default" case of apps/server/prisma/CLAUDE.md. Postgres fills
-- every existing household with 1 while it adds the column, so this needs no
-- backfill UPDATE and no RAISE EXCEPTION guard: no row can be left NULL. The
-- range 1 to 365 is checked by the `setStockFreshDays` resolver, not by the
-- database. It is additive only, so the server deployed before this
-- migration keeps working against the new table.

-- AlterTable
ALTER TABLE "Household" ADD COLUMN     "stockFreshDays" INTEGER NOT NULL DEFAULT 1;
