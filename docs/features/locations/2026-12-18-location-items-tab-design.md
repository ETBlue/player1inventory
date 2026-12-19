# Design: an Items tab on the location page, and drafts on every Items tab in Settings

Date: 2026-12-18. Owner request (ETBlue): "can we allow user to add existing household items
in bulk for a new location in the same household?"

Brainstorming log: [`2026-12-18-brainstorming-location-items-tab.md`](2026-12-18-brainstorming-location-items-tab.md).
Plan: [`2026-12-18-location-items-tab-plan.md`](2026-12-18-location-items-tab-plan.md).

State: **design approved (2026-12-18).** The owner answered Q1–Q4 the same day, each with the
recommended answer (section 10). Q5 was not asked: it is the default, and the owner may change
it in the W2 review.

---

## 1. Summary

| # | What changes |
|---|---|
| 1 | The location page (`/settings/household/locations/$id`) gets two tabs in row 2: **Info** (everything the page shows today) and **Items** (new). |
| 2 | The Items tab lists every item of the household. A ticked row means "stocked at this location". The person ticks and unticks, then presses **Save** in the top bar. Save adds the newly ticked items and removes the unticked ones, in one write. |
| 3 | The four other Items tabs in Settings (tag, vendor, recipe, selection shelf) stop saving on each tick. They get the same draft and the same top bar Save. |
| 4 | The design guide's draft protection rule (the unsaved changes dialog, *Save in the top bar*) lists all five Items tabs. |
| 5 | Server: three new mutations, one transaction each: `setLocationItems`, `setTagItems`, `setVendorItems`. The recipe and shelf tabs keep their existing one-write mutations. |

## 2. Every tickable item list in Settings

Found by a search for checkboxes under `apps/web/src/routes/settings/` and the components they
use (2026-12-18).

| Page | File | Saves today | After this design |
|---|---|---|---|
| Tag › Items | `household/tags/$id/items.tsx` | one `updateItem` per tick (`tagIds`) | draft + Save → `setTagItems` |
| Vendor › Items | `household/vendors/$id/items.tsx` | one `updateItem` per tick (`vendorIds`) | draft + Save → `setVendorItems` |
| Recipe › Items | `household/recipes/$id/items.tsx` | one `updateRecipe` per tick, and one per amount change | draft (ticks AND amounts) + Save → one `updateRecipe` |
| Selection shelf › Items | `household/shelves/$shelfId/items.tsx` | one `updateShelf` per tick (`itemIds`) | draft + Save → one `updateShelf` |
| Location › Items (new) | `household/locations/$id/items.tsx` | – | draft + Save → `setLocationItems` |

Not in scope, because they are not "tick to save" lists:

- Add from template (`template.tsx`): picks are already a draft, written by **Add**.
- Missing names (`names.tsx`): already has its own Save.
- Shelf › Filters: pressable badges that build a filter, not an item list. They keep saving at once.
  **Changed 2026-12-19 (owner request):** the Filters tab now has the same draft and top bar
  Save. Design: [`../shelf/2026-12-19-shelf-filters-save-design.md`](../shelf/2026-12-19-shelf-filters-save-design.md).
- Nutrient and effect pages: no item ticks.
- The item page's Tags, Vendors and Recipes tabs already use a draft and a top bar Save
  (item relations save, 2026-11-27). This design copies that model.

## 3. The draft (all five tabs)

The same model as the item page's relation tabs
([`../items/2026-11-27-item-relations-save-design.md`](../items/2026-11-27-item-relations-save-design.md),
*The draft*), from `hooks/useRelationDraft.ts`:

- `saved` is what the server (or Dexie) says now. The draft holds only the person's own presses:
  `added` and `removed`. Ticked on screen = `(saved ∪ added) − removed`.
- Ticking a row twice leaves no trace. Save is on only when the draft differs from `saved`.
- **Live updates** clean the draft with the same pure function: an id another tab already added
  leaves `added`; an id another tab already removed leaves `removed`. An item deleted in another
  tab leaves the draft.
- **Recipe amounts** join the draft: a changed amount is a third map, `amounts` (item id → amount).
  The amount of a newly ticked row is `consumeAmount || 1`, as today.
- Ticks are disabled while a Save runs (design guide *While a save runs*). Search, filters and
  sort still work during a draft: the draft holds ids, not rows on screen.

**Save** in the top bar (`TopBarSaveButton`, through the layout's save slot, as on the Info
tabs). After a good save the page stays, the draft takes out what was sent, and Save is off
again. A failed save shows the usual toast (`showSaveError`) and keeps the draft.

**Leaving with a draft** (another tab, Back, a pick in the title switcher, a sidebar link):
`useDetailLeaveGuard` and `UnsavedChangesDialog` (Cancel · Discard · Save), the same as the Info
tabs. The dialog's Save runs the tab's save through its `SaveControl`. Today
`useDetailLeaveGuard` guards only the Info tab of these pages; it learns the Items tab's dirty
state too. The active location does not matter on any of these pages, so no
`useLocationSwitchBlocker` is needed.

**Select all.** The Items tabs have no Select all today. Each of the five tabs gets the
tri-state "Select all shown" checkbox (`SelectAllCheckbox`, from Select mode) above the list.
It ticks or unticks the rows that the search and filters show, in the draft only. A row the
person may not change is left as it is.

### What the four existing tabs gain and lose

| | |
|---|---|
| Gain | Many ticks, one write: all or nothing, one live event, one refetch. A stray tap writes nothing. Select all is safe, because nothing is written before Save. |
| Lose | One more press (Save). Leaving with ticks asks first. Others see the change only after Save. A large save fails as a whole (nothing is half saved; the draft stays, so Save again works). |
| Same | The rows, the order (ticked first, then the rest, by the saved list), the toolbar, the read-only view for a household `member`, Create from search. |

**Row order during a draft.** Rows keep their group (ticked / not ticked) from the SAVED list,
not the draft. Otherwise a ticked row would jump to the other group under the finger. After a
Save the groups follow the new saved list.

## 4. The location page gets tabs

| Tab | Content |
|---|---|
| Info | everything the page has today: name, description, People, Add person, Leave, Danger zone (Remove all items). Its Save is the one there today. |
| Items | the new list (section 5) |

- Row 1 stays: Back, the title switcher, Save. Row 2: the tabs (`DetailTabs`), the same as the
  tag, vendor, recipe and shelf pages (design guide *Detail Page Top Bar*).
- The URL `/settings/household/locations/$id` stays the Info tab, so old links still work.
  Items is `/settings/household/locations/$id/items`.
- Local mode gets both tabs, the default "My Home" too.
- **A household owner or manager with no role at the location ("No access") gets no Items tab.**
  The tab shows which items are stocked there, and they may not read that location's stock
  (`itemStocks` asks `viewer`; owner decision O24-A: the page "never shows the location's stock,
  carts or logs"). Decided: Q4.

## 5. The location Items tab

### What a row shows

Plain list, as the owner asked: the `ItemCard` of the other Items tabs, `showStock={false}`, a
checkbox, no amounts. Ticked = stocked at this location (`isStockedHere`). An inactive row
("Active here" off) is still stocked, so it is ticked.

Data: `useItems()` (the catalog) and the stock rows of THIS location (the page's location id,
never the active location: Settings pages do not follow the active location).

### The toolbar

The toolbar of the other Items tabs: `ItemListToolbar` (search, filters, Sort by), with the same
URL keys, plus Select all (section 3). The sort key is its own (`location-items`).

**Create in the search tail.** The other tabs create with `catalogOnly: true` and do not tick
the new item. On this tab the person came to choose what is stocked here, so:

- Create opens Add Item (`NewItemDialog`) with a `context` that has `catalogOnly: true`. The
  dialog creates the catalog item only. Nothing is stocked yet.
- The new item enters the draft as ticked (`added`). Save stocks it, with the rest.
- Discard leaves the item in the catalog, not stocked (the same rule as the item page, answer 1A
  of item relations save).
- Create needs `canEditCatalog`. A household `member` gets `items.createReadOnly` under the search
  row, as on the other tabs.

Decided: Q3.

### What Save does

`setLocationItems(locationId, addItemIds, removeItemIds)` in cloud; `setLocationItems` in
`db/operations.ts` in local mode.

| Part | Rule |
|---|---|
| An added item | the same copy-on-add as "Add to {location}" (`ensureStockAtLocation`): on-hand 0 packed and 0 unpacked, active, and the target, refill point and due date copied from another location where the caller can see the item stocked (0 when there is none). The `Item` (units, tags, vendors, recipes) does not change. Nothing goes into a cart. No inventory log row. |
| A removed item | the same three deletes as `removeItemFromLocation`: the `ItemStock` row, the item's logs at this location, its rows in this location's carts. The carts and the `Item` stay. |
| An id that is already in that state | skipped (adding a stocked item, removing an unstocked one). Not an error. |
| Order of checks | all checks BEFORE the transaction: the role (below), every added id is an item of the location's household (`requireLocationItems`), no id in both lists, no repeats, at most `MAX_SET_ITEMS` ids in each list (new constant in `@p1i/types`, 1000). A refusal writes nothing. |
| Writes | ONE `prisma.$transaction` (cloud), ONE Dexie `rw` transaction over `items`, `itemStocks`, `inventoryLogs`, `carts`, `cartItems` (local). A failure writes nothing. |
| Answer | the location's stock rows after the commit, so the cache holds the new state at once. |

**Roles** (cloud). Today "Add to {location}" asks location `participant`, and "Remove from
{location}" asks location `organizer` (owner decision 2026-11-11: a removal deletes the logs
other people wrote). Save keeps both rules:

- `addItemIds` not empty → `requireLocationRole(…, 'participant')`.
- `removeItemIds` not empty → `requireLocationRole(…, 'organizer')`.

A household role alone gives nothing here, the same as today. Decided: Q2 and Q4.

**Unticking an item that has stock.** Before the write, if the draft removes anything, a
confirm opens (design guide *Confirms*). It lists each item to be removed with its on-hand amount
at this location and "in a cart" when it has cart rows, items with stock first. It says that the
item's history at {location} is deleted too. Confirm saves; Cancel goes back to the draft. The
leave dialog's Save opens the same confirm on top of it (design guide *The unsaved changes
dialog*, "If the save needs to ask something first"). Decided: Q1.

**Live updates.** One `publishChange` after the commit, with the kinds really written: `STOCK`
when a stock row was made or deleted, `LOG` when a log was deleted, `CART` when a cart row was
deleted. Nothing changed → nothing published. Add the mutation to `publishes` in
`live-publish.guard.test.ts`.

**Activity log.** One entry only when the save removed at least one item: a new action
`LOCATION_ITEMS_UNSTOCKED` with `count` (the number of items removed), written by
`recordActivity` as the last step of the transaction. Adding items is not logged, the same as
"Add to {location}" today. (`LOCATION_ITEMS_REMOVED` already means "Remove all items"; reusing it
would show a wrong text. An older bundle shows the new action as "{actor} made a change".)

### Read-only views by role (cloud)

Design guide *Patterns › Permissions*, *Read only, never hidden*. Location role at THIS location
(`roleAt(id)`), not the active one.

| Role at the location | Ticks | Select all | Create | Save | Note |
|---|---|---|---|---|---|
| organizer | all rows | yes | with `canEditCatalog` | yes | – |
| participant | unticked rows, and rows they ticked in this draft. A saved ticked row is disabled | ticks only | with `canEditCatalog` | yes | under the toolbar: "Only an organizer of {location} can remove an item from it." |
| viewer | all disabled (still show what is stocked) | disabled | no | no | "Only a participant or organizer of {location} can change this." |
| no role (owner or manager, "No access") | no Items tab | | | | |

Local mode: everything on every location.

## 6. Server

| Mutation | Role | Writes | Publishes | Activity |
|---|---|---|---|---|
| `setLocationItems(locationId: ID!, addItemIds: [ID!]!, removeItemIds: [ID!]!): [ItemStock!]!` | `participant` to add, `organizer` to remove | `ItemStock`, deletes `InventoryLog`, `CartItem` | `STOCK`, `LOG`, `CART` as written | `LOCATION_ITEMS_UNSTOCKED` when it removed any |
| `setTagItems(tagId: ID!, addItemIds: [ID!]!, removeItemIds: [ID!]!): [Item!]!` | `requireCatalogRole(ctx, 'manager')`; every id through `requireCatalogIds` | `Item.tagIds` | `CATALOG` (`publishHouseholdChange`) when it changed any | none (catalog edits are not logged today) |
| `setVendorItems(vendorId: ID!, addItemIds: [ID!]!, removeItemIds: [ID!]!): [Item!]!` | the same | `Item.vendorIds` | `CATALOG` | none |

- One transaction each; every check before it; `MAX_SET_ITEMS` per list; an id in both lists or
  repeated is `BAD_USER_INPUT`.
- The recipe and shelf tabs need no new mutation: `updateRecipe` and `updateShelf` already write
  the whole list in one call. Save builds that list from the LATEST saved list plus the draft at
  the moment of Save, never from a copy taken when the draft started.
- Only new mutations, an enum value and a constant. No field changes: **no `CLIENT_API_LEVEL`
  bump.**
- Release order: the server release first, ACTIVE on Railway, then the web that sends the new
  mutations (root `CLAUDE.md`, *Workflow*).

## 7. Local mode

- `setLocationItems(locationId, addIds, removeIds)` in `db/operations.ts`: one `rw` transaction;
  the add path reuses the body of `addItemToLocation` (copy-on-add), the remove path the body of
  `removeItemFromLocation`. No role checks (local mode has none).
- `setTagItems` / `setVendorItems`: one `rw` transaction over `items`.
- Recipe and shelf: the existing one-row writes.

## 8. Design guide changes (made by the web PRs, not by this docs PR)

| Page, section | Change |
|---|---|
| `patterns/forms.mdx`, *Save in the top bar*, the page table | new rows: Settings › Locations › a location › Items; Settings › Tags, Vendors, Recipes, Shelves › Items: "the ticked items (a recipe: and the amounts)", after a Save: stays |
| `patterns/forms.mdx`, *The unsaved changes dialog* | a short list of the pages it covers, the five Items tabs included |
| `patterns/forms.mdx`, *While a save runs* | "A list that saves on each press has no Save, and no lock": add that the Settings Items tabs are no longer such lists; the ticks lock while their Save runs |
| `patterns/detail-page-top-bar.mdx` | the location page has tabs: Info · Items |
| `patterns/permissions.mdx` | the location Items tab row table of section 5 (participant: add only) |

## 9. Not changing

- The item page's Stock tab ("Add to {location}", "Remove from {location}") and the pantry's
  Add dialog keep their single writes.
- The Shelf › Filters tab saves at once. **Changed 2026-12-19 (owner request):** it now saves
  with the top bar Save
  ([`../shelf/2026-12-19-shelf-filters-save-design.md`](../shelf/2026-12-19-shelf-filters-save-design.md)).
- "Remove all items" stays in the Info tab's Danger zone.
- No new third-party package.

## 10. Questions for the owner, and the answers

Owner answers, ETBlue, 2026-12-18: Q1–Q4 each took the recommendation below. Q5 was not
asked: it is the default, and the owner may change it in the W2 review.

| # | Question | Recommendation | Decision |
|---|---|---|---|
| Q1 | When Save unticks items, show a confirm? | **Yes, whenever the save removes at least one item.** List each one with its amount at {location} and "in a cart", items with stock first, and say their history there is deleted. A removal deletes the logs and cart rows too, not only the stock, so an item with 0 stock also loses data. | ✅ decided 2026-12-18: confirm every removal |
| Q2 | Who may untick (remove) an item? Today "Remove from {location}" asks `organizer`. | **Keep `organizer`.** A participant may tick new items and untick only their own unsaved ticks; saved ticks are disabled for them with a note. Lowering it to `participant` would let any participant delete everyone's logs of an item. | ✅ decided 2026-12-18: keep `organizer` |
| Q3 | Create in the search tail: should the new item be stocked at this location? | **Yes, through the draft:** the item is created in the catalog at once, enters the draft ticked, and Save stocks it. The other four tabs keep creating without a tick. | ✅ decided 2026-12-18: yes, through the draft |
| Q4 | A household owner or manager with no role at the location ("No access"): what do they see? | **No Items tab.** They may not read that location's stock today (decision O24-A), and stock writes ask a location role. Giving them the tab means a new rule: household managers write stock everywhere. | ✅ decided 2026-12-18: no Items tab |
| Q5 | Select all on the five Items tabs (none has one today): add it? | **Yes,** the tri-state "Select all shown" of Select mode, acting on the draft only. It is the bulk tool the request is about, and it is safe because nothing is written before Save. | default (not asked); the owner may change it in the W2 review |
