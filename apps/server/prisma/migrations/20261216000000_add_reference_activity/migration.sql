-- Three new activity actions for nutrients and effects (catalog templates
-- plan, PR N1c; design
-- docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
-- sections 10.2.3 and 10.6).
--
--   REFERENCE_OVERRIDDEN  a household version of a built-in row was made or edited
--   REFERENCE_RESTORED    a household version was deleted (the built-in value is back)
--   NUTRIENTS_CONVERTED   composition tags became nutrients (written from PR N1c-2 on)
--
-- Only ADD VALUE: no row changes. Postgres 12 and later allow ADD VALUE in a
-- transaction; a new value may not be USED in the same transaction, and this
-- migration does not use it.
ALTER TYPE "ActivityAction" ADD VALUE 'REFERENCE_OVERRIDDEN';
ALTER TYPE "ActivityAction" ADD VALUE 'REFERENCE_RESTORED';
ALTER TYPE "ActivityAction" ADD VALUE 'NUTRIENTS_CONVERTED';
