# Brainstorming: bulk select-all checkbox and icon top bars

Date: 2026-12-05. Branch: `feature/bulk-select-all-checkbox`, from `develop` at `b9bba935`.
Design: [`2026-12-05-bulk-select-all-checkbox-design.md`](2026-12-05-bulk-select-all-checkbox-design.md).

## The request (owner, 2026-12-05, verbatim)

> UI improvement for bulk edit
> * move "select all" button to the top of the list. turn it into a checkbox allowing user to
>   select all visible or deselect all visible. when all visible items are selected, the
>   checkbox is checked. when none visible are selected, the checkbox is unchecked. when some
>   are selected, the checkbox is in an intermediate state
> * for mobile, use icon button for actions (cancel / edit / save / add / config...) in all top
>   bars, like how shopping cart page does. add the rule to design guide. apply the rule to
>   cooking page top bar and the item list select mode top bar

## Questions and owner answers

| # | Question | Answer |
|---|---|---|
| A1 | Does the select-all row scroll away with the list? | No. It **stays on screen**: it sits under row 2 of the list header, not inside the scroll area. Only in Select mode |
| A2 | Only the cooking bar and the Select mode bar, or every top bar? | **Check ALL top bars**: the cooking bar, the Select mode bar, and any other top bar that shows text-only action buttons on a phone (Settings pages, item pages, `LayoutInnerPages`' `toolbarEnd`). Dialogs are not top bars. List each bar changed and each bar left, with the reason |

## Decisions given in the brief (the main session decided these)

| # | Decision |
|---|---|
| D1 | Use the cart page pattern: `size="icon"`, `className="lg:w-auto lg:px-3"`, `icon={…}`, `aria-label={label}`, `<span className="hidden lg:inline">{label}</span>`. Below `lg` (1024 px) icon only; from `lg` up icon and text. Every icon button keeps its accessible name |
| D2 | Icons: Cancel `X`, Edit `Pencil`, Save `Check` or `Save`, Add `Plus`, config `Settings`. Follow the icons already used for the same action in the app |
| D3 | The checkbox is the one select-all control. "Select all shown" is deleted from `SelectModeBar` |
| D4 | "Visible" = the items the list shows now, after search and filters: the same set the old button used |
| D5 | Click when unchecked or mixed: select every visible item, keep hidden picks. Click when checked: deselect every visible item, keep hidden picks. `aria-checked="mixed"` through Radix `checked="indeterminate"` |
| D6 | Label: keep `pantry.bulkEdit.selectAllShown` if it still reads right, else a new key. TW texts are drafts |
| D7 | No visible items: disabled or hidden (the agent chooses and says why) |
| D8 | The 200 limit (`MAX_BULK_ITEMS`) stays as it is |
| D9 | The checkbox lines up with the item card checkbox. One implementation for all four pantry lists, through `ListHeaderRows` or `usePantryBulkEdit` |
| D10 | Esc and Cancel still put the focus on the Select toggle (bulk edit polish BP12) |

## Choices the agent made

| # | Choice | Why |
|---|---|---|
| C1 | Keep the label "Select all shown" (`pantry.bulkEdit.selectAllShown`) | A checkbox label names the state it sets when checked. "Select all shown" says that, and "shown" tells the person hidden picks are not touched. No new key, so no new TW draft |
| C2 | With no visible items the checkbox is **disabled**, not hidden | The row keeps its place, so the list does not jump when a search empties it and fills it again. A disabled control still tells a screen reader user that the control exists |
| C3 | No shared button component for the top bar pattern | 22 call sites already write the pattern inline (`git grep -n "lg:w-auto lg:px-3"`), with small differences (`flex-shrink-0`, `-mx-1`, `asChild` links). A component used by only the new call sites would make a second way to write the same thing. The design guide names the pattern instead |
| C4 | Save uses `Check` | The cart's Done and the cooking page's Done use `Check`, and both mean "finish and keep". `Pencil` for Edit follows `ItemFilters` and `LocationList` |
