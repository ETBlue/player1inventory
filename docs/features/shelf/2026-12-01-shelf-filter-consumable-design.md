# Design: a Consumable rule on filter shelves

Date: 2026-12-01. Branch `feature/shelf-filter-consumable`, from `origin/develop` at
`1967380b`. Brainstorming: `2026-12-01-brainstorming-shelf-filter-consumable.md`. Plan:
`2026-12-01-shelf-filter-consumable-plan.md`.

Status: designed, not built.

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
| C10 | `applyShelfFilterPicks(input.consumable)`: inside the existing transaction, after reading the item and BEFORE the tag, vendor and recipe writes: when the value is given and differs from the stored one, write it; when it is `false`, `tx.recipeItem.deleteMany({ where: { itemId } })`. The recipe check then reads the NEW value. So `consumable: true` with `addRecipeId` lets a non-consumable item join a recipe, and `consumable: false` with `addRecipeId` is refused with `NOT_CONSUMABLE` and nothing is written | owner answer Q2. The same delete rule as `updateItem` (`item.resolver.ts:358-359`). One transaction, so a refusal rolls back the flag too |
| C11 | A consumable item tracked in a measurement unit (`targetUnit === 'measurement'`) cannot be marked not consumable from a shelf. Its search row shows the note `pantry.quickUpdate.settings.consumableOnInfoTab` ("This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab.") in place of **Add to shelf**, through the existing `blockedNote` | the item page turns "Track in measurement" off with Consumable, and the quick edit dialog blocks the same case (quick edit design, owner decision P1). The server does not refuse it (`updateItem` does not either) |
| C12 | The picks write changes the flag only. It does NOT drop opened stock or round the target and refill to whole packs at each location, as the item page and the quick edit dialog do | that needs every location's stock rows and `applyUnitSwitch`, a much larger write. The read side already counts a non-consumable item in whole packed pieces and rounds up (`getPieceCounts`; non-consumable amount design, *Old data*), and the next stock save writes `unpackedQuantity: 0`. Owner question 1 |
| C13 | The picks dialog shows Consumable as one more axis, FIRST, with `kind: 'consumable'`: a met line "Already set: Consumable" when the item has the shelf's value; otherwise a radio group with one option, "Mark as consumable" or "Mark as not consumable", picked by default (`defaultPicksFor`), and, for "not consumable", the recipe line when the item is in at least one recipe | owner answer Q2 ("pre-checked"). A one-option radio group is what a one-vendor axis already shows, so the dialog keeps one pattern and Add keeps one rule ("every open axis is picked"). A checkbox could be unchecked, and the item would then be written but still not match. First, because it decides whether a recipe axis below it can be written |
| C14 | Create from search on a filter shelf writes `consumable: false` when the rule is Not consumable. Nothing else of the rule is written, as today | owner answer Q2. A shelf whose only rule is Consumable then shows the new item at once |
| C15 | `isFilterConfigSatisfiable` answers `false` for Not consumable plus any recipe id. Such a shelf (made by an import, an old bundle or another tab) keeps the inert "Doesn't match this shelf's filters" note | no press can make an item match it |
| C16 | The existing `blockedNote` for a non-consumable item with an unmet recipe axis (#437) does NOT apply when the rule is Consumable: the dialog marks the item consumable first, so the recipe link is allowed | without this the row would say "cannot be added to a recipe" when the dialog could add it |
| C17 | Settings › Shelves › Filters: a **Consumable** section, FIRST, as a Radix `RadioGroup` with three options, "All (N)", "Consumable (N)", "Not consumable (N)", saved at once like the badges. A member sees it disabled | three choices, one at a time: a radio group says that to a screen reader without new keyboard code. First, because it is short and decides whether the Recipes section is enabled |
| C18 | While Not consumable is chosen, the Recipes section's unselected badges are `aria-disabled`, with the note "Recipes hold consumable items only." under the heading, named by each badge's `aria-describedby`. A recipe that is still selected (old data) stays pressable, so it can be removed | owner answer Q3. "Removable but not addable" is the rule the recipe editor and the item Recipes tab already follow for an old link |
| C19 | Choosing Not consumable while recipes are selected opens an `AlertDialog`: "Remove the recipe filters?", with **Cancel** and **Remove and continue**. Confirm saves ONE `filterConfig` with the rule and no `recipeIds`. Cancel changes nothing | owner answer Q3. One write, so another tab never sees the half state |
| C20 | `AddShelfDialog`: a `ConsumableFilterDropdown` after the recipe dropdown; the same block and the same question as C18 and C19. `RecipeFilterDropdown` gets a `disabled` prop and the note | owner answer Q3 ("Same in AddShelfDialog"). The dialog already uses filter dropdowns, so it reuses the item list's Consumable dropdown |
| C21 | One pure builder, `buildFilterConfig(base, patch)` in `lib/shelfUtils.ts`, used by `filters.tsx`, `$shelfId/index.tsx` and `AddShelfDialog`. Empty arrays are left out, as today; `consumable` is kept unless the patch names it | today `filters.tsx:46-81` and `$shelfId/index.tsx:83-95` each rebuild the object key by key, and both would drop a new key |
| C22 | `countSelectedFilters` counts a set Consumable rule as 1 | the settings list says "N filters"; a consumable-only shelf would read "0 filters" |
| C23 | No new live event and no change to the live-publish guard | `updateShelf`, `createShelf` and `applyShelfFilterPicks` already publish household-level `CATALOG`, which refetches `GetShelves`, `GetShelf`, `GetItems` and `GetRecipes` |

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
- When the option is "Mark as not consumable" and the item is in N > 0 recipes, a line
  under it: the existing `items.detail.unitSwitchDialog.removedFromRecipes` ("It will be
  removed from N recipes, because only consumable items can be in a recipe."), named by the
  radio's `aria-describedby`. N comes from a new prop, `recipeCount`, which
  `ShelfDetailView` counts from the recipes it has loaded (`recipes.filter(r =>
  r.items.some(ri => ri.itemId === item.id)).length`).
- `handleConfirm` sends `consumable` in `FilterPicks`.
- `axisSignature` already includes `key`, `metBy` and the option ids, so a changed rule
  resets the picks.

### `ShelfDetailView`

| Place | Change |
|---|---|
| `blockedNote` | (a) C16: the #437 note applies only when the rule is NOT Consumable. (b) C11: rule Not consumable, item consumable, `targetUnit === 'measurement'` → the Info tab note |
| `applyFilterPicks` | passes `consumable: picks.consumable` |
| `handleCreateFromSearch` | C14: `consumable: false` when the rule is Not consumable |
| the dialog | gets `recipeCount` for `livePicksItem` |

### `useApplyShelfFilterPicks`

- `ApplyShelfFilterPicksVars.consumable?: boolean`.
- Local: `applyShelfFilterPicksBatch({ …, consumable })`.
- Cloud: `input.consumable: vars.consumable ?? null`. The `ApplyShelfFilterPicks` document
  also selects `consumable` in its answer, so the item's cache entry changes at once (the
  hook already refetches `GetItems` and `GetRecipes`).

### `applyShelfFilterPicksBatch` (local, `db/operations.ts:702`)

`ShelfFilterPicksInput.consumable?: boolean`. Inside the existing `[db.items, db.recipes]`
transaction: the flag goes into the same `writeItemUpdate` call as the tag and vendor ids;
when it is `false`, `removeItemFromRecipes(itemId, now)` (`db/operations.ts:98`); the recipe
check reads `input.consumable ?? isConsumable(item)`. The same order and answers as C10.

## 7. Server

| Place | Change |
|---|---|
| `schema/shelf.graphql` | the enum and the three fields (section 3) |
| `resolvers/shelf.resolver.ts` | `FilterConfig: { consumable }` field resolver (C8); `updateShelf` keeps a stored rule when the key is absent and drops the key for `null` (C6); `createShelf` drops a `null` key (C7); `applyShelfFilterPicks` as C10 |
| `resolvers/import.resolver.ts` | no code change expected: `ImportedFilterConfig` (`:707`) gains `consumable?` for the type, and `householdShelfRefs` already spreads `...fc`. A `null` from the file is dropped on write, the same as `createShelf` |
| `lib/consumable.ts` | the comment table gains the `applyShelfFilterPicks(consumable: false)` row |
| authorization | none new. `createShelf`, `updateShelf` and `applyShelfFilterPicks` already start with `requireCatalogRole(ctx, 'manager')`; `Item.consumable` is a catalog field |

**Why two releases are really needed.** PR B's documents select `filterConfig { consumable }`
in `GetShelves`, `GetShelf`, `CreateShelf` and `UpdateShelf`, and send
`ApplyShelfFilterPicksInput.consumable`. Today's server does not know either, so PR B's web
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

No change (C23). The picks write already publishes `CATALOG`, which covers the item flag and
the recipe links it deletes. The live-publish guard (`live-publish.guard.test.ts:168-174`)
keeps its counts.

## 10. A11y

- Settings Consumable section: a Radix `RadioGroup` with a visible label and
  `aria-labelledby` the section heading.
- Disabled recipe badges: `aria-disabled` plus `aria-describedby` the note, the pattern of
  the recipe editor (#437).
- The question: a Radix `AlertDialog` (`role="alertdialog"`), focus starts on Cancel.
- The picks dialog: the consumable radio group is labelled by its axis label; the recipe
  line is named by `aria-describedby`.
- Axe scans: light and dark, in `local` and `cloud`, of the Filters page with Not consumable
  chosen, the question dialog, `AddShelfDialog` with the dropdown open, and the picks dialog
  with the recipe line. Dialogs use `checkDialogA11y` (`e2e/helpers/axe.ts`).

## 11. i18n keys

TW drafts need the owner's check in the UI.

| Key | EN | TW draft |
|---|---|---|
| `settings.shelves.filters.consumable.heading` | Consumable | 消耗品 |
| (labels) | reuse `itemFilters.consumable.all` / `.consumable` / `.notConsumable`: All, Consumable, Not consumable | 全部、消耗品、非消耗品 (existing) |
| `settings.shelves.filters.recipesNeedConsumable` | Recipes hold consumable items only. | 食譜只能放消耗品。 |
| `settings.shelves.filters.clearRecipes.title` | Remove the recipe filters? | 要移除食譜篩選嗎？ |
| `settings.shelves.filters.clearRecipes.description_one` | This shelf filters by 1 recipe. Recipes hold consumable items only, so a "Not consumable" shelf cannot use a recipe filter. | 這個層架依 1 個食譜篩選。食譜只能放消耗品，所以「非消耗品」層架不能用食譜篩選。 |
| `settings.shelves.filters.clearRecipes.description_other` | This shelf filters by {{count}} recipes. Recipes hold consumable items only, so a "Not consumable" shelf cannot use a recipe filter. | 這個層架依 {{count}} 個食譜篩選。食譜只能放消耗品，所以「非消耗品」層架不能用食譜篩選。 |
| `settings.shelves.filters.clearRecipes.confirm` | Remove and continue | 移除並繼續 |
| `settings.shelves.filters.clearRecipes.cancel` | Cancel | 取消 |
| `items.searchTail.filterPicks.consumableAxis` | Consumable | 消耗品 |
| `items.searchTail.filterPicks.markConsumable` | Mark as consumable | 標記為消耗品 |
| `items.searchTail.filterPicks.markNotConsumable` | Mark as not consumable | 標記為非消耗品 |
| (recipe line) | reuse `items.detail.unitSwitchDialog.removedFromRecipes_one` / `_other` | existing |
| (measurement note) | reuse `pantry.quickUpdate.settings.consumableOnInfoTab` | existing |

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
| Pantry › a filter shelf › search › Add to shelf | asks for tags, vendor and recipe | also "Mark as (not) consumable", picked by default, with "It will be removed from N recipes"; saved in the same one write |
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

### Server and data (developer)

| Where | Before | After |
|---|---|---|
| `updateShelf` | replaces the whole `filterConfig` | the same, but keeps a stored `consumable` when the input has no key; so an old bundle cannot erase a rule it does not know |
| `applyShelfFilterPicks` | tags, vendor, recipe | also the Consumable flag, with the recipe link delete, in the same transaction |
| Cost | — | one more rule to remember: in `FilterConfigInput`, an absent `consumable` and a `null` one mean different things |

## 13. Risks

| Risk | What happens | Mitigation |
|---|---|---|
| A consumable-only shelf empties the Unsorted shelf of every consumable item | correct, but a person may not expect it | none in code; the shelf card counts show it |
| An old web bundle edits a shelf | keeps the rule (C6) | tested in PR A |
| An old web bundle IMPORTS a new cloud backup (its `toShelfInput` drops the key) | the rule is lost on that import | accepted; a device updates on the next service-worker prompt |
| A picks write marks an item not consumable that still holds opened stock | the item shows whole packed pieces; the opened stock stays stored until the next stock save (C12) | the read side handles it; owner question 1 |
| A stale tab offers "Mark as consumable" plus a recipe for an item another tab already changed | the server reads the item inside the transaction and writes the asked value; the result is still a consumable item in the recipe | none needed |
| A stale tab picks a recipe on a shelf that another tab turned into Not consumable | the dialog sends `consumable: false` with `addRecipeId` → `NOT_CONSUMABLE`, nothing written, the dialog's inline error | the existing error path (`items.searchTail.filterPicks.error`) |

## 14. Known gaps

- The server does not refuse a measurement item in `applyShelfFilterPicks(consumable:
  false)`; only the web blocks it (C11). `updateItem` does not refuse it either.
- C12: no stock conversion on a picks write.
- Create from search still writes no tags, vendor or recipe from the rule (today's
  behaviour, unchanged).
- The Filters page's older texts ("Vendors", "Recipes", "No tags", "Not applicable") are not
  translated.
- The server accepts Not consumable plus recipe ids (C9); such a shelf shows the inert note.
- `consumableRuleOf` hides a bad stored value; nothing reports it.
