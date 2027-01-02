# Routes

This file holds the code rules for the pages and an index. It covers Pantry, Shopping, Cooking,
Join and Onboarding. Item and Settings pages have their own `CLAUDE.md` (see the index).

- **Code details are in `docs/global/code-reference/routes-*.md`** (5 files: page layout, state,
  traps, tests). **Before you change a page, read its section there.** From the repo root:
  `grep -n '^#' docs/global/code-reference/routes-*.md`, then read only that part.
- **When you change a page, update its section there.** Change this file only when a rule or the
  index changes.
- Keep new detail, history, dates and reasons out of this file.
- Hook rules are in `apps/web/src/hooks/CLAUDE.md`, component rules in
  `apps/web/src/components/CLAUDE.md`. They are not repeated here.

Paths like `lib/` and `hooks/` mean `apps/web/src/lib/` and `apps/web/src/hooks/`.

## Design rules

**The design guide is the single source of truth for what the user sees and why.** Read the page
before you change a screen. Do not repeat its rules here or in the reference docs. Paths are under
`apps/design/src/content/docs/`.

| Topic | Page, *section* |
|---|---|
| what a role sees: hidden, disabled, read only, the note that says why | `patterns/permissions.mdx` |
| header rows, lines between them, the settings button, Sort by | `patterns/list-toolbars.mdx` |
| filter row, Select mode | `patterns/list-toolbars.mdx`, *The filter row*, *Select mode* |
| what a search finds, Escape, IME keys, a search with no result | `patterns/search.mdx` |
| the title as a switcher | `patterns/entity-switcher.mdx` |
| where Back goes, page levels, pages with no bottom bar | `patterns/back-navigation.mdx` |
| notes panel, button, dot, card mark, checkout confirm | `patterns/notes.mdx` |
| icon or text on a top bar button, Cancel | `components/button.mdx` |
| confirm dialogs | `components/dialog.mdx`, *Confirms* |
| how an item or recipe not available at a location looks | `tokens/colors.mdx`, *Dimmed cards* |
| page height and layouts | `tokens/layout.mdx` |
| name the location in a text | `voice-tone/copy-guidelines.mdx` |

### Active-Location Scoping

One **active location** scopes every page with stock. It comes from `useActiveLocation()`
(`ActiveLocationProvider` in `__root.tsx`), and is stored per mode under
`active-location-id:local` and `active-location-id:cloud`.

| Page | What the active location decides |
|---|---|
| Pantry (`/`) | which items show: `useStockedItems()` |
| Shopping, cart | which carts exist (one per location and vendor), which items show, and where checkout writes |
| Cooking | which recipe items can be used |
| item Stock tab | nothing: it pages over ALL locations (`items/CLAUDE.md`) |
| Settings pages | nothing: the catalog is global |

- **The location id is part of every stock, cart and log query key** (local) and of the variables
  (cloud). Keys: `['items', 'stocked', { locationId }]`, `['cart', 'vendor', vendorId, { locationId }]`.
- **`useItems()` returns every global item.** An item not stocked here has no `stockId`, and its
  zeros are not real stock. A page that reads `useItems()` must check `isStockedHere`
  (`lib/quantityUtils.ts`). A page that reads `useStockedItems()` needs no check.
- Do not add a mode branch (`isCloud`) for location scoping. Both modes work the same way.
- Settings Items tabs never write stock: no numbers on the card, and create with
  `catalogOnly: true`.
- **A write to several rows is atomic in both modes:** one Dexie transaction in local mode, one
  GraphQL mutation in cloud mode. Never a loop of mutations.
- Put `<LocationSwitcher className="lg:hidden" />` first in the toolbar. From `lg` up the sidebar
  has the switcher.
- **A group with nothing stocked here is never hidden.** It goes below a `ListSectionDivider`
  (`common.notStockedHere`). Split AFTER the sort with two `.filter` passes, so the sort stays
  inside each half. This holds for the Pantry groups, the Shopping list and the Cooking recipes.
- The "No vendor" and "Not added to recipe" cards are hidden only when no such item exists at ANY
  location. The Pantry "Unsorted" shelf always shows.

### No locations (cloud, households H5 task F.7)

- A cloud person can have no location. Wrap a page that needs one in `NoLocationsGate`, and make
  the page its CHILD, so no hook of the page runs. Pantry, Shopping, the cart, Cooking, and the
  item Stock and Log tabs do this.
- "No location" means a loaded, EMPTY list. `undefined` means loading or a failed read.
- Local mode always has a location.

### Read-only views by role (cloud, households H5)

- Two separate checks. Catalog writes: `usePermissions().canEditCatalog`. Stock, carts and
  cooking: `useActiveLocationRights().canEditHere`. A create that also stocks the item needs
  both: `useCreateHere()`.
- The app only hides. The server checks every write.
- Show a "why" note only when the role is known: `roleKnown && !canEditCatalog` for a member,
  `isViewerHere` for a viewer.
- A location viewer keeps the cart and cooking checkboxes and amounts, disabled, with the note in
  `aria-describedby`. Cancel and Done are not rendered.
- **These are NOT catalog writes, so a member keeps them:** picking an existing item in Add Item,
  `Add to {location}` in the search tail, cooking, and marking a recipe as cooked.
- `bootstrapCarts` runs only where the person is `participant` or higher.

**The full list, page by page,** for a member and for a viewer:
[routes-location-roles-household.md](../../../../docs/global/code-reference/routes-location-roles-household.md),
*Read-only views by role*. Update it when you add a control that writes.

### Pantry Page (`/`)

- `?groupBy` (`shelf`, `vendor`, `recipe`) and `?id` choose the view in `index.tsx`. Detail views
  are keyed by `id`, so a switch starts clean.
- The last view is stored in `pantryViewPreference` and `pantry-group-by`
  (`lib/viewPreference.ts`).
- The group lists come from `usePantryShelfGroups`, `usePantryVendorGroups` and
  `usePantryRecipeGroups`. The title switcher uses the same hooks. Do not build a second list.
- **Select mode and bulk edit:** `usePantryBulkEdit`, on the Pantry list and the three detail
  views, only with `canEditHere`. The "At {location}" fields write only at the active location. The
  other fields change the item at every location.
- Every item search opens `NewItemDialog` for Create. A page with a special need passes `context`.
- **The total view** (a location with sub-locations, "Include sub-locations"): `useStockedItems` gives one
  line per item of the whole tree, so groups, filters and search count an item stocked anywhere in
  it. Quick edit writes one place only. Details: `routes-pantry.md`, *The total view*.
  Shopping and Cooking read `useItemsInView()` (the catalog with the tree's lines). A checkout always
  writes to the cart's location; a cook line names its place (`lib/treePlaces.ts`). Details: `routes-shopping.md` and
  `routes-cooking.md`, *The total view*.

**The search tail** (Pantry list, three detail views, cart) uses `useItemSearchTailWiring`:

- `inGroupIds` is the page's own list at this location BEFORE the search.
- `hasExactMatch` on the toolbar reads the GLOBAL catalog (`hasExactGlobalMatch`). With the visible
  list, Create would make a second item with the same name.
- The empty state needs `!hasTail` and the list AFTER the search to be empty. Pick the message with
  the list BEFORE the search. Both halves are needed. An `unsorted` page has its own message keys
  (`pantry.detail.noMatch.*`).
- What the "not in this list" rows can do:

| Page | Action |
|---|---|
| vendor view, cart | `groupAction`: add this vendor to the item |
| recipe view | `groupAction`: add the item to `Recipe.items`. Default amount is `consumeAmount \|\| 1`, never `?? 1` |
| selection shelf | `groupAction`: append to `shelf.itemIds`. Keep the "already there" check, or a second press adds the id twice |
| filter shelf | `groupAction` always opens `ShelfFilterPicksDialog`. When `isFilterConfigSatisfiable` is false: `groupNote` |
| "No vendor", "Not added to recipe" | `groupNote` only. An action would have to remove every vendor or recipe |
| system shelf, Unsorted shelf, an id that names no row | neither |

### The entity switcher in the title

- `EntitySwitcher` goes inside the page `<h1>`. A pick navigates with `replace: true`.
- Its rows come from the same hook as the list page: `usePantry…Groups()` or
  `useShoppingCartList` with `shoppingListSortForBack`.

### Notes on Pantry, Shopping and Cooking

- Build the button and the panel with `useNotesPanel(places)`. The first place is
  `useLocationNotesPlace()`. A vendor, shelf or recipe place uses `noteTargetOfGroup(kind, id)`,
  which also maps `unsorted` and `no-vendor` to the "none" note. A list of cards uses
  `NotesPlaces`.
- **Toolbar order:** the notes button comes before the settings link, and the settings link stays
  last (Done → Notes → settings on the cart and Cooking).
- A panel opened from a `ListHeaderRows` page goes in its `overlay` slot. A `Toolbar` page renders
  it under the `Toolbar`. A card in a list passes `placement: 'inline'`.
- Pass `about` (`aboutOf`, `lib/noteAbout.ts`) so the panel shows descriptions and links. A "none"
  group passes nothing.
- **Every save goes to the location the panel was opened at.** A draft typed for one location is
  never saved at another.
- **An unsaved draft asks before it is lost:** `NoteDraftGuard` for closing, a route change and a
  page close, and `useLocationSwitchBlocker` for a location switch. `setActiveLocationId` asks every
  blocker. The provider's own move off a lost location does not ask.
- A card mark (`NoteMark`) shows only for a note at THIS location (`useNotedTargets`).
- Checkout sends `clearNoteUpdatedAt`, the time of the note shown when the box was ticked, so a
  newer note is not cleared.
- The "new" dot is stored in `notes-seen` (`lib/noteSeen.ts`), per device.
- On the cart page `about` is a list: the vendor's block, then the cart's own description
  (`cartAboutOf(cart, { vendor, location }, t)`). It never fills the icon. Detail: the notes as-built doc,
  *Cart description*.

### Item List Filter Pipeline

Search and filters never combine. Every item list page uses this order:

```typescript
// Branch A: search only. It matches ANY name of the row, in every language
const searchedItems = items.filter((item) => rowNameIncludes(item, search))

// Branch B: filters only
const tagFiltered = filterItems(items, filterState, tags)
const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
const filteredItems = filterItemsByTrackingUnit(
  filterItemsByConsumable(
    filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes),
    consumableFilter,
  ),
  trackingUnitFilter,
)

// Both branches end in the sort
sortItems(search.trim() ? searchedItems : filteredItems, ..., language)
```

- A new filter goes in Branch B, and in the "Showing N of M" count of `ItemListToolbar`.
- The Effects axis is the LAST step of Branch B: `useEffectFilter().filter(filteredItems)`
  keeps the matching items, in ONE list in the normal order (no "Both ways" section). Pass
  `effect={effect.entryOf(item.id)}` to `ItemCard`.
- `search.trim()` decides the branch. Use the same test to pick the empty message.
- The cart page starts both branches from `vendorScopedItems` and has no vendor filter.
- `sortItems` gives equal items one fixed order (shown name, then id). Keep it: without it a
  refetch moves the cards and the scroll position.
- Filters live in the URL as `f_…` keys (`useUrlSearchAndFilters`).
- Pass `activeVendorIds`, `activeRecipeIds` and `activeTagIds` to `ItemCard`, so it marks the
  badges that are filtered on.

### Shopping Page

- Files: `shopping.tsx` (only an `<Outlet />`), `shopping/index.tsx` (the list),
  `shopping/$vendorId.tsx` (one cart).
- The URL part `no-vendor` means `vendorId: null`.
- A cart id is `${locationId}:${vendorId | 'no-vendor'}`. Read it with `parseCartId`, never by
  prefix. The URL names only the vendor, so the same URL is another cart at another location.
- `ActiveLocationProvider` makes the carts up front. `getCart` and `useVendorCart` only read.
- The list, its order and the "not stocked" split come from `useShoppingCartList(sort, dir)`.
- The counts on the cart cards are for the active location (`useVendorCartCounts`). Settings ›
  Vendors shows global counts (`useVendorItemCounts`). Different numbers there are correct.

#### Vendor cart page: `/shopping/$vendorId`

- The list is this vendor's items, or the items with no vendor, then `isStockedHere`. Inactive rows
  use `isInactiveHere`.
- The checkbox means "in the cart". The amount means "buy this many". Amount 0 is allowed: the row
  stays and is not bought (`isBeingBought`).
- **A tick adds 1 pack at once.** Keep the row pending until `useAddToCart` resolves, or a fast
  second tap adds a second pack.
- The amount is set only in `CartAmountDialog`. Mount it only while open. A failed save keeps the
  dialog and the typed number.
- **Checkout sends EVERY cart row being bought, also the rows a search or filter hides**, as
  `{ cartItemId, quantity }`, and no stock total. On `CART_CHANGED` (`isCartChangedError`) nothing
  was written: close the dialog and show `shopping.cartChanged`. On any other error keep the dialog
  open.
- The log row is data, not text: `logKey` `PURCHASE_LOG_KEY` with `PurchaseLogParams`. Never send a
  `note`.
- `Add to {location}` in the search tail only stocks the item. It must not add the vendor too.
- The default sort is Stock, ascending (`useSortFilter('shopping', …)`, stored in
  `shopping-sort-prefs`).

### Cooking Page

- **Only consumable items are cooked.** `cookingRecipe(recipe, nonConsumableItemIds(items))`
  (`lib/recipeConsumables.ts`) filters every recipe once, at the top of `CookingPage`. Do not add a
  second filter.
- **An item not stocked here is never consumed.** `availableItemIds` must gate the item checkbox, the
  recipe checkbox, the default picks and `totalByItemId`. A recipe with no available item is
  disabled.
- `totalByItemId` is servings × the amount per serving, for checked items only. It also drops an item
  the recipe no longer lists.
- **Done sends the amount used, not a total:** one `{ itemId, delta, logKey, logParams }` per item,
  with `delta` = minus the amount. The server computes the new stock in one transaction. With final
  numbers, two people who cook at once would lose one use.
- A failure keeps the Done dialog open and shows `cooking.consumeFailed`, or `common.notConsumable`.
- The step of `+` / `−` is `consumeAmount` when it is above 0, else 1.
- Expanding a recipe never changes checks or amounts. `?sort`, `?dir`, `?q` and `?expanded` are in
  the URL. Checks, servings and amounts are page state.
- Keep the recipe checkbox's `aria-describedby` on `recipe-status-{recipe.id}`. It says why the box
  is disabled. axe and Biome do not check it.

### Join Page (`/join/$token`)

- After `joinHousehold`, call `switchToHousehold(id, { to: '/' })`. Never reload the join page: the
  invite is used, so it would say "no longer valid".
- A new person must not be sent away from the link. Keep the `/join/` exception in
  `shouldRedirectToOnboarding`, `NoHouseholdGate` and `isCopyPromptPausedPath`.
- `/sign-in` and `/sign-up` pass the path on through `safeRedirectPath` (`lib/safeRedirect.ts`).
  Never check a redirect only with "starts with `/`".
- In local mode, **Sign in to join** sets only `data-mode`. Never set `migration-strategy` or
  `migration-prompted` there.
- E2E has no Clerk. Test a change to the sign-in flow by hand.

### Switching household and the stale tab (cloud, households H7a)

- Change the household only with `switchToHousehold(id, { to })` (`apollo/householdGuard.ts`). It
  clears the Apollo cache in memory and in `Player1InventoryCloudCache`, removes
  `active-location-id:cloud`, and loads a new page.
- `HouseholdChangeGuard` acts only on a `GetHousehold` answer from the server, never from the cache.
- Every request carries `x-household-id`, the household this page shows (`getShownHouseholdId()`).
  On `HOUSEHOLD_CHANGED`, `recoverFromHouseholdChange()` moves the tab, and the failed write is not
  sent again.
- Cart, stock and log writes check the location role, so they never answer `HOUSEHOLD_CHANGED`.
- A story that mounts a cloud page must call `cloudRoleStorySetup`, or the guard reloads Storybook.

### No household (cloud, households H5b task G.8)

- `NoHouseholdGate` wraps the `<Outlet />` in `__root.tsx`. It reads
  `useHousehold().errorCode === 'NO_HOUSEHOLD'`, never `isError`: offline is not "no household".
- The gate is off on `/join/…`, `/sign-in` and `/sign-up`.
- When it first shows, it calls `forgetHousehold()`, then refetches the active queries. Both are
  needed: clearing the cache does not change what a mounted query shows.
- The gate has no story: it would clear the real cloud cache.

### Onboarding Page

- `OnboardingRedirect` must stay INSIDE `ActiveLocationProvider` in `__root.tsx`. Outside it, a new
  cloud account is never redirected.
- `shouldRedirectToOnboarding` never redirects from `/join/…` or a Settings page, nor in cloud mode
  while offline. An import empties the catalog for a moment and must finish on its page.
- `e2e-skip-onboarding` (tests) and `onboarding-dismissed` (**Start from scratch**) turn the redirect
  off.
- **Never import `@/data/template` statically.** Use `lib/templateLoader.ts`
  (`lib/templateLoader.guard.test.ts` checks it).
- Onboarding writes through the same plan and writer as Settings › Add from template
  (`lib/addFromTemplate.ts`).

## Index

| Page or topic | Files | Reference |
|---|---|---|
| active location, no locations, roles page by page, household switch, stale tab, no household | `__root.tsx`, `components/location/`, `components/household/`, `apollo/householdGuard.ts` | [routes-location-roles-household.md](../../../../docs/global/code-reference/routes-location-roles-household.md) |
| Pantry, search tail, filter shelves, entity switcher, notes, filter pipeline, `ItemFilters` | `index.tsx`, the views in `components/item/`, `recipe/`, `shelf/`, `vendor/` | [routes-pantry.md](../../../../docs/global/code-reference/routes-pantry.md) |
| Shopping list, cart, amount dialog, checkout | `shopping.tsx`, `shopping/` | [routes-shopping.md](../../../../docs/global/code-reference/routes-shopping.md) |
| Cooking: toolbar, recipe card, page state, search, consumption | `cooking.tsx`, `components/recipe/CookingControlBar/` | [routes-cooking.md](../../../../docs/global/code-reference/routes-cooking.md) |
| Join, sign-in and sign-up, household guard, onboarding, template data | `join/$token.tsx`, `sign-in.tsx`, `sign-up.tsx`, `onboarding.tsx`, `shouldRedirectToOnboarding.ts` | [routes-join-onboarding.md](../../../../docs/global/code-reference/routes-join-onboarding.md) |
| item pages | `items/` | [items/CLAUDE.md](items/CLAUDE.md) |
| Settings pages | `settings/` | [settings/CLAUDE.md](settings/CLAUDE.md), and one in each folder of `settings/household/` |
