import { describe, expect, it } from 'vitest'
import {
  changedStockSettings,
  type ItemSettingsNext,
  planItemSettingsChange,
  recipeUpdatesFor,
  storedStockSettings,
} from './itemSettingsChange'

const ITEM_ID = 'item-rice'

// A consumable item tracked in packages, one pack per consume.
const item = {
  id: ITEM_ID,
  targetUnit: 'package' as const,
  consumeAmount: 1,
  consumable: true,
}

// The item's settings as stored: the "nothing changed" next value.
const sameAsStored: ItemSettingsNext = {
  consumable: true,
  consumeAmount: 1,
  targetUnit: 'package',
  amountPerPackage: '',
  packageUnit: '',
}

const locations = [
  { id: 'loc-home', name: 'Home' },
  { id: 'loc-cabin', name: 'Cabin' },
  { id: 'loc-office', name: 'Office' },
]

function stock(
  locationId: string,
  unpackedQuantity: number,
  targetQuantity: number,
  refillThreshold: number,
) {
  return { locationId, unpackedQuantity, targetQuantity, refillThreshold }
}

function recipe(
  id: string,
  items: { itemId: string; defaultAmount: number }[],
) {
  return { id, name: `recipe ${id}`, items }
}

describe('planItemSettingsChange', () => {
  it('user sees no plan for a package unit change', () => {
    // Given an item in a recipe and stocked with opened packs
    const recipes = [recipe('r1', [{ itemId: ITEM_ID, defaultAmount: 3 }])]
    const stocks = [stock('loc-home', 0.5, 2.5, 1)]

    // When only the package unit changes
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, packageUnit: 'bag' },
      recipes,
      stocks,
      locations,
    })

    // Then nothing else is rewritten
    expect(plan).toEqual({
      adjustments: [],
      conversions: [],
      toNonConsumable: false,
      removedFromRecipes: 0,
    })
  })

  it('user sees every location rounded up and opened packs removed when Consumable goes off', () => {
    // Given three locations, listed out of order; the cabin is already whole
    const stocks = [
      stock('loc-office', 0.3, 1, 0),
      stock('loc-cabin', 0, 2, 1),
      stock('loc-home', 0.5, 2.5, 1.5),
    ]

    // When Consumable goes off
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumable: false },
      recipes: [],
      stocks,
      locations,
    })

    // Then the two locations whose numbers move get a row, in location order,
    // and the whole one is skipped
    expect(plan.toNonConsumable).toBe(true)
    expect(plan.conversions).toEqual([
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2.5,
          refillThreshold: 1.5,
        },
        after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
      },
      {
        locationId: 'loc-office',
        locationName: 'Office',
        before: {
          unpackedQuantity: 0.3,
          targetQuantity: 1,
          refillThreshold: 0,
        },
        after: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 0 },
      },
    ])
  })

  it('user sees the recipes the item leaves counted when Consumable goes off', () => {
    // Given two recipes that hold the item and one that holds another item
    const recipes = [
      recipe('r1', [{ itemId: ITEM_ID, defaultAmount: 3 }]),
      recipe('r2', [
        { itemId: 'item-other', defaultAmount: 1 },
        { itemId: ITEM_ID, defaultAmount: 2 },
      ]),
      recipe('r3', [{ itemId: 'item-other', defaultAmount: 1 }]),
    ]

    // When Consumable goes off
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumable: false },
      recipes,
      stocks: [],
      locations,
    })

    // Then the two recipes holding it are counted, and no amount is adjusted
    // (the item leaves them)
    expect(plan.removedFromRecipes).toBe(2)
    expect(plan.adjustments).toEqual([])
  })

  it('user sees each recipe amount snapped to a new consume amount', () => {
    // Given recipes with amounts 3, 4 and 0, and one recipe of another item
    const recipes = [
      recipe('r1', [{ itemId: ITEM_ID, defaultAmount: 3 }]),
      recipe('r2', [{ itemId: ITEM_ID, defaultAmount: 4 }]),
      recipe('r3', [{ itemId: ITEM_ID, defaultAmount: 0 }]),
      recipe('r4', [{ itemId: 'item-other', defaultAmount: 3 }]),
    ]
    const stocks = [stock('loc-home', 0.5, 2, 1)]

    // When the consume amount goes from 1 to 2
    const plan = planItemSettingsChange({
      item,
      next: { ...sameAsStored, consumeAmount: 2 },
      recipes,
      stocks,
      locations,
    })

    // Then 3 snaps to 4; 4 is already a multiple of 2 and 0 stays 0, so
    // neither is listed; no location moves
    expect(plan.adjustments).toEqual([
      { recipeId: 'r1', recipeName: 'recipe r1', oldAmount: 3, newAmount: 4 },
    ])
    expect(plan.conversions).toEqual([])
    expect(plan.removedFromRecipes).toBe(0)

    // And the recipe write keeps the other rows of the recipe as they are
    expect(recipeUpdatesFor(plan, recipes, ITEM_ID)).toEqual([
      { recipeId: 'r1', items: [{ itemId: ITEM_ID, defaultAmount: 4 }] },
    ])
  })

  it('user sees a unit switch convert every location', () => {
    // Given an item in a recipe, stocked at two locations
    const recipes = [
      recipe('r1', [
        { itemId: 'item-other', defaultAmount: 1 },
        { itemId: ITEM_ID, defaultAmount: 1 },
      ]),
    ]
    const stocks = [stock('loc-cabin', 0, 1, 0), stock('loc-home', 0.5, 2, 1)]

    // When the item switches to measurement, 500 per package, 50 per consume
    const plan = planItemSettingsChange({
      item,
      next: {
        ...sameAsStored,
        targetUnit: 'measurement',
        amountPerPackage: '500',
        consumeAmount: 50,
      },
      recipes,
      stocks,
      locations,
    })

    // Then every location converts by the same factor, in location order
    expect(plan.toNonConsumable).toBe(false)
    expect(plan.conversions).toEqual([
      {
        locationId: 'loc-home',
        locationName: 'Home',
        before: {
          unpackedQuantity: 0.5,
          targetQuantity: 2,
          refillThreshold: 1,
        },
        after: {
          unpackedQuantity: 250,
          targetQuantity: 1000,
          refillThreshold: 500,
        },
      },
      {
        locationId: 'loc-cabin',
        locationName: 'Cabin',
        before: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 0 },
        after: { unpackedQuantity: 0, targetQuantity: 500, refillThreshold: 0 },
      },
    ])
    // And the recipe amount is converted too
    expect(plan.adjustments).toEqual([
      { recipeId: 'r1', recipeName: 'recipe r1', oldAmount: 1, newAmount: 500 },
    ])
    expect(recipeUpdatesFor(plan, recipes, ITEM_ID)).toEqual([
      {
        recipeId: 'r1',
        items: [
          { itemId: 'item-other', defaultAmount: 1 },
          { itemId: ITEM_ID, defaultAmount: 500 },
        ],
      },
    ])
  })
})

describe('storedStockSettings', () => {
  it('shows a missing consumable as on and a missing package unit as empty', () => {
    expect(storedStockSettings({ consumeAmount: 2 })).toEqual({
      consumable: true,
      packageUnit: '',
      consumeAmount: 2,
    })
  })
})

describe('changedStockSettings', () => {
  // An item with no package unit stored.
  const stored = { consumable: true, consumeAmount: 1 }

  it('returns no key for a value typed back to the original', () => {
    // The package unit was typed and then cleared again: '' is the stored
    // "no package unit", not a change
    expect(
      changedStockSettings(stored, {
        consumable: true,
        packageUnit: '',
        consumeAmount: 1,
      }),
    ).toEqual({})
  })

  it('treats a stored item with no consumable field as consumable', () => {
    // Old Dexie rows and backups have no `consumable` field: missing means
    // consumable (`isConsumable`), so a switch left on is no change
    expect(
      changedStockSettings(
        { consumeAmount: 1 },
        { consumable: true, packageUnit: '', consumeAmount: 1 },
      ),
    ).toEqual({})
  })

  it('treats an emptied package unit as a change to an empty string', () => {
    expect(
      changedStockSettings(
        { ...stored, packageUnit: 'bag' },
        { consumable: true, packageUnit: '', consumeAmount: 1 },
      ),
    ).toEqual({ packageUnit: '' })
  })

  it('returns only the changed keys', () => {
    expect(
      changedStockSettings(
        { ...stored, packageUnit: 'bag' },
        { consumable: false, packageUnit: 'bag', consumeAmount: 2 },
      ),
    ).toEqual({ consumable: false, consumeAmount: 2 })
  })
})
