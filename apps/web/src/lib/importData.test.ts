import type { ApolloClient } from '@apollo/client'
import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { addItemToLocation, getStockedItems } from '@/db/operations'
import { ClearAllDataDocument } from '@/generated/graphql'
import { DEFAULT_LOCATION_ID, TagColor, TextTooLongError } from '@/types'
import type { ExportPayload } from './exportData'
import {
  applyLocationRemap,
  buildLocationRemap,
  type ConflictSummary,
  checkImportIds,
  detectConflicts,
  type ExistingData,
  fetchExistingData,
  fetchImportTargetLocations,
  hasConflicts,
  ImportRefusedError,
  type ImportSession,
  importCloudData,
  importErrorKind,
  importLocalData,
  importTreeRefusal,
  isForbiddenImportError,
  needsImportLocation,
  partitionPayload,
  placeDefaultLocation,
  toCartItemInput,
  toInventoryLogInput,
  toItemInput,
  toItemStockInput,
  toLocationInput,
  toRecipeInput,
  toShelfInput,
  toShoppingCartInput,
  toTagInput,
  toTagTypeInput,
  toVendorInput,
  withoutRefusedRows,
} from './importData'
import { registerSeenLocations } from './seenLocations'

// --- Minimal fixture helpers ---

// `noUncheckedIndexedAccess` is on, so every `rows[0]` is `T | undefined`.
//
// `rowAt` narrows it AND fails the test with a readable message when the row is
// missing. A `!` would narrow without failing, and `?.` cannot be used where the
// value feeds an `in` check or a negative assertion — there, `undefined` would
// satisfy the assertion and the test would pass on an empty array.
function rowAt<T>(rows: readonly T[], index = 0): T {
  const row = rows[index]
  if (row === undefined) {
    throw new Error(
      `expected a row at index ${index}, but the array holds ${rows.length}`,
    )
  }
  return row
}

// Same idea for a single value that the type says may be absent — a `.find()`
// result, or a key read off a `Record`. Fails loudly instead of narrowing
// silently.
function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`expected ${what} to be defined`)
  return value
}

// What `importCheck` answers for a file with nothing to refuse. The cloud
// import tests' clients return it for every query they do not name, so the
// check that `importCloudData` makes before its first write passes.
const CLEAN_IMPORT_CHECK = {
  anotherHousehold: false,
  blockedLocationIds: [] as string[],
  renameBlockedLocationIds: [] as string[],
  missingLocationIds: [] as string[],
  missingItemIds: [] as string[],
  blockedRows: {
    inventoryLogs: [] as string[],
    itemStocks: [] as string[],
    carts: [] as string[],
    cartItems: [] as string[],
  },
}

// The GraphQL operation name of a document, so a test can say WHICH mutation
// was sent and not only how many were. Module level because two describe blocks
// need it.
function opNameOf(doc: unknown): string {
  const definitions = (
    doc as { definitions: Array<{ name?: { value: string } }> }
  ).definitions
  return definitions[0]?.name?.value ?? '(anonymous)'
}

function makeItem(id: string, name: string) {
  return {
    id,
    name,
    tagIds: [],
    targetUnit: 'package' as const,
    targetQuantity: 1,
    refillThreshold: 0,
    packedQuantity: 0,
    unpackedQuantity: 0,
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function makeTag(id: string, name: string, typeId = 'type-1') {
  return { id, name, typeId }
}

function makeTagType(id: string, name: string) {
  // `TagType.color` is the `TagColor` enum, not a bare string.
  return { id, name, color: TagColor.blue }
}

function makeVendor(id: string, name: string) {
  return { id, name, createdAt: new Date() }
}

function makeRecipe(id: string, name: string) {
  return { id, name, items: [], createdAt: new Date(), updatedAt: new Date() }
}

function makeInventoryLog(id: string) {
  return {
    id,
    itemId: 'item-1',
    delta: 1,
    quantity: 1,
    occurredAt: new Date(),
    createdAt: new Date(),
  }
}

function makeShoppingCart(
  id: string,
  status: 'active' | 'completed' | 'abandoned' = 'active',
) {
  return {
    id,
    status,
    createdAt: new Date(),
  }
}

function makeCartItem(id: string, cartId = 'cart-1', itemId = 'item-1') {
  return {
    id,
    cartId,
    itemId,
    quantity: 1,
  }
}

// The CURRENT (post-v15) payload shape: `itemStocks` and `locations` are
// present, empty or not. They are optional on `ExportPayload`, and omitting
// them here made every default test payload legacy-shaped — `itemStocks ===
// undefined` is exactly what `upgradeLegacyPayload` reads as "pre-v15", so no
// test that used the default ever reached the v15 branch. That is the
// structural reason unit coverage missed a real data-loss bug on PR D. Use
// `legacyPayload()` below when a test wants the pre-v15 shape on purpose.
function emptyPayload(overrides: Partial<ExportPayload> = {}): ExportPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    cartItems: [],
    shelves: [],
    itemStocks: [],
    locations: [],
    ...overrides,
  }
}

// A pre-v15 backup (or a cloud export): no `itemStocks` key at all. Items carry
// their stock inline and cart ids are bare (`vendorId | 'no-vendor'`), so the
// import side must split the stock out and re-key the carts. The absent
// `itemStocks` key is the ONLY thing that marks a payload legacy —
// `upgradeLegacyPayload` branches on nothing else — so that is what this drops.
// `locations` goes too unless the caller asks for it explicitly (a real pre-v15
// backup has neither; a cloud-down copy may still target a known location).
function legacyPayload(overrides: Partial<ExportPayload> = {}): ExportPayload {
  const { itemStocks, locations, ...rest } = emptyPayload(overrides)
  void itemStocks
  // `emptyPayload` always sets `locations`, so the second half of this
  // condition is only narrowing for the type checker — `locations?: Location[]`
  // cannot take an explicit `undefined` under `exactOptionalPropertyTypes`.
  return 'locations' in overrides && locations !== undefined
    ? { ...rest, locations }
    : rest
}

function emptyExisting(overrides: Partial<ExistingData> = {}): ExistingData {
  return {
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    cartItems: [],
    shelves: [],
    ...overrides,
  }
}

// --- Tests ---

describe('detectConflicts', () => {
  it('user can detect ID conflicts across entity types', async () => {
    // Given existing data with one entity of each type
    const existing = emptyExisting({
      items: [makeItem('item-1', 'Milk')],
      tags: [makeTag('tag-1', 'Dairy')],
      tagTypes: [makeTagType('type-1', 'Category')],
      vendors: [makeVendor('vendor-1', 'Costco')],
      recipes: [makeRecipe('recipe-1', 'Smoothie')],
      inventoryLogs: [makeInventoryLog('log-1')],
    })

    // When importing a payload whose IDs all match existing entities
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Different Name')],
      tags: [makeTag('tag-1', 'Different Tag')],
      tagTypes: [makeTagType('type-1', 'Different Type')],
      vendors: [makeVendor('vendor-1', 'Different Vendor')],
      recipes: [makeRecipe('recipe-1', 'Different Recipe')],
      inventoryLogs: [makeInventoryLog('log-1')],
    })

    const summary = detectConflicts(payload, existing, 'en')

    // Then each entity type reports one ID conflict
    expect(summary.items).toHaveLength(1)
    expect(rowAt(summary.items).matchReasons).toContain('id')

    expect(summary.tags).toHaveLength(1)
    expect(rowAt(summary.tags).matchReasons).toContain('id')

    expect(summary.tagTypes).toHaveLength(1)
    expect(rowAt(summary.tagTypes).matchReasons).toContain('id')

    expect(summary.vendors).toHaveLength(1)
    expect(rowAt(summary.vendors).matchReasons).toContain('id')

    expect(summary.recipes).toHaveLength(1)
    expect(rowAt(summary.recipes).matchReasons).toContain('id')

    expect(summary.inventoryLogs).toHaveLength(1)
    expect(rowAt(summary.inventoryLogs).matchReasons).toEqual(['id'])
  })

  it('user can detect name conflicts for named entities', async () => {
    // Given existing data with named entities
    const existing = emptyExisting({
      items: [makeItem('item-existing', 'Milk')],
      vendors: [makeVendor('vendor-existing', 'Costco')],
    })

    // When importing a payload with different IDs but same names
    const payload = emptyPayload({
      items: [makeItem('item-new', 'Milk')],
      vendors: [makeVendor('vendor-new', 'Costco')],
    })

    const summary = detectConflicts(payload, existing, 'en')

    // Then name conflicts are detected
    expect(summary.items).toHaveLength(1)
    expect(rowAt(summary.items).matchReasons).toContain('name')
    expect(rowAt(summary.items).matchReasons).not.toContain('id')

    expect(summary.vendors).toHaveLength(1)
    expect(rowAt(summary.vendors).matchReasons).toContain('name')
    expect(rowAt(summary.vendors).matchReasons).not.toContain('id')
  })

  it('user can detect both ID and name conflict on same entity', async () => {
    // Given an existing item
    const existing = emptyExisting({
      items: [makeItem('item-1', 'Milk')],
    })

    // When importing an item with the same ID AND the same name
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
    })

    const summary = detectConflicts(payload, existing, 'en')

    // Then both id and name reasons are reported
    expect(summary.items).toHaveLength(1)
    expect(rowAt(summary.items).matchReasons).toContain('id')
    expect(rowAt(summary.items).matchReasons).toContain('name')
  })

  it('user can detect a conflict when a tag parentId changes', async () => {
    // Given an existing tag without a parent
    const existing = emptyExisting({
      tags: [{ id: 'tag-1', name: 'Dairy', typeId: 'type-1' }],
    })

    // When importing a tag with the same id but a new parentId (reparented)
    const payload = emptyPayload({
      tags: [
        { id: 'tag-1', name: 'Dairy', typeId: 'type-1', parentId: 'tag-root' },
      ],
    })

    const summary = detectConflicts(payload, existing, 'en')

    // Then the reparented tag is reported as a conflict
    expect(summary.tags).toHaveLength(1)
    expect(rowAt(summary.tags).matchReasons).toContain('id')
  })

  it('user can detect no conflicts when tag parentId is unchanged', async () => {
    // Given an existing tag with a parentId
    const existing = emptyExisting({
      tags: [
        {
          id: 'tag-1',
          name: 'Dairy',
          typeId: 'type-1',
          parentId: 'tag-root',
        },
      ],
    })

    // When importing a tag with the same parentId
    const payload = emptyPayload({
      tags: [
        {
          id: 'tag-new',
          name: 'Fresh',
          typeId: 'type-1',
          parentId: 'tag-root',
        },
      ],
    })

    const summary = detectConflicts(payload, existing, 'en')

    // Then no conflict is detected (different id and name)
    expect(summary.tags).toHaveLength(0)
  })

  it('user can detect no conflicts when data is entirely new', async () => {
    // Given existing data
    const existing = emptyExisting({
      items: [makeItem('item-1', 'Milk')],
      vendors: [makeVendor('vendor-1', 'Costco')],
    })

    // When importing entirely new entities
    const payload = emptyPayload({
      items: [makeItem('item-99', 'Eggs')],
      vendors: [makeVendor('vendor-99', 'Trader Joes')],
    })

    const summary = detectConflicts(payload, existing, 'en')

    // Then no conflicts are found
    expect(hasConflicts(summary)).toBe(false)
    expect(summary.items).toHaveLength(0)
    expect(summary.vendors).toHaveLength(0)
  })
})

describe('hasConflicts', () => {
  it('returns false for an empty conflict summary', () => {
    const empty: ConflictSummary = {
      items: [],
      tags: [],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    }
    expect(hasConflicts(empty)).toBe(false)
  })

  it('returns true when any entity type has a conflict', () => {
    const withConflict: ConflictSummary = {
      items: [{ id: 'item-1', name: 'Milk', matchReasons: ['id'] }],
      tags: [],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    }
    expect(hasConflicts(withConflict)).toBe(true)
  })
})

describe('partitionPayload', () => {
  const existingItem = makeItem('item-1', 'Milk')
  const newItem = makeItem('item-2', 'Eggs')

  const existing = emptyExisting({ items: [existingItem] })

  const payload = emptyPayload({
    items: [existingItem, newItem],
  })

  it('user can partition payload for skip strategy', () => {
    // Given a payload with one conflicting and one new item
    const conflicts = detectConflicts(payload, existing, 'en')

    // When partitioning with skip strategy
    const { toCreate, toUpsert } = partitionPayload(payload, conflicts, 'skip')

    // Then only the new item goes to toCreate; toUpsert is empty
    expect(toCreate.items).toHaveLength(1)
    expect((toCreate.items[0] as { id: string }).id).toBe('item-2')

    expect(toUpsert.items).toHaveLength(0)
  })

  it('user can partition payload for replace strategy', () => {
    // Given a payload with one conflicting and one new item
    const conflicts = detectConflicts(payload, existing, 'en')

    // When partitioning with replace strategy
    const { toCreate, toUpsert } = partitionPayload(
      payload,
      conflicts,
      'replace',
    )

    // Then new item goes to toCreate; conflicting item goes to toUpsert
    expect(toCreate.items).toHaveLength(1)
    expect((toCreate.items[0] as { id: string }).id).toBe('item-2')

    expect(toUpsert.items).toHaveLength(1)
    expect((toUpsert.items[0] as { id: string }).id).toBe('item-1')
  })

  it('user can partition payload for clear strategy', () => {
    // Given a payload with one conflicting and one new item
    const conflicts = detectConflicts(payload, existing, 'en')

    // When partitioning with clear strategy
    const { toCreate, toUpsert } = partitionPayload(payload, conflicts, 'clear')

    // Then all items go to toCreate (including conflicting ones); toUpsert is empty
    expect(toCreate.items).toHaveLength(2)
    expect(toUpsert.items).toHaveLength(0)
  })

  // The v15-only tables are in no conflict set, so nothing may silently drop
  // them: an implementation that rebuilt `toCreate` table-by-table instead of
  // spreading would have lost every stock row and location, and items would
  // import stockless with an empty pantry.
  //
  // They are NOT carried through identically on every strategy, which is what
  // these three tests used to assert as one `it.each`. PR 4b task 4 made the
  // cloud upload read them, and the two passes need them in different places —
  // see the table above `partitionPayload`. The fixture is what makes the three
  // rules distinguishable: `item-1` conflicts and `item-2` does not, and each
  // has its own stock row.
  function v15Payload() {
    return emptyPayload({
      items: [existingItem, newItem],
      itemStocks: [
        { id: 'stock-1', itemId: 'item-1', locationId: 'local' },
        { id: 'stock-2', itemId: 'item-2', locationId: 'office' },
      ],
      locations: [{ id: 'office', name: 'Office', order: 1 }],
    })
  }

  it('user importing a v15 backup with clear keeps every stock row and location', () => {
    // Given a v15 payload carrying stock rows and locations
    const payload = v15Payload()

    // When partitioning it for the clear strategy
    const { toCreate } = partitionPayload(
      payload,
      detectConflicts(payload, existing, 'en'),
      'clear',
    )

    // Then every row goes to the create pass — nothing is left to conflict with
    expect((toCreate.itemStocks as Array<{ id: string }>).map((s) => s.id)) //
      .toEqual(['stock-1', 'stock-2'])
    expect(toCreate.locations).toHaveLength(1)
  })

  it('user importing a v15 backup with skip keeps the stock of the items it added', () => {
    // Given a v15 payload whose `item-1` already exists and whose `item-2` does not
    const payload = v15Payload()

    // When partitioning it for the skip strategy
    const { toCreate, toUpsert } = partitionPayload(
      payload,
      detectConflicts(payload, existing, 'en'),
      'skip',
    )

    // Then only the new item's stock goes up. `item-1` was skipped, so the
    // stock it already has stays as it is — the rule `importItemStocks` uses
    // locally, and the only rule the server accepts: `requireOwnItemStockRefs`
    // refuses an item id the account does not hold.
    expect((toCreate.itemStocks as Array<{ id: string }>).map((s) => s.id)) //
      .toEqual(['stock-2'])
    // And every location goes up, because a location is never a conflict
    expect(toCreate.locations).toHaveLength(1)
    expect(toUpsert.itemStocks ?? []).toHaveLength(0)
  })

  it('user importing a v15 backup with replace sends every stock row to the upsert pass', () => {
    // Given the same v15 payload
    const payload = v15Payload()

    // When partitioning it for the replace strategy
    const { toCreate, toUpsert } = partitionPayload(
      payload,
      detectConflicts(payload, existing, 'en'),
      'replace',
    )

    // Then no stock goes to the create pass: `bulkCreateItemStocks` skips a
    // taken (itemId, locationId) pair, which would drop the quantities the
    // user asked to restore
    expect(toCreate.itemStocks).toHaveLength(0)
    expect((toUpsert.itemStocks as Array<{ id: string }>).map((s) => s.id)) //
      .toEqual(['stock-1', 'stock-2'])
    // And locations go to the CREATE pass, never the upsert pass: the logs
    // that name them are sent on that same pass, and the carts after it
    expect(toCreate.locations).toHaveLength(1)
    expect(toUpsert.locations).toHaveLength(0)
  })
})

async function clearAllTables() {
  await db.cartItems.clear()
  await db.shoppingCarts.clear()
  await db.inventoryLogs.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.recipes.clear()
  await db.vendors.clear()
  await db.items.clear()
  await db.itemStocks.clear()
  await db.locations.clear()
  await db.shelves.clear()
}

describe('importLocalData', () => {
  // Clear before and after each test to ensure a clean state
  // (beforeEach handles any seed data from db.on('populate'))
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  it('user can import new data with skip strategy (no conflicts)', async () => {
    // Given an empty database and a payload with new items and vendors
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk'), makeItem('item-2', 'Eggs')],
      vendors: [makeVendor('vendor-1', 'Costco')],
      tagTypes: [makeTagType('type-1', 'Category')],
      tags: [makeTag('tag-1', 'Dairy', 'type-1')],
    })

    // When importing with skip strategy
    await importLocalData(payload, 'skip')

    // Then all entities are inserted into the database
    const items = await db.items.toArray()
    expect(items).toHaveLength(2)
    expect(items.map((i) => i.id)).toContain('item-1')
    expect(items.map((i) => i.id)).toContain('item-2')

    const vendors = await db.vendors.toArray()
    expect(vendors).toHaveLength(1)
    expect(rowAt(vendors).id).toBe('vendor-1')

    const tagTypes = await db.tagTypes.toArray()
    expect(tagTypes).toHaveLength(1)

    const tags = await db.tags.toArray()
    expect(tags).toHaveLength(1)
  })

  it('user can import a backup with a non-consumable item, and an item with no value imports as consumable', async () => {
    // Given a backup with one item marked not consumable and one written
    // before the field existed (no key at all)
    const payload = emptyPayload({
      items: [
        { ...makeItem('item-cups', 'Cups'), consumable: false },
        makeItem('item-old', 'Old item'),
      ],
    })

    // When importing, with each of the three strategies
    for (const strategy of ['skip', 'replace', 'clear'] as const) {
      await clearAllTables()
      await importLocalData(payload, strategy)

      // Then the false is kept, and the missing value is stored as true
      expect((await db.items.get('item-cups'))?.consumable).toBe(false)
      expect((await db.items.get('item-old'))?.consumable).toBe(true)
    }
  })

  // Catalog templates plan task L2.5 (design 5.2, owner answer Q7)
  it("user can import an old backup: an item's Wikidata URL becomes a link, an http:// one is dropped", async () => {
    // Given an old backup: one item with an https Wikidata URL, one with an
    // http:// one, and a vendor with links (one with no kind)
    const payload = emptyPayload({
      items: [
        {
          ...makeItem('item-wiki', 'Milk'),
          wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
        },
        {
          ...makeItem('item-http', 'Rice'),
          wikidataUrl: 'http://www.wikidata.org/wiki/Q5090',
        },
      ],
      vendors: [
        {
          ...makeVendor('vendor-1', 'Costco'),
          links: [
            { url: 'https://www.costco.com.tw/', kind: 'website' },
            { url: 'https://www.costco.com.tw/shop' },
          ],
        },
      ],
    })

    // When importing, with each of the three strategies
    for (const strategy of ['skip', 'replace', 'clear'] as const) {
      await clearAllTables()
      await importLocalData(payload, strategy)

      // Then the https URL is a link with its mirror, the http one is gone,
      // and the file was not refused
      const wiki = await db.items.get('item-wiki')
      expect(wiki?.links).toEqual([
        { url: 'https://www.wikidata.org/wiki/Q8495' },
      ])
      expect(wiki?.wikidataUrl).toBe('https://www.wikidata.org/wiki/Q8495')
      const http = await db.items.get('item-http')
      expect(http?.links).toEqual([])
      expect(Object.keys(http ?? {})).not.toContain('wikidataUrl')
      // And the vendor link with no kind is dropped, the other kept
      expect((await db.vendors.get('vendor-1'))?.links).toEqual([
        { url: 'https://www.costco.com.tw/', kind: 'website' },
      ])
    }
  })

  it('user can import permanent carts over a bootstrapped cart without throwing', async () => {
    // Given the app has already bootstrapped the location's 'no-vendor' cart
    await db.shoppingCarts.put({ id: 'local:no-vendor' })

    // And a backup whose cart carries legacy status/createdAt fields and reuses
    // the same sentinel id (this collided on the old bulkAdd → ConstraintError,
    // aborting the whole import)
    const payload = legacyPayload({
      items: [makeItem('item-1', 'Milk')],
      shoppingCarts: [makeShoppingCart('no-vendor')],
      cartItems: [makeCartItem('ci-1', 'no-vendor', 'item-1')],
    })

    // When importing — must not throw and must drop the legacy fields
    await importLocalData(payload, 'skip')

    // Then the cart persists in the v13+ schema shape (id only, no status/createdAt),
    // re-keyed onto the default location so it merges with the bootstrapped cart
    const carts = await db.shoppingCarts.toArray()
    expect(carts).toHaveLength(1)
    expect(rowAt(carts).id).toBe('local:no-vendor')
    expect('status' in rowAt(carts)).toBe(false)
    expect('createdAt' in rowAt(carts)).toBe(false)

    // And the cart item is imported
    const cartItems = await db.cartItems.toArray()
    expect(cartItems.map((c) => c.id)).toContain('ci-1')
  })

  it('user can import a cart whose lastPurchasedAt is epoch millis', async () => {
    // Given a backup exported from cloud while `Cart.lastPurchasedAt` shipped as
    // epoch millis — the digit-string form, not ISO 8601
    const payload = legacyPayload({
      items: [makeItem('item-1', 'Milk')],
      shoppingCarts: [
        { ...makeShoppingCart('no-vendor'), lastPurchasedAt: '1787827334343' },
      ],
      cartItems: [],
    })

    // When importing
    await importLocalData(payload, 'skip')

    // Then lastPurchasedAt lands as a valid Date, not an Invalid Date
    const carts = await db.shoppingCarts.toArray()
    expect(carts).toHaveLength(1)
    expect(rowAt(carts).lastPurchasedAt).toBeInstanceOf(Date)
    expect(Number.isNaN((rowAt(carts).lastPurchasedAt as Date).getTime())).toBe(
      false,
    )
    expect((rowAt(carts).lastPurchasedAt as Date).getTime()).toBe(1787827334343)
  })

  it('user can import a cloud-exported recipe that carries no timestamps', async () => {
    // Given a backup exported from cloud: `Recipe { id, name, items,
    // lastCookedAt }` — the cloud schema has no createdAt/updatedAt, so the
    // export simply has no such keys. GetRecipes also selected `userId` until
    // issue #359. The fixture below still carries one, on purpose: a backup
    // file may hold any stray key, and the importer must ignore it.
    const payload = legacyPayload({
      items: [makeItem('item-1', 'Milk')],
      recipes: [
        {
          id: 'recipe-1',
          name: 'Pasta',
          items: [],
          userId: 'user-1',
          lastCookedAt: null,
        },
      ],
    })

    // When importing into local mode
    await importLocalData(payload, 'skip')

    // Then the recipe lands in Dexie with valid Dates, not Invalid Dates —
    // createdAt/updatedAt are unindexed on the `recipes` store, so IndexedDB
    // would have accepted NaN timestamps silently
    const recipes = await db.recipes.toArray()
    expect(recipes).toHaveLength(1)
    expect(rowAt(recipes).createdAt).toBeInstanceOf(Date)
    expect(Number.isNaN(rowAt(recipes).createdAt.getTime())).toBe(false)
    expect(rowAt(recipes).updatedAt).toBeInstanceOf(Date)
    expect(Number.isNaN(rowAt(recipes).updatedAt.getTime())).toBe(false)
  })

  it('user can import and skip conflicting entities', async () => {
    // Given a database with an existing item
    await db.items.add(makeItem('item-1', 'Milk'))

    // And a payload containing the conflicting item and a new item
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk'), makeItem('item-2', 'Eggs')],
    })

    // When importing with skip strategy
    await importLocalData(payload, 'skip')

    // Then only the new item is added; the conflicting item is skipped
    const items = await db.items.toArray()
    expect(items).toHaveLength(2) // original item-1 + new item-2
    const ids = items.map((i) => i.id)
    expect(ids).toContain('item-1')
    expect(ids).toContain('item-2')

    // The existing item-1 data is unchanged (name is still 'Milk')
    const existing = await db.items.get('item-1')
    expect(existing?.name).toBe('Milk')
  })

  it('user can import and replace conflicting entities', async () => {
    // Given a database with an existing item named 'Milk'
    await db.items.add(makeItem('item-1', 'Milk'))

    // And a payload with the same ID but a different name
    const updatedItem = { ...makeItem('item-1', 'Whole Milk') }
    const payload = emptyPayload({
      items: [updatedItem, makeItem('item-2', 'Eggs')],
    })

    // When importing with replace strategy
    await importLocalData(payload, 'replace')

    // Then the conflicting item is replaced and the new item is added
    const items = await db.items.toArray()
    expect(items).toHaveLength(2)

    const replaced = await db.items.get('item-1')
    expect(replaced?.name).toBe('Whole Milk')

    const added = await db.items.get('item-2')
    expect(added?.name).toBe('Eggs')
  })

  it('user can clear all data and import fresh', async () => {
    // Given a database with existing data
    await db.items.add(makeItem('item-old', 'OldItem'))
    await db.vendors.add(makeVendor('vendor-old', 'OldVendor'))

    // And a payload with completely different data
    const payload = emptyPayload({
      items: [makeItem('item-new', 'NewItem')],
      vendors: [makeVendor('vendor-new', 'NewVendor')],
    })

    // When importing with clear strategy
    await importLocalData(payload, 'clear')

    // Then old data is gone and only new data exists
    const items = await db.items.toArray()
    expect(items).toHaveLength(1)
    expect(rowAt(items).id).toBe('item-new')
    expect(rowAt(items).name).toBe('NewItem')

    const vendors = await db.vendors.toArray()
    expect(vendors).toHaveLength(1)
    expect(rowAt(vendors).id).toBe('vendor-new')

    // Old data is removed
    const oldItem = await db.items.get('item-old')
    expect(oldItem).toBeUndefined()
  })

  it('user can import a shopping cart and its cart items (drops legacy status)', async () => {
    // Given a backup whose cart still carries the legacy status/createdAt fields
    const cart = makeShoppingCart('cart-1', 'active')
    const cartItem = makeCartItem('ci-1', 'cart-1', 'item-1')
    const payload = legacyPayload({
      shoppingCarts: [cart],
      cartItems: [cartItem],
    })

    // When importing with skip strategy
    await importLocalData(payload, 'skip')

    // Then the shopping cart and its items are stored in the v13+ shape,
    // re-keyed onto the default location (v15 carts are per location × vendor).
    // The import also bootstraps the location's sentinel carts, so the imported
    // one is looked up by id rather than by being the only row.
    const imported = await db.shoppingCarts.get('local:cart-1')
    expect(imported).toBeDefined()
    // Permanent carts (v13+) have no status — the import drops legacy fields.
    expect('status' in (imported as object)).toBe(false)

    const cartItems = await db.cartItems.toArray()
    expect(cartItems).toHaveLength(1)
    expect(rowAt(cartItems).id).toBe('ci-1')
    expect(rowAt(cartItems).cartId).toBe('local:cart-1')
  })

  // Expiration fields moved onto ItemStock in v15, so a legacy payload's inline
  // values are asserted on the synthesised 'local' stock row.
  async function localStockOf(itemId: string) {
    return db.itemStocks
      .where('[itemId+locationId]')
      .equals([itemId, 'local'])
      .first()
  }

  it('user can import item with dueDate as ISO string — stored as Date', async () => {
    // Given a payload where dueDate is an ISO string (as produced by JSON.parse)
    const item = {
      ...makeItem('item-1', 'Milk'),
      dueDate: new Date('2026-06-01T00:00:00.000Z'),
    }
    const payload = emptyPayload({ items: [item] })

    // When importing
    await importLocalData(payload, 'skip')

    // Then dueDate is stored as a Date object, not a string
    const stored = await localStockOf('item-1')
    expect(stored?.dueDate).toBeInstanceOf(Date)
    expect(stored?.dueDate?.toISOString()).toBe('2026-06-01T00:00:00.000Z')
  })

  it('user can import a stock check time as a Date (sub-locations plan PR W3)', async () => {
    // Given a v15 payload whose stock row carries lastCheckedAt as text
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      itemStocks: [
        {
          id: 'stock-1',
          itemId: 'item-1',
          locationId: 'local',
          targetQuantity: 1,
          refillThreshold: 0,
          packedQuantity: 1,
          unpackedQuantity: 0,
          lastCheckedAt: '2026-06-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })

    // When importing
    await importLocalData(payload, 'skip')

    // Then the check time is a Date, so the "Not checked" warning can read it
    const stored = await localStockOf('item-1')
    expect(stored?.lastCheckedAt).toBeInstanceOf(Date)
    expect(stored?.lastCheckedAt?.toISOString()).toBe(
      '2026-06-01T00:00:00.000Z',
    )
  })

  it('user can import item with dueDate: null — stored as undefined, not epoch', async () => {
    // Given a payload where dueDate is null (as produced by JSON.parse of an exported item)
    const item = {
      ...makeItem('item-null-due', 'Butter'),
      dueDate: null as unknown as Date,
    }
    const payload = emptyPayload({ items: [item] })

    // When importing
    await importLocalData(payload, 'skip')

    // Then dueDate is undefined, not the Unix epoch date
    const stored = await localStockOf('item-null-due')
    expect(stored).toBeDefined()
    expect(stored?.dueDate).toBeUndefined()
  })

  it('user can import item with estimatedDueDays: null — stored as undefined', async () => {
    // Given a payload where estimatedDueDays is null (as produced by JSON.parse)
    const item = {
      ...makeItem('item-null-days', 'Cheese'),
      estimatedDueDays: null as unknown as number,
    }
    const payload = emptyPayload({ items: [item] })

    // When importing
    await importLocalData(payload, 'skip')

    // Then estimatedDueDays is undefined
    const stored = await db.items.get('item-null-days')
    expect(stored).toBeDefined()
    expect(stored?.estimatedDueDays).toBeUndefined()
  })

  it('user can import item with expirationThreshold: null — stored as undefined', async () => {
    // Given a payload where expirationThreshold is null (as produced by JSON.parse)
    const item = {
      ...makeItem('item-null-threshold', 'Yogurt'),
      expirationThreshold: null as unknown as number,
    }
    const payload = emptyPayload({ items: [item] })

    // When importing
    await importLocalData(payload, 'skip')

    // Then expirationThreshold is undefined
    const stored = await db.items.get('item-null-threshold')
    expect(stored).toBeDefined()
    expect(stored?.expirationThreshold).toBeUndefined()
  })

  it('user can import tags with parentId — stored with correct parentId', async () => {
    // Given a payload containing a parent tag and a child tag with parentId
    const payload = emptyPayload({
      tagTypes: [makeTagType('type-1', 'Category')],
      tags: [
        { id: 'tag-parent', name: 'Dairy', typeId: 'type-1' },
        {
          id: 'tag-child',
          name: 'Whole Milk',
          typeId: 'type-1',
          parentId: 'tag-parent',
        },
      ],
    })

    // When importing
    await importLocalData(payload, 'skip')

    // Then both tags are stored and the child has the correct parentId
    const tags = await db.tags.toArray()
    expect(tags).toHaveLength(2)

    const child = await db.tags.get('tag-child')
    expect(child?.parentId).toBe('tag-parent')

    const parent = await db.tags.get('tag-parent')
    expect(parent?.parentId).toBeUndefined()
  })

  it('user can import tags without parentId (backwards-compatible with old exports)', async () => {
    // Given a payload from an old export that does not include parentId
    const tagWithoutParentId = {
      id: 'tag-old',
      name: 'Organic',
      typeId: 'type-1',
    }
    const payload = emptyPayload({
      tagTypes: [makeTagType('type-1', 'Category')],
      tags: [tagWithoutParentId],
    })

    // When importing
    await importLocalData(payload, 'skip')

    // Then the tag is stored without error and parentId is undefined
    const stored = await db.tags.get('tag-old')
    expect(stored).toBeDefined()
    expect(stored?.parentId).toBeUndefined()
  })

  it('user can import inventory log with occurredAt as ISO string — stored as Date', async () => {
    // Given a payload where occurredAt is an ISO string (as produced by JSON.parse)
    const log = {
      ...makeInventoryLog('log-1'),
      occurredAt: new Date('2026-03-01T12:00:00.000Z'),
    }
    const payload = emptyPayload({ inventoryLogs: [log] })

    // When importing
    await importLocalData(payload, 'skip')

    // Then occurredAt is stored as a Date object, not a string
    const stored = await db.inventoryLogs.get('log-1')
    expect(stored?.occurredAt).toBeInstanceOf(Date)
    expect(stored?.occurredAt?.toISOString()).toBe('2026-03-01T12:00:00.000Z')
  })

  it('user can import recipe with lastCookedAt as ISO string (clear) — stored as Date', async () => {
    // Given a payload where lastCookedAt is an ISO string (as produced by JSON.parse on a backup)
    const recipe = {
      id: 'recipe-cooked',
      name: 'Soup',
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z' as unknown as Date,
      updatedAt: '2026-01-15T00:00:00.000Z' as unknown as Date,
      lastCookedAt: '2026-03-10T08:00:00.000Z' as unknown as Date,
    }
    const payload = emptyPayload({ recipes: [recipe] })

    // When importing with clear strategy (the simplest path)
    await importLocalData(payload, 'clear')

    // Then lastCookedAt is stored as a Date instance, not a string
    const stored = await db.recipes.get('recipe-cooked')
    expect(stored?.lastCookedAt).toBeInstanceOf(Date)
    expect((stored?.lastCookedAt as Date).toISOString()).toBe(
      '2026-03-10T08:00:00.000Z',
    )
  })

  it('user can import recipe with lastCookedAt as ISO string (skip) — stored as Date', async () => {
    // Given a payload where lastCookedAt is an ISO string
    const recipe = {
      id: 'recipe-skip',
      name: 'Stew',
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z' as unknown as Date,
      updatedAt: '2026-01-15T00:00:00.000Z' as unknown as Date,
      lastCookedAt: '2026-04-05T10:00:00.000Z' as unknown as Date,
    }
    const payload = emptyPayload({ recipes: [recipe] })

    // When importing with skip strategy
    await importLocalData(payload, 'skip')

    // Then lastCookedAt is stored as a Date instance
    const stored = await db.recipes.get('recipe-skip')
    expect(stored?.lastCookedAt).toBeInstanceOf(Date)
    expect((stored?.lastCookedAt as Date).toISOString()).toBe(
      '2026-04-05T10:00:00.000Z',
    )
  })

  it('user can import recipe with lastCookedAt as ISO string (replace) — stored as Date', async () => {
    // Given an existing recipe that will be upserted (replace strategy, conflict by id)
    const existingRecipe = {
      id: 'recipe-replace',
      name: 'Pasta',
      items: [],
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    }
    await db.recipes.add(existingRecipe)

    // And a payload with the same recipe id but lastCookedAt as an ISO string
    const recipe = {
      id: 'recipe-replace',
      name: 'Pasta Updated',
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z' as unknown as Date,
      updatedAt: '2026-02-01T00:00:00.000Z' as unknown as Date,
      lastCookedAt: '2026-05-01T09:00:00.000Z' as unknown as Date,
    }
    const payload = emptyPayload({ recipes: [recipe] })

    // When importing with replace strategy (triggers bulkPut for the conflicting recipe)
    await importLocalData(payload, 'replace')

    // Then lastCookedAt is stored as a Date instance
    const stored = await db.recipes.get('recipe-replace')
    expect(stored?.lastCookedAt).toBeInstanceOf(Date)
    expect((stored?.lastCookedAt as Date).toISOString()).toBe(
      '2026-05-01T09:00:00.000Z',
    )
  })
})

describe('importLocalData — item stock and locations (v15 split)', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  // A post-v15 item row: identity only, no stock fields.
  function makeSplitItem(id: string, name: string) {
    return {
      id,
      name,
      tagIds: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  function makeStock(
    id: string,
    itemId: string,
    locationId: string,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      id,
      itemId,
      locationId,
      targetUnit: 'package' as const,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 3,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }
  }

  // `isDefault` on every row, as a local (Dexie v18+) export writes it. A row
  // set with no `isDefault` key at all is the shape of a cloud backup since
  // households task 3.12, and `findPayloadDefaultLocationId` then picks the
  // lowest `order` as the default. These fixtures are local backups.
  function makeLocation(id: string, name: string, order = 0) {
    return {
      id,
      name,
      order,
      isDefault: id === 'local',
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  it('user can restore a v15 backup and see the pantry populated', async () => {
    // Given a v15 backup carrying locations and per-location stock
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [
        makeStock('stock-home', 'item-1', 'local'),
        makeStock('stock-office', 'item-1', 'office', { packedQuantity: 1 }),
      ],
      locations: [
        makeLocation('local', 'My Home', 0),
        makeLocation('office', 'Office', 1),
      ],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then both locations and both stock rows are restored
    expect((await db.locations.toArray()).map((l) => l.id)).toEqual(
      expect.arrayContaining(['local', 'office']),
    )
    expect(await db.itemStocks.count()).toBe(2)

    // And the pantry (stocked items in the active location) is populated
    const stocked = await getStockedItems('local')
    expect(stocked).toHaveLength(1)
    expect(rowAt(stocked).packedQuantity).toBe(3)
  })

  // A v15 export carries the eight configuration fields on the STOCK rows.
  // Import must apply the same collapse rule the v16 Dexie upgrade does.
  it('user can restore a v15 backup — per-location settings collapse onto the item', async () => {
    // Given a v15 backup whose stock rows disagree about the configuration
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [
        makeStock('stock-office', 'item-1', 'office', {
          packageUnit: 'carton',
          consumeAmount: 5,
          createdAt: new Date('2025-01-01T00:00:00.000Z'),
        }),
        makeStock('stock-home', 'item-1', 'local', {
          packageUnit: 'bottle',
          measurementUnit: 'ml',
          amountPerPackage: 1000,
          targetUnit: 'measurement',
          consumeAmount: 250,
          expirationMode: 'days from purchase',
          estimatedDueDays: 7,
          expirationThreshold: 2,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        }),
      ],
      locations: [
        makeLocation('local', 'My Home', 0),
        makeLocation('office', 'Office', 1),
      ],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then the default location's settings win, on the global item
    expect(await db.items.get('item-1')).toMatchObject({
      packageUnit: 'bottle',
      measurementUnit: 'ml',
      amountPerPackage: 1000,
      targetUnit: 'measurement',
      consumeAmount: 250,
      expirationMode: 'days from purchase',
      estimatedDueDays: 7,
      expirationThreshold: 2,
    })

    // And no stock row carries configuration any more
    for (const stock of await db.itemStocks.toArray()) {
      expect(stock).not.toHaveProperty('packageUnit')
      expect(stock).not.toHaveProperty('consumeAmount')
      expect(stock).not.toHaveProperty('targetUnit')
    }
  })

  it('user can restore a v15 backup of an item stocked nowhere near home — the oldest row wins', async () => {
    // Given a v15 backup whose item is not stocked at the default location
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Flour')],
      itemStocks: [
        makeStock('stock-b', 'item-1', 'office', {
          packageUnit: 'newer-bag',
          createdAt: new Date('2026-05-05T00:00:00.000Z'),
        }),
        makeStock('stock-a', 'item-1', 'cabin', {
          packageUnit: 'oldest-sack',
          createdAt: new Date('2025-05-05T00:00:00.000Z'),
        }),
      ],
      locations: [
        makeLocation('local', 'My Home', 0),
        makeLocation('cabin', 'Cabin', 1),
        makeLocation('office', 'Office', 2),
      ],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then the oldest stock row's settings win
    expect(await db.items.get('item-1')).toMatchObject({
      packageUnit: 'oldest-sack',
    })
  })

  it('user can restore a v16 backup unchanged — settings already on the item stay put', async () => {
    // Given a v16 backup: configuration on the item, state on the stock rows
    const payload = emptyPayload({
      items: [
        {
          ...makeSplitItem('item-1', 'Sugar'),
          packageUnit: 'jar',
          targetUnit: 'measurement',
          measurementUnit: 'g',
          amountPerPackage: 750,
          consumeAmount: 25,
        },
      ],
      itemStocks: [
        {
          id: 'stock-home',
          itemId: 'item-1',
          locationId: 'local',
          targetQuantity: 4,
          refillThreshold: 1,
          packedQuantity: 3,
          unpackedQuantity: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      locations: [makeLocation('local', 'My Home', 0)],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then nothing was collapsed away or defaulted over
    expect(await db.items.get('item-1')).toMatchObject({
      packageUnit: 'jar',
      targetUnit: 'measurement',
      measurementUnit: 'g',
      amountPerPackage: 750,
      consumeAmount: 25,
    })
    expect((await db.itemStocks.get('stock-home'))?.packedQuantity).toBe(3)
  })

  it('user can restore a legacy (pre-v15) backup — inline stock becomes local stock', async () => {
    // Given a pre-v15 backup whose stock fields still live on the item
    const legacyItem = {
      ...makeItem('item-1', 'Milk'),
      packedQuantity: 7,
      targetQuantity: 9,
      packageUnit: 'bottle',
      dueDate: new Date('2026-06-01T00:00:00.000Z'),
    }
    const payload = emptyPayload({ items: [legacyItem] })

    // When restoring it
    await importLocalData(payload, 'skip')

    // Then a 'local' ItemStock is synthesised from the inline STATE fields
    const stocks = await db.itemStocks.toArray()
    expect(stocks).toHaveLength(1)
    expect(stocks[0]).toMatchObject({
      itemId: 'item-1',
      locationId: 'local',
      packedQuantity: 7,
      targetQuantity: 9,
    })
    expect(stocks[0]?.dueDate).toBeInstanceOf(Date)
    // …while the configuration stays on the global item
    expect(stocks[0]).not.toHaveProperty('packageUnit')
    expect(await db.items.get('item-1')).toMatchObject({
      packageUnit: 'bottle',
    })

    // And the pantry is populated, while the item row no longer carries stock
    const stocked = await getStockedItems('local')
    expect(stocked).toHaveLength(1)
    expect(rowAt(stocked).packedQuantity).toBe(7)
    // `Item` no longer declares the inline stock columns, so their absence can
    // only be asked at runtime. `in` is the typed way to ask, and it is
    // STRICTER than the old `expect(itemRow.packedQuantity).toBeUndefined()`:
    // a key that is present but set to `undefined` now fails too.
    const itemRow = defined(await db.items.get('item-1'), 'the stored item-1')
    expect('packedQuantity' in itemRow).toBe(false)
  })

  it('user can restore a legacy backup — cart ids gain the location prefix', async () => {
    // Given a pre-v15 backup whose cart ids are bare vendor ids / 'no-vendor'
    const payload = legacyPayload({
      items: [makeItem('item-1', 'Milk')],
      vendors: [makeVendor('vendor-1', 'Costco')],
      shoppingCarts: [
        makeShoppingCart('no-vendor'),
        makeShoppingCart('vendor-1'),
      ],
      cartItems: [makeCartItem('ci-1', 'no-vendor', 'item-1')],
    })

    // When restoring it
    await importLocalData(payload, 'skip')

    // Then every cart is re-keyed to `${locationId}:${vendorId|'no-vendor'}`
    const carts = await db.shoppingCarts.toArray()
    expect(carts.map((c) => c.id).sort()).toEqual([
      'local:no-vendor',
      'local:vendor-1',
    ])

    // And its cart items follow the cart
    const cartItems = await db.cartItems.toArray()
    expect(rowAt(cartItems).cartId).toBe('local:no-vendor')
  })

  it('clearing on import removes stale item stock rows', async () => {
    // Given a stale stock row left over from an earlier database
    await db.itemStocks.put(
      makeStock('stale', 'item-1', 'local', { packedQuantity: 99 }),
    )

    // When restoring a backup with the clear strategy
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [makeStock('stock-1', 'item-1', 'local')],
      locations: [makeLocation('local', 'My Home')],
    })
    await importLocalData(payload, 'clear')

    // Then the stale row is gone — the item is not re-attached to old stock
    const stocks = await db.itemStocks.toArray()
    expect(stocks).toHaveLength(1)
    expect(rowAt(stocks).packedQuantity).toBe(3)
  })

  it('restoring a backup without locations keeps the default location', async () => {
    // Given a legacy backup that carries no locations at all
    const payload = emptyPayload({ items: [makeItem('item-1', 'Milk')] })

    // When restoring with the clear strategy (which empties the tables first)
    await importLocalData(payload, 'clear')

    // Then the undeletable default location still exists
    const locations = await db.locations.toArray()
    expect(locations.map((l) => l.id)).toContain('local')
  })

  it('replacing an item also replaces its stock for the same location', async () => {
    // Given an existing item whose local stock says 9 packs
    await db.items.add(makeSplitItem('item-1', 'Milk') as never)
    await db.itemStocks.put(
      makeStock('stock-existing', 'item-1', 'local', { packedQuantity: 9 }),
    )

    // And a backup with the same item and a different stock row for that pair
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [
        makeStock('stock-imported', 'item-1', 'local', { packedQuantity: 1 }),
      ],
      locations: [makeLocation('local', 'My Home')],
    })

    // When importing with the replace strategy
    await importLocalData(payload, 'replace')

    // Then the pair keeps exactly one stock row, carrying the imported values
    const stocks = await db.itemStocks
      .where('[itemId+locationId]')
      .equals(['item-1', 'local'])
      .toArray()
    expect(stocks).toHaveLength(1)
    expect(rowAt(stocks).packedQuantity).toBe(1)
  })

  it('skipping a conflicting item leaves its existing stock untouched', async () => {
    // Given an existing item whose local stock says 9 packs
    await db.items.add(makeSplitItem('item-1', 'Milk') as never)
    await db.itemStocks.put(
      makeStock('stock-existing', 'item-1', 'local', { packedQuantity: 9 }),
    )

    // And a backup with the same item id and a different stock value
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [
        makeStock('stock-imported', 'item-1', 'local', { packedQuantity: 1 }),
      ],
      locations: [makeLocation('local', 'My Home')],
    })

    // When importing with the skip strategy
    await importLocalData(payload, 'skip')

    // Then the existing stock is preserved (the item itself was skipped)
    const stocks = await db.itemStocks
      .where('[itemId+locationId]')
      .equals(['item-1', 'local'])
      .toArray()
    expect(stocks).toHaveLength(1)
    expect(rowAt(stocks).packedQuantity).toBe(9)
  })

  // Copying cloud data down (and importing any pre-v15 backup) must place the
  // restored stock where the user is actually looking — the ACTIVE location —
  // mirroring the outbound local → cloud rule. Landing everything in 'local'
  // while the active location is elsewhere renders an empty pantry.
  it('user copying cloud data down lands stock and carts in the target location', async () => {
    // Given a legacy/cloud payload: stock inline on the item, bare cart ids
    const legacyItem = {
      ...makeItem('item-1', 'Milk'),
      packedQuantity: 5,
      targetQuantity: 6,
    }
    const payload = legacyPayload({
      items: [legacyItem],
      vendors: [makeVendor('vendor-1', 'Costco')],
      shoppingCarts: [makeShoppingCart('vendor-1')],
      cartItems: [makeCartItem('ci-1', 'vendor-1', 'item-1')],
      locations: [makeLocation('office', 'Office', 1)],
    })

    // When importing it with 'office' as the target location
    await importLocalData(payload, 'skip', { activeLocationId: 'office' })

    // Then the synthesised stock lands in 'office', not 'local'
    const stocks = await db.itemStocks.toArray()
    expect(stocks).toHaveLength(1)
    expect(rowAt(stocks).locationId).toBe('office')
    expect(await getStockedItems('office')).toHaveLength(1)
    expect(await getStockedItems('local')).toHaveLength(0)

    // And the carts are re-keyed onto the same location
    const cartIds = (await db.shoppingCarts.toArray()).map((c) => c.id)
    expect(cartIds).toContain('office:vendor-1')
    expect((await db.cartItems.get('ci-1'))?.cartId).toBe('office:vendor-1')
  })

  it('user importing a legacy backup without a target location still lands in local', async () => {
    // Given the same legacy payload and no explicit target location
    const payload = emptyPayload({
      items: [{ ...makeItem('item-1', 'Milk'), packedQuantity: 5 }],
    })

    // When importing it
    await importLocalData(payload, 'skip')

    // Then it defaults to the default location, as before
    const stocks = await db.itemStocks.toArray()
    expect(rowAt(stocks).locationId).toBe('local')
  })

  // An old backup can carry items with no createdAt/updatedAt at all. The
  // synthesised stock row must still get timestamps — `addItemToLocation` sorts
  // candidate source rows by `updatedAt.getTime()` and throws on an absent one.
  // `toShelfInput` already defends the same case with a `new Date()` fallback.
  it('user can stock an item in another location after importing a timestamp-less backup', async () => {
    // Given a very old backup whose item carries no timestamps
    const payload = emptyPayload({
      items: [
        { id: 'item-1', name: 'Milk', tagIds: [], packedQuantity: 2 },
      ] as never,
    })
    await importLocalData(payload, 'skip')

    // Then the synthesised stock still has usable timestamps
    const stocks = await db.itemStocks.toArray()
    expect(rowAt(stocks).updatedAt).toBeInstanceOf(Date)
    expect(rowAt(stocks).createdAt).toBeInstanceOf(Date)

    // When the user stocks it in a new location, copying from one it is not in
    // (so the source has to be picked by the most-recently-updated sort)
    const stock = await addItemToLocation('item-1', 'kitchen', 'office')

    // Then it succeeds instead of throwing
    expect(stock.locationId).toBe('kitchen')
  })

  // `importItemStocks` only removes stale rows for (itemId, locationId) pairs
  // the payload actually mentions, so a destructive 'clear' restore depends on
  // `db.itemStocks.clear()` / `db.locations.clear()` to wipe everything else.
  it('user restoring with clear does not keep stock in a location the backup omits', async () => {
    // Given an item stocked in 'local' on this device
    await db.items.add(makeSplitItem('item-1', 'Milk') as never)
    await db.locations.put(makeLocation('local', 'My Home', 0) as never)
    await db.itemStocks.put(
      makeStock('stock-stale', 'item-1', 'local', { packedQuantity: 9 }),
    )

    // And a backup carrying that same item stocked ONLY in another location
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [makeStock('stock-office', 'item-1', 'office')],
      locations: [makeLocation('office', 'Office', 0)],
    })

    // When restoring it with the destructive 'clear' strategy
    await importLocalData(payload, 'clear')

    // Then the item is no longer stocked in 'local' — a stale row surviving
    // would re-attach to the restored item and show phantom stock
    const staleStocks = await db.itemStocks
      .where('[itemId+locationId]')
      .equals(['item-1', 'local'])
      .toArray()
    expect(staleStocks).toHaveLength(0)
    expect(await getStockedItems('local')).toHaveLength(0)

    // And the backup's own location still holds the restored stock
    expect(await getStockedItems('office')).toHaveLength(1)
  })

  it('user restoring with clear does not keep a location the backup omits', async () => {
    // Given a location on this device that the backup knows nothing about
    await db.locations.put(makeLocation('attic', 'Attic', 5) as never)

    // And a backup carrying a different location set
    const payload = emptyPayload({
      items: [],
      itemStocks: [],
      locations: [makeLocation('office', 'Office', 0)],
    })

    // When restoring it with the destructive 'clear' strategy
    await importLocalData(payload, 'clear')

    // Then the omitted location is gone (the default location is re-ensured,
    // since it is undeletable)
    const locationIds = (await db.locations.toArray()).map((l) => l.id).sort()
    expect(locationIds).toEqual(['local', 'office'])
  })

  // `fetchLocalPayload` always writes an `itemStocks` key, empty or not. A
  // database whose item rows still carry stock inline therefore exports as
  // `items: [ ...inline stock... ], itemStocks: []` — and a payload-level
  // "itemStocks is present, so this is post-v15" check reads that as nothing to
  // upgrade, drops the stock, and leaves the restored pantry empty (the pantry
  // lists only items that HAVE a stock row). This is the local → local round
  // trip in e2e/tests/settings/import-export-local.spec.ts.
  it('user re-importing an export whose itemStocks table is empty keeps the pantry', async () => {
    // Given a backup that declares an empty itemStocks table while its item
    // still carries the stock inline
    const payload = emptyPayload({
      items: [
        {
          ...makeItem('item-1', 'Milk'),
          packedQuantity: 4,
          targetQuantity: 6,
          packageUnit: 'bottle',
        },
      ],
      itemStocks: [],
      locations: [makeLocation('local', 'My Home', 0)],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then the inline stock became a 'local' ItemStock and the pantry shows it
    const stocked = await getStockedItems('local')
    expect(stocked).toHaveLength(1)
    expect(rowAt(stocked).packedQuantity).toBe(4)
    expect(rowAt(stocked).targetQuantity).toBe(6)
    expect(rowAt(stocked).packageUnit).toBe('bottle')

    // And the item row no longer carries the inline stock
    // `Item` no longer declares the inline stock columns, so their absence can
    // only be asked at runtime. `in` is the typed way to ask, and it is
    // STRICTER than the old `expect(itemRow.packedQuantity).toBeUndefined()`:
    // a key that is present but set to `undefined` now fails too.
    const itemRow = defined(await db.items.get('item-1'), 'the stored item-1')
    expect('packedQuantity' in itemRow).toBe(false)
  })

  // A partly split database exports a MIXED payload: stock rows for the items
  // that were split, inline stock on the ones that were not. Legacy-ness is a
  // property of each item, not of the payload.
  it('user restoring a partly split backup keeps the stock of the unsplit items', async () => {
    // Given a backup where one item is split and the other still has its stock
    // inline
    const payload = emptyPayload({
      items: [
        makeSplitItem('item-1', 'Milk'),
        {
          ...makeItem('item-2', 'Eggs'),
          packedQuantity: 2,
          targetQuantity: 12,
        },
      ],
      itemStocks: [makeStock('stock-1', 'item-1', 'local')],
      locations: [makeLocation('local', 'My Home', 0)],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then BOTH items are stocked in 'local'
    const stocked = await getStockedItems('local')
    expect(stocked.map((i) => i.name).sort()).toEqual(['Eggs', 'Milk'])
    const eggs = stocked.find((i) => i.name === 'Eggs')
    expect(eggs?.packedQuantity).toBe(2)
    expect(eggs?.targetQuantity).toBe(12)
  })

  // The counterpart guard: `itemStocks: []` next to genuinely split items means
  // "nothing is stocked", and must NOT invent zeroed rows for every item.
  it('user restoring a split backup with no stock at all gets no phantom stock rows', async () => {
    // Given a post-v15 backup whose items carry no stock and whose stock table
    // is legitimately empty
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [],
      locations: [makeLocation('local', 'My Home', 0)],
    })

    // When restoring it
    await importLocalData(payload, 'clear')

    // Then no stock row is synthesised and the pantry stays empty
    expect(await db.itemStocks.count()).toBe(0)
    expect(await getStockedItems('local')).toHaveLength(0)
  })

  // An item stocked only in another location still carries no inline stock, so
  // it must not gain a duplicate row in the target location.
  it('user restoring a backup does not duplicate stock for an item stocked elsewhere', async () => {
    // Given a backup whose item is stocked in 'office' only
    const payload = emptyPayload({
      items: [makeSplitItem('item-1', 'Milk')],
      itemStocks: [makeStock('stock-office', 'item-1', 'office')],
      locations: [
        makeLocation('local', 'My Home', 0),
        makeLocation('office', 'Office', 1),
      ],
    })

    // When restoring it into 'local'
    await importLocalData(payload, 'clear', { activeLocationId: 'local' })

    // Then it keeps exactly the one row it had
    expect(await db.itemStocks.count()).toBe(1)
    expect(await getStockedItems('local')).toHaveLength(0)
    expect(await getStockedItems('office')).toHaveLength(1)
  })
})

describe('cloud import input mappers — strip server-only fields', () => {
  it('toItemInput strips __typename, userId, familyId from a raw Apollo item', () => {
    // Given a raw item object as returned by Apollo (with extra server-only fields)
    const rawItem = {
      __typename: 'Item',
      id: 'item-1',
      name: 'Apple',
      tagIds: ['tag-1'],
      vendorIds: ['vendor-1'],
      packageUnit: null,
      measurementUnit: null,
      amountPerPackage: null,
      targetUnit: 'package',
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 2,
      unpackedQuantity: 0,
      consumeAmount: 1,
      dueDate: null,
      estimatedDueDays: null,
      expirationThreshold: null,
      userId: 'user_abc',
      familyId: null,
      createdAt: '2026-03-22T22:44:46.927Z',
      updatedAt: '2026-03-23T03:15:32.956Z',
    }

    // When mapped to ItemInput
    const result = toItemInput(rawItem)

    // Then server-only and Apollo fields are absent
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result).not.toHaveProperty('familyId')

    // And the valid ItemInput fields are present
    expect(result.id).toBe('item-1')
    expect(result.name).toBe('Apple')
    expect(result.createdAt).toBe('2026-03-22T22:44:46.927Z')
  })

  // Issue #335. Until the cloud `Item` schema declared these two,
  // `toItemInput` could not send them and every cloud backup lost them on
  // restore. The return-type annotation on `toItemInput` does NOT guard this:
  // both keys are OPTIONAL on `ItemInput`, and a mapped type keeps an optional
  // key optional, so dropping either one still compiles. These two tests are
  // the only guard.
  it("user can restore a cloud backup that keeps an item's description, and its old wikidata URL as a link", () => {
    // Given a backup item carrying both fields
    const rawItem = {
      __typename: 'Item',
      id: 'item-noted',
      name: 'Oat Milk',
      wikidataUrl: 'https://www.wikidata.org/wiki/Q1125341',
      description: 'barista edition, the blue carton',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: '2026-03-22T22:44:46.927Z',
      updatedAt: '2026-03-23T03:15:32.956Z',
    }

    // When mapped to ItemInput on the way back up to the cloud
    const result = toItemInput(rawItem)

    // Then both are still there, so the restore writes them. The old file's
    // `wikidataUrl` goes up as a one-link list (catalog templates plan PR
    // L2); `wikidataUrl` itself is never sent (plan PR L3 removes the input)
    expect(result.links).toEqual([
      { url: 'https://www.wikidata.org/wiki/Q1125341' },
    ])
    expect(Object.keys(result)).not.toContain('wikidataUrl')
    expect(result.description).toBe('barista edition, the blue carton')
    // And `note` is never sent (notes plan PR 5)
    expect(Object.keys(result)).not.toContain('note')
  })

  it('user can restore an old backup whose item has only a note: it goes up as the description (T8)', () => {
    const result = toItemInput({
      id: 'item-old',
      name: 'Oat Milk',
      note: 'old note text',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
    })
    expect(result.description).toBe('old note text')
    expect(Object.keys(result)).not.toContain('note')
  })

  it('toItemInput sends no links and no description when the backup has neither', () => {
    // Given a backup item with no note and no URL — the shape every item
    // exported before issue #335 has
    const rawItem = {
      id: 'item-plain',
      name: 'Rice',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: '2026-01-15T10:00:00.000Z',
      updatedAt: '2026-01-15T10:00:00.000Z',
    }

    // When mapped to ItemInput
    const result = toItemInput(rawItem)

    // Then no `links` key: on an upsert the server keeps the stored list
    expect(Object.keys(result)).not.toContain('links')
    expect(Object.keys(result)).not.toContain('wikidataUrl')
    // No `description` key at all (trap T7): on an upsert the server then
    // keeps the stored description instead of clearing it.
    expect(Object.keys(result)).not.toContain('description')
  })

  it('toItemInput carries consumable, and leaves it out when the backup has none', () => {
    const base = {
      id: 'item-cups',
      name: 'Cups',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
      createdAt: '2026-01-15T10:00:00.000Z',
      updatedAt: '2026-01-15T10:00:00.000Z',
    }
    // A stored false must reach the server, or a restore makes cups
    // consumable again
    expect(toItemInput({ ...base, consumable: false }).consumable).toBe(false)
    expect(toItemInput({ ...base, consumable: true }).consumable).toBe(true)
    // No value: undefined, dropped from the JSON, and the server writes true
    expect(toItemInput(base).consumable).toBeUndefined()
    expect(
      toItemInput({ ...base, consumable: null }).consumable,
    ).toBeUndefined()
  })

  it('toItemInput converts Date createdAt/updatedAt to ISO strings', () => {
    // Given an item with Date objects (as produced by local export)
    const date = new Date('2026-01-15T10:00:00.000Z')
    const rawItem = {
      id: 'item-2',
      name: 'Banana',
      tagIds: [],
      targetUnit: 'package',
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: date,
      updatedAt: date,
    }

    // When mapped to ItemInput
    const result = toItemInput(rawItem)

    // Then dates are ISO strings
    expect(result.createdAt).toBe('2026-01-15T10:00:00.000Z')
    expect(result.updatedAt).toBe('2026-01-15T10:00:00.000Z')
  })

  it('toTagInput strips server-only fields', () => {
    const rawTag = {
      __typename: 'Tag',
      id: 'tag-1',
      name: 'Dairy',
      typeId: 'type-1',
      userId: 'u1',
      familyId: 'f1',
    }
    const result = toTagInput(rawTag)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result).not.toHaveProperty('familyId')
    expect(result.id).toBe('tag-1')
    expect(result.name).toBe('Dairy')
    expect(result.typeId).toBe('type-1')
  })

  it('toTagInput preserves parentId when present', () => {
    // Given a tag with a parentId (nested tag)
    const rawTag = {
      __typename: 'Tag',
      id: 'tag-child',
      name: 'Whole Milk',
      typeId: 'type-1',
      parentId: 'tag-parent',
      userId: 'u1',
    }

    // When mapped to TagInput
    const result = toTagInput(rawTag)

    // Then parentId is included in the output
    expect(result.parentId).toBe('tag-parent')
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
  })

  it('toTagInput sets parentId to undefined when absent (backwards compatible)', () => {
    // Given a tag without parentId (old export format)
    const rawTag = {
      id: 'tag-1',
      name: 'Dairy',
      typeId: 'type-1',
    }

    // When mapped to TagInput
    const result = toTagInput(rawTag)

    // Then parentId is undefined — no error
    expect(result.parentId).toBeUndefined()
  })

  it('toTagTypeInput strips server-only fields', () => {
    const rawTagType = {
      __typename: 'TagType',
      id: 'type-1',
      name: 'Category',
      color: 'blue',
      userId: 'u1',
    }
    const result = toTagTypeInput(rawTagType)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result.id).toBe('type-1')
    expect(result.color).toBe('blue')
  })

  it('toVendorInput strips server-only fields', () => {
    const rawVendor = {
      __typename: 'Vendor',
      id: 'vendor-1',
      name: 'Costco',
      userId: 'u1',
      familyId: 'f1',
    }
    const result = toVendorInput(rawVendor)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result).not.toHaveProperty('familyId')
    expect(result.id).toBe('vendor-1')
    expect(result.name).toBe('Costco')
    // No links in the row: no key, so an upsert keeps the stored list
    expect(Object.keys(result)).not.toContain('links')
  })

  it("user can restore a cloud backup that keeps a vendor's links, without __typename", () => {
    const result = toVendorInput({
      __typename: 'Vendor',
      id: 'vendor-1',
      name: 'Costco',
      links: [
        {
          __typename: 'Link',
          url: 'https://www.costco.com.tw/',
          kind: 'website',
        },
        { __typename: 'Link', url: 'http://old.example.com/', kind: 'website' },
      ],
    })
    // The http:// link is dropped; the server would drop it too
    expect(result.links).toEqual([
      { url: 'https://www.costco.com.tw/', kind: 'website' },
    ])
  })

  it('toRecipeInput strips server-only fields', () => {
    const rawRecipe = {
      __typename: 'Recipe',
      id: 'recipe-1',
      name: 'Smoothie',
      items: [],
      lastCookedAt: null,
      userId: 'u1',
    }
    const result = toRecipeInput(rawRecipe)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result.id).toBe('recipe-1')
    expect(result.name).toBe('Smoothie')
  })

  it('toInventoryLogInput strips server-only fields and converts Date occurredAt', () => {
    const date = new Date('2026-02-10T08:00:00.000Z')
    const rawLog = {
      __typename: 'InventoryLog',
      id: 'log-1',
      itemId: 'item-1',
      delta: 1,
      quantity: 2,
      occurredAt: date,
      note: null,
      userId: 'u1',
    }
    const result = toInventoryLogInput(rawLog)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result.occurredAt).toBe('2026-02-10T08:00:00.000Z')
  })

  it('toInventoryLogInput keeps locationId, logKey and logParams', () => {
    // Given a log that names its location and carries a translated message.
    // All three fields were dropped by this mapper before cloud locations
    // PR 4b, so a restored backup put every log in the default location with
    // no message at all.
    const rawLog = {
      __typename: 'InventoryLog',
      id: 'log-1',
      itemId: 'item-1',
      locationId: 'loc-office',
      delta: -1,
      quantity: 2,
      occurredAt: '2026-02-10T08:00:00.000Z',
      note: null,
      logKey: 'log.cooked',
      logParams: { recipe: 'Smoothie' },
      userId: 'u1',
    }

    // When mapped to InventoryLogInput
    const result = toInventoryLogInput(rawLog)

    // Then the location and the message both survive
    expect(result.locationId).toBe('loc-office')
    expect(result.logKey).toBe('log.cooked')
    expect(result.logParams).toEqual({ recipe: 'Smoothie' })
    expect(result).not.toHaveProperty('userId')
  })

  it('toLocationInput drops isDefault', () => {
    // Given a location row out of an OLDER cloud export, which recorded
    // isDefault (GetLocations selected it until households task 3.12) — but LocationInput has no such field, and
    // sending it would fail GraphQL validation
    const rawLocation = {
      __typename: 'Location',
      id: 'loc-office',
      name: 'Office',
      order: 1,
      isDefault: true,
      userId: 'u1',
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
    }

    // When mapped to LocationInput
    const result = toLocationInput(rawLocation)

    // Then the key is ABSENT, not `false` — the server accepts no such field
    expect(result).not.toHaveProperty('isDefault')
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')

    // And everything LocationInput does accept is present
    expect(result).toEqual({
      id: 'loc-office',
      name: 'Office',
      order: 1,
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
    })
  })

  it('toLocationInput converts Date timestamps out of a local backup', () => {
    // Given a Dexie location row, whose timestamps are Date objects
    const result = toLocationInput({
      id: 'local',
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: new Date('2026-02-01T00:00:00.000Z'),
      updatedAt: new Date('2026-02-02T00:00:00.000Z'),
    })

    // Then they arrive as ISO strings, which is what LocationInput declares
    expect(result.createdAt).toBe('2026-02-01T00:00:00.000Z')
    expect(result.updatedAt).toBe('2026-02-02T00:00:00.000Z')
  })

  it('toItemStockInput keeps locationId and accepts a null dueDate', () => {
    // Given a stock row with no expiration date. Apollo sends `null`, Dexie
    // sends `undefined`, and `dueDate` is the one optional field on
    // ItemStockImportInput — so both have to become "no due date"
    const rawStock = {
      __typename: 'ItemStock',
      id: 'stock-office',
      itemId: 'item-1',
      locationId: 'loc-office',
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 2,
      unpackedQuantity: 0,
      dueDate: null,
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
    }

    // When mapped to ItemStockImportInput
    const result = toItemStockInput(rawStock)

    // Then the location is kept — it is what makes the row per-location
    expect(result.locationId).toBe('loc-office')
    expect(result.dueDate).toBeUndefined()
    expect(result).not.toHaveProperty('__typename')
    expect(result.packedQuantity).toBe(2)
  })

  it('toItemStockInput converts a Date dueDate and drops local-only columns', () => {
    // Given a Dexie stock row: Date timestamps, plus the unit and packaging
    // columns the cloud keeps on Item instead of ItemStock
    const result = toItemStockInput({
      id: 'stock-home',
      itemId: 'item-1',
      locationId: 'local',
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 3,
      unpackedQuantity: 0,
      dueDate: new Date('2026-03-01T00:00:00.000Z'),
      createdAt: new Date('2026-02-01T00:00:00.000Z'),
      updatedAt: new Date('2026-02-02T00:00:00.000Z'),
      targetUnit: 'package',
      packageUnit: 'bottle',
      consumeAmount: 1,
    })

    // Then the dates are ISO and the local-only columns are gone
    expect(result.dueDate).toBe('2026-03-01T00:00:00.000Z')
    expect(result.createdAt).toBe('2026-02-01T00:00:00.000Z')
    expect(result).not.toHaveProperty('targetUnit')
    expect(result).not.toHaveProperty('packageUnit')
    expect(result).not.toHaveProperty('consumeAmount')
  })

  it('toShoppingCartInput keeps only id + lastPurchasedAt, dropping legacy fields', () => {
    const date = new Date('2026-03-01T10:00:00.000Z')
    const rawCart = {
      __typename: 'Cart',
      id: 'cart-1',
      // Legacy fields from old backups — must be dropped (no longer on the schema)
      status: 'active',
      createdAt: date,
      completedAt: null,
      lastPurchasedAt: date,
      userId: 'u1',
      familyId: 'f1',
    }
    const result = toShoppingCartInput(rawCart)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result).not.toHaveProperty('familyId')
    expect(result).not.toHaveProperty('status')
    expect(result).not.toHaveProperty('createdAt')
    expect(result).not.toHaveProperty('completedAt')
    expect(result.id).toBe('cart-1')
    // lastPurchasedAt (the only optional permanent-cart field) is converted to ISO
    expect(result.lastPurchasedAt).toBe('2026-03-01T10:00:00.000Z')
  })

  it('toShoppingCartInput normalizes an epoch-millis lastPurchasedAt to ISO', () => {
    // Given a cart out of a backup exported while the cloud shipped
    // `lastPurchasedAt` as epoch millis (no `Cart` type resolver on the server)
    const rawCart = { id: 'cart-1', lastPurchasedAt: '1787827334343' }

    // When mapping it back to ShoppingCartInput for bulkUpsertShoppingCarts
    const result = toShoppingCartInput(rawCart)

    // Then it is ISO 8601, not the digit-string — the server does
    // `new Date(lastPurchasedAt)` on it, which would otherwise be an Invalid
    // Date and fail the Prisma write
    expect(result.lastPurchasedAt).toBe(new Date(1787827334343).toISOString())
  })

  it('toShoppingCartInput drops an unparseable lastPurchasedAt', () => {
    const result = toShoppingCartInput({
      id: 'cart-1',
      lastPurchasedAt: 'nope',
    })
    expect(result).not.toHaveProperty('lastPurchasedAt')
  })

  it('toCartItemInput strips server-only fields', () => {
    const rawCartItem = {
      __typename: 'CartItem',
      id: 'ci-1',
      cartId: 'cart-1',
      itemId: 'item-1',
      quantity: 3,
      userId: 'u1',
    }
    const result = toCartItemInput(rawCartItem)
    expect(result).not.toHaveProperty('__typename')
    expect(result).not.toHaveProperty('userId')
    expect(result.id).toBe('ci-1')
    expect(result.cartId).toBe('cart-1')
    expect(result.itemId).toBe('item-1')
    expect(result.quantity).toBe(3)
  })
})

describe('toItemInput — null normalization', () => {
  it('toItemInput normalizes vendorIds null to undefined', () => {
    // Given a raw item record where vendorIds is null (as stored in a backup JSON)
    const rawItem = {
      id: 'item-1',
      name: 'Apple',
      tagIds: [],
      vendorIds: null,
      targetUnit: 'package',
      targetQuantity: 1,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }

    // When mapped to ItemInput
    const result = toItemInput(rawItem as unknown as Record<string, unknown>)

    // Then vendorIds is undefined (not null), safe for Dexie and downstream filters
    expect(result.vendorIds).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// toShelfInput — filterConfig __typename stripping and timestamp fallback
// ---------------------------------------------------------------------------

describe('toShelfInput', () => {
  it('keeps a Consumable rule and drops a value that is not a rule', () => {
    // Given two shelves: one with a rule, one with a hand-edited bad value
    const shelf = (consumable: unknown) =>
      ({
        id: 'shelf-1',
        name: 'Cups and plates',
        type: 'filter',
        order: 1,
        filterConfig: { tagIds: ['t1'], consumable },
        itemIds: [],
        createdAt: '2026-04-21T00:00:00.000Z',
        updatedAt: '2026-04-21T00:00:00.000Z',
      }) as Record<string, unknown>

    // When mapped to ShelfInput
    const kept = toShelfInput(shelf('notConsumable')).filterConfig
    const dropped = toShelfInput(shelf('bogus')).filterConfig

    // Then the rule is kept, and the bad value is read as no rule
    expect(kept?.consumable).toBe('notConsumable')
    expect(dropped?.consumable).toBeUndefined()
    expect(dropped?.tagIds).toEqual(['t1'])
  })

  it('strips __typename from filterConfig', () => {
    // Given a shelf with a filterConfig that has __typename (as added by Apollo)
    const input = {
      id: 'shelf-1',
      name: 'Proteins',
      type: 'filter',
      order: 1,
      filterConfig: {
        __typename: 'FilterConfig',
        tagIds: ['t1'],
        vendorIds: null,
        recipeIds: null,
      },
      itemIds: [],
      createdAt: '2026-04-21T00:00:00.000Z',
      updatedAt: '2026-04-21T00:00:00.000Z',
    }

    // When mapped to ShelfInput
    const result = toShelfInput(input as unknown as Record<string, unknown>)

    // Then __typename is not present in filterConfig
    expect(
      (result.filterConfig as Record<string, unknown>)?.__typename,
    ).toBeUndefined()
    // And valid filterConfig fields are preserved
    expect((result.filterConfig as Record<string, unknown>)?.tagIds).toEqual([
      't1',
    ])
  })

  it('falls back to current ISO date when createdAt is missing', () => {
    // Given a shelf from an old backup without createdAt or updatedAt
    const input = {
      id: 'shelf-1',
      name: 'Manual',
      type: 'selection',
      order: 2,
      itemIds: [],
      filterConfig: null,
      // no createdAt or updatedAt
    }

    // When mapped to ShelfInput
    const result = toShelfInput(input as unknown as Record<string, unknown>)

    // Then createdAt and updatedAt are non-empty ISO strings
    expect(result.createdAt).toBeTruthy()
    expect(result.updatedAt).toBeTruthy()
    expect(() => new Date(result.createdAt)).not.toThrow()
    expect(() => new Date(result.updatedAt)).not.toThrow()
  })
})

// ---------------------------------------------------------------------------
// importCloudData — locations and stock upload in dependency order
// (cloud locations PR 4b task 4)
//
// EVERY TEST HERE ASSERTS THE SEQUENCE, NOT JUST THAT BOTH HAPPENED. A wrong
// upload order produces no error at all:
//
//   - a cart uploaded before its location exists is refused with
//     `Forbidden` by `resolveCartLocations` (until households H4 task E.3
//     it was written to the account's first location, silently);
//   - stock uploaded before its item or location exists is refused with
//     `Forbidden`, and on the `clear` strategy that lands after
//     `clearAllData` has already emptied the account.
//
// "Both were called" passes against both of those, so it proves nothing.
// ---------------------------------------------------------------------------

describe('importCloudData — locations and stock upload in dependency order', () => {
  // The GraphQL operation name of a document, e.g. 'BulkCreateLocations'.
  // Comparing names rather than document objects keeps the failure message
  // readable: a wrong order prints two lists of names.
  // The destination household's one location. Since households task 3.12 it
  // carries no `isDefault`: the first location is the destination "default".
  // The remap maps the PAYLOAD's default onto this id and leaves every other id alone, so a
  // fixture needs at least one non-default location to tell the two rules
  // apart. This one seeds THREE.
  const CLOUD_DEFAULT_ID = 'cloud_default'

  function makeRecordingClient() {
    const mutate = vi.fn().mockResolvedValue({})
    const query = vi
      .fn()
      .mockImplementation(({ query: doc }: { query: unknown }) => {
        if (opNameOf(doc) === 'GetLocations') {
          return Promise.resolve({
            data: {
              locations: [
                {
                  id: CLOUD_DEFAULT_ID,
                  name: 'My Home',
                  order: 0,
                  createdAt: '2026-01-01T00:00:00.000Z',
                  updatedAt: '2026-01-01T00:00:00.000Z',
                },
              ],
            },
          })
        }
        return Promise.resolve({
          data: {
            items: [],
            tags: [],
            tagTypes: [],
            vendors: [],
            recipes: [],
            inventoryLogs: [],
            shoppingCarts: [],
            allCartItems: [],
            importCheck: CLEAN_IMPORT_CHECK,
            shelves: [],
          },
        })
      })
    return { mutate, query, resetStore: vi.fn().mockResolvedValue(undefined) }
  }

  function mutationOrder(client: { mutate: ReturnType<typeof vi.fn> }) {
    return client.mutate.mock.calls.map((call) =>
      opNameOf(rowAt(call).mutation),
    )
  }

  function variablesOf(
    client: { mutate: ReturnType<typeof vi.fn> },
    operation: string,
  ) {
    const call = client.mutate.mock.calls.find(
      (c) => opNameOf(rowAt(c).mutation) === operation,
    )
    return call?.[0].variables as Record<string, unknown> | undefined
  }

  function makeStock(
    id: string,
    itemId: string,
    locationId: string,
    packedQuantity: number,
  ) {
    return {
      id,
      itemId,
      locationId,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity,
      unpackedQuantity: 0,
      createdAt: new Date('2026-05-01T00:00:00.000Z'),
      updatedAt: new Date('2026-05-01T00:00:00.000Z'),
    }
  }

  // One row in EVERY array, so every entity's mutation fires and the full
  // sequence can be asserted. Three locations, two of them non-default, and
  // three stock rows with three different quantities — so "each row keeps its
  // own locationId" and "every row got the default" give different answers.
  function fullPayload(): ExportPayload {
    return emptyPayload({
      tagTypes: [makeTagType('type-1', 'Category')],
      tags: [makeTag('tag-1', 'Dairy')],
      vendors: [makeVendor('vendor_1', 'Corner Shop')],
      locations: [
        {
          // The local default location: its id is the one the new id rule
          // moves (households H4 decision T16).
          id: DEFAULT_LOCATION_ID,
          name: 'Home',
          order: 0,
          isDefault: true,
          createdAt: new Date('2026-05-01T00:00:00.000Z'),
          updatedAt: new Date('2026-05-01T00:00:00.000Z'),
        },
        {
          id: 'loc_garage',
          name: 'Garage',
          order: 1,
          isDefault: false,
          createdAt: new Date('2026-05-01T00:00:00.000Z'),
          updatedAt: new Date('2026-05-01T00:00:00.000Z'),
        },
        {
          id: 'loc_office',
          name: 'Office',
          order: 2,
          isDefault: false,
          createdAt: new Date('2026-05-01T00:00:00.000Z'),
          updatedAt: new Date('2026-05-01T00:00:00.000Z'),
        },
      ],
      items: [makeItem('item_1', 'Milk'), makeItem('item_2', 'Rice')],
      itemStocks: [
        makeStock('stock_home', 'item_1', DEFAULT_LOCATION_ID, 1),
        makeStock('stock_garage', 'item_1', 'loc_garage', 7),
        makeStock('stock_office', 'item_2', 'loc_office', 3),
      ],
      recipes: [makeRecipe('recipe-1', 'Porridge')],
      inventoryLogs: [makeInventoryLog('log-1')],
      shoppingCarts: [makeShoppingCart('loc_garage:vendor_1')],
      cartItems: [makeCartItem('ci-1', 'loc_garage:vendor_1', 'item_1')],
      shelves: [
        {
          id: 'shelf-1',
          name: 'Fridge',
          type: 'selection',
          order: 0,
          itemIds: ['item_1'],
          filterConfig: null,
          createdAt: new Date('2026-05-01T00:00:00.000Z'),
          updatedAt: new Date('2026-05-01T00:00:00.000Z'),
        },
      ],
    })
  }

  it('user signing in has every location uploaded before any item or cart', async () => {
    // Given a payload with three locations, two items, stock and a cart
    const client = makeRecordingClient()

    // When the whole payload is uploaded
    await importCloudData(fullPayload(), 'clear', client as never)

    // Then the exact sequence of mutations is the dependency order
    expect(mutationOrder(client)).toEqual([
      'ClearAllData',
      'BulkCreateTagTypes',
      'BulkCreateTags',
      'BulkCreateVendors',
      'BulkCreateLocations',
      'BulkCreateItems',
      'BulkCreateItemStocks',
      'BulkCreateRecipes',
      'BulkCreateInventoryLogs',
      'BulkCreateShoppingCarts',
      'BulkCreateCartItems',
      'BulkCreateShelves',
      // The activity row for the finished import (households H6, O33-A)
      'RecordImport',
    ])

    // And, said as the three constraints that matter, so a failure names which
    // one broke
    const order = mutationOrder(client)
    expect(order.indexOf('BulkCreateLocations')).toBeLessThan(
      order.indexOf('BulkCreateItems'),
    )
    expect(order.indexOf('BulkCreateLocations')).toBeLessThan(
      order.indexOf('BulkCreateShoppingCarts'),
    )
    expect(order.indexOf('BulkCreateLocations')).toBeLessThan(
      order.indexOf('BulkCreateInventoryLogs'),
    )
  })

  it('user signing in has stock uploaded after the items and locations it points at', async () => {
    // Given the same payload
    const client = makeRecordingClient()

    // When it is uploaded
    await importCloudData(fullPayload(), 'clear', client as never)

    // Then stock comes after BOTH of its parents — it is a child of each, and
    // the server refuses an unknown one with `Forbidden`
    const order = mutationOrder(client)
    expect(order.indexOf('BulkCreateItemStocks')).toBeGreaterThan(
      order.indexOf('BulkCreateItems'),
    )
    expect(order.indexOf('BulkCreateItemStocks')).toBeGreaterThan(
      order.indexOf('BulkCreateLocations'),
    )
  })

  it('user signing in keeps every location id except the payload default', async () => {
    // Given a payload whose local default is `'local'` and whose other two
    // locations are `loc_garage` and `loc_office`
    const client = makeRecordingClient()

    // When it is uploaded to an account whose default is `cloud_default`
    await importCloudData(fullPayload(), 'clear', client as never)

    // Then all three locations are uploaded in one batch: the file's local
    // default lands on the new "Home" the clear made (decision O2), the other
    // two keep their own ids
    const uploaded = variablesOf(client, 'BulkCreateLocations')
      ?.locations as Array<{ id: string; name: string }>
    expect(uploaded.map((l) => l.id)).toEqual([
      CLOUD_DEFAULT_ID,
      'loc_garage',
      'loc_office',
    ])
    expect(uploaded.map((l) => l.name)).toEqual(['Home', 'Garage', 'Office'])
    // And `isDefault` is never sent — `LocationInput` has no such field, so
    // GraphQL validation would refuse the whole batch
    expect(uploaded.every((l) => !('isDefault' in l))).toBe(true)
  })

  it('user signing in keeps each stock row at its own location', async () => {
    // Given three stock rows at three different locations, with three
    // different quantities
    const client = makeRecordingClient()

    // When the payload is uploaded
    await importCloudData(fullPayload(), 'clear', client as never)

    // Then each row carries its OWN locationId, not one shared location
    const uploaded = variablesOf(client, 'BulkCreateItemStocks')
      ?.itemStocks as Array<{
      id: string
      itemId: string
      locationId: string
      packedQuantity: number
    }>
    expect(uploaded.map((s) => [s.id, s.locationId, s.packedQuantity])).toEqual(
      [
        // the file's local default, placed on the new "Home" after the clear
        ['stock_home', CLOUD_DEFAULT_ID, 1],
        ['stock_garage', 'loc_garage', 7],
        ['stock_office', 'loc_office', 3],
      ],
    )
    // And the three locations really are three, not one repeated
    expect(new Set(uploaded.map((s) => s.locationId)).size).toBe(3)
  })

  it('user replacing cloud data creates the locations first and upserts the stock last', async () => {
    // Given an account that already holds `item_1` under the same id
    const client = makeRecordingClient()
    client.query.mockImplementation(({ query: doc }: { query: unknown }) => {
      if (opNameOf(doc) === 'GetLocations') {
        return Promise.resolve({
          data: {
            locations: [
              {
                id: CLOUD_DEFAULT_ID,
                name: 'My Home',
                order: 0,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
          },
        })
      }
      return Promise.resolve({
        data: {
          items: [{ id: 'item_1', name: 'Milk' }],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      })
    })

    // When the payload is imported with the replace strategy
    await importCloudData(fullPayload(), 'replace', client as never, {
      target: { locationId: CLOUD_DEFAULT_ID },
    })

    // Then locations are CREATED, before the carts that name them, and stock
    // is UPSERTED on the second pass so the payload's quantities win
    const order = mutationOrder(client)
    expect(order).toContain('BulkCreateLocations')
    expect(order).not.toContain('BulkUpsertLocations')
    expect(order).toContain('BulkUpsertItemStocks')
    expect(order).not.toContain('BulkCreateItemStocks')
    expect(order).toContain('BulkUpsertShoppingCarts')
    expect(order).not.toContain('BulkCreateShoppingCarts')
    expect(order.indexOf('BulkCreateLocations')).toBeLessThan(
      order.indexOf('BulkUpsertShoppingCarts'),
    )
    expect(order.indexOf('BulkUpsertItemStocks')).toBeGreaterThan(
      order.indexOf('BulkUpsertItems'),
    )
    // And all three stock rows go up, including the one for the item that
    // already existed
    const upserted = variablesOf(client, 'BulkUpsertItemStocks')
      ?.itemStocks as Array<{ id: string }>
    expect(upserted.map((s) => s.id)).toEqual([
      'stock_home',
      'stock_garage',
      'stock_office',
    ])
  })

  it('user watching the progress bar sees a total that matches what is sent', async () => {
    // Given a payload with one batch for each of the eleven entities
    const client = makeRecordingClient()
    const progress: Array<{ completedBatches: number; totalBatches: number }> =
      []

    // When it is uploaded
    await importCloudData(fullPayload(), 'clear', client as never, {
      onProgress: (p) => progress.push(p),
    })

    // Then `computeTotalBatches` counted exactly the batches the loop sent —
    // the eleven bulk mutations, not counting `ClearAllData` or the activity
    // row `RecordImport` (households H6, O33-A)
    const sentBatches = mutationOrder(client).filter(
      (name) => name !== 'ClearAllData' && name !== 'RecordImport',
    ).length
    expect(sentBatches).toBe(11)
    expect(rowAt(progress).totalBatches).toBe(sentBatches)
    // And the bar reaches the end rather than stopping short or overrunning
    const last = rowAt(progress, progress.length - 1)
    expect(last.completedBatches).toBe(last.totalBatches)
  })

  // Strategy `replace`, not `clear`. This test used `clear` until the E.4
  // review: on `clear` a retry clears again, so skipping the batches already
  // sent lost their rows. Since then a `clear` retry sends everything again
  // ("user retrying a failed clear import gets every row written again").
  it('user retrying a failed import does not re-send the locations and stock already sent', async () => {
    // Given a replace session that already recorded the locations batch (on
    // the create pass) and the stock batch (on the upsert pass)
    const client = makeRecordingClient()
    const payload = fullPayload()
    const session: ImportSession = {
      payload,
      strategy: 'replace',
      completedBatchKeys: new Set([
        'create:locations:0',
        'upsert:itemStocks:0',
      ]),
      target: { locationId: CLOUD_DEFAULT_ID },
    }

    // When the import is retried with that session
    await importCloudData(payload, 'replace', client as never, { session })

    // Then neither is uploaded again
    const order = mutationOrder(client)
    expect(order).not.toContain('BulkCreateLocations')
    expect(order).not.toContain('BulkUpsertItemStocks')
    // And every other entity still is
    expect(order).toContain('BulkCreateItems')
    expect(order).toContain('BulkUpsertShoppingCarts')
  })

  // Bug 2026-10-31 (`docs/global/bugs/2026-10-31-bug-cloud-copy-aborted-on-pantry.md`):
  // on the pantry, the final `resetStore()` rejects with Apollo's own
  // AbortError, because the refetch of a query that was unmounted during the
  // reset is torn down. Every row was already written at that point.
  for (const strategy of ['clear', 'skip', 'replace'] as const) {
    it(`user copying to cloud with ${strategy} is not told it failed when the cache refresh is aborted`, async () => {
      // Given a client whose cache refresh rejects with an AbortError
      const client = makeRecordingClient()
      client.resetStore = vi
        .fn()
        .mockRejectedValue(
          new DOMException('The operation was aborted.', 'AbortError'),
        )

      // When the whole payload is uploaded
      const result = importCloudData(fullPayload(), strategy, client as never, {
        target: { locationId: CLOUD_DEFAULT_ID },
      })

      // Then the copy resolves, with nothing skipped
      await expect(result).resolves.toEqual({
        skipped: { locationNames: [], rowCount: 0 },
      })
      // And the refresh was really attempted, and the rows really sent
      expect(client.resetStore).toHaveBeenCalledTimes(1)
      expect(mutationOrder(client)).toContain('BulkCreateItems')
    })
  }

  // Bug 2026-12-13 (`docs/global/bugs/2026-12-13-bug-clear-import-refetch-forbidden.md`):
  // after a `clear`, the refresh refetches the root layout's `PantryData` for
  // the fresh "Home" that `deleteHomeIfUnused` has just deleted. The server
  // answers that QUERY with FORBIDDEN, and the import card said the FILE was
  // refused, though every row was written.
  for (const strategy of ['clear', 'skip', 'replace'] as const) {
    it(`user importing to cloud with ${strategy} is not told the file was refused when a refetched screen query is FORBIDDEN`, async () => {
      // Given a client whose cache refresh rejects with the server's
      // FORBIDDEN answer to a refetched query
      const client = makeRecordingClient()
      client.resetStore = vi.fn().mockRejectedValue(
        new CombinedGraphQLErrors({
          errors: [
            {
              message: 'Forbidden',
              path: ['itemStocks'],
              extensions: { code: 'FORBIDDEN' },
            },
          ],
        }),
      )

      // When the whole payload is uploaded
      const result = importCloudData(fullPayload(), strategy, client as never, {
        target: { locationId: CLOUD_DEFAULT_ID },
      })

      // Then the import resolves, with nothing skipped
      await expect(result).resolves.toEqual({
        skipped: { locationNames: [], rowCount: 0 },
      })
      // And the refresh was really attempted, after the rows were sent
      expect(client.resetStore).toHaveBeenCalledTimes(1)
      expect(mutationOrder(client)).toContain('BulkCreateItems')
    })
  }

  it('user copying to cloud is still told it failed when the cache refresh fails for another reason', async () => {
    // Given a client whose cache refresh rejects with a network error
    const client = makeRecordingClient()
    client.resetStore = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    // When the whole payload is uploaded
    const result = importCloudData(fullPayload(), 'clear', client as never)

    // Then the copy reports the failure
    await expect(result).rejects.toThrow('Failed to fetch')
  })
})

// ---------------------------------------------------------------------------
// importCloudData — batched cloud import
// ---------------------------------------------------------------------------

describe('importCloudData — batched cloud import', () => {
  function makeMockClient(mutateFn = vi.fn().mockResolvedValue({})) {
    return {
      mutate: mutateFn,
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }
  }

  // Build a payload with enough items to span multiple batches (batch size = 50)
  function makePayloadWithItems(count: number): ExportPayload {
    return emptyPayload({
      items: Array.from({ length: count }, (_, i) =>
        makeItem(`item-${i}`, `Item ${i}`),
      ),
    })
  }

  it('onProgress is called for each batch', async () => {
    // Given a payload with 60 items (2 batches) and a succeeding Apollo client
    const payload = makePayloadWithItems(60)
    const client = makeMockClient()
    const progressCalls: Array<{
      completedBatches: number
      totalBatches: number
    }> = []

    // When importing with skip strategy
    await importCloudData(payload, 'skip', client as never, {
      onProgress: (p) => progressCalls.push(p),
    })

    // Then onProgress is called: once at start (0/2) + once per batch (1/2, 2/2)
    // Total batches = 2 (items only — all other entity arrays are empty → 0 batches each)
    expect(progressCalls[0]).toMatchObject({
      completedBatches: 0,
      totalBatches: 2,
    })
    // Each completed batch increments completedBatches
    const completedValues = progressCalls
      .slice(1)
      .map((p) => p.completedBatches)
    expect(completedValues).toEqual([1, 2])
    const lastCall = rowAt(progressCalls, progressCalls.length - 1)
    expect(lastCall.completedBatches).toBe(lastCall.totalBatches)
  })

  it('skips already-completed batches on retry', async () => {
    // Given a payload with 60 items (2 batches of 50/10)
    const payload = makePayloadWithItems(60)
    const client = makeMockClient()

    // And a session where batch 0 (create:items:0) is already complete.
    // `skip` runs the create pass only, so the key carries the `create` mode.
    const session: ImportSession = {
      payload,
      strategy: 'skip',
      completedBatchKeys: new Set(['create:items:0']),
    }

    // When retrying the import
    await importCloudData(payload, 'skip', client as never, { session })

    // Then Apollo mutate is only called once for items (for batch 1 = the
    // second 10 items). Not for batch 0 which is already done. The other call
    // is the activity row `RecordImport` (households H6, O33-A), which
    // carries `counts`, not rows.
    const mutateCalls = (
      client.mutate as ReturnType<typeof vi.fn>
    ).mock.calls.filter(
      (c) =>
        (c[0] as { variables?: { counts?: unknown } }).variables?.counts ===
        undefined,
    )
    expect(mutateCalls).toHaveLength(1)

    // Verify the single call contains the second batch (10 items)
    const variables = rowAt(rowAt(mutateCalls)).variables as {
      items: unknown[]
    }
    expect(variables.items).toHaveLength(10)
  })

  it('throws with session attached when a batch fails', async () => {
    // Given a payload with 110 items (3 batches: 50, 50, 10)
    const payload = makePayloadWithItems(110)

    // And a client that fails on the second mutate call (batch index 1)
    let callCount = 0
    const mutateFn = vi.fn().mockImplementation(() => {
      callCount++
      if (callCount === 2) {
        return Promise.reject(new Error('Network error'))
      }
      return Promise.resolve({})
    })
    const client = makeMockClient(mutateFn)

    // When importing
    let caughtError: (Error & { session?: ImportSession }) | null = null
    try {
      await importCloudData(payload, 'skip', client as never)
    } catch (err) {
      caughtError = err as Error & { session?: ImportSession }
    }

    // Then an error is thrown with a session attached
    expect(caughtError).not.toBeNull()
    expect(caughtError?.session).toBeDefined()

    // And the session records batch 0 as completed but not batch 1
    const completedKeys = caughtError?.session?.completedBatchKeys
    expect(completedKeys?.has('create:items:0')).toBe(true)
    expect(completedKeys?.has('create:items:1')).toBe(false)
  })

  // Issue #330. The fixture is what makes this test able to fail: ONE item that
  // the destination already holds and ONE it does not, so `partitionPayload`
  // under `replace` gives the `items` entity a batch on BOTH passes. With a
  // fixture where every item collides, `toCreate.items` is empty and the two
  // passes cannot collide at all. None of the other five tests in this block
  // mixes the two.
  it('user replacing cloud data has a conflicting item really overwritten', async () => {
    // Given one item the destination already holds under a different name
    const CONFLICTING_ID = 'item-collides'
    const NEW_ID = 'item-new'
    const payload = emptyPayload({
      items: [
        makeItem(CONFLICTING_ID, 'Backup Name'),
        makeItem(NEW_ID, 'Backup New Item'),
      ],
    })
    const mutate = vi.fn().mockResolvedValue({})
    const client = {
      mutate,
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [{ id: CONFLICTING_ID, name: 'Stale Name' }],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }

    // When the user imports it with the `replace` strategy
    await importCloudData(payload, 'replace', client as never, {})

    // Then the UPSERT mutation was really sent, and it carried the conflicting
    // row.
    //
    // Written as "collect the ids every BulkUpsertItems call carried, then
    // compare the list" on purpose, twice over. Asserting the call COUNT would
    // also pass against an implementation that sent the create batch twice, so
    // the document name is part of the filter. And `find(...)` plus
    // `toBeDefined()` would fail as "expected undefined to be defined" when the
    // bug is back, which says much less than a value difference: this form
    // reports `[] vs ['item-collides']`.
    const idsSentBy = (operation: string) =>
      mutate.mock.calls
        .filter((call) => opNameOf(rowAt(call).mutation) === operation)
        .flatMap((call) =>
          (rowAt(call).variables.items as Array<{ id: string }>).map(
            (i) => i.id,
          ),
        )

    expect(idsSentBy('BulkUpsertItems')).toEqual([CONFLICTING_ID])

    // And the create pass still sent the new row, under its own key
    expect(idsSentBy('BulkCreateItems')).toEqual([NEW_ID])
  })

  it('merges newly created item IDs into a conflicting shelf on skip (cloud)', async () => {
    // Given: cloud has shelf-1 with itemIds: ['item-old']
    const existingShelf = {
      id: 'shelf-1',
      name: 'My Shelf',
      type: 'selection',
      order: 1,
      itemIds: ['item-old'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const client = {
      mutate: vi.fn().mockResolvedValue({}),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [
            {
              id: 'item-old',
              name: 'OldItem',
              tagIds: [],
              targetUnit: 'package',
              targetQuantity: 1,
              refillThreshold: 0,
              packedQuantity: 0,
              unpackedQuantity: 0,
              consumeAmount: 1,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [existingShelf],
        },
      }),
    }

    // And: payload has shelf-1 (conflict) with itemIds: ['item-old', 'item-new'],
    //      and item-new is new (non-conflicting)
    const payload = emptyPayload({
      items: [makeItem('item-new', 'NewItem')],
      shelves: [
        {
          id: 'shelf-1',
          name: 'My Shelf',
          type: 'selection',
          order: 1,
          itemIds: ['item-old', 'item-new'],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    })

    // When importing with skip
    await importCloudData(payload, 'skip', client as never)

    // Then UpdateShelf was called with merged itemIds containing both item-old and item-new
    const mutateCalls = (client.mutate as ReturnType<typeof vi.fn>).mock.calls
    const updateCall = mutateCalls.find(
      (call: Array<{ variables?: { id?: string } }>) =>
        call[0]?.variables?.id === 'shelf-1',
    )
    expect(updateCall).toBeDefined()
    const vars = rowAt(defined(updateCall, 'the UpdateShelf call'))
      .variables as { itemIds: string[] }
    expect(vars.itemIds).toContain('item-old')
    expect(vars.itemIds).toContain('item-new')
  })

  it('merges newly created ingredient items into a conflicting recipe on skip (cloud)', async () => {
    // Given: cloud has recipe-1 with item-old as its only ingredient
    const existingRecipe = {
      id: 'recipe-1',
      name: 'Smoothie',
      items: [{ itemId: 'item-old', defaultAmount: 1 }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const client = {
      mutate: vi.fn().mockResolvedValue({}),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [
            {
              id: 'item-old',
              name: 'OldItem',
              tagIds: [],
              targetUnit: 'package',
              targetQuantity: 1,
              refillThreshold: 0,
              packedQuantity: 0,
              unpackedQuantity: 0,
              consumeAmount: 1,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [existingRecipe],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }

    // And: payload has recipe-1 (conflict) with item-old + item-new as ingredients,
    //      item-new is new (non-conflicting)
    const payload = emptyPayload({
      items: [makeItem('item-new', 'NewItem')],
      recipes: [
        {
          id: 'recipe-1',
          name: 'Smoothie',
          items: [
            { itemId: 'item-old', defaultAmount: 1 },
            { itemId: 'item-new', defaultAmount: 2 },
          ],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-02'),
        },
      ],
    })

    // When importing with skip
    await importCloudData(payload, 'skip', client as never)

    // Then UpdateRecipe was called with merged items containing both item-old and item-new
    const mutateCalls = (client.mutate as ReturnType<typeof vi.fn>).mock.calls
    const updateCall = mutateCalls.find(
      (call: Array<{ variables?: { id?: string } }>) =>
        call[0]?.variables?.id === 'recipe-1',
    )
    expect(updateCall).toBeDefined()
    const vars = rowAt(defined(updateCall, 'the UpdateRecipe call'))
      .variables as { items: Array<{ itemId: string; defaultAmount: number }> }
    expect(vars.items.map((i) => i.itemId)).toContain('item-old')
    expect(vars.items.map((i) => i.itemId)).toContain('item-new')
  })
})

describe('importLocalData — shelf itemIds merge on skip conflict', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  it('user can merge newly created item IDs into a conflicting shelf on skip', async () => {
    // Given: shelf-1 already exists in local DB with item-old in its itemIds
    const existingShelf = {
      id: 'shelf-1',
      name: 'My Shelf',
      type: 'selection' as const,
      order: 1,
      itemIds: ['item-old'],
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    }
    await db.items.add(makeItem('item-old', 'OldItem'))
    await db.shelves.add(existingShelf)

    // And: payload has same shelf-1 (conflict) with item-old + item-new in itemIds,
    //      and item-new is a new item (not in existing DB)
    const payload = emptyPayload({
      items: [makeItem('item-new', 'NewItem')],
      shelves: [
        {
          ...existingShelf,
          itemIds: ['item-old', 'item-new'],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    })

    // When importing with skip strategy
    await importLocalData(payload, 'skip')

    // Then item-new is created
    const items = await db.items.toArray()
    expect(items.map((i) => i.id)).toContain('item-new')

    // And shelf-1 now contains both item-old AND item-new
    const shelf = await db.shelves.get('shelf-1')
    expect(shelf?.itemIds).toContain('item-old')
    expect(shelf?.itemIds).toContain('item-new')
  })

  it('does not modify a conflicting shelf when no newly created items belong to it', async () => {
    // Given: shelf-1 exists with item-old
    const existingShelf = {
      id: 'shelf-1',
      name: 'My Shelf',
      type: 'selection' as const,
      order: 1,
      itemIds: ['item-old'],
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    }
    await db.items.add(makeItem('item-old', 'OldItem'))
    await db.shelves.add(existingShelf)

    // And: payload has same shelf-1 but its itemIds only references item-old (also conflicting)
    const payload = emptyPayload({
      items: [makeItem('item-old', 'OldItem')], // item-old is also conflicting
      shelves: [
        {
          ...existingShelf,
          itemIds: ['item-old'],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })

    // When importing with skip
    await importLocalData(payload, 'skip')

    // Then shelf-1 itemIds is still just item-old (no changes)
    const shelf = await db.shelves.get('shelf-1')
    expect(shelf?.itemIds).toEqual(['item-old'])
  })
})

describe('importLocalData — recipe items merge on skip conflict', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  it('user can merge newly created ingredient items into a conflicting recipe on skip', async () => {
    // Given: recipe-1 exists in local DB with item-old as its only ingredient
    const existingRecipe = {
      id: 'recipe-1',
      name: 'Smoothie',
      items: [{ itemId: 'item-old', defaultAmount: 1 }],
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    }
    await db.items.add(makeItem('item-old', 'OldItem'))
    await db.recipes.add(existingRecipe)

    // And: payload has same recipe-1 (conflict) with item-old + item-new as ingredients,
    //      and item-new is a new item (not in existing DB)
    const payload = emptyPayload({
      items: [makeItem('item-new', 'NewItem')],
      recipes: [
        {
          ...existingRecipe,
          items: [
            { itemId: 'item-old', defaultAmount: 1 },
            { itemId: 'item-new', defaultAmount: 2 },
          ],
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-02'),
        },
      ],
    })

    // When importing with skip strategy
    await importLocalData(payload, 'skip')

    // Then item-new is created
    const items = await db.items.toArray()
    expect(items.map((i) => i.id)).toContain('item-new')

    // And recipe-1 now contains both item-old AND item-new as ingredients
    const recipe = await db.recipes.get('recipe-1')
    const ingredientIds = recipe?.items.map((ri) => ri.itemId) ?? []
    expect(ingredientIds).toContain('item-old')
    expect(ingredientIds).toContain('item-new')
  })

  it('does not modify a conflicting recipe when no newly created items are ingredients', async () => {
    // Given: recipe-1 exists with item-old as ingredient
    const existingRecipe = {
      id: 'recipe-1',
      name: 'Smoothie',
      items: [{ itemId: 'item-old', defaultAmount: 1 }],
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    }
    await db.items.add(makeItem('item-old', 'OldItem'))
    await db.recipes.add(existingRecipe)

    // And: payload has same recipe-1 whose items only reference item-old (also conflicting)
    const payload = emptyPayload({
      items: [makeItem('item-old', 'OldItem')],
      recipes: [
        {
          ...existingRecipe,
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
    })

    // When importing with skip
    await importLocalData(payload, 'skip')

    // Then recipe-1 items is still just item-old (no changes)
    const recipe = await db.recipes.get('recipe-1')
    expect(recipe?.items).toHaveLength(1)
    expect(recipe?.items[0]?.itemId).toBe('item-old')
  })
})

// ---------------------------------------------------------------------------
// Local → cloud migration (v15 split). Cloud has no per-location ItemStock, so
// the migration flattens the ACTIVE location's stock back onto each item.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// THE REMAP RULE — cloud locations PR 4 design §1, built by PR 4b task 3.
//
//   Preserve payload location ids verbatim, except the payload's default,
//   which maps onto the destination's default.
//
// This block replaces two describes that PR 4b deleted:
//
//   - `importCloudData — local → cloud stock flattening (v15 split)`, 7 its,
//     which pinned the OPPOSITE behaviour: one location's stock inlined onto
//     the item, every other location's carts and logs thrown away, cart ids
//     stripped of their prefix;
//   - `resolveFlattenLocationId — cloud file import cannot silently zero
//     stock`, 7 its, which pinned WHICH location to collapse onto. There is no
//     such choice any more, so the function and its tests went together.
//
// Three of those 14 covered a rule 4b keeps, in inverted form, and they are
// re-asserted below: every location's logs travel, a legacy payload is not
// rewritten, and a backup whose locations are all unknown here is neither
// refused nor collapsed.
// ---------------------------------------------------------------------------

describe('buildLocationRemap / applyLocationRemap — the remap rule', () => {
  // THREE locations: the payload's default plus TWO others. Two is the
  // minimum that can catch "map every location onto the destination default"
  // — with one non-default location that mutation is indistinguishable from
  // the correct rule, because a single id mapped to a single id looks right
  // either way.
  const PAYLOAD_LOCATIONS = [
    { id: 'local', name: 'My Home', order: 0, isDefault: true },
    { id: 'loc_garage', name: 'my Garage', order: 1, isDefault: false },
    { id: 'loc_office', name: 'Office', order: 2, isDefault: false },
  ]

  function stockAt(id: string, locationId: string) {
    return {
      id,
      itemId: 'item-1',
      locationId,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 3,
      unpackedQuantity: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  function remapped(
    payload: ExportPayload,
    destinationDefaultId: string | null,
  ) {
    return applyLocationRemap(
      payload,
      buildLocationRemap(payload, destinationDefaultId),
    )
  }

  it('maps the payload default onto the destination default and nothing else', () => {
    // Given a payload with one default location and two others
    const payload = emptyPayload({ locations: PAYLOAD_LOCATIONS })

    // When the remap is built against a destination whose default is a cuid
    const remap = buildLocationRemap(payload, 'cloud_default')

    // Then it holds exactly one entry — identity is expressed by ABSENCE
    expect([...remap.entries()]).toEqual([['local', 'cloud_default']])
  })

  it('a three-location payload still has three locations after the remap', () => {
    // Given the same payload
    const payload = emptyPayload({
      locations: PAYLOAD_LOCATIONS,
      itemStocks: [
        stockAt('s-home', 'local'),
        stockAt('s-garage', 'loc_garage'),
        stockAt('s-office', 'loc_office'),
      ],
    })

    // When it is remapped
    const result = remapped(payload, 'cloud_default')

    // Then only the default's id changed — the other two are verbatim
    expect(
      (result.locations as Array<{ id: string }>).map((l) => l.id),
    ).toEqual(['cloud_default', 'loc_garage', 'loc_office'])

    // And each stock row still names the location it was written for
    expect(
      (result.itemStocks as Array<{ id: string; locationId: string }>).map(
        (s) => [s.id, s.locationId],
      ),
    ).toEqual([
      ['s-home', 'cloud_default'],
      ['s-garage', 'loc_garage'],
      ['s-office', 'loc_office'],
    ])
  })

  it('nothing is remapped when the destination has no default', () => {
    // Given a payload with a default, and a destination that reports none
    const payload = emptyPayload({ locations: PAYLOAD_LOCATIONS })

    // Then the map is empty and every id is kept
    expect(buildLocationRemap(payload, null).size).toBe(0)
  })

  it('nothing is remapped when both defaults already share an id', () => {
    // Given a cloud → same-cloud restore: the payload default IS the
    // destination default
    const payload = emptyPayload({
      locations: [
        { id: 'cloud_default', name: 'Home', order: 0, isDefault: true },
      ],
    })

    // Then there is no non-identity entry to make
    expect(buildLocationRemap(payload, 'cloud_default').size).toBe(0)
  })

  it('nothing is remapped when the payload default is already a destination location', () => {
    // Given a backup whose default is Home, restored into a household that
    // still has Home but whose FIRST location is now Attic
    const payload = emptyPayload({
      locations: [
        { id: 'cloud_home', name: 'Home', order: 0 },
        { id: 'cloud_garage', name: 'Garage', order: 1 },
      ],
    })

    // When the remap is built with every destination id
    const remap = buildLocationRemap(
      payload,
      'cloud_attic',
      new Set(['cloud_attic', 'cloud_home', 'cloud_garage']),
    )

    // Then Home stays Home
    expect(remap.size).toBe(0)
  })

  it('a pre-v18 backup with no isDefault key treats the local id as its default', () => {
    // Given a backup written before Dexie v18 added `Location.isDefault`
    const payload = emptyPayload({
      locations: [
        { id: 'local', name: 'My Home', order: 0 },
        { id: 'loc_garage', name: 'my Garage', order: 1 },
      ],
    })

    // Then `DEFAULT_LOCATION_ID` is the default, because in local mode it
    // always was
    expect([...buildLocationRemap(payload, 'cloud_default').entries()]).toEqual(
      [['local', 'cloud_default']],
    )
  })

  it('user restoring a cloud backup with no default location has its first location used as the default', () => {
    // Given a cloud backup made since households task 3.12: no row carries an
    // `isDefault` key, and no row is the local sentinel. The rows are NOT in
    // `order` in the array, so "lowest order" and "first in the array" differ.
    const payload = emptyPayload({
      locations: [
        { id: 'cloud_garage', name: 'Garage', order: 1 },
        { id: 'cloud_home', name: 'Home', order: 0 },
        { id: 'cloud_office', name: 'Office', order: 2 },
      ],
    })

    // When the remap is built against this device's default
    const remap = buildLocationRemap(payload, DEFAULT_LOCATION_ID)

    // Then the location with the lowest `order` lands on the default, and
    // nothing else moves
    expect([...remap.entries()]).toEqual([['cloud_home', DEFAULT_LOCATION_ID]])
  })

  it('a backup whose rows carry isDefault but none is true has no default', () => {
    // Given a hand-edited file: every row has the key, none is `true`
    const payload = emptyPayload({
      locations: [
        { id: 'loc_garage', name: 'Garage', order: 0, isDefault: false },
        { id: 'loc_office', name: 'Office', order: 1, isDefault: false },
      ],
    })

    // Then nothing is remapped. Guessing would rename a location the user did
    // not choose.
    expect(buildLocationRemap(payload, 'cloud_default').size).toBe(0)
  })

  it('a payload with no locations array names no default', () => {
    // Given a pre-v15 file: no `locations` key at all
    const payload = legacyPayload()

    // Then nothing can be remapped, and nothing needs to be
    expect(buildLocationRemap(payload, 'cloud_default').size).toBe(0)
  })

  it('a cart id whose vendor id contains a colon survives the remap', () => {
    // Given a vendor id with a ':' in it — `bulkCreateVendors` stores
    // `VendorInput.id` verbatim with no format check, so this is reachable
    const payload = emptyPayload({
      locations: PAYLOAD_LOCATIONS,
      shoppingCarts: [
        { id: 'local:ven:dor_1' },
        { id: 'loc_garage:ven:dor_1' },
      ],
      cartItems: [
        makeCartItem('ci-1', 'local:ven:dor_1', 'item-1'),
        makeCartItem('ci-2', 'loc_garage:ven:dor_1', 'item-1'),
      ],
    })

    // When remapped
    const result = remapped(payload, 'cloud_default')

    // Then only the LOCATION half moved; the vendor id kept both its parts
    expect(
      (result.shoppingCarts as Array<{ id: string }>).map((c) => c.id),
    ).toEqual(['cloud_default:ven:dor_1', 'loc_garage:ven:dor_1'])
    expect(
      (result.cartItems as Array<{ cartId: string }>).map((ci) => ci.cartId),
    ).toEqual(['cloud_default:ven:dor_1', 'loc_garage:ven:dor_1'])
  })

  it('a bare cart id with no colon is left alone', () => {
    // Given a pre-PR-3b cart id that names no location
    const payload = emptyPayload({
      locations: PAYLOAD_LOCATIONS,
      shoppingCarts: [{ id: 'no-vendor' }],
      cartItems: [makeCartItem('ci-1', 'no-vendor', 'item-1')],
    })

    // Then it is not turned into `cloud_default:no-vendor` — no location
    // matches the whole id, so the remap has nothing to say about it
    const result = remapped(payload, 'cloud_default')
    expect(rowAt(result.shoppingCarts as Array<{ id: string }>).id).toBe(
      'no-vendor',
    )
    expect(rowAt(result.cartItems as Array<{ cartId: string }>).cartId).toBe(
      'no-vendor',
    )
  })

  it('a log keeps its own location, and a log with none stays without one', () => {
    // Given three logs: one at the default, one elsewhere, one pre-Location
    const payload = emptyPayload({
      locations: PAYLOAD_LOCATIONS,
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: 'local' },
        { ...makeInventoryLog('log-garage'), locationId: 'loc_garage' },
        makeInventoryLog('log-legacy'),
      ],
    })

    // When remapped
    const result = remapped(payload, 'cloud_default')

    // Then only the default's log moved, and the un-scoped one gained no id
    expect(
      (result.inventoryLogs as Array<{ id: string; locationId?: string }>).map(
        (l) => [l.id, l.locationId],
      ),
    ).toEqual([
      ['log-home', 'cloud_default'],
      ['log-garage', 'loc_garage'],
      ['log-legacy', undefined],
    ])
  })
})

// Since households H4 task E.4 the cloud side uses the NEW id rule
// (decision T16): keep every id, except the local default location `'local'`,
// which goes to the location the user picked (`target`). PR 4b's remap onto
// the household's first location is gone from this side.
describe('importCloudData — every location travels to cloud (PR 4b task 3, new id rule since H4 E.4)', () => {
  const EMPTY_EXISTING = {
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    allCartItems: [],
    importCheck: CLEAN_IMPORT_CHECK,
    shelves: [],
  }

  function makeCloudClient(destinationLocations: unknown[] = []) {
    return {
      mutate: vi.fn().mockResolvedValue({}),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: { ...EMPTY_EXISTING, locations: destinationLocations },
      }),
    }
  }

  /** The rows sent under one variable name, across every mutation Apollo saw. */
  function sentOf(
    client: { mutate: ReturnType<typeof vi.fn> },
    key: string,
  ): Record<string, unknown>[] {
    const call = client.mutate.mock.calls.find(
      (c) => (c[0]?.variables as Record<string, unknown>)?.[key] !== undefined,
    )
    if (!call) return []
    const variables = rowAt(call).variables as Record<
      string,
      Record<string, unknown>[]
    >
    return defined(variables[key], `the \`${key}\` batch`)
  }

  const DESTINATION = [{ id: 'cloud_default', name: 'Home', order: 0 }]

  const PAYLOAD_LOCATIONS = [
    { id: 'local', name: 'My Home', order: 0, isDefault: true },
    { id: 'loc_garage', name: 'my Garage', order: 1, isDefault: false },
  ]

  it('user copying a pantry to cloud sends the default location’s carts under the location they picked', async () => {
    // Given one cart at the payload's default and one at the Garage
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: PAYLOAD_LOCATIONS,
      shoppingCarts: [{ id: 'local:vendor_1' }, { id: 'loc_garage:no-vendor' }],
      cartItems: [
        makeCartItem('ci-1', 'local:vendor_1', 'item-1'),
        makeCartItem('ci-2', 'loc_garage:no-vendor', 'item-1'),
      ],
    })
    const client = makeCloudClient(DESTINATION)

    // When the pantry is copied up into the location they picked
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_default' },
    })

    // Then the default's cart arrives under the picked location's id, and
    // the Garage's cart is untouched
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_default:vendor_1',
      'loc_garage:no-vendor',
    ])
    expect(sentOf(client, 'cartItems').map((c) => c.cartId)).toEqual([
      'cloud_default:vendor_1',
      'loc_garage:no-vendor',
    ])
  })

  it('user copying a pantry to cloud lands the default location on the location they picked, not the first one', async () => {
    // Given a household with TWO locations. The server returns them by
    // `order`, so the first row is the household's first location. Before
    // households H4 task E.4 the default always went there.
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: PAYLOAD_LOCATIONS,
      shoppingCarts: [{ id: 'local:vendor_1' }],
      cartItems: [makeCartItem('ci-1', 'local:vendor_1', 'item-1')],
    })
    const client = makeCloudClient([
      { id: 'cloud_first', name: 'Home', order: 0 },
      { id: 'cloud_second', name: 'Cabin', order: 1 },
    ])

    // When the pantry is copied up and the user picked the SECOND location
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_second' },
    })

    // Then the payload's default lands on the second location, not the first
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_second:vendor_1',
    ])
    expect(sentOf(client, 'locations').map((l) => l.id)).toEqual([
      'cloud_second',
      'loc_garage',
    ])
  })

  // Households task 3.12 review, finding 1. The destination "default" is now
  // the FIRST location by `order`, which can be a location the backup does
  // not contain. Two payload shapes reach the same remap, so both are run: a
  // backup made since task 3.12 (no `isDefault` key, so its default is the
  // lowest `order`) and an older one with `isDefault: true` on Home.
  it.each([
    [
      'a backup with no isDefault key',
      [
        { id: 'cloud_home', name: 'Home', order: 0 },
        { id: 'cloud_garage', name: 'Garage', order: 1 },
      ],
    ],
    [
      'an older backup with isDefault on Home',
      [
        { id: 'cloud_home', name: 'Home', order: 0, isDefault: true },
        { id: 'cloud_garage', name: 'Garage', order: 1, isDefault: false },
      ],
    ],
  ])('user restoring %s into the same household keeps Home’s data on Home after a new location moved to the top', async (_label, locations) => {
    // Given a backup of Home (order 0) and Garage, with stock, a cart and a
    // log at each
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations,
      itemStocks: [
        {
          id: 's-home',
          itemId: 'item-1',
          locationId: 'cloud_home',
          targetQuantity: 4,
          refillThreshold: 1,
          packedQuantity: 3,
          unpackedQuantity: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      shoppingCarts: [
        { id: 'cloud_home:vendor_1' },
        { id: 'cloud_garage:vendor_1' },
      ],
      cartItems: [makeCartItem('ci-1', 'cloud_home:vendor_1', 'item-1')],
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: 'cloud_home' },
      ],
    })
    // And the same household today: Attic was added later and dragged to the
    // top, so it is the first location the server returns
    const client = makeCloudClient([
      { id: 'cloud_attic', name: 'Attic', order: 0 },
      { id: 'cloud_home', name: 'Home', order: 1 },
      { id: 'cloud_garage', name: 'Garage', order: 2 },
    ])

    // When the backup is restored without clearing
    await importCloudData(payload, 'replace', client as never)

    // Then every Home row still names Home, and nothing names Attic
    expect(sentOf(client, 'locations').map((l) => [l.id, l.name])).toEqual([
      ['cloud_home', 'Home'],
      ['cloud_garage', 'Garage'],
    ])
    expect(sentOf(client, 'itemStocks').map((s) => s.locationId)).toEqual([
      'cloud_home',
    ])
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_home:vendor_1',
      'cloud_garage:vendor_1',
    ])
    expect(sentOf(client, 'cartItems').map((c) => c.cartId)).toEqual([
      'cloud_home:vendor_1',
    ])
    expect(sentOf(client, 'logs').map((l) => l.locationId)).toEqual([
      'cloud_home',
    ])
  })

  // Replaces the deleted `inventory logs from other locations are not sent`.
  // That test pinned the filter 4b removes; this one pins its absence.
  it('user copying a pantry to cloud keeps the logs of every location, and a log with no location goes where they picked', async () => {
    // Given logs recorded at two locations plus one pre-Location log
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: PAYLOAD_LOCATIONS,
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: 'local' },
        { ...makeInventoryLog('log-garage'), locationId: 'loc_garage' },
        makeInventoryLog('log-legacy'),
      ],
    })
    const client = makeCloudClient(DESTINATION)

    // When the pantry is copied up into the location they picked
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_default' },
    })

    // Then all three travel, each naming the location it belongs to. The
    // log with no location gets the picked one: the server refuses a log
    // with none (IMPORT_NEEDS_LOCATION, households H4 task E.3).
    expect(sentOf(client, 'logs').map((l) => [l.id, l.locationId])).toEqual([
      ['log-home', 'cloud_default'],
      ['log-garage', 'loc_garage'],
      ['log-legacy', 'cloud_default'],
    ])
  })

  // THE ORDERING HAZARD. `clearAllData` deletes every Location row and
  // `ensureDefaultLocation` re-creates a default lazily, so the destination's
  // default id BEFORE the clear is not the one that exists after it. PR 4a
  // shipped that bug and it cost a full E2E gate run to find.
  it('user clearing cloud before an import maps onto the default that exists after the clear', async () => {
    // Given a destination whose default id changes when the data is cleared
    let cleared = false
    const client = {
      mutate: vi.fn(async (opts: { mutation: unknown }) => {
        if (opts.mutation === ClearAllDataDocument) cleared = true
        return {}
      }),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn(async () => ({
        data: {
          ...EMPTY_EXISTING,
          locations: [
            {
              id: cleared ? 'cloud_default_after' : 'cloud_default_before',
              name: 'Home',
              order: 0,
            },
          ],
        },
      })),
    }
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: PAYLOAD_LOCATIONS,
      shoppingCarts: [{ id: 'local:vendor_1' }],
      cartItems: [makeCartItem('ci-1', 'local:vendor_1', 'item-1')],
    })

    // When the import clears cloud first
    await importCloudData(payload, 'clear', client as never)

    // Then the cart names the default that exists NOW, not the deleted one
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_default_after:vendor_1',
    ])
  })

  // Replaces the deleted `a cloud-shaped payload (no itemStocks) passes
  // through untouched`. The old test used the absent `itemStocks` key as the
  // signal "already flat"; 4b removed that sniff test. What survives is the
  // outcome: a payload that names no default location gives the REMAP nothing
  // to rewrite.
  //
  // THE PAYLOAD CARRIES AN EMPTY `itemStocks` KEY ON PURPOSE. Task 8 found
  // that a payload with NO such key is pre-v15 and is upgraded before the
  // remap runs — which does prefix its bare cart ids, with the destination's
  // default. That is the fix, not a regression, and it has its own block:
  // `importCloudData — a pre-v15 backup keeps its stock (PR 4b task 8)`. This
  // test's subject is the remap alone, so it keeps the upgrade out of the way.
  it('a payload naming no default location is uploaded unchanged', async () => {
    // Given a payload with no `locations` and bare cart ids
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: [],
      itemStocks: [],
      shoppingCarts: [{ id: 'no-vendor' }],
      cartItems: [makeCartItem('ci-1', 'no-vendor', 'item-1')],
    })
    const client = makeCloudClient(DESTINATION)

    // When it is imported into cloud
    await importCloudData(payload, 'skip', client as never)

    // Then its ids are not rewritten
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual(['no-vendor'])
    expect(sentOf(client, 'cartItems').map((c) => c.cartId)).toEqual([
      'no-vendor',
    ])
  })

  // Replaces the three deleted `resolveFlattenLocationId` refusal tests. They
  // asserted that a backup whose locations are unknown on this device must be
  // REFUSED rather than collapsed onto one of them. 4b needs no such refusal:
  // every location is carried, so there is nothing to lose and nothing to
  // guess.
  it('user restoring a backup from another device keeps all of its locations', async () => {
    // Given a backup whose three location ids exist nowhere on this account
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: [
        { id: 'kitchen-a1b2', name: 'Kitchen', order: 0, isDefault: true },
        { id: 'garage-c3d4', name: 'Garage', order: 1, isDefault: false },
        { id: 'shed-e5f6', name: 'Shed', order: 2, isDefault: false },
      ],
      shoppingCarts: [
        { id: 'kitchen-a1b2:vendor_1' },
        { id: 'garage-c3d4:no-vendor' },
        { id: 'shed-e5f6:no-vendor' },
      ],
      cartItems: [
        makeCartItem('ci-1', 'kitchen-a1b2:vendor_1', 'item-1'),
        makeCartItem('ci-2', 'garage-c3d4:no-vendor', 'item-1'),
        makeCartItem('ci-3', 'shed-e5f6:no-vendor', 'item-1'),
      ],
    })
    const client = makeCloudClient(DESTINATION)

    // When it is imported
    await importCloudData(payload, 'skip', client as never)

    // Then no cart is dropped, and no id is rewritten: the new id rule moves
    // only the local default `'local'`, and an `isDefault` flag on another
    // row is ignored (households H4 decision T16)
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'kitchen-a1b2:vendor_1',
      'garage-c3d4:no-vendor',
      'shed-e5f6:no-vendor',
    ])
    expect(sentOf(client, 'cartItems')).toHaveLength(3)
  })
})

// ---------------------------------------------------------------------------
// TARGET BEHAVIOUR FOR CLOUD LOCATIONS PR 4b. THIS BLOCK IS RED UNTIL TASK 3.
//
// Plan: docs/features/locations/2026-10-03-cloud-locations-plan-pr4b.md —
// task 1 part 1 writes these tests, task 3 deletes the code that makes them
// fail. A red result here is the CORRECT state of the tree until then.
//
// WHAT IS BEING PINNED
//
// A cart id carries its location. Local ids are
// `${locationId}:${vendorId | 'no-vendor'}` (db/operations.ts:720), and cloud
// ids have had the SAME shape since cloud-locations PR 3b
// (`cartIdFor` in packages/types/src/cartId.ts). So the id must travel to cloud unchanged.
//
// `flattenPayloadForCloud` (importData.ts) still does two things to it, both
// written before PR 3b and both wrong now:
//
//   1. it SLICES the location prefix off, so `loc_garage:no-vendor` is
//      uploaded as the bare `no-vendor`;
//   2. it DROPS every cart belonging to any other location.
//
// Why (1) is a cross-account hazard, read from the code:
//
//   - `Cart.id` is a GLOBAL primary key with no `userId` in it
//     (apps/server/prisma/schema.prisma), so the first account to import a
//     bare `no-vendor` holds that id for everybody;
//   - `bulkCreateShoppingCarts` (import.resolver.ts:642) looks the id up with
//     an UNSCOPED `findUnique({ where: { id } })` and `continue`s when it is
//     taken, so the second account gets no cart row of its own;
//   - `bulkCreateCartItems` (import.resolver.ts:669) resolves `cartId` with
//     the same unscoped `findUnique`, so the second account's cart items are
//     created pointing at the FIRST account's cart row.
//
// DO NOT make these tests pass by restoring the strip. The strip is the bug,
// not the cure — its own comment ("would collide with it on the un-prefixed
// cloud id") describes the world before PR 3b.
//
// The server-side half of the hazard — a bare id shared across two accounts —
// is characterised in `e2e/tests/cart-id-cross-user-leak.spec.ts`. That spec
// is GREEN today and stays green after this PR, so it is a negative control,
// not the proof. These two tests are the proof.
// ---------------------------------------------------------------------------

describe('importCloudData — a cart id keeps its location prefix (PR 4b task 3)', () => {
  function makeCloudClient() {
    return {
      mutate: vi.fn().mockResolvedValue({}),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }
  }

  /** The rows sent under one variable name, across every mutation Apollo saw. */
  function sentOf(
    client: { mutate: ReturnType<typeof vi.fn> },
    key: string,
  ): Record<string, unknown>[] {
    const call = client.mutate.mock.calls.find(
      (c) => (c[0]?.variables as Record<string, unknown>)?.[key] !== undefined,
    )
    if (!call) return []
    const variables = rowAt(call).variables as Record<
      string,
      Record<string, unknown>[]
    >
    return defined(variables[key], `the \`${key}\` batch`)
  }

  // Three locations: the payload's default plus two others. The carts below
  // live at the NON-default ones on purpose. PR 4b's remap rule keeps every
  // payload location id verbatim EXCEPT the payload's default, which maps onto
  // the destination account's own default — so a cart prefixed with the
  // payload default would legitimately change id and could not be asserted
  // verbatim here.
  const LOCATIONS = [
    { id: 'local', name: 'My Home', order: 0, isDefault: true },
    { id: 'loc_garage', name: 'my Garage', order: 1, isDefault: false },
    { id: 'loc_office', name: 'Office', order: 2, isDefault: false },
  ]

  it('user copying a pantry to cloud keeps each cart id prefixed with its location', async () => {
    // Given two carts at the Garage, named by the local composite id shape
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: LOCATIONS,
      itemStocks: [],
      shoppingCarts: [
        makeShoppingCart('loc_garage:no-vendor'),
        makeShoppingCart('loc_garage:vendor_1'),
      ],
      cartItems: [
        makeCartItem('ci-1', 'loc_garage:no-vendor', 'item-1'),
        makeCartItem('ci-2', 'loc_garage:vendor_1', 'item-1'),
      ],
    })
    const client = makeCloudClient()

    // When the cloud upload payload is built
    // NOTE: this call used to pass `{ locationId: 'loc_garage' }` so TODAY's
    // flatten kept these carts instead of dropping them, which made the
    // failure show the STRIP rather than the drop. Task 7 removed that option
    // from `importCloudData`, so the argument is gone. Every assertion below
    // stands unchanged.
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then both ids are still prefixed with the location they belong to
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'loc_garage:no-vendor',
      'loc_garage:vendor_1',
    ])

    // And the cart items still point at those same ids
    expect(
      sentOf(client, 'cartItems').map((c) => ({ id: c.id, cartId: c.cartId })),
    ).toEqual([
      { id: 'ci-1', cartId: 'loc_garage:no-vendor' },
      { id: 'ci-2', cartId: 'loc_garage:vendor_1' },
    ])
  })

  it('user copying a pantry to cloud keeps the carts of every location, not just one', async () => {
    // Given one cart at the Garage and one at the Office
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: LOCATIONS,
      itemStocks: [],
      shoppingCarts: [
        makeShoppingCart('loc_garage:vendor_1'),
        makeShoppingCart('loc_office:no-vendor'),
      ],
      cartItems: [
        makeCartItem('ci-1', 'loc_garage:vendor_1', 'item-1'),
        makeCartItem('ci-2', 'loc_office:no-vendor', 'item-1'),
      ],
    })
    const client = makeCloudClient()

    // When the cloud upload payload is built, with no location named
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then neither location's cart has been thrown away
    expect(
      sentOf(client, 'carts')
        .map((c) => c.id as string)
        .sort(),
    ).toEqual(['loc_garage:vendor_1', 'loc_office:no-vendor'])

    // And both cart items travel with them
    expect(
      sentOf(client, 'cartItems')
        .map((c) => c.cartId as string)
        .sort(),
    ).toEqual(['loc_garage:vendor_1', 'loc_office:no-vendor'])
  })
})

describe('importLocalData — carts are bootstrapped by every strategy', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  it('user importing a cart-less backup with clear still has shopping carts', async () => {
    // Given a backup that carries no carts at all (e.g. exported before any
    // shopping happened) and two locations
    const now = new Date()
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      vendors: [makeVendor('vendor-1', 'Costco')],
      itemStocks: [],
      locations: [
        {
          id: 'local',
          name: 'My Home',
          order: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'office',
          name: 'Office',
          order: 1,
          createdAt: now,
          updatedAt: now,
        },
      ],
      shoppingCarts: [],
      cartItems: [],
    })

    // When restoring it with the destructive 'clear' strategy, which wipes the
    // cart table first
    await importLocalData(payload, 'clear')

    // Then every location still has its no-vendor + per-vendor carts — `getCart`
    // is a pure read, so a cart-less database leaves shopping unusable
    const cartIds = (await db.shoppingCarts.toArray()).map((c) => c.id).sort()
    expect(cartIds).toEqual([
      'local:no-vendor',
      'local:vendor-1',
      'office:no-vendor',
      'office:vendor-1',
    ])
  })

  it('user importing a new vendor with skip gets a usable cart for it', async () => {
    // Given a backup introducing a vendor the payload carries no cart for
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      vendors: [makeVendor('vendor-new', 'Costco')],
      itemStocks: [],
      shoppingCarts: [],
      cartItems: [],
    })

    // When merging it with the non-destructive 'skip' strategy
    await importLocalData(payload, 'skip')

    // Then the new vendor has a cart — without it `/shopping/vendor-new`
    // disables every add-to-cart control with no message
    const cartIds = (await db.shoppingCarts.toArray()).map((c) => c.id)
    expect(cartIds).toContain('local:vendor-new')
  })

  it('user importing a new vendor with replace gets a usable cart for it', async () => {
    // Given the same backup restored over an existing database
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      vendors: [makeVendor('vendor-new', 'Costco')],
      itemStocks: [],
      shoppingCarts: [],
      cartItems: [],
    })

    // When merging it with the 'replace' strategy
    await importLocalData(payload, 'replace')

    // Then the new vendor has a cart
    const cartIds = (await db.shoppingCarts.toArray()).map((c) => c.id)
    expect(cartIds).toContain('local:vendor-new')
  })
})

// ---------------------------------------------------------------------------
// PR 4b task 5 — THE REMAP RULE, cloud -> local direction.
//
//   Preserve payload location ids verbatim, except the payload's default,
//   which maps onto the destination's default.
//
// On this side the destination's default is the constant DEFAULT_LOCATION_ID
// ('local'), because the v18 upgrade fn and `ensureDefaultLocation` between
// them guarantee the local default always has that id.
//
// THE FIXTURE SEEDS THREE LOCATIONS — one default and TWO others — with three
// stock rows carrying three DIFFERENT quantities. With one non-default
// location, "map only the payload's default" and "map every location onto the
// local default" give the same answer, so the tests below could not tell a
// correct implementation from a wrong one.
// ---------------------------------------------------------------------------
describe('importLocalData — a cloud backup keeps every location (PR 4b task 5)', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  const CLOUD_DEFAULT = 'cloud_default_cuid'
  const CLOUD_OFFICE = 'cloud_office_cuid'
  const CLOUD_CABIN = 'cloud_cabin_cuid'

  function makeLocationRow(
    id: string,
    name: string,
    order: number,
    isDefault: boolean,
  ) {
    return {
      id,
      name,
      order,
      isDefault,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  function makeStockRow(
    id: string,
    locationId: string,
    packedQuantity: number,
  ) {
    return {
      id,
      itemId: 'item-1',
      locationId,
      targetUnit: 'package' as const,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity,
      unpackedQuantity: 0,
      consumeAmount: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  // A cloud export as PR 4b task 2 wrote it: real `locations` (with
  // `isDefault` kept in the file, as until households task 3.12), real `itemStocks`, and logs carrying
  // `locationId`. Every location id is a server cuid, so none of them matches
  // DEFAULT_LOCATION_ID.
  function cloudBackup(): ExportPayload {
    return emptyPayload({
      items: [
        {
          id: 'item-1',
          name: 'Milk',
          tagIds: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      locations: [
        makeLocationRow(CLOUD_DEFAULT, 'Cloud Home', 0, true),
        makeLocationRow(CLOUD_OFFICE, 'Office', 1, false),
        makeLocationRow(CLOUD_CABIN, 'Cabin', 2, false),
      ],
      itemStocks: [
        makeStockRow('stock-default', CLOUD_DEFAULT, 1),
        makeStockRow('stock-office', CLOUD_OFFICE, 7),
        makeStockRow('stock-cabin', CLOUD_CABIN, 3),
      ],
      shoppingCarts: [
        { id: `${CLOUD_DEFAULT}:vendor_1` },
        { id: `${CLOUD_OFFICE}:vendor_2` },
        // A BARE cart id, no colon at all. `parseCartId` reads the whole
        // string as the location id, which no location matches, so it must be
        // left exactly as it is — a blind rebuild would turn it into
        // `local:no-vendor` and point it at a cart that is not this one.
        { id: 'no-vendor' },
      ],
      cartItems: [
        makeCartItem('ci-default', `${CLOUD_DEFAULT}:vendor_1`),
        makeCartItem('ci-office', `${CLOUD_OFFICE}:vendor_2`),
        makeCartItem('ci-bare', 'no-vendor'),
      ],
      inventoryLogs: [
        { ...makeInventoryLog('log-at-default'), locationId: CLOUD_DEFAULT },
        { ...makeInventoryLog('log-at-office'), locationId: CLOUD_OFFICE },
        // A pre-Location log carries no `locationId` key at all.
        makeInventoryLog('log-no-location'),
      ],
    })
  }

  it('user restoring a cloud backup gets exactly one default location', async () => {
    // Given a cloud backup whose default location is a server cuid
    const payload = cloudBackup()

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then exactly one row is flagged, and it is the local default.
    //
    // THIS FIRST ASSERTION IS A NEGATIVE CONTROL, not the guard. Measured:
    // with the remap removed it still passes, because the three cloud rows
    // arrive unflagged and `ensureDefaultLocationRow` then adds one flagged
    // 'local' row — exactly one, just the wrong one.
    const locations = await db.locations.toArray()
    expect(locations.filter((l) => l.isDefault).map((l) => l.id)).toEqual([
      DEFAULT_LOCATION_ID,
    ])
    // THE NAME IS THE GUARD. The flagged row must be the backup's own default,
    // carrying its name — not a placeholder 'My Home' that
    // `ensureDefaultLocationRow` created because nothing matched. Without the
    // remap this fails with: expected { id: 'local', name: 'My Home', … } to
    // match object { name: 'Cloud Home' }
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toMatchObject({
      name: 'Cloud Home',
    })
  })

  it('user restoring a cloud backup gets no stray extra location', async () => {
    // Given a cloud backup with three locations
    const payload = cloudBackup()

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then the table holds exactly three rows — the payload's own count.
    // Before the remap, no imported row matched DEFAULT_LOCATION_ID, so
    // `ensureDefaultLocationRow` added a FOURTH, empty "local" default beside
    // the three restored ones.
    expect(await db.locations.count()).toBe(payload.locations?.length)
  })

  it("user restoring a cloud backup keeps its non-default locations' ids", async () => {
    // Given a cloud backup with two non-default locations
    const payload = cloudBackup()

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then only the payload's default moved; both others kept their own id
    expect((await db.locations.toArray()).map((l) => l.id).sort()).toEqual(
      [DEFAULT_LOCATION_ID, CLOUD_CABIN, CLOUD_OFFICE].sort(),
    )
    expect(await db.locations.get(CLOUD_OFFICE)).toMatchObject({
      name: 'Office',
      isDefault: false,
    })
    expect(await db.locations.get(CLOUD_CABIN)).toMatchObject({
      name: 'Cabin',
      isDefault: false,
    })
  })

  it('user restoring a cloud backup keeps each quantity in its own location', async () => {
    // Given a cloud backup with three stock rows, three different quantities
    const payload = cloudBackup()

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then the row at the payload's default followed its location to 'local',
    // and the other two stayed where they were — each with its own quantity
    const byLocation = new Map(
      (await db.itemStocks.toArray()).map((s) => [s.locationId, s]),
    )
    expect(byLocation.get(DEFAULT_LOCATION_ID)?.packedQuantity).toBe(1)
    expect(byLocation.get(CLOUD_OFFICE)?.packedQuantity).toBe(7)
    expect(byLocation.get(CLOUD_CABIN)?.packedQuantity).toBe(3)
    expect(byLocation.has(CLOUD_DEFAULT)).toBe(false)

    // And the pantry at the local default shows that location's quantity
    const stocked = await getStockedItems(DEFAULT_LOCATION_ID)
    expect(stocked).toHaveLength(1)
    expect(rowAt(stocked).packedQuantity).toBe(1)
  })

  it('user restoring a cloud backup keeps a bare cart id unprefixed', async () => {
    // Given a cloud backup with two prefixed cart ids and one bare one
    const payload = cloudBackup()

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then the default's prefix was rewritten, the other prefix was not, and
    // the bare id was left alone. Asserted through `cartItems`, because
    // `bootstrapCartsForAllLocations` adds a sentinel cart per location and
    // would otherwise blur the cart table.
    const cartIdsByItem = new Map(
      (await db.cartItems.toArray()).map((ci) => [ci.id, ci.cartId]),
    )
    expect(cartIdsByItem.get('ci-default')).toBe(
      `${DEFAULT_LOCATION_ID}:vendor_1`,
    )
    expect(cartIdsByItem.get('ci-office')).toBe(`${CLOUD_OFFICE}:vendor_2`)
    expect(cartIdsByItem.get('ci-bare')).toBe('no-vendor')

    const cartIds = (await db.shoppingCarts.toArray()).map((c) => c.id)
    expect(cartIds).toContain(`${DEFAULT_LOCATION_ID}:vendor_1`)
    expect(cartIds).toContain(`${CLOUD_OFFICE}:vendor_2`)
    expect(cartIds).toContain('no-vendor')
    expect(cartIds).not.toContain(`${CLOUD_DEFAULT}:vendor_1`)
  })

  it("user restoring a cloud backup keeps each log's location", async () => {
    // Given a cloud backup with a log at the default, one elsewhere, and one
    // with no location at all
    const payload = cloudBackup()

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then the default's log moved, the other did not, and the log with no
    // location still has none — inventing one would override the fallback
    expect((await db.inventoryLogs.get('log-at-default'))?.locationId).toBe(
      DEFAULT_LOCATION_ID,
    )
    expect((await db.inventoryLogs.get('log-at-office'))?.locationId).toBe(
      CLOUD_OFFICE,
    )
    expect(
      (await db.inventoryLogs.get('log-no-location'))?.locationId,
    ).toBeUndefined()
  })

  it('user merging a cloud backup with skip keeps every location', async () => {
    // Given a database that already holds its own default location
    await ensureDefaultLocationRow()
    const payload = cloudBackup()

    // When the user merges the backup with the 'skip' strategy
    await importLocalData(payload, 'skip')

    // Then the payload's default landed on the existing local row (which keeps
    // its own name, because `skip` only adds what is missing), the two others
    // were added, and nothing extra appeared
    expect((await db.locations.toArray()).map((l) => l.id).sort()).toEqual(
      [DEFAULT_LOCATION_ID, CLOUD_CABIN, CLOUD_OFFICE].sort(),
    )
    expect(
      (await db.locations.toArray())
        .filter((l) => l.isDefault)
        .map((l) => l.id),
    ).toEqual([DEFAULT_LOCATION_ID])
    const byLocation = new Map(
      (await db.itemStocks.toArray()).map((s) => [s.locationId, s]),
    )
    expect(byLocation.get(DEFAULT_LOCATION_ID)?.packedQuantity).toBe(1)
    expect(byLocation.get(CLOUD_OFFICE)?.packedQuantity).toBe(7)
    expect(byLocation.get(CLOUD_CABIN)?.packedQuantity).toBe(3)
  })

  it('user merging a cloud backup with replace keeps every location', async () => {
    // Given a database that already holds its own default location
    await ensureDefaultLocationRow()
    const payload = cloudBackup()

    // When the user merges the backup with the 'replace' strategy
    await importLocalData(payload, 'replace')

    // Then the payload's default overwrote the existing local row, including
    // its name, and the two others were added
    expect((await db.locations.toArray()).map((l) => l.id).sort()).toEqual(
      [DEFAULT_LOCATION_ID, CLOUD_CABIN, CLOUD_OFFICE].sort(),
    )
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toMatchObject({
      name: 'Cloud Home',
      isDefault: true,
    })
    const byLocation = new Map(
      (await db.itemStocks.toArray()).map((s) => [s.locationId, s]),
    )
    expect(byLocation.get(DEFAULT_LOCATION_ID)?.packedQuantity).toBe(1)
    expect(byLocation.get(CLOUD_OFFICE)?.packedQuantity).toBe(7)
    expect(byLocation.get(CLOUD_CABIN)?.packedQuantity).toBe(3)
  })

  // A PRE-v18 backup carries no `isDefault` key on any location. The rule
  // chosen for it: the payload's default is the row whose id is
  // DEFAULT_LOCATION_ID, because a local default has always had that id and is
  // undeletable, so every real pre-v18 local backup contains it. Nothing is
  // guessed from `order` or from position.
  it('user restoring a pre-v18 backup gets exactly one default and no stray row', async () => {
    // Given a pre-v18 backup: three locations, no `isDefault` key anywhere
    const payload = emptyPayload({
      locations: [
        { id: DEFAULT_LOCATION_ID, name: 'My Home', order: 0 },
        { id: 'office', name: 'Office', order: 1 },
        { id: 'cabin', name: 'Cabin', order: 2 },
      ],
    })

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then the remap is an identity (the payload's default is already the
    // local one), exactly one row is flagged, and no fourth row appeared
    expect(await db.locations.count()).toBe(3)
    expect(
      (await db.locations.toArray())
        .filter((l) => l.isDefault)
        .map((l) => l.id),
    ).toEqual([DEFAULT_LOCATION_ID])
  })

  // The collision case, which the remap rule on its own does not cover: the
  // payload names one row as its default while a DIFFERENT row already holds
  // DEFAULT_LOCATION_ID. Remapping would give two rows the same id and the
  // write would keep only one, losing a location. `buildLocationRemap` returns
  // an empty map instead, so every id survives.
  it('user restoring a backup that flags another row loses no location', async () => {
    // Given a hand-edited backup flagging 'office' while 'local' also exists
    const payload = emptyPayload({
      locations: [
        {
          id: DEFAULT_LOCATION_ID,
          name: 'My Home',
          order: 0,
          isDefault: false,
        },
        { id: 'office', name: 'Office', order: 1, isDefault: true },
        { id: 'cabin', name: 'Cabin', order: 2, isDefault: false },
      ],
    })

    // When the user restores it
    await importLocalData(payload, 'clear')

    // Then all three ids survive and the local default is the only flagged row
    expect((await db.locations.toArray()).map((l) => l.id).sort()).toEqual(
      ['cabin', DEFAULT_LOCATION_ID, 'office'].sort(),
    )
    expect(
      (await db.locations.toArray())
        .filter((l) => l.isDefault)
        .map((l) => l.id),
    ).toEqual([DEFAULT_LOCATION_ID])
  })
})

// ---------------------------------------------------------------------------
// importLocalData — `homeLocationId` (households H4 task E.5, decision T18)
//
// The cloud -> local copy puts the cloud ACTIVE location into local "My Home"
// (design, "Copying between local and cloud"). Every other location keeps its
// id. A cloud backup FILE imported in local mode passes no `homeLocationId`
// and keeps the old rule: the file's first location by `order` (decision O4).
//
// The fixture has the active location at order 1, not 0. With the active
// location first, "the active one" and "the first by order" are the same
// location, and a copy that ignored `homeLocationId` would pass.
// ---------------------------------------------------------------------------
describe('importLocalData — homeLocationId puts one location into My Home (H4 task E.5)', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  const HOME = 'cloud_home_cuid'
  const GARAGE = 'cloud_garage_cuid'

  // A cloud export as households task 3.12 writes it: no `isDefault` key on
  // any location row.
  function cloudCopy(): ExportPayload {
    const now = new Date()
    const location = (id: string, name: string, order: number) => ({
      id,
      name,
      order,
      createdAt: now,
      updatedAt: now,
    })
    const stock = (id: string, locationId: string, packedQuantity: number) => ({
      id,
      itemId: 'item-1',
      locationId,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity,
      unpackedQuantity: 0,
      createdAt: now,
      updatedAt: now,
    })
    return emptyPayload({
      items: [
        {
          id: 'item-1',
          name: 'Milk',
          tagIds: [],
          createdAt: now,
          updatedAt: now,
        },
      ],
      locations: [location(HOME, 'Home', 0), location(GARAGE, 'Garage', 1)],
      itemStocks: [
        stock('stock-home', HOME, 1),
        stock('stock-garage', GARAGE, 7),
      ],
      shoppingCarts: [{ id: `${HOME}:vendor_1` }, { id: `${GARAGE}:vendor_1` }],
      cartItems: [
        makeCartItem('ci-home', `${HOME}:vendor_1`),
        makeCartItem('ci-garage', `${GARAGE}:vendor_1`),
      ],
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: HOME },
        { ...makeInventoryLog('log-garage'), locationId: GARAGE },
      ],
    })
  }

  it('user copying cloud data down gets the active location in My Home', async () => {
    // Given a cloud payload with Home (order 0) and Garage (order 1), and
    // Garage is the active cloud location
    // When it is copied into local mode with Garage as the home location
    await importLocalData(cloudCopy(), 'skip', { homeLocationId: GARAGE })

    // Then Garage's rows are on 'local', in all five fields
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toMatchObject({
      name: 'Garage',
      isDefault: true,
    })
    expect((await db.itemStocks.get('stock-garage'))?.locationId).toBe(
      DEFAULT_LOCATION_ID,
    )
    expect((await db.inventoryLogs.get('log-garage'))?.locationId).toBe(
      DEFAULT_LOCATION_ID,
    )
    expect(
      await db.shoppingCarts.get(`${DEFAULT_LOCATION_ID}:vendor_1`),
    ).toBeDefined()
    expect((await db.cartItems.get('ci-garage'))?.cartId).toBe(
      `${DEFAULT_LOCATION_ID}:vendor_1`,
    )
    // And Home keeps its own id, with its own rows
    expect(await db.locations.get(HOME)).toMatchObject({ name: 'Home' })
    expect((await db.itemStocks.get('stock-home'))?.locationId).toBe(HOME)
    expect((await db.inventoryLogs.get('log-home'))?.locationId).toBe(HOME)
    expect((await db.cartItems.get('ci-home'))?.cartId).toBe(`${HOME}:vendor_1`)
    // And there is no third location
    expect((await db.locations.toArray()).map((l) => l.id).sort()).toEqual(
      [DEFAULT_LOCATION_ID, HOME].sort(),
    )
  })

  it('user importing a cloud backup file keeps the first-by-order rule (O4)', async () => {
    // Given the same payload, imported as a file: no home location given
    // When it is imported in local mode
    await importLocalData(cloudCopy(), 'skip')

    // Then the first location by order, Home, goes into My Home
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toMatchObject({
      name: 'Home',
    })
    expect((await db.itemStocks.get('stock-home'))?.locationId).toBe(
      DEFAULT_LOCATION_ID,
    )
    expect((await db.itemStocks.get('stock-garage'))?.locationId).toBe(GARAGE)
  })

  it('user copying with a home location the payload does not hold falls back to the first by order', async () => {
    // Given a home location id that names no location row of the payload
    // (the active location was deleted on another device just before)
    // When it is copied down
    await importLocalData(cloudCopy(), 'skip', { homeLocationId: 'gone' })

    // Then the old rule applies: Home goes into My Home, Garage keeps its id
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toMatchObject({
      name: 'Home',
    })
    expect((await db.itemStocks.get('stock-garage'))?.locationId).toBe(GARAGE)
    expect(await db.locations.count()).toBe(2)
  })
})

// ---------------------------------------------------------------------------
// importCloudData — a PRE-v15 backup reaches cloud with its stock
//
// FOUND BY TASK 8, WHILE THE E2E SPECS WERE FAILING. Both cloud tests in
// `e2e/tests/settings/import-export-cloud.spec.ts` were RED on this branch,
// and this is one of the two causes.
//
// A pre-v15 backup has no `itemStocks` key: every item carries its stock
// inline and every cart id is bare. `importLocalData` has always upgraded such
// a payload; the cloud path never had to, because two now-deleted pieces
// covered for it — `flattenPayloadForCloud` (task 3) passed the inline columns
// straight up, and the server's `mirrorStockToDefaultLocation` (task 6) then
// wrote one `ItemStock` row per imported item.
//
// Measured on this branch before the fix, with exactly the payload below: the
// mutations sent were `["BulkCreateItems", "BulkCreateShoppingCarts"]` and
// nothing else — no `itemStocks` variable anywhere — and the cart id was still
// the bare `vendor_1`.
// ---------------------------------------------------------------------------

describe('importCloudData — a pre-v15 backup keeps its stock (PR 4b task 8)', () => {
  const EMPTY_EXISTING = {
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    allCartItems: [],
    importCheck: CLEAN_IMPORT_CHECK,
    shelves: [],
  }

  const DESTINATION = [{ id: 'cloud_default', name: 'My Home', order: 0 }]

  function makeCloudClient(destinationLocations: unknown[] = DESTINATION) {
    return {
      mutate: vi.fn().mockResolvedValue({}),
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: { ...EMPTY_EXISTING, locations: destinationLocations },
      }),
    }
  }

  /** The rows sent under one variable name, across every mutation Apollo saw. */
  function sentOf(
    client: { mutate: ReturnType<typeof vi.fn> },
    key: string,
  ): Record<string, unknown>[] {
    const call = client.mutate.mock.calls.find(
      (c) => (c[0]?.variables as Record<string, unknown>)?.[key] !== undefined,
    )
    if (!call) return []
    const variables = rowAt(call).variables as Record<
      string,
      Record<string, unknown>[]
    >
    return defined(variables[key], `the \`${key}\` batch`)
  }

  /** A pre-v15 item: stock inline, nothing split out. */
  function legacyItem(id: string, name: string, packed: number) {
    return {
      ...makeItem(id, name),
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: packed,
      unpackedQuantity: 0,
    }
  }

  it('user importing a pre-v15 backup into cloud has each item stocked, not left in the catalog alone', async () => {
    // Given a pre-v15 backup: two items with inline stock, no `itemStocks` key
    const payload = legacyPayload({
      items: [legacyItem('item-1', 'Milk', 3), legacyItem('item-2', 'Eggs', 7)],
    })
    const client = makeCloudClient()

    // When it is imported into cloud mode, into the location the user picked
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_default' },
    })

    // Then one stock row per item reaches the server, at the picked
    // location, carrying the inline quantities
    expect(
      sentOf(client, 'itemStocks').map((s) => ({
        itemId: s.itemId,
        locationId: s.locationId,
        packedQuantity: s.packedQuantity,
      })),
    ).toEqual([
      { itemId: 'item-1', locationId: 'cloud_default', packedQuantity: 3 },
      { itemId: 'item-2', locationId: 'cloud_default', packedQuantity: 7 },
    ])
  })

  it('user importing a pre-v15 backup into cloud gets its bare cart ids prefixed with a location', async () => {
    // Given a pre-v15 backup whose cart ids carry no location prefix
    const payload = legacyPayload({
      items: [legacyItem('item-1', 'Milk', 3)],
      shoppingCarts: [
        makeShoppingCart('vendor_1'),
        makeShoppingCart('no-vendor'),
      ],
      cartItems: [
        makeCartItem('ci-1', 'vendor_1', 'item-1'),
        makeCartItem('ci-2', 'no-vendor', 'item-1'),
      ],
    })
    const client = makeCloudClient()

    // When it is imported into cloud mode, into the location the user picked
    await importCloudData(payload, 'skip', client as never, {
      target: { locationId: 'cloud_default' },
    })

    // Then every cart id names the picked location. A bare id
    // is the ownership leak of issue #327: `Cart.id` is a global primary key,
    // so two accounts cannot both hold `no-vendor`.
    expect(sentOf(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_default:vendor_1',
      'cloud_default:no-vendor',
    ])
    expect(sentOf(client, 'cartItems').map((c) => c.cartId)).toEqual([
      'cloud_default:vendor_1',
      'cloud_default:no-vendor',
    ])
  })

  it('user importing a post-v15 backup into cloud has nothing synthesised for a catalog-only item', async () => {
    // Given a payload that DOES carry `itemStocks`, with one item stocked and
    // one deliberately catalog-only. The catalog-only item still carries the
    // legacy stock columns as 0 — which is what a cloud export writes — so a
    // blanket upgrade would read it as unsplit and stock it.
    const payload = emptyPayload({
      items: [legacyItem('item-1', 'Milk', 3), legacyItem('item-2', 'Eggs', 0)],
      locations: [
        { id: 'cloud_default', name: 'My Home', order: 0, isDefault: true },
      ],
      itemStocks: [
        {
          id: 'stock-1',
          itemId: 'item-1',
          locationId: 'cloud_default',
          targetQuantity: 4,
          refillThreshold: 1,
          packedQuantity: 3,
          unpackedQuantity: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    })
    const client = makeCloudClient()

    // When it is imported into cloud mode
    await importCloudData(payload, 'skip', client as never)

    // Then only the row the payload listed is sent — `item-2` stays unstocked
    expect(sentOf(client, 'itemStocks').map((s) => s.itemId)).toEqual([
      'item-1',
    ])
  })

  it('user watching the progress bar of a pre-v15 cloud import sees a total that includes the synthesised stock', async () => {
    // Given a pre-v15 backup with two items and no `itemStocks` key, cleared
    // first — the strategy whose batch total is computed before the payload is
    // prepared
    const payload = legacyPayload({
      items: [legacyItem('item-1', 'Milk', 3), legacyItem('item-2', 'Eggs', 7)],
    })
    const client = makeCloudClient()
    const totals: number[] = []

    // When it is imported
    await importCloudData(payload, 'clear', client as never, {
      onProgress: (p) => totals.push(p.totalBatches),
    })

    // Then the total the bar settles on counts the stock batch the upgrade
    // created. Reporting the raw payload's total instead would leave the bar
    // one batch short of its own progress.
    // (`RecordImport`, the activity row of households H6, carries `counts`,
    // not rows, so it is not a batch.)
    const sentEntities = client.mutate.mock.calls.filter(
      (c) =>
        c[0]?.variables !== undefined &&
        (c[0].variables as { counts?: unknown }).counts === undefined,
    ).length
    // `Array.prototype.at` is ES2022 and this project's `lib` is ES2020.
    expect(rowAt(totals, totals.length - 1)).toBe(sentEntities)
  })
})

// `isForbiddenImportError` is the ONE place the client decides that a failed
// import was a cross-account refusal. Three callers read it: `ImportCard` and
// the two paths in `usePostLoginMigration`.
//
// The middle test is the one that matters. The server's message for this is the
// bare word `Forbidden`, so a string match passes it too — and a string match
// breaks the day the copy changes, and mislabels any other error whose message
// happens to read `Forbidden`.
describe('isForbiddenImportError', () => {
  it('user sees a FORBIDDEN refusal recognised by its extension code', () => {
    // Given the error Apollo builds from a server `FORBIDDEN` response
    const err = new CombinedGraphQLErrors({
      errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
    })

    // When the import error is classified
    // Then it is a cross-account refusal
    expect(isForbiddenImportError(err)).toBe(true)
  })

  it('a plain Error saying Forbidden is not a FORBIDDEN import error', () => {
    // Given an ordinary Error whose message happens to read `Forbidden`
    const err = new Error('Forbidden')

    // When it is classified
    // Then it is NOT a refusal — the code is read, never the message
    expect(isForbiddenImportError(err)).toBe(false)
  })

  it('a BAD_USER_INPUT error is not a FORBIDDEN import error', () => {
    // Given a GraphQL error carrying a different extension code
    const err = new CombinedGraphQLErrors({
      errors: [
        { message: 'Bad input', extensions: { code: 'BAD_USER_INPUT' } },
      ],
    })

    // When it is classified
    // Then it is NOT a refusal
    expect(isForbiddenImportError(err)).toBe(false)
  })
})

// Households H3b task B.8: one row per `(cartId, itemId)` in local mode, and
// decision P3's add / set rule on both import paths.
//
// Every fixture puts a cart row in the database BEFORE the import, at the pair
// the payload names. With an empty destination "add", "set" and "skip" leave
// the same database behind, so a test could not tell them apart.
describe('importLocalData — one row per item per cart (H3b task B.8)', () => {
  const CART = 'local:vendor-1'
  const OTHER_CART = 'local:vendor-2'
  const HOME = { id: 'local', name: 'My Home', order: 0, isDefault: true }

  function cartPayload(cartItems: unknown[]): ExportPayload {
    return emptyPayload({ locations: [HOME], cartItems })
  }

  function row(id: string, cartId: string, itemId: string, quantity: number) {
    return { id, cartId, itemId, quantity }
  }

  async function cartRows() {
    return (await db.cartItems.toArray())
      .map(({ id, cartId, itemId, quantity }) => ({
        id,
        cartId,
        itemId,
        quantity,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : 1))
  }

  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  it('user restoring a backup with duplicate cart rows (clear) gets one row per item, summed', async () => {
    // Given a backup holding a pair, a group of three, and the same item in
    // another cart. The lowest id of each group is never written first.
    const payload = cartPayload([
      row('ci-b', CART, 'milk', 2),
      row('ci-a', CART, 'milk', 3),
      row('ci-e3', CART, 'eggs', 1),
      row('ci-e1', CART, 'eggs', 4),
      row('ci-e2', CART, 'eggs', 10),
      row('ci-o', OTHER_CART, 'milk', 7),
    ])

    // When the user imports it with `clear`
    await importLocalData(payload, 'clear')

    // Then each pair has one row: its lowest id, holding the sum
    expect(await cartRows()).toEqual([
      row('ci-a', CART, 'milk', 5),
      row('ci-e1', CART, 'eggs', 15),
      row('ci-o', OTHER_CART, 'milk', 7),
    ])
  })

  it('user importing new cart rows (skip) for an item already in the cart gets the amounts added', async () => {
    // Given milk already in the cart, 4 of it
    await db.cartItems.add(row('ci-stored', CART, 'milk', 4))
    // And a backup with two NEW rows for milk in that cart, 2 and 3
    const payload = cartPayload([
      row('ci-n2', CART, 'milk', 2),
      row('ci-n1', CART, 'milk', 3),
    ])

    // When the user imports it with `skip`
    await importLocalData(payload, 'skip')

    // Then the stored row holds 4 + 2 + 3, and no second row exists
    expect(await cartRows()).toEqual([row('ci-stored', CART, 'milk', 9)])
  })

  it('user re-importing an old backup (skip) does not add a pair again when one of its ids is stored', async () => {
    // Given the merged row of an earlier import: ci-a, 5
    await db.cartItems.add(row('ci-a', CART, 'milk', 5))
    // And the same old backup, which still holds the pair under two ids
    const payload = cartPayload([
      row('ci-a', CART, 'milk', 3),
      row('ci-b', CART, 'milk', 2),
      // And a pair not yet in the database, which IS imported
      row('ci-c', CART, 'eggs', 1),
    ])

    // When the user imports it with `skip` again
    await importLocalData(payload, 'skip')

    // Then the milk pair is skipped as a whole (not 5 + 2), and eggs lands
    expect(await cartRows()).toEqual([
      row('ci-a', CART, 'milk', 5),
      row('ci-c', CART, 'eggs', 1),
    ])
  })

  it('user replacing cart data sets the amount of an item already in the cart', async () => {
    // Given milk already in the cart, 4 of it
    await db.cartItems.add(row('ci-stored', CART, 'milk', 4))
    // And a backup with two NEW rows for milk in that cart, 2 and 3
    const payload = cartPayload([
      row('ci-n2', CART, 'milk', 2),
      row('ci-n1', CART, 'milk', 3),
    ])

    // When the user imports it with `replace`
    await importLocalData(payload, 'replace')

    // Then the stored row holds the backup's 5, not 4 + 5
    expect(await cartRows()).toEqual([row('ci-stored', CART, 'milk', 5)])
  })

  it('user replacing cart data never moves a stored row to another item', async () => {
    // Given ci-x stored as eggs, 1
    await db.cartItems.add(row('ci-x', CART, 'eggs', 1))
    // And a backup that names ci-x as milk, 6
    const payload = cartPayload([row('ci-x', CART, 'milk', 6)])

    // When the user imports it with `replace`
    await importLocalData(payload, 'replace')

    // Then ci-x is still eggs, 1
    expect(await db.cartItems.get('ci-x')).toEqual(row('ci-x', CART, 'eggs', 1))
    // And milk got its own row with the backup's amount, under a new id
    // (ci-x is taken)
    const milk = (await db.cartItems.toArray()).filter(
      (ci) => ci.itemId === 'milk',
    )
    expect(milk).toHaveLength(1)
    expect(rowAt(milk).quantity).toBe(6)
    expect(rowAt(milk).cartId).toBe(CART)
    expect(rowAt(milk).id).not.toBe('ci-x')
  })
})

describe('partitionPayload — cart items by pair (H3b task B.8)', () => {
  const CART = 'local:vendor-1'
  const existing = emptyExisting({
    cartItems: [{ id: 'ci-known', cartId: CART, itemId: 'milk', quantity: 4 }],
  })
  const payload = emptyPayload({
    cartItems: [
      // The stored id, and a second id of the same pair from an old backup
      { id: 'ci-known', cartId: CART, itemId: 'milk', quantity: 3 },
      { id: 'ci-same-pair', cartId: CART, itemId: 'milk', quantity: 2 },
      // A new id for another pair
      { id: 'ci-new', cartId: CART, itemId: 'eggs', quantity: 1 },
    ],
  })
  const idsOf = (rows: unknown[]) =>
    (rows as Array<{ id: string }>).map((r) => r.id)

  it('user replacing cloud cart data has every cart item sent to the upsert pass', () => {
    // Given one cart item id the cloud holds and two it does not
    // When partitioning for `replace`
    const { toCreate, toUpsert } = partitionPayload(
      payload,
      detectConflicts(payload, existing, 'en'),
      'replace',
    )

    // Then none goes to the create pass, where `bulkCreateCartItems` would
    // ADD a new id's amount to its pair's cloud row instead of setting it
    expect(idsOf(toCreate.cartItems)).toEqual([])
    expect(idsOf(toUpsert.cartItems)).toEqual([
      'ci-known',
      'ci-same-pair',
      'ci-new',
    ])
  })

  it('user skipping conflicts in cloud drops the whole pair of a known cart item id', () => {
    // Given the same payload
    // When partitioning for `skip`
    const { toCreate } = partitionPayload(
      payload,
      detectConflicts(payload, existing, 'en'),
      'skip',
    )

    // Then the milk pair is dropped as a whole, so the server cannot add
    // ci-same-pair's 2 to the stored row a second time. Eggs goes up.
    expect(idsOf(toCreate.cartItems)).toEqual(['ci-new'])
  })
})

describe('importCloudData — replace sets cart items (H3b task B.8)', () => {
  it('user replacing cloud data sends a new cart item id to BulkUpsertCartItems, not BulkCreateCartItems', async () => {
    // Given a cloud account holding a milk row in the cart
    const CART = 'cloud_home:vendor_1'
    const mutate = vi.fn().mockResolvedValue({})
    const client = {
      mutate,
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [
            { id: 'ci-cloud', cartId: CART, itemId: 'milk', quantity: 4 },
          ],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }
    // And a backup with a NEW id for that same pair
    const payload = emptyPayload({
      cartItems: [
        { id: 'ci-backup', cartId: CART, itemId: 'milk', quantity: 2 },
      ],
    })

    // When the user imports it with `replace`
    await importCloudData(payload, 'replace', client as never, {})

    // Then the row is sent to the mutation that SETS the pair's amount
    const idsSentBy = (operation: string) =>
      mutate.mock.calls
        .filter((call) => opNameOf(rowAt(call).mutation) === operation)
        .flatMap((call) =>
          (rowAt(call).variables.cartItems as Array<{ id: string }>).map(
            (ci) => ci.id,
          ),
        )
    expect(idsSentBy('BulkUpsertCartItems')).toEqual(['ci-backup'])
    expect(idsSentBy('BulkCreateCartItems')).toEqual([])
  })
})

describe('importCloudData — one cart pair never spans two batches (H3b task B.9)', () => {
  it('user replacing cloud data with an old backup sends both rows of one pair in the same batch', async () => {
    // Given an empty cloud account
    const CART = 'cloud_home:vendor_1'
    const mutate = vi.fn().mockResolvedValue({})
    const client = {
      mutate,
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: [],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }
    // And an old backup with 49 single rows, then TWO rows for milk at
    // positions 50 and 51. A plain split by 50 puts them in two batches, and
    // `bulkUpsertCartItems` SETS a pair's amount, so the second batch would
    // set milk to 2 and lose the 3.
    const fillers = Array.from({ length: 49 }, (_, i) => ({
      id: `ci-${String(i).padStart(2, '0')}`,
      cartId: CART,
      itemId: `item-${i}`,
      quantity: 1,
    }))
    const payload = emptyPayload({
      cartItems: [
        ...fillers,
        { id: 'ci-milk-a', cartId: CART, itemId: 'milk', quantity: 3 },
        { id: 'ci-milk-b', cartId: CART, itemId: 'milk', quantity: 2 },
      ],
    })

    // When the user imports it with `replace`
    await importCloudData(payload, 'replace', client as never, {})

    // Then every row was sent once, in BulkUpsertCartItems batches
    const batches = mutate.mock.calls
      .filter(
        (call) => opNameOf(rowAt(call).mutation) === 'BulkUpsertCartItems',
      )
      .map(
        (call) =>
          rowAt(call).variables.cartItems as Array<{
            id: string
            itemId: string
          }>,
      )
    expect(batches.flat()).toHaveLength(51)
    // And both milk rows are in ONE batch, where the server sums them
    const milkBatches = batches.filter((b) =>
      b.some((ci) => ci.itemId === 'milk'),
    )
    expect(milkBatches).toHaveLength(1)
    expect(
      rowAt(milkBatches)
        .filter((ci) => ci.itemId === 'milk')
        .map((ci) => ci.id),
    ).toEqual(['ci-milk-a', 'ci-milk-b'])
  })
})

// ─── checkImportIds (households H4 task E.2) ────────────────────────────────
//
// The web half of the `importCheck` query. It sends the file's ids in calls of
// at most 1000 ids and joins the answers. `importCloudData` calls it before
// its first write since task E.4 (see the blocks after this one).
describe('checkImportIds', () => {
  type CheckIds = Record<string, string[] | undefined>
  type Rows = {
    inventoryLogs: string[]
    itemStocks: string[]
    carts: string[]
    cartItems: string[]
  }
  type Answer = {
    anotherHousehold: boolean
    blockedLocationIds: string[]
    renameBlockedLocationIds: string[]
    missingLocationIds: string[]
    missingItemIds: string[]
    blockedRows: Rows
  }

  function answerWith(
    changes: Partial<Omit<Answer, 'blockedRows'>> & {
      blockedRows?: Partial<Rows>
    } = {},
  ): Answer {
    const { blockedRows, ...rest } = changes
    return {
      anotherHousehold: false,
      blockedLocationIds: [],
      renameBlockedLocationIds: [],
      missingLocationIds: [],
      missingItemIds: [],
      ...rest,
      blockedRows: {
        inventoryLogs: [],
        itemStocks: [],
        carts: [],
        cartItems: [],
        ...blockedRows,
      },
    }
  }

  // A client whose `importCheck` answers with `answerFor(ids)`, and that
  // records the variables of every call.
  function makeCheckClient(
    answerFor: (ids: CheckIds) => Answer = () => answerWith(),
  ) {
    const query = vi.fn(
      ({
        variables,
      }: {
        query: unknown
        variables: { ids: CheckIds; forClear?: boolean }
      }) =>
        Promise.resolve({ data: { importCheck: answerFor(variables.ids) } }),
    )
    return { query }
  }

  function sentIds(client: ReturnType<typeof makeCheckClient>) {
    return client.query.mock.calls.map((call) => rowAt(call).variables.ids)
  }

  it('sends every id of the file, by model, and keeps rows apart from references', async () => {
    // Given a file with one row of each model, and one location row (loc-1).
    // A stock row points at loc-2 and at an item the file does not hold, a
    // log at loc-3, a cart id at loc-4. Another stock row, a log and a cart
    // point at loc-1 and item-1, which ARE rows of the file.
    const payload = emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      tags: [{ id: 'tag-1' }],
      tagTypes: [{ id: 'type-1' }],
      vendors: [{ id: 'vendor-1' }],
      recipes: [{ id: 'recipe-1' }],
      shelves: [{ id: 'shelf-1' }],
      locations: [{ id: 'loc-1' }],
      itemStocks: [
        { id: 'stock-1', itemId: 'item-1', locationId: 'loc-1' },
        { id: 'stock-2', itemId: 'item-gone', locationId: 'loc-2' },
      ],
      inventoryLogs: [
        { id: 'log-1', itemId: 'item-1', locationId: 'loc-3' },
        { id: 'log-2', itemId: 'item-x', locationId: 'loc-1' },
      ],
      shoppingCarts: [{ id: 'loc-1:vendor-1' }, { id: 'loc-4:vendor-1' }],
      cartItems: [{ id: 'ci-1', cartId: 'loc-9:vendor-1', itemId: 'item-y' }],
    })
    const client = makeCheckClient()

    // When the ids are checked
    await checkImportIds(client as never, payload, { forClear: true })

    // Then one call carries every id. The references are only the ones the
    // file holds no row for, each once. A log's or cart item's item, and a
    // cart item's cart, are not sent.
    expect(client.query).toHaveBeenCalledTimes(1)
    const call = rowAt(client.query.mock.calls)
    expect(opNameOf(rowAt(call).query)).toBe('ImportCheck')
    expect(rowAt(call).variables).toEqual({
      forClear: true,
      ids: {
        items: ['item-1'],
        tags: ['tag-1'],
        tagTypes: ['type-1'],
        vendors: ['vendor-1'],
        recipes: ['recipe-1'],
        shelves: ['shelf-1'],
        locations: ['loc-1'],
        locationRefs: ['loc-2', 'loc-3', 'loc-4'],
        itemRefs: ['item-gone'],
        itemStocks: ['stock-1', 'stock-2'],
        inventoryLogs: ['log-1', 'log-2'],
        carts: ['loc-1:vendor-1', 'loc-4:vendor-1'],
        cartItems: ['ci-1'],
      },
    })
  })

  it('does not send a location row as a reference when the row and the reference go in different calls', async () => {
    // Given 1200 items, so the location row goes in the second call, and a
    // stock row and a log at that location
    const items = Array.from({ length: 1200 }, (_, i) =>
      makeItem(`item-${i}`, `n${i}`),
    )
    const client = makeCheckClient()
    await checkImportIds(
      client as never,
      emptyPayload({
        items,
        locations: [{ id: 'loc-x' }],
        itemStocks: [{ id: 's', itemId: 'item-0', locationId: 'loc-x' }],
        inventoryLogs: [{ id: 'l', itemId: 'item-0', locationId: 'loc-x' }],
      }),
    )
    const calls = sentIds(client)
    expect(calls).toHaveLength(2)
    expect(calls.flatMap((ids) => ids.locations ?? [])).toEqual(['loc-x'])
    expect(calls.flatMap((ids) => ids.locationRefs ?? [])).toEqual([])
    expect(calls.flatMap((ids) => ids.itemRefs ?? [])).toEqual([])
  })

  it('sends forClear: false when it is not given', async () => {
    const client = makeCheckClient()
    await checkImportIds(
      client as never,
      emptyPayload({ items: [makeItem('a', 'A')] }),
    )
    expect(rowAt(rowAt(client.query.mock.calls)).variables.forClear).toBe(false)
  })

  it('asks once for an empty file, so the role check still runs', async () => {
    const client = makeCheckClient()
    const result = await checkImportIds(client as never, emptyPayload())
    expect(client.query).toHaveBeenCalledTimes(1)
    expect(result).toEqual(answerWith())
  })

  it('sends at most 1000 ids per call, sends every id once, and joins the answers', async () => {
    // Given 1500 items and 1000 tags: 2500 ids, so three calls
    const items = Array.from({ length: 1500 }, (_, i) =>
      makeItem(`item-${i}`, `n${i}`),
    )
    const tags = Array.from({ length: 1000 }, (_, i) => ({ id: `tag-${i}` }))
    // And only the MIDDLE call (it holds `item-1200`) reports another
    // household, so "the last answer wins" gives a different result. Every
    // list comes back from two calls, with one id in both.
    const client = makeCheckClient((ids) => {
      const first = (ids.items ?? []).includes('item-0')
      const middle = (ids.items ?? []).includes('item-1200')
      if (!first && !middle) return answerWith()
      const [one, two] = first ? ['z', 'b'] : ['b', 'a']
      return answerWith({
        anotherHousehold: middle,
        blockedLocationIds: [`loc-${one}`, `loc-${two}`],
        renameBlockedLocationIds: [`shed-${two}`],
        missingLocationIds: [`gone-${one}`, `gone-${two}`],
        missingItemIds: [`item-${one}`, `item-${two}`],
        blockedRows: {
          inventoryLogs: [`log-${one}`, `log-${two}`],
          itemStocks: [`stock-${one}`],
          carts: [`cart-${two}`],
          cartItems: [`ci-${one}`],
        },
      })
    })

    const result = await checkImportIds(
      client as never,
      emptyPayload({ items, tags }),
    )

    // Then three calls, none over 1000 ids
    const calls = sentIds(client)
    expect(calls).toHaveLength(3)
    for (const ids of calls) {
      const count = Object.values(ids).reduce(
        (n, list) => n + (list?.length ?? 0),
        0,
      )
      expect(count).toBeLessThanOrEqual(1000)
    }
    // And every id was sent exactly once
    const sentItems = calls.flatMap((ids) => ids.items ?? [])
    const sentTags = calls.flatMap((ids) => ids.tags ?? [])
    expect(sentItems).toEqual(items.map((i) => i.id))
    expect(sentTags).toEqual(tags.map((t) => t.id))
    // And the answers are joined: one true is enough, every list is joined
    // without repeats and sorted
    expect(result).toEqual({
      anotherHousehold: true,
      blockedLocationIds: ['loc-a', 'loc-b', 'loc-z'],
      renameBlockedLocationIds: ['shed-a', 'shed-b'],
      missingLocationIds: ['gone-a', 'gone-b', 'gone-z'],
      missingItemIds: ['item-a', 'item-b', 'item-z'],
      blockedRows: {
        inventoryLogs: ['log-a', 'log-b', 'log-z'],
        itemStocks: ['stock-b', 'stock-z'],
        carts: ['cart-a', 'cart-b'],
        cartItems: ['ci-b', 'ci-z'],
      },
    })
  })

  it('throws the error of a refused call', async () => {
    const refusal = new CombinedGraphQLErrors({
      errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
    })
    const client = { query: vi.fn().mockRejectedValue(refusal) }
    await expect(
      checkImportIds(
        client as never,
        emptyPayload({ items: [makeItem('a', 'A')] }),
      ),
    ).rejects.toBe(refusal)
  })
})

// ─── The new id rule and the checked import (households H4 task E.4) ────────
//
// `placeDefaultLocation` replaces PR 4b's remap on the cloud side (decision
// T16): keep every id, except the local default `'local'`, which goes where
// the user picked. `importCloudData` runs `checkImportIds` before its first
// write, refuses the whole file when it holds another household's row, and
// leaves out the rows the check refuses.

describe('placeDefaultLocation (households H4 decision T16)', () => {
  function stockAt(id: string, locationId: string, itemId = 'item-1') {
    return {
      id,
      itemId,
      locationId,
      targetQuantity: 4,
      refillThreshold: 1,
      packedQuantity: 3,
      unpackedQuantity: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  }

  // The local default plus TWO other locations, so "move only 'local'" and
  // "move every location" give different answers.
  function localFile(): ExportPayload {
    return emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: [
        { id: 'local', name: 'My Home', order: 0, isDefault: true },
        { id: 'loc_garage', name: 'Garage', order: 1, isDefault: false },
        { id: 'loc_office', name: 'Office', order: 2, isDefault: false },
      ],
      itemStocks: [
        stockAt('s-home', 'local'),
        stockAt('s-garage', 'loc_garage'),
        stockAt('s-office', 'loc_office'),
      ],
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: 'local' },
        { ...makeInventoryLog('log-garage'), locationId: 'loc_garage' },
      ],
      shoppingCarts: [
        makeShoppingCart('local:vendor_1'),
        makeShoppingCart('loc_garage:vendor_1'),
      ],
      cartItems: [
        makeCartItem('ci-home', 'local:vendor_1', 'item-1'),
        makeCartItem('ci-garage', 'loc_garage:vendor_1', 'item-1'),
      ],
    })
  }

  it("moves 'local' to the target in all five fields and keeps every other id", () => {
    // Given a local file with three locations and rows at each
    const payload = localFile()

    // When its default location is put at the picked location
    const result = placeDefaultLocation(payload, 'cloud_pick')

    // Then the location row, the stock row, the log, the cart id and the
    // cart item's cart id of 'local' all name the picked location
    expect(
      (result.locations as Array<{ id: string; name: string }>).map((l) => [
        l.id,
        l.name,
      ]),
    ).toEqual([
      ['cloud_pick', 'My Home'],
      ['loc_garage', 'Garage'],
      ['loc_office', 'Office'],
    ])
    expect(
      (result.itemStocks as Array<{ id: string; locationId: string }>).map(
        (s) => [s.id, s.locationId],
      ),
    ).toEqual([
      ['s-home', 'cloud_pick'],
      ['s-garage', 'loc_garage'],
      ['s-office', 'loc_office'],
    ])
    expect(
      (result.inventoryLogs as Array<{ id: string; locationId: string }>).map(
        (l) => [l.id, l.locationId],
      ),
    ).toEqual([
      ['log-home', 'cloud_pick'],
      ['log-garage', 'loc_garage'],
    ])
    expect(
      (result.shoppingCarts as Array<{ id: string }>).map((c) => c.id),
    ).toEqual(['cloud_pick:vendor_1', 'loc_garage:vendor_1'])
    expect(
      (result.cartItems as Array<{ id: string; cartId: string }>).map((c) => [
        c.id,
        c.cartId,
      ]),
    ).toEqual([
      ['ci-home', 'cloud_pick:vendor_1'],
      ['ci-garage', 'loc_garage:vendor_1'],
    ])
  })

  it('stocks a pre-v15 backup at the target and prefixes its bare cart ids', () => {
    // Given a backup with no `itemStocks` key: stock inline, bare cart ids
    const payload = legacyPayload({
      items: [{ ...makeItem('item-1', 'Milk'), packedQuantity: 5 }],
      shoppingCarts: [makeShoppingCart('vendor_1')],
      cartItems: [makeCartItem('ci-1', 'vendor_1', 'item-1')],
    })

    // When it is placed
    const result = placeDefaultLocation(payload, 'cloud_pick')

    // Then one stock row is made at the target, with the inline quantity
    expect(
      (
        result.itemStocks as Array<{
          itemId: string
          locationId: string
          packedQuantity: number
        }>
      ).map((s) => [s.itemId, s.locationId, s.packedQuantity]),
    ).toEqual([['item-1', 'cloud_pick', 5]])
    // And the cart ids name the target
    expect(rowAt(result.shoppingCarts as Array<{ id: string }>).id).toBe(
      'cloud_pick:vendor_1',
    )
    expect(rowAt(result.cartItems as Array<{ cartId: string }>).cartId).toBe(
      'cloud_pick:vendor_1',
    )
  })

  it('gives a log with no location the target', () => {
    // Given a log written before logs had a location
    const payload = emptyPayload({
      locations: [{ id: 'loc_garage', name: 'Garage', order: 0 }],
      inventoryLogs: [makeInventoryLog('log-legacy')],
    })

    // When the file is placed
    const result = placeDefaultLocation(payload, 'cloud_pick')

    // Then the log names the target
    expect(
      rowAt(result.inventoryLogs as Array<{ locationId?: string }>).locationId,
    ).toBe('cloud_pick')
  })

  it("leaves a cloud backup with no 'local' location unchanged", () => {
    // Given a cloud backup: every row names a cloud location id
    const payload = emptyPayload({
      locations: [
        { id: 'cloud_home', name: 'Home', order: 0 },
        { id: 'cloud_garage', name: 'Garage', order: 1 },
      ],
      itemStocks: [stockAt('s-1', 'cloud_home')],
      inventoryLogs: [
        { ...makeInventoryLog('log-1'), locationId: 'cloud_home' },
      ],
      shoppingCarts: [makeShoppingCart('cloud_home:vendor_1')],
      cartItems: [makeCartItem('ci-1', 'cloud_home:vendor_1')],
    })

    // When it is placed onto another location
    const result = placeDefaultLocation(payload, 'cloud_garage')

    // Then no id changed: there is no 'local' to move
    expect(result).toEqual(payload)
  })

  it("drops the 'local' row instead of making two rows with one id when the target is a row of the file", () => {
    // Given a file that has the picked location as a row of its own
    const payload = localFile()

    // When 'local' is put at the Garage, which the file also holds
    const result = placeDefaultLocation(payload, 'loc_garage')

    // Then there is one Garage row, and My Home's rows moved there
    expect(
      (result.locations as Array<{ id: string }>).map((l) => l.id),
    ).toEqual(['loc_garage', 'loc_office'])
    expect(
      (result.itemStocks as Array<{ locationId: string }>).map(
        (s) => s.locationId,
      ),
    ).toEqual(['loc_garage', 'loc_garage', 'loc_office'])
  })

  it("placing at 'local' first and at the real id later gives the same rows and ids", () => {
    // Given a pre-v15 backup, whose stock row ids are made by the upgrade
    const payload = legacyPayload({
      items: [{ ...makeItem('item-1', 'Milk'), packedQuantity: 5 }],
    })

    // When it is placed in two steps, the way `importCloudData` does on
    // `clear` and for a new location
    const first = placeDefaultLocation(payload, 'local')
    const second = placeDefaultLocation(first, 'cloud_after')

    // Then the stock row keeps the id the check saw, and moved
    const before = rowAt(first.itemStocks as Array<{ id: string }>)
    const after = rowAt(
      second.itemStocks as Array<{ id: string; locationId: string }>,
    )
    expect(after.id).toBe(before.id)
    expect(after.locationId).toBe('cloud_after')
  })
})

describe('needsImportLocation (households design rule 3)', () => {
  it("is true for a file with the local default location 'local'", () => {
    expect(
      needsImportLocation(
        emptyPayload({ locations: [{ id: 'local', name: 'My Home' }] }),
      ),
    ).toBe(true)
  })

  it('is true for a file with no locations key', () => {
    const { locations, ...noLocations } = emptyPayload()
    void locations
    expect(needsImportLocation(noLocations)).toBe(true)
  })

  it('is true for a pre-v15 file with no itemStocks key', () => {
    expect(
      needsImportLocation(
        legacyPayload({ locations: [{ id: 'cloud_home', name: 'Home' }] }),
      ),
    ).toBe(true)
  })

  it('is true for a file with a log that has no location', () => {
    expect(
      needsImportLocation(
        emptyPayload({
          locations: [{ id: 'cloud_home', name: 'Home' }],
          inventoryLogs: [makeInventoryLog('log-1')],
        }),
      ),
    ).toBe(true)
  })

  it('is false for a cloud backup', () => {
    expect(
      needsImportLocation(
        emptyPayload({
          locations: [{ id: 'cloud_home', name: 'Home' }],
          inventoryLogs: [
            { ...makeInventoryLog('log-1'), locationId: 'cloud_home' },
          ],
        }),
      ),
    ).toBe(false)
  })
})

describe('withoutRefusedRows (households H4 task E.4, step 2.3)', () => {
  function check(
    changes: Partial<Omit<ImportIdCheckShape, 'blockedRows'>> & {
      blockedRows?: Partial<ImportIdCheckShape['blockedRows']>
    } = {},
  ): ImportIdCheckShape {
    const { blockedRows, ...rest } = changes
    return {
      ...CLEAN_IMPORT_CHECK,
      ...rest,
      blockedRows: { ...CLEAN_IMPORT_CHECK.blockedRows, ...blockedRows },
    }
  }

  // Rows at a writable location (Home), at a blocked one the file has a row
  // for (Garage), and at a location the file does not name (Shed).
  function payload(): ExportPayload {
    return emptyPayload({
      locations: [
        { id: 'loc_home', name: 'Home', order: 0 },
        { id: 'loc_garage', name: 'Garage', order: 1 },
      ],
      itemStocks: [
        { id: 's-home', itemId: 'item-1', locationId: 'loc_home' },
        { id: 's-garage', itemId: 'item-1', locationId: 'loc_garage' },
        { id: 's-shed', itemId: 'item-1', locationId: 'loc_shed' },
        { id: 's-gone-item', itemId: 'item-gone', locationId: 'loc_home' },
      ],
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: 'loc_home' },
        { ...makeInventoryLog('log-garage'), locationId: 'loc_garage' },
        { ...makeInventoryLog('log-stored'), locationId: 'loc_home' },
      ],
      shoppingCarts: [
        makeShoppingCart('loc_home:vendor_1'),
        makeShoppingCart('loc_garage:vendor_1'),
        makeShoppingCart('loc_home:vendor_2'),
      ],
      cartItems: [
        makeCartItem('ci-home', 'loc_home:vendor_1'),
        makeCartItem('ci-garage', 'loc_garage:vendor_1'),
        makeCartItem('ci-in-blocked-cart', 'loc_home:vendor_2'),
      ],
    })
  }

  const idsOf = (rows: unknown) =>
    (rows as Array<{ id: string }>).map((r) => r.id)

  it("drops a blocked location's rows, keeps the other location's rows, and names it", () => {
    // Given the check says the caller cannot write the Garage
    const result = withoutRefusedRows(
      payload(),
      check({ blockedLocationIds: ['loc_garage'] }),
    )

    // Then nothing at the Garage is left, and Home's rows are all there
    expect(idsOf(result.payload.locations)).toEqual(['loc_home'])
    expect(idsOf(result.payload.itemStocks)).toEqual([
      's-home',
      's-shed',
      's-gone-item',
    ])
    expect(idsOf(result.payload.inventoryLogs)).toEqual([
      'log-home',
      'log-stored',
    ])
    expect(idsOf(result.payload.shoppingCarts)).toEqual([
      'loc_home:vendor_1',
      'loc_home:vendor_2',
    ])
    expect(idsOf(result.payload.cartItems)).toEqual([
      'ci-home',
      'ci-in-blocked-cart',
    ])
    // And the skipped line names the Garage, and counts no other row
    expect(result.skipped).toEqual({ locationNames: ['Garage'], rowCount: 0 })
  })

  it('drops rows at a missing location, stock of a missing item and the rows the check names, and counts them', () => {
    // Given a location no row will hold, an item no row will hold, a log
    // stored at a blocked location, and a cart stored away from its id
    const result = withoutRefusedRows(
      payload(),
      check({
        missingLocationIds: ['loc_shed'],
        missingItemIds: ['item-gone'],
        blockedRows: {
          inventoryLogs: ['log-stored'],
          carts: ['loc_home:vendor_2'],
        },
      }),
    )

    // Then exactly those rows are gone, with the cart item in the dropped cart
    expect(idsOf(result.payload.itemStocks)).toEqual(['s-home', 's-garage'])
    expect(idsOf(result.payload.inventoryLogs)).toEqual([
      'log-home',
      'log-garage',
    ])
    expect(idsOf(result.payload.shoppingCarts)).toEqual([
      'loc_home:vendor_1',
      'loc_garage:vendor_1',
    ])
    expect(idsOf(result.payload.cartItems)).toEqual(['ci-home', 'ci-garage'])
    // And no location is named: the file has no row for any of them. Five
    // rows are counted: two stock rows, one log, one cart, one cart item.
    expect(result.skipped).toEqual({ locationNames: [], rowCount: 5 })
  })

  it('leaves a clean file as it is', () => {
    // Built ONCE. Each `payload()` call makes new `Date`s, so two calls can
    // differ by a millisecond and fail this test now and then. The copy is
    // taken before the call, so a function that changed its input in place
    // would still fail here.
    const input = payload()
    const before = structuredClone(input)
    const result = withoutRefusedRows(input, check())
    expect(result.payload).toEqual(before)
    expect(result.skipped).toEqual({ locationNames: [], rowCount: 0 })
  })
})

type ImportIdCheckShape = typeof CLEAN_IMPORT_CHECK

describe('importCloudData — the check before the first write (households H4 task E.4)', () => {
  type Call = { kind: 'query' | 'mutate'; op: string; variables: unknown }

  // A client that records every query and mutation IN ONE LIST, in order, so
  // a test can say "nothing was written before the check", not only "the
  // check was made".
  function makeClient(
    options: {
      answer?: ImportIdCheckShape
      checkError?: unknown
      locations?: Array<{ id: string; name: string; order: number }>
      // A mutation, by operation name, that rejects.
      failOn?: string
      // How many stock rows each location holds AFTER the import, read by
      // `ItemStockIdsAtLocation` (owner decision of 2026-11-17, option B).
      stockAt?: Record<string, number>
      // `ItemStockIdsAtLocation` rejects.
      stockError?: unknown
    } = {},
  ) {
    const calls: Call[] = []
    const query = vi.fn(
      async ({
        query: doc,
        variables,
      }: {
        query: unknown
        variables?: unknown
      }) => {
        const op = opNameOf(doc)
        calls.push({ kind: 'query', op, variables })
        if (op === 'ImportCheck') {
          if (options.checkError !== undefined) throw options.checkError
          return { data: { importCheck: options.answer ?? CLEAN_IMPORT_CHECK } }
        }
        if (op === 'ItemStockIdsAtLocation') {
          if (options.stockError !== undefined) throw options.stockError
          const locationId = (variables as { locationId: string }).locationId
          const count = options.stockAt?.[locationId] ?? 0
          return {
            data: {
              itemStocks: Array.from({ length: count }, (_, i) => ({
                id: `${locationId}-stock-${i}`,
              })),
            },
          }
        }
        return {
          data: {
            items: [],
            tags: [],
            tagTypes: [],
            vendors: [],
            recipes: [],
            inventoryLogs: [],
            shoppingCarts: [],
            allCartItems: [],
            shelves: [],
            locations: options.locations ?? [
              { id: 'cloud_home', name: 'Home', order: 0 },
            ],
          },
        }
      },
    )
    const mutate = vi.fn(
      async ({
        mutation,
        variables,
      }: {
        mutation: unknown
        variables?: unknown
      }) => {
        const op = opNameOf(mutation)
        calls.push({ kind: 'mutate', op, variables })
        if (op === options.failOn) throw new Error(`${op} failed`)
        if (op === 'CreateLocation') {
          return { data: { createLocation: { id: 'cloud_new', name: 'x' } } }
        }
        if (op === 'DeleteLocation') return { data: { deleteLocation: true } }
        return {}
      },
    )
    return {
      calls,
      query,
      mutate,
      resetStore: vi.fn().mockResolvedValue(undefined),
    }
  }

  const mutations = (client: ReturnType<typeof makeClient>) =>
    client.calls.filter((c) => c.kind === 'mutate').map((c) => c.op)

  const sent = (client: ReturnType<typeof makeClient>, key: string) =>
    client.calls
      .filter((c) => c.kind === 'mutate')
      .flatMap(
        (c) =>
          ((c.variables as Record<string, unknown> | undefined)?.[key] ??
            []) as Array<Record<string, unknown>>,
      )

  // A local file: a NEW item and a NEW location beside the default, with
  // rows at both. Rule 17: a refusal test needs rows that WOULD be written.
  function localFile(): ExportPayload {
    return emptyPayload({
      items: [makeItem('item-new', 'Milk')],
      locations: [
        { id: 'local', name: 'My Home', order: 0, isDefault: true },
        { id: 'loc_garage', name: 'Garage', order: 1, isDefault: false },
      ],
      itemStocks: [
        { id: 's-home', itemId: 'item-new', locationId: 'local' },
        { id: 's-garage', itemId: 'item-new', locationId: 'loc_garage' },
      ],
      inventoryLogs: [
        { ...makeInventoryLog('log-home'), locationId: 'local' },
        { ...makeInventoryLog('log-garage'), locationId: 'loc_garage' },
      ],
      shoppingCarts: [
        makeShoppingCart('local:vendor_1'),
        makeShoppingCart('loc_garage:vendor_1'),
      ],
      cartItems: [
        makeCartItem('ci-home', 'local:vendor_1', 'item-new'),
        makeCartItem('ci-garage', 'loc_garage:vendor_1', 'item-new'),
      ],
      // Notes at both locations, the same target at each (T17)
      locationNotes: [
        {
          locationId: 'local',
          targetKey: 'location',
          text: 'Home note',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
        {
          locationId: 'loc_garage',
          targetKey: 'location',
          text: 'Garage note',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    })
  }

  // Notes plan PR 5, trap T6: a local backup names its location 'local'. Its
  // notes must land on the picked cloud location, like stock rows and logs.
  for (const strategy of ['skip', 'replace', 'clear'] as const) {
    it(`user's local notes land on the picked cloud location on ${strategy} (T6)`, async () => {
      // Given a clean check
      const client = makeClient()

      // When the user imports a local file into 'cloud_home'
      await importCloudData(localFile(), strategy, client as never, {
        target: { locationId: 'cloud_home' },
      })

      // Then both notes were sent, the 'local' one at 'cloud_home'
      const notes = sent(client, 'notes')
      expect(
        notes.map((n) => [n.locationId, n.targetKey, n.text]).sort(),
      ).toEqual(
        [
          ['cloud_home', 'location', 'Home note'],
          ['loc_garage', 'location', 'Garage note'],
        ].sort(),
      )
      // And the file's time is kept, as ISO text
      expect(notes[0]?.updatedAt).toBe('2026-12-01T10:00:00.000Z')
      // And `replace` sends them to the upsert, the others to the create
      const ops = mutations(client)
      expect(ops).toContain(
        strategy === 'replace'
          ? 'BulkUpsertLocationNotes'
          : 'BulkCreateLocationNotes',
      )
      expect(ops).not.toContain(
        strategy === 'replace'
          ? 'BulkCreateLocationNotes'
          : 'BulkUpsertLocationNotes',
      )
    })
  }

  it('user’s file with a vendor description over 1000 is refused before any request (review fix)', async () => {
    const client = makeClient()
    const file = {
      ...localFile(),
      vendors: [{ id: 'v-long', name: 'Long', description: 'x'.repeat(1001) }],
    }
    await expect(
      importCloudData(file, 'skip', client as never, {
        target: { locationId: 'cloud_home' },
      }),
    ).rejects.toBeInstanceOf(TextTooLongError)
    expect(client.calls).toEqual([])
  })

  it('user’s note rows the server would refuse are left out and counted as skipped (review fix)', async () => {
    // Given a file with one good note and four the server would refuse, at
    // the same location
    const client = makeClient()
    const good = {
      locationId: 'loc_garage',
      targetKey: 'location',
      text: 'Good',
      updatedAt: '2026-12-01T10:00:00.000Z',
    }
    const file = {
      ...localFile(),
      locationNotes: [
        good,
        { ...good, targetKey: 'vendor:v1', text: 'x'.repeat(1001) },
        { ...good, targetKey: 'shelf:none', updatedAt: 'not a time' },
        { locationId: 'loc_garage', targetKey: 'recipe:none' },
        { ...good, targetKey: 'nonsense' },
      ],
    }

    // When the user imports it
    const result = await importCloudData(file, 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then only the good note was sent, and the four are counted as skipped
    expect(sent(client, 'notes').map((n) => n.text)).toEqual(['Good'])
    expect(result.skipped.rowCount).toBe(4)
  })

  it('user importing notes at a location they cannot write has those notes left out', async () => {
    // Given the check says the caller cannot write at the garage
    const client = makeClient({
      answer: { ...CLEAN_IMPORT_CHECK, blockedLocationIds: ['loc_garage'] },
    })

    // When the user imports
    await importCloudData(localFile(), 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then only the Home note was sent: one row at the garage would make
    // the server refuse the whole batch
    expect(sent(client, 'notes').map((n) => n.locationId)).toEqual([
      'cloud_home',
    ])
  })

  for (const strategy of ['skip', 'replace', 'clear'] as const) {
    it(`user importing a file with another household's row on ${strategy} has nothing written at all`, async () => {
      // Given the check says one id of the file belongs to another household,
      // and the file also holds a new item and a new location
      const client = makeClient({
        answer: { ...CLEAN_IMPORT_CHECK, anotherHousehold: true },
      })

      // When the user imports it
      const result = importCloudData(localFile(), strategy, client as never, {
        target: { locationId: 'cloud_home' },
      })

      // Then the import is refused as "another household"
      await expect(result).rejects.toBeInstanceOf(ImportRefusedError)
      await expect(result).rejects.toMatchObject({ reason: 'anotherHousehold' })
      // And not one mutation was sent: no clear, no location, no bulk write
      expect(mutations(client)).toEqual([])
      // And the check was really made, so the refusal came from it
      expect(client.calls.map((c) => c.op)).toContain('ImportCheck')
    })
  }

  it('user importing sends the check before any write', async () => {
    // Given a clean check
    const client = makeClient()

    // When the user imports a file with the clear strategy
    await importCloudData(localFile(), 'clear', client as never)

    // Then the check is the first call, before ClearAllData
    const ops = client.calls.map((c) => c.op)
    expect(ops.indexOf('ImportCheck')).toBe(0)
    expect(ops.indexOf('ImportCheck')).toBeLessThan(ops.indexOf('ClearAllData'))
  })

  // Households H5c task H.7, review: the person's own `clear` import deletes
  // every location, the active one too. That is not "you no longer have
  // access", so the import tells `ActiveLocationProvider` first.
  describe('the clear strategy marks every location as an expected loss', () => {
    let marks: string[][]
    let takenBack: number
    let unregister: () => void
    let opsAtMark: string[] | undefined
    let client: ReturnType<typeof makeClient> | undefined

    beforeEach(() => {
      marks = []
      takenBack = 0
      opsAtMark = undefined
      client = undefined
      unregister = registerSeenLocations({
        expectLoss: (ids) => {
          marks.push(ids ? [...ids] : ['<every seen location>'])
          opsAtMark = client?.calls.map((c) => c.op)
          return () => {
            takenBack++
          }
        },
        forget: () => {},
      })
    })

    afterEach(() => {
      unregister()
    })

    it('user running a clear import marks every location before ClearAllData', async () => {
      // Given a clean check
      client = makeClient()

      // When the user imports with the clear strategy
      await importCloudData(localFile(), 'clear', client as never)

      // Then every seen location was marked once, BEFORE ClearAllData was sent
      expect(marks).toEqual([['<every seen location>']])
      expect(opsAtMark).toBeDefined()
      expect(opsAtMark).not.toContain('ClearAllData')
      expect(client.calls.map((c) => c.op)).toContain('ClearAllData')
      // And the mark is kept: the locations really were deleted
      expect(takenBack).toBe(0)
    })

    it('user whose clear is refused gets the mark taken back', async () => {
      // Given ClearAllData is refused, so no location was deleted
      client = makeClient({ failOn: 'ClearAllData' })

      // When the user imports with the clear strategy
      await expect(
        importCloudData(localFile(), 'clear', client as never),
      ).rejects.toBeDefined()

      // Then the mark is taken back, so a later removal by someone else still
      // shows the toast
      expect(marks).toHaveLength(1)
      expect(takenBack).toBe(1)
    })

    it('user running a skip import marks nothing', async () => {
      // Given a clean check
      client = makeClient()

      // When the user imports with the skip strategy, which deletes nothing
      await importCloudData(localFile(), 'skip', client as never, {
        target: { locationId: 'cloud_home' },
      })

      // Then no location was marked
      expect(marks).toEqual([])
    })
  })

  it('user who is not an owner or manager is told so, and nothing is written', async () => {
    // Given the server refuses the check with FORBIDDEN (the role check)
    const client = makeClient({
      checkError: new CombinedGraphQLErrors({
        errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
      }),
    })

    // When the user imports
    const result = importCloudData(localFile(), 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then the error is the role refusal, and nothing was written
    await expect(result).rejects.toMatchObject({ reason: 'role' })
    expect(mutations(client)).toEqual([])
  })

  it("user importing into a location they cannot edit has that location's rows skipped and the rest written", async () => {
    // Given the caller can write Home but is only a viewer of the Garage
    const client = makeClient({
      answer: { ...CLEAN_IMPORT_CHECK, blockedLocationIds: ['loc_garage'] },
    })

    // When the user imports the file into Home
    const result = await importCloudData(localFile(), 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then no batch carries a Garage row: no location row, stock, log, cart
    // or cart item
    expect(sent(client, 'locations').map((l) => l.id)).toEqual(['cloud_home'])
    expect(sent(client, 'itemStocks').map((s) => s.id)).toEqual(['s-home'])
    expect(sent(client, 'logs').map((l) => l.id)).toEqual(['log-home'])
    expect(sent(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_home:vendor_1',
    ])
    expect(sent(client, 'cartItems').map((c) => c.id)).toEqual(['ci-home'])
    // And the import says which location it skipped
    expect(result.skipped).toEqual({ locationNames: ['Garage'], rowCount: 0 })
  })

  it('user importing checks the file as it will be sent, with the picked location', async () => {
    // Given a clean check
    const client = makeClient()

    // When the user imports a local file into Home
    await importCloudData(localFile(), 'skip', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then the check saw Home, not 'local'
    const check = client.calls.find((c) => c.op === 'ImportCheck')
    const ids = (check?.variables as { ids: Record<string, string[]> }).ids
    expect(ids.locations).toEqual(['cloud_home', 'loc_garage'])
    expect(ids.carts).toEqual(['cloud_home:vendor_1', 'loc_garage:vendor_1'])
  })

  it("user clearing before an import has 'local' left out of the locations the check is sent, but every row id still checked", async () => {
    // Given a clean check
    const client = makeClient()

    // When the user imports with clear (no dialog, decision O2)
    await importCloudData(localFile(), 'clear', client as never)

    // Then the check is asked for the clear, and names no 'local' location
    // (the new "Home" does not exist yet; the server refuses the id 'local')
    const check = client.calls.find((c) => c.op === 'ImportCheck')
    const variables = check?.variables as {
      ids: Record<string, string[]>
      forClear: boolean
    }
    expect(variables.forClear).toBe(true)
    expect(variables.ids.locations).toEqual(['loc_garage'])
    expect(variables.ids.locationRefs ?? []).not.toContain('local')
    // And no cart id with the placeholder prefix is sent either: the cart is
    // written under the new Home's id, so checking `local:…` proves nothing,
    // and a cloud location with the id 'local' would make it "another
    // household"
    expect(variables.ids.carts).toEqual(['loc_garage:vendor_1'])
    // And the default's own rows are still checked by id
    expect(variables.ids.itemStocks).toEqual(['s-home', 's-garage'])
    expect(variables.ids.inventoryLogs).toEqual(['log-home', 'log-garage'])
    // And after the clear its rows land on the new Home
    expect(sent(client, 'itemStocks').map((s) => s.locationId)).toEqual([
      'cloud_home',
      'loc_garage',
    ])
  })

  it('user importing into a new location has it created after the check and before the first write', async () => {
    // Given a clean check
    const client = makeClient()
    const session: ImportSession = {
      payload: localFile(),
      strategy: 'skip',
      completedBatchKeys: new Set(),
      target: { newLocationName: 'Cabin' },
    }

    // When the user imports into "New location" named Cabin
    await importCloudData(localFile(), 'skip', client as never, { session })

    // Then createLocation is sent once, with that name, after the check and
    // before any bulk write
    const ops = client.calls.map((c) => c.op)
    expect(ops.filter((op) => op === 'CreateLocation')).toHaveLength(1)
    expect(
      client.calls.find((c) => c.op === 'CreateLocation')?.variables,
    ).toEqual({ name: 'Cabin' })
    expect(ops.indexOf('ImportCheck')).toBeLessThan(
      ops.indexOf('CreateLocation'),
    )
    expect(ops.indexOf('CreateLocation')).toBeLessThan(
      ops.indexOf('BulkCreateLocations'),
    )
    // And My Home's rows land in it
    expect(sent(client, 'itemStocks').map((s) => [s.id, s.locationId])).toEqual(
      [
        ['s-home', 'cloud_new'],
        ['s-garage', 'loc_garage'],
      ],
    )
    // And the session now holds its id, so a retry does not create another
    expect(session.target).toEqual({ locationId: 'cloud_new' })
    // And the check was sent no cart id with the placeholder prefix
    const check = client.calls.find((c) => c.op === 'ImportCheck')
    expect(
      (check?.variables as { ids: Record<string, string[]> }).ids.carts,
    ).toEqual(['loc_garage:vendor_1'])
  })

  // Review finding 1 of task E.4 (older than E.4). A retry of a failed
  // `clear` import passes the same session. Its batch keys still name the
  // batches the first attempt sent, but `clearAllData` runs again and
  // deletes those rows, so they must be sent again.
  it('user retrying a failed clear import gets every row written again', async () => {
    // Given a clear session whose first attempt already sent the items
    const client = makeClient()
    const session: ImportSession = {
      payload: localFile(),
      strategy: 'clear',
      completedBatchKeys: new Set(['create:items:0']),
    }

    // When the user retries
    await importCloudData(localFile(), 'clear', client as never, { session })

    // Then the items are sent again, after the clear
    const ops = mutations(client)
    expect(ops).toContain('BulkCreateItems')
    expect(ops.indexOf('ClearAllData')).toBeLessThan(
      ops.indexOf('BulkCreateItems'),
    )
    expect(sent(client, 'items').map((i) => i.id)).toEqual(['item-new'])
  })

  // Review finding 2 of task E.4: the row drop on the `clear` path had no
  // test. On `clear` a missing item or location can be non-empty.
  it("user clearing before an import has the check's missing item left out", async () => {
    // Given the check says item-x will not exist when the stock is written
    const client = makeClient({
      answer: { ...CLEAN_IMPORT_CHECK, missingItemIds: ['item-x'] },
    })
    const file = localFile()
    file.itemStocks = [
      ...(file.itemStocks ?? []),
      { id: 's-x', itemId: 'item-x', locationId: 'loc_garage' },
    ]

    // When the user imports with clear
    const result = await importCloudData(file, 'clear', client as never)

    // Then the stock row of item-x is in no batch, and the others are
    expect(sent(client, 'itemStocks').map((s) => s.id)).toEqual([
      's-home',
      's-garage',
    ])
    expect(result.skipped.rowCount).toBe(1)
  })

  it("user replacing into a location they cannot edit has that location's rows left out", async () => {
    // Given the caller is only a viewer of the Garage
    const client = makeClient({
      answer: { ...CLEAN_IMPORT_CHECK, blockedLocationIds: ['loc_garage'] },
    })

    // When the user imports with replace into Home
    await importCloudData(localFile(), 'replace', client as never, {
      target: { locationId: 'cloud_home' },
    })

    // Then no Garage row is in any batch, on either pass
    expect(sent(client, 'locations').map((l) => l.id)).toEqual(['cloud_home'])
    expect(sent(client, 'itemStocks').map((s) => s.id)).toEqual(['s-home'])
    expect(sent(client, 'logs').map((l) => l.id)).toEqual(['log-home'])
    expect(sent(client, 'carts').map((c) => c.id)).toEqual([
      'cloud_home:vendor_1',
    ])
    expect(sent(client, 'cartItems').map((c) => c.id)).toEqual(['ci-home'])
  })

  it('user importing into a new location gets no new location when the file is refused', async () => {
    // Given the file holds another household's row
    const client = makeClient({
      answer: { ...CLEAN_IMPORT_CHECK, anotherHousehold: true },
    })

    // When the user imports into "New location"
    const result = importCloudData(localFile(), 'skip', client as never, {
      target: { newLocationName: 'Cabin' },
    })

    // Then nothing is created
    await expect(result).rejects.toBeInstanceOf(ImportRefusedError)
    expect(mutations(client)).toEqual([])
  })

  // ── Owner decision 6 (2026-11-16, choice A): no extra empty "Home" ──
  //
  // `clearAllData` makes a fresh "Home". When the file puts nothing there (a
  // cloud backup, with its own locations), the import deletes it at the end.

  // A cloud backup: two locations of its own, rows at both, no 'local'.
  function cloudBackup(): ExportPayload {
    return emptyPayload({
      items: [makeItem('item-1', 'Milk')],
      locations: [
        { id: 'loc_a', name: 'Kitchen', order: 0 },
        { id: 'loc_b', name: 'Garage', order: 1 },
      ],
      itemStocks: [
        { id: 's-a', itemId: 'item-1', locationId: 'loc_a' },
        { id: 's-b', itemId: 'item-1', locationId: 'loc_b' },
      ],
      inventoryLogs: [{ ...makeInventoryLog('log-a'), locationId: 'loc_a' }],
      shoppingCarts: [makeShoppingCart('loc_a:vendor_1')],
    })
  }

  it('user restoring a cloud backup with clear has the empty fresh Home deleted', async () => {
    // Given a cloud backup, and the fresh Home after the clear is cloud_home
    const client = makeClient()

    // When the user imports it with clear
    await importCloudData(cloudBackup(), 'clear', client as never)

    // Then the fresh Home is deleted once, after every bulk write
    const deletes = client.calls.filter((c) => c.op === 'DeleteLocation')
    expect(deletes.map((c) => c.variables)).toEqual([{ id: 'cloud_home' }])
    const ops = mutations(client)
    const lastBulk = ops.reduce(
      (last, op, i) => (op.startsWith('Bulk') ? i : last),
      -1,
    )
    expect(ops.indexOf('DeleteLocation')).toBeGreaterThan(lastBulk)
  })

  it('user clearing before importing a local backup keeps the fresh Home, where My Home went', async () => {
    // Given a local file: its 'local' rows go to the fresh Home
    const client = makeClient()

    // When the user imports it with clear
    await importCloudData(localFile(), 'clear', client as never)

    // Then the Home that holds them is not deleted
    expect(mutations(client)).not.toContain('DeleteLocation')
    expect(sent(client, 'itemStocks').map((s) => s.locationId)).toContain(
      'cloud_home',
    )
  })

  it('user clearing before importing a file with no location rows keeps the fresh Home', async () => {
    // Given a file with locations: [] and no rows anywhere. Deleting the
    // fresh Home would remove the household's only location.
    const client = makeClient()

    // When the user imports it with clear
    await importCloudData(emptyPayload(), 'clear', client as never)

    // Then nothing is deleted
    expect(mutations(client)).not.toContain('DeleteLocation')
  })

  it('user restoring a cloud backup with clear keeps the fresh Home when a row of the file went there', async () => {
    // Given a cloud backup with one log that has no location: it goes to
    // the fresh Home
    const client = makeClient()
    const file = cloudBackup()
    file.inventoryLogs = [...file.inventoryLogs, makeInventoryLog('log-none')]

    // When the user imports it with clear
    await importCloudData(file, 'clear', client as never)

    // Then the fresh Home is kept, because it holds that log
    expect(
      sent(client, 'logs').map((l) => [l.id, l.locationId]),
    ).toContainEqual(['log-none', 'cloud_home'])
    expect(mutations(client)).not.toContain('DeleteLocation')
  })

  // One row of each kind, alone at the fresh Home, keeps it. A row at
  // 'local' with no 'local' location row is moved to the fresh Home too.
  for (const [kind, addRow] of [
    [
      'a stock row',
      (file: ExportPayload) => {
        file.itemStocks = [
          ...(file.itemStocks ?? []),
          { id: 's-home', itemId: 'item-1', locationId: 'local' },
        ]
      },
    ],
    [
      'a cart',
      (file: ExportPayload) => {
        file.shoppingCarts = [
          ...file.shoppingCarts,
          makeShoppingCart('local:vendor_9'),
        ]
      },
    ],
  ] as const) {
    it(`user restoring a cloud backup with clear keeps the fresh Home when ${kind} went there`, async () => {
      // Given a cloud backup with that one row at the default location
      const client = makeClient()
      const file = cloudBackup()
      addRow(file)

      // When the user imports it with clear
      await importCloudData(file, 'clear', client as never)

      // Then the fresh Home holds it and is kept
      expect(mutations(client)).not.toContain('DeleteLocation')
    })
  }

  it('user whose clear import fails part way has the fresh Home left alone', async () => {
    // Given a cloud backup whose stock batch fails
    const client = makeClient({ failOn: 'BulkCreateItemStocks' })

    // When the user imports it with clear
    await expect(
      importCloudData(cloudBackup(), 'clear', client as never),
    ).rejects.toThrow('BulkCreateItemStocks failed')

    // Then the fresh Home is not deleted: the import did not finish
    expect(mutations(client)).not.toContain('DeleteLocation')
  })

  it('user whose empty Home cannot be deleted is still told the import worked', async () => {
    // Given the delete of the fresh Home fails
    const client = makeClient({ failOn: 'DeleteLocation' })

    // When the user imports a cloud backup with clear
    const result = importCloudData(cloudBackup(), 'clear', client as never)

    // Then the import resolves: every row was written. The empty Home stays.
    await expect(result).resolves.toEqual({
      skipped: { locationNames: [], rowCount: 0 },
    })
    expect(mutations(client)).toContain('DeleteLocation')
  })

  // ── Owner decision of 2026-11-17 (option B): show the restored pantry ──
  //
  // A `skip` or `replace` restore of a cloud backup into a new household
  // writes the backup's locations beside the household's fresh, empty "Home".
  // The active location stays on that "Home", so the pantry looks empty. When
  // the active location holds no stock row after the import, the import says
  // which location to show instead: the backup's first by `order`. Nothing is
  // deleted.

  // The same cloud backup, with its rows listed in the OPPOSITE order to their
  // `order` field. So "the first row of the file" (Garage) and "the first
  // location by order" (Kitchen) are different answers.
  function cloudBackupListedOutOfOrder(): ExportPayload {
    const file = cloudBackup()
    file.locations = [
      { id: 'loc_b', name: 'Garage', order: 1 },
      { id: 'loc_a', name: 'Kitchen', order: 0 },
    ]
    return file
  }

  const stockReads = (client: ReturnType<typeof makeClient>) =>
    client.calls.filter((c) => c.op === 'ItemStockIdsAtLocation')

  for (const strategy of ['skip', 'replace'] as const) {
    it(`user restoring a cloud backup with ${strategy} while on an empty Home is moved to the backup's first location`, async () => {
      // Given the active location is the household's fresh Home, with no
      // stock row there after the import
      const client = makeClient({ stockAt: { cloud_home: 0 } })

      // When the user restores a cloud backup
      const result = await importCloudData(
        cloudBackupListedOutOfOrder(),
        strategy,
        client as never,
        { activeLocationId: 'cloud_home' },
      )

      // Then the import names the backup's first location BY ORDER
      expect(result.switchToLocationId).toBe('loc_a')
      // And the Home was read AFTER the last write, not before
      const ops = client.calls.map((c) => c.op)
      expect(stockReads(client).map((c) => c.variables)).toEqual([
        { locationId: 'cloud_home' },
      ])
      expect(ops.lastIndexOf('ItemStockIdsAtLocation')).toBeGreaterThan(
        Math.max(
          ops.lastIndexOf('BulkCreateItemStocks'),
          ops.lastIndexOf('BulkUpsertItemStocks'),
        ),
      )
      // And nothing is deleted
      expect(mutations(client)).not.toContain('DeleteLocation')
    })
  }

  it('user restoring a cloud backup while on a location that holds stock stays there', async () => {
    // Given the active location holds one stock row after the import
    const client = makeClient({ stockAt: { cloud_home: 1 } })

    // When the user restores a cloud backup with skip
    const result = await importCloudData(
      cloudBackupListedOutOfOrder(),
      'skip',
      client as never,
      { activeLocationId: 'cloud_home' },
    )

    // Then the import names no location to switch to
    expect(Object.keys(result)).not.toContain('switchToLocationId')
    // And it did look: the answer came from the stock read
    expect(stockReads(client)).toHaveLength(1)
  })

  it('user restoring a backup with no locations stays where they are', async () => {
    // Given a file with `locations: []` (it still has an `itemStocks` key, so
    // no dialog is needed), and an empty active location
    const client = makeClient({ stockAt: { cloud_home: 0 } })
    const file = emptyPayload({ items: [makeItem('item-1', 'Milk')] })

    // When the user imports it with skip
    const result = await importCloudData(file, 'skip', client as never, {
      activeLocationId: 'cloud_home',
    })

    // Then there is nowhere to switch to, and nothing was read for it
    expect(Object.keys(result)).not.toContain('switchToLocationId')
    expect(stockReads(client)).toEqual([])
  })

  it('user restoring a backup whose first location is the active one stays there', async () => {
    // Given the backup's first location by order IS the active location (a
    // same-household backup), and it is empty after the import
    const client = makeClient({ stockAt: { loc_a: 0 } })

    // When the user restores it with replace
    const result = await importCloudData(
      cloudBackupListedOutOfOrder(),
      'replace',
      client as never,
      { activeLocationId: 'loc_a' },
    )

    // Then there is no switch: it would show the same location
    expect(Object.keys(result)).not.toContain('switchToLocationId')
  })

  it('user restoring with clear is never switched: decision 6 handles the Home', async () => {
    // Given an active location that would count as empty
    const client = makeClient({ stockAt: { cloud_home: 0 } })

    // When the user restores a cloud backup with clear
    const result = await importCloudData(
      cloudBackupListedOutOfOrder(),
      'clear',
      client as never,
      { activeLocationId: 'cloud_home' },
    )

    // Then the empty fresh Home is deleted as before, and no switch is named
    // or looked up. The provider moves off a deleted location by itself.
    expect(
      client.calls
        .filter((c) => c.op === 'DeleteLocation')
        .map((c) => c.variables),
    ).toEqual([{ id: 'cloud_home' }])
    expect(Object.keys(result)).not.toContain('switchToLocationId')
    expect(stockReads(client)).toEqual([])
  })

  it('user importing a local file is not switched: they picked the location in the dialog', async () => {
    // Given a local file (it needs "Import into which location?"), the user
    // picked the Garage, and the active Home is empty after the import
    const client = makeClient({ stockAt: { cloud_home: 0 } })

    // When the user imports it with skip
    const result = await importCloudData(localFile(), 'skip', client as never, {
      target: { locationId: 'cloud_garage' },
      activeLocationId: 'cloud_home',
    })

    // Then no switch is named, and the active location is not even read
    expect(Object.keys(result)).not.toContain('switchToLocationId')
    expect(stockReads(client)).toEqual([])
  })

  it('user whose empty-check fails is still told the import worked, and stays put', async () => {
    // Given the stock read of the active location fails
    const client = makeClient({ stockError: new Error('network down') })

    // When the user restores a cloud backup with skip
    const result = importCloudData(
      cloudBackupListedOutOfOrder(),
      'skip',
      client as never,
      { activeLocationId: 'cloud_home' },
    )

    // Then the import resolves without a switch: every row is written
    await expect(result).resolves.toEqual({
      skipped: { locationNames: [], rowCount: 0 },
    })
    expect(Object.keys(await result)).not.toContain('switchToLocationId')
    expect(stockReads(client)).toHaveLength(1)
  })

  it('refuses a file that needs a location when none was picked, before any call', async () => {
    const client = makeClient()
    await expect(
      importCloudData(localFile(), 'skip', client as never),
    ).rejects.toThrow('needs a target location')
    expect(client.calls).toEqual([])
  })
  // Households H6 task J.5, owner decision O33-A: one activity row per
  // import. The web sends `recordImport` once, after the last batch, with the
  // number of rows of each kind it sent.
  describe('the finished import is logged once (O33-A)', () => {
    // The variable that carries each kind's rows in its bulk mutation
    const VARIABLE_OF: Record<string, string> = {
      items: 'items',
      tags: 'tags',
      tagTypes: 'tagTypes',
      vendors: 'vendors',
      recipes: 'recipes',
      shelves: 'shelves',
      locations: 'locations',
      itemStocks: 'itemStocks',
      inventoryLogs: 'logs',
      shoppingCarts: 'carts',
      cartItems: 'cartItems',
      locationNotes: 'notes',
    }

    const recorded = (client: ReturnType<typeof makeClient>) =>
      client.calls
        .filter((c) => c.kind === 'mutate' && c.op === 'RecordImport')
        .map((c) => (c.variables as { counts: Record<string, number> }).counts)

    for (const strategy of ['skip', 'replace', 'clear'] as const) {
      it(`user's ${strategy} import is logged once, with the rows it sent, after the last batch`, async () => {
        // Given a clean check
        const client = makeClient()

        // When the user imports a file with a new item and two locations
        await importCloudData(localFile(), strategy, client as never, {
          target: { locationId: 'cloud_home' },
        })

        // Then one RecordImport was sent
        const counts = recorded(client)
        expect(counts).toHaveLength(1)
        // And each count is the number of rows the bulk mutations sent
        const expected = Object.fromEntries(
          Object.entries(VARIABLE_OF).map(([kind, variable]) => [
            kind,
            sent(client, variable).length,
          ]),
        )
        expect(counts[0]).toEqual(expected)
        // Which is not all zeros: the file's item and stock rows were sent
        expect(counts[0]?.items).toBe(1)
        expect(counts[0]?.itemStocks).toBe(2)
        // And it came after every bulk mutation
        const ops = mutations(client)
        const lastBulk = ops.reduce(
          (last, op, i) => (op.startsWith('Bulk') ? i : last),
          -1,
        )
        expect(lastBulk).toBeGreaterThanOrEqual(0)
        expect(ops.indexOf('RecordImport')).toBeGreaterThan(lastBulk)
      })
    }

    it('user whose import worked is not told it failed when the log cannot be written', async () => {
      // Given recordImport fails (a network error, or a role change)
      const client = makeClient({ failOn: 'RecordImport' })

      // When the user imports, then the import still resolves: the rows are
      // written, and the log row is not data (O33-A)
      await expect(
        importCloudData(localFile(), 'skip', client as never, {
          target: { locationId: 'cloud_home' },
        }),
      ).resolves.toEqual({ skipped: { locationNames: [], rowCount: 0 } })
      expect(mutations(client)).toContain('RecordImport')
      // And the cache was still refreshed after it
      expect(client.resetStore).toHaveBeenCalledOnce()
    })

    it('an import that fails in a batch is not logged', async () => {
      // Given the item batch is refused
      const client = makeClient({ failOn: 'BulkCreateItems' })

      await expect(
        importCloudData(localFile(), 'skip', client as never, {
          target: { locationId: 'cloud_home' },
        }),
      ).rejects.toBeDefined()

      // Then nothing was logged: the import did not finish
      expect(recorded(client)).toEqual([])
    })
  })
})

describe('importErrorKind (households H4 decision T17)', () => {
  const forbidden = () =>
    new CombinedGraphQLErrors({
      errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
    })

  it('tells the four messages apart', () => {
    expect(importErrorKind(new ImportRefusedError('role'), 'skip')).toBe('role')
    expect(
      importErrorKind(new ImportRefusedError('anotherHousehold'), 'clear'),
    ).toBe('forbidden')
    expect(importErrorKind(forbidden(), 'skip')).toBe('forbidden')
    expect(importErrorKind(forbidden(), 'clear')).toBe('forbiddenAfterClear')
    expect(importErrorKind(new Error('Failed to fetch'), 'skip')).toBe('other')
  })

  it('tells a refused location tree apart (sub-locations PR W1b)', () => {
    const refusal = (extensions: Record<string, unknown>) =>
      new CombinedGraphQLErrors({
        errors: [
          {
            message: 'x',
            extensions: { code: 'BAD_USER_INPUT', ...extensions },
          },
        ],
      })
    const deep = refusal({
      reason: 'LOCATION_TREE_TOO_DEEP',
      locationName: 'House',
      depth: 3,
    })
    expect(importErrorKind(deep, 'skip')).toBe('treeTooDeep')
    expect(importTreeRefusal(deep)).toEqual({
      reason: 'LOCATION_TREE_TOO_DEEP',
      locationName: 'House',
      depth: 3,
    })
    expect(importErrorKind(refusal({ reason: 'LOCATION_CYCLE' }), 'skip')).toBe(
      'treeCycle',
    )
    expect(importTreeRefusal(new Error('Failed to fetch'))).toBeNull()
  })
})

describe('fetchImportTargetLocations (households H4 task E.4, step 3)', () => {
  it('lists the locations the caller can write, by order, and leaves out a viewer location', async () => {
    // Given three locations, the caller only a viewer of the Garage, and the
    // Shed deleted since the list was read
    const query = vi.fn(
      async ({ query: doc }: { query: unknown; variables?: unknown }) =>
        opNameOf(doc) === 'ImportCheck'
          ? {
              data: {
                importCheck: {
                  ...CLEAN_IMPORT_CHECK,
                  blockedLocationIds: ['cloud_garage'],
                  missingLocationIds: ['cloud_shed'],
                },
              },
            }
          : {
              data: {
                locations: [
                  { id: 'cloud_home', name: 'Home', order: 0 },
                  { id: 'cloud_garage', name: 'Garage', order: 1 },
                  { id: 'cloud_shed', name: 'Shed', order: 2 },
                ],
              },
            },
    )

    // When the dialog's list is read
    const result = await fetchImportTargetLocations({ query } as never)

    // Then only Home is offered
    expect(result).toEqual([{ id: 'cloud_home', name: 'Home' }])
    // And every listed location was asked about, as a reference
    const check = query.mock.calls.find(
      (call) => opNameOf(rowAt(call).query) === 'ImportCheck',
    )
    expect(rowAt(defined(check, 'the ImportCheck call')).variables).toEqual({
      ids: { locationRefs: ['cloud_home', 'cloud_garage', 'cloud_shed'] },
      forClear: false,
    })
  })
})

// The "Active here" switch (`ItemStock.isActive`) in a backup file. A file
// written before the switch has no value; it gets the old rule, `target !== 0`
// (`isStockActive`), so an old backup restores with the meaning it had. A file
// written after keeps its stored value, whatever the target is. Each fixture
// pairs target 0 with target 5 AND a stored value against its target: with only
// "no value" rows, "derive where missing" and "derive everywhere" give the same
// answer.
describe('the Active here switch in a backup file', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  function stockRow(
    id: string,
    targetQuantity: number,
    extra: Record<string, unknown> = {},
  ) {
    return {
      id,
      itemId: `item-${id}`,
      locationId: 'local',
      targetQuantity,
      refillThreshold: 0,
      packedQuantity: 1,
      unpackedQuantity: 0,
      createdAt: new Date('2026-05-01T00:00:00.000Z'),
      updatedAt: new Date('2026-05-01T00:00:00.000Z'),
      ...extra,
    }
  }

  const ROWS = [
    stockRow('old-no-target', 0),
    stockRow('old-target-five', 5),
    stockRow('new-off-with-target', 5, { isActive: false }),
    stockRow('new-on-no-target', 0, { isActive: true }),
  ]

  async function storedIsActive(id: string): Promise<unknown> {
    return (await db.itemStocks.get(id))?.isActive
  }

  it('user restoring an old local backup keeps each row’s meaning, and a new backup keeps its switch', async () => {
    // Given a backup with two rows from before the switch and two after
    const payload = emptyPayload({
      items: ROWS.map((r) => makeItem(r.itemId, r.itemId)),
      itemStocks: ROWS,
      locations: [
        {
          id: 'local',
          name: 'My Home',
          order: 0,
          isDefault: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    })

    // When restoring it in local mode
    await importLocalData(payload, 'clear')

    // Then the old rows get the old rule, written out as a boolean
    expect(await storedIsActive('old-no-target')).toBe(false)
    expect(await storedIsActive('old-target-five')).toBe(true)
    // And the new rows keep their stored value
    expect(await storedIsActive('new-off-with-target')).toBe(false)
    expect(await storedIsActive('new-on-no-target')).toBe(true)
  })

  it('user restoring a pre-v15 backup gets the old rule on the stock built from each item', async () => {
    // Given a pre-v15 backup: stock still inline on the item
    const payload = emptyPayload({
      items: [
        { ...makeItem('no-target', 'Tissue'), targetQuantity: 0 },
        { ...makeItem('target-nine', 'Milk'), targetQuantity: 9 },
      ],
    })

    await importLocalData(payload, 'skip')

    const byItem = async (itemId: string) =>
      (await db.itemStocks.where('itemId').equals(itemId).first())?.isActive
    expect(await byItem('no-target')).toBe(false)
    expect(await byItem('target-nine')).toBe(true)
  })

  it('a cloud import sends each row’s switch: the old rule for an old row, the stored value for a new one', () => {
    const sent = ROWS.map((r) => toItemStockInput(r).isActive)

    expect(sent).toEqual([false, true, false, true])
  })

  it('a cloud import of an Apollo row with a null switch uses the old rule', () => {
    // JSON writes a missing optional field as null on a cloud backup
    expect(
      toItemStockInput({ ...stockRow('a', 0), isActive: null }).isActive,
    ).toBe(false)
    expect(
      toItemStockInput({ ...stockRow('b', 5), isActive: null }).isActive,
    ).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// fetchExistingData and catalog names (plan task W.1)
// ---------------------------------------------------------------------------

// The conflict check compares an incoming row with these rows, and W.5 makes
// it compare every name in the `names` maps. A cloud row must therefore carry a
// MAP, not the GraphQL list of pairs. The mocks carry pairs, the way the
// results look since task W.4 selects `names`.
describe('fetchExistingData gives every catalog row a names map', () => {
  const pairs = [
    { __typename: 'LocalizedName', lang: 'en', value: 'Milk' },
    { __typename: 'LocalizedName', lang: 'tw', value: '牛奶' },
  ]

  it('turns the GraphQL pairs of cloud rows into maps', async () => {
    const row = { id: 'x', name: 'Milk', names: pairs }
    const client = {
      query: vi.fn().mockResolvedValue({
        data: {
          items: [
            {
              ...row,
              tagIds: [],
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          tags: [{ ...row, typeId: 't' }],
          tagTypes: [{ ...row, color: 'blue' }],
          vendors: [row],
          recipes: [{ ...row, items: [] }],
          inventoryLogs: [],
          allCarts: [],
          allCartItems: [],
          shelves: [{ ...row, type: 'selection', order: 0 }],
        },
      }),
    }

    const existing = await fetchExistingData({
      mode: 'cloud',
      client: client as unknown as ApolloClient,
    })

    for (const rows of [
      existing.items,
      existing.tags,
      existing.tagTypes,
      existing.vendors,
      existing.recipes,
      existing.shelves,
    ]) {
      expect(rows[0]?.names?.tw).toBe('牛奶')
    }
  })

  it('gives local rows with no map one built from the old name', async () => {
    // Given a tag written straight to Dexie with no map (an E2E seed)
    await db.tags.clear()
    await db.tags.add({ id: 'tag-1', name: '乳製品', typeId: 'tt-1' })

    // When the import reads what is already there
    const existing = await fetchExistingData({ mode: 'local' })

    // Then the tag has a map
    expect(existing.tags[0]?.names).toEqual({ tw: '乳製品' })
    await db.tags.clear()
  })
})

// ---------------------------------------------------------------------------
// Catalog names in a backup file (catalog names plan, task W.5)
// ---------------------------------------------------------------------------

describe('import — catalog name maps', () => {
  beforeEach(clearAllTables)
  afterEach(clearAllTables)

  it('user can import an old backup with no names maps, and every row gets a map from its name', async () => {
    // Given a file from before names maps: `name` and units only
    const payload = emptyPayload({
      items: [{ ...makeItem('item-1', '牛奶'), packageUnit: 'bottle' }],
      tagTypes: [makeTagType('type-1', 'Category')],
      tags: [makeTag('tag-1', '冷藏', 'type-1')],
      vendors: [makeVendor('vendor-1', 'Costco')],
      shelves: [
        {
          id: 'shelf-1',
          name: 'Breakfast',
          type: 'selection',
          order: 0,
          itemIds: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    })

    for (const strategy of ['skip', 'replace', 'clear'] as const) {
      // When importing it locally
      await clearAllTables()
      await importLocalData(payload, strategy)

      // Then the STORED rows (read without the read boundary) carry a map
      const item = defined(await db.items.get('item-1'), 'item-1')
      expect(item.names).toEqual({ tw: '牛奶' })
      expect(item.packageUnitNames).toEqual({ en: 'bottle' })
      expect(item.measurementUnitNames).toEqual({})
      expect((await db.tags.get('tag-1'))?.names).toEqual({ tw: '冷藏' })
      expect((await db.tagTypes.get('type-1'))?.names).toEqual({
        en: 'Category',
      })
      expect((await db.vendors.get('vendor-1'))?.names).toEqual({
        en: 'Costco',
      })
      expect((await db.shelves.get('shelf-1'))?.names).toEqual({
        en: 'Breakfast',
      })
      // And the old name stays the mirror
      expect(item.name).toBe('牛奶')
    }
  })

  it('user can replace stored rows with an old backup, and each replaced row gets a map from the file name', async () => {
    // Given stored rows with the SAME ids as the file, and other names, so
    // `replace` writes them in its upsert pass (`toUpsert`, `bulkPut`)
    const old = { names: { en: 'Old' }, name: 'Old' }
    await db.items.put({ ...makeItem('item-1', 'Old'), ...old } as never)
    await db.tagTypes.put({ ...makeTagType('type-1', 'Old'), ...old } as never)
    await db.tags.put({ ...makeTag('tag-1', 'Old', 'type-1'), ...old } as never)
    await db.vendors.put({ ...makeVendor('vendor-1', 'Old'), ...old } as never)
    await db.shelves.put({
      id: 'shelf-1',
      type: 'selection',
      order: 0,
      itemIds: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      ...old,
    } as never)

    // When an old file (no maps) with the same ids is imported with replace
    const payload = emptyPayload({
      items: [makeItem('item-1', '牛奶')],
      tagTypes: [makeTagType('type-1', '類別')],
      tags: [makeTag('tag-1', '冷藏', 'type-1')],
      vendors: [makeVendor('vendor-1', '好市多')],
      shelves: [
        {
          id: 'shelf-1',
          name: '早餐',
          type: 'selection',
          order: 0,
          itemIds: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    })
    await importLocalData(payload, 'replace')

    // Then each STORED row holds a map built from the file's name, not the
    // old map and not no map at all
    expect((await db.items.get('item-1'))?.names).toEqual({ tw: '牛奶' })
    expect((await db.tagTypes.get('type-1'))?.names).toEqual({ tw: '類別' })
    expect((await db.tags.get('tag-1'))?.names).toEqual({ tw: '冷藏' })
    expect((await db.vendors.get('vendor-1'))?.names).toEqual({ tw: '好市多' })
    expect((await db.shelves.get('shelf-1'))?.names).toEqual({ tw: '早餐' })
  })

  it('user sees 牛奶 after restoring a TW backup locally: the map and the TW mirror are kept', async () => {
    // Given a TW user's backup row with both names and the TW mirror
    const payload = emptyPayload({
      items: [
        {
          ...makeItem('item-1', '牛奶'),
          names: { en: 'Milk', tw: '牛奶' },
          packageUnit: '瓶',
          packageUnitNames: { en: 'bottle', tw: '瓶' },
        },
      ],
    })

    // When importing it locally
    await importLocalData(payload, 'clear')

    // Then both names are stored, and the mirror the screens show is 牛奶
    const item = defined(await db.items.get('item-1'), 'item-1')
    expect(item.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(item.name).toBe('牛奶')
    expect(item.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(item.packageUnit).toBe('瓶')
  })

  it('user gets a name conflict when a TW name in the file matches the TW name of an existing EN row', () => {
    // Given an existing item stored as "Milk" with both names
    const existing = emptyExisting({
      items: [
        {
          ...makeItem('item-existing', 'Milk'),
          names: { en: 'Milk', tw: '牛奶' },
        },
      ],
    })

    // When a file holds another item named 牛奶 only (no map)
    const payload = emptyPayload({ items: [makeItem('item-new', ' 牛奶 ')] })
    const summary = detectConflicts(payload, existing, 'en')

    // Then it is a name conflict
    expect(summary.items).toHaveLength(1)
    expect(rowAt(summary.items).matchReasons).toEqual(['name'])
  })

  it('user gets a name conflict when any name in the file map matches an existing name', () => {
    // Given an existing tag stored with its EN name only, no map
    const existing = emptyExisting({ tags: [makeTag('tag-old', 'dairy')] })

    // When the file's tag is shown as 乳製品, with "Dairy" in its map
    const payload = emptyPayload({
      tags: [
        {
          ...makeTag('tag-new', '乳製品'),
          names: { en: 'Dairy', tw: '乳製品' },
        },
      ],
    })
    const summary = detectConflicts(payload, existing, 'en')

    // Then it is a name conflict (case is ignored)
    expect(summary.tags).toHaveLength(1)
    expect(rowAt(summary.tags).matchReasons).toEqual(['name'])
  })

  // Catalog names task D.3: ConflictDialog shows `ConflictEntry.name`, so it
  // is the file row's name in the app language, not its mirror.
  it('user sees a conflicting row by its name in the app language', () => {
    // Given a stored tag 乳製品 and a file tag with both names, mirror EN
    const existing = emptyExisting({ tags: [makeTag('tag-old', '乳製品')] })
    const payload = emptyPayload({
      tags: [
        {
          ...makeTag('tag-new', 'Dairy'),
          names: { en: 'Dairy', tw: '乳製品' },
        },
      ],
    })

    // Then a TW app names it 乳製品 and an EN app names it Dairy
    expect(rowAt(detectConflicts(payload, existing, 'tw').tags).name).toBe(
      '乳製品',
    )
    expect(rowAt(detectConflicts(payload, existing, 'en').tags).name).toBe(
      'Dairy',
    )
  })

  it('user sees a conflicting row with one name in both languages', () => {
    // Given a file item with an EN name only, conflicting by id
    const existing = emptyExisting({ items: [makeItem('item-1', 'Milk')] })
    const payload = emptyPayload({
      items: [{ ...makeItem('item-1', 'Milk'), names: { en: 'Milk' } }],
    })

    // Then a TW app still names it Milk
    expect(rowAt(detectConflicts(payload, existing, 'tw').items).name).toBe(
      'Milk',
    )
  })

  // Catalog names task D.5 (owner decision 2026-11-30): a cloud import sends
  // EVERY map the file row holds. Until D.5 a row whose mirror was TW went
  // with `name` only, so its EN name was lost (plan, *As built (W.5)*).
  function cloudClient(existingItems: unknown[] = []) {
    const mutate = vi.fn().mockResolvedValue({})
    const client = {
      mutate,
      resetStore: vi.fn().mockResolvedValue(undefined),
      query: vi.fn().mockResolvedValue({
        data: {
          items: existingItems,
          // The "Home" a `clear` makes (`fetchHomeAfterClear`)
          locations: [{ id: 'home', name: 'Home', order: 0 }],
          tags: [],
          tagTypes: [],
          vendors: [],
          recipes: [],
          inventoryLogs: [],
          shoppingCarts: [],
          allCartItems: [],
          importCheck: CLEAN_IMPORT_CHECK,
          shelves: [],
        },
      }),
    }
    return { mutate, client }
  }

  // Every item input the import sent, by id, from every items batch
  function sentItems(mutate: ReturnType<typeof vi.fn>) {
    const rows = mutate.mock.calls.flatMap(
      (c) =>
        ((c[0] as { variables?: { items?: unknown[] } }).variables?.items ??
          []) as Array<Record<string, unknown>>,
    )
    return new Map(rows.map((row) => [row.id, row]))
  }

  const twMirroredMilk = {
    ...makeItem('item-tw', '牛奶'),
    names: { en: 'Milk', tw: '牛奶' },
    packageUnit: '瓶',
    packageUnitNames: { en: 'bottle', tw: '瓶' },
  }

  it('user restores a row with a TW mirror into cloud and keeps both names (clear)', async () => {
    // Given a backup with a TW-mirrored item, an EN-mirrored item and an old
    // item with no map
    const payload = emptyPayload({
      items: [
        twMirroredMilk,
        {
          ...makeItem('item-en', 'Eggs'),
          names: { en: 'Eggs', tw: '雞蛋' },
        },
        makeItem('item-old', 'Rice'),
      ],
    })
    const { mutate, client } = cloudClient()

    // When importing it into an emptied cloud household
    await importCloudData(payload, 'clear', client as never)

    // Then the new rows carry both names and both unit names
    const byId = sentItems(mutate)
    expect(byId.get('item-tw')).toMatchObject({
      name: '牛奶',
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
      packageUnit: '瓶',
      packageUnitNames: [
        { lang: 'en', value: 'bottle' },
        { lang: 'tw', value: '瓶' },
      ],
    })
    expect(byId.get('item-en')).toMatchObject({
      names: [
        { lang: 'en', value: 'Eggs' },
        { lang: 'tw', value: '雞蛋' },
      ],
    })
    // The old row sends `name` only, so a replaced row keeps its other language
    expect(
      Object.keys(defined(byId.get('item-old'), 'item-old')),
    ).not.toContain('names')
  })

  it('user replaces a stored row with a TW mirror, and the file map is applied', async () => {
    // Given a cloud row with the same id, stored as { en: 'Whole milk', tw: '牛奶' }
    const stored = {
      ...makeItem('item-tw', '牛奶'),
      names: [
        { lang: 'en', value: 'Whole milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    }
    const { mutate, client } = cloudClient([stored])

    // When the file row { en: 'Milk', tw: '牛奶' } replaces it
    await importCloudData(
      emptyPayload({ items: [twMirroredMilk] }),
      'replace',
      client as never,
    )

    // Then the write carries the file's whole map, so the server stores
    // { en: 'Milk', tw: '牛奶' } (it writes the whole map it is sent)
    expect(sentItems(mutate).get('item-tw')).toMatchObject({
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    })
  })
})
