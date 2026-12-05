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

None left. The first PR listed three places here: Cooking, the onboarding pickers and the
"view only" note. The owner asked to fix all three (2026-12-05). See
*As built: follow-up* below.

## As built: follow-up (`fix/toolbar-line-gaps`)

Owner, 2026-12-05: "fix the 3 inconsistencies please". The rule is the same: one 1px line
between two stacked rows, and two lines never touch.

| Change | Where |
|---|---|
| Cooking uses `ListHeaderRows` (row 1 in a `Toolbar`, `CookingControlBar` as row 2, the header's own 1px line) instead of its own `div` and a hand-drawn line | `routes/cooking.tsx` |
| the search row starts with a `SubrowLine` and draws no line of its own; the no-create note under it has no line (it belongs to the search subrow, like `ItemListToolbar`'s) | `components/recipe/CookingControlBar` |
| a new `note` slot on `ListHeaderRows`: a note between row 1 and row 2, then ONE `SubrowLine`. Row 1 already ends with its own 2px line, so no line is added above the note | `components/shared/ListHeaderRows` |
| the cart page and Cooking pass the view-only `ReadOnlyNote` as `note` | `routes/shopping/$vendorId.tsx`, `routes/cooking.tsx` |
| onboarding items picker: the filter subrow (filters, then the "Showing" status) comes first, then the search subrow; each starts with a `SubrowLine`; no line between the filters and the status | `components/onboarding/TemplateItemsBrowser` |
| onboarding vendors picker: the hand-drawn line above the status row is now `SubrowLine` (it already followed the rule) | `components/onboarding/TemplateVendorsBrowser` |

`ReadOnlyNote` shows inside a list header on two pages only: the cart page and Cooking, for
a location viewer. Every other `ReadOnlyNote` is in a page body or a dialog, not a header.

| Page | Place | Line before | Line after |
|---|---|---|---|
| Cooking `/cooking` | search row | none above it; under it its own 2px line plus the page's 1px line (3px, two lines touching) | one 1px `SubrowLine` above it; under it the header's 1px line only |
| Cooking, a household member searching with no match | the no-create note under the search row | its own 2px line under it | no line of its own; the header's 1px line follows it |
| Cooking, a location viewer | the view-only note between row 1 and row 2 | row 1's 2px line above it; no line between the note and row 2 | row 1's 2px line above it (unchanged); one 1px `SubrowLine` between the note and row 2 |
| cart `/shopping/$vendorId`, a location viewer | the view-only note between row 1 and row 2 | the same as Cooking | the same as Cooking |
| onboarding items picker | filter row | 1px above | 1px above (`SubrowLine`) |
| onboarding items picker | "Showing x of y" status | AFTER the search row, with its own 1px line | right after the filter row, no line between them (one subrow); with the filters closed it gets the subrow line itself |
| onboarding items picker | search row | 1px above, BEFORE the status | 1px above (`SubrowLine`), after the status |
| onboarding vendors picker | "Showing x of y" status (the search is in row 2 there) | 1px above (hand-drawn) | 1px above (`SubrowLine`); looks the same |

Not changed: the onboarding status row still shows when a search is typed, and its count
and **Clear filter** still cover the search too. Only its place and its line moved.
