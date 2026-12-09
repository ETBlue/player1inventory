import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCATION_ID } from '@/types'
import { db } from './index'

// Exercises the real v23 → v24 upgrade (notes plan task 5.1, design
// docs/global/notes/2026-12-07-notes-design.md, sections 5.1a step 5 and
// 5.4): a database is created at version 23, seeded with items, closed, then
// reopened through the app's `db` (version 24 or later) so Dexie runs the
// upgrade.
//
// What lets each test fail:
// - The item with BOTH fields holds different texts. "Copy always" would put
//   the note over the stored description.
// - The item with an EMPTY note: "copy only a truthy note" would leave it
//   without a description key, and the cloud backfill copies '' as ''.
// - Every item is checked for "no `note` key", so leaving `note` in place
//   fails.

const V23_STORES = {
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
}

const NOW = new Date('2026-12-01T00:00:00.000Z')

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

async function seedV23Database(): Promise<void> {
  const v23 = new Dexie('Player1Inventory')
  v23.version(23).stores(V23_STORES)
  await v23.open()
  await v23
    .table('items')
    .bulkPut([
      itemRow('note-only', { note: 'note text' }),
      itemRow('empty-note', { note: '' }),
      itemRow('no-note', {}),
      itemRow('both', { note: 'old note', description: 'stored description' }),
    ])
  await v23.table('locations').put({
    id: DEFAULT_LOCATION_ID,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: NOW,
    updatedAt: NOW,
  })
  v23.close()
}

async function storedItem(id: string): Promise<Record<string, unknown>> {
  const row = (await db.table('items').get(id)) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new Error(`no item ${id}`)
  return row
}

describe('v23 → v24 upgrade (item note becomes description)', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
    await seedV23Database()
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('user’s item notes become item descriptions', async () => {
    // When the app opens the version-23 database
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(24)

    // Then each note moved to `description`, only where none was stored
    expect((await storedItem('note-only')).description).toBe('note text')
    expect((await storedItem('empty-note')).description).toBe('')
    expect(Object.keys(await storedItem('no-note'))).not.toContain(
      'description',
    )
    expect((await storedItem('both')).description).toBe('stored description')
  })

  it('no item keeps the old note field', async () => {
    // When the app opens the version-23 database
    await db.open()

    // Then `note` is gone from every item
    for (const id of ['note-only', 'empty-note', 'no-note', 'both']) {
      expect(Object.keys(await storedItem(id))).not.toContain('note')
    }
  })

  it('the upgrade changes no other item field', async () => {
    await db.open()
    const row = await storedItem('note-only')
    expect(row.name).toBe('note-only')
    expect(row.names).toEqual({ en: 'note-only' })
    expect(row.updatedAt).toEqual(NOW)
  })

  it('the location notes store refuses a second note for one place', async () => {
    // Given the upgraded database with one location note
    await db.open()
    await db.locationNotes.add({
      id: 'n1',
      locationId: DEFAULT_LOCATION_ID,
      targetKey: 'location',
      text: 'first',
      updatedAt: NOW,
    })

    // When a second note for the same (location, target) is added
    const second = db.locationNotes.add({
      id: 'n2',
      locationId: DEFAULT_LOCATION_ID,
      targetKey: 'location',
      text: 'second',
      updatedAt: NOW,
    })

    // Then the unique index refuses it
    await expect(second).rejects.toThrow()
    // And the same target at another location is allowed
    await db.locationNotes.add({
      id: 'n3',
      locationId: 'other',
      targetKey: 'location',
      text: 'other place',
      updatedAt: NOW,
    })
    expect(await db.locationNotes.count()).toBe(2)
  })
})

describe('a fresh database at version 24', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('opens with an empty location notes store and the default location', async () => {
    // A fresh database never runs the upgrade, and needs nothing from it: it
    // has no items, notes or descriptions at populate time.
    await db.open()
    expect(db.verno).toBeGreaterThanOrEqual(24)
    expect(await db.locationNotes.count()).toBe(0)
    expect(await db.locations.get(DEFAULT_LOCATION_ID)).toBeDefined()
  })
})
