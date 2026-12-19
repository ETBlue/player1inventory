# Design: Save in the top bar for the shelf Filters tab

Date: 2026-12-19. Branch `feature/shelf-filters-save`, from `origin/develop` at `872eabd9d`.
Status: built in one PR into `develop`.

## The request

Owner request, 2026-12-19, in the owner's words: "I would like to add save button to the top
bar of the filter tab of shelf settings page."

Until now, Settings › Shelves › a filter shelf › **Filters** saved every press at once: each
Consumable choice and each tag, vendor or recipe badge sent one `updateShelf`. The location
Items tab design
([`../locations/2026-12-18-location-items-tab-design.md`](../locations/2026-12-18-location-items-tab-design.md),
sections 2 and 9) kept it that way on purpose. The owner changed that on 2026-12-19.

## Decisions

The defaults are the same as the Settings Items tabs (PRs W1 to W4, #683, #685, #687, #690).

| Topic | Decision |
|---|---|
| What a press does | The Consumable radio and the tag, vendor and recipe badges change a DRAFT of `filterConfig`. Nothing is written until **Save** |
| Where Save is | The shelf layout's top bar, row 1, like the Info and Items tabs ([design guide, *Patterns › Forms › Save in the top bar*](../../../apps/design/src/content/docs/patterns/forms.mdx)) |
| When Save is on | Only when the draft differs from the saved config. A press undone by a second press is no change |
| What Save sends | ONE `updateShelf`, with `buildFilterConfig` of the LATEST saved config plus the person's own presses and Consumable choice (decision C21 of the consumable design; rule 5 of *Patterns › Editing together*) |
| While Save runs | The Consumable choice, every badge and Save are off (the form lock). The badges stay in the Tab order |
| A failed Save | `showSaveError`. The draft stays, and Save can be pressed again |
| Not consumable with recipes chosen | Still asks first (`ClearRecipeFiltersDialog`, decision C19). Confirm sets the rule and takes the recipes out of the DRAFT. Save writes both in one write |
| A Not consumable draft | Cannot add a recipe (decision C18). A recipe still chosen can be removed |
| Leaving with a draft | Another tab, the shelf switcher, Back: the layout's unsaved changes dialog (Cancel · Discard · Save). Its Save runs the same save |
| A household member | No Save. The controls show the saved filters, turned off, with the read-only note, as before |
| Live updates | As the Items tabs: the draft holds only the person's own presses. A change from another tab shows at once on every key the person did not touch. No new "last save wins" path beyond what the Items tabs already do |
| Modes | Local and cloud. No server change |

## Code

- `apps/web/src/hooks/useFilterConfigDraft.ts`: the draft. It reuses `useRelationDraft` for the
  three badge lists (the same press rule and clean-up as the item tabs and the Settings Items
  tabs) and adds the Consumable rule.
- `apps/web/src/routes/settings/household/shelves/$shelfId/filters.tsx`: the tab. It connects to
  the shelf layout with `useLayoutTabSave`, the same as the selection shelf's Items tab.
