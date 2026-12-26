import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { DEFAULT_LOCATION_ID } from '@/types'
import type { ExportPayload } from './exportData'
import { fetchLocalPayload, sanitiseCloudPayload } from './exportData'
import {
  importLocalData,
  placeDefaultLocation,
  toLocationInput,
} from './importData'
import { LOCAL_LOCATION_DEPTH_KEY } from './locationDepth'
import { LocationImportTreeError } from './locationImportTree'

// Backups of the location tree (sub-locations plan PR W1a, task W1a.7;
// design 5.2, owner answer N12). Fixture: the file holds House › Go bag ›
// Power with the CHILD first, a second top location Car, and the database
// already holds an Office with stock, so a refused `clear` import that
// deleted first would lose it.

const NOW = '2026-12-26T00:00:00.000Z'

function payload(overrides: Partial<ExportPayload> = {}): ExportPayload {
  return {
    version: 1,
    exportedAt: NOW,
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

function fileLocation(
  id: string,
  name: string,
  order: number,
  extra: Record<string, unknown> = {},
) {
  return { id, name, order, createdAt: NOW, updatedAt: NOW, ...extra }
}

const TREE = [
  fileLocation(DEFAULT_LOCATION_ID, 'My Home', 0, { isDefault: true }),
  fileLocation('power', 'Power', 3, { parentId: 'bag', warnLowStock: true }),
  fileLocation('bag', 'Go bag', 2, { parentId: 'house' }),
  fileLocation('house', 'House', 1),
  fileLocation('car', 'Car', 4),
]

async function parentOf(id: string) {
  return (await db.locations.get(id))?.parentId ?? null
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
  localStorage.removeItem(LOCAL_LOCATION_DEPTH_KEY)
  await db.locations.bulkPut([
    {
      id: DEFAULT_LOCATION_ID,
      name: 'My Home',
      order: 0,
      isDefault: true,
      createdAt: new Date(NOW),
      updatedAt: new Date(NOW),
    },
    {
      id: 'office',
      name: 'Office',
      order: 1,
      isDefault: false,
      createdAt: new Date(NOW),
      updatedAt: new Date(NOW),
    },
  ])
})

describe('local backups of the location tree', () => {
  it('user can restore a backup with sub-locations', async () => {
    // When the user imports the tree file
    await importLocalData(payload({ locations: TREE }), 'skip')

    // Then each location is inside its parent, with its switches
    expect(await parentOf('power')).toBe('bag')
    expect(await parentOf('bag')).toBe('house')
    expect(await parentOf('house')).toBeNull()
    expect((await db.locations.get('power'))?.warnLowStock).toBe(true)
  })

  it('user can restore an old backup: every location is a top location', async () => {
    const old = TREE.map(
      ({ parentId: _p, ...row }: Record<string, unknown>) => row,
    )
    await importLocalData(payload({ locations: old }), 'replace')

    const rows = await db.locations.toArray()
    expect(rows.every((row) => row.parentId === undefined)).toBe(true)
    expect(rows.map((r) => r.id).sort()).toEqual(
      ['bag', 'car', 'house', DEFAULT_LOCATION_ID, 'office', 'power'].sort(),
    )
  })

  it('a backup deeper than the depth setting is refused before anything is written', async () => {
    // Given the depth setting is 1 and the file's House is 2 levels deep
    localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '1')

    // When the user imports it with "clear"
    const result = importLocalData(payload({ locations: TREE }), 'clear')

    // Then the import is refused, naming House, and Office is still there
    await expect(result).rejects.toBeInstanceOf(LocationImportTreeError)
    await expect(result).rejects.toMatchObject({
      locationName: 'House',
      depth: 2,
    })
    expect(await db.locations.get('office')).toBeDefined()
    expect(await db.locations.get('house')).toBeUndefined()
  })

  it('user can export the tree: a local backup carries parentId', async () => {
    await importLocalData(payload({ locations: TREE }), 'skip')
    const file = await fetchLocalPayload()
    const power = (file.locations as Array<Record<string, unknown>>).find(
      (row) => row.id === 'power',
    )
    expect(power).toMatchObject({ parentId: 'bag', warnLowStock: true })
  })
})

describe('local backups of the depth setting (sub-locations PR W1b)', () => {
  it('user can export the depth setting in a local backup', async () => {
    localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '6')
    const file = await fetchLocalPayload()
    expect(file.maxLocationDepth).toBe(6)
  })

  it('user restoring with "clear" gets the depth setting of the file', async () => {
    // Given the setting is 1 and the file says 3: the file's House (2
    // levels deep) fits only the file's setting
    localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '1')
    await importLocalData(
      payload({ locations: TREE, maxLocationDepth: 3 }),
      'clear',
    )
    expect(localStorage.getItem(LOCAL_LOCATION_DEPTH_KEY)).toBe('3')
    expect(await parentOf('power')).toBe('bag')
  })

  it('user adding a backup keeps the higher setting', async () => {
    localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '5')
    await importLocalData(
      payload({ locations: TREE, maxLocationDepth: 3 }),
      'skip',
    )
    expect(localStorage.getItem(LOCAL_LOCATION_DEPTH_KEY)).toBe('5')
  })

  it('a backup with no setting keeps the stored one', async () => {
    localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, '2')
    await importLocalData(payload({ locations: TREE }), 'replace')
    expect(localStorage.getItem(LOCAL_LOCATION_DEPTH_KEY)).toBe('2')
  })
})

describe('cloud backups of the location tree', () => {
  it('toLocationInput sends parentId and the switches, and nothing for a top location', () => {
    expect(
      toLocationInput({
        ...fileLocation('power', 'Power', 3),
        parentId: 'bag',
        warnExpiring: true,
        warnNotChecked: false,
        notCheckedDays: 30,
        warnLowStock: true,
        topLocationId: 'house',
      }),
    ).toEqual({
      id: 'power',
      name: 'Power',
      order: 3,
      createdAt: NOW,
      updatedAt: NOW,
      parentId: 'bag',
      warnExpiring: true,
      warnNotChecked: false,
      notCheckedDays: 30,
      warnLowStock: true,
    })
    const top = toLocationInput({
      ...fileLocation('house', 'House', 1),
      parentId: null,
    })
    expect(top).not.toHaveProperty('parentId')
  })

  it('a cloud export keeps parentId and drops topLocationId', () => {
    const file = sanitiseCloudPayload(
      payload({
        locations: [
          {
            ...fileLocation('bag', 'Go bag', 1),
            parentId: 'house',
            topLocationId: 'house',
          },
        ],
      }),
    )
    const row = (file.locations as Array<Record<string, unknown>>)[0]
    expect(row).toMatchObject({ parentId: 'house' })
    expect(row).not.toHaveProperty('topLocationId')
  })

  it('a child of the local "My Home" lands inside the picked cloud location', () => {
    const placed = placeDefaultLocation(
      payload({
        locations: [
          fileLocation(DEFAULT_LOCATION_ID, 'My Home', 0, { isDefault: true }),
          fileLocation('bag', 'Go bag', 1, { parentId: DEFAULT_LOCATION_ID }),
        ],
      }),
      'cloud-kitchen',
    )
    const bag = (placed.locations as Array<Record<string, unknown>>).find(
      (row) => row.id === 'bag',
    )
    expect(bag?.parentId).toBe('cloud-kitchen')
  })
})
