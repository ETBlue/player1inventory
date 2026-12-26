import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `Vendor.categories` (vendor categories design 2026-12-19, 5.1; plan PR
// VC1a, task VC1a.4) through every vendor writer: `createVendor`,
// `updateVendor`, `bulkCreateVendors`, `bulkUpsertVendors`.
//
// | Writer | An unknown key |
// |---|---|
// | `createVendor`, `updateVendor` | `BAD_USER_INPUT`, reason `VENDOR_CATEGORY_INVALID`, nothing written |
// | the two imports | the key is DROPPED; the row is written |
//
// The stored vendor starts WITH two categories, so "absent keeps" and
// "write []" give different answers.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  type Row = { id: string; householdId: string } & Record<string, unknown>
  const vendor = createOwnedRowFake<Row>({ model: 'Vendor', scope: 'householdId' })
  const { createLinkSuggestionFake } = await import('../test/linkSuggestionFake.js')
  const suggestions = createLinkSuggestionFake()
  const { createVendorCategorySuggestionFake } = await import('../test/vendorCategorySuggestionFake.js')
  const categorySuggestions = createVendorCategorySuggestionFake()

  const client: Record<string, unknown> = {
    ...world.client,
    vendor: vendor.client,
    linkSuggestion: suggestions.client,
    vendorCategorySuggestion: categorySuggestions.client,
  }
  const stores = [world.users.state, world.households.state, world.stock.state, vendor.state, suggestions.state, categorySuggestions.state] as unknown as Record<
    string,
    unknown
  >[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return { prisma: { ...client, $world: world, $vendor: vendor, $categorySuggestions: categorySuggestions } }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { VendorCategorySuggestionFake } from '../test/vendorCategorySuggestionFake.js'

type Row = Record<string, unknown> & { id: string }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $vendor: { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
  $categorySuggestions: VendorCategorySuggestionFake
}
const world = handles.$world
const store = handles.$vendor
const categorySuggestions = handles.$categorySuggestions

const T = new Date('2026-11-01T00:00:00.000Z')

function seed() {
  world.reset()
  world.stock.reset([{ id: 'loc-kitchen', householdId: 'hh-1', name: 'Kitchen', order: 0 }], [])
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'caller', ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T },
    ],
    householdMembers: [
      { householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T },
      { householdId: 'hh-1', userId: 'plain-member', role: 'member', joinedAt: T },
    ],
    locationMembers: [],
  })
  categorySuggestions.reset()
  store.reset([
    {
      id: 'ven-1',
      householdId: 'hh-1',
      name: 'PX Mart',
      names: { en: 'PX Mart' },
      links: [],
      categories: ['supermarket', 'online'],
    },
  ])
}

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})
beforeEach(() => seed())

async function exec(query: string, variables: Record<string, unknown> = {}, userId = 'caller') {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

const rowOf = (id: string) => {
  const row = store.state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no vendor row ${id}`)
  return row
}

const FIELDS = '{ id categories }'
const CREATE = `mutation ($categories: [String!]) { createVendor(name: "Costco", categories: $categories) ${FIELDS} }`
const UPDATE = `mutation ($categories: [String!], $name: String) { updateVendor(id: "ven-1", name: $name, categories: $categories) ${FIELDS} }`
const BULK_CREATE = `mutation ($vendors: [VendorInput!]!) { bulkCreateVendors(vendors: $vendors) ${FIELDS} }`
const BULK_UPSERT = `mutation ($vendors: [VendorInput!]!) { bulkUpsertVendors(vendors: $vendors) ${FIELDS} }`

describe('vendor categories: createVendor', () => {
  it('user can create a vendor with two categories, stored in the built-in order', async () => {
    // When the caller sends the keys out of order
    const result = await exec(CREATE, { categories: ['warehouse', 'supermarket'] })

    // Then the row and the answer hold them in the built-in order
    expect(result.errors).toBeUndefined()
    const created = result.data?.createVendor as { id: string; categories: string[] }
    expect(rowOf(created.id).categories).toEqual(['supermarket', 'warehouse'])
    expect(created.categories).toEqual(['supermarket', 'warehouse'])
  })

  it('a create with no categories stores an empty list', async () => {
    const result = await exec(CREATE)

    expect(result.errors).toBeUndefined()
    const created = result.data?.createVendor as { id: string; categories: string[] }
    expect(rowOf(created.id).categories).toEqual([])
    expect(created.categories).toEqual([])
  })

  it('a create with an unknown key is refused (VENDOR_CATEGORY_INVALID), and nothing is written', async () => {
    const result = await exec(CREATE, { categories: ['supermarket', 'grocery'] })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'VENDOR_CATEGORY_INVALID' })
    expect(store.state.rows).toHaveLength(1)
  })
})

describe('vendor categories: updateVendor', () => {
  it('user can change the categories of a vendor', async () => {
    const result = await exec(UPDATE, { categories: ['pharmacy', 'drugstore'] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').categories).toEqual(['drugstore', 'pharmacy'])
  })

  it('a save that stores a suggested category finishes its waiting AI suggestion; a rejected row and other keys stay', async () => {
    // Given waiting AI suggestions for pharmacy and organic, and a rejected one for drugstore
    const base = { householdId: 'hh-1', vendorId: 'ven-1', source: 'agent', suggestedById: 'plain-member' }
    await categorySuggestions.client.create({ data: { ...base, id: 'p-pharmacy', category: 'pharmacy' } })
    await categorySuggestions.client.create({ data: { ...base, id: 'p-organic', category: 'organic' } })
    await categorySuggestions.client.create({ data: { ...base, id: 'r-drugstore', category: 'drugstore', state: 'rejected' } })

    // When the person saves pharmacy and drugstore by hand
    const result = await exec(UPDATE, { categories: ['pharmacy', 'drugstore'] })

    // Then the waiting pharmacy row is gone; organic waits; the rejected row stays
    expect(result.errors).toBeUndefined()
    expect(categorySuggestions.state.rows.map((r) => r.id).sort()).toEqual(['p-organic', 'r-drugstore'])
  })

  it('an update without categories keeps the stored list', async () => {
    const result = await exec(UPDATE, { name: 'PX' })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').categories).toEqual(['supermarket', 'online'])
  })

  it('an update with categories null keeps the stored list', async () => {
    const result = await exec(UPDATE, { categories: null })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').categories).toEqual(['supermarket', 'online'])
  })

  it('user can clear the categories with []', async () => {
    const result = await exec(UPDATE, { categories: [] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').categories).toEqual([])
  })

  it('an update with an unknown key is refused (VENDOR_CATEGORY_INVALID), and the list stays', async () => {
    const result = await exec(UPDATE, { categories: ['bakery', 'grocery'] })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'VENDOR_CATEGORY_INVALID' })
    expect(rowOf('ven-1').categories).toEqual(['supermarket', 'online'])
  })

  it('a household member cannot set categories (FORBIDDEN)', async () => {
    const result = await exec(UPDATE, { categories: ['bakery'] }, 'plain-member')

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'FORBIDDEN' })
    expect(rowOf('ven-1').categories).toEqual(['supermarket', 'online'])
  })
})

describe('vendor categories: the imports', () => {
  it('bulkCreateVendors drops an unknown key, sorts the rest and keeps the row', async () => {
    const result = await exec(BULK_CREATE, {
      vendors: [{ id: 'ven-new', name: 'Costco', categories: ['online', 'grocery', 'warehouse'] }],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-new').categories).toEqual(['warehouse', 'online'])
  })

  it('bulkCreateVendors stores an empty list for a row with no categories (an old backup)', async () => {
    const result = await exec(BULK_CREATE, { vendors: [{ id: 'ven-new', name: 'Costco' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-new').categories).toEqual([])
  })

  it('bulkUpsertVendors drops an unknown key and keeps the vendor', async () => {
    const result = await exec(BULK_UPSERT, {
      vendors: [{ id: 'ven-1', name: 'PX Mart', categories: ['grocery', 'hypermarket'] }],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').categories).toEqual(['hypermarket'])
  })

  it('bulkUpsertVendors keeps the stored list for a row with no categories (an old backup)', async () => {
    const result = await exec(BULK_UPSERT, { vendors: [{ id: 'ven-1', name: 'PX Mart' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').categories).toEqual(['supermarket', 'online'])
  })

  it('bulkUpsertVendors stores an empty list for a new row with no categories', async () => {
    const result = await exec(BULK_UPSERT, { vendors: [{ id: 'ven-new', name: 'Costco' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-new').categories).toEqual([])
  })
})
