# Local Database (Dexie / IndexedDB)

The local-mode data source. `index.ts` declares the Dexie schema, `operations.ts` holds every read/write. Components never touch Dexie directly — they go through the Query hooks in `src/hooks/` (see `src/hooks/CLAUDE.md`).

**Files:** `index.ts` (schema + migrations), `operations.ts` (+ `operations.test.ts`, `operations.consumable.test.ts`, `operations.notes.test.ts`, `operations.links.test.ts`, `operations.moveStock.test.ts`), `referenceRows.ts` and `referenceOperations.ts` (+ `operations.reference.test.ts`, v26), `nameProposalRejections.ts` (+ `nameProposalRejections.test.ts`, v27), `migrations.test.ts`, `upgradeV15.test.ts`, `upgradeV16.test.ts`, `upgradeV17.test.ts`, `upgradeV18.test.ts`, `upgradeV19V20.test.ts`, `upgradeV21.test.ts`, `upgradeV22.test.ts`, `upgradeV23.test.ts`, `upgradeV24.test.ts`, `upgradeV25.test.ts`, `upgradeV26.test.ts`, `upgradeV28.test.ts`, `operations.locationTree.test.ts`.

## Schema versioning

One `db.version(n).stores({...})` per migration in `index.ts`. Migrations are **forward-only** and **idempotent within a bump**. Current version: **28**.

Rules:
- **Add a new version; never edit a shipped one.** An upgrade function must be valid on a database built only from committed history.
- **Fresh databases never run per-version upgrade functions** — Dexie opens them straight at the latest version. Anything an upgrade seeds must therefore also be seeded from the `on('populate')` hook. `ensureDefaultLocation` is called from both for exactly this reason.

### v14 — `locations`

Adds `locations` (`id, order, name`) and seeds the default `Location {id: 'local', name: 'My Home', order: 0}` via `ensureDefaultLocation` (which also writes `isDefault: true` since v18). See `src/routes/settings/household/locations/CLAUDE.md` for the entity itself.

### v15 — the `Item` → `Item` + `ItemStock` split

`items` keeps only **global identity** (`id, name, tagIds, vendorIds, wikidataUrl, note`, timestamps). Everything about *stocking* moves to `itemStocks` (`id, itemId, locationId, [itemId+locationId], updatedAt`) — one row per **(item × location)**. Alongside:

- `inventoryLogs` gains a `locationId` index.
- Shopping carts are re-keyed to `${locationId}:${vendorId | 'no-vendor'}`. **Parse with `parseCartId`, never a string prefix** — a vendor id containing `:` would otherwise be misread as a location.

The upgrade function moves each item's stock fields into an `ItemStock` under `'local'`, strips them from the item row, stamps `locationId` on every log, and re-keys the carts.

### v16 — global stock settings

v15 left `ItemStock` conflating two different kinds of thing. **Configuration** — how an item is packaged, measured, expires and is consumed — belongs to the item and does not vary by location. **State** — how much is here, when this one expires — genuinely does. v16 moves the configuration half back onto `Item`:

| Moved to `Item` (configuration) | Stayed on `ItemStock` (state) |
|---|---|
| `packageUnit` · `measurementUnit` · `amountPerPackage` · `targetUnit` · `consumeAmount` · `estimatedDueDays` · `expirationThreshold` · `expirationMode` | `packedQuantity` · `unpackedQuantity` · `targetQuantity` · `refillThreshold` · `dueDate` |

**`targetQuantity` stays per-location deliberately** — it is per-location state. Until v22, `targetQuantity === 0` was also the "inactive here" marker that `isInactive` / `isStockedHere` / `isInactiveHere` (`lib/quantityUtils.ts`) read. Since v22 the per-location `isActive` switch is the marker, and target 0 means "no target" (see v22 below).

No index changes: none of the eight was indexed in v15's store definitions.

**Collapse rule** (an item stocked in three locations has three values per field; one must win):

1. the **default location**'s row, if the item is stocked there;
2. otherwise the **oldest** row by `createdAt`, tie-broken by `id` for determinism. (`updatedAt` was rejected — it also moves on quantity edits, so the winner would be wherever the user last shopped, not where the units were set.);
3. an item with **no rows at all** (an orphan) takes the field defaults (`targetUnit: 'package'`, `consumeAmount: 1`).

Idempotent: a value already on the item is only overwritten by a stock row that still carries that key, so a repeat pass over already-stripped rows is a no-op. The upgrade then deletes the eight from every stock row.

**`on('populate')` needed no change here** — v16 adds no store and seeds nothing — but `upgradeV16.test.ts` asserts fresh-DB/migrated-DB shape parity explicitly rather than assuming it.

`lib/importData.ts` applies the **same** collapse rule to a v15-shaped backup, keyed on whether any stock row still carries a configuration field. See "Cascades" below and the importer's own comments.

### v17 — the `consumeAmount: 0` backfill

Every item whose `consumeAmount` is exactly `0` — or not a finite number — becomes `1`. Nothing else moves, and no store or index changes (`consumeAmount` is not indexed), so v17 restates v16's `.stores()` unchanged, as v7 and v11 do.

**Why:** for roughly 24 hours (`6302ee97`, 2026-08-23 → `9e323fa6`, 2026-08-24) both create paths defaulted a new item's `consumeAmount` to `0`, meaning "unconfigured" — deliberately, so `ItemForm`'s `consumeAmount > 0` validation would flag the item as needing setup. The designer reversed that on 2026-08-24 (a new item must be **valid by nature**) and the default went back to `1`, but the validation stayed. Items created inside that window are therefore stuck on "Must be greater than 0." until edited by hand. This is data repair for a specific, dated regression — not general munging.

`1` is the canonical fallback v16 already uses (its orphan default and its undefined-value backfill are both `1`), and the value both create paths now produce.

**What is deliberately NOT touched:**

- **Fractional values.** `0.5` is a legitimate step size; only *exactly* `0` is the unconfigured marker.
- **Negative values.** Nothing in the app can write one (`numericInputProps` parses through `Number.isFinite`, the form rejects `<= 0`), so guessing at one is out of scope.
- **A future explicit `0`.** `createItem`'s `?? 1` still lets a caller pass a real `0` meaning "no step size" — v17 is a one-time repair of stored rows, not a floor on the field.

Non-finite is covered even though the form cannot produce it; **missing is genuinely reachable** — a restored backup whose item row and whose winning stock row both lack the key keeps it unset (`lib/importData.ts`).

**`on('populate')` needed no change.** v17 adds no store and seeds no row — it only rewrites existing `items`. A database created fresh at v17 has no items at populate time, and every row written afterwards comes from `createItem`, which defaults `consumeAmount ?? 1`. `upgradeV17.test.ts` asserts that fresh-DB state explicitly rather than assuming it.

**Cloud is NOT covered.** The equivalent Postgres rows can carry a `0` from the same window (the resolver's default moved 1 → 0 → 1 alongside local mode) and no Prisma migration backfills them — see the cloud note under **The Item/ItemStock join** below.

### v18 — `Location.isDefault`

Adds a boolean `isDefault` to `locations`, backfilled `isDefault: location.id === DEFAULT_LOCATION_ID`. Nothing else moves, and no store or index changes (`isDefault` is **not** indexed), so v18 restates v17's `.stores()` unchanged, as v7, v11 and v17 do.

**Why a column rather than a derivation.** The default location has to be identifiable in **cloud** too, where its id is a server cuid, not the `'local'` sentinel. `order` cannot stand in for it: `LocationList` disables dragging *of* the default row, but dnd-kit's `disabled` only stops that row being picked up — another row dragged above it still displaces it, so the default's `order` is not stable.

**What the flag replaces.** `deleteLocation`'s guard is now `if (location.isDefault) throw`, not an id comparison, and `LocationList` derives its lock/no-delete affordance from `location.isDefault`. `DEFAULT_LOCATION_ID` survives only as the id the local seed happens to use — nothing branches on it as a *marker* any more. In local mode both spellings are true of the same row, which is why the id-comparison mutation check on `deleteLocation` stays green; the guard's real change is pinned by the **cloud** delete-guard test, where the default's id is a cuid.

**`on('populate')` DID need a change** — this is the v14/v15 trap, not the v16/v17 one. A fresh database never runs the upgrade functions, so the backfill above would never fire for a brand-new user and their seeded default would carry no flag at all: undeletable-by-id would still work, but `deleteLocation`'s new guard and `LocationList`'s badge would both read `undefined`. The seed routes through `ensureDefaultLocation`, which the populate hook calls, so the flag is written **there** — one function serving both paths. `upgradeV18.test.ts` asserts the fresh-DB case explicitly rather than assuming it, and its migration fixture carries **three** locations (the default plus two others) so "flag the default" is distinguishable from "flag everything".

**Restored backups.** A pre-v18 payload carries locations with no `isDefault`. `importData.ts` calls `ensureDefaultLocationRow()` after the location rows land, which seeds the `'local'` row only if it is absent — so a payload containing non-default locations does not arrive flagged, and exactly one row ends up flagged.

### v19 and v20 — one row per item per cart

Households H3b task B.8 (design decision D6). Cloud got `@@unique([cartId, itemId])` in task
B.3; local mode gets the same rule.

| Version | Stores | Upgrade |
|---|---|---|
| 19 | same as 18 | merges rows with the same `(cartId, itemId)`: keeps the **lowest** id (plain string order), sets its `quantity` to the sum, deletes the others. A pair with one row is not touched |
| 20 | `cartItems: 'id, cartId, itemId, &[cartId+itemId]'` | none |

**Why two versions.** Dexie creates a version's new indexes **before** it runs that version's
upgrade. With the merge and the unique index in one version, IndexedDB tries to build the
index over rows that still hold duplicates, the upgrade transaction aborts, and `db.open()`
fails. Measured with fake-indexeddb: moving the index into version 19 makes the open fail with
`AbortError`, and two tests in `upgradeV19V20.test.ts` go red.

**Why the lowest id.** The cloud migration of task B.3 keeps the lowest id too, and both import
paths create a merged pair under its lowest free id. So a backup made before the merge finds
its row under the same id after it, and `skip` sees it as already imported.

**`cartId` and `itemId` keep their own indexes** — reads use `where('cartId')` and
`where('itemId')`.

**`on('populate')` needed no change.** A fresh database opens straight at version 20, with the
index and no rows to merge. `upgradeV19V20.test.ts` checks this: a fresh database is at
version 20, the index is unique, a second row for a pair is refused, and the default location
is still seeded.

**Two writers had to change before the index could land**, because each could create a second
row for a pair:

- `addToCart` (`operations.ts`) runs its read and its write in one `rw` transaction on
  `cartItems`. IndexedDB runs two read-write transactions on one table one after the other, so
  two calls at once give one row with the sum. Without the transaction the second `add` throws
  `ConstraintError` (measured).
- the local import (`importLocalCartItems` in `lib/importData.ts`) merges a backup's rows by
  pair and follows decision P3 of the H3b plan, the same rule as the cloud mutations: `skip`
  and `clear` ADD to a stored pair and skip a whole pair when any of its ids is stored;
  `replace` SETS the pair's amount; no write moves a row. Before task B.8 it used `bulkAdd` and
  `bulkPut`, so `replace` moved a row whose id the backup named under another pair.

### v21 — `Item.consumable`

Consumable items PR 2 (`docs/features/items/2026-11-25-item-consumable-design.md`). Same
stores as 20 (`consumable` is not indexed). The upgrade sets `consumable: true` on every
item whose value is not a boolean; a stored `false` or `true` stays. `createItem` writes
`consumable ?? true`.

**Readers do not rely on the backfill.** `Item.consumable` is optional, and every reader
uses `isConsumable(item)` (`@p1i/types`), which reads a missing or `null` value as `true`.
A backup file from before the field can still bring an item with no value; the local
import writes `isConsumable(raw)` for it (`deserializeItem` in `lib/importData.ts`).

**`on('populate')` needed no change.** A fresh database has no items at populate time.
`upgradeV21.test.ts` checks a version-20 database with three items (no value, `false`,
`true`, so "set where missing" differs from "set everywhere") and a fresh database.
`upgradeV19V20.test.ts` now checks `verno` is at least 20, not exactly 20.

### v22 — `ItemStock.isActive`

The "Active here" switch, PR 2 (`docs/features/items/2026-11-26-item-stock-active-design.md`).
Same stores as 21 (`isActive` is not indexed: no read queries by it). The upgrade sets
`isActive = targetQuantity !== 0` on every stock row whose value is not a boolean, so an
old row keeps the meaning it had; a stored `true` or `false` stays.

**Readers do not rely on the backfill.** `ItemStock.isActive` is optional, and every reader
uses `isStockActive(row)` (`@p1i/types`), which reads a missing or `null` value with the
same old rule. E2E seed helpers write raw IndexedDB rows after Dexie has opened at the
newest version, and a backup file from before the field can bring a row with no value; the
local import writes `isStockActive(raw)` for it (`deserializeItemStock` in
`lib/importData.ts`).

**Every new row is active (owner answer Q1).** `ZERO_STOCK` carries no `isActive` on
purpose, so each writer that creates a row writes `true`:

| Writer | How |
|---|---|
| `upsertItemStock`, create branch | `isActive: fields.isActive ?? true`, so a caller may still say `false`. `createItem` and `updateItem` on a not-yet-stocked item create through it |
| `addItemToLocation` (copy-on-add, and `checkout` through it) | `pickStockFields` copies the source row's `isActive`, so it is set back to `true`: a row copied from an inactive one opens active, with the target and refill copied |
| `consumeRecipesBatch`, create branch | `isActive: true` |

Turning the switch on or off writes no `stockCount` log row: `stockCountChange` compares only
the two quantities.

**`on('populate')` needed no change.** A fresh database has no stock rows at populate time.
`upgradeV22.test.ts` checks a version-21 database with five rows (target 0, 5 and 0.5 with no
value, a stored `true` with target 0 and a stored `false` with target 5, so "derive where
missing" differs from "derive everywhere") and a fresh database. `upgradeV21.test.ts` now
checks `verno` is at least 21, not exactly 21.

### v23 — catalog names in two languages

Catalog names PR 3, task W.2 (`docs/features/items/2026-11-28-catalog-name-i18n-design.md`,
plan `2026-11-29-catalog-name-i18n-plan.md`). Same stores as 22 (the maps are not indexed).
The upgrade gives each row of `items`, `tags`, `tagTypes`, `vendors`, `recipes` and `shelves`
a `names` map, and each item `packageUnitNames` and `measurementUnitNames`. It gives the
same result as the cloud migration `20261130000000_add_catalog_names` for the same rows:

| Step | What |
|---|---|
| the sort | `namesFromLegacyName(name)`: the trimmed name under `tw` when it holds a Han character, else under `en`. A blank name or unit gives `{}`. A unit map `{}` means "no unit" |
| the template fill | `fillMissingName` with the lists of `catalogNameFill()` (`lib/catalogNameFill.ts`): a whole template name (trimmed, case-insensitive) gets the other language. Items, tags, tag types and vendors only; recipes and shelves get no fill |
| units | one call with `unitsTwToEn` (all 44). `fillMissingName` tries both directions with the list it gets, and sets a language only when ONE pair matches, so `piece` (14 TW units) gets no TW name, and `顆` gets `en: 'piece'`. (A second call with `unitsEnToTw` (28) changed nothing and was removed in plan task W.3) |

The old `name`, `packageUnit` and `measurementUnit` fields are not changed: they are mirrors.

**Only when missing.** A row that already has `names` (or a unit map) keeps it, so the
upgrade is idempotent. A stored `names: {}` is kept too; `withNames` reads it as missing.

**Readers do not rely on the backfill.** `withNames` and `withItemNames` (`lib/catalogRows.ts`)
build a missing map from the old field on every read, because E2E seeds and old backups
still write rows with `name` only.

**`on('populate')` needed no change.** A fresh database has no catalog rows at populate
time. `upgradeV23.test.ts` checks a version-22 database whose rows tell a right fill from a
wrong one: "Milk" as a tag, vendor, recipe and shelf name (a template ITEM name, so a wrong
list or a fill on recipes and shelves would add a TW name), a row with `names: { en: 'X' }`
and `name: 'Y'`, units `bottle`, `顆`, `piece`, `''` and none, and a fresh database.

**No import cycle.** `index.ts` imports `lib/catalogNameFill.ts`, which imports
`data/catalogNameFillPairs.ts`, `data/units.ts` and `@/types` only. None of them imports
`db/` or i18n.

**The fill reads a FROZEN copy** (since catalog templates plan PR T1a, 2026-12-11):
`data/catalogNameFillPairs.ts` holds the 132 name pairs of the template of 2026-11-29
(2 tag types, 27 tags, 84 items, 19 stores). Template v2 (`data/template/`) adds rows,
drops 5 of those stores and loads on demand, so the fill no longer reads it. Never edit the
copy: it is the data of a migration that already ran. Since 2026-12-14 the template may
change or remove any row, also a v1 row (catalog templates design 6.3.1); a removed row
still fills, and a test checks it (甜甜圈 Donut). `lib/catalogNameFill.test.ts` checks the printed lists against the migration
`20261130000000_add_catalog_names` byte for byte.

### v24 — descriptions and location notes

Notes plan task 5.1 (`docs/global/notes/2026-12-07-notes-design.md`, sections 5.1a step 5
and 5.4; plan `2026-12-08-notes-plan.md`). The stores of 23, plus one new store:

| Store | Change |
|---|---|
| `locationNotes` (**new**) | `'id, locationId, &[locationId+targetKey]'`; rows `{ id, locationId, targetKey, text, updatedAt: Date }` (the `LocationNote` type in `packages/types/src/notes.ts`). The unique index is the cloud `@@unique([locationId, targetKey])`: one note per place |
| `items` | the upgrade copies `note` to `description` where `description` is missing (an empty note copies as `''`, like the cloud backfill), then deletes `note` on every item |
| `locations`, `vendors`, `recipes`, `shelves`, `tags`, `tagTypes` | rows may have `description?: string`. Not indexed, nothing to fill |

**Idempotent.** An item that already has `description` keeps it, and `note` goes either way.
`upgradeV24.test.ts` seeds four items (note only, empty note, no note, both fields with
different text), so "copy always" and "leave `note`" each fail a test.

**Readers do not rely on the upgrade.** `withItemNames` (`lib/catalogRows.ts`) reads an old
`note` as the description and drops it, because E2E seeds and old backups still write `note`.
The backup import reads `description ?? note` too (`lib/descriptionBackup.ts`).

**`on('populate')` needed no change.** A fresh database has no items, notes or descriptions.

**Descriptions in the local writers** (task 5.2). The update operations of locations, items,
vendors, recipes, shelves, tags and tag types run `description` through `cleanText`
(`withDescriptionUpdate` in `operations.ts`): absent keeps, blank deletes the key, over 1000
code points throws `TextTooLongError`. Items keep an old long text (D5): the length is checked
only when the cleaned text differs from the stored one. `createItem`, `createTag` and
`createShelf` clean a `description` they are given. There is no `note` mirror in Dexie.

**Notes** (task 5.2). `getLocationNotes(locationId)` and `setLocationNote(locationId, target,
text, baseUpdatedAt)`, the local twin of the cloud mutation: one `rw` transaction reads the
stored note and compares its `updatedAt` with `baseUpdatedAt` (`null` = there was no note),
else `NoteChangedError` (`packages/types/src/notes.ts`) and nothing is written; the same text
writes nothing and keeps the time; an empty text deletes the row and returns `null`.
`checkout(cartId, log, { clearNoteUpdatedAt })` deletes the cart note (the location × vendor
note) only when its time still equals the given one.

### v25 — links on items and vendors

Catalog templates plan PR L2, task L2.1 (design
`docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 5.1 to 5.3, step
S2). Same stores as 24 (`links` is not indexed).

| Store | Upgrade |
|---|---|
| `items` | `links: [{ url }]` from `wikidataUrl` (trimmed), or `[]` when there is none or it is blank; the same copy as the cloud migration `20261214000000_add_links` (it copies an `http://` URL too). A row that already has a list keeps it. `wikidataUrl` STAYS: it is the mirror for old bundles and old backups until plan PR L4 |
| `vendors` | `links: []` where missing |

**Readers do not rely on the upgrade.** `withItemNames` (`lib/catalogRows.ts`) reads a row
with no list through `itemLinksOf` (an old `wikidataUrl` becomes a one-link list), and
`getVendors` reads vendors through `withVendorRow` (`[]` for none). E2E seeds and old
backups still write rows with `wikidataUrl` only.

**`on('populate')` needed no change.** A fresh database has no items or vendors, and every
writer of a new row writes `links` (`createItem`, `createVendor`). `upgradeV25.test.ts`
seeds four items (an https URL, a blank URL, no URL, a URL with a list already) and two
vendors, so "copy always" and "copy never" each fail a test (mutations run in PR L2).

**Links in the local writers** (task L2.2, `lib/linkWrites.ts`), the local twin of the
server's `linksForWrite` / `itemLinksForWrite`:

| The write sends | `links` | the item mirror `wikidataUrl` |
|---|---|---|
| no `links` key, or `null` | kept | kept |
| a list | `checkLinks(list, { keepUnknownKinds: true })`; `[]` clears | the first link whose kind (given or read from the host) is `wikidata`; none deletes the key |
| a list with a broken link (`http://`, over 2000, 11 links, a vendor link with no kind) | throws `LinksInvalidError` (`@p1i/types`) with the server's reason; nothing is written | – |
| items only: `wikidataUrl` and no list (an old caller) | `linksWithWikidataUrl` (`@p1i/types`, shared with the server): the stored Wikidata links replaced in place | as sent; blank deletes the key |

ONE difference from the server, on purpose (design 5.1.2, rule 4): a kind this bundle does
not know is KEPT. The forms offer only known kinds, so only a link the person did not touch
can carry one. `createVendor` takes `{ links }` as a third argument. Tests:
`operations.links.test.ts`.

**Cart rows may have `description` and `links`** (cart description plan PR 2). Neither is
indexed, so there is no Dexie version and no upgrade. A row with neither key has none.
`setCartDescription(locationId, vendorId, { description, links })` in `operations.ts` is the
only writer besides a backup import (`importLocalCarts`, `lib/importData.ts`): absent keeps, blank deletes the key, `[]` clears, a missing row is created.
`checkout` uses `update` and `bootstrapCarts` writes only a missing row, so both keep the
fields. Tests: `operations.cartDescription.test.ts`.

### v26 — nutrients and effects

Catalog templates plan PR N2, task N2.1 (design
`docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 10.13). The stores of
25, plus five new ones, the local twins of the five household models (`referenceRows.ts`):

| Store | Keys | One row |
|---|---|---|
| `referenceOverrides` | `id, &[kind+key]` | a household version of one built-in row: only the REPLACED fields in `data`, `hidden` (links only), `baseRev` |
| `nutrients` | `id, parentId, parentKey` | an own nutrient; its parent is a built-in key (`parentKey`) OR an own id (`parentId`) |
| `effects` | `id` | an own effect |
| `nutrientEffects` | `id, nutrientRef, effectRef, &[nutrientRef+effectRef]` | an own link; one per nutrient and effect |
| `itemNutrients` | `id, itemId, nutrientRef, &[itemId+nutrientRef]` | one nutrient of one item, `declined` included |

**The built-in rows are never stored.** They are code in `@p1i/types`
(`packages/types/src/reference/`). Every read merges them with these tables through ONE
pure function, `effectiveReference`, in `getLocalReference()` (`referenceOperations.ts`),
the same function the server's `householdReference` calls.

**A link and an item nutrient name their ends by ref** (`b:<key>` or `h:<id>`), not by a key
column and an id column as the Prisma models do. Dexie has no CHECK constraint, and a ref
cannot hold both. `getLocalReference` turns the refs into the key and id pairs
`effectiveReference` reads.

**No upgrade function** (the stores are new and empty), and **`on('populate')` needed no
change**: it seeds nothing here.

**Nothing copies a built-in row into Dexie** (owner rule, review of PR #627: "The built-in
ones should not be added to user's data until user adds them to user's household"). Checked
2026-12-12: no upgrade, no `on('populate')`, no read and no import writes one. A row lands
in these stores only through a person's own write (a household version, an own row, an item
nutrient) or a backup that holds one. `upgradeV26.test.ts` pins the two easy places to get
wrong: a fresh database has the five stores empty (and no item, tag, tag type or vendor),
and `getLocalReference()` shows every built-in row while it writes none.

`nutrientEffects` has a unique `[nutrientRef+effectRef]` the design table did not list: the
cloud has the same rule (one link per nutrient and effect), and `setNutrientEffect` reads
by it.

**The writers** (`referenceOperations.ts`, task N2.2) are the local twins of the server's
plan PR N1c resolvers, with the same reasons for a refusal (`ReferenceWriteError`,
`lib/referenceWrites.ts`; `TextTooLongError` and `LinksInvalidError` as for every local
write). Each runs in ONE `rw` transaction; the checks that read nothing run before it, the
checks that read inside it, before the first write.

| Writer | Rule (the server's) |
|---|---|
| `setReferenceOverride(kind, key, fields)` | the WHOLE version each call, through `referenceOverrideForLocalWrite` (the twin of `referenceOverrideForWrite`): a field equal to the built-in value is not stored. A new version gets `baseRev` = the built-in rev; an edit keeps its `baseRev` |
| `keepReferenceOverride`, `restoreReference` | `baseRev` = the built-in rev now; delete the version. Both answer `false` when there is none |
| `createNutrient`, `updateNutrient`, `deleteNutrient(id, deleteChildren)` | a name is required; a parent cycle is `PARENT_CYCLE`; a delete orphans the own children (or deletes them) and deletes the item links and own links of every deleted row |
| `createEffect`, `updateEffect`, `deleteEffect` | a delete deletes the effect's own links |
| `setNutrientEffect`, `removeNutrientEffect` | one link per pair: a second call replaces the first (a field it leaves out keeps the stored value); two built-in ends the app links already are `BUILT_IN_LINK_EXISTS` |
| `setItemNutrients(itemId, list)` | replaces the item's whole list; at most 100; a repeat, a bad unit (g, mg, µg), basis (100g, 100mL) or amount (< 0) is refused |
| `convertTagsToNutrients(rows)` | design 10.8: `convert`, `own`, `keep`, `delete`, "Keep my name" as a household version with only the names; an item that has the nutrient keeps its row (a `declined` one too); the tag's children become top-level; a tag deleted in the meantime is skipped |

Not here: `mergeNutrients` and `mergeTags` (not in plan PR N2).

**Reads.** `getItemNutrients(itemId)` sorts by `nutrientRef`: the index alone orders by the
random row id, so a test that read a list in insertion order was flaky (measured during
PR N2). The server keeps no order either.

**The good direction of an effect (server PR #708, web PR N5).** An own effect row may have
`goodDirection` (`'lowers'`, `'raises'` or `null`), and a household version of a built-in
effect may have `data.goodDirection`. Neither is indexed, so there is **no Dexie version and
no upgrade**, the same as the cart `description` above: a row stored before it has no key and
reads as `null` (an own row) or as the built-in value (a version). `updateEffect`: absent
keeps, `null` removes. A version stores it only when it differs from the built-in value.
Tests: `operations.reference.test.ts`, *the good direction of an effect (local)*.

**Cascades.** `deleteItem` deletes the item's `itemNutrients` (pinned in
`operations.reference.test.ts`, *the item cascade*). A tag delete does not touch nutrients.

### v27 — rejected template name proposals

Catalog templates plan PR M2b (design
`docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 9.6, owner decision 3
of 2026-12-13). The stores of 26, plus one new store, the local twin of the cloud
`NameProposalRejection`:

| Store | Keys | One row |
|---|---|---|
| `nameProposalRejections` | `id, targetId, &[kind+targetId+field+lang+text]` | `{ id, kind, targetId, field, lang, text, rejectedAt: Date }` (`NameProposalRejectionRow` in `index.ts`). `kind` is the server's `CatalogKind` of the six catalog models; a unit is a `field` of its item. `text` is trimmed. No person: local mode has one |

The unique key is the cloud's: the same text is rejected once. **No upgrade function** (the
store is new and empty) and **`on('populate')` needed no change**.

**The writers** (`nameProposalRejections.ts`): `rejectNameProposalsLocal(proposals)` (one `rw`
transaction; skips what the server refuses: a unit field on a non-item, an unknown
language, a blank or multi-line text, and a row that is gone; a stored text is not counted),
`restoreNameProposalsLocal(ids)` (deletes; answers how many) and
`deleteNameProposalRejectionsOf(kind, id)` (the cascade). The hooks are
`hooks/useNameProposalRejections.ts`. Backups: `lib/nameProposalRejectionBackup.ts`.

**Cascades.** `deleteItem`, `deleteTag`, `deleteTagType` (through `deleteTag` for its tags,
then its own), `deleteVendor`, `deleteRecipe`, `deleteShelf` and the tag delete of the local
`convertTagsToNutrients` delete the row's rejections. The transactions of `deleteVendor`,
`deleteRecipe`, `deleteShelf` and the conversion list `nameProposalRejections`. Pinned in
`nameProposalRejections.test.ts` (each with a rejection of ANOTHER row that must stay).

### v28 — sub-locations: the `parentId` index

Sub-locations plan PR W1a (`docs/features/locations/2026-12-25-sub-locations-design.md`, 2.2).
The stores of 27, with `locations: 'id, order, name, parentId'`. A location may have
`parentId` (its parent) and the warning switches `warnExpiring`, `warnNotChecked`,
`notCheckedDays`, `warnLowStock` (W3 builds their UI). None but `parentId` is indexed. Local
mode stores no `topLocationId`: it has no role checks.

**No upgrade function, and `on('populate')` needed no change:** a row with no `parentId` is a
top location and a missing switch is off, so there is nothing to write; the seeded "My Home" is
a top location. `upgradeV28.test.ts`: three v27 rows read back unchanged, and a fresh database
finds a child with `where('parentId')` (it goes red when the index is dropped).

**The tree writers** (`operations.ts`), each ONE `rw` transaction, with the rules of
`canMoveTo` / `canAddInside` (`@p1i/types`, the server's functions) and the depth setting
`readLocalLocationDepth()` (`lib/locationDepth.ts`, `localStorage['location-depth']`, 1 to 8,
default 4). A refusal is `LocationTreeError` with `reason` `LOCATION_CYCLE`,
`LOCATION_TREE_TOO_DEEP`, `DEFAULT_LOCATION_STAYS_TOP` or `LOCATION_NOT_FOUND`:

| Writer | Rule |
|---|---|
| `createLocation(name, { parentId })` | a parent that exists and is not too deep. A top location has no `parentId` key |
| `moveLocation(id, parentId \| null)` | the location and everything inside it; the moved row goes last (highest `order`). "My Home" may hold sub-locations but never moves inside another (N11) |
| `deleteLocation(id, { withSubLocations })` | default: the children move up one level (into the deleted row's parent, or to the top). With `withSubLocations` the whole subtree goes. The cascade (stock, logs, carts, cart items, notes) runs for EACH deleted id. "My Home" still cannot be deleted |
| `updateLocation` | drops `parentId` and `topLocationId`: only the writers above write the tree |
| the backup import (`lib/importData.ts`) | `planLocalLocationImport` (`lib/locationImportTree.ts`), checked BEFORE the first write (`clear` deletes first): parents first, a stored row keeps its parent, a missing parent makes a top row, a loop or a tree deeper than the setting refuses the file (N12) |

### Catalog names: reads and writes (catalog names PR 3, tasks W.1 and W.3)

**Every read of the 6 catalog models goes through `withNames`** (or `withItemNames` for
items, which also fills the two unit maps), in `lib/catalogRows.ts`. The 12 `get*` and list
reads in `operations.ts` call it, and so do the import's existing-data read and the local
export. A row with no `names`, or with a map that holds no name (`{}`, only unknown
languages), gets `namesFromLegacyName(name)`. A unit map `{}` is kept: it means "no unit".
`names` is still OPTIONAL in the types (`packages/types/src/index.ts`). The plan made it
required in PR 4; PR 4 left it optional, because every display helper reads
`namesOrLegacy(row.names, row.name)` and many test fixtures have `name` only.

**Every write of the 6 models goes through `lib/catalogNameWrites.ts`**, the local twin of
the server's `apps/server/src/lib/catalogNames.ts`. The 6 creates call `namesForCreate`; the
6 updates call `withNameUpdate`, which calls `namesForWrite` and, for items, `unitForWrite`.
`updateItem` and `applyUnitSwitchBatch` both reach it through `writeItemUpdate`. A create
takes `{ names }` (the web's create paths, since catalog names PR 5) or `{ name }` alone
(imports and tests) (`NameInput`); `createVendor` also takes a plain string. The 6 creates and `setItemRecipesBatch` return rows with their maps.

**The local mirror rule.** The old `name`, `packageUnit` and `measurementUnit` are mirrors.
Since catalog names PR 4 no screen of this bundle reads them (`useDisplayName`,
`useUnitName`), but an old bundle and an old backup reader still do. So the mirror must be
the value such a screen should show:

| The write sends | The map | The mirror |
|---|---|---|
| only `name` (not blank) | `namesWithLegacyName(stored map, name)`: the other language stays | the trimmed name that was SENT |
| a blank `name` | the stored map | `mirrorName(map)` |
| `names` (and maybe `name`) | `normaliseNames(names)`; an empty map throws `Error('A name needs at least one non-empty value.')` | `mirrorWithMap`: the sent `name` when it is one of the map's names, else `mirrorName(map)` (EN first) |
| only a unit (not blank) | `namesWithLegacyName(stored unit map, unit)` | the trimmed unit that was SENT |
| a unit key set to `undefined`, `null` or blank | `{}` | the key is left out; Dexie deletes a key set to `undefined` |
| a unit map | `normaliseNames(map)`; `{}` is allowed and means "no unit" | `mirrorWithMap`, as for names; no mirror key for `{}` |

Two rows differ from the server on purpose:

- **`mirrorWithMap`** (onboarding, task W.5). The server ignores `name` when `names` is sent.
  Locally a write with a map AND the old field keeps the old field as the mirror when it is
  one of the map's names. Onboarding sends both template languages and the name in the
  onboarding language, so a TW user sees 牛奶, not Milk.
- **"Only `name`" on a row with no stored map** reads `namesOrLegacy(names, name)`, not `{}`:
  an E2E seed has no map, and its old name must stay in the other language.

Without the "SENT" rows a TW user's save of 牛奶 on `{ en: 'Milk', tw: '牛奶' }` would show
"Milk" (`docs/features/items/2026-11-30-bug-name-mirror-turns-english.md`, the same fix as
the server's `bebb9602`). `catalogNameWrites.test.ts` uses `toStrictEqual`, because `toEqual`
cannot tell "mirror key set to `undefined`" (Dexie deletes the stored key) from "no mirror
key" (Dexie keeps the old value).

**Dexie v23 and these writers must ship in the same release.** v23 runs once per database. A
row written by the old writers after v23 ran would have no map, and only `withNames` would
cover it.

**The hooks never pass a stored map to these writers.** They drop the maps from `updates`
(`withoutNameMaps`) and pass only a map the caller gave in `newNames`. See
`src/hooks/CLAUDE.md`, *Catalog names*.

## The Item/ItemStock join

An item is **"stocked at" a location iff an `ItemStock` row exists for the pair.** Reads join the two: `useItems`/`useItem` return a `PantryItem` (global `Item` + the active location's stock) via `joinItemStock` / `stripStockFields`, both exported from `operations.ts` so the Stock-tab pager re-joins against a different location with the same implementation.

`PantryItem = Item & StockFields & { stockId?, locationId? }` — unchanged by v16. A read site says `item.packageUnit` or `item.packedQuantity` without caring which half it came from; only the writes have to route. `StockConfigFields` (in `packages/types`) names the global half for helpers that need both (`quantityUtils`, `expiration`).

**Writes route by field.** `updateItem(id, updates, locationId)` sends the six state fields (the five in the v16 table plus `isActive`, since v22) to `locationId`'s `ItemStock` and everything else — identity *and* configuration — to the `Item`, where it applies to every location at once. `addItemToLocation`'s copy-on-add therefore inherits only `targetQuantity`, `refillThreshold` and `dueDate`: there is no configuration left on a row to copy. It does NOT inherit `isActive`: the new row is always active (v22).

`getStockedItems(locationId)` filters on `ItemStock` (the pantry's data source); `getAllItems()` does not (the Add combobox catalog). That difference is what makes an **orphan** — an item with no stock rows left — invisible in the pantry but still re-addable.

**Cloud has `Location` and `ItemStock` too** (cloud-locations PR 1 shipped the Prisma models and the GraphQL surface; PR 2 moved the web client onto them). The cloud path reads `PantryData($locationId)` and runs the result through the **same** `joinItemStock` / `stripStockFields` this file's local path calls — they live in `lib/itemStock.ts` for exactly that reason, with `operations.ts` re-exporting them so no local call site changed. A cloud item unstocked in the active location therefore arrives with `stockId: undefined` and zeroed quantities, exactly as a local one does.

**That divergence is now closed.** Cloud locations PR 5 dropped the five state columns from the cloud `Item` — from the Prisma model, from the `Item` GraphQL type, and from `CreateItemInput`, `UpdateItemInput` and `ItemInput`. The PR-2 server dual-write (`lib/stockDualWrite.ts`) is deleted with them, so cloud and local now agree: configuration on `Item`, per-location state on `ItemStock`, and nothing to strip off a cloud `Item`. The price was the one thing PRs 1 to 4b all avoided — **a browser on a pre-PR-5 bundle gets a blank pantry until it reloads**, because its `GetItems` and `PantryData` documents still select five fields that no longer exist and GraphQL validation rejects the whole operation. See `docs/global/backend/2026-10-05-deploy-runbook-item-column-drop.md`. `joinItemStock` and `stripStockFields` both **stay** — they operate on a `PantryItem`, which still carries the five joined from `ItemStock`, and local mode uses them throughout. Cloud **carts and inventory logs became location-scoped in PR 3a and PR 3b** — `Cart.locationId`, `InventoryLog.locationId`, and `Cart.id` re-keyed to `${locationId}:${vendorId | 'no-vendor'}` — so the `isCloud` bypasses shopping and cooking used to carry are gone too. v16 had already narrowed the configuration half — the cloud `Item` carried all eight configuration fields before this — so PR 2 closed what was left on the state half.

**v17 has no cloud counterpart yet.** `createItem` in `apps/server/src/resolvers/item.resolver.ts` moved `1 → 0 → 1` on the same two commits as local mode, and it always sends an explicit value, so Prisma's `consumeAmount Float @default(1)` never applied — cloud rows created in that window hold a real `0`. Repairing them needs a Prisma data migration (`UPDATE "Item" SET "consumeAmount" = 1 WHERE "consumeAmount" = 0`); it is deliberately not written here, and is the designer's call because it would also overwrite any intentional `0` a client sent.

## Cascades

- `deleteItem(id)` — removes the item everywhere: its stock rows, logs, cart entries, recipe references, (since v26) its `itemNutrients`, and (since v27) its rejected template name proposals. The tag, tag type, vendor, recipe and shelf deletes remove their rejections too (see *v27*).
- `deleteLocation(id, { withSubLocations })` — refuses the default location, moves the sub-locations up one level (or, with `withSubLocations`, deletes them too, since v28), then removes the `itemStocks`, `inventoryLogs`, carts and cart items of every deleted location. Global `Item`s survive.
- `removeItemFromLocation(itemId, locationId)` — the narrow one: that pair's `ItemStock`, that location's logs for the item, and its entries in that location's carts. The cart rows themselves, the other locations, and the global `Item` all survive.
- **The note cascades (notes plan task 5.2, trap T9: Dexie has no foreign keys).** `deleteLocation` also deletes that location's `locationNotes`. `deleteVendor`, `deleteShelf` and `deleteRecipe` delete the notes that name the row (`vendor:<id>`, `shelf:<id>`, `recipe:<id>`) at every location, and nothing else (`deleteNotesOfTarget`). `removeItemFromLocation` and `abandonCart` keep notes (design 5.3).

`deleteItem` and `removeItemFromLocation` run as sequential awaits, not one Dexie transaction. Since notes plan PR 5 (review fix, T9) `deleteLocation`, `deleteVendor`, `deleteShelf` and `deleteRecipe` run in ONE `rw` transaction each, so the notes and the row go together. `operations.notes.test.ts` pins it for vendors and shelves: a row delete that fails keeps the notes.

## Transactional batches

Eighteen operations wrap their writes in a single `db.transaction('rw', …)`: sixteen in `operations.ts` and two in `lib/importData.ts` (counted 2026-12-09 with `git grep -n '\.transaction(' -- apps/web/src ':!*.test.*'`; count again rather than quote this). The five described in the list below, plus:

| Operation | Tables | Since |
|---|---|---|
| `addToCart` | `cartItems` | households H3b task B.8; see v19 and v20 above |
| `importLocalCartItems` (`lib/importData.ts`) | `cartItems` | households H3b task B.8 |
| `createRecipe` | `items`, `recipes` | 2026-11-26; see *Only consumable items in a recipe* below |
| `updateRecipe` | `items`, `recipes` | 2026-11-26; the same section |
| `removeNonConsumableRecipeLinks` | `items`, `recipes` | 2026-11-26; the same section (the import's last step) |
| `setLocationNote` | `locationNotes` | notes plan task 5.2: read, compare `baseUpdatedAt`, write |
| `deleteLocation`, `deleteVendor`, `deleteShelf`, `deleteRecipe` | the row's table, `locationNotes`, and the other tables each one cascades into | notes plan PR 5 review fix (T9): the notes and the row go together |
| `checkout`'s note clear | `locationNotes` | notes plan task 5.2: read the cart note, delete it only when its time matches. The stock and cart writes before it are NOT in this transaction |
| `importLocalNotes` (`lib/importData.ts`) | `locationNotes`, `locations`, `vendors`, `shelves`, `recipes` | notes plan task 5.4: the import's last step |
| the nutrient writers in `referenceOperations.ts` (see *v26*) and `importLocalNutrientData` (`lib/nutrientBackup.ts`) | the five v26 stores, plus `items` (read) and, for the conversion, `tags` | catalog templates plan PR N2 |

All of them must declare **every** table they touch (touching an undeclared one throws at runtime, not compile time) and none may `await` a non-Dexie promise inside the body — a Dexie transaction is zone-scoped, and awaiting a foreign promise can detach the zone so later writes commit *outside* the transaction. **This does not force a caller to compute everything up front**: a plain Dexie read (`db.items.get`, `db.recipes.get`, …) is itself a Dexie promise, so it stays inside the zone and is safe to await mid-transaction — the hazard is specifically a *non*-Dexie await (a network call, a timer, another library's promise), and only `applyShelfFilterPicksBatch` and `setItemRecipesBatch` below actually need the distinction; `consumeRecipesBatch` and `applyUnitSwitchBatch` do compute their rows first, but that is a property of what they happen to need, not a rule the transaction imposes.

- **`consumeRecipesBatch`** — cooking's "done": quantities, logs and `lastCookedAt` over `items`, `itemStocks`, `inventoryLogs`, `recipes`. Callers compute the finished rows first and hand them over.
- **`applyUnitSwitchBatch`** — the Info tab's unit switch over `items`, `itemStocks`, `recipes`: the `Item`'s configuration, one `ItemStock` per location whose tracked quantities the switch moves, and one recipe per `defaultAmount` expressed in the old unit. As separate writes a failure partway left the item on the **new** unit while some locations and recipes still held **old**-unit numbers — mixed units, silently. It shares `updateItem`'s field routing via the internal `writeItemUpdate` rather than re-deriving the rule. Callers compute the finished rows first and hand them over.
- **`updateItem`** (since 2026-11-25, inventory log layout) — the write behind the Stock tab Save and Quick update, over `items`, `itemStocks`, `inventoryLogs`, and `recipes` since 2026-11-26: an update with `consumable: false` removes the item from every recipe in the same transaction (see *Only consumable items in a recipe* below). It reads the stock row before and after `writeItemUpdate`, and when the on-hand total changed (`stockCountChange` from `@p1i/types`, the same rule as the server's `upsertItemStock`) it adds ONE `stockCount` log row: `delta` and `quantity` in packs, no `note`, no `logParams`. Both totals use the item's `amountPerPackage` AFTER the write. The log is here, NOT in `upsertItemStock` or `writeItemUpdate`: `checkout`, `createItem`, `addItemToLocation` and `applyUnitSwitchBatch` write stock through those too, and none of them is a stock count. A failing log write rolls the stock write back (pinned in `operations.test.ts`, *stock count log rows*). `getLastPurchaseDate` counts a `stockCount` row with `delta > 0` like any other row that added stock (since 2026-11-26, reversing option A; `docs/features/items/2026-11-26-expiry-from-last-restock-design.md`).
- **`applyShelfFilterPicksBatch`** (PR D, unified item search; `itemStocks` since shelf consumable PR B task B.3) — a filter shelf's per-axis picks over `items`, `itemStocks`, `recipes`: unions the picked tag/vendor ids onto the item and, when a recipe axis was picked, appends `{ itemId, defaultAmount: consumeAmount || 1 }` to that recipe's `items`. Unlike `consumeRecipesBatch` and `applyUnitSwitchBatch`, it deliberately does **NOT** take finished rows from the caller — it re-reads `db.items.get(itemId)` and (when a recipe pick is present) `db.recipes.get(recipeId)` *inside* the transaction and unions against those fresh rows, so a stale React render closure that captured the item/recipe before some other write landed cannot double-append an id. Both reads are ordinary Dexie promises, so this does not violate the zone-detachment hazard above — it is a deliberate departure from the other two operations' *habit*, not their *rule*. Since shelf consumable task B.3 (`docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`, C10, C25–C27) it also takes `consumable` and `stockConversions`. In the server's order: the flag goes into the same `writeItemUpdate` call as the tag and vendor ids; then `writeStockConversions` (the loop shared with `applyUnitSwitchBatch`, finished rows from the caller); then, when the flag is `false`, `removeItemFromRecipes`; then the recipe pick, whose check reads `input.consumable ?? isConsumable(item)`. Conversions without `consumable: false` throw BEFORE the transaction, so nothing is read or written (C27). A refused recipe pick rolls back the flag and the stock rows too (pinned in `operations.consumable.test.ts`, *shelf picks with the Consumable flag*).
- **`bulkUpdateItemsBatch`** (bulk edit items, PR B task B.1; `docs/features/items/2026-12-05-bulk-edit-items-design.md`, sections 6 and 8) — the local twin of the server's `bulkUpdateItems`, over `items`, `itemStocks`, `inventoryLogs` (since bulk edit polish PR C), `recipes`: the same settings for every picked item (through `writeItemUpdate`, so the package unit map gets its mirror), the per-item overrides of Consumable off, the `stock` state at ONE location, the conversion rows, the recipe lists, then the recipe links of the picked items when Consumable goes off. It follows the server's rules and order: every check runs inside the transaction BEFORE the first write, and any throw rolls everything back. `stock` writes only rows that exist (`NotStockedHereError`, `lib/bulkUpdateErrors.ts`); a conversion needs `settings.consumable: false` and an existing row; a conversion at the `stock` location takes the `stock` keys (both setting one field is refused); Target, Refill or a consume amount need `sameTrackingUnit` (`UnitsDifferError`); an item that ends not consumable gets whole numbers only; no list may attach a non-consumable item. `null` clears `estimatedDueDays` and `expirationThreshold` (Dexie deletes a key set to `undefined`). **Since bulk edit polish PR C** (`docs/features/items/2026-12-05-bulk-edit-polish-design.md`, section 5, BP20) `stock` also takes `packedQuantity` and `unpackedQuantity`: amounts with any stock conversion are refused ("Amounts cannot be sent with stock conversions."), Unpacked needs `sameTrackingUnit` (`UnitsDifferError`), and an item that ends not consumable takes whole packs only and no opened stock. An amount write reads each row before and after the write and adds ONE `stockCount` log row for each item whose on-hand total changed (`stockCountChange`, with `amountPerPackage` read after the settings write), the same rule as `updateItem`. A write of Target, Refill, Active here or settings only writes no log row. A later failure (a recipe write) rolls the logs back too. The rollback, the missing-row refusal and the location scope are pinned in `operations.test.ts`, *bulkUpdateItemsBatch*.
- **`setItemRecipesBatch`** (item relations Save, PR B task B.1; `docs/features/items/2026-11-27-item-relations-save-design.md`, *Local mode*) — the item Recipes tab's Save over `items`, `recipes`: makes a list of recipe ids the exact set of recipes that hold the item. The local twin of the server's `setItemRecipes`, with the same answers: a new link gets `consumeAmount > 0 ? consumeAmount : 1`, an existing link keeps its amount, a missing item or recipe throws, an ADD of a non-consumable item throws `NotConsumableError` (a remove only is allowed), and nothing to change writes nothing and returns `[]`. It returns the recipes it changed. Like `applyShelfFilterPicksBatch` it reads the item and the recipes INSIDE the transaction. A failed write rolls back the earlier ones (pinned in `operations.test.ts`, *setItemRecipesBatch*).

## Only consumable items in a recipe

Owner decision 2026-11-26, the same rules as the server (`apps/server/src/lib/consumable.ts`):
`createRecipe`, `updateRecipe`, `applyShelfFilterPicksBatch`, `setItemRecipesBatch` and the recipe lists of
`applyUnitSwitchBatch` refuse a NEW link to a non-consumable item with `NotConsumableError`
(`lib/recipeConsumables.ts`), and `consumeRecipesBatch` refuses one; nothing is written. A link
the recipe already holds is not refused. `updateItem`, `applyUnitSwitchBatch` and `applyShelfFilterPicksBatch` that set
`consumable: false` remove the item from every recipe in the same transaction (after the
recipe updates, so a list that still names it cannot bring it back). `importLocalData` ends
every strategy with `removeNonConsumableRecipeLinks()`, so a backup's link to a non-consumable
item is dropped, not refused. `createRecipe` and `updateRecipe` became `rw` transactions over
`items` and `recipes` for the check. Tests: `operations.consumable.test.ts`.

**Move stock (local, since 2026-12-29).** `moveStock` runs the server's checks
(`checkMoveInput`, the base `updatedAt` of both rows, `NOT_ENOUGH_STOCK`) and its writes in
ONE `rw` transaction over `items`, `itemStocks`, `inventoryLogs` and `locations`; a refusal is
`MoveStockError` (`lib/moveStock.ts`). It writes two `move` logs and sets `lastCheckedAt` on
both rows. `getLastPurchaseDate` reads `newestPurchaseDate` (`@p1i/types`), so a move's
`purchasedAt` counts as in cloud. Tests: `operations.moveStock.test.ts`.

**`lastCheckedAt` (local, since sub-locations plan PR W3).** Local stock writes set it with the
cloud rule M1: a count sets it (an amount save, the bulk amount write, checkout, a cook, a move,
`markStockCheckedLocal`), a conversion, a target or a copy-on-add does not. `upsertItemStock`
does not decide: the caller passes `{ checkedAt }`. Every writer and its rule is listed in
`lastCheckedWriters.guard.test.ts`; a new stock write fails it until it is listed. Not
indexed, so no Dexie version. Tests: `operations.test.ts`, *lastCheckedAt, local*.

> Details of the location-scoped behaviour live with their features: `src/routes/settings/household/locations/CLAUDE.md` (locations, delete cascade, orphans), `src/routes/items/CLAUDE.md` (the Stock pager and what removal destroys), `src/routes/CLAUDE.md` (active-location scoping).
