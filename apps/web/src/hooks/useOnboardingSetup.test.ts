import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  createLocation,
  getAllItems,
  getAllTags,
  getAllTagTypes,
  getVendors,
} from '@/db/operations'
import i18n from '@/i18n'
import { defined } from '@/test/narrow'
import { DEFAULT_LOCATION_ID } from '@/types'
import { useUpdateItem } from './useItems'
import { useOnboardingSetup } from './useOnboardingSetup'

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children)
}

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tagTypes.clear()
  await db.tags.clear()
  await db.vendors.clear()
})

afterEach(async () => {
  await i18n.changeLanguage('en')
  localStorage.clear()
  vi.clearAllMocks()
})

// ─── useOnboardingSetup ────────────────────────────────────────────────────────

describe('useOnboardingSetup (local mode)', () => {
  it('user can create tag types, tags, items, and vendors in order', async () => {
    // Given a set of item keys and vendor keys
    const itemKeys = ['rice', 'eggs']
    const vendorKeys = ['costco', 'px-mart']

    // When the mutation is called
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })

    await result.current.mutateAsync({ itemKeys, vendorKeys })

    // Then tag types were created (2 template tag types)
    const tagTypes = await getAllTagTypes()
    expect(tagTypes).toHaveLength(2)
    const tagTypeNames = tagTypes.map((tt) => tt.name)
    expect(tagTypeNames).toContain('Category')
    expect(tagTypeNames).toContain('Preservation')

    // Then tags were created
    const tags = await getAllTags()
    expect(tags.length).toBeGreaterThan(0)

    // Then only the selected items were created
    const items = await getAllItems()
    expect(items).toHaveLength(2)
    const itemNames = items.map((i) => i.name)
    expect(itemNames).toContain('Rice')
    expect(itemNames).toContain('Eggs')

    // Then only the selected vendors were created
    const vendors = await getVendors()
    expect(vendors).toHaveLength(2)
    const vendorNames = vendors.map((v) => v.name)
    expect(vendorNames).toContain('Costco')
    expect(vendorNames).toContain('PX Mart')
  })

  it('user gets TW names from the template data in a TW onboarding', async () => {
    // Given the onboarding language is TW
    await i18n.changeLanguage('tw')

    // When the mutation is called
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      itemKeys: ['milk', 'pork-belly'],
      vendorKeys: ['costco'],
    })

    // Then every row is written with its TW name
    const items = await getAllItems()
    expect(items.map((i) => i.name).sort()).toEqual(['牛奶', '豬五花'].sort())
    const tagTypes = await getAllTagTypes()
    expect(tagTypes.map((tt) => tt.name)).toContain('類別')
    const tags = await getAllTags()
    expect(tags.map((t) => t.name)).toContain('冷藏')
    const vendors = await getVendors()
    expect(vendors.map((v) => v.name)).toEqual(['好市多'])
  })

  it('user gets EN names from the template data in an EN onboarding', async () => {
    // Given the onboarding language is EN
    await i18n.changeLanguage('en')

    // When the mutation is called
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({ itemKeys: ['milk'], vendorKeys: [] })

    // Then the item is written with its EN name
    const items = await getAllItems()
    expect(items.map((i) => i.name)).toEqual(['Milk'])
  })

  it('user can track progress with increasing percentages', async () => {
    // Given a progress callback
    const progressValues: number[] = []
    const onProgress = (pct: number) => {
      progressValues.push(pct)
    }

    // When the mutation is called with progress tracking
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })

    await result.current.mutateAsync({
      itemKeys: ['rice'],
      vendorKeys: ['costco'],
      onProgress,
    })

    // Then progress was reported with increasing values
    expect(progressValues.length).toBeGreaterThan(0)
    // Values should be increasing
    for (let i = 1; i < progressValues.length; i++) {
      expect(progressValues[i]).toBeGreaterThanOrEqual(
        progressValues[i - 1] as number,
      )
    }
    // Final value should be 100
    expect(progressValues[progressValues.length - 1]).toBe(100)
  })

  it('user can select only specific items and vendors', async () => {
    // Given only a subset of available items and vendors selected
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })

    await result.current.mutateAsync({
      itemKeys: ['rice'],
      vendorKeys: [],
    })

    // Then only rice was created (not eggs, milk, etc.)
    const items = await getAllItems()
    expect(items).toHaveLength(1)
    expect(items[0]?.name).toBe('Rice')

    // Then no vendors were created
    const vendors = await getVendors()
    expect(vendors).toHaveLength(0)
  })

  it('user gets items with correct tagIds resolved from template tag keys', async () => {
    // Given item keys with known tag keys
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })

    await result.current.mutateAsync({
      itemKeys: ['rice'], // rice has tagKeys: ['room-temperature', 'grains']
      vendorKeys: [],
    })

    // Then the created item should have tagIds matching the created tags
    const items = await getAllItems()
    expect(items).toHaveLength(1)
    const rice = items[0]
    expect(rice).toBeDefined()
    expect(rice?.tagIds).toHaveLength(2)

    // Verify the tag IDs actually correspond to the right tags
    const tags = await getAllTags()
    const riceTagNames = (rice?.tagIds ?? []).map(
      (id) => tags.find((t) => t.id === id)?.name,
    )
    expect(riceTagNames).toContain('Room Temperature')
    expect(riceTagNames).toContain('Grains')
  })
})

// ─── units and amounts (design decisions D15, D21, D25) ───────────────────────

// Reads one created item by its shown name, with its stock row in the default
// location.
async function createdItem(name: string) {
  const item = defined(
    (await db.items.toArray()).find((i) => i.name === name),
    `the item named ${name}`,
  )
  const stock = defined(
    (await db.itemStocks.toArray()).find((s) => s.itemId === item.id),
    `the stock row of ${name}`,
  )
  return { item, stock }
}

describe('useOnboardingSetup only adds what the person picked', () => {
  it('user gets only the tags and tag types the picked items use', async () => {
    // Given the person picks Milk only (tags Refrigerated and Drinks; Drinks
    // sits under Food & Dining)
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({ itemKeys: ['milk'], vendorKeys: [] })

    // Then the household has those three tags and their two types, and no
    // other template tag (no Frozen, no Health & Beauty)
    const tagNames = (await getAllTags()).map((tag) => tag.names?.en).sort()
    expect(tagNames).toEqual(['Drinks', 'Food & Dining', 'Refrigerated'])
    const typeNames = (await getAllTagTypes()).map((t) => t.names?.en).sort()
    expect(typeNames).toEqual(['Category', 'Preservation'])
  })

  it('user who picks only stores gets no tag and no tag type', async () => {
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({ itemKeys: [], vendorKeys: ['costco'] })
    expect(await getVendors()).toHaveLength(1)
    expect(await getAllTags()).toHaveLength(0)
    expect(await getAllTagTypes()).toHaveLength(0)
  })
})

describe('useOnboardingSetup stock box', () => {
  it('user gets the items stocked at the location the box names, not at the default one', async () => {
    // Given a second location, "Garage"
    const garage = await createLocation('Garage')

    // When onboarding runs with the box on for the Garage
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      itemKeys: ['milk'],
      vendorKeys: [],
      stockAt: garage.id,
    })

    // Then the one stock row is at the Garage
    const rows = await db.itemStocks.toArray()
    expect(rows.map((row) => row.locationId)).toEqual([garage.id])
  })

  it('user gets the items in the catalog only when the box is off', async () => {
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({ itemKeys: ['milk'], vendorKeys: [] })
    expect(await getAllItems()).toHaveLength(1)
    expect(await db.itemStocks.count()).toBe(0)
  })
})

describe('useOnboardingSetup units and amounts', () => {
  it('user gets the units, amounts and a one-package target in a TW onboarding', async () => {
    // Given the onboarding language is TW
    await i18n.changeLanguage('tw')

    // When milk (counted in mL), tofu (by the box) and 75% alcohol
    // (has mL, consumed by the bottle) are created
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      itemKeys: ['milk', 'tofu', 'alcohol-75'],
      vendorKeys: [],
      stockAt: DEFAULT_LOCATION_ID,
    })

    // Then milk has the TW unit names, its amounts, and a target of one
    // bottle counted in mL
    const milk = await createdItem('牛奶')
    expect(milk.item.packageUnit).toBe('瓶')
    expect(milk.item.measurementUnit).toBe('毫升')
    expect(milk.item.amountPerPackage).toBe(936)
    expect(milk.item.targetUnit).toBe('measurement')
    expect(milk.item.consumeAmount).toBe(250)
    expect(milk.stock.targetQuantity).toBe(936)
    expect(milk.stock.isActive).toBe(true)

    // Then tofu has a package unit only, and a target of one box
    const tofu = await createdItem('豆腐')
    expect(tofu.item.packageUnit).toBe('盒')
    expect(tofu.item.measurementUnit).toBeUndefined()
    expect(tofu.item.amountPerPackage).toBeUndefined()
    expect(tofu.item.targetUnit).toBe('package')
    expect(tofu.item.consumeAmount).toBe(1)
    expect(tofu.stock.targetQuantity).toBe(1)

    // Then 75% alcohol is counted by the bottle, a quarter at a time
    const alcohol = await createdItem('酒精（75%）')
    expect(alcohol.item.packageUnit).toBe('瓶')
    expect(alcohol.item.measurementUnit).toBe('毫升')
    expect(alcohol.item.amountPerPackage).toBe(500)
    expect(alcohol.item.targetUnit).toBe('package')
    expect(alcohol.item.consumeAmount).toBe(0.25)
    expect(alcohol.stock.targetQuantity).toBe(1)

    // And every stock row starts empty, with no refill threshold
    for (const { stock } of [milk, tofu, alcohol]) {
      expect(stock.refillThreshold).toBe(0)
      expect(stock.packedQuantity).toBe(0)
      expect(stock.unpackedQuantity).toBe(0)
    }
  })

  it('user gets the EN unit names in an EN onboarding', async () => {
    // Given the onboarding language is EN
    await i18n.changeLanguage('en')

    // When milk is created
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      itemKeys: ['milk'],
      vendorKeys: [],
      stockAt: DEFAULT_LOCATION_ID,
    })

    // Then its unit names are the EN ones
    const milk = await createdItem('Milk')
    expect(milk.item.packageUnit).toBe('bottle')
    expect(milk.item.measurementUnit).toBe('mL')
  })
  it('user sees TW names after a TW onboarding, while both languages are stored', async () => {
    // Given the onboarding language is TW
    await i18n.changeLanguage('tw')

    // When the mutation is called
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      itemKeys: ['milk'],
      vendorKeys: ['lopia'],
    })

    // Then the item holds both names, and its mirror (what an old bundle
    // shows) is the TW name. Read the stored row,
    // not through the read boundary.
    const [item] = await db.items.toArray()
    const milk = defined(item, 'the milk item')
    expect(milk.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(milk.name).toBe('牛奶')
    // And both units hold both languages, with the TW mirror
    expect(milk.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(milk.packageUnit).toBe('瓶')
    expect(milk.measurementUnitNames).toEqual({ en: 'mL', tw: '毫升' })
    expect(milk.measurementUnit).toBe('毫升')

    // And a vendor with the same name in both languages is stored in both (D9)
    const [vendor] = await db.vendors.toArray()
    expect(defined(vendor, 'the vendor').names).toEqual({
      en: 'LOPIA',
      tw: 'LOPIA',
    })

    // And tag types and tags hold both languages, with the TW mirror
    const tagTypes = await db.tagTypes.toArray()
    const category = defined(
      tagTypes.find((tt) => tt.name === '類別'),
      'the 類別 tag type',
    )
    expect(category.names).toEqual({ en: 'Category', tw: '類別' })
    const tags = await db.tags.toArray()
    const cold = defined(
      tags.find((t) => t.name === '冷藏'),
      'the 冷藏 tag',
    )
    expect(cold.names?.en).toBeDefined()
    expect(cold.names?.tw).toBe('冷藏')
  })

  it('user in TW can save the Info tab of an onboarded item unchanged, and still sees 牛奶', async () => {
    // Given a TW onboarding item: { en: 'Milk', tw: '牛奶' }, mirror 牛奶
    await i18n.changeLanguage('tw')
    const onboarding = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await onboarding.result.current.mutateAsync({
      itemKeys: ['milk'],
      vendorKeys: [],
    })
    const milk = defined((await db.items.toArray())[0], 'the milk item')

    // When the Info tab is saved unchanged: the form sends the shown name
    // and units only, no map (the shape of `buildInfoUpdates` in
    // routes/items/$id/index.tsx)
    const update = renderHook(() => useUpdateItem(), {
      wrapper: createWrapper(),
    })
    await update.result.current.mutateAsync({
      id: milk.id,
      updates: {
        name: '牛奶',
        packageUnit: '瓶',
        measurementUnit: '毫升',
        targetUnit: milk.targetUnit,
        consumeAmount: milk.consumeAmount,
      },
    })

    // Then the mirrors stay TW and the maps are unchanged
    const saved = defined(await db.items.get(milk.id), 'the saved item')
    expect(saved.name).toBe('牛奶')
    expect(saved.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(saved.packageUnit).toBe('瓶')
    expect(saved.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(saved.measurementUnit).toBe('毫升')
    expect(saved.measurementUnitNames).toEqual({ en: 'mL', tw: '毫升' })
  })

  it('user sees EN names after an EN onboarding, while both languages are stored', async () => {
    // Given the onboarding language is EN
    await i18n.changeLanguage('en')

    // When the mutation is called
    const { result } = renderHook(() => useOnboardingSetup(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({ itemKeys: ['milk'], vendorKeys: [] })

    // Then the stored item holds both names, with the EN mirror
    const [item] = await db.items.toArray()
    const milk = defined(item, 'the milk item')
    expect(milk.names).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(milk.name).toBe('Milk')
    expect(milk.packageUnit).toBe('bottle')
  })
})
