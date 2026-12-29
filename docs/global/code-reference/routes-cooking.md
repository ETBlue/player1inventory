# Routes: Cooking

> Full reference for part of `apps/web/src/routes/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### Cooking Page

Cooking page at `/cooking` for consuming ingredients via recipes.

**Toolbar layout (three rows):**

Row 1 (`<Toolbar>`):
```
[LocationSwitcher]  [N serving(s) cooked  flex-1]  [Cancel ×]  [Done ✓]  [Notes]  [⚙]
```
- `⚙` (since 2026-12-06, owner request): a link to the recipe settings LIST, `/settings/household/recipes`, named `settings.recipes.manage` ("Manage recipes"; the page lists every recipe, so it links to the list, not one recipe). The same icon-only markup as the Pantry detail views' settings link. Its place and who sees it: design guide `patterns/list-toolbars.mdx`, *The settings button is always the right-most control*. Back on the list returns to Cooking (`backTarget`: Cooking is level 1, the list level 5). Tests: `cooking.test.tsx` (*recipe settings list from the Cooking top bar*); E2E `settings-link-back.spec.ts`
- Count text (`N serving(s) cooked`) — always visible; shows 0 when nothing is checked; uses `flex-1` to push buttons right
- **Cancel** — visible only when something is checked and `canEditHere`
- **Done** — visible when `canEditHere`; disabled when nothing is checked
- Their look: design guide `components/button.mdx`, *Top bar actions on a phone* and *Top bar Cancel*

Row 2 (`<CookingControlBar>`):
```
[Sort ▾]  [↑↓]  [Expand/Collapse All]  [flex-1]  [🔍]
```
- **Sort** — Select dropdown: Name / Recent / Item Count; persisted in `?sort` URL param
- **Direction** — toggles `?dir` between `asc` and `desc`
- **Expand/Collapse All** — toggles all recipe cards open/closed
- **Search toggle** (`🔍`) — toggles the search input row

The page header is `ListHeaderRows`: row 1, then for a location viewer the view-only note as `note`, then `CookingControlBar` as row 2. The lines between them: design guide `patterns/list-toolbars.mdx`, *Subrows* and *The note between row 1 and row 2*.

Row 3 (search input, inside `CookingControlBar`, conditional; it draws its own `SubrowLine`):
```
[search input ..................] [+ Create | × clear]
```
- `+ Create` button (primary): shown when query is non-empty AND no exact recipe title match; opens `NewRecipeDialog` with the query as its initial name. After save the dialog navigates to `/settings/household/recipes/$id`
- The field is `SearchInput`. Escape, Enter, the × button, an input method and the browser history: design guide `patterns/search.mdx`, *The rules*. Enter with no exact match opens the same dialog

**Search filtering:**
- Recipe visible if title or any item name partially matches the query
- Item name matches → recipe auto-expanded, only matching items shown (siblings hidden)
- Title match only → recipe visible but NOT expanded
- Matched substrings highlighted via `highlight()` helper (module-level, in `cooking.tsx`). Since 2026-12-10 it marks the range `searchMatchRange` gives, so a full-width or space-padded query marks the name's own characters
- A search that finds no recipe and no item shows `SearchNoMatch` (design guide `patterns/search.mdx`, *When nothing matches*). **Clear the search** writes `q: ''` with `replace: true`

**Recipe card layout:**
```
Row 1: [checkbox] [recipe name →detail link] [Notes] [chevron]    [− N +]
Row 2:            [N items, M selected, × S]
Row 3:            [A / T at {location} · N empty · N low stock]
```
- **Checkbox** — tri-state (checked / indeterminate / unchecked), derived from `checkedItemIds`; clicking toggles all default items (items with `defaultAmount > 0`); if all items have `defaultAmount === 0`, falls back to toggling all items
- **Chevron** — toggles expand/collapse of the item list; purely layout, no effect on check state. It has `aria-expanded` (since 2026-12-03, `docs/global/bugs/2026-12-03-bug-a11y-remaining-gaps.md`), and `aria-controls="recipe-items-{recipe.id}"` only while the item list is rendered (the list is not in the DOM when collapsed, and an id that points at nothing is not a valid reference)
- **Serving stepper** (`− N +`) — absolutely positioned to the right of the card; visible when recipe is checked; min = 1
- **Subtitle** (Row 2) — always visible; shows `N items`, `, M selected` when M > 0, and `, × S` when recipe is checked (even at S = 1)
- **Stock status** (Row 3) — always visible; the `GroupCard` row-3 idiom (muted `·` separators, `text-status-error-foreground` for empty, `text-status-warning-foreground` for low stock). Clause 1 is availability, `A / T at {location}` (`cooking.recipe.availableHere`), where `A = availableRecipeItems.length` and `T = recipe.items.length`. Clauses 2 and 3 are health over the **available** items only — `isEmptyStock` / `isLowStock` from `quantityUtils` (shared with the pantry group cards, see `components/CLAUDE.md`) — each rendered only when its count is non-zero. Computing health over the available subset is what keeps a not-stocked-here item out of the counts: its `ZERO_STOCK` join (`targetQuantity: 0`, no `isActive`) reads as inactive, so it is absent rather than reported as empty. The row carries `id="recipe-status-{recipe.id}"` and the row-1 checkbox references it via `aria-describedby`, so a screen reader announces *why* a disabled recipe is disabled (`0 / 2 at My Home`) rather than just "checkbox, disabled" — the association a sighted user makes spatially. Neither axe nor Biome has a rule for this, so it must be kept wired by hand; the id must stay unique per recipe because the cards render in a list

**Expand/collapse:** Layout only — does not affect check state or amounts. Items show as unchecked when first expanded (before the recipe checkbox is clicked). Expand/collapse state is preserved when Done or Cancel is confirmed — only session interaction state (servings, amounts, checked items) is reset.

**Per-item optional ingredients:** Each item in an expanded recipe has its own checkbox. Items with `defaultAmount > 0` start checked when the recipe checkbox is first clicked; items with `defaultAmount === 0` start unchecked. Users can toggle any item. Unchecked items are excluded from consumption.

**Amount adjustment:** Each item card shows ±buttons to adjust the per-serving amount. Step size is `item.consumeAmount`, falling back to `1` when it is not `> 0` — a ± increment must be non-zero to be usable, so an unconfigured item still steps by one. (The item detail form deliberately does the opposite: there an unset consume amount yields `step="any"` and no rounding, because a free-text field can simply accept what was typed. See `items/CLAUDE.md`.) Amount can be reduced to 0.

**Consumption calculation:** `totalByItemId[itemId] = servings × sessionAmounts[recipeId][itemId]` for each checked item with amount > 0, summed across all checked recipes.

**Only consumable items (owner decision 2026-11-26).** Cooking is only for consumable items. The page reads every recipe through `cookingRecipe(recipe, nonConsumableItemIds(items))` (`lib/recipeConsumables.ts`), in ONE `useMemo` at the top of `CookingPage` (`allRecipes` is the raw list, `recipes` the filtered one). So a non-consumable item is never listed, never counted ("A / T at {location}", empty, low stock, the sort by item count), never matched by search, and never sent to `consumeRecipes` (local or cloud). Since `feature/recipes-consumable-only` no write can make such a link and turning an item off deletes its links, so the filter is a safety net for old data; `consumeRecipes` refuses a non-consumable item in both modes (`NOT_CONSUMABLE`), and the Done dialog then shows `common.notConsumable`. A recipe whose only items are non-consumable reads "0 / 0 at {location}", is disabled and sinks below the divider. `totalByItemId` also requires each item to be in the recipe's current filtered items, so an item that turns non-consumable while the page is open is not consumed even when it was already checked. Do not add a second filter for this rule elsewhere on the page. The pantry recipe group view (`RecipeGroupView`) and the recipe page (`RecipeDetailView`) read recipes through the same two helpers. Tests: the `non-consumable items` describe in `cooking.test.tsx`, one cloud test in `cooking.cloud.test.tsx` (the mutation payload), E2E in `e2e/tests/consumable-items.spec.ts`. Design: `docs/features/items/2026-11-26-non-consumable-amount-design.md`, *Cooking is only for consumable items*.

**Unavailable items (active-location scoping, PR D):** Cooking reads `useItems()` (the full catalog joined with active-location stock). A recipe item **not stocked in the active location** has `stockId === undefined` and is treated as **unavailable**: dimmed by `ItemCard` itself (design guide `tokens/colors.mdx`, *Dimmed cards*; `cooking.tsx` must add no opacity of its own, or the two multiply) with a "Not stocked at {location}" note (`cooking.recipe.unavailable`), its checkbox disabled (`ItemCard disabled`), excluded from the recipe checkbox's auto-check / tri-state, and excluded from `totalByItemId` so it is never consumed. The set of available item ids is `availableItemIds`; `isItemAvailable(itemId)` gates `handleToggleItem`, `getDefaultCheckedItems`, and the toggle-all logic.

**Fully unavailable recipes are disabled.** When `availableRecipeItems.length === 0` (nothing in the recipe is stocked in the active location) the recipe `Checkbox` is `disabled` and the card's content (`CardContent`, not the `Card`) has `opacity-muted` (design guide `tokens/colors.mdx`, *Dimmed cards*). Before this the checkbox looked enabled but was inert — `handleToggleRecipeCheckbox` computed an empty `effectiveItemIds` set and did nothing. The chevron and the name link stay live so the user can still open the recipe and see *why* it is unavailable, and the checkbox's `aria-describedby` gives non-visual users the same reason (see Row 3 above). A recipe with no items at all falls into the same branch, which is correct: it has nothing to consume either.

**…and sink below a divider.** The recipe list is partitioned the same way the shopping vendor list is: recipes with something stocked here first, then a `ListSectionDivider` labelled `common.notStockedHere`, then the rest. Visibility/order and interactivity are **independent axes** — a sunk recipe is still `disabled`, still dimmed, and still carries its `aria-describedby` wiring; only its position changes. The partition runs after the sort as two `.filter` passes (order preserved within each section), in both data modes since PR 3b — see the cloud note below. **Both sections and the divider render as ONE keyed array** (bug #724, `docs/global/bugs/2026-12-27-bug-notes-panel-closes-slow-network.md`): a recipe moves from the lower section to the upper one when the items arrive after the recipes, and in two arrays React mounted its card again, which closed its open notes panel.

**Cloud mode runs the same location gate since PR 3b.** It used to bypass it — for the consumption path, not the items: cloud items have carried a `stockId` since PR 2, but `consumeRecipes` wrote the caller's **default** location's stock, so cooking would have consumed from a location this list was not scoped to. PR 3b Task 3 added `ConsumeRecipesInput.locationId` and Task 4 made it required and had the client send the active location, so `availableItemIds` is built from `items.filter(isStockedHere)` in both modes and a cloud recipe with nothing stocked here is disabled and sinks below the divider exactly as a local one does. Covered by `src/routes/cooking.cloud.test.tsx` and the cloud half of `e2e/tests/location-not-stocked-here.spec.ts`.

**`ItemCard` in cooking mode:**
- `showTags={false}` hides tags, vendors, and recipe badges
- `showTagSummary={false}` hides the "N tags · N vendors · N recipes" count summary
- `showExpiration` defaults to `true` — expiration is shown (relevant for ingredient freshness)
- `isAmountControllable` is true — ±buttons visible when item is checked
- `minControlAmount` defaults to `0` globally (changed from `1`) — minus disabled at 0, not 1
- `highlightedName?: React.ReactNode` — optional override for the item name display; used by cooking page to pass highlighted search matches

**URL search params** (validated by `validateSearch` on the route):
- `?sort` — `name` | `recent` | `count` (default: `recent`)
- `?dir` — `asc` | `desc` (default: `asc`)
- `?q` — search query string (default: `''`)
- `?expanded` — comma-separated expanded recipe IDs (default: `''` = all collapsed); derived via `useMemo` into `Set<string>`

**State** (in `CookingPage`):
- `expandedRecipeIds: Set<string>` — derived from `?expanded` URL param (not `useState`); which recipe cards are expanded; purely layout
- `sessionServings: Map<recipeId, number>` — integer ≥ 1, initialized to 1 on first interaction
- `sessionAmounts: Map<recipeId, Map<itemId, number>>` — per-serving amounts, initialized from `defaultAmount` on first interaction
- `checkedItemIds: Map<recipeId, Set<itemId>>` — initialized on first checkbox click (not on expand)

**State** (in `CookingControlBar`):
- `searchVisible: boolean` — whether the search input row is visible; initialized from `!!q`

**Cloud cooking sends the amount used, not final numbers (households H3b task B.6).** `handleConfirmDone` sends one `{ itemId, delta, logKey, logParams }` per item (since 2026-11-25 `logKey: 'cooking'` and `logParams: { recipes: [{ id, name, names }] }` (`names` since catalog names task W.6), and no `note`; see `i18n/CLAUDE.md`), where `delta` is minus the amount used (the inventory log's signed change, the same in both modes). It no longer computes `packedQuantity`, `unpackedQuantity` or the log `quantity`. The cloud server reads the stock row at the cook's location, locks it (`SELECT … FOR UPDATE`), applies the shared `consumeItem` and writes the log total with `getPackedTotal`, all in one transaction. Before B.6 two people cooking the same item from the same screen sent the same final numbers, and one use was lost. Local mode computes the same numbers as before, now inside `useConsumeRecipes` from the `localStock` the page passes (see `hooks/CLAUDE.md`). Any failure shows one toast, `cooking.consumeFailed`, and the dialog stays open. Before B.6 a failure showed nothing. **In cloud the page shows the new quantities right after Done** (issue #404, fixed 2026-11-24): `useConsumeRecipes` reads `PantryData` (for the cook's location) and `GetRecipes` again before it resolves. Until then the item cards kept the old amounts until the page mounted again, because the mutation returns no stock and the live `STOCK` event never reaches the tab that made the change. See `hooks/CLAUDE.md`.

**`lastCookedAt`:** When Done is confirmed, `lastCookedAt` is recorded on each Recipe that had at least one item checked. This timestamp drives the `recent` sort order.

**Files:**
- `src/routes/cooking.tsx` — main page
- `src/routes/cooking.test.tsx` — integration tests
- `src/routes/cooking.stories.tsx` — Storybook stories (Default, WithRecipes, Offline, WithCheckedRecipe, WithExpandedRecipe, NonConsumableIgnored, WithActiveToolbar, WithSearch, SortByRecent, SortByCount, StockStatusHealthy, StockStatusPartial, StockStatusUnavailable, NotStockedHereSplit, MemberReadOnly)
- `src/components/recipe/CookingControlBar/CookingControlBar.tsx` — second-row toolbar component

### The total view (sub-locations plan PR W2b)

What the person sees: design guide *Patterns › List Toolbars*, *Sub-locations in the list*.

- The page reads `useItemsInView()`: an item stocked anywhere in the tree is available.
  `CookingControlBar` gets `<ActiveSubLocationViewMenu />` as `viewMenu` (row 2, after expand all; the order is sort, search, expand all, Sub-locations). The
  recipe card says `cooking.recipe.availableInTree` / `unavailableInTree` on the total view.
- **Done:** the confirm's `PlaceChoiceList` (**Take from**) lists, for an item held by two or more
  places, `cookingPlaceChoices(line)`: the places with stock in expiry order (`dueDate`, the location
  itself has no fixed first place, no date last in tree order), all ticked at first. `cookPicks`
  holds the ticked ids per item. `cookingTakes(line, amount, activeLocationId, chosen)`
  (`lib/treePlaces.ts`) splits the amount over the ticked places in that order; what they lack goes on
  the first take. The "not enough" warning sums the ticked places. One item may become several
  `ConsumeRecipesItemInput` lines; a line at the active location names no place.
- `useConsumeRecipes` sends each line's `locationId`, and on the total view reads
  `pantryVariables(active, true)` again (`pantry`). Local: `localStock` holds one row per place, and
  `consumeRecipesBatch` writes each line at its place (`LocationNotInTreeError` for another tree).
- Tests: `cooking.subLocations.test.tsx` (local, real writes), `hooks/useConsumeRecipes.cloud.test.tsx`.
