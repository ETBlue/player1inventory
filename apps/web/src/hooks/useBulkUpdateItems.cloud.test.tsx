// `useBulkUpdateItems` in CLOUD mode (bulk edit items, plan task B.2). The
// generated Apollo hooks are replaced by `cloudServerStub`, so the real
// cloud branch of the app hook runs, and every request is recorded with its
// variables.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOUD_LOCATIONS, LOC_A, LOC_B } from '@/test/cloudFixtures'
import {
  cloudServer,
  resetCloudServer,
  seedCloudHousehold,
} from '@/test/cloudServerStub'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
} from './useActiveLocation'
import { toBulkUpdateItemsInput, useBulkUpdateItems } from './useItems'

// The reads after the write, recorded (review M2). The real helper needs a
// real Apollo client; what matters here is the list the hook asks for.
const refetchSpy = vi.hoisted(() => vi.fn(async (_list: unknown) => {}))
vi.mock('@/apollo/refetchAfterWrite', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefetchAfterWrite: () => ({
    refetchAfterWrite: refetchSpy,
    isRefetching: false,
  }),
}))

vi.mock('@/generated/graphql', async (importOriginal) => {
  const { stubGeneratedHooks } = await import('@/test/cloudServerStub')
  return stubGeneratedHooks(await importOriginal())
})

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

describe('useBulkUpdateItems — cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    // The SECOND location is active, so a hook that sent the first one (the
    // fallback) would be seen
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_B)
    resetCloudServer()
    seedCloudHousehold(CLOUD_LOCATIONS)
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  it('user saving a bulk edit sends ONE request with the input and the active location', async () => {
    // Given the hook in cloud mode, with the Garage (LOC_B) active
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    // When three items get a setting and a Target here
    await result.current.mutateAsync({
      itemIds: ['item-a', 'item-b', 'item-c'],
      settings: { expirationThreshold: null, packageUnitNames: { en: 'box' } },
      stock: { targetQuantity: 2 },
    })

    // Then exactly one request went out, with only the keys that were given
    expect(cloudServer.calls.useBulkUpdateItemsMutation).toStrictEqual([
      {
        input: {
          itemIds: ['item-a', 'item-b', 'item-c'],
          settings: {
            expirationThreshold: null,
            packageUnitNames: [{ lang: 'en', value: 'box' }],
          },
          locationId: LOC_B,
          stock: { targetQuantity: 2 },
        },
      },
    ])
  })

  it('user saving only settings sends no location and no stock', async () => {
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    await result.current.mutateAsync({
      itemIds: ['item-a'],
      settings: { consumable: true },
    })

    const sent = cloudServer.calls.useBulkUpdateItemsMutation?.[0]
    expect(sent).toStrictEqual({
      input: { itemIds: ['item-a'], settings: { consumable: true } },
    })
  })

  it('user turning Consumable off sees the recipe item counts read again', async () => {
    // Consumable off deletes recipe links, and this tab gets no CATALOG
    // event of its own, so the counts are read again here (review M2)
    refetchSpy.mockClear()
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    await result.current.mutateAsync({
      itemIds: ['item-a'],
      settings: { consumable: false },
    })

    expect(refetchSpy).toHaveBeenCalledTimes(1)
    expect(refetchSpy.mock.calls[0]?.[0]).toContain('ItemCountByRecipe')
  })

  it('user setting Packed and Unpacked sends both, and the log reads are read again', async () => {
    // Bulk edit polish PR C. The server writes a stock count row for each
    // changed amount; the live LOG event never reaches the tab that made the
    // change, so a mounted log list, its count and the last purchase dates
    // are read again here (by name: only a mounted query is read again).
    refetchSpy.mockClear()
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    await result.current.mutateAsync({
      itemIds: ['item-a', 'item-b'],
      stock: { packedQuantity: 2, unpackedQuantity: 0 },
    })

    expect(cloudServer.calls.useBulkUpdateItemsMutation).toStrictEqual([
      {
        input: {
          itemIds: ['item-a', 'item-b'],
          locationId: LOC_B,
          stock: { packedQuantity: 2, unpackedQuantity: 0 },
        },
      },
    ])
    const list = refetchSpy.mock.calls[0]?.[0]
    expect(list).toContain('ItemLogs')
    expect(list).toContain('InventoryLogCountByItem')
    expect(list).toContain('LastPurchaseDates')
  })

  it('user setting only Target gets no log read', async () => {
    refetchSpy.mockClear()
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    await result.current.mutateAsync({
      itemIds: ['item-a'],
      stock: { targetQuantity: 3 },
    })

    expect(refetchSpy.mock.calls[0]?.[0]).not.toContain('ItemLogs')
  })

  it('user changing tags and vendors sends the four lists, and the counts are read again', async () => {
    // Issue #715. The tag and vendor item counts (Settings › Tags, a tag's
    // and a vendor's page) are read again by name: this tab gets no CATALOG
    // event of its own.
    refetchSpy.mockClear()
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    await result.current.mutateAsync({
      itemIds: ['item-a', 'item-b'],
      addTagIds: ['tag-1'],
      removeTagIds: ['tag-2'],
      addVendorIds: ['vendor-1'],
      removeVendorIds: ['vendor-2'],
    })

    expect(cloudServer.calls.useBulkUpdateItemsMutation).toStrictEqual([
      {
        input: {
          itemIds: ['item-a', 'item-b'],
          addTagIds: ['tag-1'],
          removeTagIds: ['tag-2'],
          addVendorIds: ['vendor-1'],
          removeVendorIds: ['vendor-2'],
        },
      },
    ])
    const list = refetchSpy.mock.calls[0]?.[0]
    expect(list).toContain('ItemCountByTag')
    expect(list).toContain('ItemCountsByTag')
    expect(list).toContain('ItemCountByVendor')
  })

  it('user changing no tag or vendor gets no count read', async () => {
    refetchSpy.mockClear()
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    await result.current.mutateAsync({
      itemIds: ['item-a'],
      stock: { targetQuantity: 3 },
    })

    const list = refetchSpy.mock.calls[0]?.[0]
    expect(list).not.toContain('ItemCountByTag')
    expect(list).not.toContain('ItemCountByVendor')
  })

  it('a refused bulk edit rejects', async () => {
    // Given the server refuses the request
    cloudServer.failing.add('useBulkUpdateItemsMutation')
    const { result } = renderHook(() => useBulkUpdateItems(), { wrapper })

    // When it is saved, the call rejects, so the dialog stays open
    await expect(
      result.current.mutateAsync({
        itemIds: ['item-a'],
        stock: { isActive: false },
      }),
    ).rejects.toThrow('Not allowed in this test.')
    expect(cloudServer.calls.useBulkUpdateItemsMutation).toHaveLength(1)
  })
})

describe('toBulkUpdateItemsInput', () => {
  it('maps every part of the input by name', () => {
    const input = toBulkUpdateItemsInput(
      {
        itemIds: ['a', 'b'],
        settings: {
          consumable: false,
          packageUnitNames: {},
          expirationMode: 'disabled',
          estimatedDueDays: null,
        },
        stock: { isActive: false },
        perItem: [{ itemId: 'a', targetUnit: 'package', consumeAmount: 1 }],
        stockConversions: [
          {
            itemId: 'a',
            locationId: LOC_A,
            quantities: { unpackedQuantity: 0, targetQuantity: 2 },
          },
        ],
        recipeUpdates: [
          { recipeId: 'r', items: [{ itemId: 'b', defaultAmount: 3 }] },
        ],
      },
      LOC_B,
    )
    expect(input).toStrictEqual({
      itemIds: ['a', 'b'],
      settings: {
        consumable: false,
        // An empty map clears the unit
        packageUnitNames: [],
        expirationMode: 'disabled',
        estimatedDueDays: null,
      },
      locationId: LOC_B,
      stock: { isActive: false },
      perItem: [{ itemId: 'a', targetUnit: 'package', consumeAmount: 1 }],
      stockConversions: [
        {
          itemId: 'a',
          locationId: LOC_A,
          quantities: { unpackedQuantity: 0, targetQuantity: 2 },
        },
      ],
      recipeUpdates: [
        { recipeId: 'r', items: [{ itemId: 'b', defaultAmount: 3 }] },
      ],
    })
  })
})
