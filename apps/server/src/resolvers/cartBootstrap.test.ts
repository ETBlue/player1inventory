import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'

// ─── Mock Prisma ─────────────────────────────────────────────────────────────
//
// PR 3b Task 2: cloud copies local mode's two halves of cart creation.
// `createVendor` writes ONE cart, at the location the caller is looking at
// (apps/web/src/db/operations.ts `createVendor`). Every other location gets
// that vendor's cart from `bootstrapCarts` when it becomes active
// (operations.ts `bootstrapCarts`). Neither half is a read path.
//
// BOTH tables are stateful fakes here, unlike `cart.resolver.test.ts` which
// uses call recorders. The question this file asks spans two mutations — "after
// I create a vendor in the Kitchen and switch to the Garage, does the vendor
// have a cart in the Garage" — and only an end state can answer it. A recorder
// would stay green if the two halves built ids that did not match each other.
//
// `user`, `household`, `householdMember`, `locationMember`, `location` and
// `itemStock` are `householdWorld` (src/test/householdWorld.ts). Every role is
// a row `seed` writes. Nothing is derived from a location's `userId`:
// households H3a task 3.8 removed `derivedRoles` from this file.
vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createShoppingFake } = await import('../test/shoppingFake.js')
  const world = createHouseholdWorld()
  const shoppingFake = createShoppingFake()
  world.extend(shoppingFake.client, [shoppingFake.state as unknown as Record<string, unknown>])
  return {
    prisma: {
      ...world.client,
      // Handles onto the fakes' state, hung off the mocked client because a
      // `vi.mock` factory is hoisted above every import and cannot close over
      // a module-scope binding.
      $world: world,
      $shoppingFake: shoppingFake,
    },
  }
})

import { prisma } from '../lib/prisma.js'
import type { LocationRole } from '../lib/authz.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { ShoppingFake } from '../test/shoppingFake.js'

const mockPrisma = prisma as unknown as {
  $world: HouseholdWorld
  $shoppingFake: ShoppingFake
}

const world = mockPrisma.$world
const stockFake = world.stock
const shoppingFake = mockPrisma.$shoppingFake

// THREE locations. The caller's default (Kitchen), the caller's non-default one
// (Garage), and a stranger's — which is ALSO flagged isDefault.
//
// Every test below puts the thing under test at the GARAGE, the non-default
// one. With a single location "the location the caller asked for" and "the
// caller's default location" are the same value, so the test would pass against
// a resolver that ignored the argument entirely (root CLAUDE.md → the fixture
// is what fails, not the assertion). The stranger's row makes "the caller's
// location" distinguishable from "the first default location in the table".
const LOC_DEFAULT = 'loc_kitchen'
const LOC_OTHER = 'loc_garage'
const LOC_STRANGER = 'loc_theirs'

const ctx: Context = { userId: 'user_test123' }
let server: ApolloServer<Context>

// ── The three-person fixture (plan H3a, rule 10) ──
//
// | Person        | Household | Household role | Location roles                                  |
// |---------------|-----------|----------------|-------------------------------------------------|
// | user_test123  | hh_test   | owner          | LOC_DEFAULT: organizer; LOC_OTHER: set by test  |
// | user_member   | hh_test   | manager        | LOC_DEFAULT, LOC_OTHER: organizer               |
// | user_other    | hh_other  | owner          | LOC_STRANGER: organizer                         |
//
// user_member is a `manager` so they can make a vendor too: a vendor made by
// another member of the household is one `bootstrapCarts` must not miss.
function seed(options: { callerRoleOnOther?: LocationRole } = {}) {
  const callerRoleOnOther = options.callerRoleOnOther ?? 'organizer'
  world.reset()
  stockFake.reset(
    [
      // The default is deliberately NOT first: a resolver that took
      // `locations[0]` would otherwise pass by coincidence.
      { id: LOC_OTHER, householdId: 'hh_test' },
      { id: LOC_DEFAULT, householdId: 'hh_test' },
      { id: LOC_STRANGER, householdId: 'hh_other' },
    ],
    [],
  )
  world.seedHouseholds({
    households: [householdRow('hh_test', 'user_test123'), householdRow('hh_other', 'user_other')],
    householdMembers: [
      householdMemberRow('hh_test', 'user_test123', 'owner'),
      householdMemberRow('hh_test', 'user_member', 'manager'),
      householdMemberRow('hh_other', 'user_other', 'owner'),
    ],
    locationMembers: [
      locationMemberRow(LOC_DEFAULT, 'user_test123', 'organizer'),
      locationMemberRow(LOC_OTHER, 'user_test123', callerRoleOnOther),
      locationMemberRow(LOC_DEFAULT, 'user_member', 'organizer'),
      locationMemberRow(LOC_OTHER, 'user_member', 'organizer'),
      locationMemberRow(LOC_STRANGER, 'user_other', 'organizer'),
    ],
  })
  shoppingFake.reset([], [])
}

beforeEach(async () => {
  vi.clearAllMocks()
  seed()
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function execOp(
  query: string,
  variables?: Record<string, unknown>,
  context = ctx,
) {
  const r = await server.executeOperation({ query, variables }, { contextValue: context })
  return r.body.kind === 'single' ? r.body.singleResult : null
}

const CREATE_VENDOR = `mutation CreateVendor($name: String!, $locationId: ID!) {
  createVendor(name: $name, locationId: $locationId) { id name }
}`

const BOOTSTRAP = `mutation Bootstrap($locationId: ID!) {
  bootstrapCarts(locationId: $locationId) { id }
}`

function cartIds(): string[] {
  return shoppingFake.state.carts.map((c) => c.id).sort()
}

// ─── createVendor: the first half ────────────────────────────────────────────

describe('createVendor pre-creates the cart at ONE location', () => {
  it('user creating a vendor while viewing the Garage gets the cart THERE', async () => {
    // Given the caller is looking at their Garage, which is NOT their default
    // When they create a vendor
    const result = await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_OTHER })

    // Then the vendor's cart exists in the Garage
    expect(result?.errors).toBeUndefined()
    const vendorId = (result?.data?.createVendor as { id: string }).id
    expect(cartIds()).toEqual([`${LOC_OTHER}:${vendorId}`])

    // And NOT in the Kitchen. This is the assertion a one-location fixture
    // could not make: it is what tells "the location asked for" apart from
    // "the caller's default location".
    expect(cartIds()).not.toContain(`${LOC_DEFAULT}:${vendorId}`)

    // And the cart row carries the same location its id names, and no
    // owner: `Cart.userId` is gone since households H3b task B.3
    expect(shoppingFake.state.carts[0]).toEqual({
      id: `${LOC_OTHER}:${vendorId}`,
      locationId: LOC_OTHER,
      lastPurchasedAt: null,
    })
  })

  // Bug 2026-12-30 (docs/features/locations/2026-12-30-bug-last-updated-order.md):
  // an empty cart is not a change to the location's data, so it must not
  // move the location up in the "Last updated" sort.
  it('the empty vendor cart does not move Location.dataUpdatedAt', async () => {
    // Given the Garage has a known date
    const before = new Date('2026-01-01T00:00:00.000Z')
    await prisma.location.updateMany({ where: { id: LOC_OTHER }, data: { dataUpdatedAt: before } })

    // When the caller creates a vendor while looking at the Garage
    const result = await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_OTHER })

    // Then the cart is there, and the date did not move
    expect(result?.errors).toBeUndefined()
    expect(cartIds()).toHaveLength(1)
    const row = await prisma.location.findUnique({ where: { id: LOC_OTHER } })
    expect(row?.dataUpdatedAt).toEqual(before)
  })

  it('omitting locationId writes no cart anywhere — the default-location fallback is still gone', async () => {
    // Given no locationId is sent. Until PR 3b Task 4 the server fell back to
    // the caller's DEFAULT location, so a vendor created while viewing the
    // Garage got its cart in the Kitchen. From PR 3b Task 4 the argument was
    // `ID!` and an omitted one failed validation. Since households H5 (review
    // of task F.7) it is optional again, for a household with no location:
    // the vendor is written and NO cart, not a cart at some location the
    // caller did not name. See src/schema/vendor.graphql.
    const result = await execOp(
      `mutation CreateVendorNoLocation($name: String!) {
        createVendor(name: $name) { id name }
      }`,
      { name: 'Costco' },
    )

    // Then the vendor is written, and no cart at all: neither the caller's
    // location nor any other.
    expect(result?.errors).toBeUndefined()
    expect(shoppingFake.state.vendors).toHaveLength(1)
    expect(cartIds()).toEqual([])
  })

  it("creating a vendor at another user's location is FORBIDDEN, and writes nothing", async () => {
    // Given a location id belonging to somebody else
    // When the caller sends it
    const result = await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_STRANGER })

    // Then the mutation is refused by requireLocationRole
    expect(result?.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')

    // And neither the vendor nor a cart was written. The role check runs BEFORE
    // the vendor row, so a refusal leaves no orphan vendor behind.
    expect(shoppingFake.state.vendors).toHaveLength(0)
    expect(shoppingFake.state.carts).toHaveLength(0)
  })
})

// ─── bootstrapCarts: the second half ─────────────────────────────────────────

describe('bootstrapCarts fills in the locations createVendor skipped', () => {
  it('user switching to the Garage finds the cart for a vendor made in the Kitchen', async () => {
    // Given a vendor created while the Kitchen was active
    const created = await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_DEFAULT })
    const vendorId = (created?.data?.createVendor as { id: string }).id
    // And that vendor has NO cart in the Garage yet — this is the gap Task 2
    // closes, and the state the assertion below has to move away from
    expect(cartIds()).not.toContain(`${LOC_OTHER}:${vendorId}`)

    // When the user switches to the Garage, which is what calls this mutation
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })

    // Then the Garage has both the vendor's cart and the no-vendor cart
    expect(result?.errors).toBeUndefined()
    expect(cartIds()).toContain(`${LOC_OTHER}:${vendorId}`)
    expect(cartIds()).toContain(`${LOC_OTHER}:no-vendor`)

    // And the Kitchen gained nothing: it still holds only the one cart
    // createVendor wrote. A bootstrap that ignored its argument and wrote every
    // location would add `${LOC_DEFAULT}:no-vendor` here.
    expect(cartIds().filter((id) => id.startsWith(`${LOC_DEFAULT}:`))).toEqual([
      `${LOC_DEFAULT}:${vendorId}`,
    ])
  })

  it('bootstrapCarts returns that location\'s carts, not every location\'s', async () => {
    // Given one vendor, with its cart already in the Kitchen
    const created = await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_DEFAULT })
    const vendorId = (created?.data?.createVendor as { id: string }).id

    // When the Garage is bootstrapped
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })

    // Then exactly the Garage's two carts come back, in id order
    const returned = (result?.data?.bootstrapCarts as { id: string }[]).map((c) => c.id)
    expect(returned).toEqual(
      [`${LOC_OTHER}:${vendorId}`, `${LOC_OTHER}:no-vendor`].sort(),
    )
    // And the Kitchen's cart is NOT in the result
    expect(returned).not.toContain(`${LOC_DEFAULT}:${vendorId}`)
  })

  it('running bootstrapCarts twice creates nothing the second time', async () => {
    // Given the Garage has been bootstrapped once
    await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_DEFAULT })
    await execOp(BOOTSTRAP, { locationId: LOC_OTHER })
    const after = cartIds()

    // When it is bootstrapped again — the active location changes back and
    // forth all the time
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })

    // Then no duplicate id is attempted. `Cart.id` is a primary key and the
    // fake raises P2002 on a second insert, so a resolver that skipped its
    // "which of these already exist" read would fail here, not pass quietly.
    expect(result?.errors).toBeUndefined()
    expect(cartIds()).toEqual(after)
  })

  it("bootstrapCarts ignores another household's vendors", async () => {
    // Given the caller has one vendor and a stranger in another household has
    // another
    const created = await execOp(CREATE_VENDOR, { name: 'Costco', locationId: LOC_DEFAULT })
    const vendorId = (created?.data?.createVendor as { id: string }).id
    shoppingFake.state.vendors.push({
      id: 'vendor_stranger',
      name: 'Their Shop',
      householdId: 'hh_other',
    })

    // When the caller bootstraps their Garage
    await execOp(BOOTSTRAP, { locationId: LOC_OTHER })

    // Then only their household's vendor got a cart. The fake models Prisma's
    // `where` semantics, so dropping the `householdId` filter from the vendor
    // read would create `${LOC_OTHER}:vendor_stranger` here.
    expect(cartIds()).toEqual(
      [
        `${LOC_DEFAULT}:${vendorId}`,
        `${LOC_OTHER}:${vendorId}`,
        `${LOC_OTHER}:no-vendor`,
      ].sort(),
    )
  })

  it("bootstrapping another user's location is FORBIDDEN, and writes nothing", async () => {
    // Given a location id belonging to somebody else
    // When the caller sends it
    const result = await execOp(BOOTSTRAP, { locationId: LOC_STRANGER })

    // Then it is refused, and no cart was created under that location
    expect(result?.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(shoppingFake.state.carts).toHaveLength(0)
  })

  it('a location with no vendors still gets its no-vendor cart', async () => {
    // Given the caller has no vendors at all
    // When they switch to the Garage
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })

    // Then the Garage gets the no-vendor cart on its own. Local mode's
    // bootstrapCarts writes that one unconditionally too.
    expect(result?.errors).toBeUndefined()
    expect(cartIds()).toEqual([`${LOC_OTHER}:no-vendor`])
  })
})

// ─── Households H3a task 3.8 ─────────────────────────────────────────────────

describe('bootstrapCarts reads the vendors of the location\'s household', () => {
  it('user gets a cart for a vendor another member of the household made', async () => {
    // Given user_member, a manager of the same household, made a vendor while
    // looking at the Kitchen
    const created = await execOp(
      CREATE_VENDOR,
      { name: 'Farmers Market', locationId: LOC_DEFAULT },
      { userId: 'user_member' },
    )
    expect(created?.errors).toBeUndefined()
    const vendorId = (created?.data?.createVendor as { id: string }).id

    // When the caller bootstraps the Garage
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })

    // Then the Garage has a cart for that vendor too. Until task 3.8 the
    // vendor read was `where: { userId }`, so only the caller's own vendors
    // got a cart.
    expect(result?.errors).toBeUndefined()
    expect(cartIds()).toContain(`${LOC_OTHER}:${vendorId}`)
  })
})

describe('bootstrapCarts needs location role participant', () => {
  it('a location viewer cannot bootstrap carts, and no cart is written', async () => {
    seed({ callerRoleOnOther: 'viewer' })
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })
    expect(result?.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(shoppingFake.state.carts).toHaveLength(0)
  })

  it('a location participant can bootstrap carts', async () => {
    seed({ callerRoleOnOther: 'participant' })
    const result = await execOp(BOOTSTRAP, { locationId: LOC_OTHER })
    expect(result?.errors).toBeUndefined()
    expect(cartIds()).toEqual([`${LOC_OTHER}:no-vendor`])
  })
})
