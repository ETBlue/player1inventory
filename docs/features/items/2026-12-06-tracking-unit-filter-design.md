# The Unit filter (tracking unit) — design

Date: 2026-12-06. Branch: `feature/tracking-unit-filter`.
Brainstorming: [2026-12-06-brainstorming-tracking-unit-filter.md](2026-12-06-brainstorming-tracking-unit-filter.md).

## Goal

| As a | I want | So that I can |
|---|---|---|
| household owner | to filter an item list to items tracked in packages, or in one measurement unit | select all of them and change Unpacked in Bulk edit |

Bulk edit shows **Unpacked** only when every picked item is consumable and
tracked in one unit (`unpackedAllowed`, decision BP18 of the bulk edit polish
design). With "Consumable" + one Unit choice, **Select all shown** gives such
a selection.

## What the user sees

A **Unit** button in the filter row, right after **Consumable**, on every list
that shows the Consumable filter: the pantry (list, and the shelf, vendor and
recipe views), the cart page, and the four Settings item lists (tag, vendor,
recipe, shelf).

| Menu part | Choices |
|---|---|
| top | All, Packages |
| a "Measurement" label | one choice per measurement unit the list's items use, by its name in the app language, sorted by name |

- Each choice shows a count, like the Consumable filter.
- One choice at a time (radio items).
- The button reads "Unit" for All, and "Unit: g" / "Unit: Packages" otherwise.
- A choice other than All is an active filter: "Showing x of y", **Clear filter**.
- A chosen unit that no item uses any more (a search hides them) stays in the
  menu, checked.

Texts (`itemFilters.unit.*`): EN "Unit", "Unit: {{unit}}", "All", "Packages",
"Measurement"; TW 「單位」、「單位：{{unit}}」、「全部」、「包裝」、「計量單位」.

## The rule (`apps/web/src/lib/trackingUnitFilter.ts`)

| Choice | URL (`f_unit`) | Keeps |
|---|---|---|
| All | no param | every item |
| Packages | `package` | `targetUnit ?? 'package'` is `package` |
| one unit | the unit's map, trimmed, lower case: `en:g\|tw:克` | measurement items whose unit map `fitsUnit` the unit |

`fitsUnit(names, unit)`: the item's map agrees with the unit
(`sameUnitNames`, the rule of `sameTrackingUnit`), holds no language the unit
lacks, and holds the unit's first language in `NAME_LANGUAGES` order (its
"anchor"). So two items that fit one unit share the anchor and cannot differ
in any language: `sameTrackingUnit` is always true for them. A rule on
`sameUnitNames` alone would not give that, because `sameUnitNames` is not
transitive (see the brainstorming log).

The menu's choices (`measurementUnitOptions`): each distinct measurement map in
use, minus the maps that fit a wider map with the same anchor. A map with no
name in any language is in no choice.

The unit map of an item is read with `rowUnitNames(item, 'measurementUnit')`,
so a row from before the name maps (only the old `measurementUnit` field) is
read the same way Bulk edit reads it.

## Where it is wired

| Part | Change |
|---|---|
| `useUrlSearchAndFilters` | `trackingUnitFilter`, `setTrackingUnitFilter`; `unit` is a reserved `f_` key; `clearAllFilters` removes it |
| `ItemFilters` (DB variant) | renders `TrackingUnitFilterDropdown` after the Consumable dropdown. The controlled variant (onboarding) does not |
| `ItemListToolbar` | the active-filter state and the "Showing N of M" count |
| 7 list pages | `filterItemsByTrackingUnit` LAST in Branch B; the settings lists' "no item matches" note |

## Known gaps

- A measurement item with no unit name at all is in no Unit choice (only All).
  Bulk edit could not count it as one unit with any other item anyway.
- Two maps that share a first language but differ in the second one (`g / 克`
  and `g / 公克`) are two choices, and in an EN app both read "g". They carry
  their other names in brackets: "g (克)" and "g (公克)".
- The counts are over the items the filter row gets (search scope), not over
  the result of the other filters. The Consumable filter does the same.
