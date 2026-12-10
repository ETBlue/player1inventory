import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCATION_ID } from '@/types'
import { db } from './index'

// Exercises the real v24 → v25 upgrade (catalog templates plan task L2.1,
// design docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// 5.3 step S2): a database is created at version 24, seeded, closed, then
// reopened through the app's `db` (version 25 or later) so Dexie runs the
// upgrade.
//
// What lets each test fail:
// - An item with a Wikidata URL and one without: "copy always" would give
//   the second a `[{ url: undefined }]` list, "copy never" leaves the first
//   with none.
// - An item that ALREADY has a list (an E2E seed or a newer tab wrote it):
//   "copy always" would put the URL over it.
// - Two vendors, so "add an empty list" is checked on each.

const V24_STORES = {
  items: 'id, name, createdAt, updatedAt',
  itemStocks: 'id, itemId, locationId, [itemId+locationId], updatedAt',
  tags: 'id, typeId, parentId, createdAt',
  tagTypes: 'id, name',
  inventoryLogs: 'id, itemId, locationId, occurredAt, createdAt',
  shoppingCarts: 'id',
  cartItems: 'id, cartId, itemId, &[cartId+itemId]',
  vendors: 'id, name',
  recipes: 'id, name, lastCookedAt',
  shelves: 'id, name, type, order',
  locations: 'id, order, name',
  locationNotes: 'id, locationId, &[locationId+targetKey]',
}

const NOW = new Date('2026-12-01T00:00:00.000Z')
const WIKI = 'https://www.wikidata.org/wiki/Q8495'
const FDC = 'https://fdc.nal.usda.gov/food-details/1/nutrients'

function itemRow(id: string, extra: Record<string, unknown>) {
  return {
    id,
    name: id,
    names: { en: id },
    tagIds: [],
    vendorIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    consumable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  }
}

async function seedV24Database(): Promise<void> {
  const v24 = new Dexie('Player1Inventory')
  v24.version(24).stores(V24_STORES)
  await v24.open()
  await v24
    .table('items')
    .bulkPut([
      itemRow('with-url', { wikidataUrl: WIKI }),
      itemRow('empty-url', { wikidataUrl: '' }),
      itemRow('no-url', {}),
      itemRow('has-list', { wikidataUrl: WIKI, links: [{ url: FDC }] }),
    ])
  await v24.table('vendors').bulkPut([
    { id: 'v1', name: 'Costco', names: { en: 'Costco' }, createdAt: NOW },
    { id: 'v2', name: 'PX Mart', names: { en: 'PX Mart' }, createdAt: NOW },
  ])
  await v24.table('locations').put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: NOW,
    updatedAt: NOW,
  })
  v24.close()
}

async function stored(
  table: 'items' | 'vendors',
  id: string,
): Promise<Record<string, unknown>> {
  const row = (await db.table(table).get(id)) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new Error(`no ${table} row ${id}`)
  return row
}

describe('v24 → v25 upgrade (links)', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
    await seedV24Database()
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it("user's item Wikidata URL becomes the item's first link", async () => {
    // When the app opens the version-24 database
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(25)

    // Then the URL is a one-link list, and the mirror stays
    const row = await stored('items', 'with-url')
    expect(row.links).toEqual([{ url: WIKI }])
    expect(row.wikidataUrl).toBe(WIKI)
  })

  it('an item with no Wikidata URL gets an empty list', async () => {
    await db.open()
    expect((await stored('items', 'empty-url')).links).toEqual([])
    expect((await stored('items', 'no-url')).links).toEqual([])
  })

  it('an item that already has a list keeps it', async () => {
    await db.open()
    expect((await stored('items', 'has-list')).links).toEqual([{ url: FDC }])
  })

  it('every vendor gets an empty list', async () => {
    await db.open()
    expect((await stored('vendors', 'v1')).links).toEqual([])
    expect((await stored('vendors', 'v2')).links).toEqual([])
  })
})

describe('a fresh database at version 25', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('opens with no items or vendors and the default location', async () => {
    // A fresh database never runs the upgrade, and needs nothing from it: it
    // has no items or vendors at populate time. Every row written later
    // comes from a writer that writes `links` (db/operations.ts).
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(25)
    expect(await db.items.count()).toBe(0)
    expect(await db.vendors.count()).toBe(0)
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toBeDefined()
  })
})
