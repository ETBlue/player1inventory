import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BulkLimitError,
  MAX_BULK_ITEMS,
  NotStockedHereError,
  UnitsDifferError,
} from '@/lib/bulkUpdateErrors'
import { NotConsumableError } from '@/lib/recipeConsumables'
import {
  cartIdFor,
  DEFAULT_LOCATION_ID,
  STOCK_COUNT_LOG_KEY,
  TagColor,
} from '../types'
import { db, ensureDefaultLocationRow } from './index'

// `noUncheckedIndexedAccess` is on, so a `.get()` result and an array index are
// both `T | undefined`. `defined` narrows AND fails the test with a readable
// message when the value is missing — a `!` would narrow without failing.
// `importData.test.ts` carries the same helper for the same reason.
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`expected ${what} to be defined`)
  return value
}

import {
  abandonCart,
  addInventoryLog,
  addItemToLocation,
  addToCart,
  applyShelfFilterPicksBatch,
  applyUnitSwitchBatch,
  bulkUpdateItemsBatch,
  checkout,
  consumeRecipesBatch,
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
  deleteItem,
  deleteLocation,
  deleteRecipe,
  deleteShelf,
  deleteTag,
  deleteTagType,
  deleteVendor,
  getAllCarts,
  getAllItems,
  getAllTags,
  getAllTagTypes,
  getCart,
  getCartItemCountByItem,
  getCartItems,
  getCurrentQuantity,
  getInventoryLogCountByItem,
  getItem,
  getItemCountByRecipe,
  getItemCountByTag,
  getItemCountByVendor,
  getItemCountsByTag,
  getItemLogs,
  getItemStock,
  getItemStocks,
  getLastPurchaseDate,
  getLastPurchasedByVendor,
  getLocalLocationWarnings,
  getLocalStockWarningRows,
  getLocations,
  getRecipe,
  getRecipes,
  getShelf,
  getStockedItems,
  getTagCountByType,
  getTagsByType,
  getVendors,
  listShelves,
  markStockCheckedLocal,
  migrateTagColorTints,
  removeItemFromLocation,
  reorderLocations,
  reorderShelfItems,
  reorderShelves,
  seedDefaultData,
  setItemRecipesBatch,
  setLocationItems,
  setTagItems,
  setVendorItems,
  updateCartItem,
  updateItem,
  updateLocation,
  updateRecipe,
  updateRecipeLastCookedAt,
  updateShelf,
  updateTag,
  updateTagType,
  updateVendor,
  upsertItemStock,
} from './operations'

// Cart ids are location-scoped (`${locationId}:${vendorId|'no-vendor'}`) since
// the Location feature (PR D). Helper for the default location used in tests.
const localCartId = (vendorId: string | null) =>
  cartIdFor(DEFAULT_LOCATION_ID, vendorId)

describe('Item operations', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
  })

  it('creates an item', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    expect(item.id).toBeDefined()
    expect(item.name).toBe('Milk')
    expect(item.createdAt).toBeInstanceOf(Date)
  })

  it('user creates an item with consumeAmount 1 when the input omits it', async () => {
    // Given create input with no consumeAmount (every interactive create path)
    const item = await createItem({ name: 'Milk', tagIds: [], vendorIds: [] })

    // Then the amount-per-consume default is 1, not 0 (designer ruling
    // 2026-08-24) — a brand-new item is valid by nature and never opens on
    // ItemForm's "Must be greater than 0." error.
    expect(item.consumeAmount).toBe(1)
    expect((await db.items.get(item.id))?.consumeAmount).toBe(1)
  })

  it('user creates an item with an explicit consumeAmount when one is supplied', async () => {
    // Given create input that does supply consumeAmount
    const item = await createItem({
      name: 'Rice',
      tagIds: [],
      vendorIds: [],
      consumeAmount: 0.5,
    })

    // Then the supplied value wins over the 1 default
    expect(item.consumeAmount).toBe(0.5)
  })

  it('user creates an item with consumeAmount 0 when 0 is supplied explicitly', async () => {
    // Given create input that deliberately asks for "no step size"
    const item = await createItem({
      name: 'Flour',
      tagIds: [],
      vendorIds: [],
      consumeAmount: 0,
    })

    // Then the 0 survives — the default is applied with `??`, not `||`, so an
    // explicit "no step size" is not silently rewritten to 1
    expect(item.consumeAmount).toBe(0)
    expect((await db.items.get(item.id))?.consumeAmount).toBe(0)
  })

  it('stocks a newly created item in the target location by default', async () => {
    // Given no options argument (every pre-D3 caller)
    const item = await createItem(
      { name: 'Milk', tagIds: [], vendorIds: [] },
      DEFAULT_LOCATION_ID,
    )

    // Then an ItemStock row exists in that location and the join carries it
    const stocks = await db.itemStocks.where('itemId').equals(item.id).toArray()
    expect(stocks).toHaveLength(1)
    expect(stocks[0]?.locationId).toBe(DEFAULT_LOCATION_ID)
    expect(item.stockId).toBe(stocks[0]?.id)
  })

  it('user can create an item in the catalog without stocking it anywhere', async () => {
    // Given the catalogOnly option
    const item = await createItem(
      { name: 'Butter', tagIds: [], vendorIds: [] },
      DEFAULT_LOCATION_ID,
      { catalogOnly: true },
    )

    // Then the global Item exists
    expect(await db.items.get(item.id)).toBeDefined()

    // And no ItemStock row was written, in any location
    expect(await db.itemStocks.where('itemId').equals(item.id).count()).toBe(0)

    // And the returned join is the documented orphan shape: zeroed, no stockId
    expect(item.stockId).toBeUndefined()
    expect(item.packedQuantity).toBe(0)
  })

  it('creates item with dual-unit tracking', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'bottle',
      measurementUnit: 'L',
      amountPerPackage: 1,
      targetUnit: 'measurement',
      targetQuantity: 2,
      refillThreshold: 0.5,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 0.25,
      tagIds: [],
    })

    expect(item.packageUnit).toBe('bottle')
    expect(item.measurementUnit).toBe('L')
    expect(item.amountPerPackage).toBe(1)
    expect(item.targetUnit).toBe('measurement')
    expect(item.consumeAmount).toBe(0.25)
  })

  it('creates item with simple tracking', async () => {
    const item = await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    expect(item.packageUnit).toBe('dozen')
    expect(item.measurementUnit).toBeUndefined()
    expect(item.packedQuantity).toBe(1)
  })

  it('retrieves an item by id', async () => {
    const created = await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 12,
      refillThreshold: 6,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    const retrieved = await getItem(created.id)
    expect(retrieved?.name).toBe('Eggs')
  })

  it('lists all items', async () => {
    await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 12,
      refillThreshold: 6,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    const items = await getAllItems()
    expect(items).toHaveLength(2)
  })

  it('updates an item', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    await updateItem(item.id, { name: 'Whole Milk' })

    const updated = await getItem(item.id)
    expect(updated?.name).toBe('Whole Milk')
  })

  it('user can persist wikidataUrl and description on an item', async () => {
    // Given item data with wikidataUrl and description
    const created = await createItem({
      name: 'Milk',
      wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
      description: 'Prefer organic; see https://example.com',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    // When the item is read back from the database
    const fetched = await getItem(created.id)

    // Then both fields persist and read back unchanged
    expect(fetched?.wikidataUrl).toBe('https://www.wikidata.org/wiki/Q8495')
    expect(fetched?.description).toBe('Prefer organic; see https://example.com')

    // And updating them round-trips as well
    await updateItem(created.id, {
      wikidataUrl: 'https://www.wikidata.org/wiki/Q11002',
      description: 'Updated description',
    })
    const reFetched = await getItem(created.id)
    expect(reFetched?.wikidataUrl).toBe('https://www.wikidata.org/wiki/Q11002')
    expect(reFetched?.description).toBe('Updated description')
  })

  it('deletes an item', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    await deleteItem(item.id)

    const retrieved = await getItem(item.id)
    expect(retrieved).toBeUndefined()
  })
})

describe('ItemStock operations (Location PR D)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
  })

  it('user can create an item that is stocked in a given location', async () => {
    // Given an item created in a non-default location
    const loc = await createLocation('Storage')
    const item = await createItem(
      {
        name: 'Rice',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 3,
        refillThreshold: 1,
        packedQuantity: 2,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      loc.id,
    )

    // Then the global item carries no stock fields, but an ItemStock exists in loc
    // `Item` no longer declares the inline stock columns, so their absence can
    // only be asked at runtime. `in` is the typed way to ask, and it is
    // STRICTER than the old `expect(rawItem.packedQuantity).toBeUndefined()`:
    // a key present but set to `undefined` now fails too.
    const rawItem = defined(await db.items.get(item.id), 'the stored item')
    expect('packedQuantity' in rawItem).toBe(false)
    const stock = await getItemStock(item.id, loc.id)
    expect(stock?.packedQuantity).toBe(2)
    expect(stock?.targetQuantity).toBe(3)
    // And no stock exists in the default location
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeUndefined()
  })

  it('joined reads return zeroed stock when the item is not stocked in a location', async () => {
    // Given an item stocked only in the default location
    const item = await createItem({
      name: 'Salt',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const other = await createLocation('Cabin')

    // When read joined against another location
    const joined = await getItem(item.id, other.id)

    // Then stock fields are zeroed and stockId is undefined
    expect(joined?.packedQuantity).toBe(0)
    expect(joined?.stockId).toBeUndefined()
    expect(joined?.locationId).toBe(other.id)
  })

  it('copy-on-add inherits the per-location state except packed/unpacked (which start at 0)', async () => {
    // Given an item stocked in the default location with quantities + units
    const item = await createItem({
      name: 'Flour',
      tagIds: [],
      packageUnit: 'bag',
      measurementUnit: 'g',
      amountPerPackage: 500,
      targetUnit: 'measurement',
      targetQuantity: 2000,
      refillThreshold: 500,
      packedQuantity: 4,
      unpackedQuantity: 100,
      consumeAmount: 100,
    })
    const cabin = await createLocation('Cabin')

    // When adding it to another location via copy-on-add
    const copied = await addItemToLocation(item.id, cabin.id)

    // Then the per-location targets are inherited but quantities reset to 0
    expect(copied.targetQuantity).toBe(2000)
    expect(copied.refillThreshold).toBe(500)
    expect(copied.packedQuantity).toBe(0)
    expect(copied.unpackedQuantity).toBe(0)

    // And the configuration is NOT copied onto the row — it is global now, so
    // the new location reads it off the Item.
    const raw = copied as unknown as Record<string, unknown>
    for (const key of [
      'packageUnit',
      'measurementUnit',
      'amountPerPackage',
      'targetUnit',
      'consumeAmount',
      'estimatedDueDays',
      'expirationThreshold',
      'expirationMode',
    ]) {
      expect(raw).not.toHaveProperty(key)
    }

    // …and the joined read at the new location still sees those values.
    const atCabin = await getItem(item.id, cabin.id)
    expect(atCabin?.amountPerPackage).toBe(500)
    expect(atCabin?.consumeAmount).toBe(100)
    expect(atCabin?.packageUnit).toBe('bag')
    expect(atCabin?.targetUnit).toBe('measurement')
  })

  // Location INDEPENDENCE of the eight configuration fields. The fixture must
  // WRITE at one location and READ at another — a single-location fixture
  // cannot tell this apart from the pre-v16 per-location behaviour.
  it('user changes a unit at one location and sees it at every other location', async () => {
    // Given an item stocked in the default location and in a cabin
    const item = await createItem({
      name: 'Coffee',
      tagIds: [],
      packageUnit: 'bag',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 3,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const cabin = await createLocation('Cabin')
    await addItemToLocation(item.id, cabin.id)

    // When the user edits the configuration on the CABIN page
    await updateItem(
      item.id,
      {
        packageUnit: 'tin',
        measurementUnit: 'g',
        amountPerPackage: 250,
        targetUnit: 'measurement',
        consumeAmount: 15,
        expirationMode: 'days from purchase',
        estimatedDueDays: 21,
        expirationThreshold: 3,
        // …alongside a per-location number, which must NOT travel
        targetQuantity: 500,
      },
      cabin.id,
    )

    // Then the DEFAULT location reads the same configuration
    const atHome = await getItem(item.id, DEFAULT_LOCATION_ID)
    expect(atHome).toMatchObject({
      packageUnit: 'tin',
      measurementUnit: 'g',
      amountPerPackage: 250,
      targetUnit: 'measurement',
      consumeAmount: 15,
      expirationMode: 'days from purchase',
      estimatedDueDays: 21,
      expirationThreshold: 3,
    })
    // …while the target quantity stayed where it was set
    expect(atHome?.targetQuantity).toBe(2)
    const atCabin = await getItem(item.id, cabin.id)
    expect(atCabin?.targetQuantity).toBe(500)
  })

  it('addItemToLocation is a no-op when the item is already stocked there', async () => {
    const item = await createItem({
      name: 'Sugar',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 3,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    // When adding to the default location where it is already stocked
    const result = await addItemToLocation(item.id, DEFAULT_LOCATION_ID)

    // Then the existing stock is returned unchanged (quantities preserved)
    expect(result.packedQuantity).toBe(3)
    const stocks = await getItemStocks(item.id)
    expect(stocks).toHaveLength(1)
  })

  it('getStockedItems returns only items stocked in the given location', async () => {
    // Given two items stocked in the default location and one only elsewhere
    const cabin = await createLocation('Cabin')
    await createItem({ name: 'Milk', tagIds: [] }, DEFAULT_LOCATION_ID)
    await createItem({ name: 'Eggs', tagIds: [] }, DEFAULT_LOCATION_ID)
    const cabinOnly = await createItem(
      { name: 'Firewood', tagIds: [] },
      cabin.id,
    )

    // When reading stocked items for the default location
    const defaultStocked = await getStockedItems(DEFAULT_LOCATION_ID)

    // Then only the two default-location items appear (not the cabin-only one)
    const names = defaultStocked.map((i) => i.name).sort()
    expect(names).toEqual(['Eggs', 'Milk'])
    expect(defaultStocked.every((i) => i.stockId)).toBe(true)

    // And the cabin location scopes to its own item
    const cabinStocked = await getStockedItems(cabin.id)
    expect(cabinStocked.map((i) => i.id)).toEqual([cabinOnly.id])
  })

  it('getStockedItems re-scopes after copy-on-add into a new location', async () => {
    // Given an item stocked only in the default location
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      { name: 'Salt', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    expect(await getStockedItems(cabin.id)).toHaveLength(0)

    // When it is added to the cabin via copy-on-add
    await addItemToLocation(item.id, cabin.id)

    // Then it now appears in the cabin's stocked set
    const cabinStocked = await getStockedItems(cabin.id)
    expect(cabinStocked.map((i) => i.id)).toEqual([item.id])
  })

  it('deleteLocation cascades the location ItemStock rows, carts, and logs', async () => {
    const cabin = await createLocation('Cabin')
    const vendor = await createVendor('Costco', cabin.id)
    const item = await createItem(
      {
        name: 'Beans',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      cabin.id,
    )
    await addToCart(cartIdFor(cabin.id, vendor.id), item.id, 2)
    await checkout(cartIdFor(cabin.id, vendor.id))

    // sanity: data exists in the cabin location
    expect(await getItemStock(item.id, cabin.id)).toBeDefined()
    expect(await getItemLogs(item.id, cabin.id)).not.toHaveLength(0)

    // When the location is deleted
    await deleteLocation(cabin.id)

    // Then its stock, logs and carts are gone
    expect(await getItemStock(item.id, cabin.id)).toBeUndefined()
    expect(await getItemLogs(item.id, cabin.id)).toHaveLength(0)
    const carts = await db.shoppingCarts
      .where('id')
      .startsWith(`${cabin.id}:`)
      .toArray()
    expect(carts).toHaveLength(0)
    // And the global item itself survives
    expect(await db.items.get(item.id)).toBeDefined()
  })

  it('checkout and cooking write to the location passed via the cart/locationId', async () => {
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      {
        name: 'Pasta',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 5,
        refillThreshold: 1,
        packedQuantity: 1,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      cabin.id,
    )
    await addToCart(cartIdFor(cabin.id, null), item.id, 2)
    await checkout(cartIdFor(cabin.id, null))

    // Stock + log land in the cabin location, not the default one
    const cabinStock = await getItemStock(item.id, cabin.id)
    expect(cabinStock?.packedQuantity).toBe(3)
    expect(await getCurrentQuantity(item.id, cabin.id)).toBe(2)
    expect(await getCurrentQuantity(item.id, DEFAULT_LOCATION_ID)).toBe(0)
  })
})

describe('removeItemFromLocation (Location PR E)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.cartItems.clear()
    await db.shoppingCarts.clear()
    await db.vendors.clear()
    await db.locations.clear()
  })

  // An item ('Beans') stocked in BOTH the default location and a cabin, with
  // inventory logs and cart entries in each. Two control groups guard the two
  // halves of the cascade's scoping, and nothing in either may change when the
  // default-location Beans stock is removed:
  //   - the CABIN side  → the `locationId` half of the filter
  //   - a second item ('Rice') in the SAME (default) location, with its own
  //     stock, log and cart entry → the `itemId` half. Without it no test can
  //     tell "scoped to this item" from "deletes everything in this location",
  //     which is the silent cross-item data-loss case.
  async function seedItemInTwoLocations() {
    const cabin = await createLocation('Cabin')
    const vendor = await createVendor('Costco')
    await db.shoppingCarts.put({ id: cartIdFor(DEFAULT_LOCATION_ID, null) })
    await db.shoppingCarts.put({ id: cartIdFor(cabin.id, vendor.id) })
    const item = await createItem(
      {
        name: 'Beans',
        tagIds: [],
        targetUnit: 'package',
        targetQuantity: 2,
        refillThreshold: 1,
        packedQuantity: 6,
        unpackedQuantity: 0,
        consumeAmount: 1,
      },
      DEFAULT_LOCATION_ID,
    )
    await addItemToLocation(item.id, cabin.id)

    await addInventoryLog({
      itemId: item.id,
      locationId: DEFAULT_LOCATION_ID,
      delta: 6,
      quantity: 6,
      occurredAt: new Date(),
    })
    await addInventoryLog({
      itemId: item.id,
      locationId: cabin.id,
      delta: 5,
      quantity: 5,
      occurredAt: new Date(),
    })

    await addToCart(cartIdFor(DEFAULT_LOCATION_ID, vendor.id), item.id, 1)
    await addToCart(cartIdFor(DEFAULT_LOCATION_ID, null), item.id, 3)
    await addToCart(cartIdFor(cabin.id, vendor.id), item.id, 4)

    // The bystander: a different item in the SAME location being removed from.
    const other = await createItem(
      { name: 'Rice', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    await addInventoryLog({
      itemId: other.id,
      locationId: DEFAULT_LOCATION_ID,
      delta: 9,
      quantity: 9,
      occurredAt: new Date(),
    })
    await addToCart(cartIdFor(DEFAULT_LOCATION_ID, vendor.id), other.id, 2)

    return { cabin, item, other, vendor }
  }

  it('user can remove an item from a location — its stock row is gone', async () => {
    // Given an item stocked in the default location and a cabin
    const { item, cabin, other } = await seedItemInTwoLocations()
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeDefined()

    // When the user removes it from the default location
    await removeItemFromLocation(item.id, DEFAULT_LOCATION_ID)

    // Then that (item × location) stock row is gone
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeUndefined()
    // And the cabin's stock row is untouched
    expect(await getItemStock(item.id, cabin.id)).toBeDefined()
    expect(await getItemStocks(item.id)).toHaveLength(1)
    // And the OTHER item's stock in that same location is untouched
    expect(await getItemStock(other.id, DEFAULT_LOCATION_ID)).toBeDefined()
  })

  it('removing from a location deletes that location inventory logs only', async () => {
    // Given an item with logs in both locations
    const { item, cabin, other } = await seedItemInTwoLocations()
    expect(await getItemLogs(item.id, DEFAULT_LOCATION_ID)).toHaveLength(1)

    // When the user removes it from the default location
    await removeItemFromLocation(item.id, DEFAULT_LOCATION_ID)

    // Then that location's logs are gone and the cabin's remain
    expect(await getItemLogs(item.id, DEFAULT_LOCATION_ID)).toHaveLength(0)
    const cabinLogs = await getItemLogs(item.id, cabin.id)
    expect(cabinLogs).toHaveLength(1)
    expect(cabinLogs[0]?.delta).toBe(5)
    // And the OTHER item's log in that same location is untouched — the
    // cascade is scoped to this item, not to everything in the location
    const otherLogs = await getItemLogs(other.id, DEFAULT_LOCATION_ID)
    expect(otherLogs).toHaveLength(1)
    expect(otherLogs[0]?.delta).toBe(9)
  })

  it('removing from a location clears its cart entries but keeps the carts', async () => {
    // Given the item sits in that location's vendor cart and no-vendor cart
    // (the vendor cart also holds the OTHER item)
    const { item, other, vendor } = await seedItemInTwoLocations()
    const vendorCartId = cartIdFor(DEFAULT_LOCATION_ID, vendor.id)
    const noVendorCartId = cartIdFor(DEFAULT_LOCATION_ID, null)
    expect(await getCartItems(vendorCartId)).toHaveLength(2)
    expect(await getCartItems(noVendorCartId)).toHaveLength(1)

    // When the user removes it from the default location
    await removeItemFromLocation(item.id, DEFAULT_LOCATION_ID)

    // Then both of that location's carts lose that item
    const vendorCartItems = await getCartItems(vendorCartId)
    expect(vendorCartItems.map((ci) => ci.itemId)).not.toContain(item.id)
    expect(await getCartItems(noVendorCartId)).toHaveLength(0)
    // And the OTHER item's entry in the same cart is untouched
    expect(vendorCartItems).toHaveLength(1)
    expect(vendorCartItems[0]?.itemId).toBe(other.id)
    expect(vendorCartItems[0]?.quantity).toBe(2)
    // And the cart rows themselves survive (they are shared by all items)
    expect(await db.shoppingCarts.get(vendorCartId)).toBeDefined()
    expect(await db.shoppingCarts.get(noVendorCartId)).toBeDefined()
  })

  it('carts for OTHER locations keep the item', async () => {
    // Given the item is also in the cabin's vendor cart
    const { item, cabin, vendor } = await seedItemInTwoLocations()
    const cabinCartId = cartIdFor(cabin.id, vendor.id)

    // When the user removes it from the default location
    await removeItemFromLocation(item.id, DEFAULT_LOCATION_ID)

    // Then the cabin cart entry is untouched
    const cabinCartItems = await getCartItems(cabinCartId)
    expect(cabinCartItems).toHaveLength(1)
    expect(cabinCartItems[0]?.quantity).toBe(4)
  })

  it('the global Item survives being removed from a location', async () => {
    // Given an item stocked in two locations
    const { item } = await seedItemInTwoLocations()

    // When the user removes it from the default location
    await removeItemFromLocation(item.id, DEFAULT_LOCATION_ID)

    // Then the global Item row is still there
    expect(await db.items.get(item.id)).toBeDefined()
  })

  it('removing the last location leaves an orphan the pantry hides but the combobox can re-add', async () => {
    // Given an item stocked only in the default location
    const item = await createItem(
      { name: 'Saffron', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )

    // When the user removes it from its only location
    await removeItemFromLocation(item.id, DEFAULT_LOCATION_ID)

    // Then it has no stock anywhere and the pantry (getStockedItems) hides it
    expect(await getItemStocks(item.id)).toHaveLength(0)
    const stocked = await getStockedItems(DEFAULT_LOCATION_ID)
    expect(stocked.map((i) => i.id)).not.toContain(item.id)

    // But the Add combobox catalog (getAllItems) still finds it, zero-stocked
    const catalog = await getAllItems(DEFAULT_LOCATION_ID)
    const orphan = catalog.find((i) => i.id === item.id)
    expect(orphan).toBeDefined()
    expect(orphan?.name).toBe('Saffron')
    expect(orphan?.stockId).toBeUndefined()
    expect(orphan?.packedQuantity).toBe(0)

    // And re-adding it through copy-on-add puts it back in the pantry
    await addItemToLocation(item.id, DEFAULT_LOCATION_ID)
    const reStocked = await getStockedItems(DEFAULT_LOCATION_ID)
    expect(reStocked.map((i) => i.id)).toContain(item.id)
  })

  it('removing an item that is not stocked in that location is a safe no-op', async () => {
    // Given an item stocked only in the default location
    const cabin = await createLocation('Cabin')
    const item = await createItem({ name: 'Chili', tagIds: [] })

    // When the user removes it from a location where it was never stocked
    await removeItemFromLocation(item.id, cabin.id)

    // Then the default-location stock is untouched
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeDefined()
    expect(await getItemStocks(item.id)).toHaveLength(1)
  })
})

describe('InventoryLog operations', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
  })

  it('adds an inventory log', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    const log = await addInventoryLog({
      itemId: item.id,
      delta: 2,
      quantity: 2, // item starts at packedQuantity: 0, delta: 2 → total: 2
      occurredAt: new Date(),
    })

    expect(log.id).toBeDefined()
    expect(log.delta).toBe(2)
    expect(log.quantity).toBe(2)
  })

  it('calculates current quantity from logs', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    await addInventoryLog({
      itemId: item.id,
      delta: 5,
      quantity: 5,
      occurredAt: new Date(),
    })
    await addInventoryLog({
      itemId: item.id,
      delta: -2,
      quantity: 3, // 5 - 2 = 3
      occurredAt: new Date(),
    })

    const quantity = await getCurrentQuantity(item.id)
    expect(quantity).toBe(3)
  })

  it('gets logs for an item', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    await addInventoryLog({
      itemId: item.id,
      delta: 5,
      quantity: 5,
      occurredAt: new Date(),
    })
    await addInventoryLog({
      itemId: item.id,
      delta: -1,
      quantity: 4, // 5 - 1 = 4
      occurredAt: new Date(),
    })

    const logs = await getItemLogs(item.id)
    expect(logs).toHaveLength(2)
  })

  it('gets last purchase date', async () => {
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const purchaseDate = new Date('2026-02-01')

    await addInventoryLog({
      itemId: item.id,
      delta: -1,
      quantity: -1, // item starts at packedQuantity: 0, delta: -1
      occurredAt: new Date('2026-01-15'),
    })
    await addInventoryLog({
      itemId: item.id,
      delta: 5,
      quantity: 4, // -1 + 5 = 4
      occurredAt: purchaseDate,
    })
    await addInventoryLog({
      itemId: item.id,
      delta: -2,
      quantity: 2, // 4 - 2 = 2
      occurredAt: new Date('2026-02-02'),
    })

    const lastPurchase = await getLastPurchaseDate(item.id)
    expect(lastPurchase?.getTime()).toBe(purchaseDate.getTime())
  })
})

describe('Tag operations', () => {
  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
  })

  it('creates a tag type', async () => {
    const tagType = await createTagType({ name: 'Ingredient type' })

    expect(tagType.id).toBeDefined()
    expect(tagType.name).toBe('Ingredient type')
  })

  it('lists all tag types', async () => {
    await createTagType({ name: 'Ingredient type' })
    await createTagType({ name: 'Storage method' })

    const types = await getAllTagTypes()
    expect(types).toHaveLength(2)
  })

  it('creates a tag', async () => {
    const tagType = await createTagType({ name: 'Ingredient type' })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })

    expect(tag.id).toBeDefined()
    expect(tag.name).toBe('Dairy')
    expect(tag.typeId).toBe(tagType.id)
  })

  it('creates a tag type with color', async () => {
    // `createTagType` takes a `TagColor`, not a hex string — the `'#3b82f6'`
    // this fixture used predates the enum. `teal` is chosen because the
    // fallback in `createTagType` is `TagColor.blue`, so the assertion below
    // still distinguishes "keeps the colour it was given" from "always uses
    // the default".
    const tagType = await createTagType({
      name: 'Ingredient type',
      color: TagColor.teal,
    })

    expect(tagType.id).toBeDefined()
    expect(tagType.name).toBe('Ingredient type')
    expect(tagType.color).toBe(TagColor.teal)
  })

  it('gets tags by type', async () => {
    const type1 = await createTagType({ name: 'Ingredient type' })
    const type2 = await createTagType({ name: 'Storage method' })

    await createTag({ name: 'Dairy', typeId: type1.id })
    await createTag({ name: 'Produce', typeId: type1.id })
    await createTag({ name: 'Refrigerated', typeId: type2.id })

    const ingredientTags = await getTagsByType(type1.id)
    expect(ingredientTags).toHaveLength(2)
  })

  it('user can create a tag with a parentId', async () => {
    // Given a tag type and a parent tag
    const tagType = await createTagType({ name: 'Category' })
    const parentTag = await createTag({ name: 'Dairy', typeId: tagType.id })

    // When creating a child tag with parentId
    const childTag = await createTag({
      name: 'Milk',
      typeId: tagType.id,
      parentId: parentTag.id,
    })

    // Then the child tag is persisted with parentId
    const retrieved = await getAllTags()
    const found = retrieved.find((t) => t.id === childTag.id)
    expect(found).toBeDefined()
    expect(found?.parentId).toBe(parentTag.id)
  })

  it('user can create a tag without a parentId', async () => {
    // Given a tag type
    const tagType = await createTagType({ name: 'Storage' })

    // When creating a tag without parentId
    const tag = await createTag({ name: 'Fridge', typeId: tagType.id })

    // Then the tag is persisted with no parentId
    const retrieved = await getAllTags()
    const found = retrieved.find((t) => t.id === tag.id)
    expect(found).toBeDefined()
    expect(found?.parentId).toBeUndefined()
  })

  it("user can update a tag's parentId", async () => {
    // Given a tag type, a parent tag, and a child tag without parentId
    const tagType = await createTagType({ name: 'Category' })
    const parentTag = await createTag({ name: 'Food', typeId: tagType.id })
    const childTag = await createTag({ name: 'Dairy', typeId: tagType.id })

    // When updating the child tag to set parentId
    await updateTag(childTag.id, { parentId: parentTag.id })

    // Then the tag is persisted with the new parentId
    const retrieved = await getAllTags()
    const found = retrieved.find((t) => t.id === childTag.id)
    expect(found?.parentId).toBe(parentTag.id)
  })
})

describe('Tag cascade operations', () => {
  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.items.clear()
    await db.itemStocks.clear()
  })

  it('user can delete a tag and it is removed from all items', async () => {
    // Given a tag type, a tag, and two items using that tag
    const tagType = await createTagType({ name: 'Type' })
    const tag = await createTag({ name: 'Dairy', typeId: tagType.id })
    const item1 = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [tag.id],
    })
    const item2 = await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [tag.id],
    })
    const item3 = await createItem({
      name: 'Bread',
      packageUnit: 'loaf',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })

    // When deleting the tag
    await deleteTag(tag.id)

    // Then the tag record is gone
    const allTags = await getAllTags()
    expect(allTags.find((t) => t.id === tag.id)).toBeUndefined()

    // And the tag is removed from items that had it
    const updated1 = await getItem(item1.id)
    const updated2 = await getItem(item2.id)
    expect(updated1?.tagIds).not.toContain(tag.id)
    expect(updated2?.tagIds).not.toContain(tag.id)

    // And items that didn't have the tag are unaffected
    const updated3 = await getItem(item3.id)
    expect(updated3?.tagIds).toEqual([])
  })

  it('user can delete a tag type and all its tags are removed from items', async () => {
    // Given a tag type with two tags, and an item using both
    const tagType = await createTagType({ name: 'Type' })
    const tag1 = await createTag({ name: 'Dairy', typeId: tagType.id })
    const tag2 = await createTag({ name: 'Meat', typeId: tagType.id })
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [tag1.id, tag2.id],
    })

    // When deleting the tag type
    await deleteTagType(tagType.id)

    // Then the tag type is gone
    const allTypes = await getAllTagTypes()
    expect(allTypes.find((t) => t.id === tagType.id)).toBeUndefined()

    // And both child tags are gone
    const allTags = await getAllTags()
    expect(allTags.find((t) => t.id === tag1.id)).toBeUndefined()
    expect(allTags.find((t) => t.id === tag2.id)).toBeUndefined()

    // And the item's tagIds are emptied
    const updatedItem = await getItem(item.id)
    expect(updatedItem?.tagIds).toEqual([])
  })
})

describe('ShoppingCart operations', () => {
  beforeEach(async () => {
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
  })

  it('getCart returns the permanent cart for a vendor', async () => {
    // Given a vendor (createVendor also creates the cart)
    const vendor = await createVendor('Test Vendor')

    // When getting the cart for that vendor
    const cart = await getCart(vendor.id)

    // Then the cart exists with the location-scoped id
    expect(cart).toBeDefined()
    expect(cart?.id).toBe(localCartId(vendor.id))
  })

  it('getCart returns the no-vendor cart', async () => {
    // Given a no-vendor cart exists (location-scoped id)
    await db.shoppingCarts.put({ id: localCartId(null) })

    // When getting the cart with null vendorId
    const cart = await getCart(null)

    // Then the no-vendor cart is returned
    expect(cart).toBeDefined()
    expect(cart?.id).toBe(localCartId(null))
  })

  it('getCart is a pure read and does not persist a cart when none exists', async () => {
    // Given no cart exists for this vendor at this location
    const missingCartId = localCartId('nonexistent-vendor')
    expect(await db.shoppingCarts.get(missingCartId)).toBeUndefined()

    // When getting the cart
    const cart = await getCart('nonexistent-vendor')

    // Then it returns undefined rather than lazily creating one
    expect(cart).toBeUndefined()
    expect(await db.shoppingCarts.get(missingCartId)).toBeUndefined()
  })

  it('createVendor creates a permanent cart with the location-scoped id', async () => {
    // When creating a vendor
    const vendor = await createVendor('Costco')

    // Then a cart with the location-scoped id is created
    const cart = await db.shoppingCarts.get(localCartId(vendor.id))
    expect(cart).toBeDefined()
    expect(cart?.id).toBe(localCartId(vendor.id))
  })

  it('deleteVendor deletes the vendor cart and its items', async () => {
    // Given a vendor with a cart and cart items
    const vendor = await createVendor('Costco')
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), item.id, 2)

    // When deleting the vendor
    await deleteVendor(vendor.id)

    // Then the vendor cart is gone
    const cart = await db.shoppingCarts.get(localCartId(vendor.id))
    expect(cart).toBeUndefined()

    // And the cart items are gone
    const cartItems = await db.cartItems
      .where('cartId')
      .equals(localCartId(vendor.id))
      .toArray()
    expect(cartItems).toHaveLength(0)
  })

  it('adds item to cart', async () => {
    // Given a vendor and its permanent cart
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })

    // When adding an item to the cart
    const cartItem = await addToCart(localCartId(vendor.id), item.id, 2)

    // Then the cart item is created with the correct quantity
    expect(cartItem.quantity).toBe(2)
  })

  it('updates cart item quantity', async () => {
    // Given a vendor cart with an item
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const cartItem = await addToCart(localCartId(vendor.id), item.id, 2)

    // When updating the quantity
    await updateCartItem(cartItem.id, 5)

    // Then the quantity is updated
    const items = await getCartItems(localCartId(vendor.id))
    expect(items[0]?.quantity).toBe(5)
  })

  it('checkout creates inventory logs for bought items', async () => {
    // Given a vendor cart with a bought item
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), item.id, 3)

    // When checking out
    await checkout(localCartId(vendor.id))

    // Then inventory logs are created
    const quantity = await getCurrentQuantity(item.id)
    expect(quantity).toBe(3)
  })

  it('checkout sets lastPurchasedAt on the cart', async () => {
    // Given a vendor cart with an item
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), item.id, 1)
    const before = new Date()

    // When checking out
    await checkout(localCartId(vendor.id))

    // Then the cart has lastPurchasedAt set
    const cart = await db.shoppingCarts.get(localCartId(vendor.id))
    expect(cart?.lastPurchasedAt).toBeDefined()
    expect(cart?.lastPurchasedAt?.getTime()).toBeGreaterThanOrEqual(
      before.getTime(),
    )
  })

  it('checkout clears only active items (quantity > 0)', async () => {
    // Given a vendor cart with one active item and one pinned item
    const vendor = await createVendor('Test Vendor')
    const activeItem = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const pinnedItem = await createItem({
      name: 'Eggs',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), activeItem.id, 2)
    await addToCart(localCartId(vendor.id), pinnedItem.id, 1)
    const cartItems = await getCartItems(localCartId(vendor.id))
    const pinnedCartItem = cartItems.find((ci) => ci.itemId === pinnedItem.id)
    if (pinnedCartItem) await updateCartItem(pinnedCartItem.id, 0)

    // When checking out
    await checkout(localCartId(vendor.id))

    // Then only the active item is removed (the pinned stays)
    const remainingItems = await getCartItems(localCartId(vendor.id))
    expect(remainingItems).toHaveLength(1)
    expect(remainingItems[0]?.itemId).toBe(pinnedItem.id)
    expect(remainingItems[0]?.quantity).toBe(0)
  })

  it('checkout keeps pinned items (quantity === 0) in same cart', async () => {
    // Given a vendor cart with a pinned item (quantity=0)
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), item.id, 1)
    const cartItems = await getCartItems(localCartId(vendor.id))
    await updateCartItem(defined(cartItems[0], 'the cart item').id, 0)

    // When checking out
    await checkout(localCartId(vendor.id))

    // Then the pinned item remains in the same permanent cart
    const remainingItems = await getCartItems(localCartId(vendor.id))
    expect(remainingItems).toHaveLength(1)
    expect(remainingItems[0]?.itemId).toBe(item.id)
    expect(remainingItems[0]?.quantity).toBe(0)

    // And the item's packedQuantity is unchanged
    const updatedItem = await getItem(item.id)
    expect(updatedItem?.packedQuantity).toBe(2)
  })

  it('checkout stores logKey and logParams on logs when logDescriptor provided', async () => {
    // Given a vendor cart with an item
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
    })
    await addToCart(localCartId(vendor.id), item.id, 2)

    // When checkout with a logDescriptor
    await checkout(localCartId(vendor.id), {
      logKey: 'shopping.log.purchasedAt',
      logParams: { vendor: 'Costco' },
    })

    // Then log has the logKey and logParams but no note
    const logs = await getItemLogs(item.id)
    expect(logs[0]?.logKey).toBe('shopping.log.purchasedAt')
    expect(logs[0]?.logParams?.vendor).toBe('Costco')
    expect(logs[0]?.note).toBeUndefined()
  })

  it('abandonCart clears all items including pinned', async () => {
    // Given a vendor cart with one active and one pinned item
    const vendor = await createVendor('Test Vendor')
    const item1 = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const item2 = await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), item1.id, 3)
    await addToCart(localCartId(vendor.id), item2.id, 1)
    const cartItems = await getCartItems(localCartId(vendor.id))
    const item2CartItem = cartItems.find((ci) => ci.itemId === item2.id)
    if (item2CartItem) await updateCartItem(item2CartItem.id, 0)

    // When abandoning the cart
    await abandonCart(localCartId(vendor.id))

    // Then all items including pinned are removed
    const remaining = await getCartItems(localCartId(vendor.id))
    expect(remaining).toHaveLength(0)

    // And no inventory logs were created
    const quantity = await getCurrentQuantity(item1.id)
    expect(quantity).toBe(0)
  })

  it('getAllCarts returns all permanent carts', async () => {
    // Given two vendor carts and a no-vendor cart
    const vendor1 = await createVendor('Costco')
    const vendor2 = await createVendor('Trader Joes')
    await db.shoppingCarts.put({ id: localCartId(null) })

    // When getting all carts
    const carts = await getAllCarts()

    // Then all three carts are returned
    expect(carts.length).toBeGreaterThanOrEqual(3)
    const ids = carts.map((c) => c.id)
    expect(ids).toContain(localCartId(vendor1.id))
    expect(ids).toContain(localCartId(vendor2.id))
    expect(ids).toContain(localCartId(null))
  })

  it('getLastPurchasedByVendor returns lastPurchasedAt from each cart', async () => {
    // Given two vendor carts with known lastPurchasedAt values
    const vendor1 = await createVendor('Costco')
    const vendor2 = await createVendor('Trader Joes')
    await db.shoppingCarts.put({ id: localCartId(null) })
    const date1 = new Date('2026-05-01')
    const date2 = new Date('2026-04-15')
    await db.shoppingCarts.update(localCartId(vendor1.id), {
      lastPurchasedAt: date1,
    })
    await db.shoppingCarts.update(localCartId(vendor2.id), {
      lastPurchasedAt: date2,
    })

    // When getting lastPurchasedByVendor
    const result = await getLastPurchasedByVendor()

    // Then each vendor id maps to its cart's lastPurchasedAt
    expect(result.get(vendor1.id)?.getTime()).toBe(date1.getTime())
    expect(result.get(vendor2.id)?.getTime()).toBe(date2.getTime())
    // And the no-vendor cart maps to null (no lastPurchasedAt)
    expect(result.get(null)).toBeNull()
  })

  it('log quantity reflects item packed state at time of checkout', async () => {
    // Given an item with pre-existing packedQuantity (simulating manual adjustment)
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 1,
      packedQuantity: 5, // pre-existing stock
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await addToCart(localCartId(vendor.id), item.id, 3)

    // When checkout is called
    await checkout(localCartId(vendor.id))

    // Then the log quantity reflects total after purchase (existing + bought)
    const logs = await getItemLogs(item.id)
    expect(logs).toHaveLength(1)
    expect(logs[0]?.delta).toBe(3)
    expect(logs[0]?.quantity).toBe(8) // 5 existing + 3 bought = 8
  })

  it('checkout increments packedQuantity of each item', async () => {
    // Given an item with known packedQuantity
    const vendor = await createVendor('Test Vendor')
    const item = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 5,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    // And a cart with that item and a quantity
    await addToCart(localCartId(vendor.id), item.id, 3)

    // When checkout is called
    await checkout(localCartId(vendor.id))

    // Then item.packedQuantity should increase by the cart quantity
    const updatedItem = await getItem(item.id)
    expect(updatedItem?.packedQuantity).toBe(8)
  })
})

describe('Vendor operations', () => {
  beforeEach(async () => {
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.items.clear()
    await db.itemStocks.clear()
  })

  it('user can create a vendor', async () => {
    // Given a vendor name
    const name = 'Costco'

    // When creating the vendor
    const vendor = await createVendor(name)

    // Then vendor is persisted with id and createdAt
    expect(vendor.id).toBeDefined()
    expect(vendor.name).toBe('Costco')
    expect(vendor.createdAt).toBeInstanceOf(Date)
  })

  it('user can list all vendors', async () => {
    // Given two vendors
    await createVendor('Costco')
    await createVendor('Trader Joes')

    // When listing vendors
    const vendors = await getVendors()

    // Then both vendors are returned
    expect(vendors).toHaveLength(2)
    expect(vendors.map((v) => v.name)).toContain('Costco')
    expect(vendors.map((v) => v.name)).toContain('Trader Joes')
  })

  it('user can update a vendor name', async () => {
    // Given an existing vendor
    const vendor = await createVendor('Costco')

    // When updating the vendor name
    await updateVendor(vendor.id, { name: 'Costco Wholesale' })

    // Then the vendor is updated in the database
    const vendors = await getVendors()
    const updated = vendors.find((v) => v.id === vendor.id)
    expect(updated?.name).toBe('Costco Wholesale')
  })

  it('user can delete a vendor', async () => {
    // Given an existing vendor
    const vendor = await createVendor('Costco')

    // When deleting the vendor
    await deleteVendor(vendor.id)

    // Then the vendor is no longer in the database
    const vendors = await getVendors()
    expect(vendors.find((v) => v.id === vendor.id)).toBeUndefined()
  })

  it('user can delete a vendor and it is removed from all items', async () => {
    // Given a vendor and two items assigned to it
    const vendor = await createVendor('Costco')
    const item1 = await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [vendor.id],
    })
    const item2 = await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [vendor.id],
    })
    const item3 = await createItem({
      name: 'Bread',
      packageUnit: 'loaf',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
    })

    // When deleting the vendor
    await deleteVendor(vendor.id)

    // Then the vendor is gone
    const vendors = await getVendors()
    expect(vendors.find((v) => v.id === vendor.id)).toBeUndefined()

    // And the vendor is removed from items that had it
    const updated1 = await getItem(item1.id)
    const updated2 = await getItem(item2.id)
    expect(updated1?.vendorIds).not.toContain(vendor.id)
    expect(updated2?.vendorIds).not.toContain(vendor.id)

    // And items without this vendor are unaffected
    const updated3 = await getItem(item3.id)
    expect(updated3?.vendorIds ?? []).toEqual([])
  })
})

describe('getItemCountByVendor', () => {
  beforeEach(async () => {
    await db.vendors.clear()
    await db.shoppingCarts.clear()
    await db.items.clear()
    await db.itemStocks.clear()
  })

  it('returns count of items assigned to a vendor', async () => {
    // Given a vendor with two assigned items and one unassigned
    const vendor = await createVendor('Costco')
    await createItem({
      name: 'Milk',
      packageUnit: 'gallon',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [vendor.id],
    })
    await createItem({
      name: 'Eggs',
      packageUnit: 'dozen',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [vendor.id],
    })
    await createItem({
      name: 'Bread',
      packageUnit: 'loaf',
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      tagIds: [],
      vendorIds: [],
    })

    // When counting items for the vendor
    const count = await getItemCountByVendor(vendor.id)

    // Then only the two assigned items are counted
    expect(count).toBe(2)
  })
})

describe('getItemCountsByTag', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
  })

  it('user sees the direct item count of every tag from one read', async () => {
    // Given Milk and Eggs tagged dairy, Milk also tagged cold, Bread untagged
    await createItem({ name: 'Milk', tagIds: ['dairy', 'cold'], vendorIds: [] })
    await createItem({ name: 'Eggs', tagIds: ['dairy'], vendorIds: [] })
    await createItem({ name: 'Bread', tagIds: [], vendorIds: [] })

    // When every count is read
    const counts = await getItemCountsByTag()

    // Then each tag has the same count getItemCountByTag gives, and a tag
    // with no item is not in the map
    expect(Object.fromEntries(counts)).toEqual({ dairy: 2, cold: 1 })
    expect(counts.get('dairy')).toBe(await getItemCountByTag('dairy'))
  })
})

describe('getTagCountByType', () => {
  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
  })

  it('returns count of tags under a tag type', async () => {
    // Given a tag type with three tags
    const tagType = await createTagType({ name: 'Type' })
    await createTag({ name: 'Dairy', typeId: tagType.id })
    await createTag({ name: 'Meat', typeId: tagType.id })
    await createTag({ name: 'Produce', typeId: tagType.id })

    // And another tag type with one tag (should not be counted)
    const otherType = await createTagType({ name: 'Other' })
    await createTag({ name: 'Frozen', typeId: otherType.id })

    // When counting tags for the first type
    const count = await getTagCountByType(tagType.id)

    // Then only tags of that type are counted
    expect(count).toBe(3)
  })
})

describe('Item cascade operations', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.cartItems.clear()
    await db.shoppingCarts.clear()
  })

  it('deleteItem cascades to inventory logs', async () => {
    // Given an item with inventory logs
    const item = await createItem({
      name: 'Test Item',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 2,
      packageUnit: 'package',
      targetUnit: 'package',
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await db.inventoryLogs.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      delta: 5,
      // `quantity` is REQUIRED on `InventoryLog` — the stock level AFTER the
      // log. These fixtures omitted it. The tests here only COUNT logs, so no
      // assertion pins the value; it is set to the running total the deltas
      // describe, starting from the item's packedQuantity of 0.
      quantity: 5,
      occurredAt: new Date(),
      createdAt: new Date(),
    })
    await db.inventoryLogs.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      delta: -2,
      // `quantity` is REQUIRED on `InventoryLog` — the stock level AFTER the
      // log. These fixtures omitted it. The tests here only COUNT logs, so no
      // assertion pins the value; it is set to the running total the deltas
      // describe, starting from the item's packedQuantity of 0.
      quantity: 3,
      occurredAt: new Date(),
      createdAt: new Date(),
    })

    // When item is deleted
    await deleteItem(item.id)

    // Then inventory logs are also deleted
    const logs = await db.inventoryLogs
      .where('itemId')
      .equals(item.id)
      .toArray()
    expect(logs).toHaveLength(0)
  })

  it('deleteItem cascades to cart items', async () => {
    // Given an item in a shopping cart
    const item = await createItem({
      name: 'Test Item',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 2,
      packageUnit: 'package',
      targetUnit: 'package',
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const cartId = crypto.randomUUID()
    await db.shoppingCarts.put({ id: cartId })
    await db.cartItems.add({
      id: crypto.randomUUID(),
      cartId,
      itemId: item.id,
      quantity: 3,
    })

    // When item is deleted
    await deleteItem(item.id)

    // Then cart items are also deleted
    const cartItems = await db.cartItems
      .where('itemId')
      .equals(item.id)
      .toArray()
    expect(cartItems).toHaveLength(0)
  })
})

describe('Count helpers for item relations', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.cartItems.clear()
    await db.shoppingCarts.clear()
  })

  it('getInventoryLogCountByItem returns correct count', async () => {
    // Given an item with 3 inventory logs
    const item = await createItem({
      name: 'Test Item',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 2,
      packageUnit: 'package',
      targetUnit: 'package',
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    await db.inventoryLogs.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      delta: 5,
      // `quantity` is REQUIRED on `InventoryLog` — the stock level AFTER the
      // log. These fixtures omitted it. The tests here only COUNT logs, so no
      // assertion pins the value; it is set to the running total the deltas
      // describe, starting from the item's packedQuantity of 0.
      quantity: 5,
      occurredAt: new Date(),
      createdAt: new Date(),
    })
    await db.inventoryLogs.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      delta: -2,
      // `quantity` is REQUIRED on `InventoryLog` — the stock level AFTER the
      // log. These fixtures omitted it. The tests here only COUNT logs, so no
      // assertion pins the value; it is set to the running total the deltas
      // describe, starting from the item's packedQuantity of 0.
      quantity: 3,
      occurredAt: new Date(),
      createdAt: new Date(),
    })
    await db.inventoryLogs.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      delta: 1,
      // `quantity` is REQUIRED on `InventoryLog` — the stock level AFTER the
      // log. These fixtures omitted it. The tests here only COUNT logs, so no
      // assertion pins the value; it is set to the running total the deltas
      // describe, starting from the item's packedQuantity of 0.
      quantity: 4,
      occurredAt: new Date(),
      createdAt: new Date(),
    })

    // When counting logs
    const count = await getInventoryLogCountByItem(item.id)

    // Then count is correct
    expect(count).toBe(3)
  })

  it('getCartItemCountByItem returns correct count', async () => {
    // Given an item in 2 different carts
    const item = await createItem({
      name: 'Test Item',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 2,
      packageUnit: 'package',
      targetUnit: 'package',
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const cartId1 = crypto.randomUUID()
    const cartId2 = crypto.randomUUID()
    await db.shoppingCarts.put({ id: cartId1 })
    await db.shoppingCarts.put({ id: cartId2 })
    await db.cartItems.add({
      id: crypto.randomUUID(),
      cartId: cartId1,
      itemId: item.id,
      quantity: 3,
    })
    await db.cartItems.add({
      id: crypto.randomUUID(),
      cartId: cartId2,
      itemId: item.id,
      quantity: 1,
    })

    // When counting cart items
    const count = await getCartItemCountByItem(item.id)

    // Then count is correct
    expect(count).toBe(2)
  })

  // Both counts back the Stock-tab "Remove from location" confirmation, which
  // names one location. Scoped counts must match exactly what
  // removeItemFromLocation deletes for that pair — no more, no less.
  it('getInventoryLogCountByItem counts only the given location when scoped', async () => {
    // Given an item with logs in the default location, another location, and
    // one legacy log carrying no locationId at all
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await addInventoryLog({
      itemId: item.id,
      locationId: DEFAULT_LOCATION_ID,
      delta: 1,
      quantity: 1,
      occurredAt: new Date(),
    })
    await addInventoryLog({
      itemId: item.id,
      locationId: 'loc-other',
      delta: 2,
      quantity: 2,
      occurredAt: new Date(),
    })
    await db.inventoryLogs.add({
      id: crypto.randomUUID(),
      itemId: item.id,
      delta: 3,
      quantity: 3,
      occurredAt: new Date(),
      createdAt: new Date(),
    })

    // When counting per location
    // Then the default location owns its own log plus the legacy one (an
    // absent locationId reads as the default location, matching getItemLogs
    // and removeItemFromLocation), the other location owns exactly one, and
    // the unscoped call still counts every log
    expect(await getInventoryLogCountByItem(item.id, DEFAULT_LOCATION_ID)).toBe(
      2,
    )
    expect(await getInventoryLogCountByItem(item.id, 'loc-other')).toBe(1)
    expect(await getInventoryLogCountByItem(item.id)).toBe(3)
  })

  it('getCartItemCountByItem counts only the given location when scoped', async () => {
    // Given an item in two carts of one location and one cart of another
    const item = await createItem({ name: 'Milk', tagIds: [] })
    const here = cartIdFor(DEFAULT_LOCATION_ID, null)
    const hereVendor = cartIdFor(DEFAULT_LOCATION_ID, 'vendor-1')
    const elsewhere = cartIdFor('loc-other', null)
    for (const cartId of [here, hereVendor, elsewhere]) {
      await db.shoppingCarts.put({ id: cartId })
      await addToCart(cartId, item.id, 1)
    }

    // When counting per location
    // Then each location reports only its own cart entries, and the unscoped
    // call still counts every entry
    expect(await getCartItemCountByItem(item.id, DEFAULT_LOCATION_ID)).toBe(2)
    expect(await getCartItemCountByItem(item.id, 'loc-other')).toBe(1)
    expect(await getCartItemCountByItem(item.id)).toBe(3)
  })
})

describe('Recipe operations', () => {
  beforeEach(async () => {
    await db.recipes.clear()
    await db.items.clear()
    await db.itemStocks.clear()
  })

  it('user can create a recipe', async () => {
    const recipe = await createRecipe({ name: 'Pasta Dinner' })
    expect(recipe.id).toBeDefined()
    expect(recipe.name).toBe('Pasta Dinner')
    expect(recipe.items).toEqual([])
    expect(recipe.createdAt).toBeInstanceOf(Date)
    expect(recipe.updatedAt).toBeInstanceOf(Date)
  })

  it('user can create a recipe with initial items', async () => {
    const recipe = await createRecipe({
      name: 'Omelette',
      items: [{ itemId: 'item-1', defaultAmount: 2 }],
    })
    expect(recipe.items).toHaveLength(1)
    expect(recipe.items[0]?.itemId).toBe('item-1')
    expect(recipe.items[0]?.defaultAmount).toBe(2)
  })

  it('user can retrieve a recipe by id', async () => {
    const created = await createRecipe({ name: 'Salad' })
    const retrieved = await getRecipe(created.id)
    expect(retrieved?.name).toBe('Salad')
  })

  it('user can list all recipes', async () => {
    await createRecipe({ name: 'Pasta Dinner' })
    await createRecipe({ name: 'Omelette' })
    const recipes = await getRecipes()
    expect(recipes).toHaveLength(2)
  })

  it('user can update a recipe name', async () => {
    const recipe = await createRecipe({ name: 'Pasta' })
    await updateRecipe(recipe.id, { name: 'Pasta Carbonara' })
    const updated = await getRecipe(recipe.id)
    expect(updated?.name).toBe('Pasta Carbonara')
  })

  it('user can update recipe items', async () => {
    const recipe = await createRecipe({ name: 'Pasta' })
    const newItems = [{ itemId: 'item-1', defaultAmount: 3 }]
    await updateRecipe(recipe.id, { items: newItems })
    const updated = await getRecipe(recipe.id)
    expect(updated?.items).toEqual(newItems)
  })

  it('user can delete a recipe', async () => {
    const recipe = await createRecipe({ name: 'Pasta' })
    await deleteRecipe(recipe.id)
    const retrieved = await getRecipe(recipe.id)
    expect(retrieved).toBeUndefined()
  })

  it('getItemCountByRecipe returns number of items in recipe', async () => {
    const recipe = await createRecipe({
      name: 'Pasta',
      items: [
        { itemId: 'item-1', defaultAmount: 1 },
        { itemId: 'item-2', defaultAmount: 2 },
      ],
    })
    const count = await getItemCountByRecipe(recipe.id)
    expect(count).toBe(2)
  })

  it('deleteItem removes item from recipe items arrays', async () => {
    const item = await createItem({
      name: 'Flour',
      targetUnit: 'package',
      tagIds: [],
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: 1,
    })
    const recipe = await createRecipe({
      name: 'Pasta',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })
    await deleteItem(item.id)
    const updated = await getRecipe(recipe.id)
    expect(updated?.items).toEqual([])
  })

  it('user can record lastCookedAt on a recipe', async () => {
    // Given a recipe exists
    const recipe = await createRecipe({ name: 'Soup' })
    expect(recipe.lastCookedAt).toBeUndefined()

    // When lastCookedAt is updated
    const before = new Date()
    await updateRecipeLastCookedAt(recipe.id)
    const after = new Date()

    // Then the recipe has a lastCookedAt timestamp
    const updated = await getRecipe(recipe.id)
    expect(updated?.lastCookedAt).toBeDefined()
    expect(updated?.lastCookedAt?.getTime()).toBeGreaterThanOrEqual(
      before.getTime(),
    )
    expect(updated?.lastCookedAt?.getTime()).toBeLessThanOrEqual(
      after.getTime(),
    )
    // And updatedAt is unchanged
    expect(updated?.updatedAt.getTime()).toEqual(recipe.updatedAt.getTime())
  })
})

describe('migrateTagColorTints', () => {
  beforeEach(async () => {
    await db.tagTypes.clear()
  })

  it('user can migrate tint tag type colors to their bold equivalents', async () => {
    // Given tag types with legacy tint color values in the DB
    await db.tagTypes.bulkPut([
      { id: 'tt-red', name: 'Ingredient', color: 'red-inverse' as TagColor },
      { id: 'tt-blue', name: 'Storage', color: 'blue-inverse' as TagColor },
      { id: 'tt-green', name: 'Category', color: 'green' as TagColor },
    ])

    // When migration runs
    await migrateTagColorTints()

    // Then tint colors are replaced with their base equivalents; bold colors are unchanged
    // red-inverse → rose (red removed from 10-hue system; rose is the nearest equivalent)
    const types = await getAllTagTypes()
    expect(types.find((t) => t.id === 'tt-red')?.color).toBe('rose')
    expect(types.find((t) => t.id === 'tt-blue')?.color).toBe('blue')
    expect(types.find((t) => t.id === 'tt-green')?.color).toBe('green')
  })

  it('user sees no changes when no tint colors exist', async () => {
    // Given tag types that already have bold colors
    await db.tagTypes.bulkPut([
      { id: 'tt-teal', name: 'Category', color: 'teal' as TagColor },
    ])

    // When migration runs
    await migrateTagColorTints()

    // Then nothing changes
    const types = await getAllTagTypes()
    expect(types.find((t) => t.id === 'tt-teal')?.color).toBe('teal')
  })
})

describe('seedDefaultData', () => {
  beforeEach(async () => {
    await db.tags.clear()
    await db.tagTypes.clear()
  })

  it('user can see EN default tag types seeded on first launch', async () => {
    // Given an empty database (cleared in beforeEach)

    // When seeding with English
    await seedDefaultData('en')

    // Then EN tag types exist
    const tagTypes = await getAllTagTypes()
    const names = tagTypes.map((t) => t.name)
    expect(names).toContain('Storage')
    expect(names).toContain('Diet')
    expect(names).toContain('Category')
  })

  it('user can see TW default tag types seeded on first launch', async () => {
    // Given an empty database

    // When seeding with Taiwanese Mandarin
    await seedDefaultData('tw')

    // Then TW tag types exist
    const tagTypes = await getAllTagTypes()
    const names = tagTypes.map((t) => t.name)
    expect(names).toContain('保存方式')
    expect(names).toContain('飲食型態')
    expect(names).toContain('食材分類')
  })

  it('user can see EN default tags under Storage tag type', async () => {
    // Given an empty database

    // When seeding with English
    await seedDefaultData('en')

    // Then Storage tag type exists with correct tags
    const tagTypes = await getAllTagTypes()
    const storageType = tagTypes.find((t) => t.name === 'Storage')
    expect(storageType).toBeDefined()

    const tags = await getAllTags()
    const storageTags = tags
      .filter((tag) => tag.typeId === storageType?.id)
      .map((t) => t.name)
    expect(storageTags).toContain('freezer')
    expect(storageTags).toContain('fridge')
    expect(storageTags).toContain('pantry')
  })
})

describe('shelves', () => {
  beforeEach(async () => {
    await db.shelves.clear()
  })

  it('user can create a shelf (selection type)', async () => {
    // Given shelf data for a selection shelf
    const data = {
      name: 'Breakfast',
      type: 'selection' as const,
      order: 0,
      itemIds: [],
    }

    // When creating the shelf
    const shelf = await createShelf(data)

    // Then shelf is persisted with id and timestamps
    expect(shelf.id).toBeDefined()
    expect(shelf.name).toBe('Breakfast')
    expect(shelf.type).toBe('selection')
    expect(shelf.order).toBe(0)
    expect(shelf.createdAt).toBeInstanceOf(Date)
    expect(shelf.updatedAt).toBeInstanceOf(Date)
  })

  it('user can create a filter shelf', async () => {
    // Given shelf data for a filter shelf
    const data = {
      name: 'Low Stock',
      type: 'filter' as const,
      order: 1,
    }

    // When creating the filter shelf
    const shelf = await createShelf(data)

    // Then shelf is persisted with id and type
    expect(shelf.id).toBeDefined()
    expect(shelf.type).toBe('filter')
  })

  it('user can get a shelf by id', async () => {
    // Given an existing shelf
    const created = await createShelf({
      name: 'Pantry',
      type: 'selection',
      order: 0,
    })

    // When getting the shelf by id
    const found = await getShelf(created.id)

    // Then the correct shelf is returned
    expect(found).toBeDefined()
    expect(found?.id).toBe(created.id)
    expect(found?.name).toBe('Pantry')
  })

  it('user can list shelves ordered by order field', async () => {
    // Given three shelves with different order values
    await createShelf({ name: 'Third', type: 'selection', order: 2 })
    await createShelf({ name: 'First', type: 'selection', order: 0 })
    await createShelf({ name: 'Second', type: 'filter', order: 1 })

    // When listing shelves
    const shelves = await listShelves()

    // Then shelves are returned in ascending order
    expect(shelves).toHaveLength(3)
    expect(shelves[0]?.name).toBe('First')
    expect(shelves[1]?.name).toBe('Second')
    expect(shelves[2]?.name).toBe('Third')
  })

  it('user can update a shelf', async () => {
    // Given an existing shelf
    const shelf = await createShelf({
      name: 'Old Name',
      type: 'selection',
      order: 0,
    })
    const originalUpdatedAt = shelf.updatedAt

    // When updating the shelf name
    const updated = await updateShelf(shelf.id, { name: 'New Name' })

    // Then the shelf reflects the new name and updatedAt is refreshed
    expect(updated.name).toBe('New Name')
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(
      originalUpdatedAt.getTime(),
    )
  })

  it('user can delete a shelf', async () => {
    // Given an existing shelf
    const shelf = await createShelf({
      name: 'To Delete',
      type: 'selection',
      order: 0,
    })

    // When deleting the shelf
    await deleteShelf(shelf.id)

    // Then the shelf no longer exists
    const found = await getShelf(shelf.id)
    expect(found).toBeUndefined()
  })

  it('user can reorder shelves', async () => {
    // Given three shelves in initial order
    const a = await createShelf({ name: 'A', type: 'selection', order: 0 })
    const b = await createShelf({ name: 'B', type: 'selection', order: 1 })
    const c = await createShelf({ name: 'C', type: 'selection', order: 2 })

    // When reordering to C, A, B
    await reorderShelves([c.id, a.id, b.id])

    // Then shelves are listed in the new order
    const shelves = await listShelves()
    expect(shelves[0]?.name).toBe('C')
    expect(shelves[1]?.name).toBe('A')
    expect(shelves[2]?.name).toBe('B')
  })

  it('user can reorder items in a selection shelf', async () => {
    // Given a selection shelf with itemIds
    const shelf = await createShelf({
      name: 'Weekly',
      type: 'selection',
      order: 0,
      itemIds: ['id-1', 'id-2', 'id-3'],
    })

    // When reordering the items
    await reorderShelfItems(shelf.id, ['id-3', 'id-1', 'id-2'])

    // Then the shelf reflects the new item order
    const updated = await getShelf(shelf.id)
    expect(updated?.itemIds).toEqual(['id-3', 'id-1', 'id-2'])
  })
})

describe('locations', () => {
  beforeEach(async () => {
    await db.locations.clear()
  })

  it('user can list locations ordered by order', async () => {
    // Given three locations created out of order
    const a = await createLocation('Office')
    const b = await createLocation('Cabin')
    await reorderLocations([b.id, a.id])

    // When listing locations
    const locations = await getLocations()

    // Then they come back sorted by their order field
    expect(locations.map((l) => l.name)).toEqual(['Cabin', 'Office'])
  })

  it('user can create a location', async () => {
    // Given a location name
    // When the user creates the location
    const location = await createLocation('Beach House')

    // Then it is persisted with id, order, and timestamps
    expect(location.id).toBeDefined()
    expect(location.name).toBe('Beach House')
    expect(location.order).toBe(0)
    expect(location.createdAt).toBeInstanceOf(Date)
    expect(location.updatedAt).toBeInstanceOf(Date)
  })

  it('user can create a location with a trimmed name', async () => {
    // Given a name with surrounding whitespace
    // When the user creates the location
    const location = await createLocation('  Garage  ')

    // Then the stored name is trimmed
    expect(location.name).toBe('Garage')
  })

  it('appends each new location after the current highest order', async () => {
    // Given two existing locations
    const first = await createLocation('First')
    const second = await createLocation('Second')

    // When a third is created
    const third = await createLocation('Third')

    // Then orders are sequential
    expect(first.order).toBe(0)
    expect(second.order).toBe(1)
    expect(third.order).toBe(2)
  })

  it('user can rename a location', async () => {
    // Given an existing location
    const location = await createLocation('Old Name')

    // When the user renames it
    const updated = await updateLocation(location.id, { name: 'New Name' })

    // Then the name is updated and updatedAt advances
    expect(updated.name).toBe('New Name')
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(
      location.updatedAt.getTime(),
    )
  })

  it('user can delete a non-default location', async () => {
    // Given a non-default location
    const location = await createLocation('Temporary')

    // When the user deletes it
    await deleteLocation(location.id)

    // Then it is gone
    expect(await db.locations.get(location.id)).toBeUndefined()
  })

  it('user cannot delete the default location', async () => {
    // Given the default location exists
    const now = new Date()
    await db.locations.put({
      id: DEFAULT_LOCATION_ID,
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    })

    // When the user attempts to delete it
    // Then it throws and the row remains
    await expect(deleteLocation(DEFAULT_LOCATION_ID)).rejects.toThrow()
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toBeDefined()
  })

  it('user can reorder locations', async () => {
    // Given three locations
    const a = await createLocation('A')
    const b = await createLocation('B')
    const c = await createLocation('C')

    // When the user reorders them C, A, B
    await reorderLocations([c.id, a.id, b.id])

    // Then the stored order reflects the new sequence
    const locations = await getLocations()
    expect(locations.map((l) => l.name)).toEqual(['C', 'A', 'B'])
  })
})

// A unit switch rewrites the Item, one ItemStock per location and one recipe
// per affected `defaultAmount`. Written separately, a failure partway leaves
// the item on the NEW unit while some rows still hold OLD-unit numbers — mixed
// units, silently. These tests exist for the rollback, not the happy path.
describe('applyUnitSwitchBatch', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.locations.clear()
  })

  // Three locations holding three DIFFERENT sets of numbers and two recipes
  // with two different amounts. One of each cannot tell a rollback from a lucky
  // write order, and identical numbers cannot tell "restored" from "overwritten
  // with a neighbour's values".
  const seedUnitSwitch = async () => {
    const home = await createLocation('Home')
    const cabin = await createLocation('Cabin')
    const office = await createLocation('Office')
    const item = await createItem(
      {
        name: 'Flour',
        tagIds: [],
        packageUnit: 'pack',
        measurementUnit: 'g',
        amountPerPackage: 500,
        targetUnit: 'measurement',
        consumeAmount: 100,
        targetQuantity: 1000,
        refillThreshold: 200,
        packedQuantity: 2,
        unpackedQuantity: 250,
      },
      home.id,
    )
    await upsertItemStock(item.id, cabin.id, {
      targetQuantity: 2000,
      refillThreshold: 500,
      packedQuantity: 1,
      unpackedQuantity: 100,
    })
    await upsertItemStock(item.id, office.id, {
      targetQuantity: 500,
      refillThreshold: 250,
      packedQuantity: 3,
      unpackedQuantity: 50,
    })
    const bread = await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 500 }],
    })
    const cake = await createRecipe({
      name: 'Cake',
      items: [{ itemId: item.id, defaultAmount: 200 }],
    })
    return { item, home, cabin, office, bread, cake }
  }

  // The measurement -> package switch at 500 g per pack, precomputed exactly as
  // the Info tab precomputes it before the transaction opens.
  const switchToPackages = (
    seed: Awaited<ReturnType<typeof seedUnitSwitch>>,
  ) => ({
    itemId: seed.item.id,
    locationId: seed.home.id,
    updates: { targetUnit: 'package' as const, consumeAmount: 1 },
    stockConversions: [
      {
        locationId: seed.home.id,
        quantities: {
          unpackedQuantity: 0.5,
          targetQuantity: 2,
          refillThreshold: 0.4,
        },
      },
      {
        locationId: seed.cabin.id,
        quantities: {
          unpackedQuantity: 0.2,
          targetQuantity: 4,
          refillThreshold: 1,
        },
      },
      {
        locationId: seed.office.id,
        quantities: {
          unpackedQuantity: 0.1,
          targetQuantity: 1,
          refillThreshold: 0.5,
        },
      },
    ],
    recipeUpdates: [
      {
        recipeId: seed.bread.id,
        items: [{ itemId: seed.item.id, defaultAmount: 1 }],
      },
      {
        recipeId: seed.cake.id,
        items: [{ itemId: seed.item.id, defaultAmount: 1 }],
      },
    ],
  })

  const stockByLocation = async (itemId: string) =>
    new Map((await getItemStocks(itemId)).map((s) => [s.locationId, s]))

  it('user switching the unit gets the item, every location and every recipe written', async () => {
    // Given an item tracked in grams, stocked in three locations, used by two
    // recipes
    const seed = await seedUnitSwitch()

    // When the switch to packages is committed
    await applyUnitSwitchBatch(switchToPackages(seed))

    // Then all three write groups landed
    const item = await getItem(seed.item.id, seed.home.id)
    expect(item?.targetUnit).toBe('package')
    expect(item?.consumeAmount).toBe(1)

    const stocks = await stockByLocation(seed.item.id)
    expect(stocks.get(seed.home.id)).toMatchObject({
      unpackedQuantity: 0.5,
      targetQuantity: 2,
      refillThreshold: 0.4,
    })
    expect(stocks.get(seed.cabin.id)).toMatchObject({
      unpackedQuantity: 0.2,
      targetQuantity: 4,
      refillThreshold: 1,
    })
    expect(stocks.get(seed.office.id)).toMatchObject({
      unpackedQuantity: 0.1,
      targetQuantity: 1,
      refillThreshold: 0.5,
    })

    const recipes = await getRecipes()
    expect(recipes.find((r) => r.id === seed.bread.id)?.items[0]).toMatchObject(
      {
        defaultAmount: 1,
      },
    )
    expect(recipes.find((r) => r.id === seed.cake.id)?.items[0]).toMatchObject({
      defaultAmount: 1,
    })
  })

  it('user loses nothing when a write fails partway — the whole switch rolls back', async () => {
    // Given the same fixture, and a recipe write that fails on the SECOND
    // recipe: by then the item, all three stock rows and one recipe have
    // already been written inside the transaction
    const seed = await seedUnitSwitch()
    const realUpdate = db.recipes.update.bind(db.recipes)
    let recipeWrites = 0
    const spy = vi.spyOn(db.recipes, 'update').mockImplementation(((
      ...args: unknown[]
    ) => {
      recipeWrites += 1
      if (recipeWrites === 2) throw new Error('recipe write failed')
      return (realUpdate as (...a: unknown[]) => unknown)(...args)
    }) as unknown as typeof db.recipes.update)

    // When the switch is committed
    await expect(applyUnitSwitchBatch(switchToPackages(seed))).rejects.toThrow()
    expect(recipeWrites).toBe(2)
    spy.mockRestore()

    // Then NOTHING committed — the item is still on the old unit...
    const item = await getItem(seed.item.id, seed.home.id)
    expect(item?.targetUnit).toBe('measurement')
    expect(item?.consumeAmount).toBe(100)

    // ...every location still holds its own old-unit quantities...
    const stocks = await stockByLocation(seed.item.id)
    expect(stocks.get(seed.home.id)).toMatchObject({
      unpackedQuantity: 250,
      targetQuantity: 1000,
      refillThreshold: 200,
      packedQuantity: 2,
    })
    expect(stocks.get(seed.cabin.id)).toMatchObject({
      unpackedQuantity: 100,
      targetQuantity: 2000,
      refillThreshold: 500,
      packedQuantity: 1,
    })
    expect(stocks.get(seed.office.id)).toMatchObject({
      unpackedQuantity: 50,
      targetQuantity: 500,
      refillThreshold: 250,
      packedQuantity: 3,
    })

    // ...and both recipes still hold their old amounts, including the one whose
    // write succeeded before the failure
    const recipes = await getRecipes()
    expect(recipes.find((r) => r.id === seed.bread.id)?.items[0]).toMatchObject(
      {
        defaultAmount: 500,
      },
    )
    expect(recipes.find((r) => r.id === seed.cake.id)?.items[0]).toMatchObject({
      defaultAmount: 200,
    })
  })
})

describe('applyShelfFilterPicksBatch', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.recipes.clear()
  })

  it('user can apply tag, vendor and recipe picks in one press', async () => {
    // Given an item carrying neither the tag nor the vendor, and a recipe without it
    const item = await createItem({
      name: 'Oat Milk',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })
    const recipe = await createRecipe({ name: 'Pancakes', items: [] })

    // When the picks are applied
    await applyShelfFilterPicksBatch({
      itemId: item.id,
      addTagIds: ['frozen'],
      addVendorIds: ['v1'],
      addRecipeId: recipe.id,
    })

    // Then all three land
    const saved = await db.items.get(item.id)
    expect(saved?.tagIds).toContain('frozen')
    expect(saved?.vendorIds).toContain('v1')
    const savedRecipe = await db.recipes.get(recipe.id)
    expect(savedRecipe?.items.map((ri) => ri.itemId)).toContain(item.id)
  })

  it('rolls back the item write when the recipe write fails', async () => {
    // Given an item and a recipe id that does not exist
    const item = await createItem({
      name: 'Oat Milk',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })

    // When the recipe half of the batch throws
    await expect(
      applyShelfFilterPicksBatch({
        itemId: item.id,
        addTagIds: ['frozen'],
        addVendorIds: [],
        addRecipeId: 'no-such-recipe',
      }),
    ).rejects.toThrow()

    // Then the tag write is rolled back too — the whole press either lands or does not.
    // This is the assertion the Dexie transaction exists for; a sequential
    // implementation leaves 'frozen' on the item and passes everything else.
    const saved = await db.items.get(item.id)
    expect(saved?.tagIds).not.toContain('frozen')
  })

  it('does not duplicate ids that are already present', async () => {
    // Given an item that already carries the tag and vendor, in a recipe that already
    // holds it — the shape two quick presses produce
    const item = await createItem({
      name: 'Oat Milk',
      tagIds: ['frozen'],
      vendorIds: ['v1'],
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })
    const recipe = await createRecipe({
      name: 'Pancakes',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    // When the same picks are applied again
    await applyShelfFilterPicksBatch({
      itemId: item.id,
      addTagIds: ['frozen'],
      addVendorIds: ['v1'],
      addRecipeId: recipe.id,
    })

    // Then nothing is duplicated and the existing recipe amount is untouched
    const saved = await db.items.get(item.id)
    expect(saved?.tagIds).toEqual(['frozen'])
    expect(saved?.vendorIds).toEqual(['v1'])
    const savedRecipe = await db.recipes.get(recipe.id)
    expect(savedRecipe?.items).toEqual([{ itemId: item.id, defaultAmount: 2 }])
  })

  it("uses the item's consumeAmount as the recipe entry's defaultAmount", async () => {
    const item = await createItem({
      name: 'Flour',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      consumeAmount: 3,
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })
    const recipe = await createRecipe({ name: 'Pancakes', items: [] })

    await applyShelfFilterPicksBatch({
      itemId: item.id,
      addTagIds: [],
      addVendorIds: [],
      addRecipeId: recipe.id,
    })

    const savedRecipe = await db.recipes.get(recipe.id)
    expect(savedRecipe?.items[0]?.defaultAmount).toBe(3)
  })

  it('falls back to defaultAmount 1 when consumeAmount is 0', async () => {
    // `|| 1`, not `?? 1`: defaultAmount 0 means "optional, unchecked" in cooking, so a
    // 0 consumeAmount would add an ingredient that silently does nothing.
    const item = await createItem({
      name: 'Salt',
      tagIds: [],
      vendorIds: [],
      targetUnit: 'package',
      consumeAmount: 0,
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })
    const recipe = await createRecipe({ name: 'Pancakes', items: [] })

    await applyShelfFilterPicksBatch({
      itemId: item.id,
      addTagIds: [],
      addVendorIds: [],
      addRecipeId: recipe.id,
    })

    const savedRecipe = await db.recipes.get(recipe.id)
    expect(savedRecipe?.items[0]?.defaultAmount).toBe(1)
  })
})

// ── The stock count log (design 2026-11-25, inventory log layout) ──
//
// Local `updateItem` is the write behind the Stock tab Save and Quick update.
// When it changes the on-hand total it writes ONE `stockCount` row in the
// same Dexie transaction. The other local stock writers (`checkout`,
// `createItem`, `addItemToLocation`, the unit switch) write none.
describe('stock count log rows', () => {
  async function flour(packedQuantity = 2, unpackedQuantity = 0) {
    // 500 g per bag, tracked in grams
    return createItem({
      name: 'Flour',
      packageUnit: 'bag',
      measurementUnit: 'g',
      amountPerPackage: 500,
      targetUnit: 'measurement',
      tagIds: [],
      targetQuantity: 1000,
      refillThreshold: 0,
      packedQuantity,
      unpackedQuantity,
      consumeAmount: 100,
    })
  }

  function stockCounts(logs: Awaited<ReturnType<typeof getItemLogs>>) {
    return logs.filter((l) => l.logKey === 'stockCount')
  }

  it('user saving a new amount writes one stock count row in packs', async () => {
    // Given 2 bags and 0 g
    const item = await flour()

    // When the user saves 1 bag and 470 g
    await updateItem(item.id, { packedQuantity: 1, unpackedQuantity: 470 })

    // Then one row says −0.06 bags, 1.94 bags after, with no note
    const logs = await getItemLogs(item.id)
    expect(logs).toHaveLength(1)
    const row = defined(logs[0], 'the stock count row')
    expect(row.logKey).toBe('stockCount')
    expect(row.delta).toBeCloseTo(-0.06, 9)
    expect(row.quantity).toBeCloseTo(1.94, 9)
    expect(row.locationId).toBe(DEFAULT_LOCATION_ID)
    expect(row.note).toBeUndefined()
    expect(row.logParams).toBeUndefined()
  })

  it('a save at another location logs at that location', async () => {
    // Given flour stocked at a second location
    const item = await flour()
    const garage = await createLocation('Garage')
    await addItemToLocation(item.id, garage.id)

    // When the user saves 3 bags at the garage
    await updateItem(item.id, { packedQuantity: 3 }, garage.id)

    // Then the row is at the garage, and it starts from the garage's 0
    expect(await getItemLogs(item.id)).toHaveLength(0)
    expect(await getItemLogs(item.id, garage.id)).toMatchObject([
      { logKey: 'stockCount', delta: 3, quantity: 3 },
    ])
  })

  it('a save that changes only the target writes no row', async () => {
    const item = await flour()

    await updateItem(item.id, { targetQuantity: 2000 })

    expect(await getItemLogs(item.id)).toHaveLength(0)
  })

  it('opening a bag (same total) writes no row', async () => {
    const item = await flour()

    await updateItem(item.id, { packedQuantity: 1, unpackedQuantity: 500 })

    expect(await getItemLogs(item.id)).toHaveLength(0)
  })

  it('a configuration save that changes amountPerPackage writes no row', async () => {
    // Given 2 bags and 300 g (2.6 bags at 500 g per bag)
    const item = await flour(2, 300)

    // When the Info tab saves 1000 g per bag, with no stock field
    await updateItem(item.id, { amountPerPackage: 1000 })

    // Then no row: the stock did not change
    expect(await getItemLogs(item.id)).toHaveLength(0)
  })

  it('creating an item with an amount writes no stock count row', async () => {
    const item = await flour(4)

    expect(await getItemLogs(item.id)).toHaveLength(0)
  })

  it('a checkout writes its purchase row and no stock count row', async () => {
    const vendor = await createVendor('Costco')
    const item = await flour()
    await addToCart(localCartId(vendor.id), item.id, 2)

    await checkout(localCartId(vendor.id), {
      logKey: 'purchase',
      logParams: { vendorId: vendor.id, vendorName: 'Costco' },
    })

    const logs = await getItemLogs(item.id)
    expect(logs).toHaveLength(1)
    expect(stockCounts(logs)).toHaveLength(0)
    expect(logs[0]?.logParams).toEqual({
      vendorId: vendor.id,
      vendorName: 'Costco',
    })
  })

  it('a unit switch writes no stock count row', async () => {
    const item = await flour(2, 300)

    await applyUnitSwitchBatch({
      itemId: item.id,
      updates: { targetUnit: 'package' },
      stockConversions: [
        {
          locationId: DEFAULT_LOCATION_ID,
          quantities: { unpackedQuantity: 0.6 },
        },
      ],
      recipeUpdates: [],
    })

    expect(await getItemLogs(item.id)).toHaveLength(0)
  })

  it('a failing log write leaves no stock change: the two are one transaction', async () => {
    // Given the log table refuses the write
    const item = await flour()
    const add = vi
      .spyOn(db.inventoryLogs, 'add')
      .mockRejectedValueOnce(new Error('log write failed on purpose'))

    // When the user saves 5 bags. `finally`: when the write is not reached
    // (a broken `updateItem`), the queued rejection must not leak into the
    // next test.
    try {
      await expect(updateItem(item.id, { packedQuantity: 5 })).rejects.toThrow(
        'log write failed on purpose',
      )
    } finally {
      add.mockRestore()
    }

    // Then the stock is still 2 bags
    expect((await getItemStock(item.id))?.packedQuantity).toBe(2)
  })
})

// Owner decision 2026-11-26 (design `docs/features/items/
// 2026-11-26-expiry-from-last-restock-design.md`): the last purchase date is
// the newest row at THIS location with `delta > 0`, of any kind. A stock count
// that raised the amount counts; one that lowered it does not. This reverses
// option A of the 2026-11-25 inventory log layout design.
describe('getLastPurchaseDate counts every row that added stock', () => {
  async function milk() {
    return createItem({
      name: 'Milk',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 2,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
    })
  }
  const MAR_1 = new Date('2026-03-01T00:00:00.000Z')
  const MAR_5 = new Date('2026-03-05T00:00:00.000Z')
  const MAR_8 = new Date('2026-03-08T00:00:00.000Z')

  it('user sees a checkout row as the last purchase date', async () => {
    // Given one checkout row
    const item = await milk()
    await addInventoryLog({
      itemId: item.id,
      delta: 2,
      quantity: 2,
      occurredAt: MAR_1,
      logKey: 'purchase',
    })

    // Then that row's date is the last purchase date
    expect((await getLastPurchaseDate(item.id))?.getTime()).toBe(
      MAR_1.getTime(),
    )
  })

  it('user sees a newer stock count that raised the amount as the last purchase date', async () => {
    // Given an old checkout, then a newer stock count that added stock
    const item = await milk()
    await addInventoryLog({
      itemId: item.id,
      delta: 2,
      quantity: 2,
      occurredAt: MAR_1,
      logKey: 'purchase',
    })
    await addInventoryLog({
      itemId: item.id,
      delta: 5,
      quantity: 7,
      occurredAt: MAR_5,
      logKey: 'stockCount',
    })

    // Then the stock count's date counts
    expect((await getLastPurchaseDate(item.id))?.getTime()).toBe(
      MAR_5.getTime(),
    )
  })

  it('user sees an old row with no logKey counted', async () => {
    // Given a purchase row written before logKey existed
    const item = await milk()
    await addInventoryLog({
      itemId: item.id,
      delta: 2,
      quantity: 2,
      occurredAt: MAR_1,
    })

    expect((await getLastPurchaseDate(item.id))?.getTime()).toBe(
      MAR_1.getTime(),
    )
  })

  it('a newer stock count that lowered or kept the amount does not move the date', async () => {
    // Given a stock count that added stock, then a newer one that took some
    // away, then a newer row with a zero delta
    const item = await milk()
    await addInventoryLog({
      itemId: item.id,
      delta: 3,
      quantity: 3,
      occurredAt: MAR_1,
      logKey: 'stockCount',
    })
    await addInventoryLog({
      itemId: item.id,
      delta: -1,
      quantity: 2,
      occurredAt: MAR_5,
      logKey: 'stockCount',
    })
    await addInventoryLog({
      itemId: item.id,
      delta: 0,
      quantity: 2,
      occurredAt: MAR_8,
    })

    // Then the date is still the row that added stock
    expect((await getLastPurchaseDate(item.id))?.getTime()).toBe(
      MAR_1.getTime(),
    )
  })

  it('a stock count that raised the amount at another location does not count here', async () => {
    // Given a checkout here, and a NEWER positive stock count in the garage
    const item = await milk()
    const garage = await createLocation('Garage')
    await addInventoryLog({
      itemId: item.id,
      delta: 2,
      quantity: 2,
      occurredAt: MAR_1,
      logKey: 'purchase',
    })
    await addInventoryLog({
      itemId: item.id,
      locationId: garage.id,
      delta: 4,
      quantity: 4,
      occurredAt: MAR_5,
      logKey: 'stockCount',
    })

    // Then each location sees only its own row
    expect((await getLastPurchaseDate(item.id))?.getTime()).toBe(
      MAR_1.getTime(),
    )
    expect((await getLastPurchaseDate(item.id, garage.id))?.getTime()).toBe(
      MAR_5.getTime(),
    )
  })

  it('an item with no row that added stock has no last purchase date', async () => {
    // Given only a row that took stock away
    const item = await milk()
    await addInventoryLog({
      itemId: item.id,
      delta: -1,
      quantity: -1,
      occurredAt: MAR_1,
      logKey: 'stockCount',
    })

    // Then there is no date, so a "days from purchase" item shows no expiry
    expect(await getLastPurchaseDate(item.id)).toBeNull()
  })

  it('user saving a higher amount moves the last purchase date to the save', async () => {
    // Given an old checkout row
    const item = await milk()
    await addInventoryLog({
      itemId: item.id,
      delta: 1,
      quantity: 1,
      occurredAt: MAR_1,
      logKey: 'purchase',
    })

    // When the user counts the stock and saves a higher amount
    const before = Date.now()
    await updateItem(item.id, { packedQuantity: 3 })

    // Then the stock count row is the newest row that added stock
    const date = await getLastPurchaseDate(item.id)
    expect(date?.getTime()).toBeGreaterThanOrEqual(before)
  })
})

// The "Active here" switch (`ItemStock.isActive`, Dexie v22). Owner answer Q1:
// a NEW stock row is always active, also when it copies an inactive row, and
// also with target 0. `ZERO_STOCK` carries no `isActive`, so a writer that
// forgot to write `true` would make a target-0 row read as inactive through
// `isStockActive`'s fallback. Every fixture here uses target 0 for that
// reason: with a target above 0 the fallback also says "active", and the test
// could not tell a writer that writes `true` from one that writes nothing.
describe('new stock rows are active (the Active here switch)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
  })

  // The stored value itself, not `isStockActive(row)`: the fallback gives
  // `false` for a target-0 row with no value, but reading the raw key also
  // fails for a writer that writes nothing on a row with a target.
  async function storedIsActive(itemId: string, locationId: string) {
    return (await getItemStock(itemId, locationId))?.isActive
  }

  it('user’s new item with no target opens active', async () => {
    // Given the Add dialog's input: target 0
    const item = await createItem({
      name: 'Tissue',
      tagIds: [],
      targetQuantity: 0,
    })

    // Then its stock row is active
    expect(await storedIsActive(item.id, DEFAULT_LOCATION_ID)).toBe(true)
  })

  it('upsertItemStock opens a new row active unless the caller says otherwise', async () => {
    const tissue = await createItem(
      { name: 'Tissue', tagIds: [] },
      DEFAULT_LOCATION_ID,
      { catalogOnly: true },
    )
    const cups = await createItem(
      { name: 'Cups', tagIds: [] },
      DEFAULT_LOCATION_ID,
      { catalogOnly: true },
    )

    await upsertItemStock(tissue.id, DEFAULT_LOCATION_ID, { packedQuantity: 1 })
    await upsertItemStock(cups.id, DEFAULT_LOCATION_ID, { isActive: false })

    expect(await storedIsActive(tissue.id, DEFAULT_LOCATION_ID)).toBe(true)
    expect(await storedIsActive(cups.id, DEFAULT_LOCATION_ID)).toBe(false)
  })

  it('user adding an item stocked nowhere to a location gets an active row', async () => {
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      { name: 'Tissue', tagIds: [] },
      DEFAULT_LOCATION_ID,
      { catalogOnly: true },
    )

    await addItemToLocation(item.id, cabin.id)

    expect(await storedIsActive(item.id, cabin.id)).toBe(true)
  })

  it('user adding an item inactive at home to another location gets an active row there, with the target copied', async () => {
    // Given an item turned off at home, with target 5
    const cabin = await createLocation('Cabin')
    const item = await createItem({
      name: 'Rice',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 1,
    })
    await updateItem(item.id, { isActive: false })
    expect(await storedIsActive(item.id, DEFAULT_LOCATION_ID)).toBe(false)

    // When the user stocks it at the cabin (copy-on-add from the home row)
    const copied = await addItemToLocation(item.id, cabin.id)

    // Then the cabin row is active, and the target and refill are copied
    expect(copied.isActive).toBe(true)
    expect(await storedIsActive(item.id, cabin.id)).toBe(true)
    expect(copied.targetQuantity).toBe(5)
    expect(copied.refillThreshold).toBe(1)
    // And the home row stays off
    expect(await storedIsActive(item.id, DEFAULT_LOCATION_ID)).toBe(false)
  })

  it('user buying an item not stocked at the cart’s location gets an active row there', async () => {
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      { name: 'Tissue', tagIds: [] },
      DEFAULT_LOCATION_ID,
      { catalogOnly: true },
    )
    await addToCart(cartIdFor(cabin.id, null), item.id, 2)

    await checkout(cartIdFor(cabin.id, null))

    expect(await storedIsActive(item.id, cabin.id)).toBe(true)
  })

  it('user cooking with an item not stocked at the location gets an active row there', async () => {
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      { name: 'Flour', tagIds: [] },
      DEFAULT_LOCATION_ID,
      { catalogOnly: true },
    )

    await consumeRecipesBatch({
      occurredAt: new Date(),
      locationId: cabin.id,
      recipeIds: [],
      items: [
        {
          itemId: item.id,
          packedQuantity: 0,
          unpackedQuantity: 0,
          delta: -1,
          quantity: 0,
        },
      ],
    })

    expect(await storedIsActive(item.id, cabin.id)).toBe(true)
  })

  it('user turning the switch off keeps the target and writes no stock count row', async () => {
    // Given an active item with target 5 and 2 packs
    const item = await createItem({
      name: 'Rice',
      tagIds: [],
      targetQuantity: 5,
      refillThreshold: 1,
      packedQuantity: 2,
    })

    // When the user saves only the switch, off
    await updateItem(item.id, { isActive: false })

    // Then the row is off, the target and amount stay
    const stock = await getItemStock(item.id, DEFAULT_LOCATION_ID)
    expect(stock).toMatchObject({
      isActive: false,
      targetQuantity: 5,
      refillThreshold: 1,
      packedQuantity: 2,
    })
    // And no log row is written: the on-hand total did not change
    expect(await getItemLogs(item.id)).toHaveLength(0)

    // When the user turns it on again, still no row
    await updateItem(item.id, { isActive: true })
    expect(await storedIsActive(item.id, DEFAULT_LOCATION_ID)).toBe(true)
    expect(await getItemLogs(item.id)).toHaveLength(0)
  })

  it('a save that turns the switch off and changes the amount writes one row, for the amount', async () => {
    const item = await createItem({
      name: 'Rice',
      tagIds: [],
      targetQuantity: 5,
      packedQuantity: 2,
    })

    await updateItem(item.id, { isActive: false, packedQuantity: 3 })

    expect(await getItemLogs(item.id)).toMatchObject([
      { logKey: 'stockCount', delta: 1, quantity: 3 },
    ])
  })
})

// The local twin of the server's `setItemRecipes` (design, *Local mode*). The
// same answers as `recipe-set-item.resolver.test.ts`, for one household.
describe('setItemRecipesBatch', () => {
  beforeEach(async () => {
    await db.recipes.clear()
    await db.items.clear()
    await db.itemStocks.clear()
  })

  async function makeItem(
    overrides: { consumeAmount?: number; consumable?: boolean } = {},
  ) {
    return createItem({
      name: 'Flour',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 1,
      unpackedQuantity: 0,
      consumeAmount: overrides.consumeAmount ?? 3,
      ...(overrides.consumable !== undefined
        ? { consumable: overrides.consumable }
        : {}),
    })
  }

  // `updatedAt` is a `new Date()`; wait so a second write gets a later time.
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

  async function itemsOf(recipeId: string) {
    return defined(await db.recipes.get(recipeId), `recipe ${recipeId}`).items
  }

  it('user can add an item to two recipes and remove it from one in one save', async () => {
    // Given an item with consumeAmount 3, a recipe that holds it, a recipe
    // that keeps it, and two recipes that do not hold it
    const item = await makeItem({ consumeAmount: 3 })
    const other = { itemId: 'item-other', defaultAmount: 7 }
    const leaving = await createRecipe({
      name: 'Bread',
      items: [other, { itemId: item.id, defaultAmount: 2 }],
    })
    const staying = await createRecipe({
      name: 'Cake',
      items: [{ itemId: item.id, defaultAmount: 4 }],
    })
    const joinA = await createRecipe({ name: 'Pancakes', items: [other] })
    const joinB = await createRecipe({ name: 'Waffles' })
    await tick()

    // When the save names the kept recipe and the two new ones
    const changed = await setItemRecipesBatch(item.id, [
      staying.id,
      joinA.id,
      joinB.id,
    ])

    // Then the item left one recipe and joined two, with consumeAmount
    expect(await itemsOf(leaving.id)).toEqual([other])
    expect(await itemsOf(joinA.id)).toEqual([
      other,
      { itemId: item.id, defaultAmount: 3 },
    ])
    expect(await itemsOf(joinB.id)).toEqual([
      { itemId: item.id, defaultAmount: 3 },
    ])
    // And the kept recipe keeps its own amount and is not written
    const kept = defined(await db.recipes.get(staying.id), 'kept recipe')
    expect(kept.items).toEqual([{ itemId: item.id, defaultAmount: 4 }])
    expect(kept.updatedAt.getTime()).toBe(staying.updatedAt.getTime())
    // And the changed recipes are answered, not the kept one
    expect(changed.map((r) => r.id).sort()).toEqual(
      [leaving.id, joinA.id, joinB.id].sort(),
    )
    const joined = defined(await db.recipes.get(joinB.id), 'joined recipe')
    expect(joined.updatedAt.getTime()).toBeGreaterThan(
      joinB.updatedAt.getTime(),
    )
  })

  it('a new link gets 1 when the item uses 0 per use', async () => {
    // Given an item whose consumeAmount is 0 (so `||`/`> 0` and `??` differ)
    const item = await makeItem({ consumeAmount: 0 })
    const recipe = await createRecipe({ name: 'Soup' })

    // When the item is added to the recipe
    await setItemRecipesBatch(item.id, [recipe.id])

    // Then the link amount is 1, not 0 (0 means "optional" in cooking)
    expect(await itemsOf(recipe.id)).toEqual([
      { itemId: item.id, defaultAmount: 1 },
    ])
  })

  it('the same list twice writes nothing the second time', async () => {
    // Given an item already saved into two recipes
    const item = await makeItem()
    const a = await createRecipe({ name: 'A' })
    const b = await createRecipe({ name: 'B' })
    await setItemRecipesBatch(item.id, [a.id, b.id])
    const before = await db.recipes.toArray()
    await tick()

    // When the same list is saved again, with a repeated id
    const changed = await setItemRecipesBatch(item.id, [b.id, a.id, a.id])

    // Then nothing changed, and the answer is empty
    expect(changed).toEqual([])
    expect(await db.recipes.toArray()).toEqual(before)
  })

  it('a repeated id for a recipe that does not hold the item makes one link', async () => {
    // Given a recipe that does not hold the item
    const item = await makeItem({ consumeAmount: 3 })
    const recipe = await createRecipe({ name: 'Soup' })

    // When the save names that recipe twice
    const changed = await setItemRecipesBatch(item.id, [recipe.id, recipe.id])

    // Then the recipe holds ONE link to the item
    expect(await itemsOf(recipe.id)).toEqual([
      { itemId: item.id, defaultAmount: 3 },
    ])
    // And the recipe is answered once. (Without the fold the stored list
    // still holds one link, because both writes start from the same old
    // row; only the answer shows the second write.)
    expect(changed.map((r) => r.id)).toEqual([recipe.id])
  })

  it('a missing item is refused', async () => {
    const recipe = await createRecipe({ name: 'Soup' })
    await expect(
      setItemRecipesBatch('no-such-item', [recipe.id]),
    ).rejects.toThrow('Item not found')
    expect(await itemsOf(recipe.id)).toEqual([])
  })

  it('a missing recipe is refused and nothing is written', async () => {
    // Given an item in one recipe, and a recipe it may join
    const item = await makeItem()
    const leaving = await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })
    const joining = await createRecipe({ name: 'Soup' })

    // When the list also names a recipe that does not exist
    await expect(
      setItemRecipesBatch(item.id, [joining.id, 'no-such-recipe']),
    ).rejects.toThrow('Recipe not found')

    // Then neither the add nor the remove was written
    expect(await itemsOf(joining.id)).toEqual([])
    expect(await itemsOf(leaving.id)).toEqual([
      { itemId: item.id, defaultAmount: 2 },
    ])
  })

  it('a non-consumable item cannot join a recipe, and the remove in the same save is not written', async () => {
    // Given a non-consumable item still in an old recipe (a link from before
    // the rule), and a recipe it would join
    const item = await makeItem({ consumable: false })
    const leaving = await createRecipe({ name: 'Bread' })
    await db.recipes.update(leaving.id, {
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })
    const joining = await createRecipe({ name: 'Soup' })

    // When the save adds it to the new recipe and drops the old one
    const save = setItemRecipesBatch(item.id, [joining.id])

    // Then it is refused with NotConsumableError, and nothing is written
    await expect(save).rejects.toBeInstanceOf(NotConsumableError)
    expect(await itemsOf(joining.id)).toEqual([])
    expect(await itemsOf(leaving.id)).toEqual([
      { itemId: item.id, defaultAmount: 2 },
    ])
  })

  it('a non-consumable item can still leave a recipe', async () => {
    // Given a non-consumable item still in an old recipe
    const item = await makeItem({ consumable: false })
    const leaving = await createRecipe({ name: 'Bread' })
    await db.recipes.update(leaving.id, {
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })

    // When the save removes it from every recipe
    const changed = await setItemRecipesBatch(item.id, [])

    // Then the remove is written
    expect(await itemsOf(leaving.id)).toEqual([])
    expect(changed.map((r) => r.id)).toEqual([leaving.id])
  })

  it('a failed write rolls back the writes before it', async () => {
    // Given an item in one recipe, and a recipe it will join
    const item = await makeItem()
    const leaving = await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })
    const joining = await createRecipe({ name: 'Soup' })
    // And the SECOND recipe write fails
    const realUpdate = db.recipes.update.bind(db.recipes)
    let calls = 0
    const spy = vi
      .spyOn(db.recipes, 'update')
      .mockImplementation((...args: Parameters<typeof realUpdate>) => {
        calls += 1
        // A Dexie promise, like the real `update`, so the transaction zone holds.
        if (calls === 2) return Dexie.Promise.reject(new Error('disk full'))
        return realUpdate(...args)
      })

    // When the save runs
    try {
      await expect(setItemRecipesBatch(item.id, [joining.id])).rejects.toThrow(
        'disk full',
      )
    } finally {
      spy.mockRestore()
    }

    // Then the first write is rolled back too: both recipes are as before
    expect(calls).toBe(2)
    expect(await itemsOf(leaving.id)).toEqual([
      { itemId: item.id, defaultAmount: 2 },
    ])
    expect(await itemsOf(joining.id)).toEqual([])
  })
})

// Catalog names plan task W.1: the read boundary. A row with no `names` map
// (written before Dexie v23, or by an E2E seed) is read with a map built from
// its old `name`. Each row here is written straight to Dexie, with no map, and
// each name is TW Mandarin, so a map built the wrong way (or not at all) fails.
describe('local reads fill the names map of a row that has none', () => {
  const now = new Date(0)

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.vendors.clear(),
      db.recipes.clear(),
      db.shelves.clear(),
    ])
    await db.items.add({
      id: 'item-1',
      name: '牛奶',
      packageUnit: '瓶',
      measurementUnit: 'ml',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: now,
      updatedAt: now,
    })
    await db.itemStocks.add({
      id: 'stock-1',
      itemId: 'item-1',
      locationId: DEFAULT_LOCATION_ID,
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      createdAt: now,
      updatedAt: now,
    })
    await db.tagTypes.add({ id: 'tt-1', name: '類別', color: TagColor.blue })
    await db.tags.add({ id: 'tag-1', name: '乳製品', typeId: 'tt-1' })
    await db.vendors.add({ id: 'v-1', name: '全聯', createdAt: now })
    await db.recipes.add({
      id: 'r-1',
      name: '吐司',
      items: [],
      createdAt: now,
      updatedAt: now,
    })
    await db.shelves.add({
      id: 's-1',
      name: '早餐',
      type: 'selection',
      order: 0,
      createdAt: now,
      updatedAt: now,
    })
  })

  it('an old item is read with its name and unit maps', async () => {
    const one = defined(await getItem('item-1'), 'getItem')
    const all = elementOf(await getAllItems(), 'getAllItems')
    const stocked = elementOf(await getStockedItems(), 'getStockedItems')
    for (const read of [one, all, stocked]) {
      expect(read.names).toEqual({ tw: '牛奶' })
      expect(read.packageUnitNames).toEqual({ tw: '瓶' })
      expect(read.measurementUnitNames).toEqual({ en: 'ml' })
    }
  })

  it('old tags and tag types are read with their name maps', async () => {
    expect(elementOf(await getAllTagTypes(), 'getAllTagTypes').names).toEqual({
      tw: '類別',
    })
    expect(elementOf(await getAllTags(), 'getAllTags').names).toEqual({
      tw: '乳製品',
    })
    expect(
      elementOf(await getTagsByType('tt-1'), 'getTagsByType').names,
    ).toEqual({ tw: '乳製品' })
  })

  it('old vendors, recipes and shelves are read with their name maps', async () => {
    expect(elementOf(await getVendors(), 'getVendors').names).toEqual({
      tw: '全聯',
    })
    expect(elementOf(await getRecipes(), 'getRecipes').names).toEqual({
      tw: '吐司',
    })
    expect(defined(await getRecipe('r-1'), 'getRecipe').names).toEqual({
      tw: '吐司',
    })
    expect(elementOf(await listShelves(), 'listShelves').names).toEqual({
      tw: '早餐',
    })
    expect(defined(await getShelf('s-1'), 'getShelf').names).toEqual({
      tw: '早餐',
    })
    expect((await updateShelf('s-1', { order: 1 })).names).toEqual({
      tw: '早餐',
    })
  })

  it('a stored map is read as it is, not rebuilt from the old name', async () => {
    // Given a tag whose map and mirror disagree (the map always wins)
    // The old name is TW Mandarin and the map has only `en`, so a merge of the
    // two would add a `tw` key and fail here.
    await db.tags.put({
      id: 'tag-1',
      name: '乳製品',
      names: { en: 'X' },
      typeId: 'tt-1',
    })
    // Then every tag read gives the stored map
    expect(elementOf(await getAllTags(), 'getAllTags').names).toEqual({
      en: 'X',
    })
  })
})

// The only row of a one-row list, failing with a readable message otherwise.
function elementOf<T>(rows: T[], what: string): T {
  expect(rows, what).toHaveLength(1)
  return defined(rows[0], what)
}

// Catalog names plan, task W.3: every local writer writes the `names` map
// and its mirror. The fixtures store a TW name and update with an EN one (or
// the other way), so a writer that rebuilds the map from `name` alone loses
// the stored language and fails.
describe('local writers write the names map and its mirror', () => {
  const now = new Date(0)

  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.tags.clear(),
      db.tagTypes.clear(),
      db.vendors.clear(),
      db.recipes.clear(),
      db.shelves.clear(),
      db.shoppingCarts.clear(),
    ])
  })

  const itemBase = {
    tagIds: [],
    targetUnit: 'package' as const,
    targetQuantity: 1,
    refillThreshold: 0,
    packedQuantity: 0,
    unpackedQuantity: 0,
  }

  describe('items', () => {
    it('user can create an item with both names', async () => {
      // When an item is created with a names map
      const item = await createItem({
        ...itemBase,
        names: { tw: ' 牛奶 ', en: 'Milk' },
      })
      // Then the map is clean, and `name` is its mirror (EN first)
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ en: 'Milk', tw: '牛奶' })
      expect(stored.name).toBe('Milk')
      // And the create result carries the map too
      expect(item.names).toEqual({ en: 'Milk', tw: '牛奶' })
    })

    it('user can create an item with an old single name', async () => {
      const item = await createItem({ ...itemBase, name: '牛奶' })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ tw: '牛奶' })
      expect(stored.name).toBe('牛奶')
    })

    it('a new item writes its unit maps, with the units as mirrors', async () => {
      const item = await createItem({
        ...itemBase,
        name: 'Milk',
        packageUnit: '瓶',
        measurementUnitNames: { en: 'ml', tw: '毫升' },
      })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.packageUnitNames).toEqual({ tw: '瓶' })
      expect(stored.packageUnit).toBe('瓶')
      expect(stored.measurementUnitNames).toEqual({ en: 'ml', tw: '毫升' })
      expect(stored.measurementUnit).toBe('ml')
      expect(item.packageUnitNames).toEqual({ tw: '瓶' })
    })

    it('a new item with no unit gets empty unit maps and no mirror', async () => {
      const item = await createItem({ ...itemBase, name: 'Milk' })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.packageUnitNames).toEqual({})
      expect(stored.measurementUnitNames).toEqual({})
      expect(Object.keys(stored)).not.toContain('packageUnit')
      expect(Object.keys(stored)).not.toContain('measurementUnit')
    })

    it('user can rename an item in one language and keep the other', async () => {
      // Given an item with a TW name only
      const item = await createItem({ ...itemBase, name: '牛奶' })
      // When an old one-field form saves an EN name
      await updateItem(item.id, { name: 'Milk' })
      // Then the TW name stays, and the mirror is the EN name
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ en: 'Milk', tw: '牛奶' })
      expect(stored.name).toBe('Milk')
    })

    // Bug docs/features/items/2026-11-30-bug-name-mirror-turns-english.md:
    // a TW user's one-field save must keep the TW value in the mirror, which
    // today's screens show. `mirrorName(map)` would give the EN value.
    it('user sees their TW name again after an unchanged save on a row with both names', async () => {
      // Given an item with both names and both unit names
      const item = await createItem({
        ...itemBase,
        names: { en: 'Milk', tw: '牛奶' },
        packageUnitNames: { en: 'bottle', tw: '瓶' },
      })
      // When a TW user saves the old one-field form without a change
      await updateItem(item.id, { name: '牛奶', packageUnit: '瓶' })
      // Then the mirrors are the TW values that were sent, and the maps stay
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.name).toBe('牛奶')
      expect(stored.names).toEqual({ en: 'Milk', tw: '牛奶' })
      expect(stored.packageUnit).toBe('瓶')
      expect(stored.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    })

    it('user sees their TW rename again on a row with both names', async () => {
      const item = await createItem({
        ...itemBase,
        names: { en: 'Milk', tw: '牛奶' },
        measurementUnitNames: { en: 'ml', tw: '毫升' },
      })
      await updateItem(item.id, { name: ' 鮮奶 ', measurementUnit: '西西' })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.name).toBe('鮮奶')
      expect(stored.names).toEqual({ en: 'Milk', tw: '鮮奶' })
      expect(stored.measurementUnit).toBe('西西')
      expect(stored.measurementUnitNames).toEqual({ en: 'ml', tw: '西西' })
    })

    it('a blank name keeps the stored map and mirrors it', async () => {
      const item = await createItem({
        ...itemBase,
        names: { en: 'Milk', tw: '牛奶' },
      })
      await updateItem(item.id, { name: '  ' })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ en: 'Milk', tw: '牛奶' })
      expect(stored.name).toBe('Milk')
    })

    it('an item update with a names map replaces the map', async () => {
      const item = await createItem({
        ...itemBase,
        names: { en: 'Milk', tw: '牛奶' },
      })
      await updateItem(item.id, { names: { tw: '鮮奶' } })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ tw: '鮮奶' })
      expect(stored.name).toBe('鮮奶')
    })

    it('an item update refuses a names map with no name', async () => {
      const item = await createItem({ ...itemBase, name: 'Milk' })
      await expect(updateItem(item.id, { names: { en: ' ' } })).rejects.toThrow(
        'A name needs at least one non-empty value.',
      )
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ en: 'Milk' })
    })

    it('an item update with a unit keeps the unit in the other language', async () => {
      const item = await createItem({
        ...itemBase,
        name: 'Milk',
        packageUnitNames: { en: 'bottle', tw: '瓶' },
      })
      // When an old form saves the unit in EN
      await updateItem(item.id, { packageUnit: 'carton' })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.packageUnitNames).toEqual({ en: 'carton', tw: '瓶' })
      expect(stored.packageUnit).toBe('carton')
    })

    it('an item update that clears a unit empties its map and drops the mirror', async () => {
      const item = await createItem({
        ...itemBase,
        name: 'Milk',
        packageUnitNames: { en: 'bottle', tw: '瓶' },
      })
      // The item form sends the key with `undefined` to clear it. Its own
      // payload type allows `undefined` (routes/items/$id/index.tsx); the
      // writer's type does not, under `exactOptionalPropertyTypes`, so the
      // test casts.
      await updateItem(item.id, {
        packageUnit: undefined,
      } as unknown as Parameters<typeof updateItem>[1])
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.packageUnitNames).toEqual({})
      expect(Object.keys(stored)).not.toContain('packageUnit')
    })

    it('an item update with no name or unit key leaves the maps alone', async () => {
      const item = await createItem({
        ...itemBase,
        names: { en: 'Milk', tw: '牛奶' },
        packageUnitNames: { en: 'bottle', tw: '瓶' },
      })
      await updateItem(item.id, { tagIds: ['t-1'] })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.names).toEqual({ en: 'Milk', tw: '牛奶' })
      expect(stored.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
      expect(stored.packageUnit).toBe('bottle')
    })

    it('a rename of a seeded row with no map keeps its old name', async () => {
      // Given an E2E-style seed: `name` only, no map
      await db.items.add({
        id: 'seed-1',
        name: '牛奶',
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        createdAt: now,
        updatedAt: now,
      })
      await updateItem('seed-1', { name: 'Milk' })
      const stored = defined(await db.items.get('seed-1'), 'stored item')
      expect(stored.names).toEqual({ en: 'Milk', tw: '牛奶' })
    })

    it('a unit switch keeps the unit in the other language', async () => {
      const item = await createItem({
        ...itemBase,
        name: 'Milk',
        measurementUnitNames: { en: 'ml', tw: '毫升' },
      })
      await applyUnitSwitchBatch({
        itemId: item.id,
        updates: { measurementUnit: 'L' },
        stockConversions: [],
        recipeUpdates: [],
      })
      const stored = defined(await db.items.get(item.id), 'stored item')
      expect(stored.measurementUnitNames).toEqual({ en: 'L', tw: '毫升' })
      expect(stored.measurementUnit).toBe('L')
    })
  })

  describe('tags and tag types', () => {
    it('user can create a tag type with both names, or with one', async () => {
      const both = await createTagType({
        names: { tw: '類別', en: 'Category' },
      })
      const one = await createTagType({ name: '類別' })
      const storedBoth = defined(await db.tagTypes.get(both.id), 'both')
      const storedOne = defined(await db.tagTypes.get(one.id), 'one')
      expect(storedBoth.names).toEqual({ en: 'Category', tw: '類別' })
      expect(storedBoth.name).toBe('Category')
      expect(both.names).toEqual({ en: 'Category', tw: '類別' })
      expect(storedOne.names).toEqual({ tw: '類別' })
      expect(storedOne.name).toBe('類別')
    })

    it('user can rename a tag type in one language and keep the other', async () => {
      const type = await createTagType({ name: '類別' })
      await updateTagType(type.id, { name: 'Category' })
      const stored = defined(await db.tagTypes.get(type.id), 'stored type')
      expect(stored.names).toEqual({ en: 'Category', tw: '類別' })
      expect(stored.name).toBe('Category')
    })

    it('user can create a tag with both names, or with one', async () => {
      const both = await createTag({
        names: { en: 'Dairy', tw: '乳製品' },
        typeId: 'tt-1',
      })
      const one = await createTag({ name: 'Dairy', typeId: 'tt-1' })
      const storedBoth = defined(await db.tags.get(both.id), 'both')
      const storedOne = defined(await db.tags.get(one.id), 'one')
      expect(storedBoth.names).toEqual({ en: 'Dairy', tw: '乳製品' })
      expect(storedBoth.name).toBe('Dairy')
      expect(both.names).toEqual({ en: 'Dairy', tw: '乳製品' })
      expect(storedOne.names).toEqual({ en: 'Dairy' })
      expect(storedOne.name).toBe('Dairy')
    })

    it('user can rename a tag in one language and keep the other', async () => {
      // Given a tag with a TW name only
      const tag = await createTag({ name: '乳製品', typeId: 'tt-1' })
      // When an old form saves an EN name
      await updateTag(tag.id, { name: 'Dairy' })
      // Then the TW name stays
      const stored = defined(await db.tags.get(tag.id), 'stored tag')
      expect(stored.names).toEqual({ en: 'Dairy', tw: '乳製品' })
      expect(stored.name).toBe('Dairy')
    })

    it('a tag rename that also removes the parent keeps the other language', async () => {
      const tag = await createTag({
        name: '乳製品',
        typeId: 'tt-1',
        parentId: 'p-1',
      })
      // The tag form sends `parentId: undefined` to remove the parent, with
      // a cast for the same reason (routes/settings/household/tags/$id).
      await updateTag(tag.id, {
        name: 'Dairy',
        parentId: undefined,
      } as unknown as Parameters<typeof updateTag>[1])
      const stored = defined(await db.tags.get(tag.id), 'stored tag')
      expect(stored.names).toEqual({ en: 'Dairy', tw: '乳製品' })
      expect(stored.name).toBe('Dairy')
      expect(Object.keys(stored)).not.toContain('parentId')
    })
  })

  describe('vendors', () => {
    it('user can create a vendor with both names, or with one', async () => {
      const both = await createVendor({ tw: '全聯', en: 'PX Mart' })
      const one = await createVendor('全聯')
      const storedBoth = defined(await db.vendors.get(both.id), 'both')
      const storedOne = defined(await db.vendors.get(one.id), 'one')
      expect(storedBoth.names).toEqual({ en: 'PX Mart', tw: '全聯' })
      expect(storedBoth.name).toBe('PX Mart')
      expect(both.names).toEqual({ en: 'PX Mart', tw: '全聯' })
      expect(storedOne.names).toEqual({ tw: '全聯' })
      expect(storedOne.name).toBe('全聯')
    })

    it('user can rename a vendor in one language and keep the other', async () => {
      const vendor = await createVendor('全聯')
      await updateVendor(vendor.id, { name: 'PX Mart' })
      const stored = defined(await db.vendors.get(vendor.id), 'stored vendor')
      expect(stored.names).toEqual({ en: 'PX Mart', tw: '全聯' })
      expect(stored.name).toBe('PX Mart')
    })
  })

  describe('recipes', () => {
    it('user can create a recipe with both names, or with one', async () => {
      const both = await createRecipe({ names: { en: 'Toast', tw: '吐司' } })
      const one = await createRecipe({ name: '吐司' })
      const storedBoth = defined(await db.recipes.get(both.id), 'both')
      const storedOne = defined(await db.recipes.get(one.id), 'one')
      expect(storedBoth.names).toEqual({ en: 'Toast', tw: '吐司' })
      expect(storedBoth.name).toBe('Toast')
      expect(both.names).toEqual({ en: 'Toast', tw: '吐司' })
      expect(storedOne.names).toEqual({ tw: '吐司' })
      expect(storedOne.name).toBe('吐司')
    })

    it('user can rename a recipe in one language and keep the other', async () => {
      const recipe = await createRecipe({ name: '吐司' })
      await updateRecipe(recipe.id, { name: 'Toast' })
      const stored = defined(await db.recipes.get(recipe.id), 'stored recipe')
      expect(stored.names).toEqual({ en: 'Toast', tw: '吐司' })
      expect(stored.name).toBe('Toast')
    })

    it('setItemRecipesBatch returns the recipes with their name maps', async () => {
      // Given a recipe seeded with `name` only (no map)
      const item = await createItem({ ...itemBase, name: 'Bread' })
      await db.recipes.add({
        id: 'r-seed',
        name: '吐司',
        items: [],
        createdAt: now,
        updatedAt: now,
      })
      const changed = await setItemRecipesBatch(item.id, ['r-seed'])
      expect(elementOf(changed, 'changed').names).toEqual({ tw: '吐司' })
    })
  })

  describe('shelves', () => {
    it('user can create a shelf with both names, or with one', async () => {
      const shelfBase = { type: 'selection' as const, order: 0 }
      const both = await createShelf({
        ...shelfBase,
        names: { en: 'Breakfast', tw: '早餐' },
      })
      const one = await createShelf({ ...shelfBase, name: '早餐' })
      const storedBoth = defined(await db.shelves.get(both.id), 'both')
      const storedOne = defined(await db.shelves.get(one.id), 'one')
      expect(storedBoth.names).toEqual({ en: 'Breakfast', tw: '早餐' })
      expect(storedBoth.name).toBe('Breakfast')
      expect(both.names).toEqual({ en: 'Breakfast', tw: '早餐' })
      expect(storedOne.names).toEqual({ tw: '早餐' })
      expect(storedOne.name).toBe('早餐')
    })

    it('user can rename a shelf in one language and keep the other', async () => {
      const shelf = await createShelf({
        type: 'selection',
        order: 0,
        name: '早餐',
      })
      const updated = await updateShelf(shelf.id, { name: 'Breakfast' })
      const stored = defined(await db.shelves.get(shelf.id), 'stored shelf')
      expect(stored.names).toEqual({ en: 'Breakfast', tw: '早餐' })
      expect(stored.name).toBe('Breakfast')
      expect(updated.names).toEqual({ en: 'Breakfast', tw: '早餐' })
    })
  })

  it('user sees their TW rename again on every other model with both names', async () => {
    // Given one row of each model with both names
    const type = await createTagType({ names: { en: 'Category', tw: '類別' } })
    const tag = await createTag({
      names: { en: 'Dairy', tw: '乳製品' },
      typeId: type.id,
    })
    const vendor = await createVendor({ en: 'PX Mart', tw: '全聯' })
    const recipe = await createRecipe({ names: { en: 'Toast', tw: '吐司' } })
    const shelf = await createShelf({
      type: 'selection',
      order: 0,
      names: { en: 'Breakfast', tw: '早餐' },
    })
    // When a TW user renames each one in TW with the one-field form
    await updateTagType(type.id, { name: '分類' })
    await updateTag(tag.id, { name: '奶類' })
    await updateVendor(vendor.id, { name: '全聯福利中心' })
    await updateRecipe(recipe.id, { name: '烤吐司' })
    await updateShelf(shelf.id, { name: '早點' })
    // Then each mirror is the TW name that was sent, and EN stays in the map
    const rows = [
      [await db.tagTypes.get(type.id), '分類', 'Category'],
      [await db.tags.get(tag.id), '奶類', 'Dairy'],
      [await db.vendors.get(vendor.id), '全聯福利中心', 'PX Mart'],
      [await db.recipes.get(recipe.id), '烤吐司', 'Toast'],
      [await db.shelves.get(shelf.id), '早點', 'Breakfast'],
    ] as const
    for (const [row, tw, en] of rows) {
      const stored = defined(row, tw)
      expect(stored.name).toBe(tw)
      expect(stored.names).toEqual({ en, tw })
    }
  })

  it('setItemRecipesBatch returns a recipe it removes the item from with its name map', async () => {
    // Given an E2E-style recipe seed (no map) that holds the item
    const item = await createItem({ ...itemBase, name: 'Bread' })
    await db.recipes.add({
      id: 'r-seed',
      name: '吐司',
      items: [{ itemId: item.id, defaultAmount: 1 }],
      createdAt: now,
      updatedAt: now,
    })
    // When the item's recipe list is saved empty
    const changed = await setItemRecipesBatch(item.id, [])
    // Then the removed recipe comes back with its map
    expect(elementOf(changed, 'changed').names).toEqual({ tw: '吐司' })
  })

  it('seedDefaultData writes a names map on every tag and tag type', async () => {
    await seedDefaultData('tw')
    const types = await db.tagTypes.toArray()
    const tags = await db.tags.toArray()
    expect(types.length).toBeGreaterThan(0)
    for (const row of [...types, ...tags]) {
      expect(row.names).toEqual({ tw: row.name })
    }
  })
})

describe('bulkUpdateItemsBatch', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.locations.clear()
    await db.inventoryLogs.clear()
  })

  // Two locations with DIFFERENT numbers, and an unpicked item in every
  // case, so "only the picked items" and "only this location" can fail.
  const seedBulk = async () => {
    const home = await createLocation('Home')
    const cabin = await createLocation('Cabin')
    const rice = await createItem(
      {
        name: 'Rice',
        tagIds: [],
        packageUnit: 'bag',
        targetUnit: 'package',
        consumeAmount: 1,
        estimatedDueDays: 30,
        targetQuantity: 3,
        refillThreshold: 1,
        packedQuantity: 2,
      },
      home.id,
    )
    await upsertItemStock(rice.id, cabin.id, {
      targetQuantity: 5,
      refillThreshold: 2,
      packedQuantity: 1,
    })
    const salt = await createItem(
      {
        name: 'Salt',
        tagIds: [],
        packageUnit: 'bottle',
        targetUnit: 'package',
        consumeAmount: 1,
        estimatedDueDays: 60,
        targetQuantity: 2,
        refillThreshold: 0,
        packedQuantity: 1,
      },
      home.id,
    )
    await upsertItemStock(salt.id, cabin.id, {
      targetQuantity: 4,
      refillThreshold: 1,
    })
    // Not picked in any test, and not stocked at the cabin.
    const sugar = await createItem(
      {
        name: 'Sugar',
        tagIds: [],
        packageUnit: 'bag',
        targetUnit: 'package',
        consumeAmount: 1,
        estimatedDueDays: 90,
        targetQuantity: 6,
        refillThreshold: 3,
      },
      home.id,
    )
    const flour = await createItem(
      {
        name: 'Flour',
        tagIds: [],
        packageUnit: 'pack',
        measurementUnit: 'g',
        amountPerPackage: 500,
        targetUnit: 'measurement',
        consumeAmount: 100,
        targetQuantity: 1000,
        refillThreshold: 200,
        packedQuantity: 1,
        unpackedQuantity: 250,
      },
      home.id,
    )
    const milk = await createItem(
      {
        name: 'Milk',
        tagIds: [],
        packageUnit: 'carton',
        measurementUnit: 'ml',
        amountPerPackage: 1000,
        targetUnit: 'measurement',
        consumeAmount: 250,
        targetQuantity: 2000,
        refillThreshold: 500,
      },
      home.id,
    )
    const porridge = await createRecipe({
      name: 'Porridge',
      items: [
        { itemId: rice.id, defaultAmount: 1 },
        { itemId: sugar.id, defaultAmount: 2 },
      ],
    })
    const soup = await createRecipe({
      name: 'Soup',
      items: [
        { itemId: salt.id, defaultAmount: 1 },
        { itemId: rice.id, defaultAmount: 3 },
      ],
    })
    return { home, cabin, rice, salt, sugar, flour, milk, porridge, soup }
  }

  // Every row of the three tables the batch may write, for a "nothing
  // written" check. `updatedAt` is in the rows, so a write with the same
  // values still shows.
  const snapshot = async () => ({
    items: await db.items.orderBy('id').toArray(),
    itemStocks: await db.itemStocks.orderBy('id').toArray(),
    recipes: await db.recipes.orderBy('id').toArray(),
  })

  const stockAt = async (itemId: string, locationId: string) =>
    defined(await getItemStock(itemId, locationId), `stock ${itemId}`)

  it('user can change the settings of every picked item and of no other item', async () => {
    // Given Rice and Salt picked, and Sugar not picked
    const seed = await seedBulk()

    // When the bulk edit sets the expiration and the package unit
    await bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.salt.id],
      settings: {
        expirationMode: 'days from purchase',
        estimatedDueDays: 7,
        packageUnitNames: { en: 'box', tw: '盒' },
      },
    })

    // Then both picked items changed, with the unit map and its mirror
    for (const id of [seed.rice.id, seed.salt.id]) {
      const item = defined(await db.items.get(id), 'picked item')
      expect(item.expirationMode).toBe('days from purchase')
      expect(item.estimatedDueDays).toBe(7)
      expect(item.packageUnitNames).toEqual({ en: 'box', tw: '盒' })
      expect(item.packageUnit).toBe('box')
    }
    // And the item that was not picked kept its values
    const sugar = defined(await db.items.get(seed.sugar.id), 'sugar')
    expect(sugar.estimatedDueDays).toBe(90)
    expect(sugar.packageUnit).toBe('bag')
  })

  it('user can set Target and Refill at the given location only', async () => {
    // Given Rice and Salt stocked at Home and at the Cabin
    const seed = await seedBulk()

    // When Target and Refill are set at Home
    await bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.salt.id],
      locationId: seed.home.id,
      stock: { targetQuantity: 4, refillThreshold: 2 },
    })

    // Then the Home rows changed, the other stock fields stayed
    expect(await stockAt(seed.rice.id, seed.home.id)).toMatchObject({
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
    })
    expect(await stockAt(seed.salt.id, seed.home.id)).toMatchObject({
      targetQuantity: 4,
      refillThreshold: 2,
    })
    // And the Cabin rows and the unpicked item did not change
    expect(await stockAt(seed.rice.id, seed.cabin.id)).toMatchObject({
      targetQuantity: 5,
      refillThreshold: 2,
    })
    expect(await stockAt(seed.salt.id, seed.cabin.id)).toMatchObject({
      targetQuantity: 4,
      refillThreshold: 1,
    })
    expect(await stockAt(seed.sugar.id, seed.home.id)).toMatchObject({
      targetQuantity: 6,
      refillThreshold: 3,
    })
    // And no log row: a settings change is not a stock count
    expect(await db.inventoryLogs.count()).toBe(0)
  })

  it('user changes nothing when one picked item is not stocked at the location', async () => {
    // Given Sugar has no row at the Cabin
    const seed = await seedBulk()
    const before = await snapshot()

    // When a bulk edit of Rice and Sugar writes stock at the Cabin, with a
    // setting too
    const result = bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.sugar.id],
      settings: { estimatedDueDays: 3 },
      locationId: seed.cabin.id,
      stock: { targetQuantity: 9 },
    })

    // Then it is refused, naming Sugar
    await expect(result).rejects.toBeInstanceOf(NotStockedHereError)
    await expect(result).rejects.toMatchObject({ itemIds: [seed.sugar.id] })
    // And no table changed: no item, no stock row (none was created), no recipe
    expect(await snapshot()).toEqual(before)
    expect(await getItemStock(seed.sugar.id, seed.cabin.id)).toBeUndefined()
  })

  it('user turning Consumable off removes only the picked items from recipes', async () => {
    // Given Porridge holds Rice (picked) and Sugar (not picked), and Soup
    // holds Salt (picked) and Rice
    const seed = await seedBulk()

    // When Rice and Salt are marked not consumable
    await bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.salt.id],
      settings: { consumable: false },
    })

    // Then both left every recipe, and Sugar stays in Porridge
    const porridge = defined(await getRecipe(seed.porridge.id), 'porridge')
    expect(porridge.items.map((ri) => ri.itemId)).toEqual([seed.sugar.id])
    const soup = defined(await getRecipe(seed.soup.id), 'soup')
    expect(soup.items).toEqual([])
    expect((await db.items.get(seed.rice.id))?.consumable).toBe(false)
    expect((await db.items.get(seed.sugar.id))?.consumable).not.toBe(false)
  })

  it('user loses nothing when a recipe write fails: the item writes roll back', async () => {
    // Given a bulk edit of the consume amount with two recipe lists, and the
    // SECOND recipe write fails, after the items and one recipe were written
    const seed = await seedBulk()
    const before = await snapshot()
    const realUpdate = db.recipes.update.bind(db.recipes)
    let recipeWrites = 0
    const spy = vi.spyOn(db.recipes, 'update').mockImplementation(((
      ...args: unknown[]
    ) => {
      recipeWrites += 1
      if (recipeWrites === 2) throw new Error('recipe write failed')
      return (realUpdate as (...a: unknown[]) => unknown)(...args)
    }) as unknown as typeof db.recipes.update)

    // When the bulk edit is saved
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.rice.id, seed.salt.id],
        settings: { consumeAmount: 2, estimatedDueDays: 5 },
        locationId: seed.home.id,
        stock: { isActive: false },
        recipeUpdates: [
          {
            recipeId: seed.porridge.id,
            items: [
              { itemId: seed.rice.id, defaultAmount: 2 },
              { itemId: seed.sugar.id, defaultAmount: 2 },
            ],
          },
          {
            recipeId: seed.soup.id,
            items: [
              { itemId: seed.salt.id, defaultAmount: 2 },
              { itemId: seed.rice.id, defaultAmount: 4 },
            ],
          },
        ],
      }),
    ).rejects.toThrow('recipe write failed')
    expect(recipeWrites).toBe(2)
    spy.mockRestore()

    // Then nothing committed: the items, the stock rows and both recipes
    expect(await snapshot()).toEqual(before)
  })

  it('user cannot set one Target for items in grams and in millilitres', async () => {
    // Given Flour in g and Milk in ml
    const seed = await seedBulk()
    const before = await snapshot()

    // When one Target is set for both
    const result = bulkUpdateItemsBatch({
      itemIds: [seed.flour.id, seed.milk.id],
      locationId: seed.home.id,
      stock: { targetQuantity: 500 },
    })

    // Then it is refused and nothing is written
    await expect(result).rejects.toBeInstanceOf(UnitsDifferError)
    expect(await snapshot()).toEqual(before)
  })

  it('user can set one Target for packages with different names', async () => {
    // Given Rice in bags and Salt in bottles (both counted in packages)
    const seed = await seedBulk()

    // When one Target is set for both
    await bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.salt.id],
      locationId: seed.home.id,
      stock: { targetQuantity: 8 },
    })

    // Then both rows have it
    expect((await stockAt(seed.rice.id, seed.home.id)).targetQuantity).toBe(8)
    expect((await stockAt(seed.salt.id, seed.home.id)).targetQuantity).toBe(8)
  })

  it('user can clear Expires in and Warn before with null', async () => {
    // Given Rice and Salt with "Expires in" set, and Rice with a warning
    const seed = await seedBulk()
    await db.items.update(seed.rice.id, { expirationThreshold: 4 })

    // When both are cleared
    await bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.salt.id],
      settings: { estimatedDueDays: null, expirationThreshold: null },
    })

    // Then the keys are gone; the unpicked item keeps its value
    const rice = defined(await db.items.get(seed.rice.id), 'rice')
    expect(Object.keys(rice)).not.toContain('estimatedDueDays')
    expect(Object.keys(rice)).not.toContain('expirationThreshold')
    expect((await db.items.get(seed.sugar.id))?.estimatedDueDays).toBe(90)
  })

  it('user turning Consumable off ends with each conversion row written and Active here off at the location', async () => {
    // Given Flour (g) with opened stock at Home, and Rice
    const seed = await seedBulk()
    await upsertItemStock(seed.flour.id, seed.cabin.id, {
      targetQuantity: 300,
      refillThreshold: 100,
    })

    // When Consumable goes off, Flour moves to packages with its conversion
    // rows, and Active here goes off at Home
    await bulkUpdateItemsBatch({
      itemIds: [seed.flour.id, seed.rice.id],
      settings: { consumable: false },
      perItem: [
        { itemId: seed.flour.id, targetUnit: 'package', consumeAmount: 1 },
      ],
      locationId: seed.home.id,
      stock: { isActive: false },
      stockConversions: [
        {
          itemId: seed.flour.id,
          locationId: seed.home.id,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 2,
            refillThreshold: 1,
          },
        },
        {
          itemId: seed.flour.id,
          locationId: seed.cabin.id,
          quantities: { targetQuantity: 1, refillThreshold: 1 },
        },
      ],
    })

    // Then Flour is a package item, and each row holds its numbers
    const flour = defined(await db.items.get(seed.flour.id), 'flour')
    expect(flour).toMatchObject({
      consumable: false,
      targetUnit: 'package',
      consumeAmount: 1,
    })
    expect(await stockAt(seed.flour.id, seed.home.id)).toMatchObject({
      unpackedQuantity: 0,
      targetQuantity: 2,
      refillThreshold: 1,
      isActive: false,
    })
    expect(await stockAt(seed.flour.id, seed.cabin.id)).toMatchObject({
      targetQuantity: 1,
      refillThreshold: 1,
    })
    // And Rice, with no conversion, got Active here off through `stock`
    expect((await stockAt(seed.rice.id, seed.home.id)).isActive).toBe(false)
    expect((await stockAt(seed.rice.id, seed.cabin.id)).isActive).not.toBe(
      false,
    )
  })

  it('user is refused when a conversion and the stock change set the same field', async () => {
    const seed = await seedBulk()
    const before = await snapshot()
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.flour.id],
        settings: { consumable: false },
        locationId: seed.home.id,
        stock: { isActive: false },
        stockConversions: [
          {
            itemId: seed.flour.id,
            locationId: seed.home.id,
            quantities: { unpackedQuantity: 0, isActive: true },
          },
        ],
      }),
    ).rejects.toThrow('both set isActive')
    expect(await snapshot()).toEqual(before)
  })

  it('user is refused a conversion without Consumable off, or on a row that does not exist', async () => {
    const seed = await seedBulk()
    const before = await snapshot()
    // Without Consumable off
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.rice.id],
        stockConversions: [
          {
            itemId: seed.rice.id,
            locationId: seed.home.id,
            quantities: { targetQuantity: 1 },
          },
        ],
      }),
    ).rejects.toThrow('only for turning Consumable off')
    // On a row that does not exist (Sugar is not at the Cabin)
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.sugar.id],
        settings: { consumable: false },
        stockConversions: [
          {
            itemId: seed.sugar.id,
            locationId: seed.cabin.id,
            quantities: { targetQuantity: 1 },
          },
        ],
      }),
    ).rejects.toBeInstanceOf(NotStockedHereError)
    expect(await snapshot()).toEqual(before)
  })

  it('user cannot give a non-consumable item a fraction of a Target', async () => {
    // Given Rice is not consumable
    const seed = await seedBulk()
    await db.items.update(seed.rice.id, { consumable: false })
    const before = await snapshot()

    // When a bulk edit sets Target 1.5
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.rice.id, seed.salt.id],
        locationId: seed.home.id,
        stock: { targetQuantity: 1.5 },
      }),
    ).rejects.toThrow('must be a whole number')
    expect(await snapshot()).toEqual(before)
  })

  it('a bulk edit is refused, and writes nothing, for each bad input (review)', async () => {
    // Given the seed, and a snapshot of every table the batch may write
    const seed = await seedBulk()
    const before = await snapshot()
    const porridgeItems = [
      { itemId: seed.rice.id, defaultAmount: 1 },
      { itemId: seed.sugar.id, defaultAmount: 2 },
    ]
    const cases: [
      string,
      Parameters<typeof bulkUpdateItemsBatch>[0],
      string,
    ][] = [
      [
        'a consume amount of 0',
        { itemIds: [seed.rice.id], settings: { consumeAmount: 0 } },
        'A consume amount must be above 0.',
      ],
      [
        'a negative consume amount',
        { itemIds: [seed.rice.id], settings: { consumeAmount: -1 } },
        'A consume amount must be above 0.',
      ],
      [
        'one recipe twice',
        {
          itemIds: [seed.rice.id],
          settings: { consumeAmount: 2 },
          recipeUpdates: [
            { recipeId: seed.porridge.id, items: porridgeItems },
            { recipeId: seed.porridge.id, items: porridgeItems },
          ],
        },
        'A recipe is named twice',
      ],
      [
        'one item twice in a list',
        {
          itemIds: [seed.rice.id],
          settings: { consumeAmount: 2 },
          recipeUpdates: [
            {
              recipeId: seed.porridge.id,
              items: [
                ...porridgeItems,
                { itemId: seed.rice.id, defaultAmount: 1 },
              ],
            },
          ],
        },
        'A recipe list names one item twice',
      ],
      [
        'a recipe that does not exist',
        {
          itemIds: [seed.rice.id],
          settings: { consumeAmount: 2 },
          recipeUpdates: [{ recipeId: 'no-such-recipe', items: [] }],
        },
        'Recipe not found: no-such-recipe',
      ],
      [
        'an item in a recipe list that does not exist (server check 4)',
        {
          itemIds: [seed.rice.id],
          settings: { consumeAmount: 2 },
          recipeUpdates: [
            {
              recipeId: seed.porridge.id,
              items: [
                ...porridgeItems,
                { itemId: 'no-such-item', defaultAmount: 1 },
              ],
            },
          ],
        },
        'Item not found: no-such-item',
      ],
      [
        '`perItem` with `settings.consumeAmount`',
        {
          itemIds: [seed.flour.id],
          settings: { consumable: false, consumeAmount: 1 },
          perItem: [{ itemId: seed.flour.id, targetUnit: 'package' }],
        },
        '`perItem` cannot be sent with `settings.consumeAmount`.',
      ],
    ]
    for (const [label, input, message] of cases) {
      await expect(bulkUpdateItemsBatch(input), label).rejects.toThrow(message)
    }

    // A list that ATTACHES an item that will not be consumable
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.salt.id],
        settings: { consumable: false },
        recipeUpdates: [
          {
            recipeId: seed.porridge.id,
            items: [
              ...porridgeItems,
              { itemId: seed.salt.id, defaultAmount: 1 },
            ],
          },
        ],
      }),
    ).rejects.toBeInstanceOf(NotConsumableError)

    // Then nothing was written by any of them
    expect(await snapshot()).toEqual(before)
  })

  it('user can clear the package unit and its mirror with an empty map', async () => {
    const seed = await seedBulk()
    await bulkUpdateItemsBatch({
      itemIds: [seed.rice.id, seed.salt.id],
      settings: { packageUnitNames: {} },
    })
    for (const id of [seed.rice.id, seed.salt.id]) {
      const item = defined(await db.items.get(id), id)
      expect(item.packageUnitNames ?? {}).toEqual({})
      expect(item.packageUnit).toBeUndefined()
    }
    // Sugar is not picked and keeps its unit
    expect((await db.items.get(seed.sugar.id))?.packageUnit).toBe('bag')
  })

  it('a bulk edit with nothing to change or a repeated item is refused', async () => {
    const seed = await seedBulk()
    await expect(
      bulkUpdateItemsBatch({ itemIds: [seed.rice.id], settings: {} }),
    ).rejects.toThrow('Nothing to change.')
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.rice.id, seed.rice.id],
        settings: { consumable: true },
      }),
    ).rejects.toThrow('An item is picked twice.')
  })

  it('a bulk edit over the limits is refused with BulkLimitError (review M1)', async () => {
    const seed = await seedBulk()
    const tooMany = Array.from(
      { length: MAX_BULK_ITEMS + 1 },
      (_, i) => `item-${i}`,
    )
    await expect(
      bulkUpdateItemsBatch({
        itemIds: tooMany,
        settings: { consumable: true },
      }),
    ).rejects.toBeInstanceOf(BulkLimitError)
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.rice.id, seed.rice.id],
        settings: { consumable: true },
      }),
    ).rejects.toBeInstanceOf(BulkLimitError)
  })

  // ── The amounts (bulk edit polish PR C, design section 5, BP20) ──

  // Three package items at Home with 1, 2 and 5 packs, and a fourth item
  // that is not picked.
  const seedAmounts = async () => {
    const home = await createLocation('Home')
    const make = (name: string, packedQuantity: number, extra = {}) =>
      createItem(
        {
          name,
          tagIds: [],
          packageUnit: 'can',
          targetUnit: 'package',
          consumeAmount: 1,
          targetQuantity: 4,
          refillThreshold: 1,
          packedQuantity,
          ...extra,
        },
        home.id,
      )
    const beans = await make('Beans', 1)
    const corn = await make('Corn', 2)
    const peas = await make('Peas', 5)
    const tuna = await make('Tuna', 3)
    return { home, beans, corn, peas, tuna }
  }

  const logsOf = (itemId: string) =>
    db.inventoryLogs.where('itemId').equals(itemId).toArray()

  it('user setting Packed gets one stock count row per changed item, none for an unchanged one', async () => {
    // Given Beans 1, Corn 2 and Peas 5 packs at Home, and Tuna not picked
    const seed = await seedAmounts()

    // When Packed is set to 2 for the three picked items
    await bulkUpdateItemsBatch({
      itemIds: [seed.beans.id, seed.corn.id, seed.peas.id],
      locationId: seed.home.id,
      stock: { packedQuantity: 2 },
    })

    // Then every picked row holds 2 packs
    for (const item of [seed.beans, seed.corn, seed.peas]) {
      expect(await stockAt(item.id, seed.home.id)).toMatchObject({
        packedQuantity: 2,
      })
    }
    // And Beans and Peas each got one stock count row with their own delta
    expect(await logsOf(seed.beans.id)).toMatchObject([
      {
        logKey: STOCK_COUNT_LOG_KEY,
        locationId: seed.home.id,
        delta: 1,
        quantity: 2,
      },
    ])
    expect(await logsOf(seed.peas.id)).toMatchObject([
      {
        logKey: STOCK_COUNT_LOG_KEY,
        locationId: seed.home.id,
        delta: -3,
        quantity: 2,
      },
    ])
    // And Corn, already at 2, and Tuna, not picked, got none
    expect(await logsOf(seed.corn.id)).toEqual([])
    expect(await logsOf(seed.tuna.id)).toEqual([])
    expect((await stockAt(seed.tuna.id, seed.home.id)).packedQuantity).toBe(3)
  })

  it('user setting Unpacked gets a delta in packages, from the package size', async () => {
    // Given Flour: 1 pack of 500 g and 250 g opened at Home (1.5 packs)
    const seed = await seedBulk()

    // When Unpacked is set to 0
    await bulkUpdateItemsBatch({
      itemIds: [seed.flour.id],
      locationId: seed.home.id,
      stock: { unpackedQuantity: 0 },
    })

    // Then the row has no opened stock, and the log says −0.5 packs, 1 left
    expect(await stockAt(seed.flour.id, seed.home.id)).toMatchObject({
      packedQuantity: 1,
      unpackedQuantity: 0,
    })
    expect(await logsOf(seed.flour.id)).toMatchObject([
      { logKey: STOCK_COUNT_LOG_KEY, delta: -0.5, quantity: 1 },
    ])
  })

  it('user setting only Target gets no log row', async () => {
    const seed = await seedAmounts()
    await bulkUpdateItemsBatch({
      itemIds: [seed.beans.id, seed.peas.id],
      locationId: seed.home.id,
      stock: { targetQuantity: 6 },
    })
    expect(await db.inventoryLogs.count()).toBe(0)
  })

  it('user cannot send amounts with stock conversions: nothing is written', async () => {
    // Given a bulk edit that turns Consumable off (with a conversion row)
    // and also sets Packed
    const seed = await seedAmounts()
    const before = await snapshot()

    const result = bulkUpdateItemsBatch({
      itemIds: [seed.beans.id],
      settings: { consumable: false },
      locationId: seed.home.id,
      stock: { packedQuantity: 3 },
      stockConversions: [
        {
          itemId: seed.beans.id,
          locationId: seed.home.id,
          quantities: { unpackedQuantity: 0 },
        },
      ],
    })

    // Then it is refused, and no table changed, the log included
    await expect(result).rejects.toThrow(
      'Amounts cannot be sent with stock conversions.',
    )
    expect(await snapshot()).toEqual(before)
    expect(await db.inventoryLogs.count()).toBe(0)
  })

  it('user cannot give a non-consumable item opened stock or a fraction of a pack', async () => {
    // Given Beans is not consumable
    const seed = await seedAmounts()
    await db.items.update(seed.beans.id, { consumable: false })
    const before = await snapshot()

    // When Unpacked 2 or Packed 1.5 is sent for it
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.beans.id, seed.corn.id],
        locationId: seed.home.id,
        stock: { unpackedQuantity: 2 },
      }),
    ).rejects.toThrow('unpackedQuantity must be 0 for a non-consumable item')
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.beans.id, seed.corn.id],
        locationId: seed.home.id,
        stock: { packedQuantity: 1.5 },
      }),
    ).rejects.toThrow(
      'packedQuantity must be a whole number for a non-consumable item',
    )

    // Then nothing was written
    expect(await snapshot()).toEqual(before)
    expect(await db.inventoryLogs.count()).toBe(0)
    // And a whole number of packs is fine for it
    await bulkUpdateItemsBatch({
      itemIds: [seed.beans.id, seed.corn.id],
      locationId: seed.home.id,
      stock: { packedQuantity: 1 },
    })
    expect(await logsOf(seed.corn.id)).toMatchObject([{ delta: -1 }])
  })

  it('user cannot set one Unpacked for items in grams and in millilitres', async () => {
    const seed = await seedBulk()
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.flour.id, seed.milk.id],
        locationId: seed.home.id,
        stock: { unpackedQuantity: 0 },
      }),
    ).rejects.toBeInstanceOf(UnitsDifferError)
  })

  it('user can set one Packed for items in grams and in millilitres', async () => {
    // A package is a package, whatever the item is tracked in
    const seed = await seedBulk()
    await bulkUpdateItemsBatch({
      itemIds: [seed.flour.id, seed.milk.id],
      locationId: seed.home.id,
      stock: { packedQuantity: 3 },
    })
    expect((await stockAt(seed.milk.id, seed.home.id)).packedQuantity).toBe(3)
  })

  it('user loses the log rows too when a later write fails', async () => {
    // Given a bulk edit of Packed with a recipe list, and the recipe write
    // fails AFTER the stock rows and their log rows were written
    const seed = await seedBulk()
    const before = await snapshot()
    const spy = vi.spyOn(db.recipes, 'update').mockImplementation((() => {
      throw new Error('recipe write failed')
    }) as unknown as typeof db.recipes.update)

    await expect(
      bulkUpdateItemsBatch({
        itemIds: [seed.rice.id, seed.salt.id],
        settings: { consumeAmount: 2 },
        locationId: seed.home.id,
        stock: { packedQuantity: 7 },
        recipeUpdates: [
          {
            recipeId: seed.soup.id,
            items: [
              { itemId: seed.salt.id, defaultAmount: 2 },
              { itemId: seed.rice.id, defaultAmount: 4 },
            ],
          },
        ],
      }),
    ).rejects.toThrow('recipe write failed')
    spy.mockRestore()

    // Then nothing committed: no stock change and no log row
    expect(await snapshot()).toEqual(before)
    expect(await db.inventoryLogs.count()).toBe(0)
  })
})

describe('bulkUpdateItemsBatch: tags and vendors (issue #715)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.tags.clear()
    await db.tagTypes.clear()
    await db.vendors.clear()
    await db.locations.clear()
  })

  // Three items: two picked with DIFFERENT tags and vendors, and one not
  // picked that has every tag and vendor, so "only the picked items" and
  // "a row not touched stays" can fail.
  const seedLinks = async () => {
    const home = await createLocation('Home')
    const type = await createTagType({ name: 'Kind' })
    const dairy = await createTag({ name: 'Dairy', typeId: type.id })
    const frozen = await createTag({ name: 'Frozen', typeId: type.id })
    const snack = await createTag({ name: 'Snack', typeId: type.id })
    const costco = await createVendor('Costco')
    const market = await createVendor('Market')
    const base = {
      packageUnit: 'bag',
      targetUnit: 'package' as const,
      consumeAmount: 1,
      targetQuantity: 1,
      refillThreshold: 0,
    }
    const milk = await createItem(
      {
        ...base,
        name: 'Milk',
        tagIds: [dairy.id, frozen.id],
        vendorIds: [costco.id],
      },
      home.id,
    )
    const peas = await createItem(
      { ...base, name: 'Peas', tagIds: [snack.id] },
      home.id,
    )
    const other = await createItem(
      {
        ...base,
        name: 'Other',
        tagIds: [dairy.id, frozen.id, snack.id],
        vendorIds: [costco.id, market.id],
      },
      home.id,
    )
    return { dairy, frozen, snack, costco, market, milk, peas, other }
  }

  it('user can give a tag and a vendor to every picked item and take others away', async () => {
    // Given two picked items with different tags and vendors
    const s = await seedLinks()

    // When the person adds Dairy and Market, and removes Frozen and Costco
    await bulkUpdateItemsBatch({
      itemIds: [s.milk.id, s.peas.id],
      addTagIds: [s.dairy.id],
      removeTagIds: [s.frozen.id],
      addVendorIds: [s.market.id],
      removeVendorIds: [s.costco.id],
    })

    // Then each picked item has the added rows once, not the removed ones,
    // and keeps the tag no list named (Snack on Peas)
    const milk = await db.items.get(s.milk.id)
    const peas = await db.items.get(s.peas.id)
    expect([...(milk?.tagIds ?? [])].sort()).toEqual([s.dairy.id].sort())
    expect([...(peas?.tagIds ?? [])].sort()).toEqual(
      [s.snack.id, s.dairy.id].sort(),
    )
    expect(milk?.vendorIds).toEqual([s.market.id])
    expect(peas?.vendorIds).toEqual([s.market.id])
    // And the item not picked is unchanged
    const other = await db.items.get(s.other.id)
    expect(other?.tagIds).toEqual([s.dairy.id, s.frozen.id, s.snack.id])
    expect(other?.vendorIds).toEqual([s.costco.id, s.market.id])
  })

  it('refuses one id in both the add and the remove list, and writes nothing', async () => {
    const s = await seedLinks()
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [s.milk.id],
        addTagIds: [s.snack.id],
        removeTagIds: [s.snack.id, s.dairy.id],
      }),
    ).rejects.toThrow('Both added and removed')
    const milk = await db.items.get(s.milk.id)
    expect(milk?.tagIds).toEqual([s.dairy.id, s.frozen.id])
  })

  it('refuses to add a tag or vendor that does not exist, and writes nothing', async () => {
    const s = await seedLinks()
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [s.milk.id],
        removeTagIds: [s.dairy.id],
        addVendorIds: ['gone'],
      }),
    ).rejects.toThrow('Tag or vendor not found: gone')
    const milk = await db.items.get(s.milk.id)
    expect(milk?.tagIds).toEqual([s.dairy.id, s.frozen.id])
    expect(milk?.vendorIds).toEqual([s.costco.id])
  })

  it('allows a remove of a tag that no longer exists', async () => {
    const s = await seedLinks()
    await bulkUpdateItemsBatch({
      itemIds: [s.milk.id],
      removeTagIds: ['gone'],
      addTagIds: [s.snack.id],
    })
    const milk = await db.items.get(s.milk.id)
    expect(milk?.tagIds).toEqual([s.dairy.id, s.frozen.id, s.snack.id])
  })

  it('treats empty link lists as nothing to change', async () => {
    const s = await seedLinks()
    await expect(
      bulkUpdateItemsBatch({
        itemIds: [s.milk.id],
        addTagIds: [],
        removeVendorIds: [],
      }),
    ).rejects.toThrow('Nothing to change.')
  })
})

describe('setLocationItems (location items tab, task W2.1)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.cartItems.clear()
    await db.shoppingCarts.clear()
    await db.locations.clear()
  })

  // Beans: stocked at the cabin only, with a target to copy. Rice: stocked
  // at home AND at the cabin, with a log and a cart row at each. Salt: in
  // the catalog, stocked nowhere.
  async function seed() {
    const cabin = await createLocation('Cabin')
    const beans = await createItem(
      { name: 'Beans', tagIds: [], targetQuantity: 4, refillThreshold: 1 },
      cabin.id,
    )
    const rice = await createItem({ name: 'Rice', tagIds: [] })
    await addItemToLocation(rice.id, cabin.id)
    for (const locationId of [DEFAULT_LOCATION_ID, cabin.id]) {
      await addInventoryLog({
        itemId: rice.id,
        locationId,
        delta: 2,
        quantity: 2,
        occurredAt: new Date(),
      })
      await db.shoppingCarts.put({ id: cartIdFor(locationId, null) })
      await addToCart(cartIdFor(locationId, null), rice.id, 1)
    }
    const salt = await createItem({ name: 'Salt', tagIds: [] })
    await db.itemStocks.where('itemId').equals(salt.id).delete()
    return { cabin, beans, rice, salt }
  }

  it('user can stock some items and remove another at one location in one save', async () => {
    // Given Beans stocked only at the cabin, Rice at home and the cabin
    const { cabin, beans, rice, salt } = await seed()

    // When the user saves Beans and Salt added and Rice removed at home
    await setLocationItems(DEFAULT_LOCATION_ID, [beans.id, salt.id], [rice.id])

    // Then Beans and Salt are stocked at home with 0 on hand, Beans with
    // the target copied from the cabin
    const beansHome = await getItemStock(beans.id, DEFAULT_LOCATION_ID)
    expect(beansHome?.packedQuantity).toBe(0)
    expect(beansHome?.targetQuantity).toBe(4)
    expect(await getItemStock(salt.id, DEFAULT_LOCATION_ID)).toBeDefined()
    // And Rice is gone from home with its log and its cart row there
    expect(await getItemStock(rice.id, DEFAULT_LOCATION_ID)).toBeUndefined()
    expect(await getItemLogs(rice.id, DEFAULT_LOCATION_ID)).toHaveLength(0)
    expect(
      await getCartItems(cartIdFor(DEFAULT_LOCATION_ID, null)),
    ).toHaveLength(0)
    // But Rice at the cabin keeps its stock, log and cart row
    expect(await getItemStock(rice.id, cabin.id)).toBeDefined()
    expect(await getItemLogs(rice.id, cabin.id)).toHaveLength(1)
    expect(await getCartItems(cartIdFor(cabin.id, null))).toHaveLength(1)
  })

  it('a failed write in the middle leaves nothing written', async () => {
    // Given Beans to add and Rice to remove at home
    const { beans, rice } = await seed()
    const spy = vi.spyOn(db.cartItems, 'bulkDelete').mockImplementation((() => {
      throw new Error('cart write failed')
    }) as unknown as typeof db.cartItems.bulkDelete)

    // When the cart delete fails after the add and the stock delete ran
    await expect(
      setLocationItems(DEFAULT_LOCATION_ID, [beans.id], [rice.id]),
    ).rejects.toThrow('cart write failed')
    spy.mockRestore()

    // Then nothing was written: Beans is not stocked at home, Rice still is,
    // with its log
    expect(await getItemStock(beans.id, DEFAULT_LOCATION_ID)).toBeUndefined()
    expect(await getItemStock(rice.id, DEFAULT_LOCATION_ID)).toBeDefined()
    expect(await getItemLogs(rice.id, DEFAULT_LOCATION_ID)).toHaveLength(1)
  })

  it('refuses an id in both lists before it writes anything', async () => {
    const { beans } = await seed()
    await expect(
      setLocationItems(DEFAULT_LOCATION_ID, [beans.id], [beans.id]),
    ).rejects.toThrow('DUPLICATE_ID')
    expect(await getItemStock(beans.id, DEFAULT_LOCATION_ID)).toBeUndefined()
  })
})

describe('setTagItems and setVendorItems (location items tab, task W3.1)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
  })

  // Milk has the tag and the vendor, with one more of each. Bread has
  // neither. Both have another tag and vendor that must stay.
  async function seed() {
    const milk = await createItem({
      name: 'Milk',
      tagIds: ['tag-dairy', 'tag-other'],
      vendorIds: ['vendor-costco', 'vendor-other'],
    })
    const bread = await createItem({
      name: 'Bread',
      tagIds: ['tag-other'],
      vendorIds: ['vendor-other'],
    })
    return { milk, bread }
  }

  it('user can give a tag to one item and take it from another in one save', async () => {
    // Given Milk with the tag and Bread without it
    const { milk, bread } = await seed()

    // When the user saves Bread added and Milk removed
    await setTagItems('tag-dairy', [bread.id], [milk.id])

    // Then Bread has the tag, Milk does not, and their other tags stay
    expect((await db.items.get(bread.id))?.tagIds).toEqual([
      'tag-other',
      'tag-dairy',
    ])
    expect((await db.items.get(milk.id))?.tagIds).toEqual(['tag-other'])
  })

  it('user can give a vendor to one item and take it from another in one save', async () => {
    const { milk, bread } = await seed()

    await setVendorItems('vendor-costco', [bread.id], [milk.id])

    expect((await db.items.get(bread.id))?.vendorIds).toEqual([
      'vendor-other',
      'vendor-costco',
    ])
    expect((await db.items.get(milk.id))?.vendorIds).toEqual(['vendor-other'])
    // And the tags are not touched
    expect((await db.items.get(milk.id))?.tagIds).toContain('tag-dairy')
  })

  it('skips an item already in the asked state and an id no item holds', async () => {
    // Given Milk already has the tag
    const { milk } = await seed()
    const before = (await db.items.get(milk.id))?.updatedAt

    // When the save adds Milk again and removes an item deleted elsewhere
    await setTagItems('tag-dairy', [milk.id], ['item-gone'])

    // Then Milk keeps one copy of the tag and is not written
    const after = await db.items.get(milk.id)
    expect(after?.tagIds).toEqual(['tag-dairy', 'tag-other'])
    expect(after?.updatedAt).toEqual(before)
  })

  it('a failed write in the middle leaves nothing written', async () => {
    // Given Bread to add and Milk to remove
    const { milk, bread } = await seed()
    const real = db.items.update.bind(db.items)
    let calls = 0
    const spy = vi.spyOn(db.items, 'update').mockImplementation(((
      ...args: Parameters<typeof db.items.update>
    ) => {
      calls += 1
      if (calls === 2) throw new Error('item write failed')
      return real(...args)
    }) as typeof db.items.update)

    // When the second item write fails
    await expect(
      setTagItems('tag-dairy', [bread.id], [milk.id]),
    ).rejects.toThrow('item write failed')
    spy.mockRestore()

    // Then the first write was rolled back too
    expect((await db.items.get(bread.id))?.tagIds).toEqual(['tag-other'])
    expect((await db.items.get(milk.id))?.tagIds).toContain('tag-dairy')
  })

  it('refuses an id in both lists before it writes anything', async () => {
    const { milk } = await seed()
    await expect(
      setVendorItems('vendor-costco', [milk.id], [milk.id]),
    ).rejects.toThrow('DUPLICATE_ID')
    expect((await db.items.get(milk.id))?.vendorIds).toContain('vendor-costco')
  })
})

// ── lastCheckedAt, local (sub-locations plan PR W3, task W3.1) ──
//
// The cloud rule M1: a count sets `lastCheckedAt`, a conversion, a target or a
// copy-on-add does not. Every writer is listed in
// `lastCheckedWriters.guard.test.ts`; these tests check the rule one writer
// at a time.
describe('lastCheckedAt, local', () => {
  const flourItem = (packed = 2) =>
    createItem({
      name: 'Flour',
      tagIds: [],
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 500,
      packedQuantity: packed,
      unpackedQuantity: 0,
      targetQuantity: 4,
      refillThreshold: 1,
    })
  const checkedAt = async (itemId: string, locationId = DEFAULT_LOCATION_ID) =>
    (await getItemStock(itemId, locationId))?.lastCheckedAt

  it('user sees a stock save with an amount count as checked', async () => {
    // Given a row nobody checked
    const item = await flourItem()
    await db.itemStocks
      .where('itemId')
      .equals(item.id)
      .modify((row) => {
        delete row.lastCheckedAt
      })

    // When the Stock tab saves an amount
    await updateItem(item.id, { packedQuantity: 3 })

    // Then the row is checked
    expect(await checkedAt(item.id)).toBeInstanceOf(Date)
  })

  it('user sees a target-only save leave the check time alone', async () => {
    // Given a row nobody checked
    const item = await flourItem()
    await db.itemStocks
      .where('itemId')
      .equals(item.id)
      .modify((row) => {
        delete row.lastCheckedAt
      })

    // When only the target changes
    await updateItem(item.id, { targetQuantity: 6 })

    // Then the row is still not checked
    expect(await checkedAt(item.id)).toBeUndefined()
  })

  it('user sees a unit switch conversion leave the check time alone', async () => {
    // Given a row checked long ago
    const item = await flourItem()
    const old = new Date('2026-01-01T00:00:00Z')
    await db.itemStocks
      .where('itemId')
      .equals(item.id)
      .modify((row) => {
        row.lastCheckedAt = old
      })

    // When the unit switch converts the numbers
    await applyUnitSwitchBatch({
      itemId: item.id,
      updates: { targetUnit: 'package' },
      stockConversions: [
        {
          locationId: DEFAULT_LOCATION_ID,
          quantities: { unpackedQuantity: 0.6 },
        },
      ],
      recipeUpdates: [],
    })

    // Then the old check time stays: a conversion is not a count
    expect(await checkedAt(item.id)).toEqual(old)
  })

  it('user sees copy-on-add open a row that is not checked', async () => {
    // Given Flour checked at My Home
    const item = await flourItem()
    const cabin = await createLocation('Cabin')

    // When it is stocked at Cabin
    await addItemToLocation(item.id, cabin.id)

    // Then the Cabin row has no check time (nobody counted it)
    expect(await checkedAt(item.id)).toBeInstanceOf(Date)
    expect(await checkedAt(item.id, cabin.id)).toBeUndefined()
  })

  it('user sees a checkout count as checked', async () => {
    // Given Milk in a cart, not checked
    const vendor = await createVendor('Test Vendor')
    const item = await flourItem(0)
    await db.itemStocks
      .where('itemId')
      .equals(item.id)
      .modify((row) => {
        delete row.lastCheckedAt
      })
    await addToCart(localCartId(vendor.id), item.id, 1)

    // When the cart is checked out
    await checkout(localCartId(vendor.id))

    // Then the row is checked
    expect(await checkedAt(item.id)).toBeInstanceOf(Date)
  })

  it('user sees a cook count as checked', async () => {
    // Given Flour not checked
    const item = await flourItem()
    await db.itemStocks
      .where('itemId')
      .equals(item.id)
      .modify((row) => {
        delete row.lastCheckedAt
      })

    // When a recipe uses some
    await consumeRecipesBatch({
      occurredAt: new Date(),
      recipeIds: [],
      items: [
        {
          itemId: item.id,
          packedQuantity: 1,
          unpackedQuantity: 0,
          delta: -1,
          quantity: 1,
        },
      ],
    })

    // Then the row is checked
    expect(await checkedAt(item.id)).toBeInstanceOf(Date)
  })

  it('user can mark items as checked without changing a number', async () => {
    // Given Flour at My Home and Cabin, and Salt only at Cabin, none checked
    const flour = await flourItem()
    const salt = await createItem({ name: 'Salt', tagIds: [] }, 'x', {
      catalogOnly: true,
    })
    const cabin = await createLocation('Cabin')
    await addItemToLocation(flour.id, cabin.id)
    await db.itemStocks.toCollection().modify((row) => {
      delete row.lastCheckedAt
    })
    const before = defined(await getItemStock(flour.id), 'My Home row')

    // When Flour and Salt are marked as checked at My Home
    const marked = await markStockCheckedLocal(DEFAULT_LOCATION_ID, [
      flour.id,
      salt.id,
    ])

    // Then only Flour's My Home row is marked; Salt gets no new row
    expect(marked.map((row) => row.itemId)).toEqual([flour.id])
    const after = defined(await getItemStock(flour.id), 'My Home row')
    expect(after.lastCheckedAt).toBeInstanceOf(Date)
    expect(after.packedQuantity).toBe(before.packedQuantity)
    expect(after.updatedAt).toEqual(before.updatedAt)
    expect(await getItemStock(salt.id)).toBeUndefined()
    // And Cabin's row is not marked
    expect(await checkedAt(flour.id, cabin.id)).toBeUndefined()
  })
})

describe('getLocalLocationWarnings (sub-locations plan PR W3)', () => {
  // An earlier test in this file may delete "My Home": start from it alone.
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
    await ensureDefaultLocationRow()
  })

  it('user sees each location count only its own rows, for the switches that are on', async () => {
    // Given My Home with "Not checked" and "Low stock" on, Cabin with every
    // switch off, and Flour low and never checked at both
    const cabin = await createLocation('Cabin')
    await updateLocation(DEFAULT_LOCATION_ID, {
      warnNotChecked: true,
      warnLowStock: true,
    })
    const flour = await createItem({
      name: 'Flour',
      tagIds: [],
      targetUnit: 'package',
      packedQuantity: 0,
      unpackedQuantity: 0,
      targetQuantity: 4,
      refillThreshold: 1,
    })
    // And Salt checked now and above its refill level
    await createItem({
      name: 'Salt',
      tagIds: [],
      targetUnit: 'package',
      packedQuantity: 3,
      unpackedQuantity: 0,
      targetQuantity: 4,
      refillThreshold: 1,
    })
    await addItemToLocation(flour.id, cabin.id)
    await db.itemStocks
      .where('itemId')
      .equals(flour.id)
      .modify((row) => {
        delete row.lastCheckedAt
      })

    // When the counts are read
    const counts = await getLocalLocationWarnings()

    // Then My Home counts Flour once for each switch that is on
    expect(counts.get(DEFAULT_LOCATION_ID)).toEqual({
      expiring: 0,
      notChecked: 1,
      low: 1,
    })
    // And Cabin, with every switch off, is not read at all
    expect(counts.has(cabin.id)).toBe(false)
  })

  it('user sees the warning rows of each place judged by its own switches', async () => {
    // Given My Home with "Low stock" on and Cabin with "Not checked" on;
    // Flour is low and never checked at both
    const cabin = await createLocation('Cabin')
    await updateLocation(DEFAULT_LOCATION_ID, { warnLowStock: true })
    await updateLocation(cabin.id, { warnNotChecked: true })
    const flour = await createItem({
      name: 'Flour',
      tagIds: [],
      targetUnit: 'package',
      packedQuantity: 0,
      unpackedQuantity: 0,
      targetQuantity: 4,
      refillThreshold: 1,
    })
    await addItemToLocation(flour.id, cabin.id)
    await db.itemStocks
      .where('itemId')
      .equals(flour.id)
      .modify((row) => {
        delete row.lastCheckedAt
      })

    // When the rows of both places are read
    const rows = await getLocalStockWarningRows([DEFAULT_LOCATION_ID, cabin.id])

    // Then My Home's row is low only, and Cabin's is not checked only
    expect(
      rows.map((row) => [row.locationId, row.item.name, row.flags]),
    ).toEqual([
      [
        DEFAULT_LOCATION_ID,
        'Flour',
        { expiring: false, notChecked: false, low: true },
      ],
      [cabin.id, 'Flour', { expiring: false, notChecked: true, low: false }],
    ])
    // And a place not asked for gives nothing
    expect(await getLocalStockWarningRows([cabin.id])).toHaveLength(1)
  })

  it('refuses "Not checked" days out of range, as the server does', async () => {
    await expect(
      updateLocation(DEFAULT_LOCATION_ID, { notCheckedDays: 0 }),
    ).rejects.toThrow('NOT_CHECKED_DAYS_RANGE')
  })
})
