# Brainstorming: the recipe Items tab, checked items and Select all (2026-12-31)

The owner's request for Settings › Recipes › a recipe › Items, and the answers that decided
the design. The design rules are in the design guide, *Patterns › List Toolbars*: *Checked
only* and *The select-all checkbox*.

## The request

1. List only consumable items.
2. Show the checked items at the top of the list.
3. Show "Select all visible" only when the list is filtered.
4. Show the unit of each item.

## Questions and answers

| # | Question | Owner's answer |
|---|---|---|
| A | When should a newly ticked row move to the top? A1: after Save (the groups follow the saved list, so a row never jumps under the finger). A2: at once. | **A1.** And add a way to see the checked items only, so the person does not scroll down the whole list to find them. |
| B | Run this PR now, beside W4 (emergency pack "Inside {location}"), or after it? | **Run beside W4.** The two PRs touch different files. This PR does not touch the template files. |
| C | Should "Select all only when filtered" hold for every list with Select all? | **Yes, for every list.** Check the whole app and fix the views that break it. |
| D | Is Select mode (Pantry, the views) an exception? "Mark as checked" used Select all on the whole list. | **Yes.** In Select mode Select all is always shown. Outside Select mode it shows only while the list is filtered. |

## Decisions

- **"Checked" means ticked on screen now**, saved or not. A row the person unticks while the
  view is on stays until the view is turned off, so a tick taken off by mistake can go back on.
- **"Checked only" is a view toggle** in row 2, in the other view options group, inverted while
  on, with `aria-pressed` (design guide *List Toolbars › Inverted means active*).
- **An old link to a non-consumable item** (made before 2026-11-26) still shows in the checked
  group with its note "Not used in cooking", so it never goes away without a trace. Every other
  non-consumable item is not listed. The Consumable filter is not shown on this tab.
- **The unit** is the unit cooking takes the amount in: the measurement unit for an item
  tracked by measurement, else the package unit. It is the same unit as the item's stock line.
- **Add from template** (items and stores) also has a "Select all visible" outside Select mode.
  It is fixed after W4 merges, because W4 changes those files now.
