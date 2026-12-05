# Toolbar subrow lines — design

Date: 2026-12-05. Branch: `feature/toolbar-subrow-lines`. One PR, into `develop`.

## The request

Owner, 2026-12-05:

> visual polishment: for all second row (the item list toolbar row) in item list, when a
> subrow is rendered (filter, search, select all), there should be a line seperating the
> subrows, like how currently filter and search subrows work in the home pantry page. add
> this rule to design guide. apply this rule to select mode. find inconsistencies across
> the app

## The rule

**Every subrow under row 2 of an item list header starts with one 1px line.** A subrow is
any row that opens under row 2: the filter row (with its "Showing x of y" status), the
search row, and the select-all row of Select mode.

| Part | Rule |
|---|---|
| the line | `h-px bg-accessory-default`, the same line the Pantry page drew before its filter and search rows. One shared component: `SubrowLine` (`apps/web/src/components/shared/SubrowLine`) |
| where | ABOVE each subrow, never below it |
| the end of the header | stays as it is: one `h-px bg-accessory-default` line from `ListHeaderRows`, under the last subrow. Because subrow lines sit above their subrow, the last subrow is followed by the header line only. No two lines touch |
| no subrow open | row 2, then the header line. Nothing changes |
| inside one subrow | no line. The filter status row belongs to the filter subrow; the read-only note under the search field belongs to the search subrow |

Where the code draws it:

| Subrow | Drawn by |
|---|---|
| filters (the filter row, or only its status row) | `ItemListToolbar` |
| search | `ItemListToolbar` |
| select all | `ListHeaderRows`, in front of its `selectAll` slot |

## What was found

Row 2 is `ItemListToolbar variant="row2"` on all nine item lists, so they all shared the
same two faults.

| Page | Subrow | Line before | Line after |
|---|---|---|---|
| Pantry `/` | filters open | yes | yes |
| Pantry `/` | filters closed, a filter still on (only the status row shows) | **no** | yes |
| Pantry `/` | search | yes | yes |
| Pantry `/` | select all (Select mode) | **no** | yes |
| shelf view `/?groupBy=shelf&id=…` (a real shelf) | search | yes | yes |
| shelf view, `unsorted` | filters open / status only / search | yes / **no** / yes | yes / yes / yes |
| shelf, vendor and recipe views | select all (Select mode) | **no** | yes |
| vendor and recipe views | search (no filters toggle) | yes | yes |
| shopping cart `/shopping/$vendorId` | filters open / status only / search | yes / **no** / yes | yes / yes / yes |
| Settings › tag, vendor, recipe, shelf › Items | filters open / status only / search | yes / **no** / yes | yes / yes / yes |

No page has Select mode outside the four Pantry lists.

## Out of scope (found, not fixed)

These are not subrows under row 2 of an item list header, so this rule does not cover
them. Each is listed so the owner can decide.

| Place | What is different | Why out of scope |
|---|---|---|
| Cooking (`CookingControlBar`) | the search row has a 2px line UNDER it (`border-b-2`), and none above it. With the page's own 1px end line that is 2px + 1px under the search row. The read-only note under it has its own 2px line too | a recipe list, not an item list; its toolbar is not `ItemListToolbar`. The design guide says Cooking "follows the same rule", so a later PR could move it onto `SubrowLine` |
| Onboarding `TemplateItemsBrowser`, `TemplateVendorsBrowser` | the filter status row comes AFTER the search row, with its own line | onboarding pickers, not item list headers |
| shopping cart, a location viewer | the "view only" note is ABOVE row 2, between row 1 and row 2, with no line | not a subrow under row 2. Cooking puts the same note in the same place, so the two pages agree |
