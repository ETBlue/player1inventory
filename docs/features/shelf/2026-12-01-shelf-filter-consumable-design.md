# Design: a Consumable rule on filter shelves

Date: 2026-12-01. Branch `feature/shelf-filter-consumable`, from `origin/develop` at
`1967380b`. Brainstorming: `2026-12-01-brainstorming-shelf-filter-consumable.md`. Plan:
`2026-12-01-shelf-filter-consumable-plan.md`.

Status: designed, not built. Owner answers (2026-12-01 and 2026-12-02) are in the
brainstorming log, Q5 to Q12; this version of the design follows them.

Related work, planned, not part of this design: a "Permissions and read-only" pattern page in
the design guide (`apps/design`), a separate docs PR.

## 1. Goals

A filter shelf can hold "only food" or "only cups and plates", by the item's Consumable
flag, alone or with the tag, vendor and recipe rules.

| As a | I want | So that I can |
|---|---|---|
| household owner or manager | a filter shelf with the rule "Consumable" or "Not consumable" | keep consumables and household goods on separate shelves without tagging each item |
| household owner or manager | the "Add to shelf" dialog to offer "Mark as not consumable" (or "Mark as consumable") when the item has the other value, and to say how many recipes it leaves | put an item on the shelf in one step, and see what else changes before it is saved |
| household owner or manager | the shelf settings to stop me from combining "Not consumable" with a recipe rule | never make a shelf that can hold nothing |
| household member | see the rule on the shelf settings page, read only | understand why an item is on a shelf |
| app coder (a person or an AI agent) | one place that builds a `filterConfig` from a patch, and a test on every copier | add a filter key later without losing it in one of seven copies |

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| C1 | `FilterConfig.consumable?: ConsumableRule`, with `type ConsumableRule = 'consumable' \| 'notConsumable'` in `@p1i/types`. No key means Any | owner answer Q1. The same values as `ConsumableFilter` minus `'all'`, so `lib/filterUtils.ts` can say `ConsumableFilter = 'all' \| ConsumableRule` |
| C2 | A filter shelf whose only rule is Consumable is valid. `matchesFilterConfig` with no tag, vendor or recipe rule already matches every item, so such a shelf matches every item with that value | owner answer Q1. No new check is needed |
| C3 | Matching is web only: one new clause in `matchesFilterConfig`, `isConsumable(item) === (rule === 'consumable')` | owner answer Q4. Every shelf surface (`ShelfGroupView`, `ShelfDetailView`, the Unsorted shelf, the settings shelf list counts) calls `matchesFilterConfig`, so they all follow |
| C4 | Server GraphQL: `enum ConsumableRule { consumable notConsumable }`; `consumable: ConsumableRule` on `type FilterConfig` and `input FilterConfigInput`; `consumable: Boolean` on `input ApplyShelfFilterPicksInput`. All optional and nullable | owner answer Q4. Only additive, optional schema changes, so today's web stays valid |
| C5 | No Prisma migration and no Dexie version. Both stores keep `filterConfig` as JSON with no index on it | the column is `Json?`; the Dexie `shelves` store indexes `type` and `order` only |
| C6 | `updateShelf`: when `filterConfig` is given and has NO `consumable` key, the server keeps the stored rule. `consumable: null` removes it. A value sets it. The stored JSON never holds `consumable: null`; "Any" is a missing key | an old web bundle (and today's web, after PR A) sends `filterConfig` without the key on every filter edit and every shelf rename. Without this rule each such save would erase the rule. graphql-js leaves an absent input field out of the args object, so absent and `null` can be told apart |
| C7 | `createShelf`, `bulkCreateShelves`, `bulkUpsertShelves`: write what the input says. No key means no rule | a create has nothing stored to keep. An import restores the file as it was, the same rule as `Item.consumable` in a backup (a file with no value writes the default) |
| C8 | A `FilterConfig.consumable` field resolver answers `null` for any stored value that is not one of the two enum names | the column has no schema. A hand-edited row would otherwise make the enum serializer throw, and one bad row would fail the whole `shelves` query |
| C9 | The server does NOT refuse "Not consumable" plus recipe ids | owner answer Q3 puts the block in the web. A rule that matches nothing harms no data; refusing it would also refuse an import of such a file |
| C10 | `applyShelfFilterPicks` order, inside its ONE transaction, after reading the item: (1) the flag (`input.consumable`, when given and different from the stored value); (2) the stock conversions (C25); (3) when the flag became `false`, `tx.recipeItem.deleteMany({ where: { itemId } })`; (4) tags; (5) vendor; (6) recipe, whose check reads the NEW value. So `consumable: true` with `addRecipeId` lets a non-consumable item join a recipe, and `consumable: false` with `addRecipeId` is refused with `NOT_CONSUMABLE` and nothing is written | owner answer Q2. The same delete rule as `updateItem` (`item.resolver.ts:358-359`) and `applyUnitSwitch` (the delete after the recipe writes). One transaction, so a refusal rolls back the flag and the stock too |
| C11 | A consumable item tracked in a measurement unit (`targetUnit === 'measurement'`) cannot be marked not consumable from a shelf. Its search row shows the note `pantry.quickUpdate.settings.consumableOnInfoTab` ("This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab.") in place of **Add to shelf**, through the existing `blockedNote`. The server does not refuse it (`updateItem` and `applyUnitSwitch` do not either) | owner answer Q6 (2026-12-01). The item page turns "Track in measurement" off with Consumable, and the quick edit dialog blocks the same case (quick edit design, owner decision P1). Because of this rule, a shelf write never changes the unit, so the stock conversion of C12 is always "package item → non-consumable" |
| C12 | Marking an item not consumable from a shelf does the SAME stock changes as the item page and the quick edit dialog: at every location the item is stocked in, opened stock goes to 0 and the target and the refill threshold are rounded UP to whole packs; the item leaves every recipe. The web builds the change with the existing planner, `planItemSettingsChange` (`lib/itemSettingsChange.ts:132`), with `next.consumable: false` and the item's stored unit and package size, exactly as `useQuickUpdateSave` does (`hooks/useQuickUpdateSave.ts:72-87`). Packed stock is never changed | owner answer Q5 (2026-12-01): full conversion, not flag only. Reusing the planner means the three surfaces cannot drift: the Info tab, the quick edit dialog and the shelf dialog read one rule |
| C13 | The picks dialog shows Consumable as one more axis, FIRST, with `kind: 'consumable'`: a met line "Already set: Consumable" when the item has the shelf's value; otherwise a radio group with ONE option, "Mark as consumable" or "Mark as not consumable", picked by default (`defaultPicksFor`). It cannot be turned off. For "not consumable" the row also shows the change summary (C24) | owner answer Q7 (2026-12-01). A one-option radio group is what a one-vendor axis already shows, so the dialog keeps one pattern and Add keeps one rule ("every open axis is picked"). First, because it decides whether a recipe axis below it can be written |
| C14 | Create from search on a filter shelf writes `consumable: false` when the rule is Not consumable. Nothing else of the rule is written, as today | owner answer Q2. A shelf whose only rule is Consumable then shows the new item at once |
| C15 | `isFilterConfigSatisfiable` answers `false` for Not consumable plus any recipe id. Such a shelf (made by an import, an old bundle or another tab) keeps the inert "Doesn't match this shelf's filters" note | no press can make an item match it |
| C16 | The existing `blockedNote` for a non-consumable item with an unmet recipe axis (#437) does NOT apply when the rule is Consumable: the dialog marks the item consumable first, so the recipe link is allowed | without this the row would say "cannot be added to a recipe" when the dialog could add it |
| C17 | Settings › Shelves › Filters: a **Consumable** section, FIRST, as a Radix `RadioGroup` with three options, "All (N)", "Consumable (N)", "Not consumable (N)", saved at once like the badges. A member sees it disabled | owner answer Q8 (2026-12-01) for the labels: the item filter's "All / Consumable / Not consumable". Three choices, one at a time: a radio group says that to a screen reader without new keyboard code. First, because it is short and decides whether the Recipes section is enabled |
| C18 | While Not consumable is chosen, the Recipes section's unselected badges are `aria-disabled`, with the note "Recipes hold consumable items only." under the heading, named by each badge's `aria-describedby`. A recipe that is still selected (old data) stays pressable, so it can be removed | owner answer Q3. "Removable but not addable" is the rule the recipe editor and the item Recipes tab already follow for an old link |
| C19 | Choosing Not consumable while recipes are selected opens an `AlertDialog`: "Remove the recipe filters?", with **Cancel** and **Remove and continue**. Confirm saves ONE `filterConfig` with the rule and no `recipeIds`. Cancel changes nothing | owner answer Q3. One write, so another tab never sees the half state |
| C20 | `AddShelfDialog`: a `ConsumableFilterDropdown` after the recipe dropdown; the same block and the same question as C18 and C19. `RecipeFilterDropdown` gets a `disabled` prop and the note | owner answer Q3 ("Same in AddShelfDialog"). The dialog already uses filter dropdowns, so it reuses the item list's Consumable dropdown |
| C21 | One pure builder, `buildFilterConfig(base, patch)` in `lib/shelfUtils.ts`, used by `filters.tsx`, `$shelfId/index.tsx` and `AddShelfDialog`. Empty arrays are left out, as today; `consumable` is kept unless the patch names it | today `filters.tsx:46-81` and `$shelfId/index.tsx:83-95` each rebuild the object key by key, and both would drop a new key |
| C22 | `countSelectedFilters` counts a set Consumable rule as 1 | the settings list says "N filters"; a consumable-only shelf would read "0 filters" |
| C23 | `applyShelfFilterPicks` publishes `STOCK` at every location it converted (`publishChange`), as well as the household-level `CATALOG` it publishes today. The live-publish guard entry becomes `applyShelfFilterPicks: { kinds: ['CATALOG', 'STOCK'] }`; the field counts (78 and 7) do not change. `createShelf` and `updateShelf` keep `CATALOG` only | `applyUnitSwitch` publishes `STOCK` for its conversions for the same reason: the web refetches `PantryData` and `ItemStocksForItem` only on `STOCK`, so without it other tabs keep showing the opened stock. `publishChange` also sets `Location.dataUpdatedAt` for `STOCK` (households H7b), which is right: the stock did change |
| C24 | The change summary is shown INSIDE the picks dialog, under the Consumable row, before Add: the existing `ItemSettingsChangeLines` (the recipes the item leaves, "It will be removed from N recipes…") and `ItemSettingsChangeTables` (one row per location: `Location \| Unpacked \| Target Quantity \| Refill When Below`; Unpacked as text `before → 0`, Target and Refill as number fields, C29), from `components/item/ItemSettingsChangeSummary/`. No second confirm dialog | owner answer Q5 asks for "the same kind of confirm/summary … in the picks dialog before saving". The picks dialog already IS a confirm step (designer ruling 2026-08-28: it always opens, to double-confirm what will be written), so a second dialog on top would ask twice. The two components are the ones the Info tab and the quick edit confirm show, so the text and the table are the same in all three places |
| C25 | One write in both modes. Cloud: `ApplyShelfFilterPicksInput` gains `stockConversions: [UnitSwitchStockConversionInput!]` (optional; the SAME input type `applyUnitSwitch` takes, `schema/itemStock.graphql:60-63`). Local: `applyShelfFilterPicksBatch` gains `stockConversions` and its transaction grows from `[db.items, db.recipes]` to `[db.items, db.itemStocks, db.recipes]` | owner answer Q5: one write if possible. Extending `applyShelfFilterPicks` keeps ONE transaction. The rejected options are in the brainstorming log, Q5 |
| C26 | No second copy of the conversion code. Server: the two parts of `applyUnitSwitch` that handle `stockConversions` move into `apps/server/src/lib/stockConversions.ts` and both resolvers call them: `requireStockConversions(ctx, householdId, itemId, conversions)` (today's loop at `itemStock.resolver.ts:389-392`: `participant` on every named location, and the location in the item's household, BEFORE the transaction) and `writeStockConversions(tx, itemId, conversions)` (today's loop at `:486-489`, `writeStock(…, tx)`), and the new check of C32. Local: the same split inside `db/operations.ts` (`writeStockConversions(itemId, conversions)`, the `upsertItemStock` loop of `applyUnitSwitchBatch`). Web: `planItemSettingsChange` and the two summary components are reused as they are | owner: "prefer reusing the existing conversion code over a second copy". The extraction changes no behaviour of `applyUnitSwitch`; its existing tests must stay green unchanged, which proves that |
| C27 | `applyShelfFilterPicks` refuses `stockConversions` unless `consumable` is `false` (`BAD_USER_INPUT`, before any read). The same rule in `applyShelfFilterPicksBatch` (throws) | the shelf write must not become a second, general stock writer. Turning an item consumable changes no stock (`planItemSettingsChange`, "Turning it on again changes no stock") |
| C28 | The dialog needs three reads for the plan: the item's stock rows at every location (`useItemStocks(itemId)`), the recipes (already loaded by `ShelfDetailView`) and the locations (`useLocations`, names and order only). While the stock rows or the recipes are not loaded, Add is off and the row says "Loading data…" (`common.loadingData`, owner answer Q10; this said a new key `items.searchTail.filterPicks.loadingData` until PR B, which reused the common key); when a read failed with nothing cached, Add is off and the row shows `items.detail.readsFailed`. The plan is computed when Add is pressed, from the data on screen | the quick edit dialog's rule (quick edit design, step 6; bug `docs/features/items/2026-11-26-bug-save-before-recipes-load.md`): a plan made before the reads land counts no location and no recipe, and would write a non-consumable item that keeps its opened stock |
| C29 | The new Target and Refill of each location in a "not consumable" change are number fields, filled with the suggested values (`plan.conversions[i].after`). Opened stays text, `before → 0`. Each field: whole numbers, 0 or more; an empty, negative or fractional value shows an error under the field and turns Add (shelf) / Apply (quick edit) / Save (Info tab) off. The values sent are the edited ones | owner answer Q9. The suggested value is a round-up, not a choice the person made |
| C30 | One component, built once in PR E: `ItemSettingsChangeTables` gains optional edit props (`edits`, `onEditsChange`, `readOnlyLocationIds`), and two pure helpers go into `lib/itemSettingsChange.ts`: `conversionsWithEdits(plan, edits)` (the conversions to send) and `conversionEditErrors(plan, edits)`. Without the edit props the table renders as text, as today. Editable only when `plan.toNonConsumable` is true. Rows of a plain unit switch on the Info tab stay text | owner answer Q9 ("one behaviour everywhere"). A plain unit switch can give decimals in a measurement unit, which the owner did not ask about |
| C31 | Surfaces: the shelf picks dialog (PR B), the quick edit confirm "Change settings for all locations?" and the Info tab's "Mark as not consumable?" dialog (PR E). The recipe amount table and the lines above the tables stay text everywhere | owner answer Q9, and Q12 (2026-12-02) for the Info tab |
| C32 | Server (PR A): `checkStockConversions` in `lib/stockConversions.ts`, called by both `applyUnitSwitch` and `applyShelfFilterPicks` before any write. Every given number must be finite and 0 or more; when the write leaves the item NOT consumable, `unpackedQuantity` must be 0 or absent, and `targetQuantity` and `refillThreshold` whole numbers. Else `BAD_USER_INPUT`, `extensions.reason` `INVALID_STOCK_CONVERSION`, nothing written | numbers typed by a person now reach the server. Today neither `applyUnitSwitch` nor `upsertItemStock` checks any stock number (`toData`, `itemStock.resolver.ts:52-63`). No current web sends a value this refuses: the planner's values are `ceil` of a number (`toWholePieces`), so the change to `applyUnitSwitch` refuses only hand-made requests. `upsertItemStock` stays unchecked (out of scope; known gap) |
| C33 | A location the person may not write (`!usePermissions().canEditLocation(locationId)`: `viewer`, or a role the web does not know yet) that is in `plan.conversions`: its row is read-only (text, `before → after`) with `common.locationViewOnly` under it, and Add / Apply / Save is off, before any write. The server's `FORBIDDEN` (`requireStockConversions`) stays as the guard. Local mode: `canEditLocation` is always true | owner answer Q11; Q12 confirms the Info tab is included. A refusal after Add tells the person nothing they could have known before. A viewer row that does not change is not in `plan.conversions`, so it does not block |
| C34 | Quick edit only (PR E): the ACTIVE location's row in the confirm is read-only and shows the target and refill typed in the quick edit dialog itself, with a note "Set in the quick edit." (`pantry.quickUpdate.settings.activeRowNote`). The dialog's own stock write (the second write of `useQuickUpdateSave`) writes that row, as today | reading the code: the confirm's rows come from the STORED stock rows (`useItemStocks`), but the second write sends the dialog's values for the active location (`hooks/useQuickUpdateSave.ts:158`), so today the active row can show a value that is not the one written. Two editable places for one number would make it worse. PR E checks this with a failing test first |

## 3. Data shape

```ts
// packages/types/src/index.ts
export type ConsumableRule = 'consumable' | 'notConsumable'

export interface FilterConfig {
  tagIds?: string[]
  vendorIds?: string[]
  recipeIds?: string[]
  // No key: any item. Read through `consumableRuleOf`, which answers
  // `undefined` for any other value (a hand-edited backup).
  consumable?: ConsumableRule
}
```

```graphql
# apps/server/src/schema/shelf.graphql
enum ConsumableRule {
  consumable
  notConsumable
}

type FilterConfig {
  tagIds: [String!]
  vendorIds: [String!]
  recipeIds: [String!]
  consumable: ConsumableRule
}

input FilterConfigInput {
  tagIds: [String!]
  vendorIds: [String!]
  recipeIds: [String!]
  "Absent: updateShelf keeps the stored rule. null: no rule."
  consumable: ConsumableRule
}

input ApplyShelfFilterPicksInput {
  itemId: ID!
  addTagIds: [ID!]!
  addVendorIds: [ID!]!
  addRecipeId: ID
  "Set the item's Consumable flag first. false also removes it from every recipe."
  consumable: Boolean
  "Only with consumable: false. Each location's numbers after the change (the
   input applyUnitSwitch takes). Absent or empty: no stock row is written."
  stockConversions: [UnitSwitchStockConversionInput!]
}
```

`ShelfInput` in `schema/import.graphql:165-175` uses `FilterConfigInput`, so the imports get
the field with no change there. `householdShelfRefs` (`import.resolver.ts:807-818`) spreads
`...fc` before it filters the three id arrays, so it keeps the key. A test pins that.

Codegen sets `enumsAsTypes: true` (`codegen.ts`), so the generated `ConsumableRule` is the
same string union as the one in `@p1i/types`.

## 4. Matching

`matchesFilterConfig(item, filterConfig, recipes, tags)` gains, before the tag clause:

```ts
const rule = consumableRuleOf(filterConfig)
if (rule && isConsumable(item) !== (rule === 'consumable')) return false
```

- `consumableRuleOf(fc)` answers `fc.consumable` when it is one of the two values, else
  `undefined`. Every reader uses it.
- `deriveFilterAxes` adds, FIRST, `{ key: 'consumable', kind: 'consumable', options: [{ id:
  rule, name: '', depth: 0 }], metBy? }`. `metBy` is the rule when the item already has that
  value. The name is empty: the dialog translates it, as it does the vendor and recipe axis
  labels. The "agrees with `matchesFilterConfig`" block in `shelfUtils.test.ts` gains rows
  for the new axis.
- `defaultPicksFor`: a consumable axis with no `metBy` gives `consumable: rule ===
  'consumable'`.
- `FilterPicks.consumable?: boolean`.
- `isFilterConfigSatisfiable`: `false` for Not consumable plus any recipe id (C15).
- `countSelectedFilters`: +1 for a rule (C22).

**The shelf page's own Consumable dropdown is NOT a second filter on a real shelf.** The
item filter row is hidden there (`hideFiltersToggle={!isUnsorted}`,
`components/pantry/ShelfDetailView.tsx:485`), and `displayedInShelfItems` applies the URL
filters only on the Unsorted shelf. So nothing changes there. On the Unsorted shelf the
dropdown still narrows the list after the shelf rules.

**The Unsorted shelf.** It lists items no shelf matches. A shelf whose only rule is
Consumable matches every consumable item, so after such a shelf exists, the Unsorted shelf
holds only non-consumable items that no other shelf holds. That is correct, and it is a
visible change; see *Risks*.

## 5. Settings UI

### Settings › Shelves › (a shelf) › Filters (`routes/settings/household/shelves/$shelfId/filters.tsx`)

- A **Consumable** section first, with the same heading style as Tags, Vendors and Recipes.
  A `RadioGroup` with **All**, **Consumable**, **Not consumable**, each with the number of
  items it keeps (`filterItemsByConsumable` over `useItems()`). It saves at once through
  `buildFilterConfig`. A member: the group is disabled (`canEditCatalog`).
- **Recipes** while Not consumable is chosen (C18): unselected badges `aria-disabled`, the
  note "Recipes hold consumable items only." under the heading (an id the badges name in
  `aria-describedby`), `toggleRecipe` refuses to ADD. A selected badge can still be
  pressed to remove it.
- **Choosing Not consumable with recipes selected** (C19): an `AlertDialog`.

| Part | EN |
|---|---|
| title | Remove the recipe filters? |
| text (`_one`) | This shelf filters by 1 recipe. Recipes hold consumable items only, so a "Not consumable" shelf cannot use a recipe filter. |
| text (`_other`) | This shelf filters by {{count}} recipes. Recipes hold consumable items only, so a "Not consumable" shelf cannot use a recipe filter. |
| buttons | Cancel · Remove and continue |

The headings "Vendors", "Recipes" and the empty states on this page are English literals
today (not translated). The new texts get i18n keys; the old literals stay as they are
(known gap).

### `$shelfId/index.tsx` (the shelf's Info tab)

The name save rebuilds `filterConfig` key by key (`:83-95`). It uses `buildFilterConfig(base,
{})` instead, so the rule stays (C21).

### `AddShelfDialog` (`components/shelf/AddShelfDialog/AddShelfDialog.tsx`)

- `ConsumableFilterDropdown` (value `'all'` by default) after `RecipeFilterDropdown`.
- While Not consumable: `RecipeFilterDropdown disabled` and the note under the dropdowns.
- Not consumable with recipes chosen: the same `AlertDialog` as above, opened on top of
  the dialog. Cancel keeps the old value.
- `handleSubmit` builds `filterConfig` with `buildFilterConfig`, so `consumable` is written.

## 6. The picks dialog and the search row

### `ShelfFilterPicksDialog`

- The consumable axis renders first. Its label is "Consumable"
  (`items.searchTail.filterPicks.consumableAxis`).
- Met: "Already set: Consumable" / "Already set: Not consumable" (the existing `met` key,
  with the name from `itemFilters.consumable.consumable` / `.notConsumable`).
- Open: one radio, "Mark as consumable" or "Mark as not consumable", picked by default.
- When the option is "Mark as not consumable", the change summary under it (C24): a new prop
  `consumablePlan: ItemSettingsPlan | null | 'failed'`, which `ShelfDetailView` builds (C28).
  - a plan: `ItemSettingsChangeLines` (it shows the existing
    `items.detail.unitSwitchDialog.removedFromRecipes` line when N > 0, and the
    `nonConsumableDescription` line when a location converts) and, when
    `plan.conversions` is not empty, `ItemSettingsChangeTables` (one row per location,
    `before → after`). The lines are named by the radio's `aria-describedby`;
  - `null`: "Loading data…" and Add off;
  - `'failed'`: `items.detail.readsFailed` and Add off.
  - the Target and Refill cells are number fields (C29), through PR E's edit props; a row
    the person may not write is read-only with `common.locationViewOnly` (C33); an error
    or a read-only row turns Add off.
- **The fields follow a fresher plan** (added in PR B task B.8, after the B.6 review).
  `ShelfDetailView` builds the plan on every render. A stale cached stock read (the cloud
  persisted cache, or the TanStack cache in local mode) can give the first plan, and a
  fresh read then replaces it. The rule, per field: a field the person has not changed
  (its text is still the suggestion it was filled with) takes the new suggestion; a field
  the person changed keeps their text. The person's text wins over a newer suggestion.
  `reseedEdits` in `lib/itemSettingsChange.ts`.
- `handleConfirm` sends `consumable` in `FilterPicks`. The plan itself is not sent: the
  caller turns `conversionsWithEdits(plan, edits)` into `stockConversions` (below).
- `axisSignature` already includes `key`, `metBy` and the option ids, so a changed rule
  resets the picks.

### `ShelfDetailView`

| Place | Change |
|---|---|
| `blockedNote` | (a) C16: the #437 note applies only when the rule is NOT Consumable. (b) C11: rule Not consumable, item consumable, `targetUnit === 'measurement'` → the Info tab note |
| `applyFilterPicks` | passes `consumable: picks.consumable` and, when it is `false`, `stockConversions: conversionsWithEdits(plan, edits).map(c => ({ locationId: c.locationId, quantities: c.after }))`, the mapping `useQuickUpdateSave` uses (`hooks/useQuickUpdateSave.ts:150-153`) |
| the plan (C12, C28) | for `livePicksItem` when the shelf's rule is Not consumable and the item is consumable: `useItemStocks(item.id)` (an empty id turns the read off), `useLocations()`, and the `recipes` it has; then `planItemSettingsChange({ item, next: { consumable: false, consumeAmount: item.consumeAmount, targetUnit: item.targetUnit, amountPerPackage: item.amountPerPackage }, recipes, stocks, locations, language })`. Recomputed on every render from the data on screen, read once on Add |
| `handleCreateFromSearch` | C14: `consumable: false` when the rule is Not consumable |
| the dialog | gets `consumablePlan` for `livePicksItem` |

### `useApplyShelfFilterPicks`

- `ApplyShelfFilterPicksVars.consumable?: boolean` and
  `stockConversions?: { locationId: string; quantities: Partial<StockFields> }[]` (the shape
  of `UnitSwitchBatchInput.stockConversions`).
- Local: `applyShelfFilterPicksBatch({ …, consumable, stockConversions })`. The local
  `onSuccess` also invalidates `['itemStocks']` and `['items', itemId]`, the keys
  `useApplyUnitSwitch` invalidates (`hooks/useItems.ts:1268-1274`).
- Cloud: `input.consumable: vars.consumable ?? null`, `input.stockConversions` when given.
  The `ApplyShelfFilterPicks` document also selects `consumable` in its answer, so the item's
  cache entry changes at once. `refetchAfterWrite` adds the stock reads (`PantryData` for
  the active location and `ItemStocksForItem` for the item) to `GetItems` and `GetRecipes`.

### `applyShelfFilterPicksBatch` (local, `db/operations.ts:702`)

`ShelfFilterPicksInput` gains `consumable?: boolean` and `stockConversions?` (C25, C27).
The transaction grows to `[db.items, db.itemStocks, db.recipes]`. In it, in C10's order:
the flag goes into the same `writeItemUpdate` call as the tag and vendor ids;
`writeStockConversions(itemId, stockConversions)` (the loop moved out of
`applyUnitSwitchBatch`, `db/operations.ts:659`, C26); when the flag is `false`,
`removeItemFromRecipes(itemId, now)` (`db/operations.ts:98`); the recipe check reads
`input.consumable ?? isConsumable(item)`. The conversion rows are finished rows from the
caller, so nothing non-Dexie is awaited inside the transaction (`db/CLAUDE.md`,
*Transactional batches*).

## 7. Server

| Place | Change |
|---|---|
| `schema/shelf.graphql` | the enum and the three fields (section 3) |
| `resolvers/shelf.resolver.ts` | `FilterConfig: { consumable }` field resolver (C8); `updateShelf` keeps a stored rule when the key is absent and drops the key for `null` (C6); `createShelf` drops a `null` key (C7); `applyShelfFilterPicks` as C10, C25, C27, with `requireStockConversions` before the transaction and `writeStockConversions` inside it, and `publishChange(ctx, ['STOCK'], …)` for the converted locations after the commit (C23) |
| new `lib/stockConversions.ts` | `requireStockConversions` and `writeStockConversions`, moved out of `applyUnitSwitch` (C26), and the new `checkStockConversions` (C32). `applyUnitSwitch` calls all three; the only behaviour change is C32's refusal of numbers no current web sends |
| `schema/shelf.graphql` and `schema/itemStock.graphql` | `ApplyShelfFilterPicksInput.stockConversions` names `UnitSwitchStockConversionInput`, which is declared in `itemStock.graphql`. The schema files are joined into one schema (`schema/index.ts`), so a type of one file can be used in another |
| `resolvers/import.resolver.ts` | no code change expected: `ImportedFilterConfig` (`:707`) gains `consumable?` for the type, and `householdShelfRefs` already spreads `...fc`. A `null` from the file is dropped on write, the same as `createShelf` |
| `lib/consumable.ts` | the comment table gains the `applyShelfFilterPicks(consumable: false)` row |
| authorization | `createShelf`, `updateShelf` and `applyShelfFilterPicks` already start with `requireCatalogRole(ctx, 'manager')`; `Item.consumable` is a catalog field. NEW for `applyShelfFilterPicks`: with `stockConversions`, the caller also needs `participant` on every named location (the `applyUnitSwitch` rule of 2026-09-20, through the shared `requireStockConversions`). One location below `participant` refuses the whole write with `FORBIDDEN`, before anything is written |

**Why two releases are really needed.** PR B's documents select `filterConfig { consumable }`
in `GetShelves`, `GetShelf`, `CreateShelf` and `UpdateShelf`, and send
`ApplyShelfFilterPicksInput.consumable` and `.stockConversions`. Today's server does not know either, so PR B's web
against today's server would fail GraphQL validation on every shelf query. So PR A (server)
is released first, then PR B. The rule in the root `CLAUDE.md` (*When the web needs a server
change first*) applies.

**Does `ShelfInput` need its own change?** No. It already names `FilterConfigInput`, so the
field arrives with C4. The web's import documents (`BulkCreateShelves`, `BulkUpsertShelves`
in `apollo/operations/import.graphql`) select `filterConfig` in their answers, which the web
throws away; adding `consumable` there is optional, and the plan adds it only to keep the
selections alike.

## 8. Backups

| Path | Today | Change |
|---|---|---|
| local export (`exportAllData`) | the raw Dexie rows | none; the key is in the row |
| cloud export (`exportData.ts:152`, through `toShelfInput`) | `toShelfInput` (`lib/importData.ts:1486-1525`) rebuilds `filterConfig` with three keys | keep `consumable` (through `consumableRuleOf`). **Without this a cloud backup loses the rule** |
| cloud import | `toShelfInput` again | the same fix |
| local import | `bulkAdd` of the file's rows (`importData.ts:2449`, `:2525`) | none; a bad value is read as no rule by `consumableRuleOf` |
| `deserializeShelf` (`lib/deserialization.ts:131-156`) | spreads `...filterConfig` | turns `consumable: null` from GraphQL into no key |

## 9. Live updates

`applyShelfFilterPicks` publishes `STOCK` at each converted location, plus the `CATALOG` it
publishes today (C23). `CATALOG` covers the item flag and the recipe links it deletes;
`STOCK` makes other tabs refetch `PantryData` and `ItemStocksForItem`. The live-publish guard
(`live-publish.guard.test.ts:174`) changes the kinds of that one entry to
`['CATALOG', 'STOCK']`; both list counts stay. A picks write with no conversion publishes no
`STOCK` (`publishChange` with an empty list sends nothing).

## 10. A11y

- Settings Consumable section: a Radix `RadioGroup` with a visible label and
  `aria-labelledby` the section heading.
- Disabled recipe badges: `aria-disabled` plus `aria-describedby` the note, the pattern of
  the recipe editor (#437).
- The question: a Radix `AlertDialog` (`role="alertdialog"`), focus starts on Cancel.
- The picks dialog: the consumable radio group is labelled by its axis label; the summary
  lines are named by the radio's `aria-describedby`; the location table is a real `<table>`
  with header cells (`ItemSettingsChangeTables` already is). Each number field has a label
  that names its location (`targetField`, `refillField`), and its error is named by
  `aria-describedby` with `aria-invalid`. A read-only row's note is named by the row's
  fields' description. The dialog scrolls inside
  `DialogMain` when the table is long, as the quick edit confirm does.
- Axe scans: light and dark, in `local` and `cloud`, of the Filters page with Not consumable
  chosen, the question dialog, `AddShelfDialog` with the dropdown open, and the picks dialog
  with the summary and a two-row location table. Dialogs use `checkDialogA11y` (`e2e/helpers/axe.ts`).

## 11. i18n keys

TW drafts need the owner's check in the UI.

| Key | EN | TW draft |
|---|---|---|
| `settings.shelves.filters.consumable.heading` | Consumable | 消耗品 |
| (labels) | reuse `itemFilters.consumable.all` / `.consumable` / `.notConsumable`: All, Consumable, Not consumable | 全部、消耗品、非消耗品 (existing) |
| `settings.shelves.filters.recipesNeedConsumable` | Recipes hold consumable items only. | 食譜只能放消耗品。 |
| `settings.shelves.filters.clearRecipes.title` | Remove the recipe filters? | 要移除食譜篩選嗎？ |
| `settings.shelves.filters.clearRecipes.description_one` | This shelf filters by 1 recipe. Recipes hold consumable items only, so a "Not consumable" shelf cannot use a recipe filter. | 這個貨架依 1 個食譜篩選。食譜只能放消耗品，所以「非消耗品」貨架不能用食譜篩選。 (built with 貨架, the app's word; the first draft said 層架) |
| `settings.shelves.filters.clearRecipes.description_other` | This shelf filters by {{count}} recipes. Recipes hold consumable items only, so a "Not consumable" shelf cannot use a recipe filter. | 這個貨架依 {{count}} 個食譜篩選。食譜只能放消耗品，所以「非消耗品」貨架不能用食譜篩選。 |
| `settings.shelves.filters.clearRecipes.confirm` | Remove and continue | 移除並繼續 |
| `settings.shelves.filters.clearRecipes.cancel` | Cancel | 取消 |
| `items.searchTail.filterPicks.consumableAxis` | Consumable | 消耗品 |
| `items.searchTail.filterPicks.markConsumable` | Mark as consumable | 標記為消耗品 |
| `items.searchTail.filterPicks.markNotConsumable` | Mark as not consumable | 標記為非消耗品 |
| (recipe line) | reuse `items.detail.unitSwitchDialog.removedFromRecipes_one` / `_other` | existing |
| (measurement note) | reuse `pantry.quickUpdate.settings.consumableOnInfoTab` | existing |
| (summary) | reuse `ItemSettingsChangeLines` and `ItemSettingsChangeTables` texts (`items.detail.unitSwitchDialog.*`) | existing |
| (a read failed) | reuse `items.detail.readsFailed` | existing |
| `common.loadingData` (built: reused, not a new `filterPicks.loadingData` key) | Loading data… | 正在讀取資料… (owner's text, Q10) |
| (a location the person can only view) | reuse `common.locationViewOnly`: "You can view this location, but not change it." | existing |
| `items.detail.unitSwitchDialog.wholeNumberError` (PR E) | Enter a whole number, 0 or more. | 請輸入 0 或以上的整數。 |
| `items.detail.unitSwitchDialog.targetField` (PR E) | New target quantity at {{location}} | {{location}} 的新目標數量 |
| `items.detail.unitSwitchDialog.refillField` (PR E) | New refill threshold at {{location}} | {{location}} 的新補貨門檻 |
| `pantry.quickUpdate.settings.activeRowNote` (PR E) | Set in the quick edit. | 已在快速編輯中設定。 |

`settings.shelves` already exists in `en.json` (`label`, `description`, `manage`), so the
new keys go under a new child, `settings.shelves.filters`. `items.searchTail.filterPicks`
exists too (`title`, `vendorAxis`, `recipeAxis`, `met`, `error`, `confirm`, `cancel`).

## 12. What the user gets / what the developer gets

### App UI (household owner, manager)

| Where | Before | After (PR A and PR B merged AND deployed) |
|---|---|---|
| Settings › Shelves › a shelf › Filters | Tags, Vendors, Recipes | also **Consumable**: All / Consumable / Not consumable, with counts. Not consumable disables Recipes, with a note; choosing it with recipes selected asks first |
| Settings › Shelves › Create Shelf | tag, vendor and recipe dropdowns | also the Consumable dropdown, with the same block |
| Settings › Shelves list | "N filters" counted tags, vendors and recipes | counts a Consumable rule too |
| Pantry › a filter shelf | items that match the tags, vendors and recipes | also by Consumable. A consumable-only shelf holds every item with that value |
| Pantry › a filter shelf › search › Add to shelf | asks for tags, vendor and recipe | also "Mark as (not) consumable", picked by default. For "not consumable" the dialog shows what else changes, the same summary as the item page: the recipes the item leaves, and each location's Unpacked, Target and Refill `before → after`. Add saves all of it in one write |
| Pantry and the item Stock tab, after "Mark as not consumable" | — | the item has no opened stock at any location, and the whole-pack targets and refill points the person accepted or typed |
| the same dialog, a location the person can only view | (after PR A alone, the server refuses with `FORBIDDEN` after Add) | that row is read-only with "You can view this location, but not change it.", and Add is off |
| Pantry › quick edit › "Change settings for all locations?", and the item Info tab's "Mark as not consumable?" (PR E) | each location `before → after` as text; a location the person can only view makes Apply / Save fail after the press | the new Target and Refill of each location are number fields; a view-only location is read-only and turns Apply / Save off; in quick edit the active location's row shows the numbers typed in the dialog |
| Pantry › a Not consumable shelf › a consumable item tracked in grams | — | the note "This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab." in place of **Add to shelf** |
| Pantry › a filter shelf › search › create | the new item gets nothing of the rule | it gets the shelf's Consumable value |
| Pantry › a "Consumable" + recipe shelf › a non-consumable item | "Not consumable, so it cannot be added to a recipe." | **Add to shelf**; the dialog marks it consumable, then adds it to the recipe |

After PR A alone: no visible change.

### App UI (household member)

| Where | Before | After |
|---|---|---|
| Settings › Shelves › Filters | read-only badges | also a read-only Consumable choice |

### Frontend code (developer)

| Where | Before | After |
|---|---|---|
| `filterConfig` copies | 7 places copy it key by key (`useShelves.ts` `toGqlFilterConfig`, `importData.ts` `toShelfInput`, `deserializeShelf`, `filters.tsx`, `$shelfId/index.tsx`, `AddShelfDialog`, the cloud export through `toShelfInput`); a new key is lost in silence | one builder, `buildFilterConfig`, for the three UI copies; each copier has a test that fails when `consumable` is dropped |
| `ConsumableFilter` | its own union | `'all' \| ConsumableRule`, one source of the two values |
| `shelfUtils` | three axis kinds | four; the "agrees with `matchesFilterConfig`" block covers the new one |
| "what turning Consumable off rewrites" | used by the Info tab and the quick edit dialog | used by the shelf dialog too, with no second copy: `planItemSettingsChange`, `ItemSettingsChangeLines`, `ItemSettingsChangeTables` |
| local stock conversion loop | inside `applyUnitSwitchBatch` | one helper, `writeStockConversions`, used by `applyUnitSwitchBatch` and `applyShelfFilterPicksBatch` |
| Cost | — | `ShelfDetailView` reads the picked item's stock rows and the locations while the dialog is open (two more reads) |
| `ItemSettingsChangeTables` | text only | optional edit props, used by three dialogs; two pure helpers (`conversionsWithEdits`, `conversionEditErrors`) with unit tests |

### Server and data (developer)

| Where | Before | After |
|---|---|---|
| `updateShelf` | replaces the whole `filterConfig` | the same, but keeps a stored `consumable` when the input has no key; so an old bundle cannot erase a rule it does not know |
| `applyShelfFilterPicks` | tags, vendor, recipe | also the Consumable flag, the stock conversions at every location and the recipe link delete, in the same transaction; it publishes `STOCK` too |
| `applyUnitSwitch` | holds its own location checks and conversion loop; checks no number | calls `requireStockConversions`, `checkStockConversions` and `writeStockConversions` (`lib/stockConversions.ts`), shared with `applyShelfFilterPicks`. New: a negative or non-finite number, or a non-whole target or refill for an item left not consumable, is refused (`INVALID_STOCK_CONVERSION`) |
| Cost | — | one more rule to remember: in `FilterConfigInput`, an absent `consumable` and a `null` one mean different things |

## 13. Risks

| Risk | What happens | Mitigation |
|---|---|---|
| A consumable-only shelf empties the Unsorted shelf of every consumable item | correct, but a person may not expect it | none in code; the shelf card counts show it |
| An old web bundle edits a shelf | keeps the rule (C6) | tested in PR A |
| An old web bundle IMPORTS a new cloud backup (its `toShelfInput` drops the key) | the rule is lost on that import | accepted; a device updates on the next service-worker prompt |
| A manager who is only a `viewer` at one location where the item is stocked | the row is read-only and Add is off (C33), so nothing is sent. If the web's role list is stale (the role changed in another tab), the server refuses with `FORBIDDEN` and the dialog shows its inline error | C33; the server check stays |
| The stock changes at another location while the dialog is open | the write sets that location's Unpacked, Target and Refill to the values computed when Add was pressed, so a change made in between is overwritten (Packed is never touched) | the same as the item page and the quick edit dialog: `stockConversions` carry final values, not changes. Known gap |
| A stale tab offers "Mark as consumable" plus a recipe for an item another tab already changed | the server reads the item inside the transaction and writes the asked value; the result is still a consumable item in the recipe | none needed |
| A stale tab picks a recipe on a shelf that another tab turned into Not consumable | the dialog sends `consumable: false` with `addRecipeId` → `NOT_CONSUMABLE`, nothing written, the dialog's inline error | the existing error path (`items.searchTail.filterPicks.error`) |

## 14. Known gaps

- The server does not refuse a measurement item in `applyShelfFilterPicks(consumable:
  false)`; only the web blocks it (C11). `updateItem` does not refuse it either.
- C33: a person who may not write one of the locations cannot mark the item not consumable
  from the shelf (or in quick edit, or on the Info tab) at all. There is no way to convert
  only the writable locations. This is the `applyUnitSwitch` rule (decided 2026-09-20: mixed
  units across locations are worse than a refusal); the web now says so before the press.
- C32: `upsertItemStock` still checks no number (a negative target can still be sent through
  the Stock tab's mutation by a hand-made request). Out of scope.
- C12: a location the caller has NO role on is not in `ItemStocksForItem`, so its row is not
  converted. It keeps its opened stock and its fractional target, which the read side shows
  as whole packed pieces (`getPieceCounts`). The same is true of the item page today.
- C12: the stock values are final values computed when Add is pressed; a stock change made at
  the same moment in another tab is overwritten (see *Risks*).
- Create from search still writes no tags, vendor or recipe from the rule (today's
  behaviour, unchanged).
- The Filters page's older texts ("Vendors", "Recipes", "No tags", "Not applicable") are not
  translated.
- The server accepts Not consumable plus recipe ids (C9); such a shelf shows the inert note.
- `consumableRuleOf` hides a bad stored value; nothing reports it.
- C32 is checked by the server only. Local mode writes the stock rows the web sends with no
  number check; the dialog's own field check (whole numbers, 0 or more) is the only guard
  there.
- The Filters tab's tag, vendor and recipe badges cannot be reached with the keyboard (no
  `tabIndex`, no Enter or Space). Older than this work; found in the B.5 review. **Fixed
  2026-12-03** on `fix/shelf-filter-badges-keyboard`: see
  [the bug doc](2026-12-03-bug-filter-badges-keyboard.md).
- "Mark as not consumable" for an item with no stock row to convert and no recipe shows no
  summary under the radio (the same as the item page and the quick edit dialog).

## As built: PR A (server, 2026-12-02)

Built on `feature/shelf-filter-consumable`. The task-by-task notes, the measured counts and
the mutation checks are in the plan, *As built: PR A*. What differs from this design:

| Design | As built |
|---|---|
| C26: `requireStockConversions(ctx, householdId, itemId, conversions)` | `requireStockConversions(ctx, itemId, conversions)`: the loop it replaces never used the household id. `toData` moved too, as `toStockData`, because `upsertItemStock` also uses it |
| C27: `BAD_USER_INPUT` | also `extensions.reason` `STOCK_CONVERSIONS_NEED_NOT_CONSUMABLE`; checked right after `requireCatalogRole`, before every other read |
| C32: `INVALID_STOCK_CONVERSION` | also `extensions.locationId` and `extensions.field` (the first bad number). `applyUnitSwitch` reads the stored flag with `nonConsumableItemIds`, only when the switch sets no `consumable` |
| C10: the order inside the transaction | as designed. The recipe check reads the in-memory new value, so where the flag WRITE sits in the transaction cannot be seen by a caller |

Measured: server tests 3270 / 98 files before, 3326 / 102 after. Live guard 78 / 7, unchanged.
`CLOUD_SPECS` 49 → 50. Server bundle 304.5 KiB. No web file changed; root `pnpm codegen`
writes both outputs against today's web documents.

## As built: PR B (web, 2026-12-03)

Built on `feature/shelf-filter-consumable-web`, tasks B.1 to B.8. The task notes are in the
plan (*PR B*, the *As built* bullets), the E2E tests and mutations in `e2e/CLAUDE.md`
(*`shelf-filter-consumable.spec.ts`*). What differs from this design:

| Design | As built |
|---|---|
| C28: a new key `items.searchTail.filterPicks.loadingData` | reuses `common.loadingData` ("Loading data…", the owner's TW text) |
| Section 6: the dialog fills the Target and Refill fields from the plan | the fields follow a fresher plan: an untouched field takes the new suggestion, a changed field keeps the person's text (`reseedEdits`, B.6 review) |
| Section 6: the lines are named by the radio | the lines sit in a `<p id>` that the radio names. A plan with no stock row and no recipe has no `<p>`, and the radio names nothing |
| Section 5: the Filters tab saves at once | it also turns its controls off while a save is in flight (B.5 review: two quick presses in cloud could send `consumable: null`); each Consumable radio names the member note |
| Section 5: `AddShelfDialog` asks the same question | after the question, focus goes back to the Consumable menu button (`ClearRecipeFiltersDialog` `returnFocusTo`). Without it focus landed on the dialog (found by E2E) |
| Section 11: TW drafts with 層架 | 貨架, the app's word |

Measured: web tests 5526 / 485 files before B.7 and B.8, **5535 / 485** after; server 3326 /
102 and `scripts/spec` 80, unchanged. `CLOUD_SPECS` 50 → **51** of 55 spec files. Server
bundle 304.5 KiB (no server change). The new spec: `local` 9 passed, 1 skipped; `cloud` 10
passed.

