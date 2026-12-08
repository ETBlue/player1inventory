import { Kind } from 'graphql'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The read-only proof of the MCP endpoint (MCP plan PR 2b, task 2b.6; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 10, "Read-only,
// three ways"). The second way is in `runQuery.test.ts`; this file holds the
// other two:
//
//   1. every document the tools run is query-only;
//   2. each of the four tools runs once, through the SDK handler, the real
//      `runQuery`, the real schema and the real resolvers, against a Prisma
//      client whose WRITE methods throw. A tool that writes, or a resolver
//      that starts writing inside a query, answers "Internal error" here.
//
// ── THE FIXTURE (TRAP: `ensureHousehold`) ──
//
// MIA has `householdSetupAt` set and a membership in hh_a. Without them,
// `requireHousehold` → `ensureHousehold` would run a first sign-in, which
// WRITES (it makes a household), and the proxy would throw for a reason that
// has nothing to do with the tools. (With the household pin of task 2b.4,
// `ensureHousehold` is not even reached; the fixture does not rely on that.)

const WRITE_METHODS = [
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]
const WRITE_ROOT = ['$executeRaw', '$executeRawUnsafe', '$transaction']

vi.mock('../prisma.js', async () => {
  const { createHouseholdWorld } = await import('../../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../../test/ownedRowFake.js')
  const { createCartFake } = await import('../../test/cartFake.js')
  const { householdMemberRow, householdRow, locationMemberRow } = await import('../../test/householdRows.js')
  const { makeStock } = await import('../../test/stockFake.js')

  const T = new Date('2026-11-01T00:00:00.000Z')
  const world = createHouseholdWorld()
  world.stock.reset(
    [{ id: 'loc_home', householdId: 'hh_a', name: 'Home', order: 0, createdAt: T, updatedAt: T }],
    [// `isActive: true` by hand: the fake applies no column default, and
    // `ItemStock.isActive` is non-null in GraphQL.
    makeStock({ id: 'st_milk', itemId: 'milk', locationId: 'loc_home', targetQuantity: 3, refillThreshold: 1, isActive: true })],
  )
  world.seedHouseholds({
    households: [{ ...householdRow('hh_a', 'user_mia'), name: 'The Lin home' }],
    householdMembers: [householdMemberRow('hh_a', 'user_mia', 'owner')],
    locationMembers: [locationMemberRow('loc_home', 'user_mia', 'organizer')],
  })
  world.setActiveHousehold('user_mia', 'hh_a')
  // Two notes at Home (notes plan PR 4): the location note and the Costco
  // cart note, through the real `locationNotes` resolver.
  world.locationNotes.state.rows.push(
    { id: 'n_loc', locationId: 'loc_home', targetKey: 'location', vendorId: null, shelfId: null, recipeId: null, text: 'Fridge is broken', updatedAt: T, updatedById: 'user_mia' },
    { id: 'n_costco', locationId: 'loc_home', targetKey: 'vendor:v_costco', vendorId: 'v_costco', shelfId: null, recipeId: null, text: 'Use the member card', updatedAt: T, updatedById: 'user_mia' },
  )

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const itemVendors = [{ itemId: 'milk', vendorId: 'v_costco' }]
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    scope: 'householdId',
    rows: [
      {
        id: 'milk',
        householdId: 'hh_a',
        name: 'Milk',
        names: { en: 'Milk', tw: '牛奶' },
        packageUnit: 'bottle',
        packageUnitNames: { en: 'bottle' },
        measurementUnit: null,
        measurementUnitNames: {},
        amountPerPackage: null,
        targetUnit: 'package',
        consumeAmount: 1,
        consumable: true,
        expirationMode: 'disabled',
        createdAt: T,
        updatedAt: T,
      },
    ],
    relations: (row) => ({ tags: [], vendors: itemVendors.filter((r) => r.itemId === row.id) }),
  })
  const vendor = createOwnedRowFake<Row>({
    model: 'Vendor',
    scope: 'householdId',
    rows: [
      {
        id: 'v_costco',
        householdId: 'hh_a',
        name: 'Costco',
        names: { en: 'Costco', tw: '好市多' },
        description: 'The big shop on the hill',
      },
    ],
  })
  const carts = createCartFake({
    carts: [{ id: 'loc_home:v_costco', locationId: 'loc_home', lastPurchasedAt: null }],
    cartItems: [
      { id: 'ci_1', cartId: 'loc_home:v_costco', itemId: 'milk', quantity: 2, userId: 'user_mia', addedAt: T, updatedAt: T },
    ],
  })

  const client: Record<string, unknown> = {
    ...world.client,
    item: item.client,
    vendor: vendor.client,
    cart: carts.client.cart,
    cartItem: carts.client.cartItem,
  }

  // Every model: its reads pass, its writes throw. Every write method on the
  // root throws too.
  const writes: string[] = []
  const guard = (model: string, target: Record<string, unknown>) =>
    new Proxy(target, {
      get(obj, key) {
        if (typeof key === 'string' && WRITE_METHODS.includes(key)) {
          return () => {
            writes.push(`${model}.${key}`)
            throw new Error(`readOnly.test: ${model}.${key} is a write`)
          }
        }
        return Reflect.get(obj, key)
      },
    })
  const prisma = new Proxy(client, {
    get(obj, key) {
      if (key === '$writes') return writes
      if (typeof key === 'string' && WRITE_ROOT.includes(key)) {
        return () => {
          writes.push(key)
          throw new Error(`readOnly.test: ${key} is a write`)
        }
      }
      const value = Reflect.get(obj, key)
      return value && typeof value === 'object' && typeof key === 'string' ? guard(key, value as Record<string, unknown>) : value
    },
  })
  return { prisma }
})

import { prisma } from '../prisma.js'
import * as documents from './documents.js'
import { createMcpWebHandler } from './handler.js'
import { authInfoOf, rpcBody, rpcRequest } from '../../test/mcpRpc.js'

const writes = (prisma as unknown as { $writes: string[] }).$writes

afterEach(() => {
  vi.restoreAllMocks()
})

describe('every MCP document', () => {
  it('holds query operations only', () => {
    const all = Object.entries(documents)
    // Six documents on 2026-12-07, seven since notes PR 4; the count only
    // proves the loop ran. The new notes document must be among them.
    expect(all.length).toBeGreaterThanOrEqual(7)
    expect(all.map(([name]) => name)).toContain('LOCATION_NOTES')
    for (const [name, document] of all) {
      const operations = document.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION)
      expect(operations.length, name).toBeGreaterThan(0)
      for (const op of operations) expect(op.operation, name).toBe('query')
    }
  })
})

async function callTool(name: string, args: Record<string, unknown> = {}) {
  const auth = { tokenId: 'tok_1', userId: 'user_mia', householdId: 'hh_a' }
  const response = await createMcpWebHandler().fetch(rpcRequest(1, 'tools/call', { name, arguments: args }), {
    authInfo: authInfoOf(auth),
  })
  return (await rpcBody(response)).result
}

describe('each MCP tool, against a Prisma client whose writes throw', () => {
  it.each([
    ['list_locations', {}, (r: Record<string, unknown>) => expect(r.defaultLocationId).toBe('loc_home')],
    ['list_vendors', {}, (r: Record<string, unknown>) => expect(r.vendors).toEqual([
          { id: 'v_costco', names: { en: 'Costco', tw: '好市多' }, description: 'The big shop on the hill' },
        ])],
    [
      'get_carts',
      {},
      (r: Record<string, unknown>) => {
        const carts = JSON.stringify(r.carts)
        expect(carts).toContain('"quantity":2')
        // Who added the line and when, through the real `CartItem` field
        // resolvers (`setActiveHousehold` names the User row `user_mia`).
        expect(carts).toContain('"addedBy":{"id":"user_mia","name":"user_mia","deleted":false}')
        expect(carts).toContain('"addedAt":"2026-11-01T00:00:00.000Z"')
        // The notes and the vendor description, through the real
        // `locationNotes` and `Vendor.description` resolvers (notes PR 4).
        expect(r.locationNote).toMatchObject({ text: 'Fridge is broken', updatedAt: '2026-11-01T00:00:00.000Z' })
        expect(carts).toContain('"note":{"text":"Use the member card"')
        expect(carts).toContain('"description":"The big shop on the hill"')
      },
    ],
    [
      'get_shopping_needs',
      { vendorId: 'v_costco' },
      (r: Record<string, unknown>) => {
        expect(JSON.stringify(r.inThisCart)).toContain('"itemId":"milk"')
        expect(r.locationNote).toMatchObject({ text: 'Fridge is broken' })
        expect(r.cartNote).toMatchObject({ text: 'Use the member card' })
      },
    ],
  ])('%s answers and writes nothing', async (name, args, check) => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const before = writes.length
    const result = await callTool(name, args)
    // An answer, not an error: a write would have made it "Internal error".
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    check(result.structuredContent)
    expect(writes.slice(before)).toEqual([])
  })
})
