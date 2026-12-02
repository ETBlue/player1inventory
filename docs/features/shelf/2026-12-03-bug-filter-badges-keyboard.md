# Bug: the shelf Filters tab badges cannot be used with the keyboard

## Bug description

Page: Settings › Shelves › a filter shelf › **Filters** tab
(`apps/web/src/routes/settings/household/shelves/$shelfId/filters.tsx`).

The tag, vendor and recipe badges turn a filter on or off when clicked. A keyboard user
cannot do the same:

- Tab never reaches a badge.
- Enter and Space do nothing on a badge.

A mouse or touch user is not affected. The Consumable radio group on the same tab works
with the keyboard.

It was found in the review of shelf consumable task B.5 and recorded as a known gap in
`docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`. It is older than that
work.

## Root cause

Each badge is a `<Badge>` (a `<div>`) with `role="button"`, `aria-pressed` and
`aria-disabled`, and an `onClick`. So a screen reader announces a toggle button. But the
`<div>` has no `tabIndex`, so it is not in the Tab order, and no `onKeyDown`, so Enter and
Space do nothing. A real `<button>` gets both from the browser; a `<div>` with
`role="button"` gets neither.

The item page's Tags, Vendors and Recipes tabs had the same defect and were fixed on
2026-11-28 (owner answer 8A of the item relations Save) with `tabIndex={0}` and
`pressOnEnterOrSpace` (`apps/web/src/lib/pressKeys.ts`). The shelf Filters tab was not
part of that work.

## Fix applied

`filters.tsx` now uses the item page's pattern on all three badge lists:

| Who | `tabIndex` | Enter or Space |
|---|---|---|
| owner or manager | `0`, also while a save runs and while the badge is `aria-disabled` | presses the badge (`pressOnEnterOrSpace`) |
| household member | none: not in the Tab order | nothing |

- **The badge stays in the Tab order while a save runs.** The badges are
  `aria-disabled` while `updateShelf.isPending`. If `tabIndex` followed that state, a
  browser would move the focus away from the badge just pressed, and the next key press
  would go nowhere. So `tabIndex` follows the ROLE (`canEditCatalog`), and the existing
  checks in `updateFilterConfig` and `toggleRecipe` stop a press while a save runs or on a
  Not consumable shelf's recipe.
- **A blocked recipe badge stays in the Tab order too.** It names the note "Recipes hold
  consumable items only." in `aria-describedby`, so a keyboard user can hear why it is off.
- **A member's badges are not in the Tab order**, the same as on the item page. They keep
  `aria-disabled` and `aria-pressed`, so a screen reader still reads what is selected, and
  the page's read-only note says why.
- **No change to the look.** The badge is still a `Badge` `<div>`. A focused badge gets
  the app's focus ring (`:focus-visible` in `design-tokens/theme.css`), the same as the
  item page's badges.

Why not a real `<button>`: the item page fixed the same defect on 2026-11-28 with
`tabIndex` and `pressOnEnterOrSpace`, and the design guide has no toggle chip component.
One pattern for both pages is easier to keep right. A `<button>` inside `Badge` would also
need new styles to reset the button's own look.

## Test added

`apps/web/src/routes/settings/household/shelves/$shelfId/filters.test.tsx`, describe
*Shelf Detail - Filters Tab keyboard*, 4 tests:

| Test | What it proves |
|---|---|
| user can turn on tag, vendor and recipe filters with the keyboard only | Tab reaches each badge; Enter (tag, recipe) and Space (vendor) write the filter |
| user can turn a tag filter off and on again without moving the focus | while a held save runs the badge keeps `tabindex="0"`; after it, the focus is still on the badge and Space presses it again |
| user cannot add a recipe filter with the keyboard on a Not consumable shelf | the badge is in the Tab order, and Enter writes nothing |
| household member cannot reach or press a filter badge | every badge is `aria-disabled` with no `tabindex`; Enter writes nothing |

`e2e/tests/shelf-filter-consumable.spec.ts`, *user can turn a recipe filter on and off with
the keyboard only* (runs in `local` and `cloud`): Tab from the start of the page to the
Breakfast badge, Enter stores the recipe filter, the badge is still focused in a real
browser, Space removes it. Each write is read back from the backend.

Mutation checks (each went red, then the file was restored from a copy):

| Mutation in `filters.tsx` | Red |
|---|---|
| `badgeTabIndex = undefined` | 3 unit tests: `expect(element).toHaveFocus()` in `tabTo` |
| no key handler (`badgeKeys` returns `undefined`) | 2 unit tests: `expected {} to deeply equal { Object (tagIds) }`; and the E2E test in `local`: the stored `recipeIds` stayed `[]` |
| `badgeTabIndex = canEdit ? 0 : undefined` (leave the Tab order while saving) | 1 unit test: `expect(element).toHaveAttribute("tabindex", "0")` |
| `badgeTabIndex = 0` (a member's badges in the Tab order) | 1 unit test: `expect(element).not.toHaveAttribute("tabindex")` |
| `toggleRecipe`'s Not consumable guard removed | 2 unit tests, the keyboard one included |

## PR / commit

Fix and tests: `00202212` on `fix/shelf-filter-badges-keyboard`. PR: not opened yet.
