# Bug: Save looks done before the save has started (tag, vendor, recipe Info tabs)

Date: 2026-12-07. Branch: `fix/recipe-rename-enter`.

## Bug description

The release gate for develop `0a2150ab` failed one E2E test in the `local` project:
`e2e/tests/settings/recipes.spec.ts` › *user can edit recipe name on Info tab*.

The test renames the recipe to "Waffles Qx", presses Enter, waits until Save is off and
not spinning (`expectSaveDone()`), and loads the page again. The page showed "Waffles",
the name from the save before. So the Enter save was not stored, but the test thought it
was done. The same test passed in `cloud`.

## Root cause

*TBD* (being checked with evidence).

## Fix applied

*TBD*

## Test added

*TBD*

## PR / commit

*TBD*
