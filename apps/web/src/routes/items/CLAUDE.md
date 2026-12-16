# Items

This file holds the code rules for the item pages (`/items/$id` and its tabs) and an index.

- **Code details are in `docs/global/code-reference/routes-items-*.md`** (2 files: each tab, state,
  traps, tests). **Before you change a tab, read its section there.** From the repo root:
  `grep -n '^#\|^\*\*' docs/global/code-reference/routes-items-*.md | cut -c1-150`, then read only
  that part.
- **When you change a tab, update its section there.** Change this file only when a rule or the
  index changes.
- Keep new detail, history, dates and reasons out of this file.
- Hook rules are in `apps/web/src/hooks/CLAUDE.md`, component rules in
  `apps/web/src/components/CLAUDE.md`, page rules in `apps/web/src/routes/CLAUDE.md`. They are not
  repeated here.

Paths like `lib/` and `hooks/` mean `apps/web/src/…`. `$id/…` means `routes/items/$id/…`.

## Design rules

The design guide is the single source of truth for what the user sees and why. Do not repeat its
rules here. Paths are under `apps/design/src/content/docs/`.

| Topic | Page, *section* |
|---|---|
| top bar and tabs row | `patterns/detail-page-top-bar.mdx` |
| Save: when it is on, where it is, Enter | `patterns/forms.mdx`, *When Save can be pressed*, *Save in the top bar*, *Enter submits the form* |
| leaving with edits | `patterns/forms.mdx`, *The unsaved changes dialog* |
| "applies to every location" in a heading | `patterns/forms.mdx`, *Say which locations a section applies to* |
| order of the stock fields | `patterns/forms.mdx`, *The order of the stock fields* |
| description, links | `patterns/forms.mdx`, *A description field*, *A links field* |
| the gear link to the Settings list | `patterns/list-toolbars.mdx`, *The settings button is always the right-most control* |
| where Back goes | `patterns/back-navigation.mdx`, *The rule* |
| what a role sees | `patterns/permissions.mdx` |
| stock numbers and units | `components/card.mdx`, *Stock numbers and units* |

## Rules

### Tabbed Item Form

Tabs: Info · Stock · Tags · Nutrients · Vendors · Recipes · Log.

| Tab | What it edits | Where Save writes |
|---|---|---|
| Info | name, links, description, stock settings: **global** | the `Item`: `buildInfoUpdates` in `$id/index.tsx` |
| Stock | packed, unpacked, due date, target, refill, `isActive`: **one location** | that location's `ItemStock`: `buildStockUpdates` in `$id/stock.tsx` |
| Tags, Vendors | the item's list | `useUpdateItem` with the whole list, no stock key |
| Nutrients | the item's nutrients, declined rows too | ONE `useSetItemNutrients` with the whole list |
| Recipes | `Recipe.items`, not the item | ONE `useSetItemRecipes` with the whole list |
| Log | nothing: read only, every location | no Save |

- A new global setting goes on Info. A new per-location value goes on Stock and into
  `STOCK_FIELD_KEYS` (`lib/itemStock.ts`).
- A new editable tab must be added to `editableTabPaths` in `$id.tsx`, or leaving it asks nothing.
- Every tab change goes through `handleTabClick`, the gear link too.
- `ItemForm` shows the parts named in `sections`. An error in a hidden part must not turn Save off.
- `ItemForm`'s `onSubmit` must not reject. It may answer `Promise<boolean>`.
- **Info:** send `links` only when the list changed. Names and units go in `newNames`
  (`infoNameMaps`), never in `updates`.
- **Clearing a field:** the form gives the key with `undefined`, and `JSON.stringify` drops it. So a
  clearable field needs `?? null` in `toUpdateItemInput` (`hooks/useItems.ts`). Write a test that
  EMPTIES the field: a test that fills it does not see the bug.
- A template pick or a name proposal only fills the form. Save writes it
  (`useNameProposalFills`, after the item's own write).

### The unsaved-changes dialog

- The dialog's Save runs the form's `SaveControl` (`hooks/useSaveControl.ts`). `save()` answers
  `true` only when everything is written. It never rejects and never navigates.
- The page moves only after `true`.
- When Save opens the converted amounts dialog first, `save()` waits for that answer. Take
  `pendingAnswerRef` BEFORE the first `await`. Cancel there answers `false`, and the page stays.
- When the form goes away with no new form (Remove from a location), call
  `registerDirtyState(false)` yourself.

### Saving Tags, Vendors and Recipes

- A press changes only the draft: `useRelationDraft(saved, existingIds, { canEdit, canAdd })`.
  `useRelationTabSave` gives Save and the leave guard. Do not write on a press.
- After a save call `draft.reset(sent)` with the list that was SENT, not the list on screen.
- "New tag", "New vendor" and "New recipe" create the row at once. The item gets it only on Save.
  A new recipe is created with NO items.
- The recipe amount of a new link is decided by the server and by `setItemRecipesBatch`, not by the
  tab: `consumeAmount`, or 1 when that is not above 0.
- A non-consumable item cannot be added to a recipe (`canAdd: false`). A remove is allowed. A refused
  save shows `common.notConsumable` and keeps the draft.

### Save waits for the recipes and the stock rows

- Info Save stays off until `useRecipes()` and `useItemStocks(id)` have data:
  `submitBlocked={readsMissing}`. Without them the page cannot see what a unit switch must rewrite,
  and it saves mixed units with no question.
- Test for `data === undefined`, not `isLoading`: a failed read is not loading.
- A new read that decides what Save rewrites must join `readsMissing`. `useLocations()` is not in it,
  on purpose: it only names rows.

### The unit-switch dialog lives on Info

A new tracking unit or consume amount, or Consumable turned off, can change numbers outside the
item. The dialog shows them first. Cancel writes nothing.

- The plan is `planItemSettingsChange` (`lib/itemSettingsChange.ts`), shared with `QuickUpdateDialog`.
  Change it there, not in the page. It is frozen while the dialog is open.
- **Confirm is ONE write:** `useApplyUnitSwitch()`, one Dexie transaction (`applyUnitSwitchBatch`) or
  one `applyUnitSwitch` mutation. Never split it: a failure in the middle leaves two units mixed.
- `unpackedQuantity`, `targetQuantity` and `refillThreshold` convert in **every** location, from each
  stored `ItemStock` row, never from the form. **`packedQuantity` is never converted.**
- A unit switch does not round to whole numbers (`convertTrackedQuantities`). 500 g of a 1000 g pack
  is 0.5. Only the switch to non-consumable rounds target and refill up.
- Cloud asks household `manager`, and location `participant` on EVERY location it converts, before
  anything is written. Do not convert only some locations. `conversionEditState` turns the save off
  first when a row is view only.
- Server: `writeStockConversions` must get the transaction's `tx`.

### The Consumable switch

- Off hides the measurement, expiration and unpacked fields. **The hidden values stay in the form and
  are saved unchanged.**
- Off on an item tracked in a measurement unit also moves it to packages, through the dialog above.
- Off removes the item from every recipe, in the same transaction. The dialog opens for that alone.
- A non-consumable item always saves `unpackedQuantity: 0`. Amount rounds DOWN, target and refill
  round UP (`getPieceCounts`).

### The Stock tab

- It pages over ALL the person's locations and opens on the active one. **Save writes to the location
  on screen:** pass `locationId` to `useUpdateItem`. Never use the active location here.
- Build the page item with `withLocationStock`. It removes the active location's values first. A
  plain spread can save one location's due date into another one.
- Keep the form keyed by the viewed location.
- **OMIT the `dueDate` key when "Expires on" is not shown** (it shows only for a consumable item with
  expiration mode `date`). `dueDate: undefined` deletes the stored date. `isActive` is always sent.
- Cloud: `toConfigInput` removes the stock keys from `updateItem`, and `upsertItemStock` writes them.
  It is a deny-list (`STOCK_FIELD_KEYS`). Do not change it to an allow-list: a forgotten field would
  be dropped with no error.
- The field order is shared with `QuickUpdateDialog`. Change both.
- **Remove from {location}** (`removeItemFromLocation`) deletes the `ItemStock` row, the item's logs
  and its cart entries at that location. The carts and the `Item` stay. The counts in the confirm
  must use the same location filter as the delete.

### Manual Quantity Input

- A number field holds the typed TEXT while the person edits (`numericInputProps`, `numericDrafts` in
  `ItemForm`). Do not bind a number straight to `value`: `''` and `2.` cannot be typed then.
- A field settles on blur: empty becomes 0, and Unpacked rounds to the step. Do not round on a key
  press. The caret jump does not show in jsdom.
- `consumeAmount` 0 means "no step size": use `step="any"` and no rounding. Do not put 1 in the field.
  Only a `+` / `−` press falls back to 1. Info refuses to save 0.
- **The default `consumeAmount` of a new item is 1.** It is in `createItem` (`db/operations.ts`), in
  the server's `createItem` (`item.resolver.ts`), both with `??` and not `||`, and in the start value
  of the Add Item field (`NewItemDialog`). Keep the three the same. A test about 0 must set it.

### What a household member sees

- Catalog tabs follow `canEditCatalog` (`usePermissions()`), the Stock tab the LOCATION role.
- A `member` gets Info read only, with no Save and no Delete, and badges that cannot be pressed. Pass
  `readOnly` to `ItemForm`.

### What a location viewer sees on the Stock tab

Use the role at the location ON SCREEN, not at the active one, and not the household role.

| Role there | Form | Remove | Add |
|---|---|---|---|
| `viewer` | read only | hidden | hidden |
| `participant` | editable | hidden | shown |
| `organizer` | editable | shown | shown |

Ask `canEditLocation(id)` for the form and Add, `isOrganizerAt(id)` for Remove.

## Index

| Topic | Files | Reference |
|---|---|---|
| layout, tabs, gear link, old `/relation` redirects, Back | `$id.tsx`, `$id/relation/`, `hooks/useItemLayout.tsx` | [routes-items-form.md](../../../../../docs/global/code-reference/routes-items-form.md) |
| Info fields, template fill ("Was: …"), delete | `$id/index.tsx`, `components/item/ItemForm` | same |
| Tags, Vendors, Recipes: draft and Save | `hooks/useRelationDraft.ts`, `hooks/useRelationTabSave.ts` | same |
| Log | `$id/log.tsx` | same |
| dirty state, the unsaved-changes dialog, Save waits for reads, a household member | `$id.tsx`, `$id/index.tsx` | same |
| Nutrients: suggestions, draft, derived effects | `$id/nutrients.tsx`, `lib/nutrientSuggestions.ts` | same |
| the unit switch | `lib/itemSettingsChange.ts`, `components/item/ItemSettingsChangeSummary` | [routes-items-stock.md](../../../../../docs/global/code-reference/routes-items-stock.md) |
| Stock tab: pager, fields, what Save writes, what Remove deletes, roles | `$id/stock.tsx` | same |
| Tags, Vendors, Recipes: what each tab shows | `$id/tags.tsx`, `$id/vendors.tsx`, `$id/recipes.tsx` | same |
| Consumable, the Amount field, number inputs, Pack and Unpack | `components/item/ItemForm`, `lib/quantityUtils.ts` | same |
