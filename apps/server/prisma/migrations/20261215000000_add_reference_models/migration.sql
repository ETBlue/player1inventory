-- Household models for nutrients and effects (catalog templates plan, PR
-- N1b, task N1b.1). See
-- docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
-- sections 10.2, 10.5 and 10.6, and the plan beside it.
--
-- What it does:
--   1. three enums: "ReferenceKind", "EffectDirection", "NutrientLevel";
--   2. five new, empty tables: "ReferenceOverride", "Nutrient", "Effect",
--      "NutrientEffect" (all four belong to a household) and "ItemNutrient"
--      (belongs to an item);
--   3. four CHECK constraints, added by hand at the end (Prisma has no syntax
--      for a CHECK).
--
-- No backfill and no guard: every table is new and empty, and no existing
-- column changes. Built-in nutrients and effects are NOT in the database:
-- they are code (packages/types/src/reference/), and a row here points to one
-- by its key.
--
-- WHY NO "NULLS NOT DISTINCT"
--
-- The design (9.1, 10.5) asked for one unique index with NULLS NOT DISTINCT
-- on ("householdId", "nutrientKey", "nutrientId", "effectKey", "effectId"),
-- and on ("itemId", "nutrientKey", "nutrientId"). Neon runs Postgres 17.12
-- (e2e/CLAUDE.md, "It must match Neon"), so it would work. But Prisma 6 has
-- no syntax for it, so "schema.prisma" would not say what the database does.
-- The same rule, with plain unique indexes:
--
--   - The CHECKs below say each end is EXACTLY one of a key or an id.
--   - So a "NutrientEffect" row has one of four shapes (key-key, key-id,
--     id-key, id-id), and an "ItemNutrient" row one of two.
--   - There is one unique index per shape. Its two end columns are both set
--     only for rows of that shape. A row of another shape has a NULL in it,
--     and Postgres treats a NULL as distinct, so the index ignores that row.
--
-- The CREATE statements below are the output of `prisma migrate diff
-- --from-schema-datamodel <the schema before> --to-schema-datamodel
-- prisma/schema.prisma --script` (no database needed), unchanged. The CHECKs
-- and these comments are added by hand.

-- CreateEnum
CREATE TYPE "ReferenceKind" AS ENUM ('nutrient', 'effect', 'nutrientEffect');

-- CreateEnum
CREATE TYPE "EffectDirection" AS ENUM ('lowers', 'raises');

-- CreateEnum
CREATE TYPE "NutrientLevel" AS ENUM ('contains', 'high', 'declined');

-- CreateTable
CREATE TABLE "ReferenceOverride" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "kind" "ReferenceKind" NOT NULL,
    "key" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "baseRev" INTEGER NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferenceOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Nutrient" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "names" JSONB NOT NULL DEFAULT '{}',
    "description" TEXT,
    "parentKey" TEXT,
    "parentId" TEXT,
    "standardIds" JSONB NOT NULL DEFAULT '{}',
    "limits" JSONB NOT NULL DEFAULT '{}',
    "links" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Nutrient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Effect" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "names" JSONB NOT NULL DEFAULT '{}',
    "description" TEXT,
    "links" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Effect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NutrientEffect" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "nutrientKey" TEXT,
    "nutrientId" TEXT,
    "effectKey" TEXT,
    "effectId" TEXT,
    "direction" "EffectDirection" NOT NULL,
    "links" JSONB NOT NULL DEFAULT '[]',
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NutrientEffect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemNutrient" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "nutrientKey" TEXT,
    "nutrientId" TEXT,
    "level" "NutrientLevel" NOT NULL DEFAULT 'contains',
    "amount" DOUBLE PRECISION,
    "unit" TEXT,
    "basis" TEXT,
    "links" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "ItemNutrient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceOverride_householdId_kind_key_key" ON "ReferenceOverride"("householdId", "kind", "key");

-- CreateIndex
CREATE INDEX "Nutrient_householdId_idx" ON "Nutrient"("householdId");

-- CreateIndex
CREATE INDEX "Nutrient_parentId_idx" ON "Nutrient"("parentId");

-- CreateIndex
CREATE INDEX "Effect_householdId_idx" ON "Effect"("householdId");

-- CreateIndex
CREATE INDEX "NutrientEffect_nutrientId_idx" ON "NutrientEffect"("nutrientId");

-- CreateIndex
CREATE INDEX "NutrientEffect_effectId_idx" ON "NutrientEffect"("effectId");

-- CreateIndex
CREATE UNIQUE INDEX "NutrientEffect_householdId_nutrientKey_effectKey_key" ON "NutrientEffect"("householdId", "nutrientKey", "effectKey");

-- CreateIndex
CREATE UNIQUE INDEX "NutrientEffect_householdId_nutrientKey_effectId_key" ON "NutrientEffect"("householdId", "nutrientKey", "effectId");

-- CreateIndex
CREATE UNIQUE INDEX "NutrientEffect_householdId_nutrientId_effectKey_key" ON "NutrientEffect"("householdId", "nutrientId", "effectKey");

-- CreateIndex
CREATE UNIQUE INDEX "NutrientEffect_householdId_nutrientId_effectId_key" ON "NutrientEffect"("householdId", "nutrientId", "effectId");

-- CreateIndex
CREATE INDEX "ItemNutrient_nutrientKey_idx" ON "ItemNutrient"("nutrientKey");

-- CreateIndex
CREATE INDEX "ItemNutrient_nutrientId_idx" ON "ItemNutrient"("nutrientId");

-- CreateIndex
CREATE UNIQUE INDEX "ItemNutrient_itemId_nutrientKey_key" ON "ItemNutrient"("itemId", "nutrientKey");

-- CreateIndex
CREATE UNIQUE INDEX "ItemNutrient_itemId_nutrientId_key" ON "ItemNutrient"("itemId", "nutrientId");

-- AddForeignKey
ALTER TABLE "ReferenceOverride" ADD CONSTRAINT "ReferenceOverride_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Nutrient" ADD CONSTRAINT "Nutrient_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Nutrient" ADD CONSTRAINT "Nutrient_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Nutrient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Effect" ADD CONSTRAINT "Effect_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NutrientEffect" ADD CONSTRAINT "NutrientEffect_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NutrientEffect" ADD CONSTRAINT "NutrientEffect_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NutrientEffect" ADD CONSTRAINT "NutrientEffect_effectId_fkey" FOREIGN KEY ("effectId") REFERENCES "Effect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemNutrient" ADD CONSTRAINT "ItemNutrient_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemNutrient" ADD CONSTRAINT "ItemNutrient_nutrientId_fkey" FOREIGN KEY ("nutrientId") REFERENCES "Nutrient"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── The CHECK constraints (by hand) ──
--
-- An own nutrient's parent is a built-in key OR an own id, or none; never
-- both (design 10.5).
ALTER TABLE "Nutrient" ADD CONSTRAINT "Nutrient_one_parent"
  CHECK ("parentKey" IS NULL OR "parentId" IS NULL);

-- Each end of an own link is EXACTLY one of a built-in key and an own id.
-- `num_nonnulls` counts the arguments that are not NULL.
ALTER TABLE "NutrientEffect" ADD CONSTRAINT "NutrientEffect_one_nutrient"
  CHECK (num_nonnulls("nutrientKey", "nutrientId") = 1);
ALTER TABLE "NutrientEffect" ADD CONSTRAINT "NutrientEffect_one_effect"
  CHECK (num_nonnulls("effectKey", "effectId") = 1);

-- An item's nutrient is EXACTLY one of a built-in key and an own id.
ALTER TABLE "ItemNutrient" ADD CONSTRAINT "ItemNutrient_one_nutrient"
  CHECK (num_nonnulls("nutrientKey", "nutrientId") = 1);
