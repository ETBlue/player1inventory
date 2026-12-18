import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// `setLocationItems`, `setTagItems` and `setVendorItems` on real Postgres
// (location Items tab plan PR L1,
// docs/features/locations/2026-12-18-location-items-tab-plan.md). The server
// unit tests run them against the hand-written Prisma fakes
// (stock-live-publish.resolver.test.ts, catalog-live-publish.resolver.test.ts).
// No unit test runs these resolvers against real SQL, so this file is the
// check of their SQL: the `{ in }` deletes, the relation filter on the cart,
// `createMany` with `skipDuplicates`, and the new activity action.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | an organizer adds two items and removes one in ONE call: the removed item's stock, logs and cart row at Home are gone, Office keeps its own; one activity row with the count |
//   | 2    | a participant may add, but a call that also removes is FORBIDDEN and writes nothing |
//   | 3    | setTagItems and setVendorItems move only their own link, and skip an item already linked |
//
// | Person  | Household role | Home        | Office      |
// |---------|----------------|-------------|-------------|
// | owner   | owner          | organizer   | organizer   |
// | member  | member         | participant | none        |
//
// No browser: the web does not send these mutations yet (plan PRs W2, W3).
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's
// `testIgnore` (e2e/playwright.config.ts).

const OWNER = `${E2E_SECOND_USER_ID}-locitems-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-locitems-member`

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }

const LOCATIONS = `query { locations { id name } }`
const CREATE_LOCATION = `mutation ($name: String!) { createLocation(name: $name) { id } }`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const ITEM_STOCKS = `query ($locationId: ID!) { itemStocks(locationId: $locationId) { itemId } }`
const ITEM_LOGS = `query ($itemId: ID!, $locationId: ID!) { itemLogs(itemId: $itemId, locationId: $locationId) { id } }`
const VENDOR_CART = `query ($locationId: ID!) { vendorCart(locationId: $locationId) { id } }`
const ADD_TO_CART = `mutation ($cartId: ID!, $itemId: ID!) { addToCart(cartId: $cartId, itemId: $itemId, quantity: 1) { id } }`
const CART_COUNT = `query ($itemId: ID!, $locationId: ID) { cartItemCountByItem(itemId: $itemId, locationId: $locationId) }`
const ACTIVITY = `query { householdActivity { action count locationName } }`
const SET_LOCATION_ITEMS = `mutation ($locationId: ID!, $add: [ID!]!, $remove: [ID!]!) {
  setLocationItems(locationId: $locationId, addItemIds: $add, removeItemIds: $remove) { itemId locationId }
}`
const CREATE_TAG_TYPE = `mutation { createTagType(name: "Kind", color: "blue") { id } }`
const CREATE_TAG = `mutation ($typeId: String!, $name: String!) { createTag(name: $name, typeId: $typeId) { id } }`
const CREATE_VENDOR = `mutation ($name: String!) { createVendor(name: $name) { id } }`
const ITEMS = `query { items { id tagIds vendorIds } }`
const SET_TAG_ITEMS = `mutation ($id: ID!, $add: [ID!]!, $remove: [ID!]!) {
  setTagItems(tagId: $id, addItemIds: $add, removeItemIds: $remove) { id tagIds }
}`
const SET_VENDOR_ITEMS = `mutation ($id: ID!, $add: [ID!]!, $remove: [ID!]!) {
  setVendorItems(vendorId: $id, addItemIds: $add, removeItemIds: $remove) { id vendorIds }
}`

/** `makeGql` throws the GraphQL errors as JSON text. This matches a refusal. */
const FORBIDDEN = /"code":"FORBIDDEN"/

async function homeAndOffice(
  gql: Gql,
): Promise<{ home: string; office: string }> {
  const { locations } = await gql<{ locations: Row[] }>(LOCATIONS)
  const home = locations[0]?.id
  if (!home) throw new Error('owner: no location after first sign-in')
  const office = (
    await gql<{ createLocation: Row }>(CREATE_LOCATION, { name: 'Office' })
  ).createLocation.id
  return { home, office }
}

async function createItem(gql: Gql, name: string): Promise<string> {
  return (await gql<{ createItem: Row }>(CREATE_ITEM, { input: { name } }))
    .createItem.id
}

async function stockedAt(gql: Gql, locationId: string): Promise<string[]> {
  const { itemStocks } = await gql<{ itemStocks: { itemId: string }[] }>(
    ITEM_STOCKS,
    {
      locationId,
    },
  )
  return itemStocks.map((s) => s.itemId).sort()
}

async function logCount(
  gql: Gql,
  itemId: string,
  locationId: string,
): Promise<number> {
  return (await gql<{ itemLogs: Row[] }>(ITEM_LOGS, { itemId, locationId }))
    .itemLogs.length
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: every user at once.
  await cleanupCloudData(request, [MEMBER, OWNER])
})

test('location organizer can add and remove items at a location in one save', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)
  // Given milk stocked at Home and at Office, each with a log, and in Home's cart
  const { home, office } = await homeAndOffice(gql)
  const milk = await createItem(gql, 'Location milk')
  const bread = await createItem(gql, 'Location bread')
  const tea = await createItem(gql, 'Location tea')
  for (const locationId of [home, office]) {
    await gql(UPSERT_STOCK, {
      itemId: milk,
      locationId,
      input: { packedQuantity: 2 },
    })
  }
  const cartId = (
    await gql<{ vendorCart: Row }>(VENDOR_CART, { locationId: home })
  ).vendorCart.id
  await gql(ADD_TO_CART, { cartId, itemId: milk })
  expect(await logCount(gql, milk, home)).toBeGreaterThan(0)
  const officeLogs = await logCount(gql, milk, office)
  expect(officeLogs).toBeGreaterThan(0)

  // When the organizer adds bread and tea and removes milk at Home, in one call
  const { setLocationItems } = await gql<{
    setLocationItems: { itemId: string; locationId: string }[]
  }>(SET_LOCATION_ITEMS, {
    locationId: home,
    add: [bread, tea],
    remove: [milk],
  })

  // Then Home holds bread and tea, and the answer says so
  expect(setLocationItems.map((s) => s.itemId).sort()).toEqual(
    [bread, tea].sort(),
  )
  expect(await stockedAt(gql, home)).toEqual([bread, tea].sort())
  // And milk's logs and cart row at Home are gone; Office keeps its own
  expect(await logCount(gql, milk, home)).toBe(0)
  expect(
    (
      await gql<{ cartItemCountByItem: number }>(CART_COUNT, {
        itemId: milk,
        locationId: home,
      })
    ).cartItemCountByItem,
  ).toBe(0)
  expect(await stockedAt(gql, office)).toEqual([milk])
  expect(await logCount(gql, milk, office)).toBe(officeLogs)
  // And one activity row names the count and the location
  const { householdActivity } = await gql<{
    householdActivity: {
      action: string
      count: number | null
      locationName: string | null
    }[]
  }>(ACTIVITY)
  const unstocked = householdActivity.filter(
    (a) => a.action === 'LOCATION_ITEMS_UNSTOCKED',
  )
  expect(unstocked).toHaveLength(1)
  expect(unstocked[0]?.count).toBe(1)
  expect(unstocked[0]?.locationName).toBeTruthy()
})

test('location participant can add items but cannot remove one', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)
  // Given milk stocked at Home, and a participant at Home
  const { home } = await homeAndOffice(gql)
  const milk = await createItem(gql, 'Participant milk')
  const bread = await createItem(gql, 'Participant bread')
  await gql(UPSERT_STOCK, {
    itemId: milk,
    locationId: home,
    input: { packedQuantity: 1 },
  })
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'participant' }],
  })
  const gqlMember = makeGql(request, MEMBER)

  // When the participant adds bread and removes milk in one call
  await expect(
    gqlMember(SET_LOCATION_ITEMS, {
      locationId: home,
      add: [bread],
      remove: [milk],
    }),
  ).rejects.toThrow(FORBIDDEN)
  // Then nothing was written
  expect(await stockedAt(gql, home)).toEqual([milk])

  // When the participant only adds bread
  await gqlMember(SET_LOCATION_ITEMS, {
    locationId: home,
    add: [bread],
    remove: [],
  })
  // Then bread is stocked at Home
  expect(await stockedAt(gql, home)).toEqual([milk, bread].sort())
})

test('household manager can change the items of a tag and of a vendor in one save', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)
  // Given milk with two tags and two vendors, and bread with none
  const milk = await createItem(gql, 'Tagged milk')
  const bread = await createItem(gql, 'Tagged bread')
  const typeId = (await gql<{ createTagType: Row }>(CREATE_TAG_TYPE))
    .createTagType.id
  const dairy = (
    await gql<{ createTag: Row }>(CREATE_TAG, { typeId, name: 'Dairy' })
  ).createTag.id
  const cold = (
    await gql<{ createTag: Row }>(CREATE_TAG, { typeId, name: 'Cold' })
  ).createTag.id
  const shop = (
    await gql<{ createVendor: Row }>(CREATE_VENDOR, { name: 'Shop' })
  ).createVendor.id
  const market = (
    await gql<{ createVendor: Row }>(CREATE_VENDOR, { name: 'Market' })
  ).createVendor.id
  await gql(SET_TAG_ITEMS, { id: dairy, add: [milk], remove: [] })
  await gql(SET_TAG_ITEMS, { id: cold, add: [milk], remove: [] })
  await gql(SET_VENDOR_ITEMS, { id: shop, add: [milk], remove: [] })
  await gql(SET_VENDOR_ITEMS, { id: market, add: [milk], remove: [] })

  // When milk is added to Cold again (already there: skipped, no error)
  await gql(SET_TAG_ITEMS, { id: cold, add: [milk], remove: [] })
  // And Dairy goes to bread and leaves milk. LAST, so a removal that took
  // every tag of milk is not undone by a later step.
  await gql(SET_TAG_ITEMS, { id: dairy, add: [bread], remove: [milk] })
  // And Shop goes to bread and leaves milk
  await gql(SET_VENDOR_ITEMS, { id: shop, add: [bread], remove: [milk] })

  // Then each item keeps the links that were not named
  const { items } = await gql<{
    items: { id: string; tagIds: string[]; vendorIds: string[] }[]
  }>(ITEMS)
  const byId = new Map(items.map((i) => [i.id, i]))
  expect(byId.get(milk)?.tagIds).toEqual([cold])
  expect(byId.get(milk)?.vendorIds).toEqual([market])
  expect(byId.get(bread)?.tagIds).toEqual([dairy])
  expect(byId.get(bread)?.vendorIds).toEqual([shop])
})
