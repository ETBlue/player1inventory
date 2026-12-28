# Design: bulk edit items

Date: 2026-12-05. Status: 🔲 Pending (design only; no code yet). Owner answers of 2026-12-05
are in (see *Owner answers*). Plan: [`2026-12-05-bulk-edit-items-plan.md`](2026-12-05-bulk-edit-items-plan.md).
Branch: `feature/bulk-edit-items`, from `develop` at `995d7d5e`.
Brainstorming log: [`2026-12-05-brainstorming-bulk-edit-items.md`](2026-12-05-brainstorming-bulk-edit-items.md).

Earlier work on the same problem (newest first):

- 2026-12-04 Quick edit settings UX — [`2026-12-04-quick-edit-settings-ux-design.md`](2026-12-04-quick-edit-settings-ux-design.md).
  The dialog this feature copies: the sections, the Consumable-off converted amounts
  (Q3, Q4), the confirm groups (Q14), the shown amounts after a unit switch (Q15).
- 2026-12-01 Shelf "Mark as not consumable" — `docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`.
  The editable conversion table (C29 to C34) and the server's number check (C32).
- 2026-11-30 Quick edit stock settings — `docs/features/pantry/2026-11-30-quick-edit-stock-settings-design.md`.
- 2026-11-26 "Active here" — [`2026-11-26-item-stock-active-design.md`](2026-11-26-item-stock-active-design.md).
- 2026-11-25 Consumable items — [`2026-11-25-item-consumable-design.md`](2026-11-25-item-consumable-design.md).
- 2026-11-28 Catalog names — [`2026-11-28-catalog-name-i18n-design.md`](2026-11-28-catalog-name-i18n-design.md)
  (the unit name maps and `unitNamesForWrite`).

## 1. Goals

A person can change the same settings on many items in one step. Example: mark 12 items as
not consumable at once.

| As a | I want | So that I can |
|---|---|---|
| household owner or manager who is a participant or organizer at this location | to pick several items in the Pantry list and change their settings together | fix many items in one step, not one dialog per item |
| household owner or manager (same location rights) | to pick items inside a shelf, vendor or recipe view | edit a group I already sorted, for example every item on my "Cleaning" shelf |
| household member who is a participant or organizer at this location | to change Target, Refill and Active here for many items at this location | keep my location's stock rules up to date without asking a manager (owner answer O4) |
| household owner or manager | the save to be all or nothing | trust that the list is either fully changed or not changed at all |
| location viewer | no Select button | not start an edit the server would refuse |
| app coder (a person or an AI agent) | one mutation that reuses the quick edit rules | keep one copy of the unit, consumable and recipe rules |

## 2. What the user gets

- A **Select** button on the Pantry list and on the shelf, vendor and recipe detail views.
- In Select mode, a checkbox on every card. A tap on a card selects it.
- **Select all shown** and a bottom bar: "3 selected", **Edit**, **Cancel**.
- **Edit** opens one dialog with quick edit's fields. Every field starts as "not changed".
  A field where the picked items differ shows **Mixed**.
- **Update** shows a confirm (and, for Consumable off, the converted amounts), then saves
  everything in one step. Select mode then ends.

## 3. What the developer gets

- One server mutation, `bulkUpdateItems`, with the same checks as `applyUnitSwitch`.
- The dialog reuses `StockSettingsFields`, `ExpirationFields`, `ActiveHereSwitch`,
  `ItemSettingsChangeSummary` and the plan in `lib/itemSettingsChange.ts`. The new pure
  rules (Mixed values, the same-unit rule, merging per-item plans) live in one new file,
  `lib/bulkItemEdit.ts`, and are unit tested there.
- Cost: one more mutation in the live guard list, one more Dexie batch writer, one more
  dialog. And a select state in four list views.

## 4. Decisions

| # | Decision |
|---|---|
| B1 | **Where.** Select mode on four lists: Pantry list (`PantryListView`), and the three group detail views (`ShelfDetailView`, `VendorDetailView`, `RecipeDetailView`). Not the group overview pages, not the search tail (its rows are items NOT stocked here, see B4), not Shopping or Cooking |
| B2 | **The detail views get two toolbar rows** (owner Q1). Row 1: `LocationSwitcher` (phone), Back, the title, and the settings link (shelf, vendor or recipe settings). Row 2: `ItemListToolbar` (sort, filters, search), with **Select** at its right end (its `children` slot). Today all of row 1 sits in `ItemListToolbar`'s `leading` and `children`. The Pantry list keeps one row: **Select** goes next to **Add** in `ItemListToolbar`'s `children` |
| B3 | **Who sees Select.** Everyone with `canEditHere` (from `useActiveLocationRights()`: `participant` or `organizer` at the active location). Owner answer O4 (2026-12-05) replaced default D5, which also asked for `canEditCatalog`. A location viewer sees no Select button. What the dialog lets each person change is B21. The server checks again (section 6, *Checks*) |
| B4 | **What can be picked.** Only rows the list shows as stocked at the active location: the main rows and the rows under "Inactive here". Not the search tail (`ItemSearchTail`). So every picked item has an `ItemStock` row at the active location |
| B5 | **Select mode.** Each card shows its checkbox (`ItemCard`'s existing `isChecked` / `onCheckboxToggle`, label "Select {name}"). A tap on the card toggles it; the card's link and the quick edit button do not show. Search, filters and sort still work (D2). Select mode is page state, not URL state: leaving the page ends it |
| B6 | **Select all shown** picks every pickable row the list shows now (B4). Picks hidden later by a filter or a search STAY picked; the bar count includes them. See open question O3 |
| B7 | **The bottom bar.** Fixed under the list: "{count} selected", **Edit** (off at 0), **Cancel** (ends Select mode, clears the picks). The count is in a polite live region. A picked item deleted by another tab (live update) leaves the picks |
| B8 | **The dialog.** Title "Edit {count} items". Body scrolls, footer stays (quick edit Q1). Three sections, in this order: (1) **At {location}**: Target, Refill, Active here; a line "Only at {location}." (2) **Stock Settings** (Consumable, Package Unit, Amount per Consume) with quick edit's line that it applies to every location. (3) **Advanced Stock Settings**, open: the expiration fields only (`ExpirationFields`: mode, "Expires in", "Warn before"). Not Track in measurement, Measurement Unit or Amount per Package (owner Q2) |
| B9 | **Not changed / Mixed / changed.** Each field has three states. It starts "not changed". It shows the common value when every picked item holds the same value, else **Mixed** (a number field: empty with the placeholder "Mixed"; the expiration select: "Mixed"; the package unit: placeholder "Mixed"; a switch: off look, with "Mixed" after its label and in its accessible description). Any change makes it "changed", and a **Reset** button appears next to it, which puts it back to "not changed". Update sends only changed fields (owner Q4). The rule is a pure function, `bulkFieldState(items, field)`, in `lib/bulkItemEdit.ts` |
| B10 | **The same-unit rule** (owner Q3, and owner answer O2 of 2026-12-05: **same kind only**). Target, Refill and Amount per Consume are on only when the picked items are ONE of: (a) all tracked in packages, whatever the package is called ("bag" and "bottle" count as the same); or (b) all tracked in a measurement unit, and the SAME measurement unit (all "g"). Two measurement unit maps are the same when they agree in every language both hold (trimmed, case ignored) and share at least one language: `{ en: 'g' }` and `{ en: 'g', tw: '克' }` match; `{ en: 'g' }` and `{ tw: '克' }` do not (nothing shared). The rule is ONE pure function, `sameTrackingUnit(items)`, in `packages/types/src/trackingUnit.ts`, so the web and the server use the same code (like `canChangeLocationRole`). Otherwise the three fields are off, with the note "These items are tracked in different units. Pick items tracked in packages only, or in one measurement unit, to change these numbers." The field label shows the unit when every item has the same shown name (for example "Target (g)"), else no unit ("Target (packs)" for kind (a) with different package names) |
| B11 | **Numbers for non-consumable items.** When any picked item is, or will be, non-consumable, Target and Refill take whole numbers only (step 1, an error under the field for a fraction). The server checks the same (section 6, check 10) |
| B12 | **Consumable changed → numbers locked.** When the person changes Consumable in this dialog, Target, Refill and Amount per Consume are reset to "not changed" and turned off, with the note "Change Consumable first. Then change the numbers." Reason: Consumable off rewrites those numbers per item and per location (B13); two sources for one number would be unclear. Turning Consumable back to "not changed" turns them on again |
| B13 | **Consumable off.** The web builds one plan per picked item with `planItemSettingsChange` (`next.consumable: false`; for an item tracked in a measurement unit also `targetUnit: 'package'` and the consume amount divided with `unitToggleScale`, as quick edit Q3). Items already non-consumable need no plan. The plans need every picked item's stock rows: cloud reads `allItemStocks` (one request), local reads `db.itemStocks` by item ids. Recipes come from `useRecipes()`. Update is off until both have loaded (bug `2026-11-26-bug-save-before-recipes-load.md`) |
| B14 | **The converted amounts step.** (Server since the A.4/A.5 review: a conversion row at the active location may go with `stock.isActive`. The web sends Active here in `stock` as usual and NO `isActive` in that conversion row; the server writes both on the row. B12 keeps Target and Refill out of `stock` while Consumable changes, so no field is set twice.) When any plan has conversions, Update opens a step that lists, per item (a heading with the item name), quick edit's table: `Location \| Unpacked \| Target \| Refill`, Unpacked as `before → 0`, Target and Refill as whole-number fields (shelf C29). The recipes each item leaves are listed too (`ItemSettingsChangeLines`). A location where the person is below `participant` locks the step, with quick edit's note (`conversionEditState`, `CONVERSION_LOCK_NOTE_KEY`) |
| B15 | **The confirm.** Always shown before the save. One sentence: "This changes {count} items." Then the changed fields under their group heading (`h3` + `ul`, quick edit Q14): "At {location}" (Target, Refill, Active here), "Stock Settings", "Advanced Stock Settings". The "At {location}" group says "Only at {location}"; the other groups say "In every location". Then the names of the picked items (a `ul`; more than 10 shows the first 10 and "and {n} more"). Owner default D8 named only "in all locations"; that is not true for the first group (see *What the brief got wrong*) |
| B16 | **Package unit** (owner default D9). It sets the unit NAME only. No amount depends on it, so nothing is converted. It is a name map in two languages, so the field is a `LocalizedNameField` with the "Other languages" fold. Update sends the WHOLE map to every item (`packageUnitNames`), so both languages end the same on every item. An empty map clears the unit. This is quick edit's write (`settingsToItemUpdates`). See open question O1 |
| B17 | **Amount per Consume.** Changing it re-snaps every recipe amount of each picked item (`calcNewDefault`, the plan's `adjustments`). The web merges the adjustments of all picked items into ONE full item list per recipe (a recipe may hold several picked items), and sends them as recipe updates |
| B18 | **Expiration.** The mode select, "Expires in" and "Warn before" are three fields, each with its own state (B9). Leaving "days from purchase" clears "Expires in" (quick edit Q10): the web sends `estimatedDueDays: null`, and the server clears it. Emptying "Expires in" or "Warn before" sends `null` the same way. An unknown mode is refused (`UNKNOWN_EXPIRATION_MODE`). Entering or leaving "date" mode writes no `dueDate` (quick edit Q9): a stored date stays; an item moved into "date" mode shows no date until one is set on its Stock tab |
| B19 | **After Update.** The dialog closes, Select mode ends (D10), the picked cards show their pending state until the refetch lands. A refusal or a network error keeps the dialog open with `common.saveFailed`; nothing was written (section 6, *The transaction*) |
| B20 | **Local mode.** The same UI. The save is one Dexie transaction (see *Local mode*) |
| B21 | **A household member** (owner answer O4). A member with `canEditHere` sees Select and the dialog, with ONLY the "At {location}" section (Target, Refill, Active here). The two catalog sections are HIDDEN, not shown read-only, and one line says "Only a household owner or manager can change item settings." Why hidden: quick edit shows the catalog fields read-only for a member (quick edit Q13) because there they show ONE item's real values, which is useful to read. In a bulk dialog most of them would show "Mixed", which tells the member nothing, and a long read-only block pushes the three fields they CAN change apart from Update. The confirm then has only the "At {location}" group. A manager or owner sees all three sections (B22) |
| B22 | **Rights inside the dialog for a manager or owner.** All three sections. They still need `canEditHere` to see Select at all (B3), because the "At {location}" fields are location writes. Consumable off also needs `participant` at every location of the conversions (B14) |

## 5. Sketch (phone width)

```
Pantry list, Select mode               The dialog
┌──────────────────────────────┐       ┌ Edit 3 items ───────────────┐
│ [≡] [↕] [🔍]  [Select ✓][+] │       │ AT MY HOME                  │
├──────────────────────────────┤       │ Only at My Home.            │
│ ☑ Rice          2 / 3 bag    │       │ Target (bag)   [  Mixed  ]  │
│ ☐ Salt          1 / 1 pack   │       │ Refill (bag)   [ 1 ] Reset  │
│ ☑ Flour         …            │       │ ◯ Active here   Mixed       │
│ ☑ Sugar         …            │       │ ▾ STOCK SETTINGS            │
│                              │       │   These settings apply to   │
├──────────────────────────────┤       │   every location…           │
│ 3 selected  [Cancel] [Edit]  │       │   ◯ Consumable   Mixed      │
└──────────────────────────────┘       │   Package Unit [ Mixed ]    │
                                       │   Amount per Consume [Mixed]│
Shelf view, two rows                   │   ▾ ADVANCED STOCK SETTINGS │
┌──────────────────────────────┐       │     Expiration [ Mixed ▾ ]  │
│ [←] Cleaning            [⚙] │       ├─────────────────────────────┤
│ [≡] [↕] [🔍]       [Select] │       │ [Cancel]          [Update]  │
└──────────────────────────────┘       └─────────────────────────────┘
```

## 6. The server: `bulkUpdateItems`

### Schema (`apps/server/src/schema/item.graphql`)

```graphql
extend type Mutation {
  # Many items, one change, ONE transaction (design 2026-12-05 bulk edit items).
  bulkUpdateItems(input: BulkUpdateItemsInput!): [Item!]!
}

input BulkUpdateItemsInput {
  # 1 to 200 ids, no repeats. Every id an item of the household the caller acts in.
  itemIds: [ID!]!
  # The same change for every item. Absent key: not changed. `null` CLEARS a
  # nullable column (`estimatedDueDays`, `expirationThreshold`) and means
  # "not changed" for a NOT NULL one (`consumable`, `consumeAmount`,
  # `expirationMode`). The `updateItem` rule, after the fix of 2026-12-05
  # (2026-12-05-bug-update-item-null-does-not-clear.md).
  settings: BulkItemSettingsInput
  # Per-location state at ONE location: the active location.
  locationId: ID
  stock: BulkItemStockInput
  # Only with `settings.consumable: false`: what differs per item (an item
  # tracked in a measurement unit moves to packages, quick edit Q3).
  perItem: [BulkItemOverrideInput!]
  # Each (item, location) row's numbers after Consumable off (the plan,
  # edited in the converted amounts step). At most 1000.
  stockConversions: [BulkStockConversionInput!]
  # Full item lists of the recipes whose amounts change. At most 200.
  recipeUpdates: [UnitSwitchRecipeUpdateInput!]
}

input BulkItemSettingsInput {
  consumable: Boolean
  consumeAmount: Float
  packageUnitNames: [LocalizedNameInput!]   # the whole map; [] clears the unit
  expirationMode: String
  estimatedDueDays: Int
  expirationThreshold: Int
}

input BulkItemStockInput {
  targetQuantity: Float
  refillThreshold: Float
  isActive: Boolean
}

input BulkItemOverrideInput {
  itemId: ID!
  targetUnit: String     # only 'package'
  consumeAmount: Float
}

input BulkStockConversionInput {
  itemId: ID!
  locationId: ID!
  quantities: ItemStockInput!
}
```

No old field (`packageUnit` alone) is accepted: a new bundle sends the map. The mirror column
is written from the map (`unitNamesForWrite`, `mirrorName`), as for every catalog write.

### Checks, in order, all before the transaction

"Catalog fields" means any of `settings` (with a key), `perItem`, `stockConversions` or
`recipeUpdates`. "Location fields" means `stock`. Owner answer O4: a call that sends ONLY
location fields must not need `manager`.

| # | Check | Answer when it fails |
|---|---|---|
| 1 | With catalog fields: `requireCatalogRole(ctx, 'manager')`. With location fields only: `requireCatalogRole(ctx, 'member')`, which only finds the household (the items must be in it). Both also give `HOUSEHOLD_CHANGED` for a stale tab, through `requireHousehold` | `FORBIDDEN` |
| 2 | `itemIds`: 1 to 200, no repeats; `stockConversions` at most 1000; `recipeUpdates` at most 200 | `BAD_USER_INPUT`, `extensions.reason` `BULK_LIMIT` |
| 3 | Something to write: at least one of `settings` (with a key), `stock` (with a key), `stockConversions`, `recipeUpdates` | `BAD_USER_INPUT`, reason `NOTHING_TO_CHANGE` |
| 4 | `requireCatalogIds(ctx, householdId, 'item', [...itemIds, ...recipe item ids])` | another household's id `FORBIDDEN`, an unknown id `BAD_USER_INPUT` |
| 5 | `stock` needs `locationId`, and `locationId` needs `stock`. Then, only when `stock` writes a key: `requireLocationRole(ctx, locationId, 'participant')`, `requireLocationInHousehold` and `requireLocationItems` | `BAD_USER_INPUT` / `FORBIDDEN` |
| 6 | When `stock` writes a key: every item has an `ItemStock` row at `locationId` (one `findMany`). A bulk edit never adds an item to a location | `BAD_USER_INPUT`, reason `NOT_STOCKED_HERE`, with the item ids |
| 7 | `perItem` and `stockConversions` only with `settings.consumable === false`; its ids are in `itemIds`, no repeats; `targetUnit` only `'package'`; not together with `settings.consumeAmount` | `BAD_USER_INPUT` |
| 8 | `settings.packageUnitNames` through `unitNamesForWrite` (unknown language); `settings.expirationMode` through `toExpirationMode`; `settings.consumeAmount` and every `perItem.consumeAmount` above 0 | `BAD_USER_INPUT`, `UNKNOWN_NAME_LANGUAGE` / `UNKNOWN_EXPIRATION_MODE` / no reason |
| 9 | `stockConversions`: each `itemId` in `itemIds`; no repeated (item, location) pair. A conversion at `locationId` may not set a field that `stock` also sets (`targetQuantity`, `refillThreshold`, `isActive`). Otherwise the `stock` keys join that conversion row, and the `stock` `updateMany` skips that item: Consumable off plus Active here off is one write per row. Then `requireStockConversions(ctx, itemId, list)` per item: `participant` on EVERY named location, each in the household. One location below `participant` refuses the whole call (the `applyUnitSwitch` rule of 2026-09-20). Then every pair has an `ItemStock` row (one `findMany`): a conversion never creates a row | `BAD_USER_INPUT` / `FORBIDDEN` / `NOT_STOCKED_HERE` with the item ids |
| 9b | The same-unit rule (B10), with the shared `sameTrackingUnit`, on the STORED items, when the call sends `stock.targetQuantity`, `stock.refillThreshold` or `settings.consumeAmount` (one `findMany` of `targetUnit` and `measurementUnitNames`) | `BAD_USER_INPUT`, reason `UNITS_DIFFER` |
| 10 | `checkStockConversions` per item, with `leavesNonConsumable` = `settings.consumable === false`, or no change and the stored item is not consumable (`nonConsumableItemIds`, one read). The `stock` numbers go through the same check, as one conversion per item at `locationId` (so a fraction for a non-consumable item is refused, B11) | `BAD_USER_INPUT`, `INVALID_STOCK_CONVERSION` |
| 11 | No recipe twice, and no item twice in one recipe's list (`BAD_USER_INPUT`; in the shared `requireRecipeUpdates`, so `applyUnitSwitch` refuses them too). Each recipe of `recipeUpdates` is the household's (`findFirst({ id, householdId })`); the recipe lists may not ATTACH a non-consumable item (the `applyUnitSwitch` code, with every picked item counted as it will be after this call) | `NOT_FOUND` / `BAD_USER_INPUT`, `NOT_CONSUMABLE` |

### The transaction

`prisma.$transaction(async (tx) => …, { timeout: 20_000 })`. The writes that are the same
for every item are ONE query each, so the time does not grow with the item count:

| Step | Query |
|---|---|
| item settings | `tx.item.updateMany({ where: { id: { in: itemIds }, householdId }, data })`, `data` from `buildItemUpdateData` (its `UpdateItemInput` shape), so the name, unit and number rules are the same as `updateItem`. Keys that map to `undefined` (`null` on a NOT NULL column) are dropped; no key left means no query and no `CATALOG` event |
| per-item overrides | one `tx.item.update` per `perItem` row |
| stock at the active location | `tx.itemStock.updateMany({ where: { itemId: { in: stockItemIds }, locationId }, data })` (rows exist, check 6). `stockItemIds` is every picked item minus the items whose conversion at `locationId` carries the `stock` keys (check 9) |
| conversions | `writeStockConversions(tx, itemId, list)` per item (one upsert per row) |
| recipes | per recipe: `deleteMany` + `createMany` (the `applyUnitSwitch` code) |
| Consumable off | `tx.recipeItem.deleteMany({ where: { itemId: { in: itemIds } } })`, AFTER the recipe updates, so a list that still names an item cannot bring it back |

A throw anywhere rolls back every write. No inventory log row is written (a settings change
is not a stock count; `applyUnitSwitch` writes none either). **Changed by bulk edit polish
(BP20, [design](2026-12-05-bulk-edit-polish-design.md) section 4):** a `packedQuantity` or
`unpackedQuantity` write in `stock` writes one `stockCount` row per item whose on-hand total
changed. No activity row (item writes are
not logged, households decision T51).

### Live events

After the commit, never inside the callback (root `CLAUDE.md`, *Live updates*):

- `CATALOG` (household level) when item rows or recipes changed.
- `STOCK` at `locationId` (when `stock` was written) and at every location of
  `stockConversions`, in ONE `publishChange` call (it removes duplicates, and it sets
  `Location.dataUpdatedAt`).
- No `LOG`. **Changed by bulk edit polish (BP20):** `LOG` in the same call when an amount
  write wrote a log row; the guard entry is `['CATALOG', 'STOCK', 'LOG']`.

`bulkUpdateItems` goes into `publishes` in `live-publish.guard.test.ts` with
`['CATALOG', 'STOCK']`. A test in `stock-live-publish.resolver.test.ts` or
`catalog-live-publish.resolver.test.ts` proves the calls, as for the other mutations.

### Answer

The updated items, read after the commit (`findMany` with tags and vendors, the
`toGraphQL` of `item.resolver.ts`). The web refetches the stock queries itself.

## 7. The web

### Data

| Part | What |
|---|---|
| `apollo/operations/items.graphql` | the `BulkUpdateItems` document. The schema is already in PR A, so codegen validates it |
| `db/operations.ts` | `bulkUpdateItemsBatch(input)`: the local twin (below) |
| `hooks/useItems.ts` | `useBulkUpdateItems()`: local → `bulkUpdateItemsBatch`, then invalidate `['items']`, `['itemStocks']`, `['recipes']`, `['sort']`; cloud → the mutation, then `refetchAfterWrite` for the pantry, stock and recipe queries |
| `hooks/useBulkItemEdit.ts` | the dialog's reads: the picked items, every picked item's stock rows (cloud `allItemStocks`, local `db.itemStocks`), `useRecipes()`, `useLocations()`, and `save(changes)` that builds the input |
| `lib/bulkItemEdit.ts` | pure rules: `bulkFieldState` (B9), `sharedTrackingUnit` (B10), `plansForConsumableOff` (B13), `mergeRecipeUpdates` (B17), `bulkInput(…)` (the mutation input). Unit tested |

### UI

| Part | What |
|---|---|
| `components/pantry/SelectModeBar` (new) | the bottom bar (B7). Story + smoke test |
| `components/item/BulkEditDialog` (new) | the dialog (B8 to B15). Uses `StockSettingsFields`, `ExpirationFields`, `ActiveHereSwitch`, `QuantityStepper` and `ItemSettingsChangeSummary`. Stories: all same, all Mixed, different units (numbers off), Consumable off with conversions, read-only lock |
| `hooks/useSelectMode.ts` (new) | the pick set, `selectAllShown`, dropping deleted ids |
| `PantryListView` | Select button, `ItemCard` checkboxes, the bar, the dialog |
| `ShelfDetailView`, `VendorDetailView`, `RecipeDetailView` | the two rows (B2), then the same as the Pantry list |

Some field components may need a `mixed` or `placeholder` prop (`StockSettingsFields`,
`ExpirationFields`, `ActiveHereSwitch`). Added as optional props, so quick edit and the item
page do not change.

### i18n (EN and a TW draft)

New keys under `pantry.bulkEdit.*`: `select`, `selectAllShown`, `selectedCount`,
`selectItem` ("Select {name}"), `edit`, `title` ("Edit {count} items"), `mixed`, `reset`,
`atLocation`, `onlyAtLocation`, `inEveryLocation`, `unitsDiffer`, `consumableFirst`,
`confirm`, `andMore`, `notStockedHere`.

## 8. Local mode

`bulkUpdateItemsBatch` in `db/operations.ts`, ONE `db.transaction('rw', [db.items,
db.itemStocks, db.recipes], …)`:

1. The same "attach a non-consumable item" check as `applyUnitSwitchBatch`
   (`nonConsumableIdsIn`, `refuseAttached`), with each picked item counted as it will be.
2. Every item: the settings through the local catalog name writer
   (`lib/catalogNameWrites.ts`, so the local mirror rule holds) and `writeItemUpdate`.
3. The per-item overrides.
4. The active location's `ItemStock` rows: `upsertItemStock` for target, refill and
   `isActive` only. A missing row throws `NotStockedHereError` (the server's check 6).
5. `writeStockConversions` per item; the recipe lists; then `removeItemFromRecipes` for
   each item when Consumable goes off.

A throw anywhere aborts the Dexie transaction, so nothing is written. No log row, like
`applyUnitSwitchBatch`. No role check (local mode is one person, root `CLAUDE.md`).

## 9. PR split and releases

| PR | What | Release |
|---|---|---|
| PR A, server | schema, resolver (`resolvers/itemBulk.resolver.ts`), tests (fakes: `ownedRowFake` needs `updateMany` with `{ in }`, which it has; `stockFake` for `itemStock.updateMany`), the live guard entry, an E2E API spec with no browser | release 1. Additive only (a new mutation and new inputs), so today's web stays valid |
| PR B, web | the document, local batch, hooks, Select mode on four lists, the two-row toolbar, the dialog, stories, unit tests, E2E UI specs, a11y scans | release 2, after Railway shows PR A's deployment active (root `CLAUDE.md`, *When the web needs a server change first*) |

PR B is large. It may split into B1 (Select mode, the bar, the two-row toolbar; Edit opens
nothing yet, so it is hidden behind B2) and B2 (the dialog and the save). Decide in the plan.

## 10. Tests

### Server (PR A)

`apps/server/src/resolvers/item-bulk.resolver.test.ts`, each with a fixture that can tell the
right code from a wrong one (root `CLAUDE.md`, *Proving a Test Works*):

| Test | Fixture that makes it able to fail |
|---|---|
| every item gets the settings | 3 items, 2 picked, the third must keep its values |
| a refusal writes nothing (each check of the table) | the store compared before and after |
| a throw in the transaction rolls back | a `recipeItem.createMany` that throws (fake), after the item writes |
| `stock` writes only `locationId` | the items stocked at 2 locations |
| `NOT_STOCKED_HERE` | one picked item with no row at the location |
| one viewer location in conversions refuses the whole call | 2 locations, viewer at one |
| non-consumable whole numbers | a fraction for a non-consumable item, in `stock` and in a conversion |
| Consumable off deletes recipe links of the picked items only | a recipe holding a picked and an unpicked item |
| unit map: both languages written, mirror written | a stored `{ en, tw }` map that differs from the sent one |
| household scope | one person in two households (`householdWorld`) |
| live events | `CATALOG` once, `STOCK` at the union of locations, nothing on a refusal |
| member rights (O4) | a member + location participant: a `stock`-only call writes; the same call plus one `settings` key is `FORBIDDEN` and writes nothing; a member who is a viewer at the location is `FORBIDDEN` |
| same kind (O2) | packages named "bag" and "bottle" pass; "g" and "ml" give `UNITS_DIFFER`; a package item and a "g" item give `UNITS_DIFFER` |

Mutation checks to run and report: drop `householdId` from the `updateMany` `where`; drop the
`locationId` from the stock `updateMany`; move the recipe link delete before the recipe
updates; skip check 6; skip `checkStockConversions` for `stock`.

### Web (PR B)

- `lib/bulkItemEdit.test.ts`: Mixed vs common value; the same-unit rule (package vs
  measurement, g vs ml, bag vs pack, no unit vs "pack"); merging two items of one recipe.
- `BulkEditDialog.test.tsx`: Update sends only changed fields; Reset; numbers off for
  different units; Consumable change locks numbers; the conversion step; the confirm groups.
- `useBulkUpdateItems` local test against Dexie: a thrown write leaves every item unchanged.
- View tests: Select hidden for a location viewer; a member sees Select and only the "At {location}" section; a tap toggles in Select mode;
  Select all shown skips the search tail; the two rows in each detail view.

### E2E

| Spec | Project | What |
|---|---|---|
| `bulk-update-items-api.spec.ts` (PR A) | `cloud`, no browser (`makeGql`) | real SQL: 3 items changed in one call and read back; a member's stock-only call passes and the same member's `settings` call is `FORBIDDEN`; a refusal (a viewer location in the conversions) changes none; `updateMany` stays inside one household (two households). The all-or-nothing case INSIDE the transaction: see open question O5. Also in `e2e/neonSpecs.ts`, because the transaction time matters on Neon (about 52 ms per query) |
| `bulk-edit-items.spec.ts` (PR B) | `local` and `cloud` | Select mode on the Pantry list: mark 3 items not consumable, one tracked in g (the conversion step), read back; the units-differ note (g and ml); bag and bottle items CAN share a Target; Select on a shelf view (the two rows); Mixed shows; a member changes Target for 2 items and sees no catalog section (cloud, a second browser) |
| `a11y.spec.ts` (PR B) | `local`, `pwa` | Select mode with picks; the dialog with Mixed fields; the conversion step; the confirm; light and dark; one phone-width scan |

## 11. A11y

- Each card checkbox is named "Select {item name}". In Select mode the card is not a link.
- The bar's count is a polite live region. **Edit** and **Cancel** are buttons with text.
- A Mixed switch keeps its label; "Mixed" is visible text, also linked with
  `aria-describedby`. A Mixed number field has a visible "Mixed" placeholder AND the same
  description, because a placeholder is not a label.
- A disabled number field is described by its note (B10, B12).
- Reset buttons are named "Reset {field}".
- The confirm lists are `h3` + `ul` (quick edit Q14).

## 12. Risks

| Risk | What the design does |
|---|---|
| The transaction times out (Prisma's default is 5 s; none set in the repo) | `updateMany` for the uniform writes, caps (200 items, 1000 conversions, 200 recipes), `timeout: 20_000`. The cloud-neon E2E row measures 200 items |
| The plan is built from stock rows read earlier. Another person changes a row before Update | The same gap as quick edit and the shelf dialog: the sent numbers win. Live updates refetch the rows, and the plan is built again while the dialog is open |
| A recipe list built from a stale recipe read drops a link another person just added | The same gap as `applyUnitSwitch`. Known |
| Sending the whole unit map overwrites a per-item other-language name (for example `tw: 袋` on one, `tw: 瓶` on another) | That is the intent: "the same unit for all". The fold shows the other language as Mixed when it differs. Open question O1 |
| A large pick in local mode | One Dexie transaction; Dexie has no timeout. No risk known |
| A member sends catalog fields by hand (not through the web) | The server asks `manager` for any catalog field (check 1). Tested |
| A role is taken away between the checks and the transaction | Known gap, no code change. The role reads run before the transaction, with no lock, the same as `updateItem` and `applyUnitSwitch`. The window is one request long |
| A stock row is deleted (for example by `removeItemFromLocation` in another tab) between the checks and the transaction | Known gap, no code change. A conversion then upserts and creates the row again, against B4. The same window as `applyUnitSwitch`, one request long. A fix would write conversions with `update` (P2025) instead of `upsert` |
| The merge of `stock` keys into a conversion row has no real-SQL test | Known gap. Covered by the Prisma fake only (`item-bulk.resolver.test.ts`, the Grams scenario). The test also cannot see that the merged item is skipped by the `stock` `updateMany`, because both writes give the same value |
| Check 9b reads the units as stored, not after `perItem.targetUnit` | Not reachable today: B12/O6 lock Target, Refill and Amount per Consume on any Consumable change, so PR B never sends both. Relax only together with that lock |
| While the dialog is open in cloud, every `STOCK` event refetches `AllItemStocks` (task B.5 put it in `QUERIES_BY_KIND.STOCK`): the household's rows, not only the picked items' rows | Known cost, no code change (review L7 of tasks B.5 and B.6). One read per event batch, only while the dialog is open (no other screen watches the query). Since the review fix of M3 the dialog also reads the rows again each time it opens |
| Two measurement items whose unit maps are BOTH empty | They count as different units (`sameTrackingUnit`), so a shared Target, Refill or consume amount is refused with `UNITS_DIFFER`. Accepted: such an item has no unit to show, and the person can set the numbers one item at a time |

## 13. Owner answers (2026-12-05)

| # | Answer | Where it changed the design |
|---|---|---|
| "At {location}" group | **Accepted**: Target, Refill and Active here change the active location only | B8, B15 |
| O2 same unit | **Same KIND only** (the owner chose this over the recommendation): all in packages, any package name; or all in the same measurement unit | B10, server check 9b |
| O3 hidden picks | **Keep them**; the confirm lists every picked item name | B6, B15 |
| O4 members | **Yes** (the owner chose this over the recommendation): a member with a participant or organizer role here sees Select; only "At {location}" is editable | B3, B21, B22, server check 1 |
| O1 package unit map | not answered. **Main session default, owner may change:** the whole map | B16 |
| O5 rollback proof | not answered. **Main session default, owner may change:** unit tests prove the rollback; the cloud spec proves one request writes every item and one refusal writes none | section 10 |
| O6 lock when Consumable turns on | not answered. **Main session default, owner may change:** keep the number lock for both directions | B12 |

## 14. Open questions (asked 2026-12-05; answers in section 13)

| # | Question | Recommendation |
|---|---|---|
| O1 | Package unit: send the WHOLE name map (both languages the same on every item), or only the app-language name (each item keeps its own other-language name)? | **Whole map.** The goal is "these items use the same unit". Keeping per-item other names would leave, for example, EN "bag" with TW 瓶. Quick edit sends the whole map too |
| O2 | "The same unit": same `targetUnit` only, or also the same unit NAME? For packages, "2" means 2 packages whatever the package is called | **Same kind AND same shown name.** It is the owner's wording, and "Target 2" on a mix of bags and bottles reads badly in one field. Easy to relax later |
| O3 | Picks hidden by a later filter or search: keep them, or drop them? | **Keep them**, and list every picked item's name in the confirm (B15), so nothing hidden is changed by surprise |
| O4 | A household `member` who is a location participant: allow a bulk edit of only "At {location}" fields? | **No, not now** (owner default D5). One rule is simpler; a later change can split it |
| O5 | How to prove "all or nothing" INSIDE the transaction on real SQL? Every check runs before the transaction, so a normal request cannot fail inside it | **Unit tests prove the rollback** (the fake's `runInTransaction`); the cloud spec proves one request writes every item and a refusal writes none. If the plan finds a request that fails inside the transaction on real Postgres (for example a repeated item in one recipe list, if the server does not refuse it first), add it then |
| O6 | Consumable ON at the same time as new numbers? (B12 locks the numbers on ANY Consumable change) | **Keep the lock for both directions** in the first version. Consumable on changes no stock, so it could be relaxed later with no server change |

## As built: PR A (server, 2026-12-05)

Built on `feature/bulk-edit-items` (tasks A.1 to A.7 of the plan, plus the review fixes
recorded in the plan as A.6b). Not merged, not deployed.

| Part | Where |
|---|---|
| the mutation | `apps/server/src/resolvers/itemBulk.resolver.ts` (`checkBulkUpdate`, then one transaction, then the live events, then the answer) |
| the same-unit rule | `sameTrackingUnit` in `packages/types` (shared with the web) |
| the recipe check and write | `lib/recipeUpdates.ts`, shared with `applyUnitSwitch` |
| live events | `CATALOG` (household level) when item rows or recipe lists changed; ONE `STOCK` call at the `stock` location (when `stock` writes items there) and every conversion location; nothing on a refusal or a failed transaction; no `LOG` |
| unit tests | `apps/server/src/resolvers/item-bulk.resolver.test.ts` (checks, write, live events) |
| real SQL | `e2e/tests/bulk-update-items-api.spec.ts`, 5 tests, in `cloud` and `cloud-neon`. On Neon one call for 200 items took 1112 ms |

What changed from this design while building it:

- Check 1 counts ANY settings key that is sent, `null` included, as a catalog field.
- Check 8 also refuses an unknown expiration mode and a consume amount of 0 or less.
- Check 9 lets a conversion at the `stock` location go with the `stock` keys (the A.6b
  review fix); the old text refused every such pair.
- A conversion needs an existing stock row and `settings.consumable: false`.
- The live event tests live in `item-bulk.resolver.test.ts`, not in a `*-live-publish`
  file (plan, *As built (task A.6)*).

Counts, measured 2026-12-05 after task A.7: live guard fields **79** in `publishes` and
**7** in `publishesNothing` (78 and 7 on `develop`); `.graphql` schema files **15**;
server tests **3417 / 104 files** (3402 / 104 before task A.6); cloud spec files **52 of 56**;
`NEON_SPECS` **9** files.

## As built: tags and vendors, server part (BE-S, 2026-12-26)

Issue #715. Four optional fields on `BulkUpdateItemsInput`: `addTagIds`, `removeTagIds`,
`addVendorIds`, `removeVendorIds`. Each changes the links of every picked item; a tag or
vendor in no list stays as it is. Household `manager`; at most four link queries in the same
transaction; `CATALOG` only when a link changed. The checks, the write and the known gaps:
[`2026-12-26-bulk-edit-tags-vendors-server.md`](2026-12-26-bulk-edit-tags-vendors-server.md).
The web part (BE-W, 2026-12-29): the dialog's tag and vendor tick lists, in
[`2026-12-29-bulk-edit-tags-vendors-web.md`](2026-12-29-bulk-edit-tags-vendors-web.md).

## As built: PR B (web, 2026-12-05)

Built on `feature/bulk-edit-items-web` (tasks B.1 to B.11 of the plan, the review fixes of
B.5 to B.8, and the main session review fixes M1, M2, L1 to L5 and T1 to T4 of B.7 and B.8).
Not merged, not deployed. **Release only after PR A's server is deployed** (Railway shows
the deployment of PR A's commit as active): the web document selects `bulkUpdateItems`.

| Part | Where |
|---|---|
| the local batch and the cloud document | `db/operations.ts` (`bulkUpdateItemsBatch`), `apollo/operations/items.graphql` (`BulkUpdateItems`) |
| the save hook | `useBulkUpdateItems` (`hooks/useItems.ts`) |
| the pure rules | `lib/bulkItemEdit.ts`; the limits and error names in `lib/bulkUpdateErrors.ts` |
| the dialog | `components/item/BulkEditDialog`, its reads in `hooks/useBulkItemEdit.ts` |
| Select mode | `hooks/useSelectMode.ts`, `components/pantry/SelectModeBar`, `components/pantry/SelectModeButton`, `ItemCard`'s `selectMode` |
| the four lists | `hooks/usePantryBulkEdit.ts`, used by `PantryListView`, `ShelfDetailView`, `VendorDetailView` and `RecipeDetailView` |
| E2E | `e2e/tests/bulk-edit-items.spec.ts` (7 tests, `local` and `cloud`), 3 scans in `a11y.spec.ts` |

What changed from this design while building it:

- **Picks belong to one location** (main session review M1). When the active location
  changes, or `canEditHere` turns false, Select mode ends and the dialog closes. The dialog
  keeps the location of Update in `Pending`, so Apply writes where the confirm said.
- **The Pantry list toolbar has two rows on a phone** (main session review M2). B2 kept it one
  row. Measured: at 360 px the sort direction button was covered, at 320 px three buttons
  were cut off. Below `sm` the sort, relations, filters and search buttons now go to a second
  row (`ItemListToolbar`'s `stackOnPhone`); from `sm` up it is one row. On a phone the
  toolbar also puts Select and Add BEFORE the second row in the DOM (`useMediaQuery`), so the
  Tab order follows the rows (final review of PR B, item 3). Rejected: CSS `order` (it does
  not change the Tab order) and two copies of the buttons, one hidden per width (jsdom
  tests do not apply `hidden`, so they would find each control twice).
- **Moving into "days from purchase" with Mixed days asks for the days** (review L1 of B.5 and
  B.6), and a field typed and emptied still asks (main session review L1).
- Update is off with 0 items (L2). The dialog says "Loading the stock…" until the fresh stock
  read answers (L3); there is no Retry button: after a failed read the message asks to
  reload.
- A disabled or pending card does not toggle in Select mode (L4). The "Saving {name}"
  spinner (`pantry.bulkEdit.savingItem`) is deleted (L5): no list saves one card at a time in
  Select mode, so it could never show.
- **Select all shown** sits in the bar (the design placed it nowhere in particular).
- Leaving "days from purchase" sends `estimatedDueDays: null` (B18), so the confirm lists
  "Expires in" too.

### i18n: TW drafts to review

Every key is under `pantry.bulkEdit`. The TW texts are drafts; the owner reviews them.

| Key | EN | TW draft |
|---|---|---|
| `mixed` | Mixed | 不一致 |
| `title_one` / `title_other` | Edit {{count}} item(s) | 編輯 {{count}} 個品項 |
| `atLocation` | At {{location}} | 在{{location}} |
| `onlyAtLocation` | Only at {{location}}. | 只套用到{{location}}。 |
| `inEveryLocation` | In every location. | 套用到所有據點。 |
| `memberNote` | Only a household owner or manager can change item settings. | 只有家庭擁有者或管理者可以變更品項設定。 |
| `unitsDiffer` | These items are tracked in different units. Pick items tracked in packages only, or in one measurement unit, to change these numbers. | 這些品項的計算單位不同。請只選以包裝計算的品項，或只選同一個計量單位的品項，才能變更這些數量。 |
| `consumableFirst` | Change Consumable first. Then change the numbers. | 請先變更「可消耗」，再變更這些數量。 |
| `packs` | packs | 包 |
| `reset` | Reset | 重設 |
| `resetField` | Reset {{field}} | 重設{{field}} |
| `targetField` | Target quantity | 目標數量 |
| `refillField` | Refill threshold | 補貨門檻 |
| `readsFailed` | Could not load the recipes or the stock of these items, so they cannot be saved. Reload the page to try again. | 無法載入這些品項的食譜或庫存，因此無法儲存。請重新載入頁面再試一次。 |
| `nothingChanged` | Change a field to update the items. | 變更一個欄位後才能更新這些品項。 |
| `confirmTitle_one` / `_other` | Change {{count}} item(s)? | 變更 {{count}} 個品項？ |
| `confirm_one` / `_other` | This changes {{count}} item(s). | 這會變更 {{count}} 個品項。 |
| `recipeAmounts_one` / `_other` | The amounts in {{count}} recipe(s) change too. | {{count}} 個食譜裡的數量也會變更。 |
| `itemsHeading` | Items | 品項 |
| `andMore_one` / `_other` | and {{count}} more | 還有 {{count}} 個 |
| `conversionsTitle` | Converted amounts | 換算後的數量 |
| `conversionsIntro` | These items become not consumable. Check the new numbers at each location. | 這些品項會改為不可消耗。請確認每個據點的新數量。 |
| `next` | Next | 下一步 |
| `numberError` | Enter a number, 0 or more. | 請輸入 0 或以上的數字。 |
| `daysError` | Enter a whole number of days, 1 or more. | 請輸入 1 或以上的整數天數。 |
| `select` | Select | 選取 |
| `selectAllShown` | Select all shown | 選取所有顯示的品項 |
| `selectedCount_one` / `_other` | {{count}} selected | 已選取 {{count}} 個 |
| `selectItem` | Select {{name}} | 選取{{name}} |
| `edit` | Edit | 編輯 |
| `selectBar` | Selected items | 已選取的品項 |
| `tooManyPicked` | You can edit up to {{max}} items at once. | 一次最多可編輯 {{max}} 個品項。 |
| `tooLarge` | This edit is too large to save at once. Pick fewer items. | 這次編輯的內容太多，無法一次儲存。請少選一些品項。 |
| `daysRequired` | Enter the days for these items. Their stored days differ. | 請輸入這些品項的天數。它們目前儲存的天數不同。 |
| `loadingStock` | Loading the stock… | 正在載入庫存… |

## What the brief got wrong

| The brief said | What was true | What was done instead |
|---|---|---|
| Target and refill are household-wide | They are per location (`ItemStock`) | An "At {location}" group; the confirm says "Only at {location}" (B8, B15) |
| Stock Settings = target, refill, Active here; Advanced = Consumable, consume amount, package unit, expiration | Quick edit's groups differ (`SETTINGS_GROUPS`) | Quick edit's groups, plus "At {location}" (B8) |
| Consumable off converts g / ml items | Any item with opened stock or a fractional target or refill gets conversion rows | Every row the plan gives is listed (B13, B14) |
| Confirm: "This changes N items in all locations" | Not true for Target, Refill, Active here | Per-group wording (B15) |
| Package unit: name only, no conversion | True for amounts. But the name is a two-language map, written by `unitNamesForWrite` | A `LocalizedNameField`, the whole map sent (B16, O1) |
| (not said) A consume amount change touches only the item | It re-snaps recipe amounts | Recipe updates in the mutation (B17) |
