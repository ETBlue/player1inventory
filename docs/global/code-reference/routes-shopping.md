# Routes: Shopping

> Full reference for part of `apps/web/src/routes/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### Shopping Page

Two-level route structure (mirrors `items/` pattern):
- `shopping.tsx` — thin layout, renders `<Outlet />`
- `shopping/index.tsx` — vendor cart list (root `/shopping` page)
- `shopping/$vendorId.tsx` — per-vendor cart page (`/shopping/:vendorId`)

**`'no-vendor'` sentinel:** The URL segment `no-vendor` maps to `vendorId: null` in the database. Items with no vendors assigned appear exclusively in the no-vendor cart.

**Active-location scoping (PR D, and cloud since PR 3b):** carts are per **(location × vendor)** in BOTH modes, keyed `${locationId}:${vendorId | 'no-vendor'}` (parsed by `parseCartId` — never by string prefix, so a vendor id containing `:` can't be mistaken for a location). Every cart hook (`useVendorCart`, `useAllActiveCarts`, `useLastPurchasedByVendor`) threads `activeLocationId`: local carries it in the query key, cloud sends it as a `vendorCart` variable or filters `allCarts` by the parsed id. Checkout consumes from the **cart's own** location's `ItemStock` and stamps that `locationId` on the `InventoryLog` rows it writes. The URL carries only the vendor — the location comes from the global active-location state, so a `/shopping/$vendorId` URL means a different cart under a different active location. Carts are **bootstrapped up front** by `ActiveLocationProvider` whenever the active location changes — `bootstrapCarts(locationId)` in Dexie for local, the `bootstrapCarts(locationId: ID!)` mutation for cloud (since households H5 task F.6 only where the caller is `participant` or higher); `getCart` is a pure read.

---

#### Root page: `/shopping` (vendor cart list)

Shows all vendors as clickable `VendorCartCard` cards. Includes a sort DropdownMenu + direction toggle in the top toolbar.

**Top bar:** `[LocationSwitcher]  [Sort ▾] [↑↓]  [flex-1]  [Notes]  [⚙]`. The `⚙` (since 2026-12-06, owner request) links to the vendor settings LIST, `/settings/household/vendors`, named `settings.vendors.manage` ("Manage vendors"; the page lists every vendor's cart, so it links to the list). The same icon-only markup as the cart's settings link. Its place and who sees it: design guide `patterns/list-toolbars.mdx`, *The settings button is always the right-most control*. Back on the list returns to `/shopping` with its `?sort` and `?dir`. Tests: `index.test.tsx` (*vendor settings list from the Shopping top bar*); E2E `settings-link-back.spec.ts`.

**Sort options** (persisted in `?sort` + `?dir` URL params):
- `'recent'` (default desc): sorted by each vendor cart's `lastPurchasedAt` (stamped on checkout), via `useLastPurchasedByVendor()` — vendors never checked out sort to the bottom (`?? 0`). **That hook is dual-mode and both branches now do the same thing.** Local mode reads Dexie's carts for the active location and keys the map by `parseCartId`'s `vendorId`. Cloud mode derives the map from the same `AllCarts` Apollo query `useAllActiveCarts()` already runs — no extra round trip, and `useCheckout()`'s `refetchQueries` already lists `AllCartsDocument`, so a cloud checkout re-sorts the list without any invalidation of its own — then drops the carts at other locations and keys by `parseCartId`'s `vendorId` too. **Cloud cart ids stopped being bare in PR 3b**; the note that used to sit here, saying `parseCartId` must not be used on them, was true before the re-key and false after it
- `'alpha'`: alphabetical by vendor name
- `'count'`: total available items descending, scoped to the active location (matches the card's displayed count — see `useVendorCartCounts()` below)

The list, its order and the split below are built by `useShoppingCartList(sort, dir)` (`hooks/useShoppingCartList.ts`), shared with the cart page's title switcher.

**"No vendor" card:** Shown only when at least one item has no vendors assigned **anywhere**. Always renders last within its section. Its zero is ambiguous and is split: hidden when nothing is unfiled anywhere (the bucket is genuinely empty), rendered below the divider when unfiled items exist but none are stocked in the active location.

**Groups with nothing stocked here sink below a divider (they are never hidden).** A vendor whose `useVendorCartCounts()` count is 0 — nothing stocked in the active location — still renders, but below a `ListSectionDivider` labelled `common.notStockedHere` ("N not stocked at {location}"), together with the no-vendor bucket when that one sinks too. This is the same rule the three pantry group views apply, and it replaces the earlier "hide at zero" behaviour: a vendor that vanished gave no way to tell "empty *here*" from "gone". Interactivity is unchanged — the card still opens its cart, which is the path to adding items at this location.

The partition runs **after** the sort, as two `.filter` passes, so the chosen sort (`recent` / `alpha` / `count` × direction) is preserved *within* each section and never overridden by a stocked-ness primary key. **It runs in cloud too since PR 3b.** Cloud used to skip it (`!isCloud && …`) because `useVendorCartCounts()` kept a global tally there, a cloud `Cart` having no `locationId`; both are fixed, and the E2E case that proves it (`e2e/tests/location-not-stocked-here.spec.ts`) no longer carries a cloud `test.skip`.

**Data:** `useAllActiveCarts()` + `useQueries` fan-out for per-cart item stats + `useVendorCartCounts()` (see `apps/web/src/hooks/CLAUDE.md`) + `useVendors()` + `useItems()`.

**Location-scoped vs global counts (deliberate divergence):** the `VendorCartCard`'s item count and `inactiveCount` badge come from `useVendorCartCounts()`, which scopes to items stocked in the **active location** in both modes. This is intentionally different from `/settings/household/vendors`, whose vendor item counts still use `useVendorItemCounts()` and stay **global** (location-unaware), because vendor management is location-independent. If the two pages appear to show different counts for the same vendor, that is expected, not a bug.

**Files:**
- `src/routes/shopping.tsx` — layout (4 lines)
- `src/routes/shopping/index.tsx` — vendor cart list page
- `src/routes/shopping/index.test.tsx` — integration tests

---

#### Vendor cart page: `/shopping/$vendorId`

Vendor-scoped cart with three-toolbar layout.

**Toolbar layout:**

Row 1 (single combined toolbar):
```
[LocationSwitcher]  [← Go back]  [Vendor name  flex-1]  [N packs in cart]  [✕ Cancel]  [✓ Done]  [Notes]  [⚙]
```
- `⚙` (since 2026-12-06, owner request): a link to the vendor's settings page, `/settings/household/vendors/$id`, named `pantry.detail.vendorSettings` ("Vendor settings"). The same markup as `VendorDetailView`'s link: a `<Link>` with the `aria-label`, around a `Button variant="neutral-ghost" size="icon" tabIndex={-1} aria-hidden`. Not on the no-vendor cart (`cartVendorId === null`). Its place (the last control, also in the Tab order) and who sees it: design guide `patterns/list-toolbars.mdx`, *The settings button is always the right-most control*. Back on the vendor page (or the sidebar Back on desktop) returns to the cart (`backTarget`: the cart is level 2, the vendor page level 6). Tests: `$vendorId.test.tsx` (*vendor settings page from the cart top bar*, *no vendor settings link on the no-vendor cart*); E2E `settings-link-back.spec.ts`
- `LocationSwitcher` — leading, left of the back button (same placement as every other main page's toolbar), `lg:hidden` so the sidebar copy takes over on desktop; switching location re-reads the active-location-scoped cart via `useVendorCart`'s query key, so the page shows the target location's cart rather than stale rows
- Back button: icon-only on mobile, "Go back" text on desktop (`hidden lg:inline`), aria-label `common.goBack`. It calls `useAppNavigation('/shopping?sort=recent&dir=desc').goBack` (`lib/backTarget.ts`). Where it goes: design guide `patterns/back-navigation.mdx`, *The rule*. The navigations after checkout and abandon are not a Back and still go to the recent sort
- Vendor name: the page `<h1>` (since 2026-12-05; a `<span>` before), `normal-case` class for vendor names (preserves casing like "iHerb"); plain for "No vendor". On a phone this page is full-screen (`isFullscreenPage`; design guide `patterns/back-navigation.mdx`), so `Layout` adds no sr-only app-name `<h1>` and this is the only one. Since 2026-12-06 the `<h1>` is `flex-1 min-w-0 w-0`: the name takes the free space and truncates. Without `w-0` the name's full width was the row's smallest width, so with the settings link added a 320 px phone cut Done off (5 px past the screen edge; E2E `settings-link-back.spec.ts`, the 320 px test)
- Cancel and Done: both show only when `canEditHere` and `cartItems.length > 0`. Done is disabled while the cart loads and when no item has `quantity > 0`. Their look: design guide `components/button.mdx`, *Top bar actions on a phone* and *Top bar Cancel*

Row 2 (ItemListToolbar):
- Same filter/sort/search as other item list pages
- The sort starts at **Stock, ascending**, so low stock is on top: items below their refill level, then items at it, then the rest (`useSortFilter('shopping', { defaultSortBy: 'stock' })`, since 2026-11-24). Every other item list starts at Name, and the pantry list at Expiring. A choice saved in `localStorage['shopping-sort-prefs']` still wins, so a person who already picked a sort keeps it
- No vendor `leading` prop — items are already scoped to this vendor

**Item scoping:**
- Normal vendor: `items.filter(i => (i.vendorIds ?? []).includes(cartVendorId))`
- No-vendor: `items.filter(i => !(i.vendorIds ?? []).length)`
- **Location gate (R4):** the vendor/no-vendor filter above is then narrowed to items
  stocked in the **active location** via `isStockedHere`. `useItems()` joins every global
  item against the active location's `ItemStock`, so an item assigned to this vendor but
  not stocked here arrives as ZERO_STOCK (`targetQuantity: 0`, no `isActive`, no `stockId`).
  With no stored `isActive`, `isStockActive` falls back to the old rule (target 0 = off), so
  `isInactive` reads such a row as inactive. It cannot be told apart from an item whose
  "Active here" switch is off unless `stockId` is checked first. This
  keeps the page in sync with the `VendorCartCard`'s count (`useVendorCartCounts()`) and
  the pantry (`getStockedItems`), both of which already exclude not-stocked-here items.
  **Both modes since PR 3b.** Cloud used to bypass this gate because of the **cart**,
  not the item: a cloud `Cart` had no `locationId`, so this page's cart held items
  stocked in other locations and gating the list would have hidden rows the cart
  genuinely contained. PR 3a added the column and PR 3b re-keyed `Cart.id`.
- **Active/inactive split (R4):** both modes classify items with `isInactiveHere` (not
  a bare `isInactive`) — since `vendorScopedItems` is already stocked-here-filtered above,
  `isInactiveHere`'s `stockId` check is a no-op here, but reusing it keeps the predicate
  consistent with the card and the pantry. Cloud used to take the bare `isInactive` split,
  because *its* list was not stocked-here-filtered while the cart had no location.

**Cart:** `useVendorCart(cartVendorId)` — a pure read of the `(active location × vendor)` cart. The cart itself is pre-created by `ActiveLocationProvider`'s `bootstrapCarts`, not lazily on visit.

**No visit is stored for a cart** (`lastVisitedAt` removed). The `updateCartLastVisited` mutation and its effect on page open are gone, so opening the page writes nothing. The "recent" sort of the Shopping list reads the cart's `lastPurchasedAt`, which checkout stamps.

**Pinned items:** Same behavior as before — quantity 0, stay in cart after checkout, move to the same vendor's new cart.

**The amount of a row is set in a dialog** (since 2026-11-25, `docs/features/shopping/2026-11-25-cart-amount-dialog-design.md`). Before, each `−` or `+` press sent one request, so 1 to 10 cost 9 round trips. **Since 2026-11-30 a tick adds 1 pack at once** (owner request; *Revision 2026-11-30* in that design). It reverses owner decision Q2, which opened the dialog on a tick with a suggested amount.

| Action | What happens |
|---|---|
| tick a row not in the cart | ONE `addToCart(cartId, itemId, 1)` at once, no dialog. The row is pending (a spinner in place of the checkbox) until the add is written AND the cart rows are read again: `useAddToCart` resolves only after that read. So a fast second tap cannot add a second pack. A failed add shows the usual error toast (`showSaveError`), and the row stays unticked |
| untick a row in the cart | `removeFromCart` at once, as before (no dialog) |
| press the amount button of a row in the cart (it shows only the number, `10`; the unit is in its accessible name) | `CartAmountDialog` opens with the row's amount, and the `+` button has the focus. A visually hidden live region says the new amount after each `+` or `−` press. Save, or Enter in the field, sends ONE `updateCartItem(id, amount)` |

- **The checkbox and the amount are separate** (owner decision Q4). The checkbox means "in the cart"; the amount means "how many to buy now". Amount 0 is allowed in both modes: the row stays in the cart and is not bought (`isBeingBought` is `quantity > 0`). The dialog shows a note at 0 (`shopping.amountDialog.zeroNote`). The field refuses a negative or fractional number.
- **There is no suggested amount any more.** `suggestedCartAmount` (target minus stock, in packs) was deleted on 2026-11-30 with the dialog's `add` mode (owner answer: drop it).
- **A failed amount save shows in the dialog** (`common.saveFailed`, `role="alert"`), and the dialog stays open with the number. No toast. The page closes the dialog only when the write resolves. When the row was removed elsewhere while the dialog was open (a live update), Save sends `addToCart(cartId, itemId, amount)` instead, so the typed amount is not lost (review 2026-11-30).
- **A location viewer** sees the amount button disabled, with the view-only note as its `aria-describedby`, the same as the checkbox. The checkbox is disabled too, so a viewer cannot add.
- **A row added by someone else at the same moment as a tick:** `addToCart` ADDS 1 to theirs (an upsert with `increment`), so the row becomes 2 packs. Known, as before.
- The row stays the same object while the dialog is open: `amountDialog` state holds the item id and the amount it opened with, and the dialog is mounted only while open, so a live refetch does not reset what the person typed.
- The cooking page and the recipe items tab keep their `− n +` control. See `ItemCard`'s `onAmountEdit` in `components/CLAUDE.md`.
- Tests: `shopping/$vendorId.test.tsx` (*cart amount dialog* and *a failed save*, local), `shopping/amountDialog.cloud.test.tsx` (cloud: one update per Save, one add of 1 per tick, the pending row while the add or remove has not answered, and while the read after the add is open), `shopping/saveFailed.cloud.test.tsx`, `locationViewer.test.tsx`; E2E in `e2e/tests/shopping.spec.ts` (*cart amount dialog*, local and cloud, with axe scans of the dialog in light and dark).

**Checkout:** `logKey` is `'purchase'` (`PURCHASE_LOG_KEY`); `logParams` is `{ vendorId, vendorName, vendorNames }` (`PurchaseLogParams`), all three `null` for the no-vendor cart. `vendorName` is the name the page shows, `vendorNames` the vendor's whole names map (catalog names task W.6; see `i18n/CLAUDE.md`). No `note` (since 2026-11-25, inventory log layout; until then `logKey` was `'shopping.log.purchasedAt'` with a translated `note`). After checkout → navigate to `/shopping`.

**Cloud checkout sends what the screen showed (households H3b task B.5).** The page sends every row of the cart being bought (`isBeingBought`), as `{ cartItemId, quantity }`, and no stock total. A cart is shared at its location, so a co-member may change it after this screen loaded; the server then refuses with `CART_CHANGED` and writes nothing. `useCheckout` reloads the cart's rows, and the page closes the dialog and shows the toast `shopping.cartChanged` ("This cart changed. Please check and try again."). Any other failure keeps the dialog open and shows `common.saveFailed` (since 2026-11-19; before, it showed nothing). Abandon, create-from-search, ticking and unchecking a row show the same toast when the write fails (a failed amount save from the amount button shows in the amount dialog instead, since 2026-11-25; a tick has shown the toast again since 2026-11-30) (`docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md`). See `hooks/CLAUDE.md`, `useCheckout()`.

**Abandon:** After abandoning → navigate to `/shopping`.

**Create from search opens Add Item** (since 2026-12-04, search Create design `docs/features/items/2026-12-04-search-create-add-item-design.md`). The dialog gets the typed name and `context.vendorIds: [cartVendorId]` (none on the no-vendor cart), and a line "It will get this vendor: …". As before, the item is stocked here, carries the vendor and is not put into the cart. Until that date the page created the item at once with no dialog.

**Search grows a two-section tail (unified item search, PR A; rewired onto `useItemSearchTailWiring` in PR B — see `hooks/CLAUDE.md`).** While `?q=` is non-empty the cart page renders `ItemSearchTail` below its own list: "N not in this list" (stocked in the active location, does not carry this vendor → `Apply {vendor}`, which appends the vendor id and drops the item into the cart's pending list) then "N not stocked at {location}" (exists in the global catalog with no `ItemStock` here → `Add to {location}`, which stocks it via `useAddItemToLocation` and **nothing else**). The second action deliberately does not also apply the vendor: the row relocates into the section above, where the vendor is a separate press — stocking an item at a location is meant to be prudent and explicit rather than accidental. The empty state is suppressed whenever the tail has rows (`!hasTail` from the wiring hook), so a search that used to look empty now shows what actually exists. **`hasExactMatch` on the toolbar reads the GLOBAL catalog** (`useItemSearchTail`'s `hasExactGlobalMatch`, passed through by the wiring hook), not the vendor∩location-filtered visible set — that is the #245 fix: create-from-search keyed off the visible set would mint a second global `Item` for a name that already existed elsewhere, and a duplicate global `Item` follows the user to every location.

**The `no-vendor` cart renders all three sections, and its middle one is inert.** Its group is "items with no vendor at all", so a group action there would have to *strip* every vendor from the item — destructive, not additive. Section 2 therefore passes `groupNote` instead of `groupAction`: each row renders `t('items.searchTail.inVendors')` naming the vendor groups that already hold the item (`normal-case`, per the vendor-name display rule) rather than a button. Section 3 is unrestricted — `Add to {location}` is group-agnostic — and after that press the item lands in section 1 if it is vendorless or section 2 if it carries vendors, which falls out of the existing predicates with no extra branch. **The route itself decides between `groupNote` and `groupAction`** — that choice is view-specific and stays out of `useItemSearchTailWiring`: `groupNote` for the no-vendor cart, `groupAction` once `vendor` has resolved, and **neither** when `cartVendorId` is set but `vendor` has not resolved (or was deleted) — the URL points at a vendor id no longer in `useVendors()`. That last case leaves section 2 entirely absent rather than rendering a broken "Apply " button with no vendor name, and is covered by a regression test in `$vendorId.test.tsx`.

Cloud renders all three sections since PR 2 Task 8 — `useItemSearchTail`'s isolated `isCloud` bypass and `useItemSearchTailWiring`'s `!isCloud` term on `canAddToLocation` are both gone, and `useAddItemToLocation` sends its cloud mutation. The flat pantry and shelf detail gained the same tail in PR B, and vendor detail and recipe detail in PR C — all on the same wiring hook; see the Pantry Page section above. That is all five surfaces; PR D closed the one gap left standing (the filter-shelf `groupNote` above), so every bucket-2 row across the five surfaces is now actionable except a shelf whose `filterConfig` is outright unsatisfiable. PR D-1 (issue #269) makes the cloud half of that picker atomic; local was already atomic on ship.

**Files:**
- `src/routes/shopping/$vendorId.tsx` — vendor cart page
- `src/routes/shopping/$vendorId.test.tsx` — integration tests

### The total view (sub-locations plan PR W2b)

What the person sees: design guide *Patterns › List Toolbars*, *Sub-locations in the list*.

- `useShoppingCartList`, `useVendorCartCounts`, the Shopping list and the cart page read
  `useItemsInView()` (`hooks/useItems.ts`): the catalog, where an item stocked anywhere in the tree
  is its `mergeTreeStock` line (with `places`). On the own view it is `useItems()`. Cloud: still ONE
  `PantryData` request (`useItems.cloud.test.tsx`, *Shopping and Cooking see the tree in ONE request*).
- The cart is the active location's own cart (Q52). The cart page puts `<ActiveSubLocationViewMenu />`
  in row 1, before the notes button.
- **Checkout:** each row of `checkoutRows` may carry `locationId`, from `checkoutPlaces(line)`
  (`lib/treePlaces.ts`): the one active place with a target, or the person's pick in the confirm's
  `PlaceChoiceList` when two or more places have one (Q55). A row kept at the cart's location sends no
  `locationId`, so the own view sends what it always sent. Local: `useCheckout` turns the rows into
  `placeOf` (cart item id → place) for `checkout()` (`db/operations.ts`), which refuses a place in
  another tree with `LocationNotInTreeError` before the first write. Cloud: the server checks the tree
  (`requireLocationInTree`, PR S2).
- Tests: `shopping/$vendorId.subLocations.test.tsx` (the list, "{name} only", the three checkout
  cases), `db/operations.locationTree.test.ts`, `hooks/useShoppingCart.test.ts`.
