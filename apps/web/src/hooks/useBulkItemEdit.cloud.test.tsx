// `useBulkItemEdit` in CLOUD mode (bulk edit items, plan task B.5). The
// generated Apollo hooks are replaced by `cloudServerStub`, so the real cloud
// branch runs: ONE `AllItemStocks` read for every picked item (design B13),
// and the household role decides the catalog sections (B21).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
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
import { useBulkItemEdit } from './useBulkItemEdit'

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

const row = (id: string, itemId: string, locationId: string) => ({
  __typename: 'ItemStock',
  id,
  itemId,
  locationId,
  targetQuantity: 2,
  refillThreshold: 1,
  packedQuantity: 1,
  unpackedQuantity: 0,
  dueDate: null,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
})

describe('useBulkItemEdit — cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_B)
    resetCloudServer()
    seedCloudHousehold(CLOUD_LOCATIONS)
    cloudServer.queries.useGetRecipesQuery = { recipes: [] }
    cloudServer.queries.useAllItemStocksQuery = {
      allItemStocks: [
        row('s1', 'item-a', LOC_A),
        row('s2', 'item-a', LOC_B),
        row('s3', 'item-c', LOC_B),
      ],
    }
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  it('reads the picked items rows from the one household read', async () => {
    const { result } = renderHook(
      () => useBulkItemEdit(['item-a'], { enabled: true }),
      { wrapper },
    )
    await waitFor(() =>
      expect(result.current.access.stocksByItem).toBeDefined(),
    )
    expect(
      result.current.access.stocksByItem
        ?.get('item-a')
        ?.map((s) => s.locationId),
    ).toEqual([LOC_A, LOC_B])
    // An item that is not picked is left out
    expect(result.current.access.stocksByItem?.has('item-c')).toBe(false)
    // The active location, with its name, for "At {location}"
    expect(result.current.access.locationId).toBe(LOC_B)
    expect(result.current.access.locationName).toBe('Cloud Garage')
    expect(result.current.access.scope).toBe('household')
  })

  // Review M3 of tasks B.5 and B.6: a cached `AllItemStocks` may be old. The
  // hook gives the rows only after a read that started when it was enabled
  // (`refetch`, which asks the network) has answered.
  it('gives no rows from the cache before the read it starts has answered', async () => {
    const { result } = renderHook(
      () => useBulkItemEdit(['item-a'], { enabled: true }),
      { wrapper },
    )
    // The stub answers at once from its "cache", but the hook waits
    expect(result.current.access.stocksByItem).toBeUndefined()
    await waitFor(() =>
      expect(result.current.access.stocksByItem).toBeDefined(),
    )
  })

  it('a household member gets no catalog sections and the member note', async () => {
    // Given the caller is a household member
    cloudServer.queries.useGetHouseholdQuery = {
      household: {
        __typename: 'Household',
        id: 'hh-1',
        name: 'Home',
        role: 'member',
        hasOwner: true,
        pendingTransfer: null,
      },
    }
    const { result } = renderHook(
      () => useBulkItemEdit(['item-a'], { enabled: true }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.access.showMemberNote).toBe(true))
    expect(result.current.access.canEditCatalog).toBe(false)
  })
})
