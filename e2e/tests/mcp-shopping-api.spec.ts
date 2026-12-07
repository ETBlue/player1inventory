import { expect, test } from '@playwright/test'
import { CLOUD_GRAPHQL_URL, E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import {
  addHouseholdMember,
  createInvite,
  joinHousehold,
} from '../helpers/cloudUsers'
import { callTool, MCP_PROTOCOL_VERSION, mcpCall } from '../helpers/mcpClient'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The read-only `/mcp` endpoint on real Postgres (MCP plan PR 2b,
// docs/global/mcp/2026-12-06-mcp-shopping-plan.md). The server unit tests run
// the tools against the hand-written Prisma fakes (apps/server/src/lib/mcp/).
// This file runs the real protocol, the real token check and the real
// resolvers' SQL.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | `initialize`; `tools/list` gives the four tools; each tool once on seeded data; `get_shopping_needs` with `vendorId` gives the three groups |
//   | 2    | a location `viewer` sees only their location, and is refused another one |
//   | 3    | a person in two households: a token made for A keeps reading A after the person switches the app to B |
//   | 4    | no token, a made-up token and a revoked token are each `401` with `WWW-Authenticate: Bearer`; a valid token on `/graphql` reads nothing (a negative control) |
//
// No browser: the web has no token page yet (MCP plan PR 3b). Cloud only: it
// is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts).

const OWNER = `${E2E_SECOND_USER_ID}-mcp-owner`
const VIEWER = `${E2E_SECOND_USER_ID}-mcp-viewer`
const PAT = `${E2E_SECOND_USER_ID}-mcp-pat`
const BEN = `${E2E_SECOND_USER_ID}-mcp-ben`
const ALL_USERS = [VIEWER, PAT, OWNER, BEN]

type Gql = ReturnType<typeof makeGql>
type Row = { id: string }

const LOCATIONS = `query { locations { id name } }`
const HOUSEHOLD = `query { household { id name } }`
const CREATE_LOCATION = `mutation ($name: String!) { createLocation(name: $name) { id } }`
const CREATE_VENDOR = `mutation ($name: String!, $names: [LocalizedNameInput!], $locationId: ID) {
  createVendor(name: $name, names: $names, locationId: $locationId) { id }
}`
const CREATE_ITEM = `mutation ($input: CreateItemInput!) { createItem(input: $input) { id } }`
const UPSERT_STOCK = `mutation ($itemId: ID!, $locationId: ID!, $input: ItemStockInput!) {
  upsertItemStock(itemId: $itemId, locationId: $locationId, input: $input) { id }
}`
const VENDOR_CART = `query ($vendorId: ID, $locationId: ID!) {
  vendorCart(vendorId: $vendorId, locationId: $locationId) { id }
}`
const ADD_TO_CART = `mutation ($cartId: ID!, $itemId: ID!, $quantity: Int!) {
  addToCart(cartId: $cartId, itemId: $itemId, quantity: $quantity) { id }
}`
const CREATE_TOKEN = `mutation ($name: String!, $householdId: ID!) {
  createAccessToken(name: $name, expiry: NEVER, householdId: $householdId) {
    plainToken
    token { id }
  }
}`
const REVOKE_TOKEN = `mutation ($id: ID!) { revokeAccessToken(id: $id) { id revokedAt } }`
const SET_ACTIVE = `mutation ($householdId: ID!) {
  setActiveHousehold(householdId: $householdId) { id }
}`

type NeedLine = {
  itemId: string
  status: string
  inCart: number
  carts: { vendor: { id: string } | null; quantity: number }[]
}

async function firstSignIn(gql: Gql) {
  const home = (await gql<{ locations: Row[] }>(LOCATIONS)).locations[0]?.id
  if (!home) throw new Error('no Home after first sign-in')
  const { household } = await gql<{ household: Row & { name: string } }>(
    HOUSEHOLD,
  )
  return { home, household }
}

async function makeToken(gql: Gql, householdId: string) {
  return (
    await gql<{
      createAccessToken: { plainToken: string; token: Row }
    }>(CREATE_TOKEN, { name: 'E2E agent', householdId })
  ).createAccessToken
}

async function item(
  gql: Gql,
  name: string,
  vendorIds: string[],
  locationId: string,
  stock: { packedQuantity: number; refillThreshold: number },
) {
  const { createItem } = await gql<{ createItem: Row }>(CREATE_ITEM, {
    input: { name, vendorIds, packageUnit: 'pack' },
  })
  await gql(UPSERT_STOCK, {
    itemId: createItem.id,
    locationId,
    input: { targetQuantity: 4, unpackedQuantity: 0, ...stock },
  })
  return createItem.id
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: every user at once.
  await cleanupCloudData(request, ALL_USERS)
})

test('user can read carts and shopping needs through the MCP endpoint with a token', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)
  // Given a household with a vendor, three items and a cart row
  const { home, household } = await firstSignIn(gql)
  const costco = (
    await gql<{ createVendor: Row }>(CREATE_VENDOR, {
      name: 'Costco',
      names: [
        { lang: 'en', value: 'Costco' },
        { lang: 'tw', value: '好市多' },
      ],
      locationId: home,
    })
  ).createVendor.id
  const pxmart = (
    await gql<{ createVendor: Row }>(CREATE_VENDOR, {
      name: '全聯',
      locationId: home,
    })
  ).createVendor.id
  // Milk: empty, sold at Costco. Eggs: low, no vendor. Rice: empty, sold
  // only at PX Mart. Tea: fine, but in the Costco cart.
  const milk = await item(gql, 'Milk', [costco], home, {
    packedQuantity: 0,
    refillThreshold: 1,
  })
  const eggs = await item(gql, 'Eggs', [], home, {
    packedQuantity: 2,
    refillThreshold: 2,
  })
  const rice = await item(gql, 'Rice', [pxmart], home, {
    packedQuantity: 0,
    refillThreshold: 1,
  })
  const tea = await item(gql, 'Tea', [costco], home, {
    packedQuantity: 5,
    refillThreshold: 1,
  })
  const cart = (
    await gql<{ vendorCart: Row }>(VENDOR_CART, {
      vendorId: costco,
      locationId: home,
    })
  ).vendorCart.id
  const addedAfter = Date.now()
  await gql(ADD_TO_CART, { cartId: cart, itemId: tea, quantity: 3 })
  const addedBefore = Date.now()
  const { plainToken } = await makeToken(gql, household.id)

  // When an agent starts a session
  const init = await mcpCall(request, plainToken, 'initialize', {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'e2e', version: '1' },
  })
  // Then the server answers with its name
  expect(init.status).toBe(200)
  expect(init.body.result?.serverInfo).toMatchObject({
    name: 'player1inventory',
  })

  // And it lists the four read-only tools
  const list = await mcpCall(request, plainToken, 'tools/list')
  const tools = (list.body.result?.tools ?? []) as { name: string }[]
  expect(tools.map((t) => t.name).sort()).toEqual([
    'get_carts',
    'get_shopping_needs',
    'list_locations',
    'list_vendors',
  ])

  // And each tool reads the seeded data
  const locations = await callTool<{
    household: { id: string }
    defaultLocationId: string
    locations: { id: string; role: string }[]
  }>(request, plainToken, 'list_locations')
  expect(locations.household.id).toBe(household.id)
  expect(locations.defaultLocationId).toBe(home)
  expect(locations.locations).toEqual([
    expect.objectContaining({ id: home, role: 'organizer' }),
  ])

  const vendors = await callTool<{
    vendors: { id: string; names: Record<string, string> }[]
  }>(request, plainToken, 'list_vendors')
  expect(vendors.vendors).toContainEqual({
    id: costco,
    names: { en: 'Costco', tw: '好市多' },
  })

  const carts = await callTool<{
    carts: {
      vendor: { id: string } | null
      items: {
        itemId: string
        quantity: number
        addedBy: { id: string; name: string; deleted: boolean } | null
        addedAt: string | null
        updatedAt: string | null
      }[]
    }[]
  }>(request, plainToken, 'get_carts')
  expect(carts.carts).toEqual([
    expect.objectContaining({
      vendor: expect.objectContaining({ id: costco }),
      items: [expect.objectContaining({ itemId: tea, quantity: 3 })],
    }),
  ])
  // Who added the line and when (2026-12-07): the owner, during this test.
  // Read on real SQL through the new CartItem columns and field resolvers.
  const teaLine = carts.carts[0]?.items[0]
  expect(teaLine?.addedBy).toEqual(
    expect.objectContaining({ id: OWNER, deleted: false }),
  )
  const addedAt = Date.parse(teaLine?.addedAt ?? '')
  // A second of slack each way for clock rounding between the two processes.
  expect(addedAt).toBeGreaterThanOrEqual(addedAfter - 1000)
  expect(addedAt).toBeLessThanOrEqual(addedBefore + 1000)
  expect(teaLine?.updatedAt).toBe(teaLine?.addedAt)

  const needs = await callTool<{ needs: NeedLine[] }>(
    request,
    plainToken,
    'get_shopping_needs',
  )
  expect(needs.needs.map((n) => [n.itemId, n.status]).sort()).toEqual(
    [
      [eggs, 'at_refill'],
      [milk, 'below_refill'],
      [rice, 'below_refill'],
    ].sort(),
  )

  // And with vendorId, the three groups; Rice (only at PX Mart) is in none
  const groups = await callTool<{
    inThisCart: NeedLine[]
    lowSoldHereNotInCart: NeedLine[]
    lowNoVendorSet: NeedLine[]
  }>(request, plainToken, 'get_shopping_needs', { vendorId: costco })
  expect(groups.inThisCart.map((n) => [n.itemId, n.status, n.inCart])).toEqual([
    [tea, 'ok', 3],
  ])
  // `carts` names the cart that holds inCart (added 2026-12-07)
  expect(groups.inThisCart[0]?.carts).toEqual([
    {
      vendor: expect.objectContaining({ id: costco }),
      quantity: 3,
      addedBy: expect.objectContaining({ id: OWNER, deleted: false }),
      addedAt: teaLine?.addedAt,
      updatedAt: teaLine?.addedAt,
    },
  ])
  expect(groups.lowSoldHereNotInCart.map((n) => n.itemId)).toEqual([milk])
  expect(groups.lowNoVendorSet.map((n) => n.itemId)).toEqual([eggs])
})

test('location viewer reads only their own location through the MCP endpoint', async ({
  request,
}) => {
  const owner = makeGql(request, OWNER)
  // Given a household with Home and Office, and a viewer of Home only
  const { home, household } = await firstSignIn(owner)
  const office = (
    await owner<{ createLocation: Row }>(CREATE_LOCATION, { name: 'Office' })
  ).createLocation.id
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: VIEWER,
    householdRole: 'member',
    locations: [{ locationId: home, role: 'viewer' }],
  })
  const { plainToken } = await makeToken(makeGql(request, VIEWER), household.id)

  // When the viewer's agent lists locations
  const locations = await callTool<{
    defaultLocationId: string
    locations: { id: string; role: string }[]
  }>(request, plainToken, 'list_locations')

  // Then only Home is listed, as a viewer
  expect(locations.locations).toEqual([
    expect.objectContaining({ id: home, role: 'viewer' }),
  ])
  expect(locations.defaultLocationId).toBe(home)
  // And Office is refused with the tool's message
  await expect(
    callTool(request, plainToken, 'get_carts', { locationId: office }),
  ).rejects.toThrow('This token cannot read that location.')
})

test('user token keeps reading its household after the user switches the app to another', async ({
  request,
}) => {
  const pat = makeGql(request, PAT)
  const ben = makeGql(request, BEN)
  // Given PAT owns A, with an item (so the join keeps A), and joins BEN's B
  const a = await firstSignIn(pat)
  await item(pat, 'Pat item', [], a.home, {
    packedQuantity: 0,
    refillThreshold: 1,
  })
  const b = await firstSignIn(ben)
  const invite = await createInvite(request, BEN, 'member', [
    { locationId: b.home, role: 'viewer' },
  ])
  await joinHousehold(request, PAT, invite)
  // And PAT acts in A, and makes a token for A
  await pat(SET_ACTIVE, { householdId: a.household.id })
  const { plainToken } = await makeToken(pat, a.household.id)
  const before = await callTool<{ household: Row; locations: Row[] }>(
    request,
    plainToken,
    'list_locations',
  )
  expect(before.household.id).toBe(a.household.id)

  // When PAT switches the app to B
  await pat(SET_ACTIVE, { householdId: b.household.id })
  expect((await pat<{ household: Row }>(HOUSEHOLD)).household.id).toBe(
    b.household.id,
  )

  // Then the token still reads A, and A's location only
  const after = await callTool<{ household: Row; locations: Row[] }>(
    request,
    plainToken,
    'list_locations',
  )
  expect(after.household.id).toBe(a.household.id)
  expect(after.locations.map((l) => l.id)).toEqual([a.home])
})

test('user token is refused when missing, unknown or revoked, and never works on /graphql', async ({
  request,
}) => {
  const gql = makeGql(request, OWNER)
  const { household } = await firstSignIn(gql)
  const { plainToken, token } = await makeToken(gql, household.id)
  // A valid token works first (a present thing before the absences)
  expect((await mcpCall(request, plainToken, 'tools/list')).status).toBe(200)

  // When there is no token, or a made-up one
  for (const bad of [undefined, `p1i_pat_${'A'.repeat(43)}`]) {
    const answer = await mcpCall(request, bad, 'tools/list')
    // Then the answer is 401 with the Bearer challenge
    expect(answer.status).toBe(401)
    expect(answer.response.headers()['www-authenticate']).toBe('Bearer')
  }

  // When the token is used on /graphql, with no E2E user header
  const graphql = await request.post(CLOUD_GRAPHQL_URL, {
    headers: {
      Authorization: `Bearer ${plainToken}`,
      'Content-Type': 'application/json',
    },
    data: { query: HOUSEHOLD },
  })
  // Then it reads nothing: no household, only an error (a negative control:
  // /graphql never reads tokens). The error is NOT `UNAUTHENTICATED` here:
  // the E2E server mounts no `clerkMiddleware`, so a request without
  // `x-e2e-user-id` fails at context creation ("clerkMiddleware should be
  // registered before using getAuth"). Production answers `UNAUTHENTICATED`;
  // apps/server/src/lib/graphqlContext.test.ts pins that path.
  const answer = (await graphql.json()) as {
    data?: { household?: unknown } | null
    errors?: unknown[]
  }
  expect(answer.data?.household).toBeUndefined()
  expect(answer.errors?.length).toBeGreaterThan(0)

  // When the token is revoked
  await gql(REVOKE_TOKEN, { id: token.id })
  // Then the same token gets 401
  const revoked = await mcpCall(request, plainToken, 'tools/list')
  expect(revoked.status).toBe(401)
  expect(revoked.response.headers()['www-authenticate']).toBe('Bearer')
})
