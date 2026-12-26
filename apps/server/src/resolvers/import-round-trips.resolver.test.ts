import { ApolloServer } from '@apollo/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// The number of database queries the bulk imports make. Production pays 150
// to 250 ms for each query (`lib/transactionLimits.ts`), so an import must
// make a FIXED number of them, not a few per row. "Add from template" sends
// up to 50 rows a call through these imports; an emergency pack with about 50
// items stalled on Neon while `bulkCreateItems` made six queries per item.
//
// Each test runs a mutation with 1 row and with 20 rows and compares the
// logged queries (`countingClient`, test/countQueries.ts). The log holds
// every model call, the role reads too.

vi.mock('../lib/prisma.js', async () => {
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { countingClient, queryLog } = await import('../test/countQueries.js')

  const world = createHouseholdWorld()
  type Junction = Record<string, unknown>
  const junction = (keys: string[]) => {
    const state: { rows: Junction[] } = { rows: [] }
    const pk = (row: Junction) => keys.map((k) => String(row[k])).join('|')
    return {
      state,
      client: {
        createMany: async ({ data, skipDuplicates }: { data: Junction[]; skipDuplicates?: boolean }) => {
          let count = 0
          for (const row of data) {
            if (state.rows.some((r) => pk(r) === pk(row))) {
              if (skipDuplicates) continue
              throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
            }
            state.rows.push(row)
            count++
          }
          return { count }
        },
      },
    }
  }
  const itemTag = junction(['itemId', 'tagId'])
  const itemVendor = junction(['itemId', 'vendorId'])

  type Row = { id: string; householdId: string } & Record<string, unknown>
  const catalog = { scope: 'householdId' as const }
  const item = createOwnedRowFake<Row>({
    model: 'Item',
    ...catalog,
    relations: (row) => ({
      tags: itemTag.state.rows.filter((r) => r.itemId === row.id),
      vendors: itemVendor.state.rows.filter((r) => r.itemId === row.id),
    }),
  })
  const tag = createOwnedRowFake<Row>({ model: 'Tag', ...catalog, columns: ['typeId', 'parentId'] })
  const tagType = createOwnedRowFake<Row>({ model: 'TagType', ...catalog })
  const vendor = createOwnedRowFake<Row>({ model: 'Vendor', ...catalog })

  const log = queryLog()
  const client = {
    ...world.client,
    item: item.client,
    tag: tag.client,
    tagType: tagType.client,
    vendor: vendor.client,
    itemTag: itemTag.client,
    itemVendor: itemVendor.client,
  }
  return {
    prisma: Object.assign(countingClient(client, log), {
      $handles: { world, item, tag, tagType, vendor, itemTag, itemVendor, log },
    }),
  }
})

import { prisma } from '../lib/prisma.js'
import { clearQueryLog, type QueryLog } from '../test/countQueries.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import { soloHouseholds } from '../test/householdRows.js'

type Store = { state: { rows: Record<string, unknown>[] }; reset: (rows?: never[]) => void }
const H = (prisma as unknown as {
  $handles: {
    world: HouseholdWorld
    item: Store
    tag: Store
    tagType: Store
    vendor: Store
    itemTag: { state: { rows: Record<string, unknown>[] } }
    itemVendor: { state: { rows: Record<string, unknown>[] } }
    log: QueryLog
  }
}).$handles

const USER = 'user_round_trips'
const HH = 'hh_round_trips'
const LOC = 'loc_round_trips'
const T = new Date('2026-12-01T00:00:00.000Z')
const ISO = '2026-12-02T00:00:00.000Z'

let server: ApolloServer<Context>
beforeAll(async () => {
  server = new ApolloServer<Context>({ typeDefs, resolvers })
  await server.start()
})
afterAll(async () => {
  await server.stop()
})

beforeEach(() => {
  H.world.reset()
  H.world.stock.reset([{ id: LOC, householdId: HH, name: 'Kitchen', order: 0, createdAt: T, updatedAt: T }], [])
  H.world.seedHouseholds(soloHouseholds([{ userId: USER, householdId: HH, locationIds: [LOC] }]))
  H.item.reset([])
  H.tagType.reset([{ id: 'tt_1', householdId: HH, name: 'Kind', names: { en: 'Kind' }, color: 'blue' } as never])
  H.tag.reset([{ id: 'tag_1', householdId: HH, name: 'Water', names: { en: 'Water' }, typeId: 'tt_1' } as never])
  H.vendor.reset([{ id: 'ven_1', householdId: HH, name: 'Shop', names: { en: 'Shop' } } as never])
  H.itemTag.state.rows = []
  H.itemVendor.state.rows = []
})

/** Run one mutation and give the queries it made. */
async function queriesOf(query: string, variables: Record<string, unknown>) {
  clearQueryLog(H.log)
  const r = await server.executeOperation({ query, variables }, { contextValue: { userId: USER } })
  if (r.body.kind !== 'single') throw new Error('expected a single result')
  expect(r.body.singleResult.errors).toBeUndefined()
  return [...H.log.calls]
}

const range = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}_${i + 1}`)

const BULK_CREATE_ITEMS = `mutation ($items: [ItemInput!]!) { bulkCreateItems(items: $items) { id name tagIds vendorIds } }`
const itemIn = (id: string) => ({
  id,
  name: `Water ${id}`,
  names: [{ lang: 'en', value: `Water ${id}` }],
  tagIds: ['tag_1'],
  vendorIds: ['ven_1'],
  targetUnit: 'package',
  consumeAmount: 1,
  createdAt: ISO,
  updatedAt: ISO,
})

describe('bulkCreateItems round trips', () => {
  it('makes the same queries for 1 item and for 20 items', async () => {
    // Given one batch of 1 item and one batch of 20, each item with a tag and a store
    const one = await queriesOf(BULK_CREATE_ITEMS, { items: [itemIn('item_solo')] })
    const twenty = await queriesOf(BULK_CREATE_ITEMS, { items: range(20, 'item').map(itemIn) })

    // Then the 20-item batch makes exactly the queries of the 1-item batch:
    // one write per table, not one per item
    expect(twenty).toEqual(one)
    expect(twenty.filter((call) => call === 'item.createMany')).toHaveLength(1)
    expect(twenty.filter((call) => call.startsWith('item.create'))).toHaveLength(1)
    expect(twenty.filter((call) => call === 'itemTag.createMany')).toHaveLength(1)
    expect(twenty.filter((call) => call === 'itemVendor.createMany')).toHaveLength(1)
  })

  it('user still gets every item, with its names, tag and store', async () => {
    // When 20 items are imported
    await queriesOf(BULK_CREATE_ITEMS, { items: range(20, 'item').map(itemIn) })

    // Then 20 rows are stored, each with its names map AND its mirror column
    expect(H.item.state.rows).toHaveLength(20)
    for (const row of H.item.state.rows) {
      expect(row.names).toEqual({ en: `Water ${row.id}` })
      expect(row.name).toBe(`Water ${row.id}`)
      expect(row.householdId).toBe(HH)
    }
    expect(H.itemTag.state.rows).toHaveLength(20)
    expect(H.itemVendor.state.rows).toHaveLength(20)
  })
})

const BULK_CREATE_STOCKS = `mutation ($itemStocks: [ItemStockImportInput!]!) { bulkCreateItemStocks(itemStocks: $itemStocks) { id itemId locationId } }`
const stockIn = (itemId: string) => ({
  id: `stock_${itemId}`,
  itemId,
  locationId: LOC,
  targetQuantity: 2,
  refillThreshold: 1,
  packedQuantity: 0,
  unpackedQuantity: 0,
  createdAt: ISO,
  updatedAt: ISO,
})

describe('bulkCreateItemStocks round trips', () => {
  it('makes the same queries for 1 stock row and for 20', async () => {
    // Given 21 items of the household
    H.item.reset(
      [...range(20, 'item'), 'item_solo'].map((id) => ({ id, householdId: HH, name: id })) as never[],
    )

    // When one batch of 1 row and one of 20 rows are imported
    const one = await queriesOf(BULK_CREATE_STOCKS, { itemStocks: [stockIn('item_solo')] })
    const twenty = await queriesOf(BULK_CREATE_STOCKS, { itemStocks: range(20, 'item').map(stockIn) })

    // Then both make the same queries, with one write
    expect(twenty).toEqual(one)
    expect(twenty.filter((call) => call.startsWith('itemStock.create'))).toEqual(['itemStock.createMany'])
    expect(H.world.stock.state.itemStocks).toHaveLength(21)
  })
})

describe('catalog import guard round trips', () => {
  it('bulkCreateVendors makes the same queries for 1 vendor and for 20', async () => {
    const query = `mutation ($vendors: [VendorInput!]!) { bulkCreateVendors(vendors: $vendors) { id } }`
    const vendorIn = (id: string) => ({ id, name: id })

    const one = await queriesOf(query, { vendors: [vendorIn('ven_solo')] })
    const twenty = await queriesOf(query, { vendors: range(20, 'new_vendor').map(vendorIn) })

    expect(twenty).toEqual(one)
  })
})
