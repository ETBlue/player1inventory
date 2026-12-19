import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Links on items and vendors, catalog templates plan PR L1, task L1.7
// (docs/global/catalog-templates/2026-12-10-catalog-templates-plan.md; design
// sections 5.1 to 5.3). The write rule is `linksForWrite` and the item mirror
// is `itemLinksForWrite`, both in apps/server/src/lib/links.ts. The server unit
// tests run them against the hand-written Prisma fake. This file runs them
// against real Postgres, where `links` is a JSONB array column:
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `createItem` with two links: the JSONB array is stored in order and read back |
//   | 2    | `updateItem` with the removed `wikidataUrl` field (plan PR L3) is refused, and the stored links stay |
//   | 3    | `createVendor` with three kinds; `updateVendor` with no `links` keeps them |
//   | 4    | `createVendor` with a link without a kind is refused (LINK_KIND_INVALID), and no vendor is written |
//   | 5    | `bulkCreateItems` and `bulkCreateVendors` drop an http:// link and keep the row |
//   | 6    | `bulkUpsertItems` with a row that has no `links` keeps the stored links; a row with the removed `wikidataUrl` field is refused |
//   | 7    | link titles (plan PR L1b): stored in the JSONB array and read back; an item save and a vendor rename with no `links` keep them |
//   | 8    | a title over 100 code points: `createVendor` is refused (LINK_TITLE_TOO_LONG); `bulkCreateItems` keeps the link without its title |
//   | 9    | cart description plan PR 1: an organizer writes a cart description and links with `setCartDescription`, `allCarts` reads them back |
//   | 10   | the same write by a participant is `FORBIDDEN`, and nothing is stored |
//
// Plan PR L3 removed `Item.wikidataUrl` and the `wikidataUrl` input fields
// from GraphQL (client API level 2). The server still writes the column as a
// mirror of `links`, but no request can read it, so this file checks only
// `links`. The mirror is checked in the server unit tests
// (apps/server/src/resolvers/item-links.resolver.test.ts).
//
// No browser: this file checks the API only.
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts). Not in `NEON_SPECS`: no lock, race or socket.

type Link = { url: string; kind: string | null }
type LinkedItem = { id: string; links: Link[] }
type LinkedVendor = { id: string; links: Link[] }

const ITEM_FIELDS = 'id links { url kind }'
const VENDOR_FIELDS = 'id links { url kind }'

const CREATE_ITEM = `mutation ($input: CreateItemInput!) {
  createItem(input: $input) { ${ITEM_FIELDS} }
}`
const UPDATE_ITEM = `mutation ($id: ID!, $input: UpdateItemInput!) {
  updateItem(id: $id, input: $input) { ${ITEM_FIELDS} }
}`
const GET_ITEM = `query ($id: ID!) { item(id: $id) { ${ITEM_FIELDS} } }`
const CREATE_VENDOR = `mutation ($name: String!, $links: [LinkInput!]) {
  createVendor(name: $name, links: $links) { ${VENDOR_FIELDS} }
}`
const UPDATE_VENDOR = `mutation ($id: ID!, $name: String) {
  updateVendor(id: $id, name: $name) { ${VENDOR_FIELDS} }
}`
const GET_VENDORS = `query { vendors { ${VENDOR_FIELDS} } }`
const BULK_CREATE_ITEMS = `mutation ($items: [ItemInput!]!) {
  bulkCreateItems(items: $items) { id }
}`
const BULK_UPSERT_ITEMS = `mutation ($items: [ItemInput!]!) {
  bulkUpsertItems(items: $items) { id }
}`
const BULK_CREATE_VENDORS = `mutation ($vendors: [VendorInput!]!) {
  bulkCreateVendors(vendors: $vendors) { id }
}`

const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const WIKI_NEW = 'https://www.wikidata.org/wiki/Q37562'
const FDC = 'https://fdc.nal.usda.gov/food-details/171287/nutrients'
const SITE = { url: 'https://www.pxmart.com.tw/', kind: 'website' }
const SHOP = { url: 'https://shop.pxmart.com.tw/', kind: 'online-shop' }
const STORES = { url: 'https://www.pxmart.com.tw/stores', kind: 'store-list' }
// One store on a map service (vendor links plan PR V1a)
const MAP = { url: 'https://maps.app.goo.gl/pxmartNeihu', kind: 'map' }
const ISO = '2026-12-01T00:00:00.000Z'

/** `makeGql` throws the GraphQL errors as JSON text. These match the refusals. */
// A request that names the removed field fails GraphQL validation
// ("Field \"wikidataUrl\" is not defined by type ...").
const NO_WIKIDATA_URL_FIELD = /wikidataUrl/
const LINK_KIND_INVALID = /"reason":"LINK_KIND_INVALID"/
const LINK_TITLE_TOO_LONG = /"reason":"LINK_TITLE_TOO_LONG"/

// The link title (plan PR L1b). Only tests 7 and 8 select it, so the
// `toEqual` checks of tests 1 to 6 stay as they were.
type TitledLink = Link & { title: string | null }
const TITLED_ITEM_FIELDS = 'id links { url kind title }'
const TITLED_VENDOR_FIELDS = 'id links { url kind title }'
const GET_TITLED_ITEM = `query ($id: ID!) { item(id: $id) { ${TITLED_ITEM_FIELDS} } }`
const GET_TITLED_VENDORS = `query { vendors { ${TITLED_VENDOR_FIELDS} } }`

const importItem = (id: string, extra: Record<string, unknown>) => ({
  id,
  name: 'Milk',
  tagIds: [],
  targetUnit: 'package',
  consumeAmount: 1,
  createdAt: ISO,
  updatedAt: ISO,
  ...extra,
})

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request)
})

test('user can create an item with two links, in order', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given a new item with a FoodData Central link first and a Wikidata link second
  const { createItem } = await gql<{ createItem: LinkedItem }>(CREATE_ITEM, {
    input: { name: 'Milk', links: [{ url: FDC }, { url: WIKI }] },
  })

  // When the item is read back
  const { item } = await gql<{ item: LinkedItem }>(GET_ITEM, {
    id: createItem.id,
  })

  // Then both links come back in order, with no kind (read from the host
  // later)
  expect(item.links).toEqual([
    { url: FDC, kind: null },
    { url: WIKI, kind: null },
  ])
})

test('user keeps the links when a request sends the removed Wikidata URL field', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given an item with a FoodData Central link and a Wikidata link
  const { createItem } = await gql<{ createItem: LinkedItem }>(CREATE_ITEM, {
    input: { name: 'Milk', links: [{ url: FDC }, { url: WIKI }] },
  })

  // When a request sends a new Wikidata URL in the old `wikidataUrl` field
  await expect(
    gql(UPDATE_ITEM, {
      id: createItem.id,
      input: { wikidataUrl: WIKI_NEW },
    }),
  ).rejects.toThrow(NO_WIKIDATA_URL_FIELD)

  // Then the request is refused, and both stored links stay as they were
  const { item } = await gql<{ item: LinkedItem }>(GET_ITEM, {
    id: createItem.id,
  })
  expect(item.links).toEqual([
    { url: FDC, kind: null },
    { url: WIKI, kind: null },
  ])
})

test('user can create a vendor with three kinds of links, and a rename keeps them', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given a vendor with its website, online shop and store list
  const { createVendor } = await gql<{ createVendor: LinkedVendor }>(
    CREATE_VENDOR,
    {
      name: 'PX Mart',
      links: [SITE, SHOP, STORES],
    },
  )

  // When it is renamed with no `links` (an old bundle sends none)
  await gql(UPDATE_VENDOR, { id: createVendor.id, name: 'PX' })

  // Then the three links are still there, in order, each with its kind
  const { vendors } = await gql<{ vendors: LinkedVendor[] }>(GET_VENDORS)
  expect(vendors.find((v) => v.id === createVendor.id)?.links).toEqual([
    SITE,
    SHOP,
    STORES,
  ])
})

test('user can keep a map link on a vendor', async ({ request }) => {
  const gql = makeGql(request)

  // Given a vendor created with a website and the map of one store
  const { createVendor } = await gql<{ createVendor: LinkedVendor }>(
    CREATE_VENDOR,
    { name: 'PX Mart', links: [SITE, MAP] },
  )

  // When it is renamed with no `links`
  await gql(UPDATE_VENDOR, { id: createVendor.id, name: 'PX' })

  // Then both links are stored, the map link with its kind
  const { vendors } = await gql<{ vendors: LinkedVendor[] }>(GET_VENDORS)
  expect(vendors.find((v) => v.id === createVendor.id)?.links).toEqual([
    SITE,
    MAP,
  ])
})

test('user cannot create a vendor with a link that has no kind', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given at least one vendor read works (a present thing first)
  await gql(CREATE_VENDOR, { name: 'Costco', links: [SITE] })

  // When a vendor link has no kind
  await expect(
    gql(CREATE_VENDOR, {
      name: 'Bad',
      links: [{ url: 'https://example.com/' }],
    }),
  ).rejects.toThrow(LINK_KIND_INVALID)

  // Then no vendor named "Bad" was written
  const { vendors } = await gql<{
    vendors: (LinkedVendor & { name?: string })[]
  }>(`query { vendors { id name links { url kind } } }`)
  expect(vendors.map((v) => v.name)).toEqual(['Costco'])
})

test('user can import an item and a vendor with an http:// link, which is dropped', async ({
  request,
}) => {
  const gql = makeGql(request)

  // When a backup holds an http:// link on an item and on a vendor
  await gql(BULK_CREATE_ITEMS, {
    items: [
      importItem('e2e-links-item', {
        links: [{ url: 'http://old.example.com/' }, { url: WIKI }],
      }),
    ],
  })
  await gql(BULK_CREATE_VENDORS, {
    vendors: [
      {
        id: 'e2e-links-vendor',
        name: 'Costco',
        links: [{ url: 'http://old.example.com/', kind: 'website' }, SHOP],
      },
    ],
  })

  // Then both rows are written, without the http:// link
  const { item } = await gql<{ item: LinkedItem }>(GET_ITEM, {
    id: 'e2e-links-item',
  })
  expect(item.links).toEqual([{ url: WIKI, kind: null }])
  const { vendors } = await gql<{ vendors: LinkedVendor[] }>(GET_VENDORS)
  expect(vendors.find((v) => v.id === 'e2e-links-vendor')?.links).toEqual([
    SHOP,
  ])
})

test('user keeps the stored links when a backup row with no links replaces an item', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given an imported item with a FoodData Central link and a Wikidata link
  await gql(BULK_CREATE_ITEMS, {
    items: [
      importItem('e2e-links-upsert', { links: [{ url: FDC }, { url: WIKI }] }),
    ],
  })

  // When a row with the removed `wikidataUrl` field tries to replace it
  await expect(
    gql(BULK_UPSERT_ITEMS, {
      items: [importItem('e2e-links-upsert', { wikidataUrl: WIKI_NEW })],
    }),
  ).rejects.toThrow(NO_WIKIDATA_URL_FIELD)
  // And a row with no `links` replaces it (the web sends an old file's
  // `wikidataUrl` as `links`, and a file with neither as no key)
  await gql(BULK_UPSERT_ITEMS, {
    items: [importItem('e2e-links-upsert', { name: 'Whole milk' })],
  })

  // Then both stored links stay, in order
  const { item } = await gql<{ item: LinkedItem }>(GET_ITEM, {
    id: 'e2e-links-upsert',
  })
  expect(item.links).toEqual([
    { url: FDC, kind: null },
    { url: WIKI, kind: null },
  ])
})

test('user can save a title on a link, and a save with no links keeps it', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given an item with a titled FoodData Central link and a titled Wikidata link
  const { createItem } = await gql<{ createItem: LinkedItem }>(CREATE_ITEM, {
    input: {
      name: 'Milk',
      links: [
        { url: FDC, title: '  Raw milk  ' },
        { url: WIKI, title: 'Milk page' },
      ],
    },
  })
  // And a vendor with a titled online shop link
  const { createVendor } = await gql<{ createVendor: LinkedVendor }>(
    CREATE_VENDOR,
    { name: 'PX Mart', links: [SITE, { ...SHOP, title: 'Order before 3 pm' }] },
  )

  // When the item is renamed (no `links`, no titles)
  await gql(UPDATE_ITEM, {
    id: createItem.id,
    input: { name: 'Whole milk' },
  })
  // And the vendor is renamed (no `links`)
  await gql(UPDATE_VENDOR, { id: createVendor.id, name: 'PX' })

  // Then both titles of the item are still stored, trimmed
  const { item } = await gql<{
    item: { id: string; links: TitledLink[] }
  }>(GET_TITLED_ITEM, { id: createItem.id })
  expect(item.links).toEqual([
    { url: FDC, kind: null, title: 'Raw milk' },
    { url: WIKI, kind: null, title: 'Milk page' },
  ])
  // And the vendor's title too; a link with no title reads null
  const { vendors } = await gql<{
    vendors: { id: string; links: TitledLink[] }[]
  }>(GET_TITLED_VENDORS)
  expect(vendors.find((v) => v.id === createVendor.id)?.links).toEqual([
    { ...SITE, title: null },
    { ...SHOP, title: 'Order before 3 pm' },
  ])
})

test('user cannot save a link title over 100 characters, and an import keeps the link without it', async ({
  request,
}) => {
  const gql = makeGql(request)
  const long = 'a'.repeat(101)

  // Given at least one vendor read works (a present thing first)
  await gql(CREATE_VENDOR, { name: 'Costco', links: [SITE] })

  // When a direct write sends a title of 101 characters
  await expect(
    gql(CREATE_VENDOR, {
      name: 'Bad',
      links: [{ ...SHOP, title: long }],
    }),
  ).rejects.toThrow(LINK_TITLE_TOO_LONG)

  // Then no vendor named "Bad" was written
  const { vendors } = await gql<{ vendors: { name: string }[] }>(
    'query { vendors { name } }',
  )
  expect(vendors.map((v) => v.name)).toEqual(['Costco'])

  // When a backup holds the same long title on an item link
  await gql(BULK_CREATE_ITEMS, {
    items: [
      importItem('e2e-links-title', {
        links: [{ url: WIKI, title: long }],
      }),
    ],
  })

  // Then the item and its link are written, without the title
  const { item } = await gql<{ item: { links: TitledLink[] } }>(
    GET_TITLED_ITEM,
    { id: 'e2e-links-title' },
  )
  expect(item.links).toEqual([{ url: WIKI, kind: null, title: null }])
})

// ── Cart description (cart description plan PR 1, task 1.7) ─────────────────
//
// `setCartDescription` (apps/server/src/resolvers/cart.resolver.ts) on real
// Postgres: `Cart.links` is a JSONB column, and the upsert creates the cart row.
// The household owner makes the household and a vendor. Two people join it,
// BEFORE they send any request (`addHouseholdMember`).

const CART_OWNER = `${E2E_SECOND_USER_ID}-cartdesc-owner`
const CART_ORGANIZER = `${E2E_SECOND_USER_ID}-cartdesc-organizer`
const CART_PARTICIPANT = `${E2E_SECOND_USER_ID}-cartdesc-participant`
const FORBIDDEN = /"code":"FORBIDDEN"/

const SET_CART_DESCRIPTION = `mutation ($locationId: ID!, $vendorId: ID!, $description: String, $links: [LinkInput!]) {
  setCartDescription(locationId: $locationId, vendorId: $vendorId, description: $description, links: $links) {
    id description links { url kind title }
  }
}`
const ALL_CARTS = `query { allCarts { id description links { url kind title } } }`

type CartText = { id: string; description: string | null; links: TitledLink[] }

async function seedCartHousehold(request: Parameters<typeof makeGql>[0]) {
  const owner = makeGql(request, CART_OWNER)
  const { locations } = await owner<{ locations: { id: string }[] }>(
    'query { locations { id } }',
  )
  const home = locations[0]?.id
  if (!home) throw new Error('owner: no location after first sign-in')
  const { createVendor } = await owner<{ createVendor: { id: string } }>(
    CREATE_VENDOR,
    { name: 'Costco' },
  )
  await addHouseholdMember(request, {
    ownerUserId: CART_OWNER,
    memberUserId: CART_ORGANIZER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'organizer' }],
  })
  await addHouseholdMember(request, {
    ownerUserId: CART_OWNER,
    memberUserId: CART_PARTICIPANT,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'participant' }],
  })
  return { home, vendorId: createVendor.id, owner }
}

test.describe('cart description', () => {
  test.beforeEach(async ({ request }) => {
    await cleanupCloudData(request, [
      CART_PARTICIPANT,
      CART_ORGANIZER,
      CART_OWNER,
    ])
  })

  test('user can write a cart description and links as an organizer, and read them back', async ({
    request,
  }) => {
    // Given a vendor and a person who is organizer of Home
    const { home, vendorId } = await seedCartHousehold(request)
    const organizer = makeGql(request, CART_ORGANIZER)
    const links = [{ ...SITE, title: 'Branch page' }, STORES]

    // When the organizer saves a description and two links for that cart
    await organizer(SET_CART_DESCRIPTION, {
      locationId: home,
      vendorId,
      description: 'Neihu branch, 1 Main Road',
      links,
    })

    // Then allCarts gives the text and the links back, in order
    const { allCarts } = await organizer<{ allCarts: CartText[] }>(ALL_CARTS)
    const cart = allCarts.find((c) => c.id === `${home}:${vendorId}`)
    expect(cart?.description).toBe('Neihu branch, 1 Main Road')
    expect(cart?.links).toEqual([
      { ...SITE, title: 'Branch page' },
      { ...STORES, title: null },
    ])
  })

  test('user can keep a map link on a cart', async ({ request }) => {
    // Given a vendor and a person who is organizer of Home
    const { home, vendorId } = await seedCartHousehold(request)
    const organizer = makeGql(request, CART_ORGANIZER)

    // When the organizer saves the map of the branch for that cart
    await organizer(SET_CART_DESCRIPTION, {
      locationId: home,
      vendorId,
      links: [MAP],
    })

    // Then allCarts gives the map link back, with its kind
    const { allCarts } = await organizer<{ allCarts: CartText[] }>(ALL_CARTS)
    const cart = allCarts.find((c) => c.id === `${home}:${vendorId}`)
    expect(cart?.links).toEqual([{ ...MAP, title: null }])
  })

  test('user cannot write a cart description as a participant', async ({
    request,
  }) => {
    // Given a vendor, an organizer who has saved a description, and a participant
    const { home, vendorId } = await seedCartHousehold(request)
    const organizer = makeGql(request, CART_ORGANIZER)
    await organizer(SET_CART_DESCRIPTION, {
      locationId: home,
      vendorId,
      description: 'Neihu branch',
    })
    const participant = makeGql(request, CART_PARTICIPANT)

    // When the participant tries to replace the description and add a link
    await expect(
      participant(SET_CART_DESCRIPTION, {
        locationId: home,
        vendorId,
        description: 'Changed',
        links: [SITE],
      }),
    ).rejects.toThrow(FORBIDDEN)

    // Then the stored text is the organizer's, and no link was stored
    const { allCarts } = await organizer<{ allCarts: CartText[] }>(ALL_CARTS)
    const cart = allCarts.find((c) => c.id === `${home}:${vendorId}`)
    expect(cart?.description).toBe('Neihu branch')
    expect(cart?.links).toEqual([])
  })
})
