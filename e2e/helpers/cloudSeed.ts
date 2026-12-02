import type { APIRequestContext } from '@playwright/test'
import { makeGql } from '../utils/cloud'
import {
  defaultFixtureLocation,
  type Fixture,
  stockQuantities,
} from './fixture'

// Cloud mode's half of the shared fixture (helpers/fixture.ts). It writes the
// same data `seedLocalFixture` writes, into Postgres through GraphQL, as
// E2E_USER_ID.
//
// Every entity except a location keeps the fixture's own fixed id: `ItemInput`,
// `VendorInput`, `TagTypeInput`, `TagInput`, `ShelfInput` and `RecipeInput` all
// declare `id: ID!`.
//
// A LOCATION IS THE EXCEPTION, and not for want of a mutation: cloud locations
// PR 4a added `bulkCreateLocations(LocationInput)` and
// `bulkCreateItemStocks(ItemStockImportInput)`, so the import schema now has
// both. (This comment claimed it had neither "until PR 4" — that stopped being
// true when 4a landed.) The reason is the fixture itself: `FixtureLocation`
// carries a symbolic `key`, never an id, so there is no location id to import.
// Ids come back from `createLocation`, and stock is written one row at a time
// through `upsertItemStock`.

type LocationRow = { id: string; name: string }
type StockRow = { itemId: string; locationId: string }

const LOCATIONS_QUERY = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!) { createLocation(name: $name) { id name } }`
const RENAME_LOCATION = `mutation ($id: ID!, $name: String!) { updateLocation(id: $id, input: { name: $name }) { id name } }`
const BULK_VENDORS = `mutation ($vendors: [VendorInput!]!) { bulkCreateVendors(vendors: $vendors) { id } }`
const BULK_TAG_TYPES = `mutation ($tagTypes: [TagTypeInput!]!) { bulkCreateTagTypes(tagTypes: $tagTypes) { id } }`
const BULK_TAGS = `mutation ($tags: [TagInput!]!) { bulkCreateTags(tags: $tags) { id } }`
const BULK_ITEMS = `mutation ($items: [ItemInput!]!) { bulkCreateItems(items: $items) { id } }`
const BULK_SHELVES = `mutation ($shelves: [ShelfInput!]!) { bulkCreateShelves(shelves: $shelves) { id } }`
const BULK_RECIPES = `mutation ($recipes: [RecipeInput!]!) { bulkCreateRecipes(recipes: $recipes) { id } }`
const STOCKS_FOR_ITEM = `query ($itemId: ID!) { itemStocksForItem(itemId: $itemId) { itemId locationId } }`
const REMOVE_STOCK = `mutation ($itemId: ID!, $locationId: ID!) { removeItemFromLocation(itemId: $itemId, locationId: $locationId) }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`

/**
 * Read the caller's locations and return the FIRST one, the household's home.
 *
 * Cloud has no default location (households H3a task 3.12 in the web app,
 * task 3.14 on the server, which dropped `Location.isDefault`). What a fresh
 * account has instead is the location first sign-in makes: "Home" in English,
 * at `order` 0 (`ensureHousehold` and `createFirstLocation` in
 * apps/server/src/lib/household.ts). The `locations` query is what runs first
 * sign-in, so after this call the household and "Home" exist.
 *
 * "First" means first in the server's answer, which is sorted by `order`, then
 * by `id`. That is the same rule the web app uses for its fallback active
 * location (`useActiveLocation`), so a seed written here lands where the app
 * looks first. (This also named `fetchCloudDefaultLocationId` until households
 * H4 task E.4 deleted it: the cloud import no longer picks a location by
 * itself.)
 * Every spec calls this on a clean account (`cleanupCloudData` runs in
 * `beforeEach`), where "Home" is the only location.
 *
 * `seedCloudFixture` needs the location's ID AND NAME: the id to map the
 * fixture's home key onto, the name to decide whether to rename it.
 *
 * History: until task 3.14 this was `ensureCloudDefaultLocation` and picked the
 * row with `isDefault: true`. Before households H3a task 3.5 the server made
 * that row in `ensureDefaultLocation` (apps/server/src/lib/defaultLocation.ts,
 * now deleted).
 */
export async function ensureCloudHomeLocation(
  request: APIRequestContext,
): Promise<{ id: string; name: string }> {
  const gql = makeGql(request)
  const { locations } = await gql<{ locations: LocationRow[] }>(LOCATIONS_QUERY)
  const home = locations[0]
  if (!home) {
    throw new Error(
      `ensureCloudHomeLocation: no location after the locations query — got ${JSON.stringify(locations)}`,
    )
  }
  return home
}

/**
 * Seed `fixture` into the cloud database and return
 * `Record<locationKey, serverLocationId>`.
 */
export async function seedCloudFixture(
  request: APIRequestContext,
  fixture: Fixture,
): Promise<Record<string, string>> {
  const gql = makeGql(request)
  const now = new Date().toISOString()
  const defaultLocation = defaultFixtureLocation(fixture)
  const locationIds: Record<string, string> = {}

  // 1. Reading `locations` runs first sign-in, so the household's first
  //    location exists from here on. Its id is a cuid, never the local
  //    `'local'` sentinel. The fixture's home entry (`isDefault: true`) is
  //    mapped onto it.
  const serverHome = await ensureCloudHomeLocation(request)
  locationIds[defaultLocation.key] = serverHome.id

  // First sign-in names that location "Home" (`firstLocationName` in
  // apps/server/src/lib/household.ts). Rename it when the fixture disagrees,
  // so the fixture stays the single description of the data in both modes
  // instead of silently inheriting a server constant.
  if (serverHome.name !== defaultLocation.name) {
    await gql(RENAME_LOCATION, {
      id: serverHome.id,
      name: defaultLocation.name,
    })
  }

  // 2. Every other location is created, and its server id collected.
  for (const loc of fixture.locations) {
    if (loc.isDefault) continue
    const { createLocation } = await gql<{ createLocation: LocationRow }>(
      CREATE_LOCATION,
      { name: loc.name },
    )
    locationIds[loc.key] = createLocation.id
  }

  const resolveLocation = (key: string): string => {
    const id = locationIds[key]
    if (!id) {
      throw new Error(
        `seedCloudFixture: fixture references unknown location key "${key}"`,
      )
    }
    return id
  }

  // 3. The bulk imports, with the fixture's own fixed entity ids.
  if (fixture.vendors.length > 0) {
    await gql(BULK_VENDORS, { vendors: fixture.vendors })
  }

  // TAG TYPES BEFORE TAGS, AND BOTH BEFORE ITEMS. Two silent drops make this
  // order mandatory rather than tidy:
  //   * `bulkCreateTags` keeps only tags whose `typeId` already exists as a
  //     `TagType` row (import.resolver.ts line 512).
  //   * `bulkCreateItems` keeps only `tagIds` that already exist as a `Tag`
  //     row (import.resolver.ts line 476).
  // Neither raises an error, so the wrong order gives a seed that answers 200
  // and writes less than the fixture asked for.
  //
  // `TagTypeInput` and `TagInput` both declare `id: ID!`, so these rows keep
  // the fixture's own ids and a spec can navigate by literal id. Neither input
  // has a timestamp field, which is why no `now` is sent here.
  if (fixture.tagTypes && fixture.tagTypes.length > 0) {
    await gql(BULK_TAG_TYPES, { tagTypes: fixture.tagTypes })
  }

  if (fixture.tags && fixture.tags.length > 0) {
    await gql(BULK_TAGS, {
      tags: fixture.tags.map((tag) => ({
        id: tag.id,
        name: tag.name,
        typeId: tag.typeId,
        // Nullable in `TagInput`. An omitted key sends `null`, which is what a
        // top-level tag holds; `seedLocalFixture` leaves the Dexie field unset
        // for the same input.
        parentId: tag.parentId ?? null,
      })),
    })
  }

  if (fixture.items.length > 0) {
    await gql(BULK_ITEMS, {
      items: fixture.items.map((item) => ({
        id: item.id,
        name: item.name,
        // `ItemInput.names` is a list of pairs (`LocalizedNameInput`)
        ...(item.names === undefined
          ? {}
          : {
              names: Object.entries(item.names).map(([lang, value]) => ({
                lang,
                value,
              })),
            }),
        tagIds: item.tagIds ?? [],
        vendorIds: item.vendorIds ?? [],
        // `ItemInput` is CONFIGURATION ONLY since cloud locations PR 5 removed
        // the five per-location state fields from it. Sending them here would
        // fail GraphQL validation. The real per-location numbers are written in
        // step 4, through `upsertItemStock`, which names its location.
        //
        // `targetUnit` and `consumeAmount` are global item CONFIGURATION, not
        // per-location state, so `ItemStockInput` has no field for them and
        // step 4 cannot set them. What is written here is what the item keeps.
        // The `?? 'package'` and `?? 1` fallbacks are the product defaults —
        // `createItem` writes the same pair, and Prisma declares
        // `consumeAmount Float @default(1)`. `seedLocalFixture` writes the same
        // two values for an omitted key, so both modes match.
        targetUnit: item.targetUnit ?? 'package',
        consumeAmount: item.consumeAmount ?? 1,
        // Also global configuration, and nullable in `ItemInput`. An omitted
        // key sends `null`, which is what an item sold only in whole packs
        // holds. `seedLocalFixture` leaves the Dexie field unset for the same
        // input, and `getPackedTotal` treats unset and null the same way, so
        // both modes seed the same item.
        amountPerPackage: item.amountPerPackage ?? null,
        // The product default. `bulkCreateItems` writes `true` for an omitted
        // value too; it is written out so both modes read the same.
        consumable: item.consumable ?? true,
        measurementUnit: item.measurementUnit ?? null,
        createdAt: now,
        updatedAt: now,
      })),
    })
  }

  if (fixture.shelves.length > 0) {
    await gql(BULK_SHELVES, {
      shelves: fixture.shelves.map((shelf) => ({
        id: shelf.id,
        name: shelf.name,
        type: shelf.type,
        order: shelf.order,
        itemIds: shelf.itemIds,
        // Nullable in `ShelfInput`, and `bulkCreateShelves` writes
        // `filterConfig ? filterConfig : undefined`, so a `null` here leaves
        // the JSON column unset — what a selection shelf holds.
        //
        // A FILTER SHELF IS WRITTEN AFTER ITS AXES, which is why this runs in
        // step 3 below the tag, vendor and recipe imports rather than beside
        // the locations. Nothing validates the ids inside `filterConfig` — the
        // column is opaque JSON — so a shelf written first would be stored
        // intact and still render an inert `groupNote` instead of the action
        // button a spec presses. The order is for the SPEC's sake, not the
        // server's.
        filterConfig: shelf.filterConfig ?? null,
        createdAt: now,
        updatedAt: now,
      })),
    })
  }

  if (fixture.recipes.length > 0) {
    await gql(BULK_RECIPES, {
      recipes: fixture.recipes.map((recipe) => ({
        id: recipe.id,
        name: recipe.name,
        items: recipe.items,
      })),
    })
  }

  // 4. RECONCILE STOCK against what the database actually holds.
  //
  // `bulkCreateItems` writes NO stock row of its own — cloud locations PR 4b
  // deleted the `mirrorStockToDefaultLocation` call it used to make, and PR 5
  // removed the inline stock fields from `ItemInput` altogether. So step 3
  // leaves every item stocked nowhere, and this step creates exactly the rows
  // the fixture asks for.
  //
  // The rows are still READ BACK rather than predicted, and that is why this
  // loop needed no change across either PR: it reconciles against what the
  // database actually holds, so it is correct whether an extra row exists or
  // not. Do not replace it with an assumption about what the server did.
  const wanted = new Set(
    fixture.stocks.map((s) => `${s.itemId}:${resolveLocation(s.location)}`),
  )

  for (const item of fixture.items) {
    const { itemStocksForItem } = await gql<{ itemStocksForItem: StockRow[] }>(
      STOCKS_FOR_ITEM,
      { itemId: item.id },
    )
    for (const row of itemStocksForItem) {
      if (wanted.has(`${row.itemId}:${row.locationId}`)) continue
      await gql(REMOVE_STOCK, {
        itemId: row.itemId,
        locationId: row.locationId,
      })
    }
  }

  for (const stock of fixture.stocks) {
    await gql(UPSERT_STOCK, {
      itemId: stock.itemId,
      locationId: resolveLocation(stock.location),
      // `isActive` only when the fixture sets it. With no key the server
      // opens a new row ACTIVE, whatever the target (see `FixtureStock`).
      input: {
        ...stockQuantities(stock),
        ...(stock.isActive === undefined ? {} : { isActive: stock.isActive }),
      },
    })
  }

  return locationIds
}
