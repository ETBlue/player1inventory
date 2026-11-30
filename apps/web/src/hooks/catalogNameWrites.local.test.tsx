import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import {
  createItem,
  createRecipe,
  createShelf,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { DEFAULT_LOCATION_ID } from '@/types'
import { useApplyUnitSwitch } from './useItems'
import { useUpdateRecipe } from './useRecipes'
import { useUpdateShelfMutation } from './useShelves'
import { useUpdateTag, useUpdateTagType } from './useTags'
import { useUpdateVendor } from './useVendors'

// Catalog names in the LOCAL write hooks (plan task W.4, review fix). The
// local writers apply the same rule as the server: `names` wins over `name`
// (lib/catalogNameWrites.ts). So if a hook passed on a map that came in with
// a spread of the stored row, a TW rename would be lost and the mirror would
// be the EN name. Each hook must drop the maps from `updates` (and take a
// new map only from `newNames`). The item update hook is pinned in
// useItems.test.tsx; this file pins the other five and the unit switch.

const BOTH = { en: 'Milk', tw: '牛奶' }
// What the stored row holds after a TW rename that keeps the EN name
const AFTER_RENAME = { en: 'Milk', tw: '鮮奶' }

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(async () => {
  localStorage.clear()
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.tags.clear(),
    db.tagTypes.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
  ])
})

describe('local catalog renames built from a spread of the stored row', () => {
  it('user in TW can rename a tag type and keep its EN name', async () => {
    // Given a tag type with { en: 'Milk', tw: '牛奶' }
    const stored = await createTagType({ names: BOTH })
    const { result } = renderHook(() => useUpdateTagType(), { wrapper })

    // When the save is built from the stored row with a new TW name
    await result.current.mutateAsync({
      id: stored.id,
      updates: { ...stored, name: '鮮奶' },
    })

    // Then the TW name is the mirror and the EN name stays
    const row = await db.tagTypes.get(stored.id)
    expect(row?.name).toBe('鮮奶')
    expect(row?.names).toEqual(AFTER_RENAME)
  })

  it('user in TW can rename a tag and keep its EN name', async () => {
    const type = await createTagType({ name: 'Category' })
    const stored = await createTag({ names: BOTH, typeId: type.id })
    const { result } = renderHook(() => useUpdateTag(), { wrapper })

    await result.current.mutateAsync({
      id: stored.id,
      updates: { ...stored, name: '鮮奶' },
    })

    const row = await db.tags.get(stored.id)
    expect(row?.name).toBe('鮮奶')
    expect(row?.names).toEqual(AFTER_RENAME)
  })

  it('user in TW can rename a vendor and keep its EN name', async () => {
    const stored = await createVendor(BOTH)
    const { result } = renderHook(() => useUpdateVendor(), { wrapper })

    await result.current.mutateAsync({
      id: stored.id,
      updates: { ...stored, name: '鮮奶' },
    })

    const row = await db.vendors.get(stored.id)
    expect(row?.name).toBe('鮮奶')
    expect(row?.names).toEqual(AFTER_RENAME)
  })

  it('user in TW can rename a recipe and keep its EN name', async () => {
    const stored = await createRecipe({ names: BOTH })
    const { result } = renderHook(() => useUpdateRecipe(), { wrapper })

    await result.current.mutateAsync({
      id: stored.id,
      updates: { ...stored, name: '鮮奶' },
    })

    const row = await db.recipes.get(stored.id)
    expect(row?.name).toBe('鮮奶')
    expect(row?.names).toEqual(AFTER_RENAME)
  })

  it('user in TW can rename a shelf and keep its EN name', async () => {
    const stored = await createShelf({
      names: BOTH,
      type: 'selection',
      order: 0,
    })
    const { result } = renderHook(() => useUpdateShelfMutation(), { wrapper })

    await result.current.mutateAsync({
      id: stored.id,
      data: { ...stored, name: '鮮奶' },
    })

    const row = await db.shelves.get(stored.id)
    expect(row?.name).toBe('鮮奶')
    expect(row?.names).toEqual(AFTER_RENAME)
  })
})

describe('local unit switch built from a spread of the stored row', () => {
  it('user in TW can switch the unit and keep the EN name and the EN unit', async () => {
    // Given an item with both names and both units
    const stored = await createItem(
      {
        names: BOTH,
        name: '牛奶',
        packageUnit: '瓶',
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        tagIds: [],
      },
      DEFAULT_LOCATION_ID,
    )
    const { result } = renderHook(() => useApplyUnitSwitch(), { wrapper })

    // When the Info tab's switch is built from the stored row, with a new TW
    // name and the TW unit 罐
    await result.current.mutateAsync({
      itemId: stored.id,
      updates: { ...stored, name: '鮮奶', packageUnit: '罐' },
      stockConversions: [],
      recipeUpdates: [],
    })

    // Then the TW values are the mirrors, and the EN values stay in the maps
    const row = await db.items.get(stored.id)
    expect(row?.name).toBe('鮮奶')
    expect(row?.names).toEqual(AFTER_RENAME)
    expect(row?.packageUnit).toBe('罐')
    expect(row?.packageUnitNames).toEqual({ en: 'bottle', tw: '罐' })
  })

  it('user in TW can rename the item with a Latin name in the same unit switch', async () => {
    // Given an item with both names
    const stored = await createItem(
      { names: BOTH, name: '牛奶', packageUnit: '瓶', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    const { result } = renderHook(() => useApplyUnitSwitch(), { wrapper })

    // When the Info tab sends a Latin TW name in `newNames` with the switch.
    // With only `name`, the local rule would read "Fresh Milk" as English and
    // replace the EN name, so this test needs `newNames` to reach the write.
    await result.current.mutateAsync({
      itemId: stored.id,
      updates: { ...stored, name: 'Fresh Milk', packageUnit: '罐' },
      stockConversions: [],
      recipeUpdates: [],
      newNames: { names: { en: 'Milk', tw: 'Fresh Milk' } },
    })

    // Then only the TW name changed
    const row = await db.items.get(stored.id)
    expect(row?.names).toEqual({ en: 'Milk', tw: 'Fresh Milk' })
  })
})
