import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { TEMPLATE_NUTRIENTS_VERSION } from '@/data/templateNutrientsVersion'
import { db } from '@/db'
import { createItem } from '@/db/operations'
import { setItemNutrients } from '@/db/referenceOperations'
import { ActiveLocationProvider } from './useActiveLocation'
import {
  templateNutrientSyncKey,
  useTemplateNutrientSyncNeeded,
  useTemplateNutrientSyncRun,
} from './useTemplateNutrientSync'

// Items follow the template (owner answer of 2026-12-17, question 5), local
// mode. The run compares the stored rows with the template now, and writes
// only what changed.

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return (
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>{children}</ActiveLocationProvider>
    </QueryClientProvider>
  )
}

const KEY = templateNutrientSyncKey('local', null)
const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'
const rowsOf = async (itemId: string) =>
  (await db.itemNutrients.where('itemId').equals(itemId).toArray())
    .map((r) => [r.nutrientRef, r.amount])
    .sort()

beforeEach(async () => {
  localStorage.clear()
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('useTemplateNutrientSync (local)', () => {
  it('user sees the current template nutrients on an item whose template rows are old', async () => {
    // Given Brown Rice with an old template row (fibre 3.1), and Brown Rice Milk with
    // a row from a tag conversion (no amount)
    const rice = await createItem({ names: { en: 'Brown Rice' }, tagIds: [] })
    const milk = await createItem({
      names: { en: 'Brown Rice Milk' },
      tagIds: [],
    })
    await setItemNutrients(rice.id, [
      {
        nutrientRef: 'b:dietary-fibre',
        amount: 3.1,
        unit: 'g',
        basis: '100g',
        links: [{ url: FDC }],
      },
    ])
    await setItemNutrients(milk.id, [{ nutrientRef: 'b:protein' }])

    // When the app starts and runs the sync
    renderHook(() => useTemplateNutrientSyncRun(KEY), { wrapper })

    // Then the rice has the template rows now, the version is stored, and
    // the other item is left alone
    await waitFor(async () =>
      expect(await rowsOf(rice.id)).toEqual([
        ['b:dietary-fibre', 3.6],
        ['b:protein', 7.54],
      ]),
    )
    await waitFor(() =>
      expect(localStorage.getItem(KEY)).toBe(TEMPLATE_NUTRIENTS_VERSION),
    )
    expect(await rowsOf(milk.id)).toEqual([['b:protein', undefined]])
  })

  it('needs no run once this version is stored', () => {
    const { result, rerender } = renderHook(
      () => useTemplateNutrientSyncNeeded(),
      { wrapper },
    )
    expect(result.current).toBe(KEY)
    localStorage.setItem(KEY, TEMPLATE_NUTRIENTS_VERSION)
    rerender()
    expect(result.current).toBeUndefined()
  })
})
