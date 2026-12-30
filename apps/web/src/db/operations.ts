// Every read of the 6 catalog models maps its rows through these, so a row
// with no names map (written before Dexie v23, or an E2E seed) is read with a
// map built from its old `name`. See lib/catalogRows.ts.
//
// Every WRITE of the 6 models goes through lib/catalogNameWrites.ts, so the
// `names` map and its mirror `name` (and an item's unit maps and their
// mirrors `packageUnit` / `measurementUnit`) are written together.

import {
  BulkLimitError,
  MAX_BULK_CONVERSIONS,
  MAX_BULK_ITEMS,
  MAX_BULK_LINK_IDS,
  MAX_BULK_RECIPES,
  NotStockedHereError,
  UnitsDifferError,
} from '@/lib/bulkUpdateErrors'
import {
  type NameInput,
  namesForCreate,
  namesForWrite,
  UNIT_FIELDS,
  unitForWrite,
} from '@/lib/catalogNameWrites'
import { withItemNames, withNames, withVendorRow } from '@/lib/catalogRows'
import {
  joinItemStock,
  pickStockFields,
  STOCK_FIELD_KEYS,
  ZERO_STOCK,
} from '@/lib/itemStock'
import type { Language } from '@/lib/language'
import {
  itemLinksForCreate,
  linksForLocalWrite,
  withLinksUpdate,
} from '@/lib/linkWrites'
import { readLocalLocationDepth } from '@/lib/locationDepth'
import { hasWarningSwitch, locationSwitchesOf } from '@/lib/locationWarnings'
import { MOVE_REASONS, MoveStockError } from '@/lib/moveStock'
import { getPackedTotal } from '@/lib/quantityUtils'
import { NotConsumableError } from '@/lib/recipeConsumables'
import type {
  CartItem,
  ExpirationMode,
  InventoryLog,
  Item,
  ItemStock,
  LinkInputLike,
  LocalizedNames,
  Location,
  LocationNote,
  LocationTreeProblem,
  MoveDateChoice,
  MoveInLogParams,
  MoveOutLogParams,
  NoteTarget,
  PantryItem,
  Recipe,
  RecipeItem,
  Shelf,
  ShoppingCart,
  StockFields,
  Tag,
  TagType,
  Vendor,
} from '@/types'
import {
  canAddInside,
  canMoveTo,
  cartIdFor,
  cleanText,
  DEFAULT_LOCATION_ID,
  inferExpirationMode,
  isConsumable,
  isValidNotCheckedDays,
  type LocationWarningCounts,
  locationWarningCounts,
  MOVE_LOG_KEY,
  movedStockDate,
  NoteChangedError,
  newestPurchaseDate,
  normalizeText,
  noteTargetKey,
  noteTargetOfCart,
  parseCartId,
  STOCK_COUNT_LOG_KEY,
  type StockWarningFlags,
  sameTrackingUnit,
  setItemsProblem,
  stockCountChange,
  stockWarningFlags,
  subtreeIds,
  TagColor,
  topOf,
} from '@/types'
import { db } from './index'
import { deleteNameProposalRejectionsOf } from './nameProposalRejections'

// ── Only consumable items can be in a recipe (owner decision 2026-11-26) ──
//
// The same rule as the server (`apps/server/src/lib/consumable.ts`):
//
// | Write | A non-consumable item |
// |---|---|
// | `createRecipe`, `updateRecipe`, `applyShelfFilterPicksBatch`, the recipe lists of `applyUnitSwitchBatch` | refused with `NotConsumableError`, nothing written |
// | `setItemRecipesBatch` | an ADD is refused the same way; a remove is allowed |
// | `consumeRecipesBatch` | refused the same way |
// | import (`importLocalData`) | its recipe links are dropped (`removeNonConsumableRecipeLinks`) |
// | `updateItem`, `applyUnitSwitchBatch`, `applyShelfFilterPicksBatch` turning an item off | its recipe links are deleted, in the same transaction |
//
// A NEW link is refused. A link the recipe already holds (made before this
// rule) is not, so such a recipe can still be edited.
//
// Every helper here awaits only Dexie promises, so it is safe inside a
// transaction that names `db.items` and `db.recipes`.

/** The ids among `itemIds` whose item is not consumable. A missing item is not listed. */
async function nonConsumableIdsIn(
  itemIds: readonly string[],
): Promise<Set<string>> {
  if (itemIds.length === 0) return new Set()
  const unique = [...new Set(itemIds)]
  const items = await db.items.bulkGet(unique)
  return new Set(
    items
      .filter((item): item is Item => !!item && !isConsumable(item))
      .map((item) => item.id),
  )
}

/** Throw when `items` attaches a non-consumable item that `linked` does not already hold. */
function refuseAttached(
  items: readonly RecipeItem[],
  blocked: ReadonlySet<string>,
  linked: ReadonlySet<string>,
): void {
  const attached = items
    .map((ri) => ri.itemId)
    .filter((id) => blocked.has(id) && !linked.has(id))
  if (attached.length > 0) throw new NotConsumableError(attached)
}

/** Remove `itemId` from every recipe that holds it. */
async function removeItemFromRecipes(itemId: string, now: Date): Promise<void> {
  const recipes = await db.recipes
    .filter((recipe) => recipe.items.some((ri) => ri.itemId === itemId))
    .toArray()
  for (const recipe of recipes) {
    await db.recipes.update(recipe.id, {
      items: recipe.items.filter((ri) => ri.itemId !== itemId),
      updatedAt: now,
    })
  }
}

/**
 * Remove every non-consumable item from every recipe. The import's last
 * step: a backup can name a non-consumable item in a recipe, and an import
 * SKIPS such a link rather than refusing the file (the server does the same).
 * Exported for that and for its test.
 */
export async function removeNonConsumableRecipeLinks(): Promise<void> {
  await db.transaction('rw', [db.items, db.recipes], async () => {
    const recipes = await db.recipes.toArray()
    const blocked = await nonConsumableIdsIn(
      recipes.flatMap((r) => r.items.map((ri) => ri.itemId)),
    )
    if (blocked.size === 0) return
    const now = new Date()
    for (const recipe of recipes) {
      if (!recipe.items.some((ri) => blocked.has(ri.itemId))) continue
      await db.recipes.update(recipe.id, {
        items: recipe.items.filter((ri) => !blocked.has(ri.itemId)),
        updatedAt: now,
      })
    }
  })
}

// ── ItemStock helpers ──────────────────────────────────────────────────────
//
// Per-location stock STATE lives on an ItemStock row; stock CONFIGURATION
// (units, packaging, expiration mode, consume amount) is global and lives on
// the Item since v16. Components consume a joined `PantryItem`
// (Item + active-location stock); operations expose both the raw ItemStock CRUD
// and the joined reads.
//
// The join itself is mode-neutral and lives in `@/lib/itemStock`; it is
// re-exported here so local call sites keep importing it from `@/db/operations`.
export { joinItemStock, stripStockFields } from '@/lib/itemStock'

export async function getItemStock(
  itemId: string,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<ItemStock | undefined> {
  return db.itemStocks
    .where('[itemId+locationId]')
    .equals([itemId, locationId])
    .first()
}

export async function getItemStocks(itemId: string): Promise<ItemStock[]> {
  return db.itemStocks.where('itemId').equals(itemId).toArray()
}

// Every location's row of several items, in one read (the bulk edit dialog,
// design 2026-12-05 bulk edit items, B13).
export async function getItemStocksForItems(
  itemIds: readonly string[],
): Promise<ItemStock[]> {
  if (itemIds.length === 0) return []
  return db.itemStocks
    .where('itemId')
    .anyOf([...itemIds])
    .toArray()
}

export async function getItemStocksByLocation(
  locationId: string,
): Promise<ItemStock[]> {
  return db.itemStocks.where('locationId').equals(locationId).toArray()
}

// Insert or update the ItemStock for (itemId, locationId), merging stock fields.
//
// `checkedAt` sets `lastCheckedAt` (sub-locations plan PR W3, task W3.1; the
// cloud rule M1: a count sets it, a conversion or a target does not). This
// function does not decide: each caller passes it, or not.
// `db/lastCheckedWriters.guard.test.ts` lists every caller and every other
// stock write with its rule.
export async function upsertItemStock(
  itemId: string,
  locationId: string,
  fields: Partial<StockFields>,
  options: { checkedAt?: Date } = {},
): Promise<ItemStock> {
  const now = new Date()
  const checked = options.checkedAt ? { lastCheckedAt: options.checkedAt } : {}
  const existing = await getItemStock(itemId, locationId)
  if (existing) {
    const updated: ItemStock = {
      ...existing,
      ...fields,
      ...checked,
      updatedAt: now,
    }
    await db.itemStocks.put(updated)
    return updated
  }
  const stock: ItemStock = {
    ...ZERO_STOCK,
    ...fields,
    // A new row is active unless the caller says otherwise (owner answer Q1),
    // also with target 0. `ZERO_STOCK` carries no `isActive`, so without this
    // a target-0 row would read as inactive through `isStockActive`'s
    // fallback. A caller that says `false` keeps it.
    isActive: fields.isActive ?? true,
    ...checked,
    id: crypto.randomUUID(),
    itemId,
    locationId,
    createdAt: now,
    updatedAt: now,
  }
  await db.itemStocks.add(stock)
  return stock
}

// Mark as checked (sub-locations plan PR W3, task W3.2; design N10): "the
// stock of these items at this location was checked now", with no number
// changed. The local twin of the server's `markStockChecked`: an item with
// no stock row at the location is skipped, not created. `updatedAt` stays
// because no number changed. Returns the rows it marked.
export async function markStockCheckedLocal(
  locationId: string,
  itemIds: readonly string[],
): Promise<ItemStock[]> {
  const ids = [...new Set(itemIds)]
  if (ids.length === 0) return []
  const now = new Date()
  return db.transaction('rw', db.itemStocks, async () => {
    const rows = await db.itemStocks
      .where('[itemId+locationId]')
      .anyOf(ids.map((id) => [id, locationId]))
      .toArray()
    const marked = rows.map((row) => ({ ...row, lastCheckedAt: now }))
    await db.itemStocks.bulkPut(marked)
    return marked
  })
}

// Every local location's OWN warning counts (sub-locations plan PR W3, task
// W3.4; design 4.7): the local twin of the server's `locationWarnings`, with
// the same shared rule (`locationWarningCounts`). Only locations with a
// switch on are read; the others count nothing and are left out. "Days from
// purchase" items count from the newest purchase in the location's log.
// Local mode has no interchangeable groups yet, so no group counts.
export async function getLocalLocationWarnings(
  now: Date = new Date(),
): Promise<Map<string, LocationWarningCounts>> {
  const locations = (await db.locations.toArray()).filter(hasWarningSwitch)
  const result = new Map<string, LocationWarningCounts>()
  if (locations.length === 0) return result
  const items = await db.items.toArray()
  for (const location of locations) {
    const stocks = await getItemStocksByLocation(location.id)
    const lastPurchaseDates = await localLastPurchaseDates(location.id)
    result.set(
      location.id,
      locationWarningCounts(
        stocks,
        items,
        locationSwitchesOf(location),
        now,
        lastPurchaseDates,
      ),
    )
  }
  return result
}

/** The newest purchase date of each item at one location (local logs). */
async function localLastPurchaseDates(
  locationId: string,
): Promise<Map<string, Date>> {
  const logs = await db.inventoryLogs
    .where('locationId')
    .equals(locationId)
    .toArray()
  const logsByItem = new Map<string, InventoryLog[]>()
  for (const log of logs) {
    logsByItem.set(log.itemId, [...(logsByItem.get(log.itemId) ?? []), log])
  }
  const lastPurchaseDates = new Map<string, Date>()
  for (const [itemId, itemLogs] of logsByItem) {
    const date = newestPurchaseDate(itemLogs)
    if (date) lastPurchaseDates.set(itemId, date)
  }
  return lastPurchaseDates
}

/** One stock row that raises a warning, for the warning panel (PR W3). */
export interface LocalStockWarningRow {
  locationId: string
  itemId: string
  /** The item, with its names (`withItemNames`). */
  item: Item
  flags: StockWarningFlags
}

/**
 * The stock rows of `locationIds` that raise a warning, each by its OWN
 * location's switches (`stockWarningFlags`, the rules of the counts), in the
 * order of `locationIds`. A location with no switch on gives no row. The
 * local source of the warning panel (sub-locations plan PR W3, owner review
 * of #763).
 */
export async function getLocalStockWarningRows(
  locationIds: readonly string[],
  now: Date = new Date(),
): Promise<LocalStockWarningRow[]> {
  const locations = (await db.locations.bulkGet([...locationIds])).filter(
    (location): location is Location =>
      location !== undefined && hasWarningSwitch(location),
  )
  if (locations.length === 0) return []
  const items = new Map((await db.items.toArray()).map((i) => [i.id, i]))
  const result: LocalStockWarningRow[] = []
  for (const location of locations) {
    const switches = locationSwitchesOf(location)
    const stocks = await getItemStocksByLocation(location.id)
    const lastPurchaseDates = await localLastPurchaseDates(location.id)
    for (const row of stocks) {
      const item = items.get(row.itemId)
      if (!item) continue
      const flags = stockWarningFlags(
        row,
        item,
        switches,
        now,
        lastPurchaseDates.get(row.itemId),
      )
      if (flags.expiring || flags.notChecked || flags.low)
        result.push({
          locationId: location.id,
          itemId: row.itemId,
          item: withItemNames(item),
          flags,
        })
    }
  }
  return result
}

// Copy-on-add: stock an existing item in a location, inheriting the per-location
// stock STATE except packed/unpacked quantities (which start at 0) and the
// "Active here" switch (which starts on). Source row = the active location's
// stock if present, else the item's most-recently-updated stock. No-op (returns
// the existing row) if the item is already stocked there.
//
// Since v16 there is nothing to copy for units / packaging / expiration mode /
// consume amount: those are global Item fields and the new location shares them
// automatically. Only targetQuantity, refillThreshold and dueDate are inherited.
//
// `isActive` is NOT inherited (owner answer Q1, 2026-11-26): a new row is always
// active, also when the source row is turned off. `pickStockFields` copies
// `isActive` since it is a stock field, so it is set back to `true` here.
export async function addItemToLocation(
  itemId: string,
  locationId: string,
  sourceLocationId: string = DEFAULT_LOCATION_ID,
): Promise<ItemStock> {
  const existing = await getItemStock(itemId, locationId)
  if (existing) return existing

  const all = await getItemStocks(itemId)
  const source =
    all.find((s) => s.locationId === sourceLocationId) ??
    all.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0]

  const fields: StockFields = source
    ? {
        ...pickStockFields(source as unknown as Record<string, unknown>),
        packedQuantity: 0,
        unpackedQuantity: 0,
        isActive: true,
      }
    : { ...ZERO_STOCK } // `upsertItemStock` writes `isActive: true` for it

  return upsertItemStock(itemId, locationId, fields)
}

// Un-stock an item from one location: deletes that (item × location) ItemStock
// row and cascades the data that only makes sense alongside it — the item's
// inventory logs for that location and its entries in that location's carts
// (`${locationId}:${vendorId|'no-vendor'}`). The cart rows themselves survive:
// they are shared by every item in the location.
//
// The global `Item` deliberately persists. An item removed from its last
// location becomes an "orphan": hidden from the pantry (`getStockedItems`
// filters on ItemStock) but still in the catalog (`getAllItems`), so the Add
// combobox can find and re-add it. Use `deleteItem` to remove it everywhere.
//
// Dexie only, as every function in this module is: the cloud path calls the
// `removeItemFromLocation` MUTATION instead (`useRemoveItemFromLocation` picks
// between the two). **The cascade above now matches in cloud** — the resolver
// deletes the stock row, the item's logs at that location, and its entries in
// that location's carts, in one `prisma.$transaction`
// (apps/server/src/resolvers/itemStock.resolver.ts). This comment used to say
// cloud "deletes the stock row alone, because cloud carts and inventory logs
// gain a `locationId` in PR 3". PR 3a added those columns and PR 3c shipped the
// cascade, so it had been false since 2026-09-21.
export async function removeItemFromLocation(
  itemId: string,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<void> {
  await db.itemStocks
    .where('[itemId+locationId]')
    .equals([itemId, locationId])
    .delete()

  // Inventory logs for this (item, location). Logs predating the Location
  // feature may carry no locationId, so treat an absent one as the default
  // location — the same reading `getItemLogs` uses.
  const logIds = (
    await db.inventoryLogs.where('itemId').equals(itemId).toArray()
  )
    .filter((log) => (log.locationId ?? DEFAULT_LOCATION_ID) === locationId)
    .map((log) => log.id)
  if (logIds.length > 0) await db.inventoryLogs.bulkDelete(logIds)

  // Entries in this location's carts (every vendor cart plus the no-vendor
  // one). Match on the parsed cart id rather than a string prefix so a vendor
  // id containing ':' can't be mistaken for a location.
  const cartItemIds = (
    await db.cartItems.where('itemId').equals(itemId).toArray()
  )
    .filter((ci) => parseCartId(ci.cartId).locationId === locationId)
    .map((ci) => ci.id)
  if (cartItemIds.length > 0) await db.cartItems.bulkDelete(cartItemIds)
}

/**
 * The location Items tab's Save, local mode (location items tab plan, task
 * W2.1; design `docs/features/locations/2026-12-18-location-items-tab-design.md`,
 * section 5): stocks `addIds` at the location and un-stocks `removeIds`, in
 * ONE Dexie transaction. A failure in the middle writes nothing.
 *
 * - An added item gets the same copy-on-add as `addItemToLocation`; one that
 *   is already stocked there is skipped.
 * - A removed item gets the same three deletes as `removeItemFromLocation`;
 *   one that is not stocked there has nothing to delete.
 *
 * The two lists are checked first with `setItemsProblem`, the check the
 * server runs. Local mode has no role checks.
 */
export async function setLocationItems(
  locationId: string,
  addIds: readonly string[],
  removeIds: readonly string[],
): Promise<void> {
  const problem = setItemsProblem(addIds, removeIds)
  if (problem) throw new Error(problem)
  await db.transaction(
    'rw',
    [db.items, db.itemStocks, db.inventoryLogs, db.shoppingCarts, db.cartItems],
    async () => {
      for (const itemId of addIds) {
        await addItemToLocation(itemId, locationId)
      }
      for (const itemId of removeIds) {
        await removeItemFromLocation(itemId, locationId)
      }
    },
  )
}

/**
 * The tag and vendor Items tabs' Save, local mode (location items tab plan,
 * task W3.1; the server twin is `setCatalogItems`): gives the tag or vendor
 * `ownerId` to `addIds` and takes it from `removeIds`, in ONE Dexie
 * transaction. A failure in the middle writes nothing.
 *
 * Only the named items change, and only the one link: an item's other tags
 * or vendors stay. An item already in the asked state is skipped. An id that
 * no item holds is skipped too (the item was deleted in another tab). The
 * two lists are checked first with `setItemsProblem`, the server's check.
 */
async function setCatalogItems(
  field: 'tagIds' | 'vendorIds',
  ownerId: string,
  addIds: readonly string[],
  removeIds: readonly string[],
): Promise<void> {
  const problem = setItemsProblem(addIds, removeIds)
  if (problem) throw new Error(problem)
  const add = new Set(addIds)
  await db.transaction('rw', db.items, async () => {
    const now = new Date()
    const rows = await db.items.bulkGet([...addIds, ...removeIds])
    for (const item of rows) {
      if (!item) continue
      const ids = item[field] ?? []
      const has = ids.includes(ownerId)
      const want = add.has(item.id)
      if (has === want) continue
      const next = want ? [...ids, ownerId] : ids.filter((id) => id !== ownerId)
      await db.items.update(
        item.id,
        field === 'tagIds'
          ? { tagIds: next, updatedAt: now }
          : { vendorIds: next, updatedAt: now },
      )
    }
  })
}

/** The tag Items tab's Save, local mode. See `setCatalogItems`. */
export function setTagItems(
  tagId: string,
  addIds: readonly string[],
  removeIds: readonly string[],
): Promise<void> {
  return setCatalogItems('tagIds', tagId, addIds, removeIds)
}

/** The vendor Items tab's Save, local mode. See `setCatalogItems`. */
export function setVendorItems(
  vendorId: string,
  addIds: readonly string[],
  removeIds: readonly string[],
): Promise<void> {
  return setCatalogItems('vendorIds', vendorId, addIds, removeIds)
}

/**
 * Every cart row in the carts of one location. The location Items tab's
 * confirm counts them per item. The filter is the one
 * `removeItemFromLocation` deletes by (`parseCartId`), so the confirm names
 * exactly the rows a removal deletes.
 */
export async function getCartItemsAtLocation(
  locationId: string,
): Promise<CartItem[]> {
  return (await db.cartItems.toArray()).filter(
    (ci) => parseCartId(ci.cartId).locationId === locationId,
  )
}

// ── Catalog names on an update ──
//
// Rewrites the name keys of an update (`name`, `names`, and for an item the
// two unit fields and their maps) into the map and its mirror, by the rule
// in lib/catalogNameWrites.ts. Every other key is passed on as it is. The
// stored row is read only when the rule needs it ("only `name`", or a unit
// sent without its map). `readStored` must await only a Dexie promise, so
// this is safe inside a transaction that names the row's table.
async function withNameUpdate<T extends object>(
  updates: T,
  readStored: () => Promise<object | undefined>,
  units: boolean = false,
): Promise<Record<string, unknown>> {
  const input = updates as Record<string, unknown>
  const out: Record<string, unknown> = { ...input }
  delete out.name
  delete out.names
  const nameOnly = input.names === undefined && input.name !== undefined
  const unitWithoutMap =
    units &&
    UNIT_FIELDS.some(
      (field) => input[`${field}Names`] === undefined && field in input,
    )
  const stored =
    nameOnly || unitWithoutMap
      ? ((await readStored()) as Record<string, unknown> | undefined)
      : undefined
  const names = namesForWrite(
    {
      names: input.names as LocalizedNames | undefined,
      name: input.name as string | undefined,
    },
    stored as { names?: LocalizedNames; name?: string } | undefined,
  )
  if (names) Object.assign(out, names)
  if (units) {
    for (const field of UNIT_FIELDS) {
      delete out[field]
      delete out[`${field}Names`]
      const unit = unitForWrite(field, input, stored)
      if (unit) Object.assign(out, unit)
    }
  }
  // `units` is true only for items, and only items keep an old long text
  // (D5), so it also picks the item length rule.
  return withDescriptionUpdate(out, readStored, units)
}

// ── Descriptions on an update (notes design 2026-12-07, C2, D5) ──
//
// The local twin of the server's `descriptionForWrite`
// (`apps/server/src/lib/longText.ts`):
//
// | `description` in the update | Stored |
// |---|---|
// | absent | kept |
// | blank (after `cleanText`) | deleted (Dexie's `update` deletes a key set to `undefined`) |
// | text | the cleaned text; over 1000 code points throws `TextTooLongError` |
//
// Items only (D5): an item may hold an old note longer than 1000. The length
// is checked only when the cleaned text differs from the stored one, so a
// save that sends the same long text back with another change still works.
// `readStored` awaits only a Dexie promise, so this is safe in a transaction.
async function withDescriptionUpdate(
  fields: Record<string, unknown>,
  readStored: () => Promise<object | undefined>,
  item: boolean,
): Promise<Record<string, unknown>> {
  if (!('description' in fields)) return fields
  const sent = fields.description as string | null | undefined
  let text: string | null
  if (item) {
    const stored = (await readStored()) as { description?: string } | undefined
    text = normalizeText(sent)
    if (text !== normalizeText(stored?.description)) cleanText(text)
  } else {
    text = cleanText(sent)
  }
  return { ...fields, description: text ?? undefined }
}

/** A create's description: the cleaned text, or no key. */
function descriptionForCreate(text: string | null | undefined): {
  description?: string
} {
  const cleaned = cleanText(text)
  return cleaned === null ? {} : { description: cleaned }
}

// Item operations
//
// CreateItemInput accepts the global item fields (identity + stock
// configuration) plus the optional per-location stock state: existing
// callers/tests pass one flat object, which we split into the global Item and
// an ItemStock for `locationId` (default 'local'). `targetUnit`/`consumeAmount`
// are required on an Item but optional here — they fall back to their defaults.
// The name comes as `names` (the web's create paths, since catalog names
// PR 5) or `name` alone (imports and tests); see lib/catalogNameWrites.ts.
type CreateItemInput = Omit<
  Item,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'targetUnit'
  | 'consumeAmount'
  | 'name'
  | 'names'
> &
  NameInput &
  Partial<Pick<Item, 'targetUnit' | 'consumeAmount'>> &
  Partial<StockFields>

export interface CreateItemOptions {
  /**
   * `false`: the new stock row opens with no `lastCheckedAt` (nobody counted
   * it). Default `true`: the item form's create is a count, as cloud's
   * create sends its amounts to `upsertItemStock` (rule M2). "Add from
   * template" passes `false`: cloud writes its rows with
   * `bulkCreateItemStocks`, which keeps the payload's `null`.
   */
  counted?: boolean
  /**
   * Create the item in the global catalog only, skipping the per-location
   * `ItemStock` write. Opt-in: omitted or `false` keeps the historic
   * behaviour of stocking the new item in `locationId`.
   *
   * Used by the Settings assignment tabs (shelves/vendors/recipes/tags),
   * which edit a global item↔entity relation and must not write
   * location-scoped stock. The result is an intentional orphan — in the
   * catalog, attached to the entity, stocked nowhere. `getAllItems` already
   * surfaces such items with `ZERO_STOCK` and no `stockId`; `getStockedItems`
   * (the pantry) excludes them.
   */
  catalogOnly?: boolean
}

export async function createItem(
  input: CreateItemInput,
  locationId: string = DEFAULT_LOCATION_ID,
  options: CreateItemOptions = {},
): Promise<PantryItem> {
  const now = new Date()
  const {
    name: _name,
    names: _names,
    tagIds,
    vendorIds,
    wikidataUrl,
    links,
    description,
    // Global stock configuration. The two units are written below, from
    // `input`, with their maps.
    packageUnit: _packageUnit,
    measurementUnit: _measurementUnit,
    packageUnitNames: _packageUnitNames,
    measurementUnitNames: _measurementUnitNames,
    amountPerPackage,
    targetUnit,
    consumeAmount,
    estimatedDueDays,
    expirationThreshold,
    expirationMode,
    consumable,
    // Per-location stock state (written to the ItemStock below)
    targetQuantity: _tq,
    refillThreshold: _rt,
    packedQuantity: _pq,
    unpackedQuantity: _uq,
    dueDate: _dd,
    ...rest
  } = input
  void rest

  // A unit not sent gives `{}` ("no unit") and no mirror, the same row as a
  // unit sent blank. The mirror key is left out, never written `undefined`.
  const units: Record<string, unknown> = {}
  for (const field of UNIT_FIELDS) {
    const unit = unitForWrite(field, input as Record<string, unknown>) ?? {
      [`${field}Names`]: {},
    }
    for (const [key, value] of Object.entries(unit)) {
      if (value !== undefined) units[key] = value
    }
  }

  const item: Item = {
    id: crypto.randomUUID(),
    ...namesForCreate(input),
    tagIds,
    ...(vendorIds !== undefined ? { vendorIds } : {}),
    // The list and its mirror (catalog templates plan task L2.2)
    ...itemLinksForCreate(links, wikidataUrl),
    ...descriptionForCreate(description),
    ...units,
    ...(amountPerPackage !== undefined ? { amountPerPackage } : {}),
    targetUnit: targetUnit ?? 'package',
    // Default 1 (designer ruling, 2026-08-24, reversing 6302ee97's 0): a new
    // item must be valid by nature, so it never opens on ItemForm's
    // `consumeAmount > 0` error. This is THE default for local mode — no
    // caller should pass a literal `consumeAmount` just to get it. An explicit
    // 0 from a caller still survives `??` and still means "no step size"
    // (see routes/items/CLAUDE.md). Mirrored by the cloud resolver
    // (apps/server/src/resolvers/item.resolver.ts createItem).
    consumeAmount: consumeAmount ?? 1,
    ...(estimatedDueDays !== undefined ? { estimatedDueDays } : {}),
    ...(expirationThreshold !== undefined ? { expirationThreshold } : {}),
    ...(expirationMode !== undefined ? { expirationMode } : {}),
    // Written out, not left missing: a new item is consumable unless the
    // caller says otherwise. Mirrors the cloud `createItem` resolver.
    consumable: consumable ?? true,
    createdAt: now,
    updatedAt: now,
  }
  await db.items.add(item)

  // Catalog-only create: no ItemStock anywhere. The join below with an
  // undefined stock yields the same zeroed, stockId-less shape `getAllItems`
  // already produces for items not stocked in the requested location.
  if (options.catalogOnly) {
    return joinItemStock(item, undefined, locationId)
  }

  const stock = await upsertItemStock(
    item.id,
    locationId,
    pickStockFields(input as Record<string, unknown>),
    options.counted === false ? {} : { checkedAt: now },
  )
  return joinItemStock(item, stock, locationId)
}

export async function getItem(
  id: string,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<PantryItem | undefined> {
  const item = await db.items.get(id)
  if (!item) return undefined
  const stock = await getItemStock(id, locationId)
  return joinItemStock(withItemNames(item), stock, locationId)
}

export async function getAllItems(
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<PantryItem[]> {
  const items = await db.items.toArray()
  const stocks = await getItemStocksByLocation(locationId)
  const stockByItem = new Map(stocks.map((s) => [s.itemId, s]))
  return items.map((item) =>
    joinItemStock(withItemNames(item), stockByItem.get(item.id), locationId),
  )
}

// Items stocked in a location (have an ItemStock row there), joined with stock.
// This is what the pantry shows — items not stocked in the active location are
// absent. (PR D scopes the pantry; the combobox to add more is a later phase.)
export async function getStockedItems(
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<PantryItem[]> {
  const stocks = await getItemStocksByLocation(locationId)
  const items = await db.items.bulkGet(stocks.map((s) => s.itemId))
  const result: PantryItem[] = []
  for (let i = 0; i < stocks.length; i++) {
    const item = items[i]
    if (item)
      result.push(joinItemStock(withItemNames(item), stocks[i], locationId))
  }
  return result
}

// The stock rows of several locations and the items they hold: the total
// view of a location with sub-locations (sub-locations plan PR W2). Each row
// keeps its own `locationId`; `mergeTreeStock` (`lib/treeStock.ts`) builds
// the lines.
export async function getTreeStockRows(
  locationIds: readonly string[],
): Promise<{ items: Item[]; stocks: ItemStock[] }> {
  const stocks = await db.itemStocks
    .where('locationId')
    .anyOf([...locationIds])
    .toArray()
  const itemIds = [...new Set(stocks.map((s) => s.itemId))]
  const items = (await db.items.bulkGet(itemIds))
    .filter((item): item is Item => item !== undefined)
    .map(withItemNames)
  return { items, stocks }
}

// Update global Item fields and/or the active-location stock state. The five
// per-location state fields in `updates` are routed to the ItemStock for
// `locationId`; everything else — identity (name, tagIds, vendorIds,
// wikidataUrl, description) AND stock configuration (units, packaging, expiration
// mode/threshold/days, consume amount) — stays on the Item, where it applies to
// every location at once.
//
// The stock count log (design 2026-11-25, inventory log layout). This is the
// local write behind the Stock tab Save and Quick update (`useUpdateItem`),
// the two manual paths. When the save changes the on-hand total at
// `locationId`, ONE `stockCount` log row is written in the SAME Dexie
// transaction as the stock write, the same rule the server's
// `upsertItemStock` applies (`stockCountChange` from `@p1i/types`).
//
// It is HERE and not in `upsertItemStock` or `writeItemUpdate`, on purpose:
// local `checkout`, `createItem`, `addItemToLocation` and the unit switch
// (`applyUnitSwitchBatch`) write stock through those two as well, and none of
// them is a stock count.
export async function updateItem(
  id: string,
  updates: Partial<Omit<Item, 'id' | 'createdAt'>> & Partial<StockFields>,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<void> {
  const now = new Date()
  await db.transaction(
    'rw',
    [db.items, db.itemStocks, db.inventoryLogs, db.recipes],
    async () => {
      const before = await getItemStock(id, locationId)
      await writeItemUpdate(id, updates, locationId, now)
      // Only consumable items can be in a recipe: turning Consumable off
      // removes the item from every recipe, in this same transaction.
      if (updates.consumable === false) await removeItemFromRecipes(id, now)
      const after = await getItemStock(id, locationId)
      // No row after the write: the update named no stock field and the item
      // is not stocked here, so nothing changed at this location.
      if (!after) return
      // Read after the write, so a save that also changes `amountPerPackage`
      // uses the new value for BOTH totals, as the server does.
      const item = await db.items.get(id)
      const change = stockCountChange(before, after, item?.amountPerPackage)
      if (!change) return
      await db.inventoryLogs.add({
        id: crypto.randomUUID(),
        itemId: id,
        locationId,
        // Both in PACKAGES, like a checkout row.
        delta: change.delta,
        quantity: change.quantity,
        occurredAt: now,
        createdAt: now,
        logKey: STOCK_COUNT_LOG_KEY,
      })
    },
  )
}

// Does a stock write carry an amount? Then it is a count (rule M2): the
// server's `upsertItemStock` sets `lastCheckedAt` on the same test.
function carriesAmount(fields: Partial<StockFields>): boolean {
  return (
    fields.packedQuantity !== undefined || fields.unpackedQuantity !== undefined
  )
}

// The field-routing half of `updateItem`, factored out so the transactional
// batch below splits fields identically instead of re-deriving the rule. Awaits
// only Dexie promises, so it is safe to call from inside a transaction.
async function writeItemUpdate(
  id: string,
  updates: Partial<Omit<Item, 'id' | 'createdAt'>> & Partial<StockFields>,
  locationId: string,
  now: Date,
): Promise<void> {
  // A Set, not the tuple itself: STOCK_FIELD_KEYS is a `readonly` literal tuple
  // since the exhaustiveness check was added, so it is not assignable to a
  // mutable `(keyof StockFields)[]` and `as string[]` on it is a cast TS now
  // rejects. `has` needs neither.
  const stockKeys: ReadonlySet<string> = new Set(STOCK_FIELD_KEYS)
  const stockUpdate: Partial<StockFields> = {}
  const itemUpdate: Record<string, unknown> = {}
  // The name and unit keys become the maps and their mirrors. A cleared unit
  // has its mirror set to `undefined`, which Dexie's `update` deletes.
  const routed = await withLinksUpdate(
    await withNameUpdate(updates, () => db.items.get(id), true),
    () => db.items.get(id),
    'item',
  )
  for (const [key, value] of Object.entries(routed)) {
    if (stockKeys.has(key)) {
      // biome-ignore lint/suspicious/noExplicitAny: routing dynamic keys to the stock partial
      ;(stockUpdate as any)[key] = value
    } else {
      itemUpdate[key] = value
    }
  }

  if (Object.keys(itemUpdate).length > 0) {
    await db.items.update(id, { ...itemUpdate, updatedAt: now })
  }
  if (Object.keys(stockUpdate).length > 0) {
    // upsert so a not-yet-stocked item still records the change for this location.
    // A save with an amount is a count (M2), as cloud's `upsertItemStock`.
    await upsertItemStock(
      id,
      locationId,
      stockUpdate,
      carriesAmount(stockUpdate) ? { checkedAt: now } : {},
    )
  }
}

// Everything one unit switch rewrites, in the order it is written.
//
// Nothing here is computed inside the transaction: a Dexie transaction is
// zone-scoped, and awaiting a foreign (non-Dexie) promise inside it can detach
// the zone so later writes commit OUTSIDE the transaction — exactly the
// partial-commit this operation exists to prevent. The caller does all the
// arithmetic (conversion factors, recipe amounts) and hands over finished rows.
export type UnitSwitchBatchInput = {
  itemId: string
  // The Item's own update — identity plus the global stock configuration.
  // Routed by field exactly as `updateItem` does, so a per-location state field
  // slipped in here still lands on `locationId`'s stock row.
  updates: Partial<Omit<Item, 'id' | 'createdAt'>> & Partial<StockFields>
  // Which location `updates`' per-location fields (if any) belong to.
  locationId?: string
  // One entry per stocked location whose tracked quantities the switch moves.
  // The factor (`amountPerPackage`) is global, so every location converts —
  // see `convertTrackedQuantities`.
  stockConversions: Array<{
    locationId: string
    quantities: Partial<StockFields>
  }>
  // One entry per recipe whose `defaultAmount` for this item is expressed in
  // the old unit. `items` is the FULL replacement array, already rewritten.
  recipeUpdates: Array<{ recipeId: string; items: RecipeItem[] }>
}

// Commit a unit switch as one atomic write.
//
// A switch touches three kinds of row — the Item's configuration, one ItemStock
// per location holding quantities expressed in the old unit, and one recipe per
// `defaultAmount` expressed in it. Written separately, a failure partway leaves
// the item on the NEW unit while some locations and recipes still hold OLD-unit
// numbers: mixed units, silently, with no error surfaced. This is inventory
// data, so it is all-or-nothing.
//
// Every table touched must be declared — touching an undeclared table throws at
// runtime, not compile time.
export async function applyUnitSwitchBatch(
  input: UnitSwitchBatchInput,
): Promise<void> {
  const locationId = input.locationId ?? DEFAULT_LOCATION_ID
  const now = new Date()
  await db.transaction(
    'rw',
    [db.items, db.itemStocks, db.recipes],
    async () => {
      // No recipe list may attach a non-consumable item. The switched item
      // counts as it will be AFTER this switch, the others as stored.
      const switchedTo = input.updates.consumable
      const blocked = await nonConsumableIdsIn(
        input.recipeUpdates.flatMap((u) => u.items.map((ri) => ri.itemId)),
      )
      if (switchedTo === true) blocked.delete(input.itemId)
      if (switchedTo === false) blocked.add(input.itemId)
      for (const update of input.recipeUpdates) {
        const recipe = await db.recipes.get(update.recipeId)
        refuseAttached(
          update.items,
          blocked,
          new Set(recipe?.items.map((ri) => ri.itemId) ?? []),
        )
      }

      await writeItemUpdate(input.itemId, input.updates, locationId, now)
      await writeStockConversions(input.itemId, input.stockConversions)
      for (const update of input.recipeUpdates) {
        await db.recipes.update(update.recipeId, {
          items: update.items,
          updatedAt: now,
        })
      }
      // Turning Consumable off removes the item from every recipe. After the
      // recipe updates, so a list that still named it cannot bring it back.
      if (switchedTo === false) await removeItemFromRecipes(input.itemId, now)
    },
  )
}

// Writes each location's finished numbers. Shared by the unit switch and the
// shelf picks (shelf consumable decision C26), so the two cannot drift. Awaits
// only Dexie promises; the caller's transaction must name `db.itemStocks`.
async function writeStockConversions(
  itemId: string,
  conversions: UnitSwitchBatchInput['stockConversions'],
): Promise<void> {
  for (const conversion of conversions) {
    await upsertItemStock(itemId, conversion.locationId, conversion.quantities)
  }
}

// ── Bulk edit: many items, one change, ONE transaction ──
//
// The local twin of the server's `bulkUpdateItems`
// (apps/server/src/resolvers/itemBulk.resolver.ts). Design:
// docs/features/items/2026-12-05-bulk-edit-items-design.md, sections 6 and 8.
// The same rules and the same all-or-nothing. The ORDER of the checks is
// not the server's (review L1): the checks that need no read run first,
// outside the transaction. So an input with two faults can be refused for
// another fault than on the server. Either way it is refused, and nothing
// is written:
//
// | Rule | A refusal |
// |---|---|
// | 1 to 200 items, no repeats; at most 1000 conversions and 200 recipe lists | `Error` |
// | something to write | `Error` |
// | `stock` and `locationId` come together | `Error` |
// | every item exists, the picked items and the items the recipe lists name | `Error` |
// | `stock` writes only rows that exist at `locationId` | `NotStockedHereError` |
// | `perItem` and `stockConversions` only with `settings.consumable: false`; `perItem` not with `settings.consumeAmount` | `Error` |
// | a consume amount is above 0 | `Error` |
// | a conversion: a picked item, one per (item, location), an existing row | `Error` / `NotStockedHereError` |
// | a conversion at `locationId` may not set a field `stock` also sets; else the `stock` keys join that row | `Error` |
// | amounts (`stock.packedQuantity` / `unpackedQuantity`) never with a stock conversion | `Error` |
// | Target, Refill, Unpacked or a consume amount: every item in the same unit (`sameTrackingUnit`) | `UnitsDifferError` |
// | numbers are 0 or more; an item that ends not consumable has whole Target, Refill and Packed and no opened stock | `Error` |
// | no recipe twice, no item twice in one list, every recipe exists, no list ATTACHES a non-consumable item | `Error` / `NotConsumableError` |
//
// `null` CLEARS `estimatedDueDays` and `expirationThreshold` (the server's
// rule for its two nullable columns). A `packageUnitNames` map is the WHOLE
// map, written through lib/catalogNameWrites.ts with its mirror; `{}` clears
// the unit. No role check: local mode is one person.
//
// The log (bulk edit polish, design
// docs/features/items/2026-12-05-bulk-edit-polish-design.md, section 5 and
// BP20). A settings change, Target, Refill and Active here write NO log row
// (none of them is a stock count, like `applyUnitSwitchBatch`). An AMOUNT
// write (`stock.packedQuantity` or `stock.unpackedQuantity`) writes ONE
// `stockCount` row for each item whose on-hand total changed, in the same
// transaction, the rule of local `updateItem` and the server's
// `bulkUpdateItems`.

/** The settings every picked item gets. An absent key is not changed. */
export interface BulkItemSettings {
  consumable?: boolean
  consumeAmount?: number
  /** The whole map, both languages. `{}` clears the unit. */
  packageUnitNames?: LocalizedNames
  expirationMode?: ExpirationMode
  /** `null` clears it. */
  estimatedDueDays?: number | null
  /** `null` clears it. */
  expirationThreshold?: number | null
}

/** The state at ONE location (the active one). An absent key is not changed. */
export interface BulkItemStock {
  targetQuantity?: number
  refillThreshold?: number
  isActive?: boolean
  /** The on-hand amounts (bulk edit polish BP17). Not with conversions. */
  packedQuantity?: number
  unpackedQuantity?: number
}

export interface BulkUpdateItemsBatchInput {
  itemIds: readonly string[]
  settings?: BulkItemSettings
  /** The location of `stock`. Sent with `stock`, never alone. */
  locationId?: string
  stock?: BulkItemStock
  /** Only with `settings.consumable: false`: what differs per item. */
  perItem?: readonly {
    itemId: string
    targetUnit?: 'package'
    consumeAmount?: number
  }[]
  /** Only with `settings.consumable: false`: each row's numbers after it. */
  stockConversions?: readonly {
    itemId: string
    locationId: string
    quantities: Partial<StockFields>
  }[]
  /** Full item lists of the recipes whose amounts change. */
  recipeUpdates?: UnitSwitchBatchInput['recipeUpdates']
  /**
   * Tags and vendors to give to, or take from, every picked item (issue
   * #715). A tag or vendor in no list stays as each item has it.
   */
  addTagIds?: readonly string[]
  removeTagIds?: readonly string[]
  addVendorIds?: readonly string[]
  removeVendorIds?: readonly string[]
}

const STOCK_BULK_KEYS = [
  'targetQuantity',
  'refillThreshold',
  'isActive',
  'packedQuantity',
  'unpackedQuantity',
] as const

/** Does `stock` write an on-hand amount (the server's `writesAmounts`)? */
function writesAmounts(stock: BulkItemStock | undefined): boolean {
  return stock?.packedQuantity != null || stock?.unpackedQuantity != null
}
const NUMBER_KEYS = [
  'targetQuantity',
  'refillThreshold',
  'packedQuantity',
  'unpackedQuantity',
] as const

/** The server's `checkStockConversions` (lib/stockConversions.ts), for one row. */
function checkStockNumbers(
  quantities: Partial<StockFields>,
  leavesNonConsumable: boolean,
): void {
  for (const key of NUMBER_KEYS) {
    const value = quantities[key]
    if (value == null) continue
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`Invalid stock number: ${key} must be 0 or more`)
    }
  }
  if (!leavesNonConsumable) return
  if (
    quantities.unpackedQuantity != null &&
    quantities.unpackedQuantity !== 0
  ) {
    throw new Error(
      'Invalid stock number: unpackedQuantity must be 0 for a non-consumable item',
    )
  }
  for (const key of ['targetQuantity', 'refillThreshold'] as const) {
    const value = quantities[key]
    if (value != null && !Number.isInteger(value)) {
      throw new Error(
        `Invalid stock number: ${key} must be a whole number for a non-consumable item`,
      )
    }
  }
}

const BULK_LINK_KEYS = [
  'addTagIds',
  'removeTagIds',
  'addVendorIds',
  'removeVendorIds',
] as const

/**
 * A list of ids after the adds and removes of a bulk edit (issue #715): the
 * ids it had, less the removed, plus the added it did not have yet. The
 * order of the kept ids does not change.
 */
function withLinkChanges(
  ids: readonly string[],
  add: readonly string[],
  remove: readonly string[],
): string[] {
  const removed = new Set(remove)
  const kept = ids.filter((id) => !removed.has(id))
  return [...new Set([...kept, ...add])]
}

/** The input checks that need no read. Throws on the first refusal. */
function checkBulkInput(input: BulkUpdateItemsBatchInput): void {
  const settings = input.settings ?? {}
  const itemIds = input.itemIds
  if (itemIds.length === 0 || itemIds.length > MAX_BULK_ITEMS) {
    throw new BulkLimitError(`Pick 1 to ${MAX_BULK_ITEMS} items.`)
  }
  if (new Set(itemIds).size !== itemIds.length) {
    throw new BulkLimitError('An item is picked twice.')
  }
  const conversions = input.stockConversions ?? []
  const recipeUpdates = input.recipeUpdates ?? []
  const perItem = input.perItem ?? []
  if (conversions.length > MAX_BULK_CONVERSIONS) {
    throw new BulkLimitError(
      `At most ${MAX_BULK_CONVERSIONS} stock conversions.`,
    )
  }
  if (recipeUpdates.length > MAX_BULK_RECIPES) {
    throw new BulkLimitError(`At most ${MAX_BULK_RECIPES} recipe updates.`)
  }
  const settingsWrite = Object.values(settings).some((v) => v !== undefined)
  const stockWrite = STOCK_BULK_KEYS.some((k) => input.stock?.[k] != null)
  // Tags and vendors (issue #715): the server's checks 2 and 2b
  for (const key of BULK_LINK_KEYS) {
    if ((input[key]?.length ?? 0) > MAX_BULK_LINK_IDS) {
      throw new BulkLimitError(`At most ${MAX_BULK_LINK_IDS} ids in ${key}.`)
    }
  }
  for (const [add, remove] of [
    [input.addTagIds, input.removeTagIds],
    [input.addVendorIds, input.removeVendorIds],
  ] as const) {
    const removed = new Set(remove ?? [])
    const both = (add ?? []).filter((id) => removed.has(id))
    if (both.length > 0) {
      throw new Error(`Both added and removed: ${both.join(', ')}`)
    }
  }
  const linkWrite = BULK_LINK_KEYS.some((k) => (input[k]?.length ?? 0) > 0)
  if (
    !settingsWrite &&
    !stockWrite &&
    !linkWrite &&
    conversions.length === 0 &&
    recipeUpdates.length === 0
  ) {
    throw new Error('Nothing to change.')
  }
  if ((input.stock == null) !== (input.locationId == null)) {
    throw new Error('`stock` and `locationId` must be sent together.')
  }
  // The server's check 9: a conversion sets the numbers of a row, so an
  // amount sent beside it would be two sources for one row.
  if (conversions.length > 0 && writesAmounts(input.stock)) {
    throw new Error('Amounts cannot be sent with stock conversions.')
  }
  const picked = new Set(itemIds)
  if (conversions.length > 0 && settings.consumable !== false) {
    throw new Error('`stockConversions` are only for turning Consumable off.')
  }
  if (perItem.length > 0) {
    if (settings.consumable !== false) {
      throw new Error('`perItem` is only for turning Consumable off.')
    }
    if (settings.consumeAmount != null) {
      throw new Error('`perItem` cannot be sent with `settings.consumeAmount`.')
    }
    const seen = new Set<string>()
    for (const row of perItem) {
      if (!picked.has(row.itemId) || seen.has(row.itemId)) {
        throw new Error(`\`perItem\` names a wrong item: ${row.itemId}`)
      }
      seen.add(row.itemId)
    }
  }
  const amounts = [
    settings.consumeAmount,
    ...perItem.map((r) => r.consumeAmount),
  ]
  if (amounts.some((a) => a != null && a <= 0)) {
    throw new Error('A consume amount must be above 0.')
  }
  const pairs = new Set<string>()
  for (const conversion of conversions) {
    if (!picked.has(conversion.itemId)) {
      throw new Error(
        `A stock conversion names an item that is not picked: ${conversion.itemId}`,
      )
    }
    const pair = `${conversion.itemId}\u0000${conversion.locationId}`
    if (pairs.has(pair)) {
      throw new Error('A stock conversion names one item and location twice.')
    }
    pairs.add(pair)
    if (stockWrite && conversion.locationId === input.locationId) {
      const both = STOCK_BULK_KEYS.filter(
        (k) => input.stock?.[k] != null && conversion.quantities[k] != null,
      )
      if (both.length > 0) {
        throw new Error(
          `A stock conversion and \`stock\` both set ${both.join(', ')} at one location.`,
        )
      }
    }
  }
  const recipeIds = new Set<string>()
  for (const update of recipeUpdates) {
    if (recipeIds.has(update.recipeId)) {
      throw new Error(`A recipe is named twice: ${update.recipeId}`)
    }
    recipeIds.add(update.recipeId)
    const ids = update.items.map((ri) => ri.itemId)
    if (new Set(ids).size !== ids.length) {
      throw new Error(`A recipe list names one item twice: ${update.recipeId}`)
    }
  }
}

/** The `writeItemUpdate` keys of the settings: `null` becomes `undefined`, which Dexie deletes. */
function settingsUpdates(
  settings: BulkItemSettings,
): Partial<Omit<Item, 'id' | 'createdAt'>> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined) continue
    out[key] = value === null ? undefined : value
  }
  return out as Partial<Omit<Item, 'id' | 'createdAt'>>
}

/**
 * Commit a bulk item edit as ONE Dexie transaction. A throw anywhere (a
 * refusal or a failed write) aborts it, so nothing is written. Every await
 * inside is a Dexie promise. See the rule table above.
 */
export async function bulkUpdateItemsBatch(
  input: BulkUpdateItemsBatchInput,
): Promise<void> {
  checkBulkInput(input)
  const settings = input.settings ?? {}
  const itemIds = [...input.itemIds]
  const perItem = input.perItem ?? []
  const conversions = input.stockConversions ?? []
  const recipeUpdates = input.recipeUpdates ?? []
  const stockValues: Partial<StockFields> = {}
  for (const key of STOCK_BULK_KEYS) {
    const value = input.stock?.[key]
    // biome-ignore lint/suspicious/noExplicitAny: copying the five keys by name
    if (value != null) (stockValues as any)[key] = value
  }
  const stockWrite = Object.keys(stockValues).length > 0
  const amountWrite = writesAmounts(input.stock)
  const locationId = input.locationId
  const now = new Date()

  const addTagIds = [...new Set(input.addTagIds ?? [])]
  const removeTagIds = input.removeTagIds ?? []
  const addVendorIds = [...new Set(input.addVendorIds ?? [])]
  const removeVendorIds = input.removeVendorIds ?? []
  const linkWrite =
    addTagIds.length + removeTagIds.length > 0 ||
    addVendorIds.length + removeVendorIds.length > 0

  await db.transaction(
    'rw',
    [
      db.items,
      db.itemStocks,
      db.inventoryLogs,
      db.recipes,
      db.tags,
      db.vendors,
    ],
    async () => {
      // ── The reads and checks: nothing is written until all pass ──
      // A tag or vendor to ADD must exist (the server's check 4b). One to
      // remove may be gone already: another tab may have just deleted it.
      const tagsToAdd = await db.tags.bulkGet(addTagIds)
      const vendorsToAdd = await db.vendors.bulkGet(addVendorIds)
      const missingLinks = [
        ...addTagIds.filter((_, i) => !tagsToAdd[i]),
        ...addVendorIds.filter((_, i) => !vendorsToAdd[i]),
      ]
      if (missingLinks.length > 0) {
        throw new Error(`Tag or vendor not found: ${missingLinks.join(', ')}`)
      }
      const items = await db.items.bulkGet(itemIds)
      const missingItems = itemIds.filter((_, i) => !items[i])
      if (missingItems.length > 0) {
        throw new Error(`Item not found: ${missingItems.join(', ')}`)
      }
      // The items the recipe lists name exist too (the server's check 4,
      // review L2): a list that names a deleted item is refused, not
      // written.
      const listedIds = [
        ...new Set(
          recipeUpdates.flatMap((u) => u.items.map((ri) => ri.itemId)),
        ),
      ].filter((id) => !itemIds.includes(id))
      const listed = await db.items.bulkGet(listedIds)
      const missingListed = listedIds.filter((_, i) => !listed[i])
      if (missingListed.length > 0) {
        throw new Error(`Item not found: ${missingListed.join(', ')}`)
      }
      const stored = items.filter((item): item is Item => !!item)

      // The `stock` location: every item has a row there (design B4).
      if (stockWrite && locationId != null) {
        const rows = await db.itemStocks
          .where('[itemId+locationId]')
          .anyOf(itemIds.map((id) => [id, locationId]))
          .toArray()
        const stocked = new Set(rows.map((row) => row.itemId))
        const missing = itemIds.filter((id) => !stocked.has(id))
        if (missing.length > 0) throw new NotStockedHereError(missing)
      }

      // The conversions: every row exists. A conversion at `locationId`
      // carries the `stock` keys, and the plain `stock` write skips that item.
      const mergedIntoConversion = new Set<string>()
      const conversionsByItem = new Map<
        string,
        UnitSwitchBatchInput['stockConversions']
      >()
      if (conversions.length > 0) {
        const rows = await db.itemStocks
          .where('[itemId+locationId]')
          .anyOf(conversions.map((c) => [c.itemId, c.locationId]))
          .toArray()
        const stocked = new Set(
          rows.map((row) => `${row.itemId}\u0000${row.locationId}`),
        )
        const missing = [
          ...new Set(
            conversions
              .filter((c) => !stocked.has(`${c.itemId}\u0000${c.locationId}`))
              .map((c) => c.itemId),
          ),
        ]
        if (missing.length > 0) throw new NotStockedHereError(missing)
        for (const conversion of conversions) {
          let quantities = conversion.quantities
          if (stockWrite && conversion.locationId === locationId) {
            quantities = { ...quantities, ...stockValues }
            mergedIntoConversion.add(conversion.itemId)
          }
          const list = conversionsByItem.get(conversion.itemId) ?? []
          list.push({ locationId: conversion.locationId, quantities })
          conversionsByItem.set(conversion.itemId, list)
        }
      }

      // The same tracking unit (design B10), on the stored items.
      // `unpackedQuantity` is in the tracking unit, so it needs the rule too.
      // `packedQuantity` does not: a package is a package (the server's rule).
      if (
        stockValues.targetQuantity != null ||
        stockValues.refillThreshold != null ||
        stockValues.unpackedQuantity != null ||
        settings.consumeAmount != null
      ) {
        // `withItemNames`: a row with no unit map (an E2E seed) is read with
        // a map built from its old `measurementUnit`, as every local read does.
        if (!sameTrackingUnit(stored.map(withItemNames))) {
          throw new UnitsDifferError()
        }
      }

      // The numbers (design B11, C32).
      for (const item of stored) {
        const leavesNonConsumable =
          settings.consumable === false ||
          (settings.consumable === undefined && !isConsumable(item))
        for (const conversion of conversionsByItem.get(item.id) ?? []) {
          checkStockNumbers(conversion.quantities, leavesNonConsumable)
        }
        if (stockWrite && !mergedIntoConversion.has(item.id)) {
          checkStockNumbers(stockValues, leavesNonConsumable)
          // Bulk only, as on the server: a non-consumable item counts whole
          // pieces. Not in `checkStockNumbers`, which conversions share.
          if (
            leavesNonConsumable &&
            stockValues.packedQuantity != null &&
            !Number.isInteger(stockValues.packedQuantity)
          ) {
            throw new Error(
              'Invalid stock number: packedQuantity must be a whole number for a non-consumable item',
            )
          }
        }
      }

      // The recipe lists: each recipe exists, and no list ATTACHES a
      // non-consumable item. The picked items count as they will be.
      const blocked = await nonConsumableIdsIn(
        recipeUpdates.flatMap((u) => u.items.map((ri) => ri.itemId)),
      )
      for (const id of itemIds) {
        if (settings.consumable === true) blocked.delete(id)
        if (settings.consumable === false) blocked.add(id)
      }
      for (const update of recipeUpdates) {
        const recipe = await db.recipes.get(update.recipeId)
        if (!recipe) throw new Error(`Recipe not found: ${update.recipeId}`)
        refuseAttached(
          update.items,
          blocked,
          new Set(recipe.items.map((ri) => ri.itemId)),
        )
      }

      // ── The writes ──
      const itemUpdate = settingsUpdates(settings)
      if (Object.keys(itemUpdate).length > 0) {
        for (const id of itemIds) {
          // No stock key here, so `locationId` is inert (see
          // `applyShelfFilterPicksBatch`).
          await writeItemUpdate(id, itemUpdate, DEFAULT_LOCATION_ID, now)
        }
      }
      // Tags and vendors (issue #715). Read again AFTER the settings write,
      // so the two writes of one item do not undo each other.
      if (linkWrite) {
        for (const id of itemIds) {
          const item = await db.items.get(id)
          if (!item) continue
          // No stock key here, so `locationId` is inert (as above)
          await writeItemUpdate(
            id,
            {
              tagIds: withLinkChanges(item.tagIds, addTagIds, removeTagIds),
              vendorIds: withLinkChanges(
                item.vendorIds ?? [],
                addVendorIds,
                removeVendorIds,
              ),
            },
            DEFAULT_LOCATION_ID,
            now,
          )
        }
      }
      for (const row of perItem) {
        const update: Partial<Item> = {}
        if (row.targetUnit !== undefined) update.targetUnit = row.targetUnit
        if (row.consumeAmount !== undefined) {
          update.consumeAmount = row.consumeAmount
        }
        if (Object.keys(update).length > 0) {
          await writeItemUpdate(row.itemId, update, DEFAULT_LOCATION_ID, now)
        }
      }
      if (stockWrite && locationId != null) {
        for (const id of itemIds) {
          if (mergedIntoConversion.has(id)) continue
          // Without an amount the row's total cannot change: no reads, no log
          const before = amountWrite
            ? await getItemStock(id, locationId)
            : undefined
          // An amount write is a count; Target, Refill or Active here is not
          await upsertItemStock(
            id,
            locationId,
            stockValues,
            amountWrite ? { checkedAt: now } : {},
          )
          if (!amountWrite) continue
          const after = await getItemStock(id, locationId)
          if (!after) continue
          // Read AFTER the settings write above, as `updateItem` does
          const item = await db.items.get(id)
          const change = stockCountChange(before, after, item?.amountPerPackage)
          if (!change) continue
          await db.inventoryLogs.add({
            id: crypto.randomUUID(),
            itemId: id,
            locationId,
            // Both in PACKAGES, like a checkout row
            delta: change.delta,
            quantity: change.quantity,
            occurredAt: now,
            createdAt: now,
            logKey: STOCK_COUNT_LOG_KEY,
          })
        }
      }
      for (const [itemId, list] of conversionsByItem) {
        await writeStockConversions(itemId, list)
      }
      for (const update of recipeUpdates) {
        await db.recipes.update(update.recipeId, {
          items: update.items,
          updatedAt: now,
        })
      }
      // Consumable off: the picked items leave every recipe. AFTER the recipe
      // lists, so a list that still names an item cannot bring it back.
      if (settings.consumable === false) {
        for (const id of itemIds) await removeItemFromRecipes(id, now)
      }
    },
  )
}

export interface ShelfFilterPicksInput {
  itemId: string
  /** Tag ids to ADD — one per unmet tag axis. May be empty. */
  addTagIds: string[]
  /** Vendor ids to ADD — at most one, from the unmet vendor axis. May be empty. */
  addVendorIds: string[]
  /** The recipe to add the item to, when the recipe axis was unmet. */
  addRecipeId?: string
  /**
   * The item's new Consumable value, when the shelf's Consumable axis was
   * unmet. `false` also removes the item from every recipe. Absent or
   * `undefined`: the flag is not changed.
   */
  consumable?: boolean | undefined
  /**
   * Each location's numbers after "Mark as not consumable" (opened stock to
   * 0, whole-pack target and refill). Only with `consumable: false` (C27).
   * Finished rows from the caller: nothing is computed in the transaction.
   */
  stockConversions?: UnitSwitchBatchInput['stockConversions'] | undefined
}

/**
 * Applies a filter shelf's picks as ONE transaction: the item's tag/vendor ids and the
 * recipe's membership either both land or neither does.
 *
 * Modelled on `applyUnitSwitchBatch` above, with one deliberate difference: the current
 * rows are read INSIDE the transaction rather than passed in by the caller. The caller's
 * copies come from a React render closure, and two quick presses against a stale closure
 * would append a duplicate id — reading here makes the write idempotent regardless.
 *
 * `[db.items, db.itemStocks, db.recipes]`: the picker writes `Item.tagIds`,
 * `Item.vendorIds` and `Item.consumable` (GLOBAL Item fields), the stock rows of a
 * "Mark as not consumable" press (shelf consumable decision C25), and
 * `Recipe.items`.
 *
 * The order is the server's (decision C10): (1) the flag, with the tags and the
 * vendor in the same item write; (2) the stock conversions; (3) when the flag
 * becomes `false`, the item leaves every recipe; (4) the recipe pick, whose
 * check reads the NEW flag. So `consumable: true` with a recipe pick lets a
 * non-consumable item join it, and `consumable: false` with one is refused and
 * nothing is written.
 */
export async function applyShelfFilterPicksBatch(
  input: ShelfFilterPicksInput,
): Promise<void> {
  const conversions = input.stockConversions ?? []
  // The shelf write must not become a second, general stock writer (C27):
  // turning an item consumable changes no stock. Before the transaction, so
  // nothing is read or written.
  if (conversions.length > 0 && input.consumable !== false) {
    throw new Error(
      'applyShelfFilterPicksBatch: stockConversions need consumable: false',
    )
  }
  const now = new Date()
  await db.transaction(
    'rw',
    [db.items, db.itemStocks, db.recipes],
    async () => {
      const item = await db.items.get(input.itemId)
      if (!item) throw new Error(`Item not found: ${input.itemId}`)
      // The value the recipe check reads: the new one when this press sets it.
      const consumableAfter = input.consumable ?? isConsumable(item)

      // Union, not concat — re-pressing must not duplicate an id.
      const tagIds = [...new Set([...item.tagIds, ...input.addTagIds])]
      const vendorIds = [
        ...new Set([...(item.vendorIds ?? []), ...input.addVendorIds]),
      ]
      // `locationId` is inert here: none of `tagIds`, `vendorIds` and
      // `consumable` is a `StockFields` key, so `writeItemUpdate`'s stock branch
      // never fires. `DEFAULT_LOCATION_ID` only satisfies the signature —
      // passing an active location would falsely imply this write is
      // location-scoped, and it is not: all three are global `Item` fields. The
      // stock rows of a "Mark as not consumable" press are written next, each
      // at its own location.
      await writeItemUpdate(
        input.itemId,
        {
          tagIds,
          vendorIds,
          ...(input.consumable !== undefined
            ? { consumable: input.consumable }
            : {}),
        },
        DEFAULT_LOCATION_ID,
        now,
      )
      await writeStockConversions(input.itemId, conversions)
      // Only consumable items can be in a recipe.
      if (input.consumable === false) {
        await removeItemFromRecipes(input.itemId, now)
      }

      if (input.addRecipeId) {
        // Refused, not skipped: the same rule and the same reason as the
        // server's `applyShelfFilterPicks`. It throws inside the transaction,
        // so the flag, tag, vendor and stock writes above roll back with it.
        if (!consumableAfter) throw new NotConsumableError([input.itemId])
        const recipe = await db.recipes.get(input.addRecipeId)
        if (!recipe) throw new Error(`Recipe not found: ${input.addRecipeId}`)
        if (!recipe.items.some((ri) => ri.itemId === input.itemId)) {
          await db.recipes.update(input.addRecipeId, {
            items: [
              ...recipe.items,
              // `|| 1`, NOT `?? 1`: consumeAmount 0 is legitimate, and defaultAmount 0
              // means "optional, unchecked" in cooking — same operator and rationale as
              // RecipeDetailView.tsx:182.
              { itemId: input.itemId, defaultAmount: item.consumeAmount || 1 },
            ],
            updatedAt: now,
          })
        }
      }
    },
  )
}

/**
 * The item Recipes tab's Save in local mode: make `recipeIds` the exact set of
 * recipes that hold `itemId`, in ONE transaction. The local twin of the
 * server's `setItemRecipes` (`apps/server/src/resolvers/recipe.resolver.ts`),
 * with the same answers:
 *
 * | Case | Answer |
 * |---|---|
 * | a recipe not in the list holds the item | the item is removed from it |
 * | a recipe in the list does not hold it | the item is added, `defaultAmount` = `consumeAmount`, or 1 when that is not above 0 |
 * | a recipe in the list already holds it | not written; its amount stays |
 * | a missing item, a missing recipe id | throws; nothing is written |
 * | an ADD of a non-consumable item | throws `NotConsumableError`; nothing is written. A remove is allowed |
 * | nothing to add or remove | nothing is written; answers `[]` |
 *
 * Returns the recipes it changed, as written. Repeated ids are folded. Like
 * `applyShelfFilterPicksBatch` it reads the rows INSIDE the transaction, so a
 * stale render cannot add the item twice. Every await is a Dexie promise.
 */
export async function setItemRecipesBatch(
  itemId: string,
  recipeIds: readonly string[],
): Promise<Recipe[]> {
  const now = new Date()
  return db.transaction('rw', [db.items, db.recipes], async () => {
    const item = await db.items.get(itemId)
    if (!item) throw new Error(`Item not found: ${itemId}`)

    // The argument is a set: a repeated id is folded, not refused.
    const ids = [...new Set(recipeIds)]
    const wanted = await db.recipes.bulkGet(ids)
    const missing = ids.filter((_, i) => !wanted[i])
    if (missing.length > 0) {
      throw new Error(`Recipe not found: ${missing.join(', ')}`)
    }

    const holds = (recipe: Recipe) =>
      recipe.items.some((ri) => ri.itemId === itemId)
    const current = await db.recipes.filter(holds).toArray()
    const wantedIds = new Set(ids)
    const toRemove = current.filter((recipe) => !wantedIds.has(recipe.id))
    const toAdd = wanted.filter(
      (recipe): recipe is Recipe => !!recipe && !holds(recipe),
    )

    // Only an ADD is refused: a non-consumable item can still leave an old
    // recipe. Thrown before the first write.
    if (toAdd.length > 0 && !isConsumable(item)) {
      throw new NotConsumableError([itemId])
    }

    // The same rule as the server (owner answer 4A): the amount per use, or
    // 1 when that is 0. NOT `??`: 0 would make the link "optional" in cooking.
    const defaultAmount = item.consumeAmount > 0 ? item.consumeAmount : 1
    const changed: Recipe[] = []
    for (const recipe of toRemove) {
      const items = recipe.items.filter((ri) => ri.itemId !== itemId)
      await db.recipes.update(recipe.id, { items, updatedAt: now })
      changed.push(withNames({ ...recipe, items, updatedAt: now }))
    }
    for (const recipe of toAdd) {
      const items = [...recipe.items, { itemId, defaultAmount }]
      await db.recipes.update(recipe.id, { items, updatedAt: now })
      changed.push(withNames({ ...recipe, items, updatedAt: now }))
    }
    return changed
  })
}

export async function deleteItem(id: string): Promise<void> {
  // Delete all stock rows for this item (every location)
  await db.itemStocks.where('itemId').equals(id).delete()

  // Delete related inventory logs
  await db.inventoryLogs.where('itemId').equals(id).delete()

  // Delete related cart items
  await db.cartItems.where('itemId').equals(id).delete()

  // Its nutrients (Dexie v26, catalog templates plan task N2.1): the cloud
  // `ItemNutrient` goes by ON DELETE CASCADE
  await db.itemNutrients.where('itemId').equals(id).delete()

  // Its rejected template name proposals (Dexie v27, catalog templates plan
  // PR M2b), the names and the two unit fields: the cloud
  // `NameProposalRejection` goes by ON DELETE CASCADE
  await deleteNameProposalRejectionsOf('item', id)

  // Cascade: remove item from all recipes
  const recipes = await db.recipes
    .filter((recipe) => recipe.items.some((ri) => ri.itemId === id))
    .toArray()
  const now = new Date()
  for (const recipe of recipes) {
    await db.recipes.update(recipe.id, {
      items: recipe.items.filter((ri) => ri.itemId !== id),
      updatedAt: now,
    })
  }

  // Delete the item itself
  await db.items.delete(id)
}

// Per-item counts of the two families `removeItemFromLocation` cascades.
// Passing `locationId` scopes the count to that location using exactly the
// predicate the cascade deletes by, so the Stock tab's remove confirmation can
// state what disappears for the location it names. Omitting it counts every
// location (the original, item-global behaviour).
export async function getInventoryLogCountByItem(
  itemId: string,
  locationId?: string,
): Promise<number> {
  if (locationId === undefined) {
    return await db.inventoryLogs.where('itemId').equals(itemId).count()
  }
  // Logs predating the Location feature carry no locationId; treat an absent
  // one as the default location (same reading as getItemLogs / the cascade).
  return await db.inventoryLogs
    .where('itemId')
    .equals(itemId)
    .filter((log) => (log.locationId ?? DEFAULT_LOCATION_ID) === locationId)
    .count()
}

export async function getCartItemCountByItem(
  itemId: string,
  locationId?: string,
): Promise<number> {
  if (locationId === undefined) {
    return await db.cartItems.where('itemId').equals(itemId).count()
  }
  return await db.cartItems
    .where('itemId')
    .equals(itemId)
    .filter((ci) => parseCartId(ci.cartId).locationId === locationId)
    .count()
}

// InventoryLog operations
type CreateLogInput = {
  itemId: string
  locationId?: string
  delta: number
  quantity: number // final total in package units — provided by caller, not derived from log history
  occurredAt: Date
  note?: string
  logKey?: string
  logParams?: Record<string, unknown>
}

export async function addInventoryLog(
  input: CreateLogInput,
): Promise<InventoryLog> {
  const now = new Date()

  const log: InventoryLog = {
    id: crypto.randomUUID(),
    itemId: input.itemId,
    locationId: input.locationId ?? DEFAULT_LOCATION_ID,
    delta: input.delta,
    quantity: input.quantity,
    occurredAt: input.occurredAt,
    createdAt: now,
  }
  if (input.note) log.note = input.note
  if (input.logKey) log.logKey = input.logKey
  if (input.logParams) log.logParams = input.logParams

  await db.inventoryLogs.add(log)
  return log
}

// Logs for an item scoped to a location. Older logs predating the location
// feature carry locationId === DEFAULT_LOCATION_ID (set by the v15 migration).
export async function getItemLogs(
  itemId: string,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<InventoryLog[]> {
  const logs = await db.inventoryLogs
    .where('itemId')
    .equals(itemId)
    .sortBy('occurredAt')
  return logs.filter(
    (log) => (log.locationId ?? DEFAULT_LOCATION_ID) === locationId,
  )
}

export async function getCurrentQuantity(
  itemId: string,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<number> {
  const logs = await getItemLogs(itemId, locationId)
  return logs.reduce((sum, log) => sum + log.delta, 0)
}

export async function getLastPurchaseDate(
  itemId: string,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<Date | null> {
  // The newest row at this location that ADDED stock, of any kind: a
  // checkout, a stock count that raised the amount, or an old row with no
  // `logKey`. A row that lowered or kept the amount never counts. So "last
  // purchased" really means "last restocked": it drives the "days from
  // purchase" expiry and the Purchased sort. Owner decision 2026-11-26
  // (`docs/features/items/2026-11-26-expiry-from-last-restock-design.md`),
  // which reverses option A of the 2026-11-25 design (stock counts skipped).
  // The server's `lastPurchaseDates` applies the same rule.
  //
  // Since move stock M2: a `move` row into this location gives the purchase
  // date it carries (`logParams.purchasedAt`), not the time of the move, so
  // moved stock keeps counting from its real purchase. `newestPurchaseDate`
  // (`@p1i/types`) is the ONE rule; the server's `lastPurchaseDatesAt` uses it
  // too (move stock design 3.2).
  return newestPurchaseDate(await getItemLogs(itemId, locationId))
}

// ── Move stock (move stock plan M2.1) ──
//
// The local twin of the server's `moveStock` (`apps/server/src/lib/moveStock.ts`;
// design `docs/features/locations/2026-12-28-move-stock-design.md`), with the
// same refusals (`MoveStockError`, `lib/moveStock.ts`) and the same date rule
// (`movedStockDate`). No roles: local mode has none. One `rw` transaction, so
// a refusal or a failed write leaves both rows and the logs as they were.
//
// Both rows get `lastCheckedAt` (design 2.5, MQ7), as on the server.
export type MoveStockInput = {
  itemId: string
  fromLocationId: string
  toLocationId: string
  packedQuantity: number
  unpackedQuantity: number
  /** The source row's `updatedAt` the dialog showed. */
  fromBaseUpdatedAt: Date | string
  /** The target row's `updatedAt` the dialog showed; `null` = it had no row. */
  toBaseUpdatedAt: Date | string | null
  dateChoice?: MoveDateChoice | null
  newTargetQuantity?: number
  newRefillThreshold?: number
  makeActive?: boolean
}

const timeOf = (value: Date | string) => new Date(value).getTime()

function checkMoveInput(input: MoveStockInput): void {
  const amounts = [
    input.packedQuantity,
    input.unpackedQuantity,
    ...[input.newTargetQuantity, input.newRefillThreshold].filter(
      (v): v is number => v != null,
    ),
  ]
  if (!amounts.every((v) => Number.isFinite(v) && v >= 0)) {
    throw new MoveStockError(
      MOVE_REASONS.INVALID_AMOUNT,
      'Amounts must be numbers of 0 or more.',
    )
  }
  if (input.packedQuantity === 0 && input.unpackedQuantity === 0) {
    throw new MoveStockError(
      MOVE_REASONS.NOTHING_TO_MOVE,
      'Set an amount to move.',
    )
  }
  if (input.fromLocationId === input.toLocationId) {
    throw new MoveStockError(
      MOVE_REASONS.SAME_LOCATION,
      'The two locations are the same.',
    )
  }
}

export async function moveStock(
  input: MoveStockInput,
): Promise<{ from: ItemStock; to: ItemStock }> {
  checkMoveInput(input)
  const { itemId, fromLocationId: fromId, toLocationId: toId } = input
  const stockChanged = () =>
    new MoveStockError(
      MOVE_REASONS.STOCK_CHANGED,
      'The stock changed after it was loaded. Check it and move again.',
    )

  return db.transaction(
    'rw',
    [db.items, db.itemStocks, db.inventoryLogs, db.locations],
    async () => {
      const [item, source, target, fromLocation, toLocation] =
        await Promise.all([
          db.items.get(itemId),
          getItemStock(itemId, fromId),
          getItemStock(itemId, toId),
          db.locations.get(fromId),
          db.locations.get(toId),
        ])
      if (!item || !fromLocation || !toLocation) throw stockChanged()
      // The rows must be the ones the dialog showed (design 4)
      if (
        !source ||
        source.updatedAt.getTime() !== timeOf(input.fromBaseUpdatedAt)
      ) {
        throw stockChanged()
      }
      if (
        input.toBaseUpdatedAt === null
          ? target !== undefined
          : !target ||
            target.updatedAt.getTime() !== timeOf(input.toBaseUpdatedAt)
      ) {
        throw stockChanged()
      }
      if (
        input.packedQuantity > source.packedQuantity ||
        input.unpackedQuantity > source.unpackedQuantity
      ) {
        throw new MoveStockError(
          MOVE_REASONS.NOT_ENOUGH_STOCK,
          'There is not that much stock to move.',
        )
      }

      // The date the target gets (design 2.3)
      const mode = inferExpirationMode({
        ...(item.expirationMode ? { expirationMode: item.expirationMode } : {}),
        ...(item.estimatedDueDays != null
          ? { estimatedDueDays: item.estimatedDueDays }
          : {}),
        ...(source.dueDate ? { dueDate: source.dueDate } : {}),
      })
      const targetHolds =
        target !== undefined &&
        (target.packedQuantity > 0 || target.unpackedQuantity > 0)
      const dateInput = { targetHolds, choice: input.dateChoice ?? null }
      const dueDate =
        mode === 'date'
          ? movedStockDate({
              ...dateInput,
              targetDate: target?.dueDate ?? null,
              movedDate: source.dueDate ?? null,
            })
          : undefined
      const purchasedAt =
        mode === 'days from purchase'
          ? movedStockDate({
              ...dateInput,
              targetDate: newestPurchaseDate(await getItemLogs(itemId, toId)),
              movedDate: newestPurchaseDate(await getItemLogs(itemId, fromId)),
            })
          : null

      const now = new Date()
      const perPackage =
        item.amountPerPackage != null
          ? { amountPerPackage: item.amountPerPackage }
          : {}
      const totalOf = (packedQuantity: number, unpackedQuantity: number) =>
        getPackedTotal({ packedQuantity, unpackedQuantity, ...perPackage })

      const from: ItemStock = {
        ...source,
        packedQuantity: source.packedQuantity - input.packedQuantity,
        unpackedQuantity: source.unpackedQuantity - input.unpackedQuantity,
        // Checked at both places (move stock design 2.5, MQ7)
        lastCheckedAt: now,
        updatedAt: now,
      }
      const packedAfter = (target?.packedQuantity ?? 0) + input.packedQuantity
      const unpackedAfter =
        (target?.unpackedQuantity ?? 0) + input.unpackedQuantity
      const to: ItemStock = target
        ? {
            ...target,
            packedQuantity: packedAfter,
            unpackedQuantity: unpackedAfter,
            ...(input.makeActive ? { isActive: true } : {}),
            lastCheckedAt: now,
            updatedAt: now,
          }
        : {
            ...ZERO_STOCK,
            id: crypto.randomUUID(),
            itemId,
            locationId: toId,
            packedQuantity: packedAfter,
            unpackedQuantity: unpackedAfter,
            targetQuantity: input.newTargetQuantity ?? 0,
            refillThreshold: input.newRefillThreshold ?? 0,
            isActive: true,
            lastCheckedAt: now,
            createdAt: now,
            updatedAt: now,
          }
      if (dueDate !== undefined) {
        if (dueDate) to.dueDate = dueDate
        else delete to.dueDate
      }
      await db.itemStocks.put(from)
      await db.itemStocks.put(to)

      // Both in PACKAGES, like every log row (design 3.1)
      const moved = totalOf(input.packedQuantity, input.unpackedQuantity)
      const outParams: MoveOutLogParams = {
        toLocationId: toId,
        toLocationName: toLocation.name,
      }
      const inParams: MoveInLogParams = {
        fromLocationId: fromId,
        fromLocationName: fromLocation.name,
        ...(purchasedAt ? { purchasedAt: purchasedAt.toISOString() } : {}),
      }
      await addInventoryLog({
        itemId,
        locationId: fromId,
        delta: -moved,
        quantity: totalOf(from.packedQuantity, from.unpackedQuantity),
        occurredAt: now,
        logKey: MOVE_LOG_KEY,
        logParams: outParams,
      })
      await addInventoryLog({
        itemId,
        locationId: toId,
        delta: moved,
        quantity: totalOf(to.packedQuantity, to.unpackedQuantity),
        occurredAt: now,
        logKey: MOVE_LOG_KEY,
        logParams: inParams,
      })
      return { from, to }
    },
  )
}

// TagType operations
export async function createTagType(
  input: NameInput & { color?: TagColor },
): Promise<TagType> {
  const tagType: TagType = {
    id: crypto.randomUUID(),
    ...namesForCreate(input),
    color: input.color || TagColor.blue,
  }
  await db.tagTypes.add(tagType)
  return tagType
}

export async function getAllTagTypes(): Promise<TagType[]> {
  return (await db.tagTypes.toArray()).map(withNames)
}

export async function updateTagType(
  id: string,
  updates: Partial<Omit<TagType, 'id'>>,
): Promise<void> {
  await db.tagTypes.update(
    id,
    await withNameUpdate(updates, () => db.tagTypes.get(id)),
  )
}

export async function deleteTagType(id: string): Promise<void> {
  const tags = await db.tags.where('typeId').equals(id).toArray()
  for (const tag of tags) {
    await deleteTag(tag.id)
  }
  // Its rejected template name proposals (Dexie v27, plan PR M2b)
  await deleteNameProposalRejectionsOf('tagType', id)
  await db.tagTypes.delete(id)
}

// Tag operations
type CreateTagInput = Omit<Tag, 'id' | 'name' | 'names'> & NameInput

export async function createTag(input: CreateTagInput): Promise<Tag> {
  const { name: _name, names: _names, description, ...rest } = input
  const tag: Tag = {
    ...rest,
    ...descriptionForCreate(description),
    ...namesForCreate(input),
    id: crypto.randomUUID(),
  }
  await db.tags.add(tag)
  return tag
}

export async function getAllTags(): Promise<Tag[]> {
  return (await db.tags.toArray()).map(withNames)
}

export async function getTagsByType(typeId: string): Promise<Tag[]> {
  return (await db.tags.where('typeId').equals(typeId).toArray()).map(withNames)
}

export async function updateTag(
  id: string,
  tagUpdates: Partial<Omit<Tag, 'id'>> & { parentId?: string | undefined },
): Promise<void> {
  const updates = (await withNameUpdate(tagUpdates, () =>
    db.tags.get(id),
  )) as Partial<Omit<Tag, 'id'>> & { parentId?: string | undefined }
  // If parentId is explicitly passed as undefined, delete the field from the
  // record. The `modify` below does that. (An older comment said Dexie's
  // `update` with `undefined` keeps the key. That is false: `update` deletes a
  // key set to `undefined`, which `writeItemUpdate` relies on to clear a unit
  // mirror, and the operations tests pin it. The `modify` path is kept as it
  // is; it gives the same row.)
  if ('parentId' in updates && updates.parentId === undefined) {
    const { parentId: _removed, ...rest } = updates
    if (Object.keys(rest).length > 0) {
      await db.tags.update(id, rest)
    }
    await db.tags
      .where('id')
      .equals(id)
      .modify((t: Tag & { parentId?: string }) => {
        delete t.parentId
      })
  } else {
    await db.tags.update(id, updates)
  }
}

export async function deleteTag(id: string): Promise<void> {
  const items = await db.items
    .filter((item) => item.tagIds.includes(id))
    .toArray()
  const now = new Date()
  for (const item of items) {
    await db.items.update(item.id, {
      tagIds: item.tagIds.filter((tagId) => tagId !== id),
      updatedAt: now,
    })
  }
  // Its rejected template name proposals (Dexie v27, plan PR M2b)
  await deleteNameProposalRejectionsOf('tag', id)
  await db.tags.delete(id)
}

export async function getItemCountByTag(tagId: string): Promise<number> {
  const items = await db.items
    .filter((item) => item.tagIds.includes(tagId))
    .count()
  return items
}

/**
 * The direct item count of every tag, in one pass over the items. The same
 * count as `getItemCountByTag`, for every tag at once. A tag with no item is
 * not in the map (the cloud query answers the same way).
 */
export async function getItemCountsByTag(): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  await db.items.each((item) => {
    // A Set, so a tag id written twice on one item counts once, like the
    // cloud `ItemTag` table, whose key is (itemId, tagId)
    for (const tagId of new Set(item.tagIds)) {
      counts.set(tagId, (counts.get(tagId) ?? 0) + 1)
    }
  })
  return counts
}

export async function getItemCountByVendor(vendorId: string): Promise<number> {
  return db.items
    .filter((item) => item.vendorIds?.includes(vendorId) ?? false)
    .count()
}

export async function getTagCountByType(typeId: string): Promise<number> {
  return db.tags.where('typeId').equals(typeId).count()
}

// ShoppingCart operations
//
// Carts are per (location × vendor); the cart id is `${locationId}:${vendorId|'no-vendor'}`.
// All cart reads/writes take the active locationId (defaulting to 'local').
// Pure read — does not create the cart if missing. Cart rows for a location
// are created up front by `bootstrapCarts` (called from `ActiveLocationProvider`
// whenever the active location changes), not lazily from a read path. This
// keeps `getCart` safe to call from TanStack Query `queryFn`s without side
// effects.
export async function getCart(
  vendorId: string | null = null,
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<ShoppingCart | undefined> {
  const cartId = cartIdFor(locationId, vendorId)
  return db.shoppingCarts.get(cartId)
}

// All carts for a location (one per vendor + the no-vendor cart).
export async function getAllCarts(
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<ShoppingCart[]> {
  const prefix = `${locationId}:`
  return (await db.shoppingCarts.toArray()).filter((c) =>
    c.id.startsWith(prefix),
  )
}

/**
 * The carts of one vendor, one per location, from the rows that exist. Filters
 * by `parseCartId`, never by a text prefix.
 */
export async function getCartsOfVendor(
  vendorId: string,
): Promise<ShoppingCart[]> {
  return (await db.shoppingCarts.toArray()).filter(
    (c) => parseCartId(c.id).vendorId === vendorId,
  )
}

export async function getLastPurchasedByVendor(
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<Map<string | null, Date | null>> {
  const carts = await getAllCarts(locationId)
  const result = new Map<string | null, Date | null>()
  for (const cart of carts) {
    const { vendorId } = parseCartId(cart.id)
    result.set(vendorId, cart.lastPurchasedAt ?? null)
  }
  return result
}

export async function addToCart(
  cartId: string,
  itemId: string,
  quantity: number,
): Promise<CartItem> {
  // One `rw` transaction for the read AND the write (households H3b task B.8).
  // IndexedDB runs two read-write transactions on the same table one after the
  // other, so a second call reads the row the first one wrote and adds to it.
  // Without the transaction both calls could read "no row" and both create
  // one: before Dexie version 20 that left two rows for one item, and since
  // version 20 the unique index `&[cartId+itemId]` makes the second `add`
  // throw a `ConstraintError`.
  return db.transaction('rw', db.cartItems, async () => {
    const existing = await db.cartItems
      .where('[cartId+itemId]')
      .equals([cartId, itemId])
      .first()

    if (existing) {
      await db.cartItems.update(existing.id, {
        quantity: existing.quantity + quantity,
      })
      return { ...existing, quantity: existing.quantity + quantity }
    }

    const cartItem: CartItem = {
      id: crypto.randomUUID(),
      cartId,
      itemId,
      quantity,
    }
    await db.cartItems.add(cartItem)
    return cartItem
  })
}

export async function updateCartItem(
  cartItemId: string,
  quantity: number,
): Promise<void> {
  await db.cartItems.update(cartItemId, { quantity })
}

export async function removeFromCart(cartItemId: string): Promise<void> {
  await db.cartItems.delete(cartItemId)
}

export async function getCartItems(cartId: string): Promise<CartItem[]> {
  return db.cartItems.where('cartId').equals(cartId).toArray()
}

export interface CheckoutOptions {
  /**
   * Clear the cart note (the location × vendor note, decision L11): the
   * `updatedAt` of the note the dialog showed. The note is deleted only when
   * its time still equals it, so a note changed after the dialog opened is
   * kept, with no error. Left out: the note stays (the default).
   */
  clearNoteUpdatedAt?: Date
}

/** A cook named a place outside the location's tree. */
export class LocationNotInTreeError extends Error {
  constructor(locationId: string) {
    super(`Location ${locationId} is not in the same location tree`)
    this.name = 'LocationNotInTreeError'
  }
}

/** Throws `LocationNotInTreeError` when a place is not in `locationId`'s tree. */
async function requireLocalPlacesInTree(
  locationId: string,
  places: Iterable<string>,
): Promise<void> {
  const others = [...new Set(places)].filter((id) => id !== locationId)
  if (others.length === 0) return
  const rows = await db.locations.toArray()
  const top = topOf(rows, locationId)
  for (const place of others) {
    if (!rows.some((row) => row.id === place) || topOf(rows, place) !== top) {
      throw new LocationNotInTreeError(place)
    }
  }
}

export async function checkout(
  cartId: string,
  logDescriptor?: { logKey?: string; logParams?: Record<string, unknown> },
  options: CheckoutOptions = {},
): Promise<void> {
  // The cart id encodes the location; stock writes + logs target that
  // location. On the total view too: new stock never goes to a sub-location
  // (owner answer of 2026-12-28 on PR #749).
  const { locationId } = parseCartId(cartId)
  const cartItems = await getCartItems(cartId)
  const now = new Date()
  const buyingItems = cartItems.filter((ci) => ci.quantity > 0)

  for (const cartItem of buyingItems) {
    const stock = await getItemStock(cartItem.itemId, locationId)
    // Stock the item in this location if it isn't yet. Copy-on-add zeroes only
    // the two QUANTITIES — `targetQuantity`, `refillThreshold` and `dueDate`
    // are INHERITED from a source row (the default location's, else the item's
    // most recently updated), and everything opens at 0 only when the item is
    // stocked nowhere at all. See `addItemToLocation` above.
    //
    // The new row is always active (`isActive: true`, owner answer Q1), also
    // when the source row is turned off and when no target is inherited.
    // Inheriting the target still matters: without it the bought item would
    // have no target here, so the user would never be prompted to buy it
    // again. Cloud `checkout` opened rows at target 0 until 2026-10-07 — see
    // `ensureStockAtLocation` in apps/server/src/lib/itemStockWrite.ts.
    // (Until Dexie v22, `targetQuantity === 0` was itself the "inactive here"
    // marker; since v22 the `isActive` switch is.)
    //
    // This keeps checkout robust even for items not previously stocked here.
    const base = stock ?? (await addItemToLocation(cartItem.itemId, locationId))
    // `amountPerPackage` is a global Item field since v16 — the stock row alone
    // cannot convert an unpacked measurement quantity into packs.
    const item = await db.items.get(cartItem.itemId)
    const finalQuantity =
      getPackedTotal({
        packedQuantity: base.packedQuantity,
        unpackedQuantity: base.unpackedQuantity,
        ...(item?.amountPerPackage !== undefined
          ? { amountPerPackage: item.amountPerPackage }
          : {}),
      }) + cartItem.quantity
    // A purchase is a count (owner answer 18), as cloud's `checkout`
    await upsertItemStock(
      cartItem.itemId,
      locationId,
      { packedQuantity: base.packedQuantity + cartItem.quantity },
      { checkedAt: new Date() },
    )
    await addInventoryLog({
      itemId: cartItem.itemId,
      locationId,
      delta: cartItem.quantity,
      quantity: finalQuantity,
      occurredAt: now,
      ...(logDescriptor?.logKey ? { logKey: logDescriptor.logKey } : {}),
      ...(logDescriptor?.logParams
        ? { logParams: logDescriptor.logParams }
        : {}),
    })
  }

  await db.shoppingCarts.update(cartId, { lastPurchasedAt: now })
  await db.cartItems
    .where('cartId')
    .equals(cartId)
    .filter((ci) => ci.quantity > 0)
    .delete()

  const clearAt = options.clearNoteUpdatedAt
  if (clearAt) {
    const targetKey = noteTargetKey(noteTargetOfCart(cartId))
    await db.transaction('rw', db.locationNotes, async () => {
      const note = await db.locationNotes.get({ locationId, targetKey })
      if (note && note.updatedAt.getTime() === clearAt.getTime()) {
        await db.locationNotes.delete(note.id)
      }
    })
  }
}

export async function abandonCart(cartId: string): Promise<void> {
  await db.cartItems.where('cartId').equals(cartId).delete()
}

// Ensure the no-vendor + per-vendor carts exist for a location.
export async function bootstrapCarts(
  locationId: string = DEFAULT_LOCATION_ID,
): Promise<void> {
  const vendors = await db.vendors.toArray()
  const existingCarts = new Set(
    (await db.shoppingCarts.toArray()).map((c) => c.id),
  )

  const noVendorId = cartIdFor(locationId, null)
  if (!existingCarts.has(noVendorId)) {
    await db.shoppingCarts.put({ id: noVendorId })
  }

  for (const vendor of vendors) {
    const cartId = cartIdFor(locationId, vendor.id)
    if (!existingCarts.has(cartId)) {
      await db.shoppingCarts.put({ id: cartId })
    }
  }
}

/**
 * Saves the description and links of one cart (a vendor at a location). The
 * local twin of the server's `setCartDescription` (design 6.1).
 *
 * | Input | Stored |
 * |---|---|
 * | `description` absent | kept |
 * | `description` blank | the key is deleted |
 * | `description` over 1000 code points | throws `TextTooLongError` |
 * | `links` absent or `null` | kept |
 * | `links` `[]` | cleared |
 * | a broken link | throws `LinksInvalidError` |
 *
 * A missing cart row is created, but not when there is nothing to store (no text
 * and no link): then no row is written, as on the server (design 5.3 step 5).
 * A missing vendor throws, and so does the "no vendor" cart: it never has a
 * description (decision Q1). Nothing is written when a check fails. Returns the
 * saved row.
 */
export async function setCartDescription(
  locationId: string,
  vendorId: string,
  input: {
    description?: string | null
    links?: readonly LinkInputLike[] | null
  },
): Promise<ShoppingCart> {
  const cartId = cartIdFor(locationId, vendorId)
  return db.transaction('rw', [db.shoppingCarts, db.vendors], async () => {
    if (!(await db.vendors.get(vendorId))) {
      throw new Error(`Vendor not found: ${vendorId}`)
    }
    // Check before any write: a refusal leaves the row as it was.
    const text =
      input.description === undefined ? undefined : cleanText(input.description)
    const links =
      input.links === undefined || input.links === null
        ? undefined
        : linksForLocalWrite(input.links, 'cart')
    const stored = await db.shoppingCarts.get(cartId)
    if (!stored && !text && !links?.length) return { id: cartId }
    const { description: kept, ...rest } = stored ?? { id: cartId }
    const description = text === undefined ? kept : (text ?? undefined)
    const next: ShoppingCart = {
      ...rest,
      ...(description === undefined ? {} : { description }),
      ...(links === undefined ? {} : { links }),
    }
    await db.shoppingCarts.put(next)
    return next
  })
}

// Migration helper: move color from Tags to TagTypes
export async function migrateTagColorsToTypes(): Promise<void> {
  const tagTypes = await getAllTagTypes()

  for (const tagType of tagTypes) {
    // Skip if TagType already has a color
    if (tagType.color) continue

    // Find the first tag of this type that has a color (from old data)
    const tags = await getTagsByType(tagType.id)
    const tagWithColor = tags.find(
      (tag: Tag & { color?: TagColor }) =>
        (tag as Tag & { color?: TagColor }).color,
    )

    if (tagWithColor) {
      const color = (tagWithColor as Tag & { color?: TagColor }).color
      if (color) {
        await updateTagType(tagType.id, { color })
      }
    }
  }
}

// Migration helper: convert legacy x-tint TagType colors to bold x colors
export async function migrateTagColorTints(): Promise<void> {
  const tintToBase: Record<string, string> = {
    // Legacy -tint suffix (pre-redesign naming)
    'red-tint': 'rose',
    'orange-tint': 'orange',
    'amber-tint': 'orange',
    'yellow-tint': 'orange',
    'green-tint': 'green',
    'teal-tint': 'teal',
    'blue-tint': 'blue',
    'indigo-tint': 'indigo',
    'purple-tint': 'purple',
    'pink-tint': 'pink',
    // Legacy -inverse suffix (previous redesign iteration)
    'red-inverse': 'rose',
    'orange-inverse': 'orange',
    'amber-inverse': 'orange',
    'yellow-inverse': 'orange',
    'green-inverse': 'green',
    'teal-inverse': 'teal',
    'blue-inverse': 'blue',
    'indigo-inverse': 'indigo',
    'purple-inverse': 'purple',
    'pink-inverse': 'pink',
    'brown-inverse': 'brown',
    'cyan-inverse': 'cyan',
    'rose-inverse': 'rose',
    // Obsolete colors (removed from 10-hue system) → nearest equivalent
    red: 'rose',
    amber: 'orange',
    yellow: 'orange',
    lime: 'green',
  }

  const tagTypes = await getAllTagTypes()
  const toUpdate = tagTypes.filter((tt) => tintToBase[tt.color])

  if (toUpdate.length > 0) {
    await db.tagTypes.bulkPut(
      toUpdate.map((tt) => ({
        ...tt,
        color: tintToBase[tt.color] as TagColor,
      })),
    )
  }
}

// Vendor operations
export async function getVendors(): Promise<Vendor[]> {
  return (await db.vendors.toArray()).map(withVendorRow)
}

// `nameOrNames`: a names map (the web's create paths, since catalog names
// PR 5), one old `name` (imports and tests), or both as a `NameInput` (onboarding: both template names, and the name in
// the onboarding language as the mirror).
export async function createVendor(
  nameOrNames: string | LocalizedNames | NameInput,
  locationId: string = DEFAULT_LOCATION_ID,
  // The vendor's links (catalog templates plan task L2.2); each needs a kind
  { links }: { links?: readonly LinkInputLike[] } = {},
): Promise<Vendor> {
  const vendor: Vendor = {
    id: crypto.randomUUID(),
    ...namesForCreate(
      typeof nameOrNames === 'string'
        ? { name: nameOrNames }
        : 'names' in nameOrNames || 'name' in nameOrNames
          ? (nameOrNames as NameInput)
          : { names: nameOrNames as LocalizedNames },
    ),
    links: linksForLocalWrite(links ?? [], 'vendor'),
    createdAt: new Date(),
  }
  await db.vendors.add(vendor)
  // Pre-create the vendor's cart for the active location so it shows up on the
  // shopping index immediately. Carts for other locations are created by
  // `bootstrapCarts`, called from `ActiveLocationProvider` whenever the
  // active location changes — not lazily from a read path (see `getCart`).
  await db.shoppingCarts.put({ id: cartIdFor(locationId, vendor.id) })
  return vendor
}

export async function updateVendor(
  id: string,
  updates: Partial<Omit<Vendor, 'id'>>,
): Promise<void> {
  const fields = await withLinksUpdate(
    await withNameUpdate(updates, () => db.vendors.get(id)),
    () => db.vendors.get(id),
    'vendor',
  )
  // The routed keys are the vendor's own fields; Dexie's key-path index
  // signature (`links.${number}`) cannot be checked against a plain record.
  await db.vendors.update(id, fields as Partial<Vendor>)
}

export async function deleteVendor(id: string): Promise<void> {
  // One `rw` transaction (notes plan T9): the notes and the row go
  // together, or neither goes.
  await db.transaction(
    'rw',
    [
      db.items,
      db.shoppingCarts,
      db.cartItems,
      db.locationNotes,
      db.nameProposalRejections,
      db.vendors,
    ],
    async () => {
      const items = await db.items
        .filter((item) => item.vendorIds?.includes(id) ?? false)
        .toArray()
      const now = new Date()
      for (const item of items) {
        await db.items.update(item.id, {
          vendorIds: item.vendorIds?.filter((vid) => vid !== id) ?? [],
          updatedAt: now,
        })
      }
      // Delete this vendor's carts + cart items across every location. Cart ids are
      // `${locationId}:${vendorId}`, so match on the `:<vendorId>` suffix.
      const suffix = `:${id}`
      const vendorCarts = (await db.shoppingCarts.toArray()).filter((c) =>
        c.id.endsWith(suffix),
      )
      for (const cart of vendorCarts) {
        await db.cartItems.where('cartId').equals(cart.id).delete()
        await db.shoppingCarts.delete(cart.id)
      }
      await deleteNotesOfTarget({ kind: 'vendor', id })
      // Its rejected template name proposals (Dexie v27, plan PR M2b)
      await deleteNameProposalRejectionsOf('vendor', id)
      await db.vendors.delete(id)
    },
  )
}

// Recipe operations

export async function getRecipes(): Promise<Recipe[]> {
  return (await db.recipes.toArray()).map(withNames)
}

export async function getRecipe(id: string): Promise<Recipe | undefined> {
  const recipe = await db.recipes.get(id)
  return recipe && withNames(recipe)
}

export async function createRecipe(
  input: NameInput & { items?: RecipeItem[] },
): Promise<Recipe> {
  const now = new Date()
  const recipe: Recipe = {
    id: crypto.randomUUID(),
    ...namesForCreate(input),
    items: input.items ?? [],
    createdAt: now,
    updatedAt: now,
  }
  await db.transaction('rw', [db.items, db.recipes], async () => {
    // A new recipe holds no link yet, so every non-consumable item is refused.
    refuseAttached(
      recipe.items,
      await nonConsumableIdsIn(recipe.items.map((ri) => ri.itemId)),
      new Set(),
    )
    await db.recipes.add(recipe)
  })
  return recipe
}

export async function updateRecipe(
  id: string,
  updates: Partial<Omit<Recipe, 'id' | 'createdAt'>>,
): Promise<void> {
  await db.transaction('rw', [db.items, db.recipes], async () => {
    if (updates.items) {
      const current = await db.recipes.get(id)
      refuseAttached(
        updates.items,
        await nonConsumableIdsIn(updates.items.map((ri) => ri.itemId)),
        new Set(current?.items.map((ri) => ri.itemId) ?? []),
      )
    }
    const fields = await withNameUpdate(updates, () => db.recipes.get(id))
    await db.recipes.update(id, { ...fields, updatedAt: new Date() })
  })
}

export async function updateRecipeLastCookedAt(id: string): Promise<void> {
  await db.recipes.update(id, { lastCookedAt: new Date() })
}

export async function deleteRecipe(id: string): Promise<void> {
  // One `rw` transaction (notes plan T9): the notes and the row go
  // together, or neither goes.
  await db.transaction(
    'rw',
    [db.locationNotes, db.nameProposalRejections, db.recipes],
    async () => {
      await deleteNotesOfTarget({ kind: 'recipe', id })
      // Its rejected name proposals (Dexie v27, plan PR M2b)
      await deleteNameProposalRejectionsOf('recipe', id)
      await db.recipes.delete(id)
    },
  )
}

type ConsumeRecipesBatchInput = {
  occurredAt: Date
  locationId?: string
  recipeIds: string[]
  items: Array<{
    itemId: string
    packedQuantity: number
    unpackedQuantity: number
    delta: number
    quantity: number
    note?: string
    logKey?: string
    logParams?: Record<string, unknown>
    /** The place it is taken from (sub-locations plan PR W2b, N6): a place
     * in `locationId`'s tree. Left out: `locationId`. */
    locationId?: string
  }>
}

export async function consumeRecipesBatch(
  input: ConsumeRecipesBatchInput,
): Promise<void> {
  const cookLocationId = input.locationId ?? DEFAULT_LOCATION_ID
  await db.transaction(
    'rw',
    [db.items, db.itemStocks, db.inventoryLogs, db.recipes, db.locations],
    async () => {
      // Every place is in the cook's tree. Checked before the first write,
      // so a refused cook writes nothing.
      await requireLocalPlacesInTree(
        cookLocationId,
        input.items.map((i) => i.locationId ?? cookLocationId),
      )
      // Cooking is only for consumable items. Checked before the first
      // write, so a refused cook writes nothing.
      const blocked = await nonConsumableIdsIn(input.items.map((i) => i.itemId))
      if (blocked.size > 0) throw new NotConsumableError([...blocked])
      for (const item of input.items) {
        // Write the consumed quantities to the item's stock at its place.
        const locationId = item.locationId ?? cookLocationId
        const existing = await db.itemStocks
          .where('[itemId+locationId]')
          .equals([item.itemId, locationId])
          .first()
        const now = input.occurredAt
        if (existing) {
          await db.itemStocks.put({
            ...existing,
            packedQuantity: item.packedQuantity,
            unpackedQuantity: item.unpackedQuantity,
            // A cook is a count, as cloud's `consumeRecipes`
            lastCheckedAt: new Date(),
            updatedAt: now,
          })
        } else {
          await db.itemStocks.add({
            ...ZERO_STOCK,
            // A new row is active (owner answer Q1); see `upsertItemStock`.
            isActive: true,
            id: crypto.randomUUID(),
            itemId: item.itemId,
            locationId,
            packedQuantity: item.packedQuantity,
            unpackedQuantity: item.unpackedQuantity,
            lastCheckedAt: new Date(),
            createdAt: now,
            updatedAt: now,
          })
        }
        await db.inventoryLogs.add({
          id: crypto.randomUUID(),
          itemId: item.itemId,
          locationId,
          delta: item.delta,
          quantity: item.quantity,
          occurredAt: input.occurredAt,
          createdAt: input.occurredAt,
          ...(item.note ? { note: item.note } : {}),
          ...(item.logKey ? { logKey: item.logKey } : {}),
          ...(item.logParams ? { logParams: item.logParams } : {}),
        })
      }
      for (const recipeId of input.recipeIds) {
        await db.recipes.update(recipeId, { lastCookedAt: input.occurredAt })
      }
    },
  )
}

export async function getItemCountByRecipe(recipeId: string): Promise<number> {
  const recipe = await db.recipes.get(recipeId)
  return recipe?.items.length ?? 0
}

// Shelf operations

export async function listShelves(): Promise<Shelf[]> {
  return (await db.shelves.orderBy('order').toArray()).map(withNames)
}

export async function getShelf(id: string): Promise<Shelf | undefined> {
  const shelf = await db.shelves.get(id)
  return shelf && withNames(shelf)
}

export async function createShelf(
  data: Omit<Shelf, 'id' | 'createdAt' | 'updatedAt' | 'name' | 'names'> &
    NameInput,
): Promise<Shelf> {
  const now = new Date()
  const { name: _name, names: _names, description, ...rest } = data
  const shelf: Shelf = {
    ...rest,
    ...descriptionForCreate(description),
    ...namesForCreate(data),
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  }
  await db.shelves.add(shelf)
  return shelf
}

export async function updateShelf(
  id: string,
  data: Partial<Omit<Shelf, 'id' | 'createdAt'>>,
): Promise<Shelf> {
  const fields = await withNameUpdate(data, () => db.shelves.get(id))
  await db.shelves.update(id, { ...fields, updatedAt: new Date() })
  const updated = await db.shelves.get(id)
  if (!updated) throw new Error(`Shelf not found: ${id}`)
  return withNames(updated)
}

export async function deleteShelf(id: string): Promise<void> {
  // One `rw` transaction (notes plan T9): the notes and the row go
  // together, or neither goes.
  await db.transaction(
    'rw',
    [db.locationNotes, db.nameProposalRejections, db.shelves],
    async () => {
      await deleteNotesOfTarget({ kind: 'shelf', id })
      // Its rejected name proposals (Dexie v27, plan PR M2b)
      await deleteNameProposalRejectionsOf('shelf', id)
      await db.shelves.delete(id)
    },
  )
}

export async function reorderShelves(orderedIds: string[]): Promise<void> {
  const now = new Date()
  for (const [i, id] of orderedIds.entries()) {
    await db.shelves.update(id, { order: i, updatedAt: now })
  }
}

export async function reorderShelfItems(
  shelfId: string,
  orderedItemIds: string[],
): Promise<void> {
  await db.shelves.update(shelfId, {
    itemIds: orderedItemIds,
    updatedAt: new Date(),
  })
}

// Location operations
//
// PR A — inert: locations exist but nothing else references them yet. Delete is
// a plain row delete (no cascade). The default location — the row carrying
// `isDefault` — is undeletable. Cloud sync is deferred; locations are
// local-first for now.

export async function getLocations(): Promise<Location[]> {
  return db.locations.orderBy('order').toArray()
}

/**
 * Why a local tree write was refused (sub-locations design 2.3 and 2.4). The
 * same reasons as the server's `BAD_USER_INPUT` refusals, plus two that only
 * local mode can meet:
 *
 * | reason | when |
 * |---|---|
 * | `LOCATION_CYCLE` | the new parent is the location itself or a row inside it |
 * | `LOCATION_TREE_TOO_DEEP` | the tree would be deeper than the depth setting |
 * | `DEFAULT_LOCATION_STAYS_TOP` | "My Home" (`isDefault`) would go inside another location (N11) |
 * | `LOCATION_NOT_FOUND` | the location or the parent is not stored |
 */
export type LocalLocationTreeReason =
  | LocationTreeProblem
  | 'DEFAULT_LOCATION_STAYS_TOP'
  | 'LOCATION_NOT_FOUND'

export class LocationTreeError extends Error {
  readonly reason: LocalLocationTreeReason
  constructor(reason: LocalLocationTreeReason) {
    super(`The location tree write was refused: ${reason}`)
    this.name = 'LocationTreeError'
    this.reason = reason
  }
}

/**
 * The `parentId` part of a Dexie `update`. A top location has no key: Dexie
 * deletes a key whose value is `undefined`, and `exactOptionalPropertyTypes`
 * needs the cast to say so.
 */
function parentIdPatch(parentId: string | null): Pick<Location, 'parentId'> {
  return { parentId: (parentId ?? undefined) as string }
}

/**
 * Creates a location, at the top level or inside `parentId` (sub-locations
 * plan task W1a.3). One `rw` transaction reads the tree and writes the row,
 * so the depth check sees the tree the write lands in. A top location has no
 * `parentId` key at all.
 */
export async function createLocation(
  name: string,
  { parentId }: { parentId?: string | null } = {},
): Promise<Location> {
  return db.transaction('rw', db.locations, async () => {
    const now = new Date()
    const all = await db.locations.toArray()
    if (parentId) {
      if (!all.some((l) => l.id === parentId)) {
        throw new LocationTreeError('LOCATION_NOT_FOUND')
      }
      const answer = canAddInside(all, parentId, readLocalLocationDepth())
      if (answer !== 'ok') throw new LocationTreeError(answer)
    }
    // Append after the current highest order.
    const maxOrder = all.reduce((max, l) => Math.max(max, l.order), -1)
    const location: Location = {
      id: crypto.randomUUID(),
      name: name.trim(),
      order: maxOrder + 1,
      // Only the seeded default carries the flag (ensureDefaultLocation).
      isDefault: false,
      ...(parentId ? { parentId } : {}),
      createdAt: now,
      updatedAt: now,
    }
    await db.locations.add(location)
    return location
  })
}

/**
 * Moves a location, with everything inside it, inside `parentId`, or to the
 * top level with `null` (sub-locations design 2.4). Local mode has no roles,
 * so nobody gains or loses access and there is no confirm. The rules are
 * `canMoveTo` (`@p1i/types`), the same function the server calls. "My Home"
 * may hold sub-locations but stays a top location (N11). The moved row goes
 * after every other row, so it is the last child of its new parent.
 */
export async function moveLocation(
  id: string,
  parentId: string | null,
): Promise<Location> {
  return db.transaction('rw', db.locations, async () => {
    const all = await db.locations.toArray()
    const row = all.find((l) => l.id === id)
    if (!row) throw new LocationTreeError('LOCATION_NOT_FOUND')
    if (parentId !== null) {
      if (row.isDefault) {
        throw new LocationTreeError('DEFAULT_LOCATION_STAYS_TOP')
      }
      if (parentId !== id && !all.some((l) => l.id === parentId)) {
        throw new LocationTreeError('LOCATION_NOT_FOUND')
      }
    }
    const answer = canMoveTo(all, id, parentId, readLocalLocationDepth())
    if (answer !== 'ok') throw new LocationTreeError(answer)
    const maxOrder = all.reduce((max, l) => Math.max(max, l.order), -1)
    // Dexie deletes a key set to `undefined`: a top location has no key.
    await db.locations.update(id, {
      ...parentIdPatch(parentId),
      order: maxOrder + 1,
      updatedAt: new Date(),
    })
    const updated = await db.locations.get(id)
    if (!updated) throw new LocationTreeError('LOCATION_NOT_FOUND')
    return updated
  })
}

export async function updateLocation(
  id: string,
  updates: Partial<Omit<Location, 'id' | 'createdAt'>>,
): Promise<Location> {
  const patch = {
    ...(await withDescriptionUpdate(
      updates as Record<string, unknown>,
      () => db.locations.get(id),
      false,
    )),
    updatedAt: new Date(),
  } as Partial<Location>
  if (typeof patch.name === 'string') patch.name = patch.name.trim()
  // The "Not checked" days: 1 to 365, the server's rule (reason
  // NOT_CHECKED_DAYS_RANGE). The location page never sends another value.
  if (
    patch.notCheckedDays !== undefined &&
    !isValidNotCheckedDays(patch.notCheckedDays)
  ) {
    throw new Error('NOT_CHECKED_DAYS_RANGE')
  }
  // Only the tree operations write the tree (`createLocation`,
  // `moveLocation`, `deleteLocation`, the import): sub-locations design 2.3.
  delete patch.parentId
  delete patch.topLocationId
  await db.locations.update(id, patch)
  const updated = await db.locations.get(id)
  if (!updated) throw new Error(`Location not found: ${id}`)
  return updated
}

/**
 * Deletes a location (sub-locations design 2.4, owner answer Q59). Its
 * sub-locations move up one level by default: into the deleted row's parent,
 * or to the top level when it was a top location. With `withSubLocations`
 * they are deleted too. Every deleted row loses its stock, logs, carts, cart
 * items and notes (the cascade runs for EACH deleted id). "My Home"
 * (`isDefault`) cannot be deleted, also not as part of a subtree (it is
 * always a top location, so it never is). One `rw` transaction (notes plan
 * T9): everything goes together, or nothing does.
 */
export async function deleteLocation(
  id: string,
  { withSubLocations = false }: { withSubLocations?: boolean } = {},
): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.locations,
      db.itemStocks,
      db.inventoryLogs,
      db.shoppingCarts,
      db.cartItems,
      db.locationNotes,
    ],
    async () => {
      // The default location is undeletable. Identified by its flag, not its id —
      // a cloud default's id is a server cuid, not DEFAULT_LOCATION_ID (v18).
      const location = await db.locations.get(id)
      if (location?.isDefault) {
        throw new Error('The default location cannot be deleted.')
      }
      const all = await db.locations.toArray()
      const ids = withSubLocations ? subtreeIds(all, id) : [id]
      if (ids.some((rowId) => all.find((l) => l.id === rowId)?.isDefault)) {
        throw new Error('The default location cannot be deleted.')
      }
      if (!withSubLocations) {
        // The children move up one level. Dexie deletes a key set to
        // `undefined`, so a child of a top location becomes a top location.
        const children = await db.locations
          .where('parentId')
          .equals(id)
          .toArray()
        for (const child of children) {
          await db.locations.update(child.id, {
            ...parentIdPatch(location?.parentId ?? null),
            updatedAt: new Date(),
          })
        }
      }
      const shoppingCarts = await db.shoppingCarts.toArray()
      for (const rowId of ids) {
        // Cascade: remove this location's ItemStock rows, its carts + cart
        // items, and its inventory logs. (Added in PR D; was a plain delete
        // in PR A.)
        await db.itemStocks.where('locationId').equals(rowId).delete()
        await db.inventoryLogs.where('locationId').equals(rowId).delete()
        const prefix = `${rowId}:`
        for (const cart of shoppingCarts) {
          if (!cart.id.startsWith(prefix)) continue
          await db.cartItems.where('cartId').equals(cart.id).delete()
          await db.shoppingCarts.delete(cart.id)
        }
        // The location's notes (notes design 5.3, T9: Dexie has no foreign keys).
        await db.locationNotes.where('locationId').equals(rowId).delete()
        await db.locations.delete(rowId)
      }
    },
  )
}

// Location notes (notes design 2026-12-07, sections 5.4 and 7.1)
//
// One row per `(locationId, targetKey)`; the unique index
// `&[locationId+targetKey]` (Dexie v24) holds that rule. Local mode has one
// person, so no role checks and no author. The errors are the cloud ones:
// `NoteChangedError` (L9) and `TextTooLongError` (C2).

/** Every note at one location. */
export async function getLocationNotes(
  locationId: string,
): Promise<LocationNote[]> {
  return db.locationNotes.where('locationId').equals(locationId).toArray()
}

/**
 * Write or clear one note, like the cloud `setLocationNote`:
 *
 * 1. `cleanText(text)`; over 1000 code points throws `TextTooLongError`.
 * 2. In ONE `rw` transaction: read the stored note. Its `updatedAt` (or
 *    `null` when there is none) must equal `baseUpdatedAt`, else
 *    `NoteChangedError` and nothing is written. Two tabs cannot both pass:
 *    IndexedDB runs two `rw` transactions on one store one after the other.
 * 3. The same text: no write, the stored note is returned (its time kept).
 *    An empty text: the note is deleted and `null` is returned. Else the
 *    note is written with `updatedAt: now`.
 */
export async function setLocationNote(
  locationId: string,
  target: NoteTarget,
  text: string,
  baseUpdatedAt: Date | null,
): Promise<LocationNote | null> {
  const cleaned = cleanText(text)
  const targetKey = noteTargetKey(target)
  return db.transaction('rw', db.locationNotes, async () => {
    const stored = await db.locationNotes.get({ locationId, targetKey })
    const storedTime = stored ? stored.updatedAt.getTime() : null
    const baseTime = baseUpdatedAt ? baseUpdatedAt.getTime() : null
    if (storedTime !== baseTime) throw new NoteChangedError()
    if (cleaned === null) {
      if (stored) await db.locationNotes.delete(stored.id)
      return null
    }
    if (stored && stored.text === cleaned) return stored
    const note: LocationNote = {
      id: stored?.id ?? crypto.randomUUID(),
      locationId,
      targetKey,
      text: cleaned,
      updatedAt: new Date(),
    }
    await db.locationNotes.put(note)
    return note
  })
}

// The notes that name one vendor, shelf or recipe, at every location (T9:
// Dexie has no foreign keys, so the delete of the target runs this). There
// is no index on `targetKey` alone; a household has few notes.
async function deleteNotesOfTarget(target: NoteTarget): Promise<void> {
  const targetKey = noteTargetKey(target)
  await db.locationNotes.filter((n) => n.targetKey === targetKey).delete()
}

export async function reorderLocations(orderedIds: string[]): Promise<void> {
  const now = new Date()
  for (const [i, id] of orderedIds.entries()) {
    await db.locations.update(id, { order: i, updatedAt: now })
  }
}

// --- Seed Data ---

const EN_SEED_DATA = [
  {
    type: { name: 'Storage', color: TagColor.blue },
    tags: ['freezer', 'fridge', 'pantry'],
  },
  {
    type: { name: 'Diet', color: TagColor.green },
    tags: ['plant-based', 'low-GI', 'gluten-free'],
  },
  {
    type: { name: 'Category', color: TagColor.orange },
    tags: ['produce', 'dairy', 'meat', 'grains', 'snacks', 'beverages'],
  },
]

const TW_SEED_DATA = [
  {
    type: { name: '保存方式', color: TagColor.blue },
    tags: ['冷凍', '冷藏', '常溫'],
  },
  {
    type: { name: '飲食型態', color: TagColor.green },
    tags: ['蔬食', '低GI', '無麩質'],
  },
  {
    type: { name: '食材分類', color: TagColor.orange },
    tags: ['蔬果', '乳製品', '肉', '穀物', '零食', '飲料'],
  },
]

export async function seedDefaultData(language: Language): Promise<void> {
  const seeds = language === 'tw' ? TW_SEED_DATA : EN_SEED_DATA
  for (const { type, tags } of seeds) {
    const tagType = await createTagType(type)
    for (const tagName of tags) {
      await createTag({ name: tagName, typeId: tagType.id })
    }
  }
}
