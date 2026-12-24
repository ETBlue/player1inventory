-- The good direction of an own effect (owner decision 2026-12-25): the
-- direction that is good for health, `lowers` or `raises`. The effect filter
-- colours an effect as healthy or unhealthy by it.
--
-- Additive only: one NULLABLE column on "Effect", no backfill. An existing
-- own effect has no good direction (NULL) until a manager chooses one. The
-- built-in effects have it in code (packages/types/src/reference/effects.ts),
-- and a household version of a built-in effect keeps it in the JSON
-- "ReferenceOverride"."data", so neither needs a column. The enum
-- "EffectDirection" was created by 20261215000000_add_reference_models.
--
-- The SQL is the output of `prisma migrate diff --from-schema-datamodel <the
-- schema before> --to-schema-datamodel prisma/schema.prisma --script`, plus
-- these comments.

-- AlterTable
ALTER TABLE "Effect" ADD COLUMN     "goodDirection" "EffectDirection";
