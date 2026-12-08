import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
  getLocationNotes,
  setLocationNote,
  updateItem,
  updateVendor,
} from '@/db/operations'
import { DEFAULT_LOCATION_ID, TextTooLongError } from '@/types'
import { type ExportPayload, fetchLocalPayload } from './exportData'
import { importLocalData, toItemInput } from './importData'

// Descriptions and notes in a local backup (notes plan task 5.4, design 7.2
// and 7.3). Fixture rule T17: notes at two locations, the same target at
// each, and more than one target at one location.

const HOME = DEFAULT_LOCATION_ID

async function clearAll() {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.locations.put({
    id: HOME,
    name: 'My Home',
    order: 0,
    isDefault: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  })
}

function payloadOf(overrides: Partial<ExportPayload>): ExportPayload {
  return {
    version: 1,
    exportedAt: '2026-12-09T00:00:00.000Z',
    items: [],
    tags: [],
    tagTypes: [],
    vendors: [],
    recipes: [],
    inventoryLogs: [],
    shoppingCarts: [],
    cartItems: [],
    shelves: [],
    itemStocks: [],
    locations: [],
    ...overrides,
  }
}

async function notesByPlace(): Promise<string[]> {
  const rows = await db.locationNotes.toArray()
  return rows.map((n) => `${n.locationId}|${n.targetKey}|${n.text}`).sort()
}

describe('a local backup round trip with notes and descriptions', () => {
  beforeEach(clearAll)

  it('user can back up and restore notes and descriptions', async () => {
    // Given a vendor and an item with descriptions, and notes at two places
    const garage = await createLocation('Garage')
    const vendor = await createVendor('Costco')
    await updateVendor(vendor.id, { description: 'Bulk store' })
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await updateItem(item.id, { description: 'Whole milk' })
    await setLocationNote(HOME, { kind: 'location' }, 'Home note', null)
    await setLocationNote(
      HOME,
      { kind: 'vendor', id: vendor.id },
      'Use the coupon',
      null,
    )
    await setLocationNote(garage.id, { kind: 'location' }, 'Garage note', null)
    const before = await notesByPlace()

    // When the user exports, clears everything, and restores the file
    const payload = JSON.parse(
      JSON.stringify(await fetchLocalPayload()),
    ) as ExportPayload
    await importLocalData(payload, 'clear')

    // Then the file had the notes by place, with no item `note`
    expect(payload.locationNotes).toHaveLength(3)
    const fileItem = (payload.items as Array<Record<string, unknown>>)[0]
    expect(fileItem?.description).toBe('Whole milk')
    expect(Object.keys(fileItem ?? {})).not.toContain('note')
    // And the database holds the same notes and descriptions again
    expect(await notesByPlace()).toEqual(before)
    expect((await db.vendors.get(vendor.id))?.description).toBe('Bulk store')
    expect((await db.items.get(item.id))?.description).toBe('Whole milk')
    // And the file's time is kept
    const home = (await getLocationNotes(HOME)).find(
      (n) => n.targetKey === 'location',
    )
    const fileHome = (
      payload.locationNotes as Array<Record<string, unknown>>
    ).find((n) => n.locationId === HOME && n.targetKey === 'location')
    expect(home?.updatedAt.toISOString()).toBe(fileHome?.updatedAt)
  })
})

describe('a new local backup says "no description" (review fix)', () => {
  beforeEach(clearAll)

  it('user’s new backup carries description: null on every row kind that has none', async () => {
    // Given one row of each kind, none with a description
    await createItem({ name: 'Milk', tagIds: [] })
    await createVendor('Costco')
    await createShelf({ name: 'Snacks', type: 'selection', order: 0 })
    const tagType = await createTagType({ name: 'Storage' })
    await createTag({ name: 'Fridge', typeId: tagType.id })
    await createRecipe({ name: 'Toast' })

    // When the user exports
    const payload = await fetchLocalPayload()

    // Then every row says it has no description, so an import can tell
    // "no description" from "a file from before descriptions" (T7)
    for (const key of [
      'items',
      'vendors',
      'shelves',
      'tags',
      'tagTypes',
      'recipes',
      'locations',
    ] as const) {
      const rows = (payload[key] ?? []) as Array<Record<string, unknown>>
      expect(rows.length, key).toBeGreaterThan(0)
      for (const row of rows) expect(row.description, key).toBeNull()
    }
  })

  it('user restoring a backup made before a description was added gets the backup back', async () => {
    // Given a backup made while Milk and Costco had no description
    const item = await createItem({ name: 'Milk', tagIds: [] })
    const vendor = await createVendor('Costco')
    const payload = JSON.parse(
      JSON.stringify(await fetchLocalPayload()),
    ) as ExportPayload

    // And descriptions added after the backup
    await updateItem(item.id, { description: 'Whole milk' })
    await updateVendor(vendor.id, { description: 'Bulk store' })

    // When the user restores the backup with replace
    await importLocalData(payload, 'replace')

    // Then the rows are as they were in the backup: no description
    expect((await db.items.get(item.id))?.description).toBeUndefined()
    expect((await db.vendors.get(vendor.id))?.description).toBeUndefined()
  })

  it('the local to cloud copy sends description: null for a row with none', async () => {
    await createItem({ name: 'Milk', tagIds: [] })
    const payload = await fetchLocalPayload()
    const input = toItemInput(
      (payload.items as Array<Record<string, unknown>>)[0] ?? {},
    )
    expect(input.description).toBeNull()
  })
})

describe('an old backup file (from before notes)', () => {
  beforeEach(clearAll)

  it('user restoring an old file sees the item note as its description (T8)', async () => {
    // Given an old file whose item has only `note`
    const payload = payloadOf({
      items: [
        {
          id: 'item-old',
          name: 'Milk',
          note: 'old note text',
          tagIds: [],
          targetUnit: 'package',
          consumeAmount: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })

    // When it is restored
    await importLocalData(payload, 'skip')

    // Then the stored item has the text as its description, and no note
    const stored = (await db.items.get('item-old')) as
      | Record<string, unknown>
      | undefined
    expect(stored?.description).toBe('old note text')
    expect(Object.keys(stored ?? {})).not.toContain('note')
  })

  it('user restoring an old file with replace keeps the stored descriptions (T7)', async () => {
    // Given a vendor and an item with descriptions in the database
    const vendor = await createVendor('Costco')
    await updateVendor(vendor.id, { description: 'Bulk store' })
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await updateItem(item.id, { description: 'Whole milk' })

    // And an old file holding the same two rows, renamed, with no description
    const payload = payloadOf({
      vendors: [{ id: vendor.id, name: 'Costco Wholesale' }],
      items: [
        {
          id: item.id,
          name: 'Milk 2',
          tagIds: [],
          targetUnit: 'package',
          consumeAmount: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      locations: [{ id: HOME, name: 'My Home', order: 0, isDefault: true }],
    })
    await db.locations.update(HOME, { description: 'Main house' })

    // When the user restores it with replace
    await importLocalData(payload, 'replace')

    // Then the file's names won, and the stored descriptions stayed
    expect((await db.vendors.get(vendor.id))?.name).toBe('Costco Wholesale')
    expect((await db.vendors.get(vendor.id))?.description).toBe('Bulk store')
    expect((await db.items.get(item.id))?.description).toBe('Whole milk')
    expect((await db.locations.get(HOME))?.description).toBe('Main house')
  })

  it('a file row that says "no description" clears it on replace', async () => {
    const vendor = await createVendor('Costco')
    await updateVendor(vendor.id, { description: 'Bulk store' })

    await importLocalData(
      payloadOf({
        vendors: [{ id: vendor.id, name: 'Costco', description: null }],
      }),
      'replace',
    )

    const stored = (await db.vendors.get(vendor.id)) ?? {}
    expect(Object.keys(stored)).not.toContain('description')
  })
})

describe('a backup description over 1000 characters (review fix)', () => {
  beforeEach(clearAll)

  it('user’s file with a vendor description over 1000 is refused, and nothing is written', async () => {
    const payload = payloadOf({
      vendors: [
        { id: 'v-ok', name: 'Fine' },
        { id: 'v-long', name: 'Long', description: 'x'.repeat(1001) },
      ],
      tags: [{ id: 't1', name: 'Fridge', typeId: 'tt1' }],
    })
    await expect(importLocalData(payload, 'skip')).rejects.toBeInstanceOf(
      TextTooLongError,
    )
    expect(await db.vendors.count()).toBe(0)
    expect(await db.tags.count()).toBe(0)
  })

  it('an item keeps an old long description (D5)', async () => {
    const long = 'y'.repeat(1500)
    await importLocalData(
      payloadOf({
        items: [
          {
            id: 'item-long',
            name: 'Milk',
            description: long,
            tagIds: [],
            targetUnit: 'package',
            consumeAmount: 1,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
      'skip',
    )
    expect((await db.items.get('item-long'))?.description).toBe(long)
  })

  it('a stored description is cleaned like the server cleans it', async () => {
    await importLocalData(
      payloadOf({
        vendors: [
          { id: 'v1', name: 'Costco', description: '  Bulk\r\nstore \n' },
        ],
      }),
      'skip',
    )
    expect((await db.vendors.get('v1'))?.description).toBe('Bulk\nstore')
  })
})

describe('the local notes import', () => {
  beforeEach(clearAll)

  it('skip keeps a stored note, replace replaces it', async () => {
    // Given a stored Home note, and the same place in a file
    await setLocationNote(HOME, { kind: 'location' }, 'stored', null)
    const payload = payloadOf({
      locationNotes: [
        {
          locationId: HOME,
          targetKey: 'location',
          text: 'from the file',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    })

    // When imported with skip, the stored note stays
    await importLocalData(payload, 'skip')
    expect(await notesByPlace()).toEqual([`${HOME}|location|stored`])

    // When imported with replace, the file's note wins
    await importLocalData(payload, 'replace')
    expect(await notesByPlace()).toEqual([`${HOME}|location|from the file`])
    expect(await db.locationNotes.count()).toBe(1)
  })

  it('a note whose place is not in the database, or whose key cannot be read, is skipped', async () => {
    const shelf = await createShelf({
      name: 'Snacks',
      type: 'selection',
      order: 0,
    })
    await importLocalData(
      payloadOf({
        locationNotes: [
          { locationId: HOME, targetKey: `shelf:${shelf.id}`, text: 'kept' },
          { locationId: HOME, targetKey: 'vendor:gone', text: 'no vendor row' },
          { locationId: 'nowhere', targetKey: 'location', text: 'no place' },
          { locationId: HOME, targetKey: 'nonsense', text: 'bad key' },
          { locationId: HOME, targetKey: 'shelf:none', text: '   ' },
          {
            locationId: HOME,
            targetKey: 'recipe:none',
            text: 'bad time',
            updatedAt: 'not a time',
          },
        ],
      }),
      'skip',
    )
    expect(await notesByPlace()).toEqual([`${HOME}|shelf:${shelf.id}|kept`])
  })

  it('a cloud file copied to local mode puts the cloud home notes at My Home', async () => {
    // Given a cloud file with two locations and a note at each (T17)
    const payload = payloadOf({
      locations: [
        { id: 'cloud_home', name: 'Home', order: 0 },
        { id: 'cloud_garage', name: 'Garage', order: 1 },
      ],
      locationNotes: [
        { locationId: 'cloud_home', targetKey: 'location', text: 'home' },
        { locationId: 'cloud_garage', targetKey: 'location', text: 'garage' },
      ],
    })

    // When it is copied into local mode, with Home as the active location
    await importLocalData(payload, 'replace', { homeLocationId: 'cloud_home' })

    // Then the Home note is at My Home, the garage note at the garage
    expect(await notesByPlace()).toEqual([
      'cloud_garage|location|garage',
      `${HOME}|location|home`,
    ])
  })
})
