-- The vendor's categories (vendor categories design 2026-12-19, 5.1; plan PR
-- VC1a, task VC1a.2): a list of built-in keys (VENDOR_CATEGORIES in
-- packages/types/src/vendorCategories.ts), stored in the built-in order with
-- no repeats. Only vendorCategoriesForWrite (src/lib/vendorCategories.ts)
-- writes it.
--
-- Additive only: one NOT NULL column with a DEFAULT of the empty list, so
-- every existing vendor reads '{}' and no backfill or guard is needed (the
-- DEFAULT fills the existing rows in the same statement).
--
-- The SQL is the output of `prisma migrate diff --from-schema-datamodel <the
-- schema before> --to-schema-datamodel prisma/schema.prisma --script`, plus
-- NOT NULL (the plan asks for it: Prisma writes a list column as nullable,
-- but a NULL list would answer null on the non-null GraphQL field
-- `Vendor.categories`), plus these comments.

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "categories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
