import { expect, test } from '@playwright/test'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The Consumable rule on filter shelves, PR A (server), task A.6 of
// docs/features/shelf/2026-12-01-shelf-filter-consumable-plan.md. The server
// unit tests run the same rules against the hand-written Prisma fake. This
// file runs them against real Postgres:
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `createShelf` stores the rule in the JSONB column; `shelf(id:)` reads it back |
//   | 2    | `updateShelf` with no `consumable` key keeps the stored rule; `consumable: null` removes it |
//   | 3    | `applyShelfFilterPicks(consumable: false)`: the item is not consumable and has left the recipe |
//   | 4    | `consumable: false` plus a recipe pick: `NOT_CONSUMABLE`, and the flag, the tag and the recipe roll back |
//   | 5    | `bulkCreateShelves` stores the rule |
//   | 6    | `consumable: false` with `stockConversions` at two locations: each row gets its own numbers, packed stays |
//   | 7    | the same, plus a recipe pick: `NOT_CONSUMABLE`, and both stock rows roll back |
//   | 8    | a fractional target for an item left not consumable: `INVALID_STOCK_CONVERSION`, nothing written |
//
// Tests 4 and 7 are the ones the unit tests cannot prove. The fake's rollback
// restores every store, whichever client wrote it; only Postgres shows that
// every write in `applyShelfFilterPicks` really went through `tx`.
//
// No browser: the web documents do not select or send the rule yet (PR B).
// Everything goes through `makeGql`. Cloud only: it is in `CLOUD_SPECS` and
// in the `local` project's `testIgnore` (e2e/playwright.config.ts). Not in
// `NEON_SPECS`: no lock, no race, no socket, one write at a time.

type FilterConfig = { tagIds: string[] | null; consumable: string | null }
type Shelf = { id: string; filterConfig: FilterConfig | null }
type Stock = {
  locationId: string
  packedQuantity: number
  unpackedQuantity: number
  targetQuantity: number
  refillThreshold: number
}

const SHELF_FIELDS = 'id filterConfig { tagIds consumable }'
const CREATE_SHELF = `mutation ($filterConfig: FilterConfigInput) {
  createShelf(name: "Things", type: "filter", filterConfig: $filterConfig) { ${SHELF_FIELDS} }
}`
const UPDATE_SHELF = `mutation ($id: ID!, $filterConfig: FilterConfigInput) {
  updateShelf(id: $id, filterConfig: $filterConfig) { id }
}`
const GET_SHELF = `query ($id: ID!) { shelf(id: $id) { ${SHELF_FIELDS} } }`
const BULK_CREATE_SHELVES = `mutation ($shelves: [ShelfInput!]!) {
  bulkCreateShelves(shelves: $shelves) { id }
}`
const CREATE_ITEM = `mutation ($name: String!) {
  createItem(input: { name: $name }) { id }
}`
const GET_ITEM = `query ($id: ID!) { item(id: $id) { id consumable tagIds } }`
const CREATE_RECIPE = `mutation ($items: [RecipeItemInput!]) {
  createRecipe(name: "Breakfast", items: $items) { id }
}`
const GET_RECIPE = `query ($id: ID!) { recipe(id: $id) { id items { itemId } } }`
const CREATE_TAG_TYPE = `mutation { createTagType(name: "Room", color: "blue") { id } }`
const CREATE_TAG = `mutation ($typeId: String!) { createTag(name: "Kitchen", typeId: $typeId) { id } }`
const PICKS = `mutation ($input: ApplyShelfFilterPicksInput!) {
  applyShelfFilterPicks(input: $input) { id consumable }
}`
const LOCATIONS = `query { locations { id } }`
const CREATE_LOCATION = `mutation { createLocation(name: "Office") { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const STOCKS_FOR_ITEM = `query ($itemId: ID!) {
  itemStocksForItem(itemId: $itemId) {
    locationId packedQuantity unpackedQuantity targetQuantity refillThreshold
  }
}`

/** `makeGql` throws the GraphQL errors as JSON text. These match the refusals. */
const NOT_CONSUMABLE = /"reason":"NOT_CONSUMABLE"/
const INVALID_STOCK_CONVERSION = /"reason":"INVALID_STOCK_CONVERSION"/

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request)
})

type Gql = ReturnType<typeof makeGql>

async function readShelf(gql: Gql, id: string): Promise<Shelf> {
  const { shelf } = await gql<{ shelf: Shelf }>(GET_SHELF, { id })
  return shelf
}

/** A consumable item in the Breakfast recipe, and a tag to pick. */
async function seedItemInRecipe(gql: Gql) {
  const { createItem } = await gql<{ createItem: { id: string } }>(
    CREATE_ITEM,
    { name: 'Mug' },
  )
  const itemId = createItem.id
  const { createRecipe } = await gql<{ createRecipe: { id: string } }>(
    CREATE_RECIPE,
    {
      items: [{ itemId, defaultAmount: 1 }],
    },
  )
  const { createTagType } = await gql<{ createTagType: { id: string } }>(
    CREATE_TAG_TYPE,
  )
  const { createTag } = await gql<{ createTag: { id: string } }>(CREATE_TAG, {
    typeId: createTagType.id,
  })
  return { itemId, recipeId: createRecipe.id, tagId: createTag.id }
}

async function readItem(gql: Gql, id: string) {
  const { item } = await gql<{
    item: { consumable: boolean; tagIds: string[] }
  }>(GET_ITEM, { id })
  return item
}

async function recipeItemIds(gql: Gql, id: string) {
  const { recipe } = await gql<{ recipe: { items: { itemId: string }[] } }>(
    GET_RECIPE,
    { id },
  )
  return recipe.items.map((i) => i.itemId)
}

/**
 * Mug stocked at TWO locations with DIFFERENT numbers, one with opened stock,
 * so "convert each row" differs from "convert one" and from "copy one row".
 */
async function seedTwoLocations(gql: Gql, itemId: string) {
  const { locations } = await gql<{ locations: { id: string }[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('the household has no first location')
  const { createLocation } = await gql<{ createLocation: { id: string } }>(
    CREATE_LOCATION,
  )
  const office = createLocation.id
  await gql(UPSERT_STOCK, {
    itemId,
    locationId: home,
    input: {
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 0.5,
    },
  })
  await gql(UPSERT_STOCK, {
    itemId,
    locationId: office,
    input: {
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 3,
      refillThreshold: 1,
    },
  })
  return { home, office }
}

async function stocksOf(
  gql: Gql,
  itemId: string,
  home: string,
  office: string,
) {
  const { itemStocksForItem } = await gql<{ itemStocksForItem: Stock[] }>(
    STOCKS_FOR_ITEM,
    { itemId },
  )
  const pick = (locationId: string) => {
    const row = itemStocksForItem.find((s) => s.locationId === locationId)
    if (!row) throw new Error(`no stock row at ${locationId}`)
    const {
      packedQuantity,
      unpackedQuantity,
      targetQuantity,
      refillThreshold,
    } = row
    return { packedQuantity, unpackedQuantity, targetQuantity, refillThreshold }
  }
  return { home: pick(home), office: pick(office) }
}

const HOME_BEFORE = {
  packedQuantity: 2,
  unpackedQuantity: 0.5,
  targetQuantity: 2.5,
  refillThreshold: 0.5,
}
const OFFICE_BEFORE = {
  packedQuantity: 1,
  unpackedQuantity: 0,
  targetQuantity: 3,
  refillThreshold: 1,
}
const HOME_AFTER = {
  unpackedQuantity: 0,
  targetQuantity: 3,
  refillThreshold: 1,
}
const OFFICE_AFTER = {
  unpackedQuantity: 0,
  targetQuantity: 4,
  refillThreshold: 2,
}

test('user can create a filter shelf with a Consumable rule', async ({
  request,
}) => {
  const gql = makeGql(request)

  // When a shelf is created with the rule "Not consumable"
  const { createShelf } = await gql<{ createShelf: Shelf }>(CREATE_SHELF, {
    filterConfig: { consumable: 'notConsumable' },
  })

  // Then the rule is stored and read back
  expect((await readShelf(gql, createShelf.id)).filterConfig?.consumable).toBe(
    'notConsumable',
  )
})

test('user keeps the Consumable rule when an older app saves the filters', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { createShelf } = await gql<{ createShelf: Shelf }>(CREATE_SHELF, {
    filterConfig: { consumable: 'consumable' },
  })

  // When an older app saves the filters, with no consumable key
  await gql(UPDATE_SHELF, { id: createShelf.id, filterConfig: { tagIds: [] } })

  // Then the rule is kept
  expect((await readShelf(gql, createShelf.id)).filterConfig).toEqual({
    tagIds: [],
    consumable: 'consumable',
  })

  // When the rule is set to "Any" (null)
  await gql(UPDATE_SHELF, {
    id: createShelf.id,
    filterConfig: { tagIds: [], consumable: null },
  })

  // Then it is gone
  expect(
    (await readShelf(gql, createShelf.id)).filterConfig?.consumable,
  ).toBeNull()
})

test('user marking an item not consumable from a shelf removes it from its recipe', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { itemId, recipeId, tagId } = await seedItemInRecipe(gql)
  expect(await recipeItemIds(gql, recipeId)).toEqual([itemId])

  // When the shelf's picks mark the item not consumable and add a tag
  await gql(PICKS, {
    input: { itemId, addTagIds: [tagId], addVendorIds: [], consumable: false },
  })

  // Then the item is not consumable, has the tag, and is not in the recipe
  expect(await readItem(gql, itemId)).toEqual({
    id: itemId,
    consumable: false,
    tagIds: [tagId],
  })
  expect(await recipeItemIds(gql, recipeId)).toEqual([])
})

test('user cannot mark an item not consumable and add it to a recipe at once, and nothing changes', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { itemId, recipeId, tagId } = await seedItemInRecipe(gql)

  // When the picks mark the item not consumable AND pick the recipe
  const write = gql(PICKS, {
    input: {
      itemId,
      addTagIds: [tagId],
      addVendorIds: [],
      addRecipeId: recipeId,
      consumable: false,
    },
  })

  // Then it is refused, and the flag, the tag and the recipe roll back
  await expect(write).rejects.toThrow(NOT_CONSUMABLE)
  expect(await readItem(gql, itemId)).toEqual({
    id: itemId,
    consumable: true,
    tagIds: [],
  })
  expect(await recipeItemIds(gql, recipeId)).toEqual([itemId])
})

test('user importing a shelf keeps its Consumable rule', async ({
  request,
}) => {
  const gql = makeGql(request)
  const at = '2026-12-01T00:00:00.000Z'

  await gql(BULK_CREATE_SHELVES, {
    shelves: [
      {
        id: 'shelf-consumable-import',
        name: 'Goods',
        type: 'filter',
        order: 0,
        filterConfig: { tagIds: [], consumable: 'notConsumable' },
        itemIds: [],
        createdAt: at,
        updatedAt: at,
      },
    ],
  })

  expect(
    (await readShelf(gql, 'shelf-consumable-import')).filterConfig?.consumable,
  ).toBe('notConsumable')
})

test('user marking an item not consumable from a shelf converts the stock at every location', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { itemId, recipeId } = await seedItemInRecipe(gql)
  const { home, office } = await seedTwoLocations(gql, itemId)

  // When the picks mark the item not consumable, with each location's numbers
  await gql(PICKS, {
    input: {
      itemId,
      addTagIds: [],
      addVendorIds: [],
      consumable: false,
      stockConversions: [
        { locationId: home, quantities: HOME_AFTER },
        { locationId: office, quantities: OFFICE_AFTER },
      ],
    },
  })

  // Then each row has its own new numbers, and packed stock is unchanged
  expect(await stocksOf(gql, itemId, home, office)).toEqual({
    home: { packedQuantity: 2, ...HOME_AFTER },
    office: { packedQuantity: 1, ...OFFICE_AFTER },
  })
  expect((await readItem(gql, itemId)).consumable).toBe(false)
  expect(await recipeItemIds(gql, recipeId)).toEqual([])
})

test('a refused recipe pick rolls the stock conversions back', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { itemId, recipeId } = await seedItemInRecipe(gql)
  const { home, office } = await seedTwoLocations(gql, itemId)

  // When the conversions come with a recipe pick (refused for consumable: false)
  const write = gql(PICKS, {
    input: {
      itemId,
      addTagIds: [],
      addVendorIds: [],
      addRecipeId: recipeId,
      consumable: false,
      stockConversions: [
        { locationId: home, quantities: HOME_AFTER },
        { locationId: office, quantities: OFFICE_AFTER },
      ],
    },
  })

  // Then it is refused, and both stock rows, the flag and the recipe are unchanged
  await expect(write).rejects.toThrow(NOT_CONSUMABLE)
  expect(await stocksOf(gql, itemId, home, office)).toEqual({
    home: HOME_BEFORE,
    office: OFFICE_BEFORE,
  })
  expect((await readItem(gql, itemId)).consumable).toBe(true)
  expect(await recipeItemIds(gql, recipeId)).toEqual([itemId])
})

test('user cannot give a non-consumable item a fractional target', async ({
  request,
}) => {
  const gql = makeGql(request)
  const { itemId, recipeId } = await seedItemInRecipe(gql)
  const { home, office } = await seedTwoLocations(gql, itemId)

  const write = gql(PICKS, {
    input: {
      itemId,
      addTagIds: [],
      addVendorIds: [],
      consumable: false,
      stockConversions: [
        { locationId: home, quantities: HOME_AFTER },
        {
          locationId: office,
          quantities: { ...OFFICE_AFTER, targetQuantity: 2.5 },
        },
      ],
    },
  })

  await expect(write).rejects.toThrow(INVALID_STOCK_CONVERSION)
  expect(await stocksOf(gql, itemId, home, office)).toEqual({
    home: HOME_BEFORE,
    office: OFFICE_BEFORE,
  })
  expect((await readItem(gql, itemId)).consumable).toBe(true)
  expect(await recipeItemIds(gql, recipeId)).toEqual([itemId])
})
