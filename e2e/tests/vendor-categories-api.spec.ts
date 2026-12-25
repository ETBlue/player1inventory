import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID, E2E_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// Vendor categories on real Postgres, vendor categories plan PR VC1a
// (docs/features/vendors/2026-12-25-vendor-categories-plan.md; design
// docs/features/vendors/2026-12-19-vendor-categories-design.md, 5.1). The
// write rule is `vendorCategoriesForWrite`
// (apps/server/src/lib/vendorCategories.ts). The server unit tests run it
// against the hand-written Prisma fake. This file is the only check of the
// real `text[]` column, "Vendor"."categories":
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `createVendor` with two keys stores them in the built-in order; a create with none reads [] |
//   | 2    | `updateVendor` with no `categories` keeps them; `[]` clears them |
//   | 3    | an unknown key is refused (VENDOR_CATEGORY_INVALID) on create and update, and nothing changes |
//   | 4    | `bulkCreateVendors` and `bulkUpsertVendors` drop an unknown key and keep the row; an upsert row with no `categories` keeps the stored list |
//   | 5    | a household member cannot set categories (FORBIDDEN) |
//
// No browser: this file checks the API only.
// Cloud only: it is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts). Not in `NEON_SPECS`: no lock, race or socket.

type CategorizedVendor = { id: string; name: string; categories: string[] }

const FIELDS = 'id name categories'
const CREATE_VENDOR = `mutation ($name: String!, $categories: [String!]) {
  createVendor(name: $name, categories: $categories) { ${FIELDS} }
}`
const UPDATE_VENDOR = `mutation ($id: ID!, $name: String, $categories: [String!]) {
  updateVendor(id: $id, name: $name, categories: $categories) { ${FIELDS} }
}`
const GET_VENDORS = `query { vendors { ${FIELDS} } }`
const BULK_CREATE_VENDORS = `mutation ($vendors: [VendorInput!]!) {
  bulkCreateVendors(vendors: $vendors) { id }
}`
const BULK_UPSERT_VENDORS = `mutation ($vendors: [VendorInput!]!) {
  bulkUpsertVendors(vendors: $vendors) { id }
}`

/** `makeGql` throws the GraphQL errors as JSON text. These match the refusals. */
const VENDOR_CATEGORY_INVALID = /"reason":"VENDOR_CATEGORY_INVALID"/
const FORBIDDEN = /"code":"FORBIDDEN"/

const OWNER = `${E2E_SECOND_USER_ID}-vendorcat-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-vendorcat-member`

async function vendorsOf(gql: ReturnType<typeof makeGql>) {
  const { vendors } = await gql<{ vendors: CategorizedVendor[] }>(GET_VENDORS)
  return new Map(vendors.map((v) => [v.name, v.categories]))
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: it starts clean whatever ran before it (E2E speed plan, D7).
  await cleanupCloudData(request, [MEMBER, OWNER, E2E_USER_ID])
})

test('user can create a vendor with two categories, stored in the built-in order', async ({
  request,
}) => {
  const gql = makeGql(request)

  // When a vendor is created with two keys out of the built-in order, and one with none
  const { createVendor } = await gql<{ createVendor: CategorizedVendor }>(
    CREATE_VENDOR,
    { name: 'Costco', categories: ['online', 'warehouse'] },
  )
  await gql(CREATE_VENDOR, { name: 'Corner Shop' })

  // Then the answer and a fresh read give the built-in order, and [] for none
  expect(createVendor.categories).toEqual(['warehouse', 'online'])
  const stored = await vendorsOf(gql)
  expect(stored.get('Costco')).toEqual(['warehouse', 'online'])
  expect(stored.get('Corner Shop')).toEqual([])
})

test('user keeps the categories on a rename, and can clear them with an empty list', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given a vendor with two categories
  const { createVendor } = await gql<{ createVendor: CategorizedVendor }>(
    CREATE_VENDOR,
    { name: 'PX Mart', categories: ['supermarket', 'online'] },
  )

  // When it is renamed without categories
  await gql(UPDATE_VENDOR, { id: createVendor.id, name: 'PX' })

  // Then the categories stay
  expect((await vendorsOf(gql)).get('PX')).toEqual(['supermarket', 'online'])

  // When the categories are set to []
  await gql(UPDATE_VENDOR, { id: createVendor.id, categories: [] })

  // Then the list is empty
  expect((await vendorsOf(gql)).get('PX')).toEqual([])
})

test('user cannot save a category that is not a built-in key', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given a vendor with one category (a present thing first)
  const { createVendor } = await gql<{ createVendor: CategorizedVendor }>(
    CREATE_VENDOR,
    { name: 'Carrefour', categories: ['hypermarket'] },
  )

  // When a create and an update send an unknown key
  await expect(
    gql(CREATE_VENDOR, { name: 'Bad', categories: ['grocery'] }),
  ).rejects.toThrow(VENDOR_CATEGORY_INVALID)
  await expect(
    gql(UPDATE_VENDOR, {
      id: createVendor.id,
      categories: ['hypermarket', 'Supermarket'],
    }),
  ).rejects.toThrow(VENDOR_CATEGORY_INVALID)

  // Then no vendor "Bad" was written, and the stored list did not change
  const stored = await vendorsOf(gql)
  expect([...stored.keys()]).toEqual(['Carrefour'])
  expect(stored.get('Carrefour')).toEqual(['hypermarket'])
})

test('user can import vendors with an unknown category, which is dropped', async ({
  request,
}) => {
  const gql = makeGql(request)

  // Given a stored vendor with one category
  const { createVendor } = await gql<{ createVendor: CategorizedVendor }>(
    CREATE_VENDOR,
    { name: 'Watsons', categories: ['drugstore'] },
  )

  // When a backup creates one vendor with an unknown key, replaces the stored
  // vendor with an unknown key, and replaces it again with no categories
  await gql(BULK_CREATE_VENDORS, {
    vendors: [
      {
        id: 'vendorcat-new',
        name: 'Daiso',
        categories: ['grocery', 'online', 'home-goods'],
      },
    ],
  })
  await gql(BULK_UPSERT_VENDORS, {
    vendors: [
      {
        id: createVendor.id,
        name: 'Watsons',
        categories: ['pharmacy', 'grocery', 'drugstore'],
      },
    ],
  })
  const afterUpsert = await vendorsOf(gql)
  await gql(BULK_UPSERT_VENDORS, {
    vendors: [{ id: createVendor.id, name: 'Watsons' }],
  })

  // Then the unknown key is gone, the rows are written, the keys are sorted,
  // and a row with no categories kept the stored list
  expect(afterUpsert.get('Daiso')).toEqual(['home-goods', 'online'])
  expect(afterUpsert.get('Watsons')).toEqual(['drugstore', 'pharmacy'])
  expect((await vendorsOf(gql)).get('Watsons')).toEqual([
    'drugstore',
    'pharmacy',
  ])
})

test('household member cannot set the categories of a vendor', async ({
  request,
}) => {
  // Given an owner with a vendor, and a household member
  const owner = makeGql(request, OWNER)
  const { createVendor } = await owner<{ createVendor: CategorizedVendor }>(
    CREATE_VENDOR,
    { name: 'Costco', categories: ['warehouse'] },
  )
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const member = makeGql(request, MEMBER)

  // When the member tries to change the categories
  await expect(
    member(UPDATE_VENDOR, { id: createVendor.id, categories: ['online'] }),
  ).rejects.toThrow(FORBIDDEN)

  // Then the member can read the vendor, and the stored list did not change
  expect((await vendorsOf(member)).get('Costco')).toEqual(['warehouse'])
})
