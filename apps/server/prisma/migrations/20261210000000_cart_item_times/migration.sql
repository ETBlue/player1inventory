-- Adds "CartItem"."addedAt" and "CartItem"."updatedAt": when the row was
-- made, and when it last changed. The MCP tool `get_carts` shows them, with
-- "added by" (`userId`), so an AI agent can say who put a line in the cart
-- and when. Design: docs/global/mcp/2026-12-06-mcp-shopping-design.md,
-- section 9.5 (dated note of 2026-12-07).
--
-- Both nullable, with NO default and NO backfill. NULL means "unknown": the
-- row is older than this migration. A backfill with the migration time
-- would be a false answer, and no other table holds the real time.
--
-- The server sets both columns itself on every write (`addToCart`,
-- `updateCartItem`, `bulkCreateCartItems`, `bulkUpsertCartItems`). A raw SQL
-- insert (E2E seeds, scripts/verify-migration.ts) leaves them NULL, which
-- also reads as "unknown".
--
-- Additive only: the server deployed before this migration keeps working
-- against the new table.

-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "addedAt" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3);
