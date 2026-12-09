# Bug: 7 E2E failures block release 2

Date: 2026-12-10. Branch: `fix/release2-e2e`.

`pnpm gate --base origin/main` for release 2 (PR #585, `develop` → `main`, at `c5dd455b`)
failed in `test:e2e:all`. The same 7 tests failed in `local` and in `cloud`. `cloud-neon`
and `pwa` passed.

Both groups are out-of-date TESTS. The app is right in both. No app code changes.

## Group 1: two "Add item" buttons on an empty Pantry (3 tests)

### Bug description

| Test | Line of the failure |
|---|---|
| `item-stock-pager.spec.ts:444` › user can re-add an item removed from its last location | 474 |
| `location-switcher.spec.ts:215` | 204 (`createItemHere`) |
| `location-switcher.spec.ts:279` | 204 (`createItemHere`) |

Error: `strict mode violation: getByRole('button', { name: 'Add item' }) resolved to 2
elements`.

### Root cause

PR #584 renamed the empty Pantry's button from "Create item" to "Add item"
(`docs/global/bugs/2026-12-09-bug-cooking-ime-and-create-item-names.md`). So an empty
Pantry now has two buttons named "Add item": the row 1 button and the empty-state button.
Both open the same empty Add Item dialog, so the same name is right (one name, one action).
#584 changed `PantryPage.clickAddItem` to take `.first()`, but three specs used a raw
`getByRole('button', { name: 'Add item' })` that meets an empty Pantry:

| File | Line | Empty Pantry? |
|---|---|---|
| `item-stock-pager.spec.ts` | 474 | yes: Milk was just removed from its last location |
| `location-switcher.spec.ts` | 204 (`createItemHere`) | yes, when the active location has no stock |
| `location-switcher.spec.ts` | 253 | yes: "Your pantry is empty" is checked just before |
| `location-switcher.spec.ts` | 305 | no (Oats is on screen), but it is the same call |

`bulk-edit-items.spec.ts` lines 802, 818 and 1084 use the same raw locator, but each test
seeds items first, so the Pantry is never empty there. They are left as they are: they read
the row 1 button on purpose (its row and its box).

### Fix applied

The four raw locators in `item-stock-pager.spec.ts` and `location-switcher.spec.ts` now call
`new PantryPage(page).clickAddItem()`, which takes the row 1 button (`.first()`). Line 305
was not failing, but uses the same call, so it changed too. The app UI is unchanged.
`e2e/CLAUDE.md` has a new section, *An empty Pantry has two "Add item" buttons*.

Is two buttons with one name on one page acceptable? Yes, here. Both do the same thing
(open the same empty Add Item dialog), so a screen reader user who picks either one gets
what the name promises. WCAG 2.4.4 and 4.1.2 ask that a name tells the purpose, not that
names are unique. This was the owner's goal in #584: one button name means one action.

### Test added

None new. The three failing tests are the guard: they failed in the gate with the old
locator, and pass with the new one.

## Group 2: the gear is no longer next after Done in the Tab order (4 tests)

### Bug description

| Test | Width |
|---|---|
| `settings-link-back.spec.ts:642` › the gear last, after Cancel and Done, on the cart and on Cooking | 320 and 390 |
| `settings-link-back.spec.ts:670` › the gear last on the Shopping list | 320 and 390 |

Error: `expect(locator).toBeFocused()` failed, `Received: inactive`, at line 636. The
helper `expectGearLast` focuses the control before the gear (Done, or the sort direction
button), presses Tab once, and expects the gear to have focus.

### Root cause

PR #570 (notes plan PR 7, merge `a79faa8c`, commit `8b451242`) put the **Notes** button
(`notes.button` from `useNotesPanel`) in the top bar of Shopping, the cart page and
Cooking, right BEFORE the settings gear. That is on purpose:
`apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and Cooking*, says "before
the settings link" for each of these pages. So the order is now Done → Notes → gear (cart,
Cooking) and sort direction → Notes → gear (Shopping). The gear is still the LAST control,
which is the owner's rule of 2026-12-06. The test was written on 2026-12-06, before the
Notes button, and asked for "the control just before the gear", so it failed.

The tests were not run by #570 or later PRs into `develop`: a PR into `develop` runs only
the spec files of the areas it touched, and `settings-link-back.spec.ts` was not picked.

The app is right. This is not an a11y regression: the visual order and the Tab order
match (Notes sits between Done and the gear on screen too), and the gear is last.

### Fix applied

`expectGearLast(page, controls)` in `settings-link-back.spec.ts` now takes the last
controls of the bar in order, gear last: `[Done, Notes, gear]` on the cart and Cooking,
`[sort direction, Notes, gear]` on the Shopping list, `[Save, gear]` on the item tabs (no
Notes button there). For each step it checks: both controls fully on screen, on the gear's
line, the next one right of the one before it, and Tab moves from one to the next. The
Notes button is found with `NotesPanel.button()` (`/^Notes(, new)?$/`), which does not
match a Cooking recipe card's "Notes for {name}" button.

### Test added

The same 6 top-bar tests, now with Notes in the expected order. Mutation check: in
`routes/shopping/index.tsx`, `{notes.button}` moved after the gear link. Both Shopping
list tests went red: `Expected: >= 307, Received: 236` (320 px) and
`Expected: >= 377, Received: 306` (390 px). Restored from a copy; green again.

## PR / commit

Branch `fix/release2-e2e`: `54137e3d` (group 1), `51c2a5ca` (group 2). PR: see the branch.
