import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCATION_ID } from '@/types'
import { db } from './index'
import {
  getAllItemNutrients,
  getItemNutrients,
  getLocalReference,
} from './referenceOperations'

// Dexie v26 (catalog templates plan task N2.1) and the owner rule of the
// review of PR #627: "The built-in ones should not be added to user's data
// until user adds them to user's household." The built-in nutrients,
// effects and links are code (`@p1i/types`); nothing copies them into
// Dexie. These tests pin the two places that could: a fresh database
// (`on('populate')`) and a read.

async function referenceCounts() {
  return {
    referenceOverrides: await db.referenceOverrides.count(),
    nutrients: await db.nutrients.count(),
    effects: await db.effects.count(),
    nutrientEffects: await db.nutrientEffects.count(),
    itemNutrients: await db.itemNutrients.count(),
  }
}

const EMPTY = {
  referenceOverrides: 0,
  nutrients: 0,
  effects: 0,
  nutrientEffects: 0,
  itemNutrients: 0,
}

describe('a fresh database at version 26', () => {
  beforeEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  afterEach(async () => {
    db.close()
    await Dexie.delete('Player1Inventory')
  })

  it('opens with the five nutrient stores empty, and no item, tag or vendor', async () => {
    await db.open()

    expect(db.verno).toBeGreaterThanOrEqual(26)
    expect(await referenceCounts()).toEqual(EMPTY)
    // No template row either: only the default location is seeded
    expect(await db.items.count()).toBe(0)
    expect(await db.tags.count()).toBe(0)
    expect(await db.tagTypes.count()).toBe(0)
    expect(await db.vendors.count()).toBe(0)
    expect((await db.locations.toArray()).map((l) => l.id)).toEqual([
      DEFAULT_LOCATION_ID,
    ])
  })

  it('a read shows every built-in row and writes none', async () => {
    await db.open()

    const reference = await getLocalReference()
    await getAllItemNutrients()
    await getItemNutrients('any-item')

    // The built-in rows are in the answer...
    expect(reference.nutrients.length).toBeGreaterThan(0)
    expect(reference.nutrients.every((n) => n.origin === 'builtIn')).toBe(true)
    // ...and not in the database
    expect(await referenceCounts()).toEqual(EMPTY)
  })
})
