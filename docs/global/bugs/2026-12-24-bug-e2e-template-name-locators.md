# Bug: E2E option locators match new template items (2026-12-24)

## Symptom

The release gate on `develop` (`34db33ac7`) failed one test in `local` and `cloud`:
`e2e/tests/location-switcher.spec.ts`, "an item already stocked in the active location is shown
disabled in the Add combobox".

The error was a strict mode violation. `dialog.getByRole('option', { name: /oat milk/i })` matched
3 options: "Oat Milk", "Goat Milk · 羊奶" and "Oat Milk (Unsweetened) · 燕麥奶（無加糖）".

## Cause

The app is correct. The test was too loose.

- The Add Item list shows the household's items and, below them, built-in template items whose
  names contain the typed text.
- The template batches added 燕麥奶（無加糖） (#701) and 羊奶. Both English names contain "oat milk"
  (case ignored), so the regex found them too.
- The same thing happened before with "Plain Yogurt" (#643).

## Fix

- Both options in the test are now found by their exact accessible name:
  `'Oat Milk'` and `` `Oats Already at ${home}` `` (a stocked row's name ends with its
  "Already at <location>" label).
- The test still proves the same thing: the item stocked at the active location is disabled, and
  the item stocked only at the other location is not.
- `e2e/CLAUDE.md` now says: in a list with template rows, match an option by its exact name.

## Other locators checked

All `getByRole('option', …)` locators and all regex `name:` locators in `e2e/` were read. No other
one can match a template row:

- `item-management.spec.ts` (`/Milk/` in Add Item): the typed text is an exact match, so the
  dialog shows no Create row and no template rows.
- `mcp-suggestions.spec.ts` (`/牛奶/`, `/鮮奶/`): the name field lists the proposals for that
  one item, not a search of the template.
- The others match pages or menus that never list template items (recipe cards, shelf badges, the
  unit filter menu, the entity switcher).
