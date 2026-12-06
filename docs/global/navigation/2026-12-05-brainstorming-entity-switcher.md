# Brainstorming: the entity switcher in the top bar

Date: 2026-12-05. Branch: `feature/entity-switcher`, from `develop` at `7a05f8e3`.
Design: `2026-12-05-entity-switcher-design.md` (same folder). Plan:
`2026-12-05-entity-switcher-plan.md`.

## The owner request (2026-12-05), as written

> in pantry > shelf/vendor/recipe page: allow user to quickly switch to another grouped
> item list via shelf/vendor/recipe dropdown in the top bar
>
> in shopping > cart page: allow user to quickly swith to another cart via dropdown in the
> top bar
>
> in settings > shelves/vendors/recipes/tags > catalog entity page: allow user to quickly
> switch to another catalog entity via dropdown in the top bar
>
> in design guide: add a rule for item related entity pages that the entity name in the top
> bar should be a switcher that provides shortcut to another entity, so user doesn't need to
> go back to the list when they want to view another entity page in the same level

It is for the next release.

## Questions and the owner's answers

| # | Question | Options | Answer |
|---|---|---|---|
| 1 | Where does Back go after one or more switches? | A: the list the user came from (a switch replaces the history entry). B: the entity before the switch (a switch adds an entry) | **A.** A switch REPLACES the history entry, so Back lands where it would have from the first entity, however many switches |
| 2 | On a Settings entity page, what stays after a switch? | A: the tab only. B: the tab, the search and the filters. C: nothing (always Info) | **A. Keep the tab only.** Search text, filters and Select mode reset. Unsaved changes on the Info tab ask first, with the existing `UnsavedChangesDialog` |
| 3 | Which entries does the dropdown list, in which order? | A: the same entries and order as the list page Back goes to. B: always by name | **A.** Shelves in shelf order, carts in the Shopping list's sort, vendors, recipes and tags as their list pages show them (tags grouped by tag type). The current one is marked. **Always a search box at the top.** The same scope rules as the list page (the active location for the Pantry views and the carts). Read-only roles may still switch: switching is navigation, not a write |
| 4 | What does a row show? | A: the name only. B: the name and a count | **A. Names only.** Names through `useDisplayName()`; vendor names keep `normal-case`, tag and recipe names `capitalize` (the Name Display Convention) |
| 5 | (asked after the first build, 2026-12-05) Keep `cmdk` for the search and the list? | A: keep `cmdk`. B: build on the app's own `SuggestionList` combobox | **B. "use SuggestionList and drop cmdk".** One combobox in the app, its IME handling already tested, one new library (`@radix-ui/react-popover`) instead of two |

## Choices made while designing (not asked; listed so the owner can change them)

| Topic | Chosen | Rejected, and why |
|---|---|---|
| The dropdown | a Radix `Popover` with a `cmdk` command list (shadcn's combobox pattern). Two new dependencies: `@radix-ui/react-popover` and `cmdk`. **Replaced the same day by owner decision 5 below** | the existing `DropdownMenu`: a search field inside a `role="menu"` is not a valid menu child, and Radix menus use typeahead keys that fight with typing. A hand-written listbox: more code to test for the same keyboard rules |
| The trigger and the `<h1>` | the button sits INSIDE the page `<h1>`. The heading's text and the button's name are both the entity name. The button's `title` says "Switch to another shelf" | a heading next to a separate button: the name would show twice, or the heading would be hidden. A button with the hint in its name: "Label in Name" (WCAG 2.5.3) wants the visible text at the start, and tests and screen reader users find the page by its heading name |
| The "unsorted" pseudo-shelf, "No vendor" and "Not added to recipe" in the Pantry views | listed, where the Pantry group list shows them | they are on the list page, so answer 3 says list them |
| "Unsorted" on the Settings shelf page | NOT listed | the Settings shelves list shows an Unsorted row, but it is not a link: it has no page |
| "No vendor" cart | listed, where the Shopping list shows it | answer 3 |
| The cart's list order | the sort and direction of the Shopping list page Back would go to (read from the page history with `backTarget`); else most recent first, the cart's own Back fallback | the cart page does not know the sort the user chose on the list. The page history does |
| A Settings shelf tab the new shelf does not have (Filters on a selection shelf, Items on a filter shelf) | the switch opens the Info tab | an empty or wrong tab |
| Same order guaranteed | each list page and its switcher call ONE shared function or hook for their entries and order | a second copy of the order rule would drift |
