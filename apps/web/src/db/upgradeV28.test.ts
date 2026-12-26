import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCATION_ID } from '@/types'
import { db } from './index'

// Dexie v28 (sub-locations plan PR W1a, task W1a.2; design 2.2): the
// `parentId` index on `locations`. The upgrade writes nothing: a row with no
// `parentId` is a top location. A database is created at version 27, seeded,
// closed, then reopened through the app's `db`, so Dexie runs the upgrade.
//
// What lets each test fail:
// - Three rows at v27, none with `parentId`: an upgrade that wrote a value
//   (null, '') or dropped a row changes them.
// - `where('parentId')` throws `SchemaError` when the index is missing.

const V27_STORES = {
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
  referenceOverrides: 'id, &[kind+key]',
  nutrients: 'id, parentId, parentKey',
  effects: 'id',
  nutrientEffects: 'id, nutrientRef, effectRef, &[nutrientRef+effectRef]',
  itemNutrients: 'id, itemId, nutrientRef, &[itemId+nutrientRef]',
  nameProposalRejections: 'id, targetId, &[kind+targetId+field+lang+text]',
}

const NOW = new Date('2026-12-26T00:00:00.000Z')

const V27_ROWS = [
  {
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'car',
    name: 'Car',
    order: 1,
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'office',
    name: 'Office',
    order: 2,
    isDefault: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
]

async function reset() {
  db.close()
  await Dexie.delete('Player1Inventory')
}

describe('Dexie v28: the parentId index', () => {
  beforeEach(reset)
  afterEach(reset)

  it('an old row reads as a top location after the upgrade', async () => {
    // Given a version 27 database with three locations and no parentId
    const v27 = new Dexie('Player1Inventory')
    v27.version(27).stores(V27_STORES)
    await v27.open()
    await v27.table('locations').bulkPut(V27_ROWS)
    v27.close()

    // When the app opens it
    await db.open()

    // Then the rows are unchanged: no parentId means a top location
    expect(db.verno).toBeGreaterThanOrEqual(28)
    const rows = await db.locations.orderBy('order').toArray()
    expect(rows).toEqual(V27_ROWS)
    expect(rows.every((row) => row.parentId === undefined)).toBe(true)
  })

  it('a fresh database opens with the index, and a child is found by it', async () => {
    // Given a fresh database
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(28)

    // When a sub-location is stored inside the default location
    await db.locations.add({
      id: 'bag',
      name: 'Go bag',
      order: 1,
      parentId: DEFAULT_LOCATION_ID,
      createdAt: NOW,
      updatedAt: NOW,
    })

    // Then the index finds it, and the seeded default is still there
    const children = await db.locations
      .where('parentId')
      .equals(DEFAULT_LOCATION_ID)
      .toArray()
    expect(children.map((row) => row.id)).toEqual(['bag'])
    expect((await db.locations.get(DEFAULT_LOCATION_ID))?.isDefault).toBe(true)
  })
})
