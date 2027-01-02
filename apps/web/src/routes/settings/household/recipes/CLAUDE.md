### Recipe Management

Recipe CRUD at `/settings/household/recipes`. Recipes group items with per-item default amounts and track `lastCookedAt` for sorting in the cooking page.

**Recipe type** (`src/types/index.ts`): `id`, `name`, `items: RecipeItem[]`, `lastCookedAt?: Date`, `createdAt`

**RecipeItem type** (`src/types/index.ts`): `itemId: string`, `defaultAmount: number`

**Operations** (`src/db/operations.ts`): `getRecipes`, `getRecipe(id)`, `createRecipe`, `updateRecipe(id, updates)`, `deleteRecipe`, `getItemCountByRecipe`

**Hooks** (`src/hooks/useRecipes.ts`): `useRecipes`, `useRecipe`, `useCreateRecipe`, `useUpdateRecipe` (takes `{ id, updates }`), `useDeleteRecipe`, `useUpdateRecipeLastCookedAt`, `useItemCountByRecipe` — all dual-mode (local: TanStack Query + Dexie; cloud: Apollo GraphQL)

**Cloud mode notes:**
- `useUpdateRecipe` sends the mutation, then awaits `refetchAfterWrite` (`apps/web/src/apollo/refetchAfterWrite.ts`) over `{ query: GetRecipesDocument }` and `{ query: GetRecipeDocument, variables: { id } }`, so the call resolves only after both lists are read again. A failed read does not reject a save that worked. Until 2026-11-18 it used `refetchQueries` + `awaitRefetchQueries: true`, which rejected the save when a read failed (`docs/global/bugs/2026-11-18-bug-failed-refetch-rejects-saved-write.md`)
- `toVars` strips `__typename` from `RecipeItem` objects before passing as `RecipeItemInput` — Apollo attaches `__typename: 'RecipeItem'` to query results but the input type doesn't accept it

**Routes**:
- `src/routes/settings/household/recipes/index.tsx` — recipe list with item counts. Its New button opens `NewRecipeDialog`, which goes to the detail page after save
- `src/routes/settings/household/recipes/$id.tsx` — tabbed layout (Info + Items; tabs in row 2 since 2026-12-07; see `routes/settings/CLAUDE.md`, *The tabs in row 2*)
- `src/routes/settings/household/recipes/$id/index.tsx` — Info tab: edit recipe name (Save in the top bar since 2026-12-07, issue #540; see `routes/settings/CLAUDE.md`, *Save in the top bar on the detail pages*) + delete recipe
- `src/routes/settings/household/recipes/$id/items.tsx` — Items tab: assign/unassign items with default amount control. A tick or an amount changes only a draft (`useItemTickDraft` with `savedAmounts` and `canAddId`); the top bar Save sends ONE `updateRecipe` with the saved list plus the draft (location items tab plan PR W4). Create from search still adds the new item at once. Since 2026-12-31 the tab lists only consumable items (plus old links), has a **Checked only** filter (`CheckedOnlyToggle` + `useCheckedOnlyView`, shared with the vendor, tag, shelf and location Items tabs), shows **Select all shown** only while the list is filtered (`isListFiltered`, `lib/listFiltered.ts`), and shows each item's unit in its card where Cooking shows "x / y unit" (`ItemCard showUnit`, `useUnitName().amountUnit`). The `− n +` control shows the number only. Design rules: design guide *Patterns › List Toolbars*, *Checked only* and *The select-all checkbox*. Log: `docs/features/recipes/2026-12-31-brainstorming-recipe-items-tab-checked.md`

**Components**:
- `src/components/recipe/RecipeCard/index.tsx` — displays one recipe with item count; recipe name links to detail page
- `src/components/recipe/RecipeInfoForm/index.tsx` — presentational form (name input + Save) used by the Info tab. With `saveSlot` (the Info tab) its Save goes to the top bar; without it the full-width Save stays at the end of the form

**Item assignment UI** (`$id/items.tsx`): Searchable checklist of all items showing current recipe assignments. Saves immediately on checkbox click (no staged state). Typing a name that matches no items reveals a `+ Create "<name>"` row — clicking it or pressing Enter creates the item inline (no dialog) and attaches it to the recipe with `defaultAmount = item.consumeAmount`. Each assigned item has a `defaultAmount` stepper (step = `item.consumeAmount`; 0 = optional ingredient). **The rows wait for the recipe** (`useRecipe`, since 2026-12-01): the recipe decides which rows are assigned, so rows drawn before it showed every item unchecked, then moved the assigned ones into their own group. Pinned by `$id/items.recipeLoad.test.tsx`, which holds `getRecipe` open.

**Only consumable items can be added** (owner decision 2026-11-26: cooking is only for consumable items). Since 2026-12-31 a non-consumable item is NOT listed on the Items tab, and the tab has no Consumable filter (`hideConsumableFilter`); the old note for such an item (`settings.recipes.items.notConsumable`) was removed. A link made before the rule stays checked and can be removed (since `feature/recipes-consumable-only` turning an item non-consumable DELETES its links in both modes, and the item page's switch dialog warns "It will be removed from N recipes", so only data from before can hold one); its row says "Not used in cooking: this item is not consumable." (`settings.recipes.items.notUsedInCooking`). The checkbox names the note through `ItemCard`'s `controlsDescribedBy`. `handleToggle` also refuses to add one. Until 2026-12-31 such an item was shown disabled; the owner asked to list consumable items only. The same rule holds on the item page's Recipes tab (`routes/items/$id/recipes.tsx`: a note, the other recipes' badges `aria-disabled`, no New Recipe button; an assigned badge still removes), and in the pantry search tails (`RecipeDetailView`'s **Add to recipe**, and `ShelfDetailView`'s **Add to shelf** on a filter shelf with an unmet recipe axis), where the row shows `items.searchTail.notConsumable` through `blockedNote` in place of the button. The rule is enforced below the UI too: `createRecipe` / `updateRecipe` refuse a NEW link to a non-consumable item (local `NotConsumableError`, cloud `BAD_USER_INPUT` with `extensions.reason` `NOT_CONSUMABLE`; a link the recipe already holds is not refused), imports skip one, and a refusal shows `common.notConsumable` through `showSaveError`. See `docs/features/items/2026-11-26-non-consumable-amount-design.md`, last section. Fixtures that need an old link use `addRecipeWithOldLinks` (`src/test/oldRecipeLinks.ts`). Tests: the `non-consumable items` describe in `$id/items.test.tsx`, `items/$id/recipes.test.tsx`, `RecipeDetailView.test.tsx`, `ShelfDetailView.test.tsx`. Story `NonConsumableItems`.

This tab is a **global** assignment surface: rows carry `showStock={false}`, order is assigned-then-unassigned with no active/inactive split, and create-from-search opens Add Item (`NewItemDialog`) with a `context` (`catalogOnly: true` and this page's own part), so the new item is stocked in no location and a template can fill it (search Create design, 2026-12-04). See `settings/CLAUDE.md` for the three rules.

**Map-shaped item counts**: `useRecipeItemCounts()` (`src/hooks/useRecipeItemCounts.ts`) returns `Map<recipeId, number>` for badge lists — used by the shelf filters tab. It counts from the **item** side rather than reading `recipe.items.length`, so `RecipeItem` entries pointing at deleted items do not inflate the count. The per-id `useItemCountByRecipe` remains for single-entity call sites (confirmation dialogs, the recipe list).

**Settings link**: the household sidebar (`src/components/app-shell/Sidebar/HouseholdSidebar.tsx`) and the mobile `/settings` accordion (`src/routes/settings/index.tsx`), both with the `ChefHat` icon

**Dirty state**: `src/hooks/useRecipeLayout.tsx` — navigation guard on parent layout covers the Info tab and the Items tab's draft (ticks and amounts). Leaving it with edits opens `UnsavedChangesDialog` (Cancel · Discard · Save); see `routes/settings/CLAUDE.md`, *The unsaved-changes dialog on the detail pages*.

**Navigation:**

Back button and post-action navigation use `useAppNavigation()`: the one Back rule of `lib/backTarget.ts` (page levels; see `apps/web/src/hooks/CLAUDE.md`). The layout's Back falls back to the recipe list. After a save the page stays (since 2026-12-07, issue #540; before, Save went Back). After a delete it goes Back by the same rule (fallback `/`).

### What a household member sees (cloud, households H5 task F.5)

A household `member` may read the catalog but not change it. The server checks every write (`requireCatalogRole`); the page only hides what would fail. All of it reads `usePermissions()` (`src/hooks/usePermissions.ts`). Local mode is unchanged.

- **List page:** no New Recipe and no delete. A `ReadOnlyNote` above a non-empty list says "Only a household owner or manager can add or change these." (`settings.catalogReadOnly`). An empty list says the same instead of "Create your first recipe to get started!".
- **Info tab:** the name is `readOnly`, no Save, no Delete, and the note "Only a household owner or manager can change this." (`settings.catalogReadOnlyItem`).
- **Items tab:** the checkboxes and the amount buttons are disabled, with no Save and no "Select all shown". They still show which items are in the recipe, and how much.
- **Cooking is not a catalog write.** Marking a recipe as cooked needs only household `member` (H5 decision O10); see `routes/CLAUDE.md`, *Cooking Page*.

- **While the role is not known** (`usePermissions().roleKnown` is `false`: `GetHousehold` is loading, or it failed with nothing cached), the write controls are hidden too, but no note shows. The note would be untrue for an owner.
- **The Info form waits for the role before it mounts** (`isLoading`). Its name field has `autoFocus={readOnly ? false : 'whenIdle'}`, and React focuses only on mount, so a form mounted read-only while the role loads would never take the focus for an owner. If the role cannot be read, the form shows read only, with no note. `'whenIdle'` focuses only when nothing else on the page has the focus, so a late form never closes the open title switcher (bug doc `docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md`).
- **Search on the Items tab:** a member gets no `+ Create`, and a line under the search row says why: `items.createReadOnly` ("Only a household owner or manager can create a new item."). Same trigger as the button: a search with no exact match.
- **Tests:** `routes/settings/household/catalogReadOnly.test.tsx` (list), `catalogDetailReadOnly.test.tsx` and `catalogInfoRoleArrives.test.tsx` (Info tab), `catalogItemsReadOnly.test.tsx` (Items tab). Each role test has a member and a manager who differ only in the household role.

**Names in two languages** (catalog names PR 5): the recipe name field is a `LocalizedNameField` with an **Other languages** fold, and a create stores the typed name under the app language. See `routes/settings/CLAUDE.md`, *The name field on the detail pages*.

**Notes tab** (since 2026-12-12, notes descriptions plan PR A): a third tab, **Notes**
(`recipes/$id/notes.tsx`), shows the note about this recipe (`recipe:<id>`) at every location
the person has a role at, editable where they are a participant or organizer. See
`routes/settings/CLAUDE.md`, *The Notes tab*.

**Description** (notes plan PR 6): the recipe Info tab has a Description field under the
name, saved by the top bar Save, read only for a household member; the list shows it as a
muted line. See `routes/settings/CLAUDE.md`, *Descriptions*.
