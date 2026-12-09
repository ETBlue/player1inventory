# Design: editing together (concurrent editing)

Date: 2026-12-09. Status: 🔲 Pending (design written; the owner answered Q1–Q14 on
2026-12-09, section 16; Q6 and Q13 changed the design: all five list tabs (I1–I5) become
drafts with a Save, and a new rule says a list of choices never saves on each tap). Q15 and
Q16 answered the same day; no open question is left. Branch: `feature/concurrent-editing`, rebased on
`develop` at `788fecec`.
Brainstorming log: [`2026-12-09-brainstorming-concurrent-editing.md`](2026-12-09-brainstorming-concurrent-editing.md).
Plan: [`2026-12-09-concurrent-editing-plan.md`](2026-12-09-concurrent-editing-plan.md).

Decision ids: **C** = the changed check, **U** = the edit UI, **P** = presence, **R** =
releases. Questions for the owner: **Q1–Q12** (section 16).

Earlier work on the same problem (newest first):

- 2026-12-09 PR #570 (open): `NoteCard` keeps the draft on `NoteChangedError`, shows the
  stored note, and the next Save sends the time of the note now shown.
- 2026-12-09 PR #569 (merged into `develop`): `useDescriptionDraft` follows a newer stored
  text while the draft is clean. Its known gap: "While the person is typing, their text is
  kept, and their Save overwrites the newer text" (`apps/web/src/routes/settings/CLAUDE.md`,
  *Descriptions*). This design closes that gap.
- 2026-12-07 Notes design, decision L9: `setLocationNote(baseUpdatedAt:)` and
  `NOTE_CHANGED` — [`../notes/2026-12-07-notes-design.md`](../notes/2026-12-07-notes-design.md).
- 2026-11-25 Unsaved-changes dialog on the detail pages —
  [`../ui-polish/2026-11-25-unsaved-dialog-save-design.md`](../ui-polish/2026-11-25-unsaved-dialog-save-design.md).
- 2026-11-16 Live updates (households H3c) — the socket, `shouldDeliver`, the "one process
  only" limit — [`../permissions/2026-11-16-households-h3c-design.md`](../permissions/2026-11-16-households-h3c-design.md),
  as built: [`../permissions/2026-12-06-live-updates-as-built.md`](../permissions/2026-12-06-live-updates-as-built.md).
- 2026-11-14 Households H3b: `checkout` refuses with `CART_CHANGED` when the cart changed
  after the screen loaded (the first "changed" check in the app).

---

## 1. Goals

The owner's request (2026-12-09, word for word):

> "when more than 1 users edit the same data, show a hint that there's some one else
> touching the same field, and do "changed" check on save. when 1 user saves successfully,
> the saved data is shown in another user's edit UI as extra information"

| As a | I want | So that I can |
|---|---|---|
| household owner, manager | to see "Ana is also editing this vendor." on a Settings edit page | wait, or talk to Ana, before we both change it |
| household owner, manager | my Save to be refused when someone changed the same field after I opened the page | never erase their change without seeing it |
| household owner, manager | to see their saved value next to my draft, with **Use theirs** | choose: keep mine (Save again) or take theirs |
| location organizer | the same on the location page | the same |
| location participant | the same hint on a note editor | not write over a note someone else is writing |
| household member, location viewer (read only) | to see who is editing the page I am reading | know the values may change soon |
| app coder (also an AI agent) | one helper for the server check and one hook for the web draft | add the check to a new form without a new design |

Cloud only. Local mode keeps "last save wins" (owner answer 3).

## 2. What the user gets

### Before and after

#### App UI (household owner, manager; location organizer)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| Every Settings edit page (household card, location page, item Info / Stock / Tags / Vendors / Recipes tabs, vendor, recipe, shelf, tag Info tabs, tag type dialog) | no sign that anyone else is editing | a line under the top bar: "Ana is also editing this vendor." while Ana has unsaved changes on the same page (Q1) |
| The same pages, after Ana saves | a clean field quietly shows Ana's value; a field I am typing in keeps my text, and my Save erases Ana's value with no warning | a clean field still follows. A field I changed keeps my text and shows "Ana saved: Costco Wholesale" under it, with **Use theirs** |
| The same pages, Save | always writes | refused once when a field I send was changed by someone else since I started: my draft stays, an alert says so, and the second Save replaces their value on purpose |
| Vendor › Items, Tag › Items, Recipe › Items, Shelf › Items, Shelf › Filters | each press saves at once and writes the whole list the screen holds, so a press by another person a moment before can be lost with no sign | presses change a draft; **Save** in the top bar (like the Info tabs) writes it; leaving with changes opens the unsaved-changes dialog; the changed check, "Ana saved: …" and the presence line work as on the Info tabs; a Save never drops another person's row (U12) (Q6, Q13) |
| Settings › Tags, dragging a tag to another type | the move is written with no check | the move is refused when the tag's type changed meanwhile; the list reloads and a toast says "This list was changed by someone else…" |
| Item Stock tab | a Save writes back the quantities it loaded, even when a checkout or a cook changed them since | a Save is refused when a quantity it sends changed; the new quantity shows under the field |
| Notes panel (PR #570) | the changed check exists; no hint | "Ana is also editing this note." over the editor |

#### App UI (household member, location viewer)

| Where | Before | After |
|---|---|---|
| A Settings page they can only read | values change after a refetch with no sign | the same presence line ("Ana is also editing this vendor."). Read-only is never hidden (UX rule branch `docs/ux-rules-readonly-dialogs`) |

#### App UI (local mode)

| Where | Before | After |
|---|---|---|
| everything | last save wins | no change (owner answer 3) |

## 3. What the developer gets

| Where | Before | After |
|---|---|---|
| Server update resolvers | each writes what it gets; no way to say "only if unchanged" | one helper, `requireUnchanged` (`lib/editCheck.ts`), and one optional `base` argument per mutation |
| Web edit forms | each form keeps its own "saved baseline"; `useDescriptionDraft` for one field | one hook, `useEditBase`, for every field: follow while clean, keep while dirty, know the other value, move the base on a refusal |
| Presence | none | one subscription, `editors(target, editing)`, one hook, `useEditingPresence` |
| Live socket | no heartbeat; a dead socket stays open | a server ping every 30 s; a dead socket ends in about 60 s (also for live updates) |
| Cost | — | one more list to keep in mind: a new update mutation should take `base` (the plan adds a guard test that lists every update mutation and whether it takes `base`, like `live-publish.guard.test.ts`) |

---

## 4. Audit: every edit form and every update mutation (cloud)

Measured on `develop` at `24f853f2` by reading the route files, hooks and resolvers.

### 4.1 Draft forms (the person edits, then presses Save)

| # | Page | Component | Web hook | GraphQL mutation | Resolver | Fields sent today | Check today |
|---|---|---|---|---|---|---|---|
| D1 | Settings › General (cloud) | `HouseholdNameCard` | `useRenameHousehold` (`hooks/useHousehold.ts`) | `renameHousehold(name: String!, description: String)` | `household.resolver.ts` | name (always: `String!`), description (only when changed) | none |
| D2 | Location page | `routes/settings/household/locations/$id.tsx`, `LocationNameField` | `useUpdateLocation` (`hooks/useLocations.ts`) | `updateLocation(id, input: UpdateLocationInput)` | `location.resolver.ts` | name, description | none |
| D3 | Item › Info tab | `ItemForm` in `routes/items/$id/index.tsx` | `useUpdateItem`, `useApplyUnitSwitch` (`hooks/useItems.ts`) | `updateItem(id, input: UpdateItemInput)`, `applyUnitSwitch(input)` | `item.resolver.ts`, `itemStock.resolver.ts` | names, units, amounts, expiration, consumable, wikidataUrl, description | none |
| D4 | Item › Stock tab (per location) | `ItemForm` in `routes/items/$id/stock.tsx` | `useUpdateItem` (cloud: `upsertItemStock`) | `upsertItemStock(itemId, locationId, input: ItemStockInput)` | `itemStock.resolver.ts` | target, refill, packed, unpacked, dueDate, isActive | none (it locks the stock row for the log, not for a check) |
| D5 | Item › Tags tab | `routes/items/$id/tags.tsx` (`useRelationDraft`) | `useUpdateItem` | `updateItem(input: { tagIds })` | `item.resolver.ts` | the whole `tagIds` list | none |
| D6 | Item › Vendors tab | `routes/items/$id/vendors.tsx` | `useUpdateItem` | `updateItem(input: { vendorIds })` | `item.resolver.ts` | the whole `vendorIds` list | none |
| D7 | Item › Recipes tab | `routes/items/$id/recipes.tsx` | `useSetItemRecipes` (`hooks/useRecipes.ts`) | `setItemRecipes(itemId, recipeIds)` | `recipe.resolver.ts` | the whole recipe id list | none |
| D8 | Vendor › Info tab | `VendorInfoForm` | `useUpdateVendor` (`hooks/useVendors.ts`) | `updateVendor(id, name, names, description)` | `vendor.resolver.ts` | names, description | none |
| D9 | Recipe › Info tab | `RecipeInfoForm` | `useUpdateRecipe` (`hooks/useRecipes.ts`) | `updateRecipe(id, name, names, items, description)` | `recipe.resolver.ts` | names, description | none |
| D10 | Shelf › Info tab | `routes/settings/household/shelves/$shelfId/index.tsx` | `useUpdateShelfMutation` (`hooks/useShelves.ts`) | `updateShelf(id, …)` | `shelf.resolver.ts` | names, description, type | none |
| D11 | Tag › Info tab | `TagInfoForm` | `useUpdateTag` (`hooks/useTags.ts`) | `updateTag(id, name, names, typeId, parentId, description)` | `tag.resolver.ts` | names, typeId, parentId, description | none |
| D12 | Settings › Tags › tag type edit dialog | `EditTagTypeDialog`, `TagTypeInfoForm` | `useUpdateTagType` (`hooks/useTags.ts`) | `updateTagType(id, name, names, color, description)` | `tag.resolver.ts` | names, color, description | none |
| N1 | Notes panel (PR #570) | `NoteEditor` in `NoteCard` | `useSetLocationNote` | `setLocationNote(…, baseUpdatedAt)` | `locationNote.resolver.ts` | text | **yes**: `NOTE_CHANGED` |

### 4.2 List tabs and a drag that save on each press today

| # | Page | Web hook | Mutation | What one press sends today | Check today | After this design (owner answer Q6, 2026-12-09) |
|---|---|---|---|---|---|---|
| I1 | Vendor › Items tab (`routes/settings/household/vendors/$id/items.tsx`, `handleToggle`) | `useUpdateItem` | `updateItem(input: { vendorIds })` | the item's whole `vendorIds` list, from the screen's copy | none | **a draft with Save** (owner answer Q13); Save sends one `updateItem(vendorIds, base)` per changed item (5.6a) |
| I2 | Tag › Items tab | `useUpdateItem` | `updateItem(input: { tagIds })` | the item's whole `tagIds` list | none | **a draft with Save** in the top bar; Save sends one `updateItem(tagIds, base)` per changed item (5.6a) |
| I3 | Recipe › Items tab | `useUpdateRecipe` | `updateRecipe(items)` | the recipe's whole `items` list | none | **a draft with Save**; one `updateRecipe(items, base)` |
| I4 | Shelf › Items tab | `useUpdateShelfMutation` | `updateShelf(itemIds)` | the shelf's whole `itemIds` list | none | **a draft with Save**; one `updateShelf(itemIds, base)` |
| I5 | Shelf › Filters tab | `useUpdateShelfMutation` | `updateShelf(filterConfig)` | the whole `filterConfig` | none | **a draft with Save**; one `updateShelf(filterConfig, base)` |
| I6 | Settings › Tags, drag a tag to another type (and its Undo) | `useUpdateTag` | `updateTag(typeId)` | one field | none | stays instant; sends `base: { typeId }`; refused → reload and toast (U8) |

**What the server does with `updateItem(vendorIds)` today** (`item.resolver.ts`, `updateItem`):
inside its transaction it runs `tx.itemVendor.deleteMany({ where: { itemId } })`, then
`tx.itemVendor.createMany(…)` with the list it got. So the list REPLACES every vendor link
of the item. A tap computed from an old copy drops a vendor another person added a moment
before. `tagIds` and the item's recipes (`setItemRecipes`) work the same way. With a draft,
`base` and the merge rule U12, a Save based on such a list is refused once instead, and the
merged list keeps the other person's vendor.

### 4.3 Counts

| What | Count |
|---|---|
| Draft forms in scope | 12 (D1–D12) + 5 list tabs that become drafts (I1–I5) + 1 note editor (N1) = 18 |
| Presses that still save at once, in scope | 1: I6, the tag drag (`base`, refuse and reload) |
| Distinct update mutations those use today | 11: `renameHousehold`, `updateLocation`, `updateItem`, `applyUnitSwitch`, `upsertItemStock`, `setItemRecipes`, `updateVendor`, `updateRecipe`, `updateShelf`, `updateTag`, `updateTagType` |
| Mutations with a changed check today | 2: `setLocationNote` (`NOTE_CHANGED`) and `checkout` (`CART_CHANGED`, not an edit form) |
| Mutations that get `base` in this design | the 11 above |
| New mutations | none (the one-row `setItemVendor` of the first Q6 answer was dropped after Q13: the draft does not need it; see 5.3a) |

### 4.4 Out of scope (and why)

| Mutation or place | Why not now |
|---|---|
| `bulkUpdateItems` (Pantry Select mode) | not a Settings page; it gets the row LOCK (C2) so a checked save next to it stays correct, but no `base` (Q10) |
| Pantry quick edit dialog (`QuickUpdateDialog`, `upsertItemStock` and `updateItem`) | not a Settings page. It can send `base` later with no server change (Q10) |
| `reorderShelves`, `reorderLocations`, `setLocationSort`, `markLocationVisited` | order and personal settings, not field edits |
| `reorderShelfItems` | no web caller today (only a test mock) |
| `setStockFreshDays` | no web form yet |
| role and member mutations (`setLocationRole`, `setHouseholdRole`, …) | single actions, already checked against the current role |
| `updateCartItem`, `updateRecipeLastCookedAt`, `applyShelfFilterPicks`, `markStockChecked` | actions, not forms |
| the 24 import mutations | a file is not a draft of the current row |

### 4.5 Which models have `updatedAt`, and what moves it

| Model | `updatedAt`? | Writes that move it but are not an edit of a form field |
|---|---|---|
| `Household` | yes, `@updatedAt` | `lockHousehold` (`lib/household.ts`) is `update({ data: { updatedAt: new Date() } })`, run by role, member, location-delete and purge writes; `setStockFreshDays`; owner hand-over (`lib/handover.ts`); ownership offers |
| `Location` | yes, `@updatedAt` | `publishChange` → `markDataUpdated` (`dataUpdatedAt` on every STOCK, CART or LOG write at that location: every cart tick, every cook) |
| `Item` | yes, `@updatedAt` | the four Settings Items tabs, `applyShelfFilterPicks` (`consumable`), `bulkUpdateItems`, imports |
| `Shelf` | yes, `@updatedAt` | `reorderShelves`, `reorderShelfItems` |
| `ItemStock` | yes, `@updatedAt` | checkout, cooking, `markStockChecked`, `applyUnitSwitch`, `bulkUpdateItems` |
| `Vendor`, `Recipe`, `Tag`, `TagType` | **no** | (`Recipe.lastCookedAt` is written by cooking) |
| `LocationNote` | yes, set by the writer (not `@updatedAt`) | none: only note writes |

So `baseUpdatedAt` (the notes shape) does not fit here: four models have no column, and on
the other four a side write moves it. That decides C1.

### 4.6 Every place that saves on a tap today, against the new list rule

The owner's rule (answer Q13, 2026-12-09), for the design guide: **"A list of choices you
edit (ticking items, filters) is a draft with a Save in the top bar, like a form. It never
saves on each tap."** Found by reading every route and component that calls `mutate` or
`mutateAsync` on `develop` at `788fecec`.

| Place | What one tap or press writes today | Follows the rule? |
|---|---|---|
| Vendor, Tag, Recipe, Shelf › Items; Shelf › Filters (I1–I5) | the whole list | **Not today; follows after PR 5b** (5.6a) |
| Item › Tags, Vendors, Recipes tabs (D5–D7) | nothing: `useRelationDraft` and a top-bar Save already | **Follows** (the model the rule copies) |
| Cooking: recipe and item checkboxes, amounts | nothing until **Done** | **Follows** (Done is its Save) |
| Pantry Select mode and bulk edit | nothing until the dialog's Save | **Follows** |
| Settings › Tags, drag a tag to another type (I6), and its Undo | `updateTag(typeId)` | **Exception** (a move, not a list of choices): refuse, reload, toast (U8) |
| Settings › Shelves, drag to reorder | `reorderShelves` (the household's shelf order) | **Exception** (an order, not choices). No check, no change now (Q16, answered; *Later* L6) |
| Settings › Locations, drag to reorder | `reorderLocations` (each person's own order, H7b) | **Exception**: personal, nobody else edits it |
| Pantry shelf, vendor and recipe views: the search tail's **Add to shelf / Apply vendor / Add to recipe** (`ShelfDetailView`, `VendorDetailView`, `RecipeDetailView`) | the whole `itemIds` / `vendorIds` / recipe `items` list, from the screen's copy | **Exception** (one action button on a Pantry page, not a list you edit); it sends `base`, and a refusal reloads with the tag-drag toast (Q15, answered) |
| Cart page: tick a row, the amount dialog | `addToCart`, `removeFromCart`, `updateCartItem` (owner request 2026-11-30: a tick adds one pack at once) | **Exception**: shopping actions, not settings; `addToCart` adds to the stored amount, so it erases nothing |
| Item › Stock tab: **Add to {location}**, **Remove from {location}** | `addItemToLocation`, `removeItemFromLocation` | **Exception**: actions, not choices |
| Location people and Members pages: role menus, remove, leave | `setLocationRole`, `setHouseholdRole`, … | **Exception**: single actions, checked against the current role |
| Settings › Preferences: theme, language | local storage of this device | **Exception**: personal |
| Every Delete button | `delete…` after a confirm | **Exception**: an action |

---

## 5. Decisions

### 5.1 The changed check (server)

| Id | Decision |
|---|---|
| C1 | **Field-level check.** Each of the 11 mutations takes an optional `base`: for each field the save SENDS, the value the form started from. The server refuses when, for any field present in `base`, the stored value is not equal to it. A field that is not in `base` is not checked. A field changed by someone else that this save does not send is kept |
| C2 | **Lock, read, compare, write, in one transaction.** `lockEditRow(tx, model, id)` runs `SELECT id FROM "<Model>" WHERE id = $1 FOR UPDATE` (the pattern of `upsertItemStock` and `bulkUpdateItems`), then the resolver reads the stored values through `tx`, calls `requireUnchanged`, and writes through `tx`. Every writer of a checked relation (`ItemTag`, `ItemVendor`, `RecipeItem`) takes the lock of the parent row first: `updateItem`, `setItemRecipes` (the item, then its recipes, sorted by id), `bulkUpdateItems` (its items, sorted by id), `applyShelfFilterPicks` (the item) |
| C3 | **`base` is optional.** No `base`: the mutation works as today (last save wins). The deployed web bundle, imports and old installed PWAs send none |
| C4 | **The refusal.** `GraphQLError`, `code: BAD_USER_INPUT`, `reason: ROW_CHANGED`, `fields: ['names', 'description']` (the names of the fields whose stored value differs). No values in the error: the web reads them through the page's own query, with its own role check |
| C5 | **Same value, no conflict.** A field whose NEW value already equals the stored value does not conflict, whatever `base` says (two people made the same change) |
| C6 | **Order of refusals.** 1. the role (`FORBIDDEN`); 2. the input (`TEXT_TOO_LONG`, an invalid name, `requireCatalogIds`); 3. a missing row (`NOT_FOUND`, as today); 4. `ROW_CHANGED`. A person without the role never learns that the row changed |
| C7 | **A refusal writes nothing and publishes nothing** (no `CATALOG`, no `LOCATION`, no presence "saved" signal) |
| C8 | **Equality is by the meaning of the field**, through one table of comparers (5.2), shared by server and web in `@p1i/types` |
| C9 | **Lock order** (adds to decision T16): `lockUser`, then household rows, then edit rows (catalog rows sorted by id, then `ItemStock` rows sorted by item id). `renameHousehold` already takes `lockHouseholdOrForbid`; that lock is its edit lock |

**Why field level and not a row version.** Weighed:

| | Field level (chosen) | Row version (`revision` column) |
|---|---|---|
| Migration | none | 8 models |
| False refusals from side writes (4.5) | none: side writes do not touch form fields | none IF every side writer leaves it alone; nothing checks that |
| Another person changed a DIFFERENT field | both changes kept | refused |
| Relation fields (item tags, recipe items) | compared as sets | covered only if every relation writer bumps the parent |
| Web cost | the form keeps a base per field | one number per row |
| Server cost | a comparer per field type (5.2) | one `updateMany … where revision` |

The cost of field level is the comparer table. It is small (seven kinds of value), and the
web already needs the same comparers for its dirty checks (`sameNames` exists today).

### 5.2 What "equal" means, per field

One module, `packages/types/src/editCompare.ts`, used by the server check and by the web
hook. Each rule cleans both sides first, the way the writer would.

| Field kind | Fields | Equal when |
|---|---|---|
| name map | `names`, `packageUnitNames`, `measurementUnitNames` | the cleaned maps are equal (trimmed, empty languages dropped, key order ignored): the same cleaning as `namesForWrite` |
| plain name | household and location `name` | trimmed strings are equal |
| long text | `description` | `cleanText` of both is equal; `null`, absent and `""` are the same |
| number | `consumeAmount`, `amountPerPackage`, `estimatedDueDays`, `expirationThreshold`, the four stock numbers | `===` (both come from the same stored double); `null` equals `null` |
| enum or plain string | `targetUnit`, `expirationMode`, `color`, `type`, `typeId`, `parentId`, `wikidataUrl` | `===`, with `null` and absent the same |
| boolean | `consumable`, `isActive` | `===` |
| date | `dueDate` | the same millisecond, or both null |
| id set | `tagIds`, `vendorIds`, recipe ids of an item | the same ids, order ignored |
| ordered id list | shelf `itemIds` | the same ids in the same order (the order is the shelf's own order) |
| recipe items | `items` | the same `itemId` → `defaultAmount` pairs, order ignored |
| filter config | `filterConfig` | the same after `normalizeFilterConfig` (sets sorted, empty axes dropped, the consumable rule kept) |

### 5.3 The `base` argument per mutation

Each base input has the same field names and types as the fields the mutation writes, all
optional. A key that is present (even as `null`) is checked; an absent key is not.

| Mutation | New optional argument | Base fields |
|---|---|---|
| `renameHousehold(name, description, base: HouseholdBaseInput)` | `base` | `name`, `description` |
| `updateLocation(id, input, base: LocationBaseInput)` | `base` | `name`, `description` |
| `updateItem(id, input, base: ItemBaseInput)` | `base` | `names`, `tagIds`, `vendorIds`, `targetUnit`, `consumeAmount`, `packageUnitNames`, `measurementUnitNames`, `amountPerPackage`, `estimatedDueDays`, `expirationThreshold`, `expirationMode`, `wikidataUrl`, `description`, `consumable` (not the deprecated `name`, `packageUnit`, `measurementUnit`, `note`) |
| `applyUnitSwitch(input)` | `input.base: ItemBaseInput` | the item fields it writes (units, `amountPerPackage`, `targetUnit`, `consumeAmount`). Its stock conversions are not checked (known gap G4) |
| `upsertItemStock(itemId, locationId, input, base: ItemStockBaseInput)` | `base` | `targetQuantity`, `refillThreshold`, `packedQuantity`, `unpackedQuantity`, `dueDate`, `isActive`, and `exists: Boolean` (was there a row). `exists: false` with a row now stored is `ROW_CHANGED` (trap in section 13) |
| `setItemRecipes(itemId, recipeIds, baseRecipeIds: [ID!])` | `baseRecipeIds` | the set of recipes that held the item |
| `updateVendor(…, base: VendorBaseInput)` | `base` | `names`, `description` |
| `updateRecipe(…, base: RecipeBaseInput)` | `base` | `names`, `description`, `items` |
| `updateShelf(…, base: ShelfBaseInput)` | `base` | `names`, `description`, `type`, `filterConfig`, `itemIds` (`order` is not a form field) |
| `updateTag(…, base: TagBaseInput)` | `base` | `names`, `typeId`, `parentId`, `description` |
| `updateTagType(…, base: TagTypeBaseInput)` | `base` | `names`, `color`, `description` |

An old-bundle `name` without `names`: the base for that write is `names` too (the web never
sends the old form with a base; the server does not need a `name` base).

**GraphQL schema rule** (root `CLAUDE.md`, *Changing the GraphQL schema*): only new
optional arguments and new input types. Nothing is removed or made required, so every
deployed bundle keeps validating.

### 5.3a Dropped: the one-row `setItemVendor` (owner answer Q13, 2026-12-09)

After the first Q6 answer this design proposed a new mutation,
`setItemVendor(itemId, vendorId, assigned)`, so a Vendor › Items tap would write one link
instead of the whole list. The owner then chose a draft with Save for Vendor › Items too
(Q13). The draft does not need the mutation: its Save sends `updateItem(vendorIds, base)`
per changed item, the server refuses a stale list (C1), and the merge rule U12 keeps the
other person's vendor in the list the person saves. So the mutation is **dropped**: no new
`Mutation` field, no change to the guard counts, not in release R1. The reasons are kept in
the brainstorming log, round 3, in case a one-tap list is ever wanted again.

### 5.4 Server helper

`apps/server/src/lib/editCheck.ts`:

```ts
// Lock one row for this transaction. Raw SQL, like upsertItemStock.
export async function lockEditRow(tx, model: EditModel, id: string): Promise<void>
// Throws ROW_CHANGED with the names of the fields that differ (C1, C4, C5).
export function requireUnchanged<T>(stored: T, base: Partial<T> | null | undefined,
                                    sent: Partial<T>, compare: Comparers<T>): void
```

- `base` null or undefined: returns at once (C3).
- For each key in `base`: skip it when `sent[key]` equals `stored[key]` (C5); else
  compare `base[key]` with `stored[key]`.
- A key in `base` that the mutation does not know is a `BAD_USER_INPUT` (a typo in a web
  document must not turn the check off silently). GraphQL already refuses unknown input
  fields, so this only guards the resolver's own list.

### 5.5 What the conditional write looks like (vendor, as an example)

```ts
updateVendor: async (_, { id, name, names, description, base }, ctx) => {
  const householdId = await requireCatalogRole(ctx, 'manager')           // C6 step 1
  const data = { ...namesForWrite(...), ...descriptionForWrite(...) }   // C6 step 2
  const saved = await prisma.$transaction(async (tx) => {
    await lockEditRow(tx, 'vendor', id)
    const stored = await tx.vendor.findFirst({ where: { id, householdId } })
    if (!stored) throw notFound()                                       // C6 step 3
    requireUnchanged(storedFields(stored), base, sentFields(data), VENDOR_COMPARERS)  // step 4
    return tx.vendor.update({ where: { id }, data })
  })
  await publishHouseholdChange(ctx, ['CATALOG'], householdId)          // after the commit
  presence.saved(ctx, { householdId, target: `vendor:${id}` })          // P8, after the commit
  return saved
}
```

`requireOwnRowOrUnclaimed` stays where it is today. The `findFirst` with `householdId` is a
read filter, not an authorization check (root `CLAUDE.md`, *Authorization*).

### 5.6 The web after a refusal or after another person's save (UI)

| Id | Decision |
|---|---|
| U1 | **One hook per form, `useEditBase(stored, fields)`** (`hooks/useEditBase.ts`). For each field it keeps `draft`, `base` and the `stored` value now in the cache. It replaces `useDescriptionDraft` (which becomes a one-field use of it) and the hand-made "saved baseline" of each Info form |
| U2 | **Clean field: follow.** When `draft === base` and `stored` changes (a live `CATALOG` / `LOCATION` refetch, a network answer after a stale cache row), `draft` and `base` both move to `stored`. This is the rule of #569, now for every field |
| U3 | **Dirty field: keep.** When `draft !== base`, a new `stored` never changes `draft` or `base`. If `stored !== base`, the field is **in conflict**: it shows the other value under it (U5) |
| U4 | **Save sends `base` for every field it sends.** Hooks take an optional `base` and pass it to the mutation in cloud mode; local mode ignores it |
| U5 | **The field hint.** Under a conflicting field: "Ana saved: Costco Wholesale" (or "Someone saved: …" when the saver is unknown, P8), and a **Use theirs** button. Use theirs sets `draft = base = stored`; the field is clean again. For a list (tags, vendors, recipes) the hint names what is added and removed: "Ana saved: + Organic, − Frozen" |
| U6 | **Refused once, then on purpose.** On `ROW_CHANGED` the page keeps every draft, reads the row again (`network-only`), and moves `base` to `stored` for the fields in `fields`. An alert at the top of the form (`role="alert"`) says: "Someone else saved this vendor while you were editing. Their values are shown under your changes. Save again to replace them, or choose Use theirs." The next Save sends the new base and goes through. So a value is only replaced after its hint was on screen. No extra dialog (Q3) |
| U7 | **A live update alone does not move `base`.** Only a refusal (U6) or Use theirs (U5) does. So the first Save after a hint appeared is still refused once, and the alert names the change. The person never replaces a value they may have scrolled past |
| U8 | **The tag drag (I6), the only press left that sends `base`.** The move sends `base: { typeId }` (the type the screen showed). On `ROW_CHANGED`: no draft to keep; read the list again and show the toast `editing.listChanged` ("This list was changed by someone else. It now shows their change. Please try again."). The move is not sent again by itself. Its Undo sends the type it moved to as `base`. (Owner answer Q6, 2026-12-09.) The five list tabs I1–I5 are drafts (5.6a) |
| U9 | **A row deleted while editing.** The existing `NOT_FOUND` (or `FORBIDDEN` from `requireOwnRowOrUnclaimed`) shows `editing.deleted`: "This vendor was deleted by someone else. Your changes were not saved." The page keeps its draft until the person leaves (they may want to copy the text) |
| U10 | **The unsaved-changes dialog** (`UnsavedChangesDialog`) is unchanged. Its Save runs the same `submit()`, so it can get the same refusal; the dialog then stays open and the alert shows on the form behind it, as for any failed save today |
| U12 | **A list field keeps the person's changes, not a copy of the list.** For `tagIds`, `vendorIds`, an item's recipes, a recipe's `items` and a shelf's `itemIds`, the draft is "added" and "removed" ids (and changed amounts), as `useRelationDraft` already does. A new stored list is merged: shown = (stored ∪ added) − removed. So another person's added row is never dropped by this person's Save. A conflict is only an element both people changed in different ways (the same recipe item with two different amounts; an id one added and the other removed after this person removed it). The refusal (U6) still happens once, so the person sees "Ana saved: + Organic" before their Save goes through |
| U11 | **Notes keep their own flow** (`NoteCard`, PR #570). They only add the presence line (P-section) |

How the web knows that another person saved: the existing live events. `updateVendor` and
the other catalog mutations publish `CATALOG`; `updateLocation` publishes `LOCATION`;
`upsertItemStock` publishes `STOCK`. The runner refetches the active queries in
`QUERIES_BY_KIND`, the cache gets the new row, and `useEditBase` sees a new `stored`. No new
live kind is needed for the values. `useEditBase` must read the row through the SAME query
the page already uses, so the refetch reaches it. Trap: `ItemForm` copies its
`initialValues` into `useState` once; it must move to `useEditBase`, or it never sees a new
`stored` (plan PR 6).

### 5.6a Five list tabs get a Save (owner answers Q6 and Q13, 2026-12-09)

Vendor › Items (I1), Tag › Items (I2), Recipe › Items (I3), Shelf › Items (I4) and Shelf ›
Filters (I5) stop saving on each press. They work like the Info tabs:

| Rule | Detail |
|---|---|
| Draft | each press changes a draft on the page, not the server. The list shows the draft (a ticked row is ticked at once) |
| Save | `TopBarSaveButton` in the layout's save slot (`saveSlot` of `useVendorLayout`, `useTagLayout`, `useRecipeLayout`, `useShelfLayout`), as on the Info tab (`routes/settings/CLAUDE.md`, *Save in the top bar*). Off when nothing changed or a save runs; spins while it runs |
| Leave with changes | `useDetailLeaveGuard` and `UnsavedChangesDialog` (Cancel, Discard, Save), as on the Info tab. Switching from Items to Info with a draft opens the dialog too |
| What Save sends | Recipe › Items: ONE `updateRecipe(items, base: { items })`. Shelf › Items: ONE `updateShelf(itemIds, base: { itemIds })`. Shelf › Filters: ONE `updateShelf(filterConfig, base: { filterConfig })`. Vendor › Items and Tag › Items: one `updateItem(vendorIds or tagIds, base)` PER CHANGED ITEM (the link lives on the item) |
| Vendor › Items and Tag › Items, many items | the saves run one after another. A refusal on one item does not stop the others; the page then shows the alert, and every refused item shows its hint ("Ana saved: + Organic"). The draft keeps only the refused items; the saved ones are clean |
| The draft hook | `useEditBase` with one list field (U1). For Recipe › Items the field is the `itemId` → `defaultAmount` map; for Shelf › Items the ordered `itemIds` |
| Changed check, hint, presence | the normal rules: U2 to U7, `FieldChangedHint` in list form above the list, presence `editing` while the draft is dirty |
| Create from search (owner answer Q14, 2026-12-09) | every place that creates an item from a search opens the SAME Add Item dialog (`NewItemDialog`) as the other ways to create an item; there is no separate quick-create path (a separate change adds this rule to the design guide and fixes today's app; this design builds on it). The dialog creates the item AT ONCE (a new row, not a draft). The LINK to this list (vendor, tag, recipe, shelf) goes into the tab's draft and is saved with the tab's Save. The dialog says so: `editing.linkOnSave`, "It will be added to this list when you save." Today the four tabs attach at once (`routes/settings/CLAUDE.md`, *The Items tabs are global assignment pages*, rule 3) |
| Read only | a household `member` sees no Save and no checkbox, as today |
| Local mode | the same draft and Save (the UI is not cloud only); only the check and presence are cloud only |

### 5.7 The presence hint

| Id | Decision |
|---|---|
| P1 | **A subscription is the presence.** `editors(target: String!, editing: Boolean!): EditorsUpdate!` on the existing socket (`lib/wsServer.ts`, path `/graphql`). Subscribing registers this tab for `target`; the end of the subscription (unsubscribe, socket closed, tab closed, sign-out) removes it. No "leave" message is needed |
| P2 | **`editing` says whether this tab has unsaved changes** (recommended answer to Q1: the hint means "editing", not "has the page open"). The web subscribes when the page opens (to watch) and subscribes again with the new flag when the form becomes dirty or clean. The server debounces the change it sends out by 500 ms per target, so a quick flip does not flicker |
| P3 | **What a message carries:** `EditorsUpdate { editors: [Editor!]!, lastSave: EditorSave }`. `Editor { userId: ID!, displayName: String!, isMe: Boolean! }`: only people with `editing: true`, one entry per person (several tabs of one person are one entry), never the subscriber's own tab. `isMe` is the same person in another tab (Q7). `EditorSave { userId, displayName, at }` (P8). **No field values, ever** |
| P4 | **Targets.** Built and read only by `editTargetKey` / `parseEditTarget` (`packages/types/src/editTargets.ts`, like `noteTargetKey`): `household`, `location:<id>`, `item:<id>`, `vendor:<id>`, `recipe:<id>`, `shelf:<id>`, `tag:<id>`, `tagType:<id>`, `note:<locationId>:<noteTargetKey>`. All tabs of the item page share `item:<id>`; all tabs of a vendor page share `vendor:<id>` |
| P5 | **Who may watch, who may announce.** Checked on subscribe, from the row's household found on the SERVER (never from the client): see the table below. A person who may watch but not edit is registered with `editing` forced to `false` |
| P6 | **Delivery check on every message**, with a fresh context, like `shouldDeliver`: the watch role again. A refused check sends nothing (the subscription stays, silent). Presence changes are rare (join, leave, flag, save), so this is cheap |
| P7 | **Separate registry, not a `ChangeKind`.** `lib/presence.ts`, in memory, keyed by `${householdId}|${target}`. It never calls `publishChange` or `publishHouseholdChange`, never moves `Location.dataUpdatedAt`, never refetches anything on the web. `live-publish.guard.test.ts` does not change (no new `Mutation` field) |
| P8 | **The "saved" signal.** After a checked save commits (the 11 mutations, with or without `base`), the resolver calls `presence.saved(ctx, { householdId, target })`. Watchers of the target get `lastSave` with the saver's name. The web pairs it with the `CATALOG` / `LOCATION` refetch that follows: a conflict hint that appears within 5 s of a `lastSave` says "Ana saved: …"; otherwise "Someone saved: …". A save from an import, an old bundle or MCP-free paths gives no signal, so the hint says "Someone" (Q4) |
| P9 | **Tab close, sleep, offline.** Close or sign-out: the socket closes, the server ends the subscription, the others get an update at once. Sleep or a lost network: the server pings every socket every 30 s (`ws` ping frames; browsers answer by themselves) and ends a socket with no pong by the next ping, so the entry goes in at most about 60 s. While this tab's socket is closed, the web hides the hint (it cannot know) and shows it again after the reconnect, when `graphql-ws` subscribes again by itself. A hidden tab with unsaved changes stays "editing": it does have unsaved changes (Q8) |
| P10 | **Limits** (per process, like the MCP rate limit): at most 8 open `editors` subscriptions per socket; at most 60 `editors` subscribes per socket per minute; target at most 200 characters and parseable; at most 50 entries per target. Over a limit: the subscription ends with a GraphQL error, `code: BAD_USER_INPUT`, `reason: RATE_LIMITED` (or `TARGET_INVALID`), and the web stops asking for 60 s and shows no hint |
| P11 | **One process only.** The registry lives in this process, like the live event bus (`lib/liveEvents.ts`) and the MCP rate limit. Before a second Railway instance, it must move to a shared store (for example Redis keys with a 60 s expiry, refreshed by the ping). Added to the list in the root `CLAUDE.md` |
| P12 | **The display name** is read once on subscribe (`displayNamesOf`, `lib/household.ts`), not per message. A deleted account (`User.deletedAt`) cannot sign in, so it cannot subscribe |

**Who may watch and who may announce (P5):**

| Target | Watch (subscribe) | Announce (`editing: true`) | The same as |
|---|---|---|---|
| `household` | household `member` | household `owner` | `renameHousehold` |
| `location:<id>` | `canOpenLocationPage`: household `owner` / `manager`, or any role at the location | location `organizer` | `updateLocation` |
| `item:<id>` | household `member` | household `manager`, or `participant` at any location (the Stock tab) | `updateItem` / `upsertItemStock` |
| `vendor:` / `recipe:` / `shelf:` / `tag:` / `tagType:<id>` | household `member` | household `manager` | the catalog writes |
| `note:<locationId>:<key>` | location `viewer` | location `participant` | `setLocationNote` |

Never across households: the registry key holds the household of the ROW, and the watch
check runs for that household. A person in two households sees only the presence of the
household the row belongs to, and only when they may read it.

### 5.8 Where the presence line shows

| Page | Placement | Text example (EN) |
|---|---|---|
| Vendor, recipe, shelf, tag, item detail pages (all tabs) | one line under the top bar rows (`ListHeaderRows`' `note` slot where the page has it; else directly under row 2), above the tab content | "Ana is also editing this vendor." |
| Location page | under the top bar | "Ana is also editing this location." |
| Settings › General | inside `HouseholdNameCard`, above the fields | "Ana is also editing this household." |
| Tag type edit dialog | at the top of the dialog body | "Ana is also editing this tag type." |
| Note editor (`NoteCard`) | above the text field, only while the editor is open | "Ana is also editing this note." |

Two people: "Ana and Ben are also editing this vendor." Three or more: "Ana and 2 others
are also editing this vendor." Only the same person in another tab: "You are also editing
this vendor in another tab." The line is muted text with a small `Users` icon
(`aria-hidden`), not a banner: it is information, not an error.

### 5.9 MCP

Unaffected. The MCP endpoint runs only `query` documents (`runQuery` refuses anything else,
`lib/mcp/documents.ts`, `readOnly.test.ts`). It never calls an update mutation, never
subscribes, and gets no new field. `SERVER_INSTRUCTIONS` names no new kind of person-written
text (presence carries names, not text). Nothing to change; the plan's PR 1 re-runs
`readOnly.test.ts` as a check.

### 5.10 Local mode

No change (owner answer 3). Hooks ignore `base` in local mode. `useEditingPresence` returns
no editors and opens no socket. `useEditBase` still gives "follow while clean" (useful after
an import in another tab), but there is never a refusal.

---

## 6. Design guide

A new page, **Patterns › Editing together** (`apps/design/src/content/docs/patterns/editing-together.mdx`,
added to the sidebar after *Forms* in `apps/design/astro.config.mjs`). Three parts, one per
part of the rule:

| Part | Rule on the page | Demo (React island) |
|---|---|---|
| 1. Who else is here | A page that edits a shared row shows who else is editing it, under the top bar, as a muted line. Names, never values. Read-only people see it too | `EditingPresenceHint` with one, two, three people, and "you in another tab" |
| 2. Their save shows next to your draft | A field you did not touch follows the saved value. A field you changed keeps your text and shows "Ana saved: …" with **Use theirs** | `FieldChangedHint` under a text field, a name field and a list |
| 0. A list of choices is a draft (owner rule, Q13, 2026-12-09) | "A list of choices you edit (ticking items, filters) is a draft with a Save in the top bar, like a form. It never saves on each tap." Exceptions, named on the page: moves and orders (drag a tag to another type, drag to reorder), actions (Add to cart, Add to location, role changes, Delete), and personal settings. Item create from a search always opens Add Item; the link waits for the tab's Save | a list with ticked rows, a dirty Save in a fake top bar |
| 3. Save never erases what you have not seen | A save based on old values is refused once, with an alert; the second Save replaces on purpose. A list tab has a Save like a form. A one-tap list writes only the tapped row. A drag that must send a value reloads and says so | `EditConflictAlert`, the toast text |

The page also has a **Consistency checklist** for a new edit form: uses `useEditBase`;
its hook passes `base`; its mutation is in the `base` guard list; it shows
`EditingPresenceHint`; Use theirs works for each field kind; E2E with two browsers. The
*Forms* page and the *Detail Page Top Bar* page link to it.

**Consistency across the app** (owner: "check consistency across the app"): the plan's last
web PR audits every page in 4.1 and 4.2 against the checklist and lists the result in the
PR. The audit is repeatable: the server guard test (plan task 1.7) lists every update
mutation, and a web guard test lists every caller of the 11 hooks and fails when one does
not pass `base` (plan task 4.6).

---

## 7. RBAC

- `base` never changes who may write. Every mutation keeps its own role check, and it runs
  first (C6).
- A refusal tells only that a field changed, never its value; the person reads the value
  through the page query, which has its own role check.
- Presence: the table in 5.7. A household `member` sees who edits the catalog, but cannot
  announce (they cannot save there).
- A person removed from the household while subscribed: the delivery check (P6) stops what
  they receive at once. Their own entry stays until their socket ends or they leave the page
  (known gap G2); it shows only their name.

## 8. i18n (EN and TW drafts)

Words as in `tw.json`: 家庭 household, 據點 location, 品項 item, 供應商 vendor, 食譜
recipe, 貨架 shelf, 標籤 tag, 標籤類型 tag type, 便條 note, 存檔 Save.

| Key | EN | TW |
|---|---|---|
| `editing.thing.household` … `editing.thing.note` | household, location, item, vendor, recipe, shelf, tag, tag type, note | 家庭、據點、品項、供應商、食譜、貨架、標籤、標籤類型、便條 |
| `editing.presence.one` | {{name}} is also editing this {{thing}}. | {{name}} 也在編輯這個{{thing}}。 |
| `editing.presence.two` | {{name}} and {{other}} are also editing this {{thing}}. | {{name}} 和 {{other}} 也在編輯這個{{thing}}。 |
| `editing.presence.many_one` / `_other` | {{name}} and {{count}} other are / {{name}} and {{count}} others are also editing this {{thing}}. | {{name}} 和另外 {{count}} 人也在編輯這個{{thing}}。 |
| `editing.presence.me` | You are also editing this {{thing}} in another tab. | 你也在另一個分頁編輯這個{{thing}}。 |
| `editing.theirs.named` | {{name}} saved: | {{name}} 已存檔： |
| `editing.theirs.someone` | Someone saved: | 有人已存檔： |
| `editing.theirs.empty` | (empty) | （空白） |
| `editing.theirs.added` / `.removed` | + {{names}} / − {{names}} | ＋{{names}}／－{{names}} |
| `editing.useTheirs` | Use theirs | 改用對方的 |
| `editing.useTheirsLabel` | Use {{name}}'s value for {{field}} | 「{{field}}」改用 {{name}} 的內容 |
| `editing.conflict` | Someone else saved this {{thing}} while you were editing. Their values are shown under your changes. Save again to replace them, or choose Use theirs. | 你在編輯時，有人存檔了這個{{thing}}。對方的內容顯示在你的修改下方。再按一次存檔會取代對方的內容，或選「改用對方的」。 |
| `editing.listChanged` | This list was changed by someone else. It now shows their change. Please try again. | 有人改了這份清單，現在顯示的是改過的內容。請再試一次。 |
| `editing.linkOnSave` (Add Item note on a list tab with Save, Q14) | It will be added to this list when you save. | 按下存檔後，才會加進這份清單。 |
| `editing.deleted` | This {{thing}} was deleted by someone else. Your changes were not saved. | 有人刪除了這個{{thing}}，你的修改沒有存檔。 |

The phrasing follows `notes.changed` ("Someone changed this note. Check it and save again." /
「有人改了這則便條，請確認後再儲存一次。」). The TW `{{thing}}` needs no measure word other
than 個 for all nine; check `便條` (則) in review: `editing.thing.note` may need its own
sentences (`editing.presence.noteOne`) to say 這則便條.

## 9. A11y

- `EditingPresenceHint`: `role="status"` (polite). It announces when a person JOINS, not on
  every update (a key change only when the set of names grows). A leave is not announced.
- `FieldChangedHint`: an element under the field, linked by the field's `aria-describedby`
  while in conflict. **Use theirs** has the accessible name `editing.useTheirsLabel`
  ("Use Ana's value for Name").
- `EditConflictAlert`: `role="alert"`, shown once per refusal. Focus stays on Save (the
  person will likely press it again); the alert is read out.
- The tag-drag toast (U8) uses the existing `sonner` toast (announced by its live region).
- Colors: the hint uses `text-foreground-muted` and the existing warning tokens for the
  conflict box; no new tokens. Checked with axe in light and dark at 390×844.
- `a11y.spec.ts` does not run in `cloud`. The new cloud spec runs `checkA11y` from
  `e2e/helpers/axe.ts` on the page with the presence line, a field hint and the alert, light
  and dark, 390×844.

## 10. Tests

### 10.1 Server (Vitest, the shared fakes)

| File | What it proves |
|---|---|
| `packages/types/src/editCompare.test.ts` | every row of the table in 5.2, both "equal" and "not equal" |
| `lib/editCheck.test.ts` | `requireUnchanged`: no base → passes; a sent field with an old base → `ROW_CHANGED` with that field name; a field in base that is NOT sent → still checked (it is in base); C5 same value → passes; several fields → all names listed |
| `resolvers/edit-check.resolver.test.ts` (one block per mutation, 11) | base equal → writes and publishes; base differs on a sent field → `ROW_CHANGED`, nothing written, nothing published, no `saved` signal; another field changed, not sent → writes and keeps it; no base → writes (old bundle); C6: a member with a stale base gets `FORBIDDEN`, not `ROW_CHANGED`; the lock call is recorded BEFORE the read |
| `resolvers/editBase.guard.test.ts` | reads the schema; every `Mutation` field whose name starts with `update`, `rename`, `set` or `apply` is in `takesBase` or `noBase` (with a reason). A new one in neither fails |
| `lib/presence.test.ts` | join, flag change, leave; one entry per person; `isMe`; debounce; limits; a target of another household is never mixed in |
| `resolvers/editors.resolver.test.ts` | the watch and announce table of 5.7 (each row, plus no role → `FORBIDDEN`); P6 delivery re-check after a role is removed; the `saved` signal after each of the 11 writes and not after a refusal |
| `lib/wsServer.test.ts` (extend) | the ping timer; a socket with no pong is terminated; the timer stops on close |

**Fakes model the condition** (root `CLAUDE.md`, *Write test doubles to model the
constraint*): the shared fakes (`ownedRowFake`, `stockFake`, `householdFake`) get a
`$queryRaw` that records `{ lock: model, id }` in the same call log as their reads and
writes, so a test can assert "lock, then read, then write". The condition itself is the
resolver's own compare on the copy the fake returns; the fake must return a COPY, so a test
that changes the stored row between "screen loaded" and "save" really changes what the
resolver reads.

**Mutation checks** (each must go red): remove the `requireUnchanged` call (the "base
differs" test); compare every field instead of only base keys (the "other field" test);
drop C5 (the "same value" test); move the compare after the write (the order test); call
`presence.saved` before the transaction (the "no signal after a refusal" test); drop the
delivery re-check (the "role removed" test).

**Real SQL.** No unit test runs the resolvers against Postgres. Two proofs:

1. Cloud E2E (10.2) runs every checked mutation once with a stale base on the local E2E
   database.
2. The lock is proved like `assertHouseholdLock`: a new `assertEditLock` in
   `apps/server/scripts/verify-migration.ts` opens two transactions, the first locks a
   vendor row with `lockEditRow`, and the second's `lockEditRow` must WAIT until the first
   commits.

### 10.2 E2E (Playwright, `cloud` only)

New spec `e2e/tests/concurrent-editing.spec.ts` (added to `CLOUD_SPECS`; to the `local`
project's `testIgnore`). Two people in one household: `addHouseholdMember` (manager) BEFORE
the member sends any request; two browsers with `newUserContext(browser, userId)`.

| Test | Steps | Proof |
|---|---|---|
| 1 presence | A opens vendor V and types in Name; B opens V | B sees "A is also editing this vendor."; A sees nothing until B types; B types → A sees B |
| 2 leave | B's context closes | A's line goes (expect with the default timeout; the socket closes at once) |
| 3 field hint and refused save | A types Name; B changes Name and saves | A sees "B saved: …" under Name; A presses Save → the alert, the stored name is still B's (read back through `makeGql`, with `expect.poll`); A presses Save again → the stored name is A's |
| 4 clean field follows | A changes Description only; B changes Name and saves | A's Name field shows B's name with no hint; A saves → stored has B's name and A's description |
| 5 Use theirs | as 3, A presses Use theirs | A's field shows B's value, Save is off |
| 6 list tab with Save | A and B on Shelf › Items; B adds item X and saves; A adds item Y and saves | A gets the alert and the hint "B saved: + X"; stored `itemIds` has X only (read back); A's list shows X and Y (U12); A saves again → stored has X and Y |
| 6b vendor tab | A on Vendor › Items of vendor V, B on Vendor › Items of vendor W; both tick the same item; B saves, then A saves | A gets the alert ("B saved: + W" on that item); stored links hold W only; A saves again → V AND W (read back with `makeGql` and `expect.poll`) |
| 7 Stock tab | A edits the target on the Stock tab; B's checkout changes the packed quantity | A's Save is refused only if A sent the quantity; with the narrowed patch (Q5) it goes through and the quantity is B's |
| 8 note | A opens the editor of a note; B opens the same | each sees the other (presence only; `NOTE_CHANGED` is already covered by `notes.spec.ts`) |
| 9 never across households | C in another household watches their own vendor | counting socket messages with `routeLiveSocket`: C gets no `editors` message naming A or B (an ORDER check, not a fixed wait, as in `live-cart.spec.ts` test 2) |
| 10 a11y | the page with the line, a hint and the alert | `checkA11y`, light and dark, 390×844 |

Traps from earlier work, applied here: a warm-up must wait for its own refetch (the live
spec trap); "did not arrive" is proved by counting socket messages, not by the page; a
click resolves before its write commits, so readbacks use `expect.poll`; assert something
PRESENT before an absence.

## 11. Releases

| Release | Contents | Must be ACTIVE on Railway before the next release merges to `main` |
|---|---|---|
| R1 server | `base` arguments and input types on the 11 mutations; `ROW_CHANGED`; the edit locks (also in `bulkUpdateItems`, `applyShelfFilterPicks`); the `editors` subscription, `lib/presence.ts`, the limits; the socket ping; the `saved` signal | all of it. A web bundle that sends `base` to a server without the argument fails GraphQL validation for the WHOLE mutation: every save would fail. A web bundle that subscribes to `editors` on an old server gets a validation error on that subscription only (the hint would be missing, no harm) |
| R2 web | documents send `base`; `useEditBase`; the field hints, the alert, the toast; `useEditingPresence` and the line on every page; the design guide page; the E2E spec | — |

Order rules:

- R1 merges to `main`; check that Railway started a deploy of that commit and that it is
  ACTIVE (release #403 did not start one).
- Only then R2 merges to `main`.
- R1 changes nothing a user sees: no web sends `base` or subscribes yet. Its risk is the
  socket ping (it changes every socket) and the new locks (they make two saves of the SAME
  row wait for each other, for milliseconds).
- No migration in either release (C1).
- Notes release 2 (PRs 5–7, web) may go before or after; N1 needs PR #570 merged first.

## 12. Risks

| # | Risk | What reduces it |
|---|---|---|
| RK1 | A comparer says "changed" when nothing changed (for example a name map with a trailing space), so every save is refused once | one comparer module shared by server and web; it cleans like the writer; tests for each row of 5.2; E2E test 4 saves with no other change |
| RK2 | A comparer says "equal" when it changed, so the check misses a lost update | the same tests, "not equal" side |
| RK3 | A new lock causes a deadlock | one lock order (C9), sorted ids; `assertEditLock` |
| RK4 | The socket ping ends healthy sockets on a slow network | 30 s interval and one missed pong allowed (about 60 s); `graphql-ws` retries; the reconnect refetches every active query (already) |
| RK5 | Presence shows a name to someone who should not see it | P5 and P6, checked on the server from the row's household; test 9 |
| RK6 | The registry grows without end (a bug that never removes) | the limits (P10); entries live only inside an open subscription; a test that 1,000 subscribe/end cycles leave the map empty |
| RK7 | A deployed old bundle saves over a newer value | known and accepted: old bundles send no `base` (C3). They go away as PWAs update |
| RK8 | The alert appears on every save for a form that sends fields the person did not change, after any side change | the web sends `base` only for fields it sends; Q5 recommends sending only CHANGED fields, which removes most such refusals |
| RK9 | Two tabs of the same person refuse each other | correct: they are two drafts. The hint says "You are also editing this vendor in another tab." |

## 13. Traps known from the notes and live-update work

| Trap | Where it came from | What to do here |
|---|---|---|
| A refusal after a refetch must keep the draft; a form keyed on the stored row remounts and loses it | `HouseholdNameCard` was keyed on the name only (#569 review) | `useEditBase` lives above the form; never key a form on a stored value |
| A failed save must put the draft back as unsaved | `TagTypeInfoForm`'s `onSave` returned nothing (#569 review) | every caller awaits the hook's promise and calls the form's `onRefused` |
| A "same text" save writes nothing and keeps `updatedAt` | notes `setLocationNote` | C5: a same-value field is not a conflict; a write that changes nothing still publishes nothing |
| A `P2002` from two first writes becomes a "changed" refusal; never `upsert` under a check | notes (`updateMany` / `deleteMany` / `create`, never `upsert`) | `upsertItemStock` with a `base` on a MISSING row: `FOR UPDATE` locks nothing there (its own comment says so). So when the base says "no row", the resolver uses `create`, and the second of two first writes gets `P2002`, mapped to `ROW_CHANGED`, not an internal error |
| An event that should not arrive is proved by counting socket messages | `live-cart.spec.ts` | E2E test 9 |
| A warm-up refetch can show a later step | `live-cart.spec.ts` test 1 | E2E tests wait for their own refetch before the next step |
| `lint-staged` can undo a `useEffect` dependency inside its own commit | root `CLAUDE.md` | check each commit with `git show` |
| `QUERIES_BY_KIND` is kept by hand | live updates | no new query; but `useEditBase` must read through a query that IS in the map for its kind |
| A `MockedProvider` mock without a new field writes the row as incomplete | notes PR 5 (`description`) | the base input is an argument, not a selected field, so no mock change; but mocks of the 11 mutations must match the new variables exactly |
| `codegen` is all-or-nothing | root `CLAUDE.md` | R1 PRs change only the server schema; R2 documents come after |

## 14. Known gaps

| # | Gap |
|---|---|
| G1 | Old web bundles send no `base`: their saves still win silently until they update |
| G2 | A person removed from the household keeps their presence entry (name only) until their tab leaves the page or the socket ends |
| G3 | A save from an import, an old bundle or a non-form path shows "Someone saved", not a name (P8) |
| G4 | `applyUnitSwitch` checks the item fields, not the stock rows it converts. A cook between load and save is converted from the old quantity, as today |
| G5 | The Pantry quick edit dialog and bulk edit have no `base` yet (Q10; tracked in issue #575 and the plan's *Later* section) |
| G6 | One process only (P11): presence and live events need a shared store before a second Railway instance |
| G7 | Imports that write relation rows (`ItemTag`, `RecipeItem`) take no edit lock; a checked save during an import can interleave with it |
| G8 | A hidden tab with unsaved changes shows as "editing" for as long as it stays open (Q8) |
| G9 | Local mode has no check: two tabs of one person in local mode still overwrite each other (owner answer 3) |

## 15. Size

About 6,200 changed lines of code across 8 PRs (3 server, 5 web), tests, stories and docs
not counted. See the plan's status table.

## 16. Questions for the owner

### 16.1 Answered on 2026-12-09

| # | Question | Recommendation | Owner answer (2026-12-09) |
|---|---|---|---|
| Q1 | Does the hint mean "has the page open" or "has unsaved changes"? | Unsaved changes. A watcher still SEES the hint | **As recommended** |
| Q2 | Field-level check, or whole-row check? | Field level (C1) | **As recommended** |
| Q3 | After a refusal, "Save again", or a confirm dialog? | Save again, with the alert (U6) | **As recommended** |
| Q4 | Author columns so the hint always names who saved? | No columns; the "saved" signal (P8) | **As recommended** |
| Q5 | Send only the fields the person changed? | Only changed fields, with their base | **As recommended** |
| Q6 | Instant lists (the four Items tabs, Filters, tag drag): refuse and reload with a toast? | Yes (old U8) | **Changed.** Tag › Items, Recipe › Items, Shelf › Items and Shelf › Filters (I2–I5) get a Save in the top bar with a draft, so the normal rules apply (5.6a). Vendor › Items (I1): can a tap send only the ticked item? Yes, a one-row write (5.3a; replaced the same day by Q13: a draft with Save). The tag drag (I6): refuse, reload, toast (U8) |
| Q7 | "You are also editing this vendor in another tab"? | Yes | **As recommended** |
| Q8 | An idle rule? | No idle rule now | **As recommended** |
| Q9 | Read-only people see the presence line? | Yes | **As recommended** |
| Q10 | Pantry quick edit and bulk edit: now or later? | Later | **Later is OK, "remember to doc the todos"**: the plan's *Later* section and issue #575 |
| Q11 | Local mode with two tabs: no hint, no check? | Yes | **As recommended** |
| Q12 | A server ping every 30 s for every socket? | Yes | **As recommended** |

### 16.2 Raised by the Q6 answer, answered on 2026-12-09

| # | Question | Recommendation | Owner answer (2026-12-09) |
|---|---|---|---|
| Q13 | Vendor › Items stays one tap = one save while Tag › Items gets a Save: keep the difference? | Keep the difference; or the one-row tap for both | **Vendor › Items is a draft with Save too**, like the other four list tabs. New design guide rule: a list of choices is a draft, never a save per tap (4.6, section 6). `setItemVendor` dropped (5.3a) |
| Q14 | A new item created from a list tab's search: its link waits for the tab's Save? | Yes, with a note in Add Item | **Yes, and more:** every place that creates an item from a search opens the SAME Add Item dialog as the other ways to create an item; no quick-create path. The link goes into the draft; the dialog says "It will be added to this list when you save." (5.6a) |

### 16.3 Raised by the list rule (4.6), answered on 2026-12-09

| # | Question | Recommendation | Owner answer (2026-12-09) |
|---|---|---|---|
| Q15 | The Pantry search tail's **Add to shelf / Apply vendor / Add to recipe** buttons write the whole list at once, so they can drop another person's change like I1–I5 did. They are one action button on a Pantry page, not a list you edit. Exception to the rule, or a draft? | **Exception** (keep one press = one action), but make it safe: send `base` with the list (the hooks get it in PR 4), and on `ROW_CHANGED` reload and show `editing.listChanged`, like the tag drag. Small; add it to PR 5a. Listed in the plan's *Later* only if you say "not now" | **As recommended**: an exception, one press = one action, with `base`; a refusal reloads and shows the tag-drag toast (plan task 5a.12) |
| Q16 | Settings › Shelves drag-to-reorder writes the household's shelf order at once, with no check. Two people reordering at once: the last one wins. Exception, add a check, or a Save? | **Exception, no change now**: an order is easy to see and fix, and a Save for a drag list is heavy. Put it in the plan's *Later* list | **As recommended**: an exception, no change now (plan *Later* L6, issue #575) |
