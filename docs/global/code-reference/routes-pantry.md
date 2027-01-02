# Routes: Pantry, entity switcher, notes, list filters

> Full reference for part of `apps/web/src/routes/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### Pantry Page (`/`)

The pantry home page (`src/routes/index.tsx`) supports two display modes and three group-by views, all controlled by URL search params.

**Active-location scoping (PR D):** All seven pantry views read `useStockedItems()` (not `useItems()`), so the pantry shows **only items stocked in the active location** (those with an `ItemStock` row there); switching the active location via the `LocationSwitcher` re-scopes the list, and sorting/filtering operate on that scoped set. The **Add button** opens `NewItemDialog`, a combobox over the **full** catalog (`useItems()`) — selecting an existing item stocks it here via copy-on-add, creating a new one stocks it here. Since 2026-12-04 every item search's Create opens the same dialog too (search Create design, `docs/features/items/2026-12-04-search-create-add-item-design.md`): the pantry shelf view, the vendor cart and the four Settings Items tabs pass a `context` (see `components/CLAUDE.md`, `NewItemDialog`). Shopping carts and cooking are likewise active-location-scoped (see their sections).

**Groups with nothing stocked here sink below a divider (they are never hidden).** In all three group views a group whose item count is 0 — nothing stocked in the active location — still renders, but below a `ListSectionDivider` labelled `common.notStockedHere` ("N not stocked at {location}"). It replaces an earlier "hide at zero" behaviour on the same branch: a group that vanished gave no way to tell "empty *here*" from "gone". The shopping vendor list and the cooking recipe list apply the same rule (see their sections).

The partition runs **after** the existing sort, as two `.filter` passes, so order is preserved *within* each half and never overridden by a stocked-ness primary key — the shelf `order` sort in particular.

The predicate is simply `getItemCount(…) === 0` — **no `stockId` guard and no cloud bypass belong here.** These views read `useStockedItems()`, which is location-scoped in **both** modes since PR 2 (cloud derives it from `PantryData`, filtered to the items with a row in this location), so an empty group *is* the signal. Shopping and cooking differ only in that they read `useItems()` and therefore do need an explicit `stockId` check; their `isCloud` bypasses are gone as of PR 3b. (`ShelfGroupView` partitions on `getShelfItems(id).length`, which its `getItemCount` now delegates to — a selection shelf's raw `itemIds` is location-blind and counted items stocked elsewhere.)

The unfiled pseudo-cards split sink from hide:

| Card | At zero |
| --- | --- |
| `Unsorted` (shelf) | always renders — it is the only route to items on no shelf — and sinks below the divider |
| `No vendor` / `Not added to recipe` | hidden when nothing is unfiled **anywhere**; rendered below the divider when unfiled items exist but none are stocked here |

Telling those two cases apart needs the global catalog, which `useStockedItems()` cannot see. So `usePantryVendorGroups` and `usePantryRecipeGroups` (`hooks/usePantryGroups.ts`, which build the lists of `VendorGroupView` and `RecipeGroupView`) also run a `useItems()` query. The recipe list needs it for one more thing: to leave out the items that are not consumable.

**Select mode and bulk edit** (bulk edit items PR B, 2026-12-05; design
`docs/features/items/2026-12-05-bulk-edit-items-design.md`). The Pantry list and the shelf,
vendor and recipe detail views have a **Select** button, for a person with `canEditHere`
(a household `member` who is a participant here too, owner answer O4). Select mode is page
state: leaving the page, a save, a change of the active location, or losing `canEditHere` ends
it too. The bar, Cancel, Esc, and the **Select all shown** checkbox: design guide
`patterns/list-toolbars.mdx`, *Select mode*. What can be picked: every item stocked here, the
"Inactive here" rows included, and a pick that a later search or filter hides stays picked (O3).
The search tail is never picked (B4).
Edit opens `BulkEditDialog`; the "At {location}" fields write only at the active location,
the other sections write the item for every location. The two toolbar rows (`ListHeaderRows`) and
what each holds: design guide `patterns/list-toolbars.mdx`, *The two rows*. See `components-pantry-cart-shelf.md`, *Select mode and
bulk edit*, and `hooks-location-stock.md`, `usePantryBulkEdit`.

**The shelf, vendor and recipe views (with an `id`) have no bottom bar on a phone**: design guide `patterns/back-navigation.mdx`, *A page with a Back button has no bottom bar on a phone*. `isFullscreenPage` reads the search params for this. See `components-app-shell.md`, `Navigation`.

**URL search params** (validated by `validateSearch` on the route):
- `?groupBy` — `'shelf'` | `'vendor'` | `'recipe'` — switches to group view; absent = flat list view
- `?id` — entity ID for drill-down detail within a group view (e.g. `/?groupBy=shelf&id=<shelfId>`)

**View selection logic (in `index.tsx`):**
```
groupBy absent → PantryListView   (flat scrollable item list)
groupBy=shelf, id absent  → ShelfGroupView    (list of shelf group cards)
groupBy=shelf, id present → ShelfDetailView   (items on one shelf)
groupBy=vendor, id absent  → VendorGroupView   (list of vendor group cards)
groupBy=vendor, id present → VendorDetailView  (items for one vendor)
groupBy=recipe, id absent  → RecipeGroupView   (list of recipe group cards)
groupBy=recipe, id present → RecipeDetailView  (items in one recipe)
```

**View preference persistence** (`src/lib/viewPreference.ts`):
- `pantryViewPreference` key in localStorage — `'list'` | `'group'` (an old stored `'shelf'` reads as `'group'`); remembered across sessions
- `pantry-group-by` key in localStorage — `'shelf'` | `'vendor'` | `'recipe'`; last used group-by
- When switching from list → group: reads `getStoredGroupBy()` to restore last group-by
- When switching group-by: writes `setStoredGroupBy(g)` before navigating

**Toolbar controls (group views):**
- `LocationSwitcher` — leading; global active-location selector. Mounted on every pantry view (group + detail + flat list) with `className="lg:hidden"` — at `lg+` the sidebar copy takes over
- the notes button, before the "Manage X" button (see *Notes on Pantry, Shopping and Cooking* below)
- `ViewToggle` — switches between list and group views
- `GroupByToggle` — switches between shelf / vendor / recipe groupings (three icon buttons)
- "Manage X" button — entity-specific label ("Manage shelves" / "Manage vendors" / "Manage recipes" via `settings.{shelves,vendors,recipes}.manage`) links to `/settings/household/shelves`, `/settings/household/vendors`, or `/settings/household/recipes` depending on current group-by. Icon-only on mobile (`hidden lg:inline` for the text)

**Components** (each in the folder of its data: `src/components/item/PantryListView`, `shelf/`, `vendor/`, `recipe/`):
- `PantryListView` — flat item list with full toolbar (sort, filter, search, add)
- `ShelfGroupView` / `ShelfDetailView` — shelf-based grouping
- `VendorGroupView` / `VendorDetailView` — vendor-based grouping
- `RecipeGroupView` / `RecipeDetailView` — recipe-based grouping

**Files:**
- `src/routes/index.tsx` — route with `validateSearch` and view-switching logic
- `src/components/item/PantryListView/PantryListView.tsx` — flat list view
- `src/components/shelf/ShelfGroupView/ShelfGroupView.tsx`, `ShelfDetailView.tsx`
- `src/components/vendor/VendorGroupView/VendorGroupView.tsx`, `VendorDetailView.tsx`
- `src/components/recipe/RecipeGroupView/RecipeGroupView.tsx`, `RecipeDetailView.tsx`
- `src/lib/viewPreference.ts` — localStorage helpers for view/group-by persistence

**Search grows a tail on the flat pantry and shelf detail too (unified item search, PR B — built on the same `useItemSearchTailWiring` hook the cart page uses; see `hooks/CLAUDE.md`).**

- **`PantryListView` renders bucket 3 only.** `inGroupIds` is the FULL stocked-here set (`items`, from `useStockedItems()`) — every item the page could possibly render — so bucket 2 ("stocked here, absent from this page's list") is empty **by construction**, and the page passes neither `groupAction` nor `groupNote`. `hasTail` therefore only ever tracks bucket 3, and the empty-state guard is `sortedItems.length === 0 && !hasTail` — a search that used to look empty when nothing matched locally now shows what exists elsewhere. **`hasExactMatch` on the toolbar reads the GLOBAL catalog** (`hasExactGlobalMatch`), same #245 fix as the cart page. **It has three empty states, all translated**: `pantry.empty.*` for a pantry with no items at all, `SearchNoMatch` for a search that matched nothing (since 2026-12-10; `pantry.emptySearch.*` until then), and `pantry.emptyFiltered.*` for filters that exclude every item. The first is picked by `items.length === 0`; the other two are picked by `search.trim()`, inside the second arm of the ternary chain. **A search wins over filters**, because the displayed list itself is `search.trim() ? searchedItems : filteredItems` (design guide `patterns/search.mdx`, *When nothing matches*). The `pantry.emptyFiltered.*` keys arrived 2026-10-15 (both strings were hardcoded English before that) and `pantry.emptySearch.*` on 2026-10-18 — until then the filter wording showed in both cases, telling a user who had applied no filter to adjust filters they never set. See `src/i18n/CLAUDE.md`.
- **`ShelfDetailView` renders both sections, gated on the shelf's `type`.** `inGroupIds` is `inShelfItemIds` — the shelf's own already-location-scoped item set (unaffected by the delete of the old hand-rolled "Not in this shelf" block and its `outsideShelfSearchMatches` memo, which this tail replaces outright). Bucket 2's action depends on `shelf?.type`:
  | Shelf type | Bucket 2 | Why |
  | --- | --- | --- |
  | `selection` | `groupAction` — `t('items.searchTail.addToShelf')`, appends the item to `shelf.itemIds` | the only shelf type with a real "membership" to grant |
  | `filter` (satisfiable) | `groupAction` — `t('items.searchTail.addToShelf')`; the press always opens `ShelfFilterPicksDialog` for the user to pick per axis (one pick per tag type present in `filterConfig.tagIds` — the named tags and, since 2026-11-25, their child tags, indented — one vendor, one recipe), even when every unmet axis offers exactly one option — that axis is pre-selected by `defaultPicksFor` so Confirm is enabled immediately, but the dialog itself is never skipped (designer ruling, 2026-08-28: it is a double-confirm step, reversing PR D's original direct-apply bypass) | PR D — a plain button press alone carries no criteria to satisfy `matchesFilterConfig`'s AND-across-axes rule (OR within a tag type, AND between types/vendors/recipes), so the picker supplies them; **nothing else about the wiring changes** |
  | `filter` (unsatisfiable) | `groupNote` — `t('items.searchTail.notMatchingShelf')`, an inert line | `isFilterConfigSatisfiable` is false: a vendor or recipe axis in `filterConfig` names only a deleted entity, so no press could ever satisfy it — a tag axis is never unsatisfiable, since `matchesFilterConfig`/`deriveFilterAxes` silently drop dangling tag ids rather than treat them as a constraint |
  | `system` / `unsorted` (pseudo-shelf) | neither | no add path ever existed for these (`handleAddToSelectionShelf` used to early-return), and inventing one is out of scope |

  **A filter shelf can also have a Consumable rule** (shelf consumable PR B; design `docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`). `matchesFilterConfig` then keeps only consumable items, or only non-consumable items (`consumableRuleOf`; an item with no stored flag counts as consumable). The rule is one more axis, the FIRST one in `ShelfFilterPicksDialog`: "Mark as consumable" or "Mark as not consumable". A Not consumable shelf with recipe ids shows the `notMatchingShelf` note (`isFilterConfigSatisfiable` is false, C15). Each row's `blockedNote` follows two rules, in this order:

  | Rule | Row shows |
  | --- | --- |
  | C11: a Not consumable shelf, a consumable item tracked in a measurement unit | `pantry.quickUpdate.settings.consumableOnInfoTab` ("…use the item's Info tab."), no button. The Info tab converts the unit with the flag |
  | C16: the #437 note (a non-consumable item where the press would add it to a recipe) | `items.searchTail.notConsumable`, but only when the rule is NOT Consumable. On a Consumable shelf the dialog marks the item consumable first, so the recipe link is allowed |

  "Mark as not consumable" converts the item's stock at EVERY location it can read, with the Target and Refill fields of the dialog (C12, C29). `ShelfDetailView` builds the plan from `useItemStocks(item.id)` (only while the dialog is open for a consumable item on a Not consumable shelf), `useLocations()` and the recipes; Add is off until all three are there (C28). A create from the search on a Not consumable shelf writes `consumable: false`, so the new item shows on the shelf at once (C14). Since 2026-12-04 that create goes through Add Item, with the Consumable switch fixed to the shelf's rule (off for Not consumable, on for Consumable) and a line that says why; a selection shelf's create then appends the item to `shelf.itemIds`, as before.

  Bucket 3 (`Add to {location}`) is unconditional on every shelf type — it is group-agnostic, and promotes an item straight to bucket 1 when the shelf membership it needed turns out to already exist (e.g. an item already in `shelf.itemIds` but stocked only at another location).
- **Both surfaces build their tail card via a local `renderTailItemCard`, not the page's own `vendorMap`/`recipeMap`.** Those maps are keyed only over the page's already-scoped `items`/`inShelfItems`, but bucket 3 rows are exactly the items NOT in that set — so vendor/recipe badges are filtered directly from the global `vendors`/`recipes` lists per row instead. Small lists while a search is active, so this is not a perf concern.
- Cloud renders the same three sections as local (PR 2 Task 8): `useItemSearchTail`'s one isolated `isCloud` bypass is deleted, and `useAddItemToLocation` is dual-mode, so the wiring hook builds `addToLocationAction` in both modes.

**Vendor detail and recipe detail complete the five surfaces (unified item search, PR C — same `useItemSearchTailWiring` hook again).**

Both take `inGroupIds` from `inScopeItems` — the page's **pre-search**, location-scoped list, which is what `inGroupIds` is defined to be (`hooks/CLAUDE.md`). On these two views sourcing it from the post-search `displayedItems` happens to be an *equivalent mutant* (the only narrowing is the same name match the tail already applies), so no test can distinguish them; the call-site comments say so explicitly rather than letting a future reader mistake the passing test for a licence.

- **`VendorDetailView`'s bucket 2 has three cases, not one** — the same three-way split the cart page settled in PR A, reproduced exactly:
  | Page | Bucket 2 | Why |
  | --- | --- | --- |
  | `?id=` resolves to a vendor | `groupAction` — `t('items.searchTail.applyVendor', { vendor })`, appending the id to `item.vendorIds` via `useUpdateItem` | the additive membership this page is about |
  | `?id=unsorted` (the "No vendor" page) | `groupNote` — `t('items.searchTail.inVendors')`, naming the vendors that already hold the item (`normal-case`, per the vendor-name display rule) | its group is "items with **no** vendor", so a press would have to **strip every vendor** — destructive, the inverse of every other bucket-2 action |
  | `?id=` set but no vendor carries it (deleted, or a hand-typed id — `validateSearch` in `routes/index.tsx` passes `id` through unchecked) | neither | the vendor's name is *in* the button label, and pressing it would append a nonexistent id. A still-loading `useVendors()` is **not** this case: the `<LoadingSpinner />` returns before any tail renders |
- **`RecipeDetailView` is the only surface whose bucket-2 action mutates the GROUP, not the item.** Recipe membership lives on `Recipe.items: RecipeItem[]` (`packages/types`), so `t('items.searchTail.addToRecipe')` appends `{ itemId, defaultAmount: item.consumeAmount || 1 }` and writes the whole array back through `useUpdateRecipe` — the same shape `settings/household/recipes/$id/items.tsx` uses. **`|| 1`, never `?? 1`:** an item may legitimately carry `consumeAmount: 0`, and `defaultAmount: 0` means "optional, unchecked" in cooking, so `?? 1` would add an ingredient that silently does nothing. The test that pins this uses a `consumeAmount: 0` fixture — with `consumeAmount: 1` the two operators are indistinguishable and the assertion would be vacuous. The unsorted ("Not added to recipe") and unresolved-`?id=` cases mirror the vendor table above, with `t('items.searchTail.inRecipes')` (`capitalize` — recipe names *are* subject to the title-case convention, unlike vendor names) as the note.
- **The `isUnsorted` ruling: a `groupNote`, not silence.** The design's action table never covered these pseudo-groups. Passing *neither* was the other option — and it is what PR B chose for `system` shelves and the `unsorted` pseudo-shelf, where its own review flagged it as contradicting the feature's rationale: `ItemSearchTail` hides bucket 2 entirely when given neither, so those rows **silently vanish** and the page explains nothing. PR C therefore reuses the note shape the no-vendor cart already settled on rather than replicating that wart. Closing the same gap on `ShelfDetailView`'s `system` / `unsorted` branches is explicitly **not** PR C's — it is PR B's leftover, and PR D already touches that file.
- **Both views pass `sortTail`, like `PantryListView` and `ShelfDetailView`,** so the tail follows the page's own sort. **Known limit:** `useItemSortData` is keyed over `allItems` (stocked-here only), so a bucket-3 row has no entry in the sort maps. Under `stock`, `purchased` and `expiring` those rows compare equal and keep the tail's name order; only `name` reorders them. Widening the sort data is left out on purpose (see the comment above `useItemSearchTailWiring` in `ShelfDetailView.tsx`).
- **Neither view has create-from-search,** so neither destructures `hasExactGlobalMatch` — the #245 fix has no purchase on a toolbar that offers no create button. Both destructure `{ tailProps }` alone.
- **The empty state is gated `!hasTail && <post-search list>.length === 0`**, using the `hasTail` the wiring hook returns. These views render a flat sequence of sibling `&&` expressions inside one `<div className="flex flex-col gap-px">`, not a ternary chain, so PR B's short-circuit bug shape cannot occur here — the *additive* risk does: an ungated empty state would render "No items" **beside** the tail instead of yielding to it, which is exactly what `!hasTail` prevents. All five tail surfaces now use this same **guard** (`PantryListView`, `shopping/$vendorId`, and these three) **and**, since issue #267, the same two-message shape: the guard reads the **post**-search list and a nested ternary picks the message off the **pre**-search list. See the next paragraph for the history.

  These three were briefly gated `!trimmedSearch` instead (PR B for the shelf view, PR C for the other two), which **blanked the pane entirely** when a group had no items and the query matched nothing globally. PR C's review pass changed the guard to the **pre**-search count, which fixed that case and left a second one: a group that HAS items, searched for a query matching none of them, still rendered a blank pane — no list, no tail, no message (issue #267, `docs/features/pantry/2026-10-13-bug-group-search-no-match-blank-pane.md`).

  **Fixed 2026-10-13. Both halves are needed, and doing only one is a trap.** Widening the guard to the post-search list alone makes the block print "No items are assigned to this vendor" while items ARE assigned and merely do not match — a false statement in place of a blank pane. So the guard moved to the post-search list AND a second message was added, the arrangement `shopping/$vendorId.tsx` already shipped: one guard, a nested ternary on the pre-search count. The new copy lives in `pantry.detail.*` (`noMatch.title` plus a per-view sentence); the three blocks' previously hardcoded English moved into the same namespace at the same time.

  **All three views pick the no-match message off `isUnsorted`, and `ShelfDetailView` reads one more condition on top. None of these branches changes the guard.** Each view renders two different pages off one id: a real group, listing the items in it, and the `unsorted` page (`id === 'unsorted'`), listing the items in **no** group.

  - **`isUnsorted` picks the wording, in all three views.** "is assigned to this vendor" / "this recipe" / "is on this shelf" is false about every row of the `unsorted` page, so each `unsorted` page has its own key. Added 2026-10-14 for the shelf view and 2026-10-15 for the other two; before those dates each branch said "this {group}" on both pages.
  - **`trimmedSearch` picks the trigger, in `ShelfDetailView` only.** Its toolbar is `hideFiltersToggle={!isUnsorted}`, so on the `unsorted` page the list is also narrowed by the tag / vendor / recipe filters, with no search running, and a message naming a search would be wrong there.

  | View | Page | Trigger | Key |
  |---|---|---|---|
  | `VendorDetailView` | a real vendor | search | `pantry.detail.noMatch.vendor` |
  | `VendorDetailView` | `unsorted` ("No vendor") | search | `pantry.detail.noMatch.vendorUnsorted` |
  | `RecipeDetailView` | a real recipe | search | `pantry.detail.noMatch.recipe` |
  | `RecipeDetailView` | `unsorted` ("Not added to recipe") | search | `pantry.detail.noMatch.recipeUnsorted` |
  | `ShelfDetailView` | a real shelf | search | `pantry.detail.noMatch.shelf` |
  | `ShelfDetailView` | `unsorted` | search | `pantry.detail.noMatch.shelfUnsorted` |
  | `ShelfDetailView` | `unsorted` | filters, no search | `pantry.detail.noMatch.shelfUnsortedFilters` |

  **Only `ShelfDetailView`'s `unsorted` page has a filter case, so it is the only view with three keys.** A real shelf has no filters toggle at all, and with no search text and `!isUnsorted` the `displayedInShelfItems` memo returns `sortedInShelfItems` unchanged, so an empty displayed list implies an empty source list, which takes the empty-group branch instead. The vendor and recipe views pass `hideFiltersToggle={true}` on **both** pages and their `displayedItems` memo returns `sortedItems` unchanged with no search text, so their filter case cannot be reached either — two keys each.

  **Ten tests in `routes/index.test.tsx` pin this** — two per view, plus the shelf filter case, plus one `unsorted` search case per view. The three older ones were renamed to *"user sees the empty-group state…"*: their fixtures build a group with NO items, where the pre-search count is already 0, so they pass against the broken guard as well as the fixed one. The other seven build a group that HAS items; each fails when its own view's guard is reverted, and the four `unsorted` ones also fail when their view's `isUnsorted` branch is dropped.

### The entity switcher in the title (since 2026-12-05)

Design `docs/global/navigation/2026-12-05-entity-switcher-design.md`; design guide *Patterns › Entity Switcher*. The title of a Pantry shelf, vendor or recipe view (`/?groupBy=…&id=…`) and of a cart (`/shopping/$vendorId`) is an `EntitySwitcher` (`components/CLAUDE.md`), inside the page `<h1>`.

| Page | Rows, in the order of | A pick |
|---|---|---|
| a Pantry shelf, vendor or recipe view | the Pantry group list at the ACTIVE location (`usePantry…Groups().entries`), with the unsorted pseudo-group where that list shows it | `navigate({ to: '/', search: { groupBy, id }, replace: true })`. `routes/index.tsx` keys each detail view by its id, so Select mode, its picks and open dialogs start clean; search and filters are URL params and are dropped |
| a cart | the Shopping list Back goes to, in its sort (`useShoppingCartList` with `shoppingListSortForBack`; with no such list, most recent first), with "No vendor" where the list shows it | `navigate({ to: '/shopping/$vendorId', params, replace: true })`. `VendorCartRoute` keys `VendorCart` by the vendor id |

What a switch keeps, where Back goes after it, and who may switch: design guide `patterns/entity-switcher.mdx`, *The rules*. In code the tracker replaces the last entry (rule R6 on `/`, R4 on a cart), so the cart's Back (`backTarget`) and the browser's Back still go to the list. The Pantry views' **Go back** is a fixed link.

### Notes on Pantry, Shopping and Cooking (notes plan PR 7)

Design `docs/global/notes/2026-12-07-notes-design.md` (L2 to L11, 10.2 to 10.7); design
guide *Patterns › Notes*. A note is a short message for the people at the ACTIVE location.
Every page reads the notes of the active location only (`useLocationNotes`), and builds its
places with `useNotesPanel(places)` (`hooks/useNotesPanel.tsx`), which gives the button and
the panel.

| Page | Places, in order | Button | Panel |
|---|---|---|---|
| Pantry list (`PantryListView`) | location | row 1, before Add | `ListHeaderRows` `overlay` slot (over the list) |
| Pantry shelf / vendor / recipe group views | location | `Toolbar`, before the settings link | under the `Toolbar` |
| Pantry vendor / shelf / recipe view (`?id=`) | location, then `noteTargetOfGroup(kind, id)` (`unsorted` → `kind:none`) | row 1, after the title | `overlay` slot |
| Shopping list (`shopping/index.tsx`) | location | `Toolbar`, before the settings link | under the `Toolbar` |
| Cart page (`shopping/$vendorId.tsx`) | location, then `noteTargetOfGroup('vendor', vendorId)` (`no-vendor` → `vendor:none`) | row 1, before the settings link | `overlay` slot; the viewer's `ReadOnlyNote` stays in `note` |
| Cooking | location | row 1, before the settings link | `overlay` slot; the viewer's note stays in `note` |
| Cooking recipe card | `recipe:<id>` | the card header, before the chevron (`NotesPlaces`, a render prop, because the cards are a list) | BELOW the card, full width, in the list (`placement: 'inline'`), so it pushes the items and the next recipes down; the items stay collapsed |

- **Where the panel opens:** design guide `patterns/notes.mdx`, *Where the panel opens*. In
  code every panel opened from a top bar (all rows above but the last) is
  `NotesPanel placement="overlay"`, and the Cooking recipe card's panel is `inline`.
- **Headings** name the location: design guide `patterns/notes.mdx`, *The notes panel*
  (`NoteHeading`).
- **The vendor, shelf and recipe Settings pages show the same notes** in a **Notes** tab,
  at every location the person has a role at (since 2026-12-12; L4 narrowed). See
  `settings/CLAUDE.md`, *The Notes tab*.
- **The Pantry "No vendor" view and the No vendor cart share `vendor:none`** (L2, L3, T13):
  both group ids go through `noteTargetOfGroup` (`@p1i/types`). Cooking has no
  "Not added to recipe" card, so `recipe:none` shows on the Pantry view only.
- **Card marks**: the group cards (`GroupCard` `mark`, `ShelfList` `getMark`) and the cart
  cards (`VendorCartCard` `mark`) show `NoteMark` when the place has a note at THIS location
  (`useNotedTargets`). A note of another location never marks a card here (T17).
- **Descriptions and links in the panel** (notes descriptions PR B, design
  `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`, P1 to P12; this
  reverses notes decision D9). The order, the fold and the line between notes and
  descriptions: design guide `patterns/notes.mdx`, *The notes panel*. Each `NotesPlace` takes
  an optional `about` (`aboutOf(row, name)`, `lib/noteAbout.ts`), shown by one `NoteAbout`
  block per place (a vendor's links through `LinkList`). Every top bar panel gets its location place from
  `useLocationNotesPlace()`, which carries the ACTIVE location's description. The cart page
  and the Pantry vendor view pass the vendor (description and links), the shelf and recipe
  views their row, the Cooking card its recipe. The "none" groups (`vendor:none`,
  `shelf:none`, `recipe:none`) pass nothing (P4).
- **Who**: `useActiveLocationRights().canEditHere` writes; a viewer reads and sees the
  button when a note OR a description or link shows (`hasAbout`, P7). The panel says
  `notes.readOnly` only for a KNOWN viewer (`isViewerHere`) and only when a note shows
  (a description is not a note), never while the roles load or for a person with no role.
- **A location switch closes the panel** and drops every draft (review of PR 7). Since
  2026-12-13 the person's own switch asks first while a draft is unsaved (below); the
  app's own move off a lost or deleted location does not ask. The panel
  remembers the location it was opened at (`openAt`), is keyed by it, and every save is
  bound to it, so a draft typed at Home is never saved at Cabin.
- **An unsaved draft asks first** (gap G4, since 2026-12-12; design guide `patterns/notes.mdx`,
  *Where the panel opens*). `useNotesPanel` keeps the
  cards whose draft differs from the saved note (`NotesPanel`'s `onDirtyChange`). Closing
  the panel (the button, Escape, the backdrop) then opens `NoteDraftGuard`'s dialog
  instead; a route change or a page close is blocked while the panel holds a draft. The
  dialog names the active location. **A location switch asks too** (gap G4 follow-up,
  owner request 2026-12-13): the panel passes `blockLocationSwitch` to `NoteDraftGuard`,
  which registers a blocker with `useLocationSwitchBlocker` (`hooks/useActiveLocation.tsx`).
  `ActiveLocationProvider.setActiveLocationId` asks every blocker before it switches, so
  every switcher is covered (both `LocationSwitcher` variants, and the import's "switch to
  the new location"). Cancel keeps the location and the draft; Discard switches. The
  provider's fallback (a lost or deleted location, a data mode change) never asks.
- **Empty and filled:** what the icon and the name say is in the design guide
  `patterns/notes.mdx`, *The notes button* and *The card mark*. In code: `NotesButton` takes
  `hasNote`, uses `notes.buttonEmpty` / `notes.buttonForEmpty` when it is false, and sets
  `data-note-state` to `empty` or `filled`.
- **The dot**: `lib/noteSeen.ts` (`notes-seen` in `localStorage`, per device). A note is
  new when its `updatedAt` differs from the stored one and it is not `updatedBy.isMe`.
  Opening the panel marks the shown notes seen (also a note that changes while open); a
  save marks the saved note seen. Local notes have no author, so only an imported note
  can show the dot there.
- **The checkout confirm** (design guide `patterns/notes.mdx`, *The checkout confirm*): ticking
  **Clear the note** keeps the `updatedAt` of the note shown then, and `checkout` gets it as
  `clearNoteUpdatedAt` (L11).
- **Delete confirms** (Settings › Locations, Vendors, Recipes, Shelves, and the vendor,
  recipe and shelf pages) add `notes.deletedToo` when the delete removes a note, at ANY
  location (`NotesDeletedToo` inside the dialog, `useNotesDeletedWith`; in cloud the server
  counts, so a note at a location this device never opened counts too, gap G7 closed
  2026-12-09; design guide `patterns/notes.mdx`, *Delete confirms*). The line can appear a
  moment after the dialog opens; Delete is never blocked.
  `VendorCard`, `RecipeCard` and `LocationList` take it as a `deleteNote` slot.
- Tests: `routes/index.pantryNotes.test.tsx`, `routes/shopping/notes.test.tsx`,
  `routes/shopping/$vendorId.checkout.test.tsx` (*the cart note*), `routes/cooking.notes.test.tsx`,
  `routes/settings/household/deleteNotes.test.tsx`; E2E `e2e/tests/notes.spec.ts` (local and
  cloud).

### The total view (sub-locations plan PR W2)

What the person sees: design guide *Patterns › List Toolbars*, *Sub-locations in the list*.

- The four Pantry list and detail views pass `<ActiveSubLocationToggle />` as `ItemListToolbar`'s
  `viewMenu`: row 2, after search and relations (moved from row 1 in PR W2b). Select stays on the right. It renders nothing on a location with no sub-locations.
- **The source is `useStockedItems()`.** On the total view it gives `mergeTreeStock` lines
  (`lib/treeStock.ts`), so every page built on it (the list, the three group lists and the three detail
  views, the filters, the search, Select mode) counts an item stocked ANYWHERE in the tree. Nothing in
  the pipeline below changed. `useItems()` (the search tail's catalog) stays the own view.
- **Quick edit:** each view gets `item`, `places` and `onSelectPlace` from `useQuickUpdatePlace(line)`
  and passes `item` to `useQuickUpdateSave`. The save writes `item.locationId`, the picked place only.
- **Notes** stay the active location's own (`useLocationNotesPlace`): a sub-location's notes are not
  shown on the total view (N7). Pinned in `routes/index.totalView.test.tsx`.
- Shopping and Cooking use the total view since PR W2b (`routes-shopping.md`, `routes-cooking.md`).
  **Known gap:** Select mode's "At
  {location}" fields write the ACTIVE location's own rows, also for a line whose stock is in a
  sub-location.

### Item List Filter Pipeline

All item list pages (pantry, shopping, tag/vendor/recipe items tabs) use a two-branch filter pipeline. Search and filters are mutually exclusive — they never combine:

```typescript
// Branch A: search only (no filters, all items). Since catalog names PR 4
// task D.4 a search matches ANY name of the row, in every language
// (`rowNameIncludes`, lib/catalogNameRows.ts), not only the shown one
const searchedItems = items.filter((item) => rowNameIncludes(item, search))

// Branch B: all URL-param filters, no search
const tagFiltered = filterItems(items, filterState)
const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
const filteredItems = filterItemsByTrackingUnit(
  filterItemsByConsumable(
    filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes),
    consumableFilter, // since consumable items PR 2: 'all' keeps every item
  ),
  trackingUnitFilter, // since 2026-12-06: { kind: 'all' } keeps every item
)

// Converge at sort — `search.trim()` guards whitespace-only input. The name
// sort uses the shown name in the app language (Zhuyin in TW), then the id;
// `language` is a required argument (useAppLanguage())
const sortedItems = sortItems(search.trim() ? searchedItems : filteredItems, ..., language)
```

**`sortItems` gives equal items one fixed order: by name, then by id** (since 2026-11-30).
Since catalog names PR 4 the name is the SHOWN name, compared with the app language's
collator (`compareRowsByName`, Zhuyin for TW), then the id.
Before, equal items kept the order they arrived in. In cloud that is the server's row
order, and the `items` query has no `ORDER BY`, so a refetch could list the same items in
another order. With the default `expiring` sort every item with no expiry date is equal,
so the cards moved, and Chrome's scroll anchoring moved the scroll with them (a list
restored to the bottom jumped to the top). Local mode changes too: equal items were in
Dexie id order and are now in name order. See
`docs/features/pantry/2026-11-30-bug-pantry-scroll-jumps-on-refetch.md`.

**The exact match that hides Create** reads every name too (`rowNameEquals`): typing "Milk"
in a TW app hides Create when 牛奶 holds `en: 'Milk'`. What a search finds and shows: design
guide `patterns/search.mdx`, *The rules*.

**Cart page (`shopping/$vendorId`):** both branches start from `vendorScopedItems` (the items of this vendor that are stocked here), not from all items. So there is no `filterItemsByVendors` step, and the page has no vendor dropdown in the toolbar.

**ItemCard active filter badges:** `ItemCard` accepts `activeVendorIds?: string[]`, `activeRecipeIds?: string[]`, and `activeTagIds?: string[]`. When a badge's ID is in the active set, it renders highlighted. All item list pages that show tags (pantry, tag/vendor/recipe items tabs) pass all three props derived from `selectedVendorIds`, `selectedRecipeIds`, and `Object.values(filterState).flat()`.

- `activeVendorIds` / `activeRecipeIds` — badge renders filled `neutral` variant instead of `neutral-outline`
- `activeTagIds` — badge renders bold `x` variant instead of tint `x-tint` variant; defaults to tint when not provided

**`ItemFilters` dropdown behavior:**
- Render order: Consumable dropdown → Unit dropdown → vendor dropdown → recipe dropdown → tag type dropdowns → Edit link
- The Consumable dropdown (`ConsumableFilterDropdown`, All / Consumable / Not consumable) shows on every list that shows `ItemFilters`: pantry, shelf page, cart page, the four settings item lists. It is a URL filter like the others (`f_consumable`), and a choice other than All counts as an active filter. Each page applies `filterItemsByConsumable` in Branch B, after the recipe filter; `ItemListToolbar`'s "Showing N of M" count does the same
- The Unit dropdown (`TrackingUnitFilterDropdown`, since 2026-12-06; design `docs/features/items/2026-12-06-tracking-unit-filter-design.md`) shows on the same lists. All / Packages / one choice per measurement unit in use. URL param `f_unit`: `package`, or the unit's whole name map, lower case, as `en:g|tw:克` (`trackingUnitParam` in `lib/trackingUnitFilter.ts`), so a language change keeps its meaning. Each page applies `filterItemsByTrackingUnit` LAST in Branch B, after the Consumable filter, and so does the "Showing N of M" count. A choice other than All is an active filter (the settings item lists' empty note checks `trackingUnitFilter.kind !== 'all'`). Its goal: Consumable + one unit, then Select all shown, makes Bulk edit show Unpacked (`unpackedAllowed`)
- The Effects dropdown (`EffectFilterDropdown`, plan PR N5; design guide `patterns/nutrients-and-effects.mdx`, *The effect filter*) comes after Recipes. URL params `f_effects` (`<effect ref>:<direction>`, comma list) and `f_evidence` (`review` or `authorised`). It is the LAST step of Branch B, after the Unit filter: `useEffectFilter().filter(list)` keeps the matching items in ONE list in the normal order; an item with links in both directions shows both badges (owner review of PR #707, round 2). The shelf page filters only on `unsorted` (the one with filters). `ItemListToolbar` counts that list in "Showing N of M" and shows no other line (no count line, no caution line). The menu's count per choice is `effectChoiceCounts` over the items with the tag filters applied (`ItemFiltersDb`, one `useAllItemNutrients` read). On the Settings Items tabs the Both ways rows are split into `bothAssignedItems` and `bothUnassignedItems`, like the main list
- Tag badges inside tag type dropdowns: unselected tags render with `${color}-tint` variant (light), selected tags render with `${color}` variant (solid)
- Vendor and recipe dropdowns include a "Manage X" link at the bottom (always visible, with Pencil icon): "Manage vendors" (`settings.vendors.manage`) → `/settings/household/vendors` and "Manage recipes" (`settings.recipes.manage`) → `/settings/household/recipes`
