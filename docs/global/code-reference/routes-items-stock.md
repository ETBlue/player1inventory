# Routes: item pages, unit switch, stock and quantities

> Full reference for part of `apps/web/src/routes/items/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### The unit-switch dialog lives on Info

One confirmation covers everything a save on this tab would rewrite outside the item itself. It opens whenever either half has something to change, and nothing is written until it is confirmed — cancelling leaves every row and every recipe exactly as it was.

**The rule and the markup are shared since 2026-11-30** (plan `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, tasks Q.1 and Q.2). `planItemSettingsChange({ item, next, recipes, stocks, locations })` in `lib/itemSettingsChange.ts` gives the plan (recipe adjustments, location conversions, recipes the item leaves), and `recipeUpdatesFor(plan, recipes, itemId)` the recipe rows to write. The dialog's lines and tables are `ItemSettingsChangeLines` and `ItemSettingsChangeTables` (`components/item/ItemSettingsChangeSummary/`); the title and footer stay in the route. The "Now tracking in {unit}" line reads `switchedToUnitOf(…)`, so an empty package unit reads the translated default ("pack" / 包), never an empty unit (route test in `$id.test.tsx`). Since catalog names PR 4 it takes the SHOWN units and the translated default from its caller (`useUnitName`), and `planItemSettingsChange` takes the app `language`, so `Adjustment.recipeName` is the recipe's shown name (`shownName`). `buildInfoUpdates` and `itemToFormValues` stay in the route. **The pantry's quick edit dialog edits the same stock settings** (Stock Settings and, since 2026-12-04, Advanced Stock Settings with Track in measurement and the amount per package): it uses the same plan and summary, and the same `applyUnitSwitch` write when the plan rewrites more (`components/CLAUDE.md`, `QuickUpdateDialog`; `hooks/CLAUDE.md`, `useQuickUpdateSave`).

**"Mark as not consumable?" has number fields since 2026-12-02** (shelf design C29, C30, C33; plan `docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md`, task E.4). When the plan turns Consumable off, each location's new Target and Refill are fields filled with the suggested whole numbers (`editsFromPlan`); `PendingSave.edits` holds them. A field that is not a whole number, 0 or more, shows `wholeNumberError` and turns **Update & Save** off. A location where `usePermissions().canEditLocation` is false is text with `common.locationViewOnly`, and the save is off too, so the server's `FORBIDDEN` is not reached. The write sends `conversionsWithEdits(pending, pending.edits)`. A plain unit switch has no fields (it can give decimals), but a view-only row blocks it too. When `GetLocations` failed with nothing cached, the rows say `common.locationsReadFailed` instead of "view only" (while it only loads, the tab shows no Save, so the dialog cannot open). The rule is `conversionEditState`, shared with the quick edit confirm. Tests: `$id.test.tsx` (*per-location stock conversion*: an edited refill is written, the save is off on a fraction, a unit switch shows no field) and `$id/index.cloud.test.tsx` (a viewer location turns the save off and nothing is sent).

**The plan is frozen while the dialog is open**, on both surfaces: it is built when Save (here) or Update (the quick edit dialog) is pressed, and a refetch while the dialog is open does not change it.

**Recipe amounts.** A `RecipeItem.defaultAmount` is stored in the item's own unit and snapped to its consume amount, so changing either invalidates it. When `consumeAmount` or `targetUnit` changes on save, the dialog lists every affected recipe before rewriting its `defaultAmount` (`calcNewDefault` / `calcRecipeDefaultAfterUnitSwitch` in `lib/itemSettingsChange.ts`, since 2026-11-30; they were in `$id/index.tsx` before). **Both round their result since 2026-11-30**: `calcNewDefault(3, 1.1)` is exactly `3.3`, not `3.3000000000000003`, and 3 packs of 1000 g at 1.1 give `2999.7`. An old recipe row that already holds float noise keeps it until the next consume amount change.

**Per-location quantities (designer ruling, 2026-08-22).** `unpackedQuantity`, `targetQuantity` and `refillThreshold` are stored in whichever unit the item is tracked in, so a `targetUnit` switch invalidates them too — in **every** location, not just the active one. `convertTrackedQuantities` (`lib/quantityUtils.ts`) multiplies by `amountPerPackage` going package → measurement and divides going the other way; the route builds one entry per stocked location from that row's own stored values (`planItemSettingsChange` in `lib/itemSettingsChange.ts` since 2026-11-30; before, `buildStockConversions` in the route), and the dialog previews them **one row per location** — `Location | Unpacked | Target Quantity | Refill When Below`, each cell `before → after`.

- **`packedQuantity` is never converted.** It counts sealed packages, which are packages in either mode. The designer named exactly three fields; the omission is deliberate.
- **No rounding to integers, no `roundToStep`.** 500 g at 1000 g per package becomes 0.5 packages, not 1 — rounding would invent or destroy inventory. The helper only strips IEEE-754 dust (12 significant figures) so a package → measurement → package round trip returns the original values exactly. This deliberately differs from `ItemForm`'s 3-decimal in-form rounding, which is not persisted from this tab.
- **It is well defined only since v16.** `amountPerPackage` is global now, so one factor applies to every location. While it was per-location there was no single correct factor — which is why PR #248 shipped the switch without this and the ruling followed.
- **A row that would not move is skipped** (all-zero quantities, or a 1:1 package size), and the whole conversion bails when `amountPerPackage` is missing / zero / negative — the same bail as the recipe branch.
- **Both modes since PR 3c.** `buildStockConversions` used to gate on `isLocal`, because cloud had no mutation to apply a conversion with. It no longer does: the dialog lists the same per-location rows in cloud, built from the `itemStocksForItem` rows.

**The unit switch sends the name and unit maps through `newNames`** (catalog names PR 4 task D.5; checked in PR 5 task F.4). The Info tab passes `infoNameMaps(pending.values)` to `useApplyUnitSwitch`, so a unit picked from the list is stored in both languages with the conversion. A map inside `updates` is dropped on purpose in both modes (`withoutNameMaps`, `toConfigInput`): only `newNames` carries a map. E2E: `catalog-names.spec.ts`, *user can pick a measurement unit and switch to it on the Info tab*.

**Confirming is one atomic write.** All three groups — the `Item`'s configuration, every location's converted quantities, every affected recipe's `defaultAmount` — go through `useApplyUnitSwitch()` → `applyUnitSwitchBatch` (`db/operations.ts`), a single Dexie transaction over `items` + `itemStocks` + `recipes`. It replaced 1 + N + M independent writes, each its own transaction: a failure partway left the item on the **new** unit while some locations and recipes still held **old**-unit numbers, silently and with nothing surfaced. The route resolves the replacement recipe item arrays *before* calling the mutation — the transaction may not await anything of its own (see `db/CLAUDE.md`, "Transactional batches").

**Cloud is one transaction too, since PR 3c.** `useApplyUnitSwitch` is dual-mode: cloud sends ONE `applyUnitSwitch` mutation (`itemStock.graphql`), and the resolver (`itemStock.resolver.ts`) runs the item update, every location's conversion and every recipe rewrite inside one `prisma.$transaction`. It has to be one mutation — Apollo has no client-side transaction, so three round trips could fail partway and leave mixed units.

Two rules that only cloud has:

- **Every location is authorized before anything is written.** The mutation asks the household role `manager` first (it is a catalog write). `stockConversions` names several locations. If the caller lacks the location role `participant` on any one of them, the whole mutation fails with `FORBIDDEN` and nothing changes. Converting only the ones the caller may write would leave the item in mixed units — the same corruption, just authorized. The checks run before the transaction opens.
- **There is no `Item` mirror any more.** Between PR 3c and PR 5 this path also copied the default location's converted numbers onto `Item`'s five legacy state columns, inside the same transaction, so a browser on a stale bundle kept reading sensible numbers from columns that have no location concept. **Cloud locations PR 5 dropped those columns and the mirror with them**, and `writeStock` (`apps/server/src/lib/itemStockWrite.ts`) now does the one write, taking `applyUnitSwitch`'s `tx` so it stays inside the transaction. The hazard that replaces the old one: **omitting that `tx` compiles, type-checks, and is silently wrong** — the write would run on the module-level `prisma` and survive a rollback, leaving two locations in different units. Since shelf PR A (2026-12-02) the write goes through `writeStockConversions` (`apps/server/src/lib/stockConversions.ts`, shared with `applyShelfFilterPicks`), whose `tx` parameter is REQUIRED, and `lib/stockConversions.test.ts` fails when the write uses the global `prisma`. The resolver tests cannot see it: their Prisma fake rolls back every store, whichever client wrote it.

Until PR 3c this path did not exist: `useApplyUnitSwitch` threw in cloud, and `buildStockConversions` gated on `isLocal`, so a cloud unit switch left every location's tracked quantities in the OLD unit.

The dialog used to hang off the **Stock** tab, where saving *one location's* `consumeAmount` rewrote `defaultAmount` on *every* recipe using the item — change a step size at the cabin, every recipe rescales. That was a defect of the trigger, not of the dialog: with both fields global the operation is coherent global → global, so the field move rehabilitated it rather than removing it. A per-location quantity edit on the Stock tab now offers nothing (pinned by a test in `$id/stock.test.tsx`).

**2. Stock (`/items/$id/stock`, `Calculator` icon)** — an all-locations pager (PR E)

**No mode split since PR 2.** `ItemStockTab` renders a single `StockTab` in both modes: `useLocations`, `useItemStocks` and both location mutations are dual-mode, and cloud's `ItemStocksForItem` answers "which locations is this item stocked in" exactly as the Dexie read does. `CloudStockTab` — a placeholder that rendered the bare form because those hooks were local-only and two of them threw — is deleted. `StockFormPanel` is the per-page piece: the `sections={['stock']}` `ItemForm` and nothing else.

*Per-location page content (`StockFormPanel`) — the six state fields only, each on its own row (five until 2026-11-27, when the "Active here" switch, `isActive`, was added).*

**No heading names the location**: the form starts with Packed. The rule and why: design guide `patterns/forms.mdx`, *Say which locations a section applies to*. `ItemForm`'s `stockLocationName` prop gives the name to the "Active at {location}" switch and to the "Expires on" hint, so the switch names the location also when there is one location and no pager. Tests: `$id/stock.test.tsx` (*user sees the location named by the pager, with no location heading in the form*), `ItemForm.test.tsx` (*user sees no location heading above the stock numbers*); E2E `item-stock-pager.spec.ts` (`StockPagerPage.getAtLocationHeadings`, count 0).

**Row order: a SHARED convention with `QuickUpdateDialog`, not a Stock-tab one.** The order and why: design guide `patterns/forms.mdx`, *The order of the stock fields*. The pantry quick update dialog uses the same order (its two settings are labelled "Target" / "Refill below" — see `components/CLAUDE.md`). The last row is the same `ActiveHereSwitch` in both. `QuickUpdateDialog.test.tsx` pins its place in the dialog (*the switch below the target and the refill threshold*). Change one surface and you must change the other. History: `docs/features/pantry/2026-08-27-brainstorming-quick-update-stock-settings.md`, addendum 2026-09-22. Pinned by two tests in `ItemForm.test.tsx` — a date-mode fixture for all seven rows and a non-date-mode fixture for the six that remain without "Expires on". Both include Active here, after Refill (since 2026-12-04; before that no test pinned its place on the Stock tab).

- **Packed**, then **Unpacked** — each a `QuantityStepper` (`[−] <Input/> [+]`, shared with `QuickUpdateDialog` — see `components/CLAUDE.md`), not a plain number input, and each carrying its Pack/Unpack button in a `grid grid-cols-[auto_8rem]` row (`ItemForm sections={['stock']}`)
- **"Expires on"** — this location's own due date, shown only when the item's (global) expiration mode is `date`, directly under Unpacked and above the progress row. `QuickUpdateDialog` renders the identical field in the same position under the same gate — the pantry-page mirror of this row, added 2026-08-27, repositioned 2026-09-22
  - Two stories show it: `ItemForm.stories.tsx` → `StockSectionDateMode` at the component level, and `$id/stock.stories.tsx` → `DateModeItem` at the route level (so the row appears in its real position). Both need **two** fields set, on two different tables — `expirationMode: 'date'` on the `Item` and a `dueDate` on the `ItemStock`. Setting only one leaves the row hidden or empty
  - **The `dueDate` key is OMITTED from the save payload entirely whenever that gate is closed** — not sent as `undefined`. `buildStockUpdates` uses a conditional spread, the same convention `QuickUpdateDialog` follows (the rule is stated in full in `components/CLAUDE.md`): both persistence paths read a key's *absence* as "leave it alone" and its *presence* — even as `undefined` — as "clear it", so emitting it unconditionally silently wiped this location's stored date every time a quantity was saved on an item in `'days from purchase'` or `'disabled'` mode. A form must not clear a field it never showed the user. When the field IS rendered and the user empties it, the key is still emitted as `undefined` and the date is still cleared — that case is intended. Fixed 2026-08-29, issue #261 — see `docs/features/items/2026-08-29-bug-stock-tab-clears-duedate.md`
- A **`StockProgressRow`** (Clear · `x / y` label · `ItemProgressBar`, or `ItemCountBar` for a non-consumable item since 2026-11-26 · Fill to Full; its unit word is the package unit or `pack`, the same as the card, since 2026-11-26 — it said `unit` before), previewing live off the form's own in-progress state — not the saved values — via the shared `getStockPreview` (`lib/quantityUtils.ts`, also called by `QuickUpdateDialog`). Raising Refill above the current total flips the status before Save is pressed; Fill to Full targets whatever Target currently reads, not the last-saved one. Clear/Fill mark the form dirty like any other field edit. The bar also draws the **refill tick** from the live Refill When Below value (since 2026-09-23), so the tick moves as the user steps Refill, before Save. See `ItemProgressBar` in `components/CLAUDE.md`
- **The "Active at {location}" switch** — `ActiveHereSwitch` (`components/item/ActiveHereSwitch`): a `Switch` (`id="isActive"`) with its `Label` (`items.form.isActive.label`, which names the location; "Active here" until then) and, with `showHint`, the hint `items.form.isActive.hint` (named in `aria-describedby`). It shows this location's `ItemStock.isActive`, read through `isStockActive` (a row with no stored value: target 0 = off). Off makes the item inactive at this location, and the bar turns grey (`inactive`) before Save, because `getStockPreview` reads the form's live `isActive` (owner answer Q4: an active item with target 0 keeps its colour and reads `3 / 0 pack`). **Target and Refill stay editable while it is off and keep their values** (owner answer 2). It is part of the dirty check, so a save that only flips the switch is enabled and writes it; `buildStockUpdates` always sends `isActive`. A location `viewer` sees it disabled (`readOnly`). Local mode writes no `stockCount` log row for a switch-only save; cloud's `upsertItemStock` publishes `STOCK` only. Design: `docs/features/items/2026-11-26-item-stock-active-design.md`, *The switch*. Tests: *the Active here switch* in `$id/stock.test.tsx` (local, a second location, and cloud with the `upsertItemStock` variables), and `stock.roles.test.tsx`. Story: `InactiveWithTarget`
- **The Info tab does not show or save the switch.** `routes/items/$id/index.tsx`'s `itemToFormValues` sets `isActive` from the active location only so the form value equals the stored row and never counts as a change. `buildInfoUpdates` sends no stock field, and the unit switch's `stockConversions` carry only target, refill and the unpacked amount (`TrackedQuantities`), so a unit switch keeps every location's switch as it was. There is no pager on the Info tab
- **Target Quantity**, then **Refill When Below** — steppers too, with no action button and no grid. Every stepper clamps at 0 and disables `−` there; Packed always steps by 1, the other three step by `consumeAmount` (falling back to 1 when unset — a `+`/`−` increment must be non-zero to be usable), and Target steps by 1 instead whenever `targetUnit === 'package'`
- **Structurally the Stock tab is NOT the dialog's grid.** It is a `<div className="space-y-2">` of sibling blocks, each a `<Label>` stacked above its stepper, so the progress row is a plain sibling and needs no `col-span-3` wrapper and no `my-2`. The dialog needs both because its rows share one `grid-cols-[auto_auto_auto]` grid whose columns must line up above and below the bar. Do not copy the dialog's grid here
- The quantity labels still show the item's units (`(bottle)`, `(ml)`): they read the **global** configuration, which is why every location page labels them identically even for a row that carries nothing but numbers
- Save button in the top bar (persists the six via `buildStockUpdates`; `isActive` is always sent, `dueDate` only in date mode) — disabled when no changes made. Saves route to **the location whose page is on screen** (`useUpdateItem({ …, locationId })`), not necessarily the active one
- No global settings and no unit-switch dialog — both moved to Info
- Editable: registers dirty state via `useItemLayout()`; the toolbar dirty-guard fires when leaving it

*The pager (`StockTab`, both modes; inside `NoLocationsGate`, so a person with no location sees the empty locations screen):* one page per `Location` (ordered by `order`), read from `useLocations()` + `useItemStocks(itemId)` — Dexie in local mode, `GetLocations` + `ItemStocksForItem` in cloud. Cloud's `ItemStocksForItem` is the **same document and variables `useItem` already issues**, so the pager shares that cache entry rather than costing a second request. The pager opens on the **active** location and remembers the page the user turned to (`viewedLocationId`; `null` means "follow the active location").
- **Stocked page** → `StockFormPanel` for that location's `ItemStock`, plus `RemoveFromLocationButton` (a `DeleteButton`). Its confirmation names the item and the location and, **in both modes since PR 3c**, lists what else goes: `Inventory logs: N · Cart entries: N`, from `useInventoryLogCountByItem(itemId, locationId)` / `useCartItemCountByItem(itemId, locationId)` — **location-scoped**, and rendered only once both counts resolve. The line was local-only before PR 3c, because cloud's `removeItemFromLocation` deleted the stock row and nothing else, so the local numbers would have named rows a cloud removal did not touch. PR 3c gave cloud the same cascade and both count hooks a cloud branch, so the number shown and the rows deleted come from the same filter. The two count hooks live in that child component on purpose: declared up in `StockTab` they would each fire once against `locationId: undefined` (an item-global scan) before `useLocations()` resolves. Confirming calls `useRemoveItemFromLocation({ itemId, locationId })`; the page then becomes the not-stocked state (no navigation)
- **Not-stocked page** → `EmptyState` + an **"Add to {location}"** button calling `useAddItemToLocation({ itemId, locationId })` (copy-on-add). While the add is saving, the button shows a spinner and is disabled (`Button isLoading={addItemToLocation.isPending}`), so a second click sends no second write. `isPending` stays true until the stock lists have refetched (local: `onSuccess` returns the invalidations; cloud: `refetchAfterWrite`), so the stock form replaces the button. Failures are caught and reported inline (`locationPager.addFailed`, `role="alert"`) — the call runs straight off an `onClick`, so an uncaught rejection would leave nothing on screen. There is no stock form to save here, which is why the PR D implicit stock-add confirmation (`items.detail.stockAddDialog.*`) is gone: an explicit CTA replaced it and the dialog became unreachable
- **The page item is re-joined by `withLocationStock`**, which strips the active-location join off the `PantryItem` `useItem()` returned before applying the viewed row (`stripStockFields` + `joinItemStock` from `db/operations`). Spreading the viewed row straight over the joined item let the **active** location's values show through wherever the viewed row omitted the key — and Save wrote them into the viewed location's row. Since v16 only `dueDate` is still exposed to that trap (the unit/expiration-config keys are global and are *meant* to survive the strip), but the strip is still required: a location's expiry date must not leak onto another location's page. **`withLocationStock` and its `stripStockFields` call survived cloud locations PR 5 and must not be read as dead.** PR 5 dropped the five state columns from the cloud `Item`, which made three *other* `stripStockFields` call sites dead — but this one never had anything to do with them. It operates on an already-joined `PantryItem`, and `useItem` joins in **both** modes, so the fields it strips come from `ItemStock` and exist in local mode too
- **Paging while dirty** shows the shared unsaved-changes dialog (`UnsavedChangesDialog`, Cancel · Discard · Save; see *The unsaved-changes dialog* below) — the form is remounted per page (`key={locationId}`), so its edits would otherwise vanish silently. No explicit dirty reset is needed there: the remounted `ItemForm` reports `onDirtyChange(false)` on mount (its `prevIsDirtyRef` starts `null`). **Removing** a location does need one — it swaps the form for the empty state, so nothing remounts to report the dirty state back down, and the tab guard would stay armed for edits that no longer exist
- **Single location → no pager chrome at all** (no dots, no chevrons); `showPager = locations.length > 1` gates both the `LocationPager` and the `role="tabpanel"` wiring around the page

*What Save writes in cloud:* `useUpdateItem({ id, updates, locationId })` splits the payload the way local mode does — configuration to `updateItem`, the stock state fields (five, and `isActive` since 2026-11-27) to `upsertItemStock(itemId, locationId)`, **the location whose page is on screen**. These stock fields are stripped from `updateItem` rather than sent to both — `toConfigInput` does it — and **since cloud locations PR 5 that strip is required for a new reason**. `UpdateItemInput` no longer declares the five, so sending them inline fails GraphQL validation outright and the save errors. Before PR 5 the reason was quieter and worse: `updateItem` had a server-side dual-write that targeted the caller's *default* location, so leaving them inline made a save in the Garage silently overwrite the Kitchen's row. The strip stays; only its failure mode changed, from silent corruption to a loud error.

`toConfigInput`'s strip is a **deny-list** of the stock keys (`STOCK_FIELD_KEYS`, six since 2026-11-27), not an allow-list of
`UpdateItemInput`'s own keys, and `links` and `description` are why. `ItemForm` submits both, so
an allow-list that forgot them would drop them here with no error (issue #335). **Do not start
stripping them.** `toUpdateItemInput` does drop the old keys `note` and `wikidataUrl`: the server
input has no `note`, and the server writes the `wikidataUrl` mirror from `links`.

*What "Remove from {location}" destroys — and what it doesn't.* `removeItemFromLocation(itemId, locationId)` (`src/db/operations.ts`) deletes exactly the rows that only make sense alongside that `(item × location)` stock:
- the `ItemStock` row for the pair,
- the item's `inventoryLogs` for that location (a log with no `locationId` — imported from a pre-v15 backup — reads as the default location, matching `getItemLogs`),
- the item's `cartItems` in that location's carts, matched via `parseCartId` rather than a string prefix.

**Cloud does the same three deletes since PR 3c**, in one `prisma.$transaction` (`apps/server/src/resolvers/itemStock.resolver.ts`). Two differences from local, both because the cloud schema is stricter: cloud's `InventoryLog.locationId` is NOT NULL since PR 3a, so there is no default-location fallback; and cart entries are found with the relation filter `cart: { locationId }` — reading `Cart.locationId`, the column PR 3a added — rather than by parsing the cart id. `cartItemCountByItem` filters the same way, so the number the dialog shows and the rows the removal deletes cannot drift apart.

**In cloud, only a location `organizer` may remove an item from a location** (households H3a, owner decision 2026-11-11), because the removal deletes the logs other members wrote. A `participant` or `viewer` gets `FORBIDDEN`. **Since households H5 task F.6 the button shows only to an organizer of the page's location** (`usePermissions().isOrganizerAt`), and `handleRemove` catches a refusal: `FORBIDDEN` shows the toast `items.detail.locationPager.removeForbidden` ("Only an organizer of {{location}} can remove {{name}} from it."), an `OfflineWriteError` shows nothing more (`offlineWriteLink` already did), anything else shows `removeFailed`. The confirmation closes and the stock stays. (Until F.6 the button showed to every role, and a refusal showed no message: `handleRemove` and `DeleteButton` did not catch it, so it was an unhandled rejection and the dialog stayed open.) Local mode has no role check.

The **cart rows themselves survive** (they are shared by every item in the location), other locations' logs and cart entries are untouched, and the global **`Item` persists**. An item removed from its *last* location becomes an **orphan**: gone from the pantry (`getStockedItems` filters on `ItemStock`) but still in the catalog (`getAllItems`), so the pantry Add combobox still finds it and can re-stock it via copy-on-add. Removing an item from *everywhere* is the Info tab's **Delete** button (`deleteItem`), not this. The Stock tab is also reachable for an orphan — every page just renders the not-stocked state.

> Every tab but Log registers a dirty state through `useItemLayout()`: Info and Stock through `ItemForm`, Tags, Vendors and Recipes through `useRelationTabSave` (since 2026-11-28). The tab-row guard in `$id.tsx` (`isOnEditableTab`, a list of the five paths, so a new tab is added on purpose) shows the unsaved-changes dialog when navigating away dirty from any of them. Log never goes dirty. Until 2026-11-28 Tags, Vendors and Recipes wrote on every press and never went dirty.

**3. Tags (`/items/$id/tags`, `Tags` icon)**
- Tag assignment interface; each tag type name shows in title case (`capitalize`) in its `SectionHeading`
- Each tag type is drawn by the shared `TagTypeSection` (`components/tag/TagTypeSection/`,
  since the template fill form task F.3; it was a private function of `tags.tsx`). Add Item
  does not use it: its Tags section is `TagTypeMenu` / `StoredTagTypeMenu`
- Press a badge to select or unselect a tag (a selected tag shows an X icon). A press changes
  only the screen; the top bar **Save** writes the list (see *Saving Tags, Vendors and
  Recipes* below)
- Visual dividers between tag type sections
- Inline tag creation via "New Tag" buttons (opens `AddNameDialog`): the tag is created at
  once and shows as selected; Save gives it to the item
- "New Tag" has `-mb-1`, not `-my-1` like the Vendors and Recipes tabs: it sits under the
  last tag badge, and a top margin of -4px left no gap, so that badge failed axe's
  `target-size` rule (found 2026-11-28, once the badges became focusable)

**4. Vendors (`/items/$id/vendors`, `Store` icon)**
- Vendor assignment interface: press a badge to select or unselect it; the top bar Save
  writes the list
- "New Vendor" button inline with badges — opens `AddNameDialog`; the vendor is created at
  once (a failed create still shows `showVendorCreateError`) and shows as selected; Save
  gives it to the item

**5. Recipes (`/items/$id/recipes`, `ChefHat` icon)**
- Recipe assignment interface: press a badge to select or unselect it; the top bar Save
  sends ONE `setItemRecipes` (`useSetItemRecipes`) with the full list on screen
- Architecture: recipe-centric — `Recipe.items[]` stores the relationship; the Save changes
  the recipes, not the item. A NEW link gets `defaultAmount` = the item's `consumeAmount`,
  or 1 when that is not above 0 (owner answer 4A); the server and the local batch
  (`setItemRecipesBatch`) decide it, not the tab. A recipe that already held the item keeps
  its amount
- "New Recipe" button inline with badges — opens `AddNameDialog`, creates the recipe at once
  with NO items (owner answer 1A, `mutateAsync`), and shows it as selected; Save gives it the
  item
- A non-consumable item: a press that adds does nothing (the draft's `canAdd: false`), and
  there is no "New Recipe". A press that removes is allowed, and a recipe pressed off can be
  pressed back, by mouse or keyboard (`draft.removed` makes it pressable). When the item
  turns non-consumable in another tab, the draft drops its adds; its removes stay. A Save
  refused with `NOT_CONSUMABLE` shows `common.notConsumable` and keeps the draft

### The Consumable switch (consumable items PR 2, 2026-11-25)

The first row under "Stock settings" on the Info tab is **Consumable** (`ItemForm`'s
`consumable` value; `itemToFormValues` reads `isConsumable(item)`, `buildInfoUpdates`
sends it). On for a new item.

| Switch | Info tab | Stock tab and `QuickUpdateDialog` |
|---|---|---|
| on | everything, as before | everything, as before |
| off | no "Advanced stock settings" block: no Track in measurement, measurement unit, amount per package or expiration | ONE stock field, **Amount** (since 2026-11-26), no Unpack or Pack, no "Expires on" |

- **Hidden values are kept.** They stay in the form and are saved unchanged, so turning the
  switch on again shows them as they were.
- **Turning it off on a measurement item moves it to packages.** `handleConsumableChange`
  calls `handleTargetUnitChange(false)`, so the form converts like the Track in measurement
  switch. On Save, `targetUnit` has changed, so the converted amounts dialog above opens and
  one `applyUnitSwitch` writes the item (with `consumable: false`), every location and the
  recipe amounts. Turning it on again does not move the item back to the measurement unit.
- **A hidden "Expires on" sends no `dueDate` key** (`buildStockUpdates` in `stock.tsx`, and
  `QuickUpdateDialog`), the issue #261 rule: the location's stored date is kept.
- `consumeAmount` is NOT hidden.
- **Turning it off takes the item out of every recipe** (`removedFromRecipes` of
  `planItemSettingsChange`), in the same transaction. The converted amounts dialog lists the
  recipes, and opens for that alone.

**The Amount field of a non-consumable item (2026-11-26, owner decisions; design
`docs/features/items/2026-11-26-non-consumable-amount-design.md`).** A non-consumable item
counts whole pieces in the package unit, and the measurement unit does not count.

| Part | What |
|---|---|
| Amount | `items.form.amount.*` / `pantry.quickUpdate.amount*` ("Amount", 「數量」), labelled with the package unit. It edits `packedQuantity`; there is no new column. A typed fraction is rounded down on blur |
| saved `unpackedQuantity` | always `0` for a non-consumable item: `buildStockUpdates` (`stock.tsx`) and `QuickUpdateDialog`'s submit. So the first save clears opened stock an old row still held |
| Target, Refill | in the package unit, step 1, a typed fraction rounded UP (`getPieceCounts`' rule) |
| the stock row | `getStockPreview(…, { consumable: false })` gives pieces: `current` = whole packed packages, `target` and `refillThreshold` = `getPieceCounts`. Fill to Full = the target in pieces, no opened stock |
| switching to non-consumable | `planItemSettingsChange` (`lib/itemSettingsChange.ts`; `buildStockConversions` in `$id/index.tsx` before 2026-11-30) runs for EVERY location when `isConsumable(item) && !values.consumable`, with or without a unit change: `toNonConsumableQuantities` (`lib/quantityUtils.ts`) gives `unpackedQuantity: 0` and target and threshold in whole packs (divided by `amountPerPackage` for a measurement item, then rounded up). Packed stays. The converted amounts dialog says so (`unitSwitchDialog.nonConsumableDescription`), and ONE `applyUnitSwitch` writes it in both modes. No server change |
| old rows | read-time only, no Dexie version and no migration: the card, the stock row and the cart dialog count packed packages only (`getPieceCounts`), and the next save writes `unpackedQuantity: 0` |

### Manual Quantity Input

Users can manually set current inventory quantities in the item detail form:
- **Packed Quantity** - Number of whole packages (always visible; a non-consumable item calls it "Amount")
- **Unpacked Quantity** - Loose amount from opened packages (every consumable item, in either unit; hidden for a non-consumable item)
- **Pack button** (`Package` icon) - Converts all complete units from unpacked into packed packages. In package mode: floors unpacked count and adds to packed. In measurement mode: uses `amountPerPackage` to calculate whole packages. Disabled when there are no complete packages available in unpacked.
- **Unpack button** (`PackageOpen` icon) - Unpacks 1 package from packed to unpacked. In package mode: decrements packed by 1, increments unpacked by 1. In measurement mode: decrements packed by 1, adds `amountPerPackage` to unpacked. Disabled when `packedQuantity < 1`.

**Every number input holds the user's raw TEXT while it is being edited.** The five values stored as numbers (`packedQuantity`, `unpackedQuantity`, `targetQuantity`, `refillThreshold`, `consumeAmount`) render through `numericInputProps()` in `ItemForm.tsx`, which keeps the in-progress text in a `numericDrafts` map and moves the numeric state only once that text parses. Without it a controlled input holding a **number** cannot represent `''`, `'2.'` or `'-'`: `Number('') === 0`, so backspacing the last digit of a field showing `0` produced no state change at all, React force-wrote `"0"` back into the DOM node and put the caret at the end — which the user reads as *"the field lost focus and ate my first keystroke"*. A draft is discarded the moment its remembered number stops matching the state (Pack/Unpack, the unit switch), and the prop-sync effect clears the whole map, so no in-progress text survives a form reset.

- **Blur is where a field settles**, not keystroke: an empty/unparsable field resolves to `0`, and Unpacked's `roundToStep(…, consumeAmount)` runs there too. Rounding on every keystroke destroyed a partially typed decimal — typing `2.5` landed on `3` before the `5` was pressed. The rounding itself is unchanged, only deferred.
- **`consumeAmount === 0` means "no step size", honestly, everywhere in this form** (designer ruling, 2026-08-24) — so nothing may fabricate a `1` for it. Both routes pass `item.consumeAmount ?? 0` into `initialValues` (the `??` is unreachable: `consumeAmount` is a required `number` on `Item`, the v16 upgrade backfills every pre-v16 row and `createItem` always sets it), and `ItemForm` derives one `quantityStep = consumeAmount > 0 ? consumeAmount : 'any'` for the Unpacked / Target Quantity / Refill When Below `step` attributes — `step={0}` is invalid HTML, so **"no step" is spelled `step="any"`**. Unpacked's blur normalizer passes `consumeAmount` straight to `roundToStep`, which returns the value untouched for a step `<= 0`; such an item's decimal is therefore kept, not silently rounded to a whole unit. The Info tab's `consumeAmount > 0` validation ("Must be greater than 0.") stays. Pinned in `ItemForm.test.tsx` (display, the three `step="any"` attributes, no blur rounding, plus a `consumeAmount: 2` control that must still snap) and end-to-end in `$id.test.tsx`. Deliberately **not** applied to the stepper/recipe call sites, whose `|| 1` means something else there — a `+`/`−` increment must be non-zero to be usable, and a recipe `defaultAmount` of `0` means "optional, unchecked".

- **0 is no longer the create default — 1 is** (designer ruling, 2026-08-24, reversing `6302ee97`). A new item must be **valid by nature**: it opens on a clean Info tab instead of on "Must be greater than 0.". The default lives in `createItem` (`db/operations.ts`) and in the cloud `createItem` resolver (`apps/server/src/resolvers/item.resolver.ts`). Since the template fill form, Add Item (`NewItemDialog`) has its own **Amount per Consume** field, which starts at 1 (`useState(1)`), and it always sends the number in that field. So 1 is now written in three places: change all three. A create call site with no such field passes no `consumeAmount`. Both `createItem`s apply it with `??`, not `||`, so an explicit `0` still survives and still means "no step size". Everything in the bullet above is therefore unchanged: 0 stays reachable through an explicit set, a restored backup, or an item created while the 0 default was live. Every test that exercises 0-behaviour must set `consumeAmount: 0` **explicitly** rather than relying on a default — `$id.test.tsx`'s "a consume amount of 0 is displayed honestly" describe and `$id/stock.test.tsx`'s Save-not-blocked guard both do. The defaults themselves are pinned in `db/operations.test.ts` and `apps/server/src/resolvers/item.resolver.test.ts`.
- **The submitted payload stays numeric.** `ItemFormValues` is untouched and `buildStockUpdates` / `buildInfoUpdates` / the Pack/Unpack math still receive real numbers. `amountPerPackage`, `estimatedDueDays` and `expirationThreshold` are `string | number` and already kept their raw text, so they are deliberately left alone.
- **jsdom cannot reproduce the caret jump** — `userEvent` keeps its own value buffer independent of React's write-back, so a save round-trip test stays green against the old code. The behaviour is pinned in `ItemForm.test.tsx` (empty field, deferred rounding, blur resolution, draft reset); `$id/stock.test.tsx` only guards the numeric submit shape.

**Stock Status layout:** Each quantity row pairs with its action button inline:
- Row 1: Packed input + **Unpack** button
- Row 2: Unpacked input + **Pack** button

**Pantry page:** an item card has no + and - buttons. Its stock is changed in `QuickUpdateDialog`
(`onQuickUpdate`), which has the same Pack and Unpack. Nothing packs opened packs by itself.

**Location:** Item detail Stock tab (`/items/$id/stock`) via ItemForm. The units these quantities are counted in are global settings on the Info tab component

**Behavior:**
- Pre-populates with current `item.packedQuantity` and `item.unpackedQuantity`
- The steppers stop at 0. A typed negative number shows no error in this form
- An unpacked amount of one package or more shows no warning. It only turns the **Pack** button on
- A save that changes the on-hand total writes one "Stock count" log row (since 2026-11-25;
  before, it wrote no log). See *6. Log* above
- Use for initial setup, corrections, or adjustments

**Files:**
- `src/routes/items/$id/stock.tsx` - Stock tab form with quantity fields
- `src/routes/items/$id.test.tsx` - Component tests
- `src/lib/quantityUtils.ts` - `computePack()`, `computeUnpack()`, `computeFillToFull()` and `convertTrackedQuantities()` (the unit-switch conversion of the three tracked quantities); `getStockPreview()` (the Stock tab's progress-row derivation, shared with `QuickUpdateDialog` — see `components/CLAUDE.md`)

### What a location viewer sees on the Stock tab (cloud, households H5 task F.6)

Each pager page follows the caller's role at THAT page's location, not at the active one and not the household role. The pager itself lists only locations with a role (`useLocations()` is the switcher's list).

| Role at the page's location | Stock form | Remove from location | Add to location (not-stocked page) |
| --- | --- | --- | --- |
| `viewer` | `ItemForm readOnly`: numbers and due date `readOnly`, steppers, Pack, Unpack, Clear and Fill to Full disabled, no Save; the note `common.locationViewOnly` above it | hidden | hidden |
| `participant` | editable | hidden | shown |
| `organizer` | editable | shown | shown |

A household manager who is only a viewer of a location sees that page read only (Review Focus 4 of the H5 plan). Tests: `routes/items/$id/stock.roles.test.tsx` (three people who differ only in the role on the page's location, a second location with another role, a third with none).

**The Info tab's unit switch** (`applyUnitSwitch`) asks `participant` on EVERY location it converts. When the person may only view one of them, the confirm dialog shows that row with `common.locationViewOnly` and its save is off (`conversionEditState`), so the `FORBIDDEN` is not reached.
