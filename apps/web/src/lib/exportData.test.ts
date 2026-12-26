import {
  ApolloClient,
  ApolloLink,
  type FetchResult,
  InMemoryCache,
  Observable,
} from '@apollo/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  AllCartItemsDocument,
  AllItemStocksDocument,
  GetItemsDocument,
  GetLocationsDocument,
  GetRecipesDocument,
  GetShelvesDocument,
  GetTagsDocument,
  GetTagTypesDocument,
  GetVendorsDocument,
  InventoryLogsDocument,
  ShoppingCartsDocument,
} from '@/generated/graphql'
import { cloudNames } from '@/test/cloudFixtures'
import {
  buildExportPayload,
  fetchCloudPayload,
  fetchLocalPayload,
  sanitiseCloudPayload,
} from './exportData'

describe('buildExportPayload', () => {
  it('includes version and exportedAt', () => {
    const payload = buildExportPayload({
      items: [],
      tags: [],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    })

    expect(payload.version).toBe(1)
    expect(payload.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('passes all entity arrays through', () => {
    const payload = buildExportPayload({
      items: [{ id: '1', name: 'Milk' }],
      tags: [{ id: 't1' }],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    })

    expect(payload.items).toHaveLength(1)
    expect(payload.tags).toHaveLength(1)
  })

  it('buildExportPayload includes shoppingCarts and cartItems fields', () => {
    const payload = buildExportPayload({
      items: [],
      tags: [],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [
        {
          id: 'cart-1',
          status: 'active',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      cartItems: [
        { id: 'ci-1', cartId: 'cart-1', itemId: 'item-1', quantity: 2 },
      ],
      shelves: [],
    })
    expect(payload.shoppingCarts).toHaveLength(1)
    expect(payload.cartItems).toHaveLength(1)
  })
})

describe('fetchLocalPayload — local (Dexie) export', () => {
  beforeEach(async () => {
    await db.shoppingCarts.clear()
    await db.cartItems.clear()
    await db.items.clear()
    await db.vendors.clear()
  })

  it('user can export when shopping carts exist', async () => {
    // Given permanent shopping carts (v13 model: id only, NO `status` field)
    // plus cart items belonging to them
    await db.shoppingCarts.bulkPut([
      { id: 'vendor-1' },
      {
        id: 'no-vendor',
        lastPurchasedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ] as never)
    await db.cartItems.bulkPut([
      { id: 'ci-1', cartId: 'vendor-1', itemId: 'item-1', quantity: 2 },
      { id: 'ci-2', cartId: 'no-vendor', itemId: 'item-2', quantity: 1 },
    ] as never)

    // When the local export payload is fetched
    // (must NOT throw a Dexie SchemaError — `status` index was removed in v13)
    const payload = await fetchLocalPayload()

    // Then both permanent carts and their cart items are included
    expect(payload.shoppingCarts).toHaveLength(2)
    expect(
      (payload.cartItems as Array<{ id: string }>).map((ci) => ci.id),
    ).toEqual(expect.arrayContaining(['ci-1', 'ci-2']))
    expect(payload.cartItems).toHaveLength(2)
  })

  // Catalog templates plan task L2.5: a new file says every row's links,
  // `[]` for none, so a restore with `replace` can take a link away
  it('user can export item and vendor links in a local backup', async () => {
    // Given an item with a list, an item from before Dexie v25 (only a
    // Wikidata URL) and a vendor with no list
    await db.items.bulkPut([
      {
        id: 'item-1',
        name: 'Milk',
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        links: [
          {
            url: 'https://www.wikidata.org/wiki/Q8495',
            title: 'Cow milk',
          },
        ],
        wikidataUrl: 'https://www.wikidata.org/wiki/Q8495',
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
      {
        id: 'item-2',
        name: 'Rice',
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        wikidataUrl: 'https://www.wikidata.org/wiki/Q5090',
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
    ])
    await db.vendors.put({ id: 'v-1', name: 'Costco', createdAt: new Date(0) })

    // When the local export payload is fetched
    const payload = await fetchLocalPayload()

    // Then every item and vendor row says its links
    const items = payload.items as Array<{ id: string; links?: unknown }>
    // with its title (plan PR L2c)
    expect(items.find((i) => i.id === 'item-1')?.links).toEqual([
      { url: 'https://www.wikidata.org/wiki/Q8495', title: 'Cow milk' },
    ])
    expect(items.find((i) => i.id === 'item-2')?.links).toEqual([
      { url: 'https://www.wikidata.org/wiki/Q5090' },
    ])
    expect((payload.vendors[0] as { links?: unknown }).links).toEqual([])
  })

  it('only exports cart items belonging to existing carts', async () => {
    // Given a cart plus an orphan cart item pointing at a non-existent cart
    await db.shoppingCarts.bulkPut([{ id: 'vendor-1' }] as never)
    await db.cartItems.bulkPut([
      { id: 'ci-1', cartId: 'vendor-1', itemId: 'item-1', quantity: 2 },
      { id: 'orphan', cartId: 'deleted-cart', itemId: 'item-9', quantity: 1 },
    ] as never)

    // When the local export payload is fetched
    const payload = await fetchLocalPayload()

    // Then only the cart item scoped to an existing cart is exported
    expect(payload.cartItems).toHaveLength(1)
    expect((payload.cartItems[0] as { id: string }).id).toBe('ci-1')
  })
})

describe('fetchLocalPayload — item stock and locations (v15 split)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.locations.clear()
  })

  it('user can export a multi-location pantry with its stock', async () => {
    // Given two locations, one item, and a stock row in each location
    const now = new Date('2026-02-01T00:00:00.000Z')
    await db.locations.bulkPut([
      {
        id: 'local',
        name: 'My Home',
        order: 0,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'office',
        name: 'Office',
        order: 1,
        isDefault: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
    await db.items.put({
      id: 'item-1',
      name: 'Milk',
      tagIds: [],
      // The stock CONFIGURATION half. v16 moved these back onto the Item
      // (src/db/index.ts:457), so they are exported from `items`, not from
      // `itemStocks`.
      targetUnit: 'package',
      consumeAmount: 1,
      packageUnit: 'bottle',
      createdAt: now,
      updatedAt: now,
    })
    await db.itemStocks.bulkPut([
      {
        id: 'stock-home',
        itemId: 'item-1',
        locationId: 'local',
        targetQuantity: 4,
        refillThreshold: 1,
        packedQuantity: 3,
        unpackedQuantity: 0,
        dueDate: new Date('2026-03-01T00:00:00.000Z'),
        // Off here with a target of 4: the switch must travel in the file,
        // because the old rule (target 0 is off) would read this row as on
        isActive: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'stock-office',
        itemId: 'item-1',
        locationId: 'office',
        targetQuantity: 1,
        refillThreshold: 0,
        packedQuantity: 2,
        unpackedQuantity: 0,
        createdAt: now,
        updatedAt: now,
      },
    ])

    // When the local export payload is fetched
    const payload = await fetchLocalPayload()

    // Then both locations and both stock rows are exported
    expect(
      (payload.locations ?? []).map((l) => (l as { id: string }).id),
    ).toEqual(expect.arrayContaining(['local', 'office']))
    const stocks = (payload.itemStocks ?? []) as Array<Record<string, unknown>>
    expect(stocks).toHaveLength(2)

    // And the stock values that no longer live on the Item survive the export
    const home = stocks.find((s) => s.id === 'stock-home')
    expect(home).toMatchObject({
      itemId: 'item-1',
      locationId: 'local',
      packedQuantity: 3,
      targetQuantity: 4,
      isActive: false,
    })
    expect(home?.dueDate).toBeInstanceOf(Date)

    // And the CONFIGURATION half survives the export on the Item, which is
    // where v16 put it. `packageUnit` was asserted on the stock row until this
    // file was type-checked; a stock row has carried no `packageUnit` since
    // v16, so that assertion only proved Dexie stores unknown extra keys.
    expect(payload.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'item-1',
          targetUnit: 'package',
          consumeAmount: 1,
          packageUnit: 'bottle',
        }),
      ]),
    )
  })
})

describe('sanitiseCloudPayload — strip Apollo/server fields from cloud export', () => {
  it('strips __typename, userId, and familyId from items', () => {
    // Given a raw Apollo item with server-only fields
    const rawItem = {
      __typename: 'Item',
      id: 'item-1',
      name: 'Apple',
      names: cloudNames('Apple'),
      packageUnitNames: cloudNames(null),
      measurementUnitNames: cloudNames(null),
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

    // When sanitising a payload containing this item
    const raw = buildExportPayload({
      items: [rawItem],
      tags: [],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    })
    const clean = sanitiseCloudPayload(raw)

    // Then the item in the clean payload has no server-only fields
    const item = clean.items[0] as Record<string, unknown>
    expect(item).not.toHaveProperty('__typename')
    expect(item).not.toHaveProperty('userId')
    expect(item).not.toHaveProperty('familyId')

    // And the valid fields are preserved
    expect(item.id).toBe('item-1')
    expect(item.name).toBe('Apple')
    expect(item.createdAt).toBe('2026-03-22T22:44:46.927Z')
  })

  it('user can export tags with parentId — parentId is preserved after sanitise', () => {
    // Given a cloud tag payload where one tag has a parentId
    const rawTag = {
      __typename: 'Tag',
      id: 'tag-child',
      name: 'Whole Milk',
      names: cloudNames('Whole Milk'),
      typeId: 'type-1',
      parentId: 'tag-parent',
      userId: 'u1',
    }

    // When building and sanitising a cloud export payload
    const raw = buildExportPayload({
      items: [],
      tags: [rawTag],
      tagTypes: [],
      vendors: [],
      recipes: [],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    })
    const clean = sanitiseCloudPayload(raw)

    // Then parentId survives the sanitise step and server-only fields are removed
    const tag = clean.tags[0] as Record<string, unknown>
    expect(tag.parentId).toBe('tag-parent')
    expect(tag).not.toHaveProperty('__typename')
    expect(tag).not.toHaveProperty('userId')
  })

  it('strips __typename from tags, tagTypes, vendors, recipes', () => {
    const rawTag = {
      __typename: 'Tag',
      id: 'tag-1',
      name: 'Dairy',
      names: cloudNames('Dairy'),
      typeId: 'type-1',
    }
    const rawTagType = {
      __typename: 'TagType',
      id: 'type-1',
      name: 'Category',
      names: cloudNames('Category'),
      color: 'blue',
    }
    const rawVendor = {
      __typename: 'Vendor',
      id: 'vendor-1',
      name: 'Costco',
      names: cloudNames('Costco'),
    }
    const rawRecipe = {
      __typename: 'Recipe',
      id: 'recipe-1',
      name: 'Smoothie',
      names: cloudNames('Smoothie'),
      items: [],
      lastCookedAt: null,
    }

    const raw = buildExportPayload({
      items: [],
      tags: [rawTag],
      tagTypes: [rawTagType],
      vendors: [rawVendor],
      recipes: [rawRecipe],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [],
    })
    const clean = sanitiseCloudPayload(raw)

    expect(clean.tags[0] as Record<string, unknown>).not.toHaveProperty(
      '__typename',
    )
    expect(clean.tagTypes[0] as Record<string, unknown>).not.toHaveProperty(
      '__typename',
    )
    expect(clean.vendors[0] as Record<string, unknown>).not.toHaveProperty(
      '__typename',
    )
    expect(clean.recipes[0] as Record<string, unknown>).not.toHaveProperty(
      '__typename',
    )
  })
})

// ---------------------------------------------------------------------------
// fetchCloudPayload — the cloud backup file
//
// This had NO test before cloud locations PR 4b: every consumer mocks the
// function out (DataModeCard/index.test.tsx, ExportCard/index.test.tsx), so
// nothing exercised the real one.
//
// The fake client answers each of the eleven queries by DOCUMENT IDENTITY. A
// query the fixture does not name resolves to `{}`, which `fetchCloudPayload`
// reads as an empty array — so a missing document shows up as a missing
// entity, never as a thrown error that hides which query was dropped.
// ---------------------------------------------------------------------------

// TWO locations. Cloud rows carry no `isDefault` (households task 3.12).
// With a single location "every location's stock" and "the only location's stock" are the same
// answer, so a one-location fixture cannot tell a correct implementation from
// one that ignores location entirely (root CLAUDE.md, Proving a Test Works).
const CLOUD_LOCATIONS = [
  {
    __typename: 'Location',
    id: 'loc-home',
    name: 'Home',
    order: 0,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    // Selected by `GetLocations` since households H5 task F.1. A backup
    // must not carry it: it is the EXPORTER's role, not the location's.
    myRole: 'organizer',
    dataUpdatedAt: null,
    lastVisitedAt: null,
    parentId: null,
    topLocationId: 'loc-home',
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
  },
  {
    __typename: 'Location',
    id: 'loc-office',
    name: 'Office',
    order: 1,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    // Selected by `GetLocations` since households H5 task F.1. A backup
    // must not carry it: it is the EXPORTER's role, not the location's.
    myRole: 'organizer',
    dataUpdatedAt: null,
    lastVisitedAt: null,
    parentId: null,
    topLocationId: 'loc-office',
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
  },
]

// One stock row in EACH location, with different quantities, so a payload that
// carried only one location's rows would be visible.
const CLOUD_ITEM_STOCKS = [
  {
    __typename: 'ItemStock',
    id: 'stock-home',
    itemId: 'item-1',
    locationId: 'loc-home',
    targetQuantity: 4,
    refillThreshold: 1,
    packedQuantity: 3,
    unpackedQuantity: 0,
    dueDate: '2026-03-01T00:00:00.000Z',
    // Off here with a target of 4. The old rule (target 0 is off) would read
    // it as on, so the export test can tell "the switch was sent" from "the
    // switch was dropped or rebuilt from the target".
    isActive: false,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
  },
  {
    __typename: 'ItemStock',
    id: 'stock-office',
    itemId: 'item-1',
    locationId: 'loc-office',
    targetQuantity: 1,
    refillThreshold: 0,
    packedQuantity: 2,
    unpackedQuantity: 0,
    dueDate: null,
    isActive: true,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
  },
]

const CLOUD_LOGS = [
  {
    __typename: 'InventoryLog',
    id: 'log-1',
    itemId: 'item-1',
    // The log sits at the NON-default location. A payload that lost the field
    // would restore it to the default, so the two cannot be the same id here.
    locationId: 'loc-office',
    delta: -1,
    quantity: 2,
    occurredAt: '2026-02-10T08:00:00.000Z',
    note: null,
    logKey: 'log.cooked',
    logParams: { recipe: 'Smoothie' },
  },
]

function makeCloudClient(
  overrides: Map<unknown, unknown> = new Map(),
): ApolloClient {
  const answers = new Map<unknown, unknown>([
    [GetItemsDocument, { items: [] }],
    [GetTagsDocument, { tags: [] }],
    [GetTagTypesDocument, { tagTypes: [] }],
    [GetVendorsDocument, { vendors: [] }],
    [GetRecipesDocument, { recipes: [] }],
    [InventoryLogsDocument, { inventoryLogs: CLOUD_LOGS }],
    [ShoppingCartsDocument, { allCarts: [] }],
    [AllCartItemsDocument, { allCartItems: [] }],
    [GetShelvesDocument, { shelves: [] }],
    [GetLocationsDocument, { locations: CLOUD_LOCATIONS }],
    [AllItemStocksDocument, { allItemStocks: CLOUD_ITEM_STOCKS }],
    ...overrides,
  ])

  return {
    query: async ({ query }: { query: unknown }) => ({
      data: answers.get(query) ?? {},
    }),
  } as unknown as ApolloClient
}

// A REAL ApolloClient, unlike `makeCloudClient` above. `makeCloudClient`
// answers `query` from a Map keyed by the document and never reads the
// selection set, so it cannot tell a complete `GetItems` from one missing a
// field — every assertion built on it would pass either way. This client has a
// real `InMemoryCache`, and `fetchCloudPayload` runs every query on
// `network-only`, which writes the network result into the cache and reads it
// back through the document. A field the document does not select is therefore
// dropped before `fetchCloudPayload` ever sees it. Issue #335.
function makeRealCloudClient(
  answers: Record<
    string,
    | Record<string, unknown>
    | ((variables: Record<string, unknown>) => Record<string, unknown>)
  >,
): ApolloClient {
  const link = new ApolloLink(
    (operation) =>
      new Observable<FetchResult>((observer) => {
        const answer = answers[operation.operationName ?? '']
        observer.next({
          data:
            typeof answer === 'function'
              ? answer(operation.variables)
              : (answer ?? {}),
        })
        observer.complete()
      }),
  )
  return new ApolloClient({ link, cache: new InMemoryCache() })
}

// Every field `GetItems` selects, so the cache write is complete and the test
// cannot fail for a missing unrelated field.
const NOTED_CLOUD_ITEM = {
  __typename: 'Item',
  id: 'item-noted',
  name: 'Oat Milk',
  names: cloudNames('Oat Milk'),
  packageUnitNames: cloudNames(null),
  measurementUnitNames: cloudNames(null),
  links: [
    {
      __typename: 'Link',
      url: 'https://www.wikidata.org/wiki/Q1125341',
      kind: null,
      title: null,
    },
    {
      __typename: 'Link',
      url: 'https://fdc.nal.usda.gov/food-details/1/nutrients',
      kind: 'fooddata-central',
      title: 'Oat drink, per 100 ml',
    },
  ],
  description: 'barista edition, the blue carton',
  tagIds: [],
  vendorIds: [],
  packageUnit: null,
  measurementUnit: null,
  amountPerPackage: null,
  targetUnit: 'package',
  consumeAmount: 1,
  consumable: true,
  expirationMode: null,
  estimatedDueDays: null,
  expirationThreshold: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const EMPTY_CLOUD_ANSWERS = {
  GetItems: { items: [] },
  GetTags: { tags: [] },
  GetTagTypes: { tagTypes: [] },
  GetVendors: { vendors: [] },
  GetRecipes: { recipes: [] },
  InventoryLogs: { inventoryLogs: [] },
  ShoppingCarts: { allCarts: [] },
  AllCartItems: { allCartItems: [] },
  GetShelves: { shelves: [] },
  GetLocations: { locations: [] },
  AllItemStocks: { allItemStocks: [] },
}

describe('fetchCloudPayload — item description and links (issue #335, catalog templates plan PR L2)', () => {
  it("user can export a cloud backup that keeps an item's description and links", async () => {
    // Given a cloud account holding one item with both fields set
    const client = makeRealCloudClient({
      ...EMPTY_CLOUD_ANSWERS,
      GetItems: { items: [NOTED_CLOUD_ITEM] },
    })

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then both fields are in the file. `GetItems` is the only read that
    // supplies items to a cloud backup, so dropping either field from its
    // selection set loses it at EXPORT — before `toItemInput` on the way back
    // up ever runs.
    const items = (payload.items ?? []) as Array<Record<string, unknown>>
    expect(items).toHaveLength(1)
    // The links in order, with no `__typename` and no `null` kind
    expect(items[0]?.links).toEqual([
      { url: 'https://www.wikidata.org/wiki/Q1125341' },
      {
        url: 'https://fdc.nal.usda.gov/food-details/1/nutrients',
        kind: 'fooddata-central',
        title: 'Oat drink, per 100 ml',
      },
    ])
    expect(Object.keys(items[0] ?? {})).not.toContain('wikidataUrl')
    expect(items[0]?.description).toBe('barista edition, the blue carton')
    // And the file has no item `note` any more (notes plan PR 5)
    expect(Object.keys(items[0] ?? {})).not.toContain('note')
  })
})

describe('fetchCloudPayload — cart description and links (cart description plan task 2.4)', () => {
  it('user can export a cloud backup with description and links on every cart', async () => {
    // Given a cart with both, one with neither, and the No vendor cart
    const client = makeRealCloudClient({
      ...EMPTY_CLOUD_ANSWERS,
      ShoppingCarts: {
        allCarts: [
          {
            __typename: 'Cart',
            id: 'loc-home:vendor-1',
            lastPurchasedAt: null,
            description: 'Home branch',
            links: [
              {
                __typename: 'Link',
                url: 'https://maps.example.com/home',
                kind: 'website',
                title: 'Map',
              },
              {
                __typename: 'Link',
                url: 'https://shop.example.com/',
                kind: 'online-shop',
                title: null,
              },
            ],
          },
          ...['loc-home:vendor-2', 'loc-home:no-vendor'].map((id) => ({
            __typename: 'Cart',
            id,
            lastPurchasedAt: null,
            description: null,
            links: [],
          })),
        ],
      },
    })

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then every row has both keys: `null` and `[]` mean "none"
    expect(payload.shoppingCarts).toEqual([
      {
        id: 'loc-home:vendor-1',
        description: 'Home branch',
        links: [
          {
            url: 'https://maps.example.com/home',
            kind: 'website',
            title: 'Map',
          },
          { url: 'https://shop.example.com/', kind: 'online-shop' },
        ],
      },
      { id: 'loc-home:vendor-2', description: null, links: [] },
      { id: 'loc-home:no-vendor', description: null, links: [] },
    ])
  })
})

describe('fetchCloudPayload — location notes (notes plan PR 5)', () => {
  const location = (id: string, order: number) => ({
    __typename: 'Location',
    id,
    name: id,
    description: null,
    order,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    myRole: 'viewer',
    dataUpdatedAt: null,
    lastVisitedAt: null,
    parentId: null,
    topLocationId: id,
    warnExpiring: false,
    warnNotChecked: false,
    notCheckedDays: 180,
    warnLowStock: false,
  })
  const note = (
    locationId: string,
    kind: string,
    targetId: string | null,
    text: string,
  ) => ({
    __typename: 'LocationNote',
    locationId,
    kind,
    targetId,
    text,
    updatedAt: '2026-12-01T10:00:00.000Z',
    updatedBy: null,
  })

  it('user can export the notes of every location they can see', async () => {
    // Given two locations, each with notes (the same target at both, T17)
    const client = makeRealCloudClient({
      ...EMPTY_CLOUD_ANSWERS,
      GetLocations: { locations: [location('loc-a', 0), location('loc-b', 1)] },
      LocationNotes: (vars) => ({
        locationNotes:
          vars.locationId === 'loc-a'
            ? [
                note('loc-a', 'LOCATION', null, 'A note'),
                note('loc-a', 'VENDOR', 'v1', 'A cart'),
              ]
            : [note('loc-b', 'VENDOR', null, 'B no vendor')],
      }),
    })

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then every note is in the file, by place, with its time and no author
    expect(payload.locationNotes).toEqual([
      {
        locationId: 'loc-a',
        targetKey: 'location',
        text: 'A note',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        locationId: 'loc-a',
        targetKey: 'vendor:v1',
        text: 'A cart',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        locationId: 'loc-b',
        targetKey: 'vendor:none',
        text: 'B no vendor',
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ])
  })
})

describe('fetchCloudPayload — consumable items (consumable PR 2)', () => {
  it('user can export a cloud backup that keeps a non-consumable item', async () => {
    // Given a cloud account with cups (not consumable) and oat milk
    const client = makeRealCloudClient({
      ...EMPTY_CLOUD_ANSWERS,
      GetItems: {
        items: [
          NOTED_CLOUD_ITEM,
          {
            ...NOTED_CLOUD_ITEM,
            id: 'item-cups',
            name: 'Cups',
            consumable: false,
          },
        ],
      },
    })

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then each item keeps its own value
    const items = (payload.items ?? []) as Array<Record<string, unknown>>
    const byId = new Map(items.map((i) => [i.id, i.consumable]))
    expect(byId.get('item-noted')).toBe(true)
    expect(byId.get('item-cups')).toBe(false)
  })
})

describe('fetchCloudPayload — a shelf with a Consumable rule (shelf consumable B.2)', () => {
  it("user can export a cloud backup that keeps a filter shelf's Consumable rule", async () => {
    // Given a cloud filter shelf "Not consumable" and one with no rule.
    // Every field `GetShelves` selects, so the cache write is complete.
    const shelf = (id: string, consumable: string | null) => ({
      __typename: 'Shelf',
      id,
      name: id,
      names: cloudNames(id),
      type: 'filter',
      order: 0,
      filterConfig: {
        __typename: 'FilterConfig',
        tagIds: null,
        vendorIds: null,
        recipeIds: null,
        consumable,
      },
      itemIds: null,
    })
    const client = makeRealCloudClient({
      ...EMPTY_CLOUD_ANSWERS,
      GetShelves: {
        shelves: [shelf('cups', 'notConsumable'), shelf('any', null)],
      },
    })

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then the rule is in the file. This passes only when `GetShelves`
    // selects the field AND `toShelfInput` copies it.
    const shelves = payload.shelves as Array<{
      id: string
      filterConfig?: Record<string, unknown>
    }>
    const byId = new Map(shelves.map((s) => [s.id, s.filterConfig]))
    expect(byId.get('cups')?.consumable).toBe('notConsumable')
    // No rule: no value in the file
    expect(byId.get('any')?.consumable).toBeUndefined()
  })
})

describe('fetchLocalPayload — consumable items (consumable PR 2)', () => {
  beforeEach(async () => {
    await db.items.clear()
  })

  it('user can export a local backup that keeps a non-consumable item', async () => {
    await db.items.bulkPut([
      {
        id: 'item-cups',
        name: 'Cups',
        tagIds: [],
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])
    const payload = await fetchLocalPayload()
    const items = payload.items as Array<Record<string, unknown>>
    expect(items[0]?.consumable).toBe(false)
  })
})

describe('fetchCloudPayload — the cloud backup is lossless', () => {
  it('user can export every location, not only the first one', async () => {
    // Given a cloud household with two locations
    const client = makeCloudClient()

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then both locations are in the file, each by its own id
    const locations = (payload.locations ?? []) as Array<
      Record<string, unknown>
    >
    expect(locations).toHaveLength(2)
    expect(locations.map((l) => l.id).sort()).toEqual([
      'loc-home',
      'loc-office',
    ])
    expect(locations.find((l) => l.id === 'loc-office')?.name).toBe('Office')

    // And each location keeps its `order`, while Apollo's `__typename` is
    // dropped. The file carries no `isDefault`: a household has no default
    // location (households task 3.12). The import side finds the payload's
    // "default" as the location with the lowest `order`
    // (`findPayloadDefaultLocationId` in lib/importData.ts), so `order` is
    // what the remap rule needs from this file now.
    //
    // History: until task 3.12 this asserted the flag WAS kept, because the
    // import side read the flag and nothing else. Since PR 4b task 3, a file
    // without it made the remap rule a no-op for every cloud-sourced payload.
    // The `order` fallback is what replaces it.
    for (const location of locations) {
      expect(location).not.toHaveProperty('__typename')
      expect(location).not.toHaveProperty('isDefault')
      expect(location).not.toHaveProperty('myRole')
      // The caller's own dates (households H7b) are not catalog data either
      expect(location).not.toHaveProperty('dataUpdatedAt')
      expect(location).not.toHaveProperty('lastVisitedAt')
    }
    expect(locations.find((l) => l.id === 'loc-home')?.order).toBe(0)
    expect(locations.find((l) => l.id === 'loc-office')?.order).toBe(1)
  })

  it('user can export the stock held in each location separately', async () => {
    // Given one item stocked in BOTH locations, with different quantities
    const client = makeCloudClient()

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then both rows are present, each naming its own location
    const stocks = (payload.itemStocks ?? []) as Array<Record<string, unknown>>
    expect(stocks).toHaveLength(2)

    const home = stocks.find((st) => st.locationId === 'loc-home')
    const office = stocks.find((st) => st.locationId === 'loc-office')
    expect(home).toMatchObject({
      id: 'stock-home',
      itemId: 'item-1',
      locationId: 'loc-home',
      packedQuantity: 3,
      targetQuantity: 4,
      isActive: false,
    })
    expect(office).toMatchObject({
      id: 'stock-office',
      itemId: 'item-1',
      locationId: 'loc-office',
      packedQuantity: 2,
      targetQuantity: 1,
      isActive: true,
    })

    // And the two quantities differ, so a payload carrying one location's
    // rows twice could not pass this
    expect(home?.packedQuantity).not.toBe(office?.packedQuantity)
    expect(home?.dueDate).toBe('2026-03-01T00:00:00.000Z')
    expect(office?.dueDate).toBeUndefined()
    expect(office).not.toHaveProperty('__typename')
  })

  it('user can export a log with its location and its message', async () => {
    // Given a log at the non-default location, carrying a translated message
    const client = makeCloudClient()

    // When the cloud export payload is fetched
    const payload = await fetchCloudPayload(client)

    // Then locationId, logKey and logParams all survive. All three were
    // dropped before PR 4b: locationId was not on the query, and logKey /
    // logParams were on neither the query nor the mapper.
    const logs = payload.inventoryLogs as Array<Record<string, unknown>>
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({
      id: 'log-1',
      locationId: 'loc-office',
      logKey: 'log.cooked',
      logParams: { recipe: 'Smoothie' },
    })
    expect(logs[0]).not.toHaveProperty('__typename')
  })
})

// Catalog names plan, task W.5: the file stores each name as a MAP in both
// modes, never the GraphQL list of pairs.
describe('export — catalog name maps', () => {
  it('user can export a cloud backup that holds each name as a map, not as pairs', () => {
    // Given Apollo rows whose names arrive as pairs, with a TW mirror
    const pairs = [
      { __typename: 'LocalizedName', lang: 'en', value: 'Milk' },
      { __typename: 'LocalizedName', lang: 'tw', value: '牛奶' },
    ]
    const raw = buildExportPayload({
      items: [
        {
          __typename: 'Item',
          id: 'item-1',
          name: '牛奶',
          names: pairs,
          packageUnit: '瓶',
          packageUnitNames: [
            { lang: 'en', value: 'bottle' },
            { lang: 'tw', value: '瓶' },
          ],
          measurementUnit: null,
          measurementUnitNames: [],
          tagIds: [],
          targetUnit: 'package',
          consumeAmount: 1,
          createdAt: '2026-03-22T22:44:46.927Z',
          updatedAt: '2026-03-23T03:15:32.956Z',
        },
      ],
      tags: [{ id: 'tag-1', name: '牛奶', names: pairs, typeId: 'type-1' }],
      tagTypes: [{ id: 'type-1', name: '牛奶', names: pairs, color: 'blue' }],
      vendors: [{ id: 'vendor-1', name: '牛奶', names: pairs }],
      recipes: [{ id: 'recipe-1', name: '牛奶', names: pairs, items: [] }],
      inventoryLogs: [],
      shoppingCarts: [],
      cartItems: [],
      shelves: [
        {
          id: 'shelf-1',
          name: '牛奶',
          names: pairs,
          type: 'selection',
          order: 0,
          itemIds: [],
        },
      ],
    })

    // When sanitising it for the file
    const clean = sanitiseCloudPayload(raw)

    // Then every catalog row holds the map, and keeps its own mirror
    const map = { en: 'Milk', tw: '牛奶' }
    const item = clean.items[0] as Record<string, unknown>
    expect(item.names).toEqual(map)
    expect(item.name).toBe('牛奶')
    expect(item.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(item.packageUnit).toBe('瓶')
    expect(item.measurementUnitNames).toEqual({})
    for (const rows of [
      clean.tags,
      clean.tagTypes,
      clean.vendors,
      clean.recipes,
      clean.shelves,
    ]) {
      const row = rows[0] as Record<string, unknown>
      expect(row.names).toEqual(map)
      expect(row.name).toBe('牛奶')
    }
  })

  it('user can export a local backup where a row with no map gets one from its name', async () => {
    // Given a Dexie row written with no names map (an E2E seed)
    await db.vendors.clear()
    await db.vendors.put({
      id: 'vendor-seed',
      name: '好市多',
      createdAt: new Date(),
    } as never)

    // When the local export payload is fetched
    const payload = await fetchLocalPayload()

    // Then the file row holds a map built from the name
    const vendor = (payload.vendors as Array<Record<string, unknown>>).find(
      (v) => v.id === 'vendor-seed',
    )
    expect(vendor?.names).toEqual({ tw: '好市多' })
    expect(vendor?.name).toBe('好市多')
    await db.vendors.clear()
  })
})
