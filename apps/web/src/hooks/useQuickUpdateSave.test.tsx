// `useQuickUpdateSave` in LOCAL mode, on real Dexie (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.5). Each test reads the rows back from Dexie, so it checks what was
// WRITTEN, not what the hook was asked to do.
//
// The fixtures stock the item at TWO locations. With one location, "every
// location was rounded up" and "the active location was rounded up" are the
// same answer, and a test could not tell them apart.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createLocation,
  createRecipe,
  getItem,
  getItemStock,
  getRecipes,
  upsertItemStock,
} from '@/db/operations'
import i18n from '@/i18n'
import type {
  QuickUpdateSettingsAccess,
  QuickUpdateStockValues,
} from '@/lib/itemSettingsChange'
import {
  changedStockSettings,
  conversionsWithEdits,
  storedStockSettings,
} from '@/lib/itemSettingsChange'
import { defined } from '@/test/narrow'
import type { PantryItem } from '@/types'
import { DEFAULT_LOCATION_ID, STOCK_COUNT_LOG_KEY } from '@/types'
import { useItemStocks } from './useItemStocks'
import { useQuickUpdateSave } from './useQuickUpdateSave'

// `recipes` / `stocks`: the read never answers. `failRecipes`: the recipes
// read fails.
const held = vi.hoisted(() => ({
  recipes: false,
  stocks: false,
  failRecipes: false,
}))

vi.mock('@/db/operations', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/db/operations')>()
  const never = () => new Promise<never>(() => {})
  return {
    ...original,
    getRecipes: (...args: Parameters<typeof original.getRecipes>) =>
      held.failRecipes
        ? Promise.reject(new Error('The recipes read failed.'))
        : held.recipes
          ? never()
          : original.getRecipes(...args),
    getItemStocks: (...args: Parameters<typeof original.getItemStocks>) =>
      held.stocks ? never() : original.getItemStocks(...args),
  }
})

// The plan builder, or a failure when the reads have not landed yet.
function planOf(access: QuickUpdateSettingsAccess) {
  const { plan } = access
  if (!plan) throw new Error('expected the settings plan to be ready')
  return plan
}

let queryClient: QueryClient

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

// The hook and the item's stock rows, read together, so a test can wait
// until the stock read has landed.
function renderSave(item: PantryItem) {
  return renderHook(
    () => ({
      quick: useQuickUpdateSave(item),
      stocks: useItemStocks(item.id),
    }),
    { wrapper },
  )
}

// The local writes start refetches that land after `save` resolves (the
// unit switch does not wait for its own). Wait for them, so React does not
// warn about a state update outside `act`.
async function settle() {
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))
}

async function renderWithPlan(item: PantryItem) {
  const view = renderSave(item)
  await waitFor(() =>
    expect(view.result.current.quick.settingsAccess.plan).not.toBeNull(),
  )
  return view
}

describe('useQuickUpdateSave — local mode', () => {
  let otherLocationId: string

  beforeEach(async () => {
    held.recipes = false
    held.stocks = false
    held.failRecipes = false
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.inventoryLogs.clear()
    await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
    otherLocationId = (await createLocation('Garage')).id
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    held.recipes = false
    held.stocks = false
    held.failRecipes = false
  })

  // Flour, counted in packs, at the active location AND in the Garage. The
  // Garage has a fractional target and refill, so turning Consumable off
  // must round them up there too.
  async function seedFlour() {
    const item = await createItem({
      name: 'Flour',
      tagIds: [],
      packageUnit: 'pack',
      targetUnit: 'package',
      consumeAmount: 1,
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
    })
    await upsertItemStock(item.id, otherLocationId, {
      targetQuantity: 3.5,
      refillThreshold: 1.5,
      packedQuantity: 1,
      unpackedQuantity: 0.5,
    })
    return item
  }

  const stockOf = (item: PantryItem): QuickUpdateStockValues => ({
    packedQuantity: item.packedQuantity,
    unpackedQuantity: item.unpackedQuantity,
    targetQuantity: item.targetQuantity,
    refillThreshold: item.refillThreshold,
    isActive: true,
  })

  it('user can save stock only, and no item setting is written', async () => {
    // Given Flour with its stored settings
    const item = await seedFlour()
    const before = defined(await getItem(item.id), 'Flour before')
    const { result } = renderSave(item)
    // And local mode shares the settings across this device's locations
    expect(result.current.quick.settingsAccess.scope).toBe('device')

    // When the user saves only a new packed amount
    await act(() =>
      result.current.quick.save({ ...stockOf(item), packedQuantity: 5 }),
    )
    await settle()

    // Then the stock row holds the new amount
    expect((await getItemStock(item.id))?.packedQuantity).toBe(5)
    // And the item row is untouched: the same settings and the same updatedAt
    const after = defined(await getItem(item.id), 'Flour after')
    expect(after.consumable).toBe(before.consumable)
    expect(after.packageUnit).toBe('pack')
    expect(after.consumeAmount).toBe(1)
    expect(after.updatedAt).toEqual(before.updatedAt)
  })

  it('user can change the package unit and the stock in one save', async () => {
    // Given Flour in packs
    const item = await seedFlour()
    const { result } = await renderWithPlan(item)

    // When the user changes the package unit to "bag" and the packed amount
    const local = {
      ...storedStockSettings(item),
      packageUnitNames: { en: 'bag' },
    }
    const plan = planOf(result.current.quick.settingsAccess)(local)
    await act(() =>
      result.current.quick.save(
        { ...stockOf(item), packedQuantity: 4 },
        {
          updates: changedStockSettings(item, local),
          plan,
          stockConversions: plan.conversions,
        },
      ),
    )
    await settle()

    // Then both landed
    expect((await getItem(item.id))?.packageUnit).toBe('bag')
    expect((await getItemStock(item.id))?.packedQuantity).toBe(4)
    // And the other location was not touched
    expect((await getItemStock(item.id, otherLocationId))?.targetQuantity).toBe(
      3.5,
    )
  })

  it('user can turn Consumable off, and every location is rounded up and the item leaves its recipes', async () => {
    // Given Flour at two locations, in a recipe
    const item = await seedFlour()
    const bread = await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 2 }],
    })
    const { result } = await renderWithPlan(item)

    // When the user turns Consumable off and saves (the dialog hands over
    // the numbers it already rounded for this location)
    const local = { ...storedStockSettings(item), consumable: false }
    const plan = planOf(result.current.quick.settingsAccess)(local)
    expect(plan.removedFromRecipes).toBe(1)
    await act(() =>
      result.current.quick.save(stockOf(item), {
        updates: changedStockSettings(item, local),
        plan,
        stockConversions: plan.conversions,
      }),
    )
    await settle()

    // Then the item is not consumable
    expect((await getItem(item.id))?.consumable).toBe(false)
    // And the OTHER location is in whole packs, with no opened stock
    const garage = defined(
      await getItemStock(item.id, otherLocationId),
      'Garage row',
    )
    expect(garage.targetQuantity).toBe(4)
    expect(garage.refillThreshold).toBe(2)
    expect(garage.unpackedQuantity).toBe(0)
    // And the item left the recipe
    const recipes = await getRecipes()
    expect(recipes.find((r) => r.id === bread.id)?.items).toEqual([])
  })

  it('user can turn Consumable off with an edited target for another location, and that number is written', async () => {
    // Given Flour at two locations
    const item = await seedFlour()
    const { result } = await renderWithPlan(item)

    // When the user turns Consumable off and types 6 as the Garage target
    // in the confirm (the suggested value is 4)
    const local = { ...storedStockSettings(item), consumable: false }
    const plan = planOf(result.current.quick.settingsAccess)(local)
    await act(() =>
      result.current.quick.save(stockOf(item), {
        updates: changedStockSettings(item, local),
        plan,
        stockConversions: conversionsWithEdits(plan, {
          [otherLocationId]: { targetQuantity: '6', refillThreshold: '2' },
        }),
      }),
    )
    await settle()

    // Then the Garage holds 6, with no opened stock
    const garage = defined(
      await getItemStock(item.id, otherLocationId),
      'Garage row',
    )
    expect(garage.targetQuantity).toBe(6)
    expect(garage.refillThreshold).toBe(2)
    expect(garage.unpackedQuantity).toBe(0)
  })

  it('user can change the consume amount, and the recipe amounts follow', async () => {
    // Given Flour with a consume amount of 1, used 3 at a time in a recipe
    const item = await seedFlour()
    const bread = await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 3 }],
    })
    const { result } = await renderWithPlan(item)

    // When the user changes the consume amount to 2
    const local = { ...storedStockSettings(item), consumeAmount: 2 }
    const plan = planOf(result.current.quick.settingsAccess)(local)
    await act(() =>
      result.current.quick.save(stockOf(item), {
        updates: changedStockSettings(item, local),
        plan,
        stockConversions: plan.conversions,
      }),
    )
    await settle()

    // Then the item holds 2, and the recipe amount snapped to a multiple
    // of 2 (3 / 2 = 1.5 rounds to 2 steps, so 4)
    expect((await getItem(item.id))?.consumeAmount).toBe(2)
    const recipes = await getRecipes()
    expect(recipes.find((r) => r.id === bread.id)?.items).toEqual([
      { itemId: item.id, defaultAmount: 4 },
    ])
  })

  it('user can change the consume amount of an item tracked in ml, and no location is converted', async () => {
    // Given Milk tracked in ml, 500 ml per bottle, 100 ml per use, stocked at
    // two locations, and used 230 ml at a time in a recipe
    const item = await createItem({
      name: 'Milk',
      tagIds: [],
      packageUnit: 'bottle',
      measurementUnit: 'ml',
      amountPerPackage: 500,
      targetUnit: 'measurement',
      consumeAmount: 100,
      targetQuantity: 1000,
      refillThreshold: 500,
      packedQuantity: 2,
      unpackedQuantity: 250,
    })
    await upsertItemStock(item.id, otherLocationId, {
      targetQuantity: 1500,
      refillThreshold: 400,
      packedQuantity: 1,
      unpackedQuantity: 100,
    })
    const latte = await createRecipe({
      name: 'Latte',
      items: [{ itemId: item.id, defaultAmount: 230 }],
    })
    const { result } = await renderWithPlan(item)

    // When the user changes only the consume amount, 100 → 50
    const local = { ...storedStockSettings(item), consumeAmount: 50 }
    const plan = planOf(result.current.quick.settingsAccess)(local)

    // Then the plan converts no location (the unit did not change) and
    // moves the one recipe amount to a multiple of 50
    expect(plan.conversions).toEqual([])
    expect(plan.adjustments).toEqual([
      {
        recipeId: latte.id,
        recipeName: 'Latte',
        oldAmount: 230,
        newAmount: 250,
      },
    ])

    // When the user saves
    await act(() =>
      result.current.quick.save(stockOf(item), {
        updates: changedStockSettings(item, local),
        plan,
        stockConversions: plan.conversions,
      }),
    )
    await settle()

    // Then the item is still in ml, with the new consume amount
    const after = defined(await getItem(item.id), 'Milk after')
    expect(after.targetUnit).toBe('measurement')
    expect(after.consumeAmount).toBe(50)
    // And neither location's numbers moved
    const here = defined(await getItemStock(item.id), 'Milk here')
    expect([
      here.targetQuantity,
      here.refillThreshold,
      here.unpackedQuantity,
    ]).toEqual([1000, 500, 250])
    const garage = defined(
      await getItemStock(item.id, otherLocationId),
      'Milk in the Garage',
    )
    expect([
      garage.targetQuantity,
      garage.refillThreshold,
      garage.unpackedQuantity,
    ]).toEqual([1500, 400, 100])
    // And the recipe holds the new amount
    const recipes = await getRecipes()
    expect(recipes.find((r) => r.id === latte.id)?.items).toEqual([
      { itemId: item.id, defaultAmount: 250 },
    ])
  })

  it('user can turn Consumable off and change the packed amount, and one stock count row is logged', async () => {
    // Given Flour at two locations, with no log rows
    const item = await seedFlour()
    const { result } = await renderWithPlan(item)

    // When the user turns Consumable off AND changes the packed amount 2 → 4
    const local = { ...storedStockSettings(item), consumable: false }
    const plan = planOf(result.current.quick.settingsAccess)(local)
    await act(() =>
      result.current.quick.save(
        { ...stockOf(item), packedQuantity: 4 },
        {
          updates: changedStockSettings(item, local),
          plan,
          stockConversions: plan.conversions,
        },
      ),
    )
    await settle()

    // Then exactly one stock count row is logged, at the active location:
    // the unit switch writes none, the stock write writes one
    const logs = await db.inventoryLogs
      .where('itemId')
      .equals(item.id)
      .toArray()
    expect(
      logs.map((log) => ({ key: log.logKey, locationId: log.locationId })),
    ).toEqual([{ key: STOCK_COUNT_LOG_KEY, locationId: DEFAULT_LOCATION_ID }])
    expect((await getItemStock(item.id))?.packedQuantity).toBe(4)
  })

  // Quick edit settings UX (design
  // `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`,
  // decisions Q3, Q4 and Q7): the dialog can now change the tracked unit, so
  // the plan reads the dialog's unit, not the stored one.
  it('user can move an item to its measurement unit, and every location converts', async () => {
    // Given Rice in packs of 1000 g, at two locations
    const item = await createItem({
      name: 'Rice',
      tagIds: [],
      packageUnit: 'bag',
      measurementUnit: 'g',
      amountPerPackage: 1000,
      targetUnit: 'package',
      consumeAmount: 0.1,
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0.5,
    })
    await upsertItemStock(item.id, otherLocationId, {
      targetQuantity: 3,
      refillThreshold: 1.5,
      packedQuantity: 1,
      unpackedQuantity: 0,
    })
    const { result } = await renderWithPlan(item)

    // When the user turns Track in measurement on (consume amount 100 g)
    const local = {
      ...storedStockSettings(item),
      targetUnit: 'measurement' as const,
      consumeAmount: 100,
    }
    const plan = planOf(result.current.quick.settingsAccess)(local)

    // Then the plan converts BOTH locations into grams
    expect(
      plan.conversions.map((c) => [c.locationId, c.after.targetQuantity]),
    ).toEqual(
      expect.arrayContaining([
        [DEFAULT_LOCATION_ID, 2000],
        [otherLocationId, 3000],
      ]),
    )

    // When the user saves with the dialog's own numbers for this location
    await act(() =>
      result.current.quick.save(
        {
          ...stockOf(item),
          unpackedQuantity: 500,
          targetQuantity: 2000,
          refillThreshold: 1000,
        },
        {
          updates: changedStockSettings(item, local),
          plan,
          stockConversions: plan.conversions,
        },
      ),
    )
    await settle()

    // Then the item is tracked in grams, with the new consume amount
    const after = defined(await getItem(item.id), 'Rice after')
    expect(after.targetUnit).toBe('measurement')
    expect(after.consumeAmount).toBe(100)
    // And the Garage holds grams too
    const garage = defined(
      await getItemStock(item.id, otherLocationId),
      'Rice in the Garage',
    )
    expect([garage.targetQuantity, garage.refillThreshold]).toEqual([
      3000, 1500,
    ])
  })

  it('user can turn Consumable off on an item tracked in ml, and it moves to whole bottles', async () => {
    // Given Milk tracked in ml, 500 ml per bottle, at two locations
    const item = await createItem({
      name: 'Milk',
      tagIds: [],
      packageUnit: 'bottle',
      measurementUnit: 'ml',
      amountPerPackage: 500,
      targetUnit: 'measurement',
      consumeAmount: 100,
      targetQuantity: 1000,
      refillThreshold: 500,
      packedQuantity: 2,
      unpackedQuantity: 250,
    })
    await upsertItemStock(item.id, otherLocationId, {
      targetQuantity: 1500,
      refillThreshold: 400,
      packedQuantity: 1,
      unpackedQuantity: 100,
    })
    const { result } = await renderWithPlan(item)

    // When the user turns Consumable off: the dialog moves it to packages
    // and divides the consume amount by 500
    const local = {
      ...storedStockSettings(item),
      consumable: false,
      targetUnit: 'package' as const,
      consumeAmount: 0.2,
    }
    const plan = planOf(result.current.quick.settingsAccess)(local)
    expect(plan.toNonConsumable).toBe(true)

    // And saves with the dialog's whole bottles for this location
    await act(() =>
      result.current.quick.save(
        {
          ...stockOf(item),
          unpackedQuantity: 0,
          targetQuantity: 2,
          refillThreshold: 1,
        },
        {
          updates: changedStockSettings(item, local),
          plan,
          stockConversions: plan.conversions,
        },
      ),
    )
    await settle()

    // Then the item is not consumable and counted in bottles
    const after = defined(await getItem(item.id), 'Milk after')
    expect(after.consumable).toBe(false)
    expect(after.targetUnit).toBe('package')
    expect(after.consumeAmount).toBe(0.2)
    // And the Garage is in whole bottles: 1500 ml → 3, 400 ml → 1
    const garage = defined(
      await getItemStock(item.id, otherLocationId),
      'Milk in the Garage',
    )
    expect([
      garage.targetQuantity,
      garage.refillThreshold,
      garage.unpackedQuantity,
    ]).toEqual([3, 1, 0])
  })

  it('user sees why the settings cannot be changed when the recipes read fails', async () => {
    // Given the recipes read fails, with nothing cached
    const item = await seedFlour()
    held.failRecipes = true
    const { result } = renderSave(item)

    // Then the hook says a read failed, and there is no plan
    await waitFor(() =>
      expect(result.current.quick.settingsAccess.readsFailed).toBe(true),
    )
    expect(result.current.quick.settingsAccess.plan).toBeNull()
  })

  it('settings plan is null until the recipes and the stock rows are read', async () => {
    // Given Flour, and the recipes read never answers
    const item = await seedFlour()
    held.recipes = true
    const recipesHeld = renderSave(item)

    // When the stock rows have been read
    await waitFor(() =>
      expect(recipesHeld.result.current.stocks.data).toBeDefined(),
    )

    // Then there is no plan yet, and no read failed
    expect(recipesHeld.result.current.quick.settingsAccess.plan).toBeNull()
    expect(recipesHeld.result.current.quick.settingsAccess.readsFailed).toBe(
      false,
    )
    recipesHeld.unmount()

    // Given the stock rows read never answers instead
    held.recipes = false
    held.stocks = true
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const stocksHeld = renderHook(() => ({ quick: useQuickUpdateSave(item) }), {
      wrapper,
    })
    // When the recipes have been read
    await waitFor(() =>
      expect(queryClient.getQueryState(['recipes'])?.status).toBe('success'),
    )
    // Then there is still no plan
    expect(stocksHeld.result.current.quick.settingsAccess.plan).toBeNull()
    stocksHeld.unmount()

    // Control: with both reads answering, the plan arrives
    held.stocks = false
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    await renderWithPlan(item)
  })
})

// The app language reaches the save (catalog names, D.4 and D.5): the plan
// names a recipe in it, and a cleared TW package unit keeps the EN one.
describe('useQuickUpdateSave — local mode, TW app (catalog names)', () => {
  beforeEach(async () => {
    held.recipes = false
    held.stocks = false
    held.failRecipes = false
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.inventoryLogs.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    await i18n.changeLanguage('tw')
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user sees the recipe name in TW in the plan, and clearing the TW unit keeps the EN one', async () => {
    // Given Milk in bags (EN) / 袋 (TW), used 3 at a time in a recipe whose
    // mirror name is EN
    const item = await createItem({
      name: 'Milk',
      names: { en: 'Milk', tw: '牛奶' },
      tagIds: [],
      packageUnit: 'bag',
      packageUnitNames: { en: 'bag', tw: '袋' },
      targetUnit: 'package',
      consumeAmount: 1,
      targetQuantity: 2,
      refillThreshold: 1,
      packedQuantity: 1,
      unpackedQuantity: 0,
    })
    await createRecipe({
      name: 'Latte',
      names: { en: 'Latte', tw: '拿鐵' },
      items: [{ itemId: item.id, defaultAmount: 3 }],
    })
    const { result } = await renderWithPlan(item)

    // When the user clears the TW unit and changes the consume amount
    const local = {
      ...storedStockSettings(item),
      packageUnitNames: { en: 'bag' },
      consumeAmount: 2,
    }
    const plan = planOf(result.current.quick.settingsAccess)(local)

    // Then the plan names the recipe in TW
    expect(plan.adjustments.map((a) => a.recipeName)).toEqual(['拿鐵'])

    // When the user saves
    await act(() =>
      result.current.quick.save(
        {
          packedQuantity: 1,
          unpackedQuantity: 0,
          targetQuantity: 2,
          refillThreshold: 1,
          isActive: true,
        },
        {
          updates: changedStockSettings(item, local),
          plan,
          stockConversions: plan.conversions,
        },
      ),
    )
    await settle()

    // Then only the EN unit is stored
    expect((await getItem(item.id))?.packageUnitNames).toEqual({ en: 'bag' })
  })
})
