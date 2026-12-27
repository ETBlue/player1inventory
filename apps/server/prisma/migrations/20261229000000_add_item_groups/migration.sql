-- Interchangeable groups (可互替群組; design
-- docs/features/items/2026-12-26-interchangeable-groups-design.md, 2.1; plan
-- PR G1a, decision P3: ONE migration with all four tables).
--
-- Items that can replace each other share one target per location. This
-- migration adds four new, empty tables:
--   1. "ItemGroup": a household catalog row (names, description, unit);
--   2. "ItemGroupMember": an item in a group with its "counts as" number.
--      The unique "itemId" keeps an item in at most one group (Q4);
--   3. "ItemGroupStock": the group's target, refill level and "Active at"
--      at one location (unique "groupId", "locationId");
--   4. "RecipeGroupLine": a recipe line that names a group (Q8; written from
--      plan PR G1b on).
-- Every foreign key is ON DELETE CASCADE: a deleted household, group, item,
-- location or recipe takes its rows.
--
-- Additive only: no existing row or column changes, no backfill. The CREATE
-- statements are the output of `prisma migrate diff --from-schema-datamodel
-- <the schema before> --to-schema-datamodel prisma/schema.prisma --script`
-- (no database). The four CHECK constraints at the end are written by hand:
-- Prisma has no syntax for a CHECK and does not read one, so `migrate diff`
-- never shows them, and schema.prisma names them in comments only.

-- CreateTable
CREATE TABLE "ItemGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "names" JSONB NOT NULL DEFAULT '{}',
    "description" TEXT,
    "unit" TEXT,
    "unitNames" JSONB NOT NULL DEFAULT '{}',
    "householdId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItemGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemGroupMember" (
    "groupId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "countsAs" DOUBLE PRECISION NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItemGroupMember_pkey" PRIMARY KEY ("groupId","itemId")
);

-- CreateTable
CREATE TABLE "ItemGroupStock" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "targetQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "refillThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItemGroupStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeGroupLine" (
    "recipeId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "defaultAmount" DOUBLE PRECISION NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RecipeGroupLine_pkey" PRIMARY KEY ("recipeId","groupId")
);

-- CreateIndex
CREATE INDEX "ItemGroup_householdId_name_idx" ON "ItemGroup"("householdId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ItemGroupMember_itemId_key" ON "ItemGroupMember"("itemId");

-- CreateIndex
CREATE INDEX "ItemGroupStock_locationId_idx" ON "ItemGroupStock"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "ItemGroupStock_groupId_locationId_key" ON "ItemGroupStock"("groupId", "locationId");

-- CreateIndex
CREATE INDEX "RecipeGroupLine_groupId_idx" ON "RecipeGroupLine"("groupId");

-- AddForeignKey
ALTER TABLE "ItemGroup" ADD CONSTRAINT "ItemGroup_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemGroupMember" ADD CONSTRAINT "ItemGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ItemGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemGroupMember" ADD CONSTRAINT "ItemGroupMember_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemGroupStock" ADD CONSTRAINT "ItemGroupStock_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ItemGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemGroupStock" ADD CONSTRAINT "ItemGroupStock_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeGroupLine" ADD CONSTRAINT "RecipeGroupLine_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeGroupLine" ADD CONSTRAINT "RecipeGroupLine_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ItemGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written CHECKs (plan G1a.1). A member always counts as something; a
-- target and a refill level are never negative; a recipe group line always
-- asks for some amount. The resolvers refuse these values first, with a
-- reason code; the CHECKs keep a bad write out even if a writer forgets.
ALTER TABLE "ItemGroupMember" ADD CONSTRAINT "ItemGroupMember_countsAs_positive" CHECK ("countsAs" > 0);
ALTER TABLE "ItemGroupStock" ADD CONSTRAINT "ItemGroupStock_targetQuantity_not_negative" CHECK ("targetQuantity" >= 0);
ALTER TABLE "ItemGroupStock" ADD CONSTRAINT "ItemGroupStock_refillThreshold_not_negative" CHECK ("refillThreshold" >= 0);
ALTER TABLE "RecipeGroupLine" ADD CONSTRAINT "RecipeGroupLine_defaultAmount_positive" CHECK ("defaultAmount" > 0);
