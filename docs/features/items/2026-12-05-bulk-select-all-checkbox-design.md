# Bulk select-all checkbox and icon top bars — design

Date: 2026-12-05. Status: built on `feature/bulk-select-all-checkbox`, not merged (see *As built*).
Branch from `develop` at `b9bba935`.
Brainstorming log (the request, owner answers A1 and A2, decisions D1 to D10, choices C1 to C4):
[`2026-12-05-brainstorming-bulk-select-all-checkbox.md`](2026-12-05-brainstorming-bulk-select-all-checkbox.md).

Earlier work on the same problem (newest first):

- 2026-12-05 Bulk edit polish — [`2026-12-05-bulk-edit-polish-design.md`](2026-12-05-bulk-edit-polish-design.md)
  (`ListHeaderRows`, the Select mode bar in row 1, Esc, BP1 to BP20).
- 2026-12-05 Bulk edit items — [`2026-12-05-bulk-edit-items-design.md`](2026-12-05-bulk-edit-items-design.md)
  (Select mode, "Select all shown", B6).

## 1. Goals

| As a | I want | So that I can |
|---|---|---|
| a person who may change stock here | one checkbox at the top of the list that selects or clears every shown item | pick or unpick a whole filtered list with one tap, and see at once if all, some or none are picked |
| a person on a phone | the top bar actions as icons | see the title and the count without the buttons pushing them off the bar |
| a screen reader user | every icon button to keep its name, and the checkbox to say "mixed" | hear the same actions and states as a sighted person |
| app maintainer | the icon top bar rule in the design guide | review a new top bar against a written rule |

## 2. The select-all checkbox

| Rule | What |
|---|---|
| where | its own row, `ListHeaderRows`' new `selectAll` slot, under row 2 and above the 1px line. So it is outside the scroll area and stays on screen (owner answer A1) |
| when | only in Select mode. Outside Select mode the slot is empty |
| shown set | the same ids the old button used: the main rows and the "Inactive here" rows, after search and filters. Never the search tail |
| state | all shown ids picked: checked. None picked: unchecked. Some: `indeterminate` (`aria-checked="mixed"`) |
| click | unchecked or mixed: add every shown id. Checked: remove every shown id. Picks that are not shown stay in both cases (owner answer O3 of bulk edit items) |
| no shown items | unchecked and disabled (choice C2) |
| label | `pantry.bulkEdit.selectAllShown`, "Select all shown" / 選取所有顯示的品項 (choice C1). The visible label is a `<label for>`, so a tap on the text toggles too |
| alignment | `px-4` and a `gap-6` row: the checkbox's left edge is 16 px from the list edge, the same as the `ItemCard` checkbox (card `ml-10`, content `pl-4`, checkbox `-ml-10`), and the label starts where the card text starts (56 px) |
| the 200 limit | unchanged: the checkbox can pick more than 200, and Edit is then off with the `tooManyPicked` note |
| one implementation | `SelectAllCheckbox` (`components/pantry/SelectAllCheckbox/`) draws the row; `usePantryBulkEdit().selectAllProps(shownIds)` gives its props; `useSelectMode` gains `deselectShown(ids)`. Each of the four lists passes one line |

The `Checkbox` primitive (`components/ui/checkbox.tsx`) learns the third state: it shows a `Minus`
icon and the filled style when `checked="indeterminate"`.

## 3. Icon top bars on a phone

**The rule:** on a phone, an action button in a top bar shows only its icon, with an accessible
name. From `lg` (1024 px) up it shows the icon and the text. The pattern is the cart page's
(decision D1). A top bar is row 1 of a page (or the Select mode bar that replaces it), the
`Toolbar` of a list page, and `LayoutInnerPages`' bar. Not dialogs, not row 2 list controls.

### Bars changed

| Bar | Buttons | Icon |
|---|---|---|
| Select mode bar (`SelectModeBar`) | Cancel, Edit | `X`, `Pencil` |
| Cooking (`routes/cooking.tsx`) | Cancel, Done | `X`, `Check` |
| Settings › Members | Invite | `UserPlus` |
| Settings › Recipes | New Recipe | `Plus` |
| Settings › Vendors | New Vendor | `Plus` |
| Settings › Tags | New Tag Type | `Plus` |
| Item page top bar (`ItemForm` `submitSlot`, `TopBarSaveButton`) | Save | `Check` (C4) |
| Onboarding › template items and template vendors | Clear selection | `X` |

### Bars checked and left

| Bar | Why it is left |
|---|---|
| cart page (`routes/shopping/$vendorId.tsx`) | already follows the rule (it is the model) |
| Pantry list, shelf / vendor / recipe views, the three group views | Add, Back and the settings links already follow it |
| Settings › General, Activity, `/settings` | Back only, already an icon |
| Settings › Locations, Shelves, a location page | Add, Back, Rename already follow it |
| tag / vendor / recipe / shelf detail pages (`LayoutInnerPages`) | Back follows it; the tab links are icons with names; the shelf type is a badge, not a button |
| item page gear link | already an icon |
| Shopping list (`routes/shopping/index.tsx`) | the sort menu shows the chosen sort; it is a value, not an action |
| `ItemListToolbar`, `CookingControlBar`, onboarding "Select all" | row 2 list controls, not a top bar; the first two already follow the rule |
| the Select mode count | text, not a button |

## 4. Design guide

- `patterns/list-toolbars.mdx`: the select-all row, and the Select mode bar without "Select all shown".
- `components/button.mdx`: *Top bar actions on a phone*, the rule and the code, linked from
  `patterns/list-toolbars.mdx`.

## As built

Built 2026-12-05. No server change, no migration.

| Part | As built |
|---|---|
| section 2 | as designed. `selectAllState` lives in `hooks/useSelectMode.ts` (not in the component), so the hook does not import a component. `useSelectMode` gains `deselectShown`; `usePantryBulkEdit` gains `selectAllProps(shownIds)` |
| the `Checkbox` primitive | it drew NOTHING for `checked="indeterminate"` before this branch: the `Indeterminate` story looked the same as `Unchecked`. It now shows a `Minus` icon with the filled style (`components/ui/checkbox.tsx`) |
| section 3 | as designed, the inline cart pattern (choice C3). Save on the item page (both the `ItemForm` slot and `TopBarSaveButton`) uses `Check`. The onboarding button is named "Clear" (`onboarding.*.clearSelection`), not "Clear selection" |
| tests | `expectTopBarIconButton` (`apps/web/src/test/topBarButton.ts`) checks each changed button in a unit or story test. E2E: 3 new tests in `bulk-edit-items.spec.ts` and 1 in `cooking.spec.ts`; see `e2e/CLAUDE.md` |

Known gaps:

- The onboarding Clear and the settings list buttons have no phone-width E2E check; their
  unit and story tests check the classes only (jsdom has no CSS).
- The 22 older call sites of the same pattern are not moved to a shared component (choice C3).
