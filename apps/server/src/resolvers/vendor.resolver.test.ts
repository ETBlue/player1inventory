import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'

// ─── Mock Prisma ─────────────────────────────────────────────────────────────

// `location`, `householdMember` and `locationMember` are the STATEFUL fakes
// joined in `src/test/householdWorld.ts`: createVendor's permanent cart needs
// a locationId, checked through `requireLocationRole`, and the vendor itself
// needs household role `manager` (`requireCatalogRole`). A call recorder
// cannot answer "did it pick the right one".
//
// Every role here is a row `seedWorld` writes. Nothing is derived from a
// location's `userId` (households H3a task 3.7 removed `derivedRoles` from
// this file). The role checks themselves, with three people, are tested in
// `catalog-household.resolver.test.ts`.
vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const world = createHouseholdWorld()
  return {
    prisma: {
      vendor: {
        findMany: vi.fn(),
        // The two reads `requireOwnRowOrUnclaimed` (lib/authz.ts) makes.
        // Ownership itself is tested against a stateful fake in
        // catalog-ownership.resolver.test.ts; here they only say "the row is
        // the caller's" (or, for the missing-row tests, "no row").
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      cart: {
        upsert: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
        findMany: vi.fn(),
      },
      cartItem: {
        deleteMany: vi.fn(),
      },
      ...world.client,
      // Handle onto the fakes, hung off the mocked client because a
      // `vi.mock` factory is hoisted above every import and cannot close over
      // a module-scope binding.
      $world: world,
    },
  }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'

const mockPrisma = prisma as unknown as {
  vendor: {
    findMany: ReturnType<typeof vi.fn>
    findUnique: ReturnType<typeof vi.fn>
    findFirst: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    update: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
  }
  cart: {
    upsert: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
    deleteMany: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
  }
  cartItem: {
    deleteMany: ReturnType<typeof vi.fn>
  }
  $world: HouseholdWorld
}

// THREE locations: the caller's default, the caller's other one, and a
// stranger's. A one-location fixture could not tell "the caller's DEFAULT
// location" apart from "the first location" or "any location".
const LOC_DEFAULT = 'loc_kitchen'
const LOC_OTHER = 'loc_garage'
const LOC_STRANGER = 'loc_theirs'

const T = new Date('2026-11-01T00:00:00.000Z')

// Three households: the caller's (`hh_test`, both of the caller's
// locations), a stranger's (`hh_other`), and `user_B`'s, who has no location.
// Each person is the `owner` of their own household and the `organizer` of
// their own locations.
function seedWorld() {
  const world = mockPrisma.$world
  world.reset()
  world.stock.reset(
    [
      // Not first on purpose.
      { id: LOC_OTHER, householdId: 'hh_test' },
      { id: LOC_DEFAULT, householdId: 'hh_test' },
      { id: LOC_STRANGER, householdId: 'hh_other' },
    ],
    [],
  )
  const household = (id: string, ownerId: string) => ({
    id,
    name: `${id} name`,
    ownerId,
    ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4,
    createdAt: T,
    updatedAt: T,
  })
  const owner = (householdId: string, userId: string) => ({
    householdId,
    userId,
    role: 'owner' as const,
    joinedAt: T,
  })
  const organizer = (locationId: string, userId: string) => ({
    locationId,
    userId,
    role: 'organizer' as const,
    createdAt: T,
  })
  world.seedHouseholds({
    households: [
      household('hh_test', 'user_test123'),
      household('hh_other', 'user_other'),
      household('hh_b', 'user_B'),
    ],
    householdMembers: [
      owner('hh_test', 'user_test123'),
      owner('hh_other', 'user_other'),
      owner('hh_b', 'user_B'),
    ],
    locationMembers: [
      organizer(LOC_OTHER, 'user_test123'),
      organizer(LOC_DEFAULT, 'user_test123'),
      organizer(LOC_STRANGER, 'user_other'),
    ],
  })
}

// ─── Test setup ───────────────────────────────────────────────────────────────

let server: ApolloServer<Context>
const ctx: Context = { userId: 'user_test123' }

beforeEach(async () => {
  vi.clearAllMocks()
  seedWorld()
  // Every vendor id these tests name is the caller's own, unless a test says otherwise.
  mockPrisma.vendor.findUnique.mockImplementation(async ({ where }) => ({ id: where.id }))
  mockPrisma.vendor.findFirst.mockImplementation(async ({ where }) => ({ id: where.id }))
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})

// ─── helpers ─────────────────────────────────────────────────────────────────

async function execOp(query: string, variables?: Record<string, unknown>) {
  const r = await server.executeOperation({ query, variables }, { contextValue: ctx })
  return r.body.kind === 'single' ? r.body.singleResult : null
}

// ─── Vendor resolvers ─────────────────────────────────────────────────────────

describe('Vendor resolvers', () => {
  it('user can create a vendor via GraphQL', async () => {
    // Given prisma.vendor.create resolves with a new vendor
    const newVendor = { id: 'v_1', name: 'Costco', householdId: 'hh_test' }
    mockPrisma.vendor.create.mockResolvedValue(newVendor)
    // createVendor also upserts a permanent cart with the vendor ID
    mockPrisma.cart.upsert.mockResolvedValue({ id: 'v_1', locationId: LOC_DEFAULT, lastPurchasedAt: null })

    // When creating a vendor at the caller's default location
    const result = await execOp(
      `mutation CreateVendor($name: String!, $locationId: ID!) {
        createVendor(name: $name, locationId: $locationId) { id name }
      }`,
      { name: 'Costco', locationId: LOC_DEFAULT },
    )

    // Then the vendor is returned
    const vendor = result?.data?.createVendor as { id: string; name: string }
    expect(vendor.name).toBe('Costco')
    expect(vendor.id).toBeDefined()
    // And the row is written into the caller's household, with no `userId`
    // (households H3a task 3.14 dropped the column)
    expect(mockPrisma.vendor.create).toHaveBeenCalledWith({
      // No links sent: an empty list (catalog templates plan PR L1). No
      // categories sent: an empty list too (vendor categories plan PR VC1a).
      data: { name: 'Costco', names: { en: 'Costco' }, links: [], categories: [], householdId: 'hh_test' },
    })
    // And a permanent cart is created/ensured for the new vendor, at the
    // location the caller NAMED. `createVendor(locationId:)` is `ID!` since
    // PR 3b Task 4 and the default-location fallback is gone.
    //
    // This case names the caller's default, so it cannot tell "the location I
    // asked for" apart from "the caller's default" — the Garage case in
    // cartBootstrap.test.ts is what does that.
    //
    // The id is `${locationId}:${vendorId}` since PR 3b. A bare 'v_1' here is
    // an id the migration's guard forbids.
    expect(mockPrisma.cart.upsert).toHaveBeenCalledWith({
      where: { id: `${LOC_DEFAULT}:v_1` },
      // No `userId`: `Cart.userId` is gone since households H3b task B.3
      create: { id: `${LOC_DEFAULT}:v_1`, locationId: LOC_DEFAULT },
      update: {},
    })
  })

  it("createVendor refuses a location of the caller's other household, and writes nothing (issue #381 gap 2)", async () => {
    // Given the caller is ALSO a manager of hh_other and a participant at
    // LOC_STRANGER, and the target household is pinned to hh_test (H4 plan
    // rule 16). Without the second household, "the location's household"
    // and "the caller's household" are the same answer.
    const world = mockPrisma.$world
    world.households.state.householdMembers.push({
      householdId: 'hh_other',
      userId: 'user_test123',
      role: 'manager',
      joinedAt: T,
    })
    world.households.state.locationMembers.push({
      locationId: LOC_STRANGER,
      userId: 'user_test123',
      role: 'participant',
      createdAt: T,
    })
    // hh_test is the caller's active household (decision T14 of the H5b
    // plan). A household pinned on `requestCache` would be forgotten before
    // the `Mutation` field runs (decision T15).
    world.setActiveHousehold('user_test123', 'hh_test')
    const pinned: Context = { userId: 'user_test123' }
    const CREATE = `mutation CreateVendor($name: String!, $locationId: ID!) {
      createVendor(name: $name, locationId: $locationId) { id name }
    }`
    mockPrisma.vendor.create.mockResolvedValue({ id: 'v_9', name: 'Lidl', householdId: 'hh_test' })
    mockPrisma.cart.upsert.mockResolvedValue({ id: 'x', locationId: LOC_DEFAULT, lastPurchasedAt: null })

    // When the caller creates a vendor of hh_test with its cart at LOC_STRANGER
    const refused = await server.executeOperation(
      { query: CREATE, variables: { name: 'Lidl', locationId: LOC_STRANGER } },
      { contextValue: pinned },
    )

    // Then it is FORBIDDEN, and no vendor and no cart was written
    const body = refused.body.kind === 'single' ? refused.body.singleResult : null
    expect(body?.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(mockPrisma.vendor.create).not.toHaveBeenCalled()
    expect(mockPrisma.cart.upsert).not.toHaveBeenCalled()

    // And the same call with a location of hh_test passes, so the refusal
    // above came from the household, not from something else in the call
    const allowed = await server.executeOperation(
      { query: CREATE, variables: { name: 'Lidl', locationId: LOC_DEFAULT } },
      { contextValue: pinned },
    )
    expect(allowed.body.kind === 'single' ? allowed.body.singleResult.errors : 'not single').toBeUndefined()
    expect(mockPrisma.vendor.create).toHaveBeenCalledTimes(1)
  })

  it('user can list their vendors', async () => {
    // Given one vendor for this user
    mockPrisma.vendor.findMany.mockResolvedValue([
      { id: 'v_1', name: 'Costco', userId: 'user_test123' },
    ])

    // When listing vendors
    const result = await execOp(`query { vendors { id name } }`)

    // Then all vendors are returned
    const vendors = result?.data?.vendors as { id: string }[]
    expect(Array.isArray(vendors)).toBe(true)
    expect(vendors).toHaveLength(1)
    expect(mockPrisma.vendor.findMany).toHaveBeenCalledWith({ where: { householdId: 'hh_test' } })
  })

  it('user can update a vendor', async () => {
    // Given Prisma returns the updated vendor
    mockPrisma.vendor.update.mockResolvedValue({
      id: 'v_1', name: 'New Name', userId: 'user_test123',
    })

    // When updating the vendor name
    const result = await execOp(
      `mutation UpdateVendor($id: ID!, $name: String) {
        updateVendor(id: $id, name: $name) { id name }
      }`,
      { id: 'v_1', name: 'New Name' },
    )

    // Then the updated vendor is returned
    expect((result?.data?.updateVendor as { name: string }).name).toBe('New Name')
  })

  it('returns NOT_FOUND error when updating a non-existent vendor', async () => {
    // Given no vendor row has that id
    mockPrisma.vendor.findUnique.mockResolvedValue(null)

    // When updating a non-existent vendor
    const result = await execOp(
      `mutation UpdateVendor($id: ID!, $name: String) {
        updateVendor(id: $id, name: $name) { id }
      }`,
      { id: 'does_not_exist', name: 'Anything' },
    )

    // Then a NOT_FOUND error is returned
    expect(result?.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })

  it('user can delete a vendor — its cart in EVERY location goes with it', async () => {
    // Given the vendor has a cart in two locations, and the caller also holds a
    // cart for a DIFFERENT vendor in one of them plus their own no-vendor cart.
    // Two locations, not one: with a single location "delete this vendor's
    // carts" and "delete the one cart whose id ends in the vendor id" are the
    // same set, so a resolver that handled only one location would still pass.
    mockPrisma.cart.findMany.mockResolvedValue([
      { id: `${LOC_DEFAULT}:v_1` },
      { id: `${LOC_OTHER}:v_1` },
      { id: `${LOC_DEFAULT}:v_2` },
      { id: `${LOC_DEFAULT}:no-vendor` },
    ])
    mockPrisma.cartItem.deleteMany.mockResolvedValue({ count: 0 })
    mockPrisma.cart.deleteMany.mockResolvedValue({ count: 2 })
    mockPrisma.vendor.delete.mockResolvedValue({ id: 'v_1' })

    // When deleting the vendor
    const result = await execOp(
      `mutation DeleteVendor($id: ID!) { deleteVendor(id: $id) }`,
      { id: 'v_1' },
    )

    // Then true is returned
    expect(result?.data?.deleteVendor).toBe(true)

    // And BOTH of that vendor's carts are deleted, in both locations
    const expectedIds = [`${LOC_DEFAULT}:v_1`, `${LOC_OTHER}:v_1`]
    expect(mockPrisma.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { cartId: { in: expectedIds } },
    })
    expect(mockPrisma.cart.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: expectedIds } },
    })

    // And the other vendor's cart and the no-vendor cart are NOT touched
    const deletedIds = mockPrisma.cart.deleteMany.mock.calls[0][0].where.id.in as string[]
    expect(deletedIds).not.toContain(`${LOC_DEFAULT}:v_2`)
    expect(deletedIds).not.toContain(`${LOC_DEFAULT}:no-vendor`)

    expect(mockPrisma.vendor.delete).toHaveBeenCalledWith({ where: { id: 'v_1' } })
  })

  it("deleting a vendor whose id contains ':' still finds its carts", async () => {
    // Given a vendor id that itself contains a colon. parseCartId splits on the
    // FIRST colon only, so `${locationId}:weird:vendor` parses back to the whole
    // vendor id. A resolver matching with endsWith or split(':')[1] fails here.
    mockPrisma.cart.findMany.mockResolvedValue([
      { id: `${LOC_DEFAULT}:weird:vendor` },
      { id: `${LOC_DEFAULT}:vendor` },
    ])
    mockPrisma.cartItem.deleteMany.mockResolvedValue({ count: 0 })
    mockPrisma.cart.deleteMany.mockResolvedValue({ count: 1 })
    mockPrisma.vendor.delete.mockResolvedValue({ id: 'weird:vendor' })

    // When deleting that vendor
    const result = await execOp(
      `mutation DeleteVendor($id: ID!) { deleteVendor(id: $id) }`,
      { id: 'weird:vendor' },
    )

    // Then only its own cart is deleted
    expect(result?.data?.deleteVendor).toBe(true)
    expect(mockPrisma.cart.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [`${LOC_DEFAULT}:weird:vendor`] } },
    })
  })

  it('returns false when deleting a non-existent vendor', async () => {
    // Given no vendor row has that id
    mockPrisma.vendor.findUnique.mockResolvedValue(null)

    // When deleting a non-existent vendor
    const result = await execOp(
      `mutation DeleteVendor($id: ID!) { deleteVendor(id: $id) }`,
      { id: 'does_not_exist' },
    )

    // Then false is returned, and nothing was deleted
    expect(result?.data?.deleteVendor).toBe(false)
    expect(mockPrisma.cart.deleteMany).not.toHaveBeenCalled()
    expect(mockPrisma.vendor.delete).not.toHaveBeenCalled()
  })

  it('does not return vendors belonging to another user', async () => {
    // Given no vendors in user_B's household
    mockPrisma.vendor.findMany.mockResolvedValue([])

    // When listing vendors as user_B
    const r = await server.executeOperation(
      { query: `query { vendors { id } }` },
      { contextValue: { userId: 'user_B' } },
    )
    const result = r.body.kind === 'single' ? r.body.singleResult : null

    // Then an empty list is returned
    expect(result?.data?.vendors).toHaveLength(0)
    expect(mockPrisma.vendor.findMany).toHaveBeenCalledWith({ where: { householdId: 'hh_b' } })
  })
})
