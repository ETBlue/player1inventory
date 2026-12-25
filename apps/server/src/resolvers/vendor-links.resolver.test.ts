import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// `Vendor.links` (catalog templates design 2026-12-10, 5.1 and 5.2; plan PR
// L1, task L1.6) through every vendor writer: `createVendor`, `updateVendor`,
// `bulkCreateVendors`, `bulkUpsertVendors`. A vendor link needs a kind
// (`website`, `online-shop`, `store-list`).
//
// | Writer | A broken link (no kind, unknown kind, http://) |
// |---|---|
// | `createVendor`, `updateVendor` | `BAD_USER_INPUT`, nothing written |
// | the two imports | the link is DROPPED; the row is written |
//
// The stored vendor starts WITH a link, so "absent keeps" and "write []"
// give different answers.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { runInTransaction } = await import('../test/stockFake.js')

  const world = createHouseholdWorld()
  type Row = { id: string; householdId: string } & Record<string, unknown>
  const vendor = createOwnedRowFake<Row>({ model: 'Vendor', scope: 'householdId' })
  // Link suggestions (vendor links plan PR V1b, task V1b.4).
  const { createLinkSuggestionFake } = await import('../test/linkSuggestionFake.js')
  const suggestions = createLinkSuggestionFake()

  const client: Record<string, unknown> = { ...world.client, vendor: vendor.client, linkSuggestion: suggestions.client }
  const stores = [world.users.state, world.households.state, world.stock.state, vendor.state, suggestions.state] as unknown as Record<
    string,
    unknown
  >[]
  client.$transaction = (arg: unknown) => runInTransaction(stores, client, arg)

  return { prisma: { ...client, $world: world, $vendor: vendor, $suggestions: suggestions } }
})

import { prisma } from '../lib/prisma.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { LinkSuggestionFake } from '../test/linkSuggestionFake.js'

type Row = Record<string, unknown> & { id: string }
const handles = prisma as unknown as {
  $world: HouseholdWorld
  $vendor: { state: { rows: Row[] }; reset: (rows?: Row[]) => void }
  $suggestions: LinkSuggestionFake
}
const world = handles.$world
const store = handles.$vendor
const suggestions = handles.$suggestions

const T = new Date('2026-11-01T00:00:00.000Z')
const SITE = { url: 'https://www.pxmart.com.tw/', kind: 'website' }
const SHOP = { url: 'https://shop.example.com/', kind: 'online-shop' }
const STORES = { url: 'https://www.pxmart.com.tw/stores', kind: 'store-list' }

function seed() {
  world.reset()
  world.stock.reset([{ id: 'loc-kitchen', householdId: 'hh-1', name: 'Kitchen', order: 0 }], [])
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'Home', ownerId: 'caller', ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth: 4, createdAt: T, updatedAt: T },
    ],
    householdMembers: [{ householdId: 'hh-1', userId: 'caller', role: 'owner', joinedAt: T }],
    locationMembers: [],
  })
  store.reset([{ id: 'ven-1', householdId: 'hh-1', name: 'PX Mart', names: { en: 'PX Mart' }, links: [SITE] }])
  suggestions.reset()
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

async function exec(query: string, variables: Record<string, unknown> = {}) {
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: 'caller' } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  return r.body.singleResult
}

const rowOf = (id: string) => {
  const row = store.state.rows.find((r) => r.id === id)
  if (!row) throw new Error(`no vendor row ${id}`)
  return row
}

const FIELDS = '{ id links { url kind } }'
// A map link (vendor links plan PR V1a): the place of one store on a map
const MAP = { url: 'https://maps.app.goo.gl/abc', kind: 'map' }
const CREATE = `mutation ($links: [LinkInput!]) { createVendor(name: "Costco", links: $links) ${FIELDS} }`
const UPDATE = `mutation ($links: [LinkInput!], $name: String) { updateVendor(id: "ven-1", name: $name, links: $links) ${FIELDS} }`
const BULK_CREATE = `mutation ($vendors: [VendorInput!]!) { bulkCreateVendors(vendors: $vendors) ${FIELDS} }`
const BULK_UPSERT = `mutation ($vendors: [VendorInput!]!) { bulkUpsertVendors(vendors: $vendors) ${FIELDS} }`

describe('vendor links: createVendor', () => {
  it('user can create a vendor with a map link', async () => {
    const result = await exec(CREATE, { links: [MAP] })

    expect(result.errors).toBeUndefined()
    expect(rowOf((result.data?.createVendor as { id: string }).id).links).toEqual([MAP])
  })

  it('user can create a vendor with three kinds of links', async () => {
    const result = await exec(CREATE, { links: [SITE, SHOP, STORES] })

    expect(result.errors).toBeUndefined()
    const created = result.data?.createVendor as { id: string; links: unknown }
    expect(rowOf(created.id).links).toEqual([SITE, SHOP, STORES])
    expect(created.links).toEqual([SITE, SHOP, STORES])
  })

  it('a create with no links stores an empty list', async () => {
    const result = await exec(CREATE)

    expect(result.errors).toBeUndefined()
    expect(rowOf((result.data?.createVendor as { id: string }).id).links).toEqual([])
  })

  it('a link without a kind is refused (LINK_KIND_INVALID), and nothing is written', async () => {
    const result = await exec(CREATE, { links: [{ url: 'https://shop.example.com/' }] })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'LINK_KIND_INVALID' })
    expect(store.state.rows).toHaveLength(1)
  })
})

describe('vendor links: updateVendor', () => {
  it('user can keep a map link on a vendor (update)', async () => {
    const result = await exec(UPDATE, { links: [SITE, MAP] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').links).toEqual([SITE, MAP])
  })

  it('user can replace the links', async () => {
    const result = await exec(UPDATE, { links: [STORES, SHOP] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').links).toEqual([STORES, SHOP])
  })

  it('an update with no links keeps the stored list', async () => {
    const result = await exec(UPDATE, { name: 'PX' })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1')).toMatchObject({ name: 'PX', links: [SITE] })
  })

  it('[] clears the list', async () => {
    const result = await exec(UPDATE, { links: [] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').links).toEqual([])
  })

  it('an unknown kind is refused on a direct write, and nothing is written', async () => {
    const result = await exec(UPDATE, { links: [{ url: 'https://x.example.com/', kind: 'future-kind' }] })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'LINK_KIND_INVALID' })
    expect(rowOf('ven-1').links).toEqual([SITE])
  })

  it('a source kind (wikidata) is refused on a vendor', async () => {
    const result = await exec(UPDATE, { links: [{ url: 'https://www.wikidata.org/wiki/Q1', kind: 'wikidata' }] })

    expect(result.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'LINK_KIND_INVALID' })
  })
})

// Vendor links plan PR V1b, task V1b.4 (design 4.2, the last rule): a person
// who adds a suggested address by hand finishes the suggestion.
describe('vendor links: updateVendor and the waiting link suggestions', () => {
  async function suggest(id: string, url: string, state: 'pending' | 'rejected' = 'pending') {
    await suggestions.client.create({
      data: { id, householdId: 'hh-1', vendorId: 'ven-1', url, urlKey: new URL(url).href, kind: 'website', suggestedById: 'caller', state },
    })
  }

  it('user who adds a suggested address by hand deletes its waiting suggestion; the others stay', async () => {
    // Given a waiting suggestion for SHOP, one for another address, and a REJECTED one for STORES
    await suggest('s-shop', 'https://SHOP.example.com/')
    await suggest('s-other', 'https://other.example.com/')
    await suggest('s-stores', STORES.url, 'rejected')

    // When the person saves the vendor with SHOP and STORES added by hand
    const result = await exec(UPDATE, { links: [SITE, SHOP, STORES] })

    // Then the waiting SHOP suggestion is gone (same address key), the others stay
    expect(result.errors).toBeUndefined()
    expect(suggestions.state.rows.map((r) => r.id).sort()).toEqual(['s-other', 's-stores'])
  })

  it('an update with no links keeps every suggestion', async () => {
    await suggest('s-site', SITE.url)
    const result = await exec(UPDATE, { name: 'PX' })
    expect(result.errors).toBeUndefined()
    expect(suggestions.state.rows.map((r) => r.id)).toEqual(['s-site'])
  })

  it('a refused update deletes nothing', async () => {
    await suggest('s-shop', SHOP.url)
    const result = await exec(UPDATE, { links: [SHOP, { url: 'https://x.example.com/', kind: 'nope' }] })
    expect(result.errors?.[0]?.extensions).toMatchObject({ reason: 'LINK_KIND_INVALID' })
    expect(suggestions.state.rows.map((r) => r.id)).toEqual(['s-shop'])
  })
})

describe('vendor links: the imports', () => {
  it('bulkCreateVendors and bulkUpsertVendors keep a map link', async () => {
    const created = await exec(BULK_CREATE, { vendors: [{ id: 'ven-new', name: 'Costco', links: [MAP] }] })
    const upserted = await exec(BULK_UPSERT, { vendors: [{ id: 'ven-1', name: 'PX Mart', links: [SITE, MAP] }] })

    expect(created.errors).toBeUndefined()
    expect(upserted.errors).toBeUndefined()
    expect(rowOf('ven-new').links).toEqual([MAP])
    expect(rowOf('ven-1').links).toEqual([SITE, MAP])
  })

  it('bulkCreateVendors drops an http:// link and a link without a kind, and keeps the row', async () => {
    const result = await exec(BULK_CREATE, {
      vendors: [
        {
          id: 'ven-new',
          name: 'Costco',
          links: [{ url: 'http://old.example.com/', kind: 'website' }, { url: 'https://x.example.com/' }, SHOP],
        },
      ],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-new').links).toEqual([SHOP])
  })

  it('bulkCreateVendors writes an empty list for a row with no links (an old backup)', async () => {
    const result = await exec(BULK_CREATE, { vendors: [{ id: 'ven-new', name: 'Costco' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-new').links).toEqual([])
  })

  it('bulkUpsertVendors replaces the list, and drops an unknown kind', async () => {
    const result = await exec(BULK_UPSERT, {
      vendors: [{ id: 'ven-1', name: 'PX Mart', links: [STORES, { url: 'https://y.example.com/', kind: 'future-kind' }] }],
    })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').links).toEqual([STORES])
  })

  it('bulkUpsertVendors keeps the stored list for a row with no links (an old backup)', async () => {
    const result = await exec(BULK_UPSERT, { vendors: [{ id: 'ven-1', name: 'PX Mart' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-1').links).toEqual([SITE])
  })

  it('bulkUpsertVendors writes an empty list for a NEW row with no links', async () => {
    const result = await exec(BULK_UPSERT, { vendors: [{ id: 'ven-new', name: 'Costco' }] })

    expect(result.errors).toBeUndefined()
    expect(rowOf('ven-new').links).toEqual([])
  })
})
