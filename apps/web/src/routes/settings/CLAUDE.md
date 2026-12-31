# Settings

This file holds the code rules for the Settings pages and an index.

- **Code details are in `docs/global/code-reference/routes-settings-*.md`** (3 files: each page,
  state, traps, tests). **Before you change a page, read its section there.** From the repo root:
  `grep -n '^#' docs/global/code-reference/routes-settings-*.md`, then read only that part.
- **When you change a page, update its section there.** Change this file only when a rule or the
  index changes.
- Keep new detail, history, dates and reasons out of this file.
- Locations, tags, vendors and recipes also have their own `CLAUDE.md` under `household/`. Shelves
  have none: their rules are here.
- Hook rules are in `apps/web/src/hooks/CLAUDE.md`, component rules in
  `apps/web/src/components/CLAUDE.md`. They are not repeated here.

Paths like `lib/` and `hooks/` mean `apps/web/src/…`. `household/…` means
`routes/settings/household/…`.

## Design rules

The design guide is the single source of truth for what the user sees and why. Do not repeat its
rules here. Paths are under `apps/design/src/content/docs/`.

| Topic | Page, *section* |
|---|---|
| top bar and tabs row of a detail page | `patterns/detail-page-top-bar.mdx` |
| Save, Enter, leaving with edits | `patterns/forms.mdx`, *When Save can be pressed*, *Save in the top bar*, *Enter submits the form*, *The unsaved changes dialog* |
| description field and list line | `patterns/forms.mdx`, *A description field* |
| the title as a switcher | `patterns/entity-switcher.mdx` |
| where Back goes, pages with no bottom bar | `patterns/back-navigation.mdx` |
| what a role sees, an empty value | `patterns/permissions.mdx` |
| the Notes tab | `patterns/notes.mdx`, *The Notes tab in Settings* |
| dialogs and confirms | `components/dialog.mdx`, *Confirms*, *Where the buttons go* |
| name the location in a text | `voice-tone/copy-guidelines.mdx` |
| Add from template: the overview menu and its views | `patterns/add-from-template.mdx` |
| Missing names, Suggested links, name proposals: who decides, rejected texts, name rules | `patterns/ai-suggestions.mdx` |

## Rules: pages

### Settings layout

- Every settings page except `/settings` and `/settings/access-tokens` is under
  `/settings/household`. `/settings` is the phone page. On desktop it redirects to
  `/settings/household`. `/settings/access-tokens` is the person's own tokens, not the household's
  (cloud only; local mode redirects to `/settings`). It opens from a link row in the Account panel.
- **The list of household pages is `HOUSEHOLD_SETTINGS_PAGES` (`lib/householdSettingsPages.ts`).** The
  desktop sidebar, the phone accordion and the page title switcher all read it. Add a page there only.
- A new page also needs the right answer from `lib/layoutRules.ts` (`isFullscreenPage`,
  `isHouseholdSettingsPage`) and a level for Back (`lib/backTarget.levels.test.ts`).
- Members and Activity are cloud only. Their routes redirect to `/settings/household` in local mode.
- Show a household name with `HouseholdLabel`, as stored (no `capitalize`).

### Add from template

- Nothing is written before **Add**. The plan is `planTemplateAdd` (`lib/addFromTemplate.ts`), the
  write is `useRunTemplatePlan`. After a failure, Add again must write only what is missing.
- Template links go only to a store that has no links. Never replace a household's links.
- The stock box is off by default here, and writes only at the location it names.
- Item nutrients are written only from the template, as a whole: with a picked item, or by
  "Add nutrients" (`lib/templateNutrients.ts`). Never a nutrient editor.
- An emergency pack (design guide `patterns/emergency-packs.mdx`) creates its location FIRST
  and keeps the id (`onLocationCreated`), so Add again after a failure makes no second
  location. Targets come only from `packStockTarget` (`lib/emergencyPack.ts`).

### The Members page

- Rights come from `usePermissions()`. Which row gets which button is `memberActions`
  (`components/household/MemberList`). The server checks every write.
- Use the member list to decide "the last person" only when it came from the server
  (`isFromServer`): Leave then deletes the household.
- After a Remove, a Revoke or a transfer the pressed button is gone, so move the focus to a heading.

### The Activity page

Read only for every household role. Test the error CODE (`FORBIDDEN`), not `isError`: old rows can
still be in `data` after a refusal.

### The Missing names page

- Wait for the rejected proposals before you show a template proposal, or a rejected name comes back.
- A save fills a language only when it is EMPTY. It never replaces a stored name. Writes go through
  `useApproveMissingNames`, in groups of at most `CLOUD_BULK_LIMIT` (500).

## Rules: detail pages

These hold for the tag, vendor, recipe and shelf pages.

### The unsaved-changes dialog on the detail pages

- Every way out (a tab, Back, a pick in the title) goes through `useDetailLeaveGuard`.
- The dialog's Save runs the form's `SaveControl` and then goes where the person pressed. The page's
  own Save stays on the page.

### Save in the top bar on the detail pages

- The layout gives an empty slot (`saveSlot` / `setSaveSlot` of `useTagLayout`, `useVendorLayout`,
  `useRecipeLayout`, `useShelfLayout`). The Info form puts `TopBarSaveButton` in it.
- `TopBarSaveButton` must get the form's id (`form`), or Enter does nothing. Vitest does not see
  that; check it in E2E.
- The page stays after a save, so each form must move its saved baseline, or Save stays on.
- The three InfoForms keep their own `saving` flag: `isPending` turns on too late, and Save would look
  done before the write starts. The shelf page moves its baseline only after the save.
- In E2E wait with `expectSaveDone(page)` (`e2e/helpers/saveDone.ts`).

### The tabs in row 2

Tag: Info · Items. Vendor, recipe, selection shelf: Info · Items · Notes. Filter shelf: Info ·
Filters · Notes. System shelf: Info · Notes. In a test find a tab inside its `<nav>`: a bare "Items"
link can match something else.

### The Notes tab

- It shows `TargetNotesList`. Each row reads and saves at its OWN location, never the active one.
- A note saves on its own. The unsaved draft is guarded by `NoteDraftGuard`, not by the layout's
  guard.
- On a shelf the tab is outside the type branches, so every shelf type has it.
- On a vendor the cart descriptions of all locations come after all notes. Edit and Add show only when
  `useCartsOfVendor().answer` is `'answered'`. Detail: the notes as-built doc, *Cart description*.

### The entity switcher in the title of a detail page

- The rows must have the order of the list page: use `tagListGroups`, `settingsShelfRows` and
  `sortRowsByName`, not a second sort.
- Keep each layout provider keyed by the id. Without it the old row's form shows on the new row.

### The name field on the detail pages

- `LocalizedNameField` in the Info tabs and the tag type dialog. The dirty check compares the whole
  map (`sameNames`). Save sends the whole map in `newNames`.
- A create dialog shows one field (`fold={false}`) and stores the text under the app language.

### Descriptions

- The field is `DescriptionField`, the list line `DescriptionLine`, the state `useDescriptionDraft`.
- **Send the description only when it changed**, so a rename keeps the stored text. An emptied field
  sends `""`, which clears it.
- It is part of the dirty check. A failed save puts it back as an unsaved change (`revert`).
- With no unsaved edit the field follows a newer stored text. Do not key a form on the description:
  the person would lose what they are typing. Known gap: while they type, their Save overwrites a
  newer text.

### Name proposals on the Info tabs

- `useNameProposals` takes the SAVED name map, not the one in the form.
- A pick only fills the field. On Save, `useNameProposalFills` leaves a picked AI suggestion out of the
  page's own write, then `applyNames` writes it. So the suggestion is closed and the log is right.
- Not in create dialogs, quick edit or bulk edit, and not for a `member`.

## Rules: Items tabs and shelves

### The Items tabs are global assignment pages

The four `…/$id/items` tabs must not read or write the stock of a location.

1. **No stock is shown.** Pass `showStock={false}` to `ItemCard`. It also removes the colour and the
   dimming, which would show one location's state.
2. **Two groups only:** assigned, then unassigned. No active/inactive split, and no `isInactive`: an
   item stocked only at another location arrives with zeros.
3. **Create from search stocks nowhere.** It opens `NewItemDialog` with a `context` that has
   `catalogOnly: true`. A dialog with a `context` only creates, so it cannot stock an existing item.
   Do not pass a `consumeAmount`.

4. **Every Items tab (and the location tab) saves with the top bar Save.** A tick (a recipe amount
   too) changes only a `useItemTickDraft` draft; the groups follow the SAVED list (`splitBySaved`, `lib/savedFirst.ts`: saved first, a tick moves no row until Save); `useLayoutTabSave`
   connects the tab to its layout (leave guard, dialog Save). The recipe and shelf tabs send ONE
   `updateRecipe` / `updateShelf` with the whole list, built from the latest saved list plus the
   draft (`draft.shown`). Design: `docs/features/locations/2026-12-18-location-items-tab-design.md`,
   section 3.

5. **Select all shown only while the list is filtered** (`isListFiltered`, `lib/listFiltered.ts`).
   Rule: design guide *Patterns › List Toolbars*, *The select-all checkbox*.

6. **Every Items tab has "Checked only"** (`CheckedOnlyToggle` + `useCheckedOnlyView`), and so do
   the Add from template pickers. It is a filter (it hides rows): its button sits just before
   search, it counts in "Showing X of Y", and Clear filter turns it off. Rule: design guide *Patterns › List Toolbars*, *Checked only*.

On the recipe tab a new link gets `defaultAmount: consumeAmount || 1`. An amount of 0 means "optional"
in cooking.

### Catalog-only create is live in cloud too

`useCreateItem({ catalogOnly: true })` skips the `ItemStock` write in both modes.

### The shelf list row shows a filter count

Use `countSelectedFilters` (`lib/shelfUtils.ts`): the chosen options, plus 1 for a Consumable rule. Not
`deriveFilterAxes().length`. A selection shelf shows no filter count.

### Shelves list: the empty state and the Unsorted row

Show the empty state only when both lists have loaded and there is no shelf AND no item. In every other
case the Unsorted row is last.

### Shelves for a household member

List: no Add, no delete, no drag. Info read only, Items checkboxes off, filter badges shown but not
pressable. A press must write nothing.

### Shelf filters tab: the Consumable rule

- **Build every save with `buildFilterConfig(shelf.filterConfig, patch)`**, the Info rename too (with
  `{}`). A copy made by hand drops the rule, and cloud then deletes it.
- The tab is a draft with the top bar Save (`useFilterConfigDraft` + `useLayoutTabSave`, design
  `docs/features/shelf/2026-12-19-shelf-filters-save-design.md`). Every control is off while the
  Save runs (the form lock).
- "Not consumable" and recipe filters cannot be together. `ClearRecipeFiltersDialog` asks, and the
  confirm changes the draft; Save writes ONE config. `AddShelfDialog` has the same rule.

### Shelf filters tab: the badges work with the keyboard

Use `pressOnEnterOrSpace` and `tabIndex={0}`. Keep the badge in the Tab order while a save runs, or it
loses the focus.

### Shelf filters tab shows global counts

Use `useTagItemCounts`, `useVendorItemCounts` and `useRecipeItemCounts`, not one query per badge. The
tag count includes child tags, because the filter does.

## Cascade Deletion

| Delete | What goes with it |
|---|---|
| tag | its link on every item. Its child tags move to the top level, or go too with `deleteChildren: true` |
| tag type | every tag in it |
| vendor | its link on every item, its carts and cart items at EVERY location, its notes |
| recipe, shelf | its notes |
| item | its stock, logs, cart entries, nutrient links (`itemNutrients`) and recipe links |
| location | its `ItemStock`, logs, carts and notes. Items stay. Local mode refuses the default location |

- Each catalog delete also removes the row's rejected name proposals.
- Local code: `db/operations.ts`. Cloud: database cascades plus the resolvers (a vendor's carts are
  deleted in `vendor.resolver.ts`).
- A new table that points at one of these rows must join BOTH cascades. The confirm says what else is
  deleted: counts from `useItemCountByTag`, `useItemCountByVendor`, `useTagCountByType`.
- After a delete, refresh the items too.

## Index

| Topic | Files | Reference |
|---|---|---|
| the route table, household name, title switcher, Switch to…; the Access tokens page | `index.tsx`, `household/index.tsx`, `access-tokens.tsx`, `access-tokens/` | [routes-settings-pages.md](../../../../../docs/global/code-reference/routes-settings-pages.md) |
| Add from template, Members, Activity, Missing names, Suggested links | `household/{template,members,activity,names,link-suggestions}.tsx` | same |
| cascade deletion | `db/operations.ts`, the server resolvers | same |
| detail pages: dialog, Save, tabs, Notes, switcher, names, descriptions, proposals | `household/{tags,vendors,recipes}/$id.tsx`, `household/shelves/$shelfId.tsx` | [routes-settings-detail-pages.md](../../../../../docs/global/code-reference/routes-settings-detail-pages.md) |
| the four Items tabs | `household/{tags,vendors,recipes}/$id/items.tsx`, `household/shelves/$shelfId/items.tsx` | same |
| shelves: list, member, filters tab | `household/shelves/` | [routes-settings-shelves.md](../../../../../docs/global/code-reference/routes-settings-shelves.md) |
| nutrients, effects (one set of pages for both, `components/reference/`; household versions are never edited in place) | `household/{nutrients,effects}/` | design guide `patterns/nutrients-and-effects.mdx`; plan `docs/global/catalog-templates/2026-12-10-catalog-templates-plan.md`, *As built (PR N3a)* |
| locations, tags, vendors, recipes | `household/<section>/` | [locations](household/locations/CLAUDE.md), [tags](household/tags/CLAUDE.md), [vendors](household/vendors/CLAUDE.md), [recipes](household/recipes/CLAUDE.md) |
