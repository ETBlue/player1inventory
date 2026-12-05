// `useBulkItemEdit` in LOCAL mode (bulk edit items, plan task B.5): the reads
// the dialog needs, against a real Dexie database. The cloud reads are in
// `useBulkItemEdit.cloud.test.tsx`.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { getItemStocksForItems } from '@/db/operations'
import { ActiveLocationProvider } from './useActiveLocation'
import { useBulkItemEdit } from './useBulkItemEdit'

// The real read, wrapped so one test can make it fail
vi.mock('@/db/operations', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/operations')>()
  return { ...real, getItemStocksForItems: vi.fn(real.getItemStocksForItems) }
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

const now = new Date()

async function seed() {
  await db.locations.bulkAdd([
    { id: 'home', name: 'Home', order: 0, createdAt: now, updatedAt: now },
    { id: 'office', name: 'Office', order: 1, createdAt: now, updatedAt: now },
  ])
  const stock = (id: string, itemId: string, locationId: string) => ({
    id,
    itemId,
    locationId,
    packedQuantity: 1,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
    createdAt: now,
    updatedAt: now,
  })
  await db.itemStocks.bulkAdd([
    stock('s1', 'a', 'home'),
    stock('s2', 'a', 'office'),
    stock('s3', 'b', 'home'),
    // Not picked: it must not be read into the map
    stock('s4', 'c', 'home'),
  ])
}

describe('useBulkItemEdit — local mode', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    await seed()
  })

  afterEach(async () => {
    await db.delete()
  })

  it('reads every location row of the picked items only', async () => {
    // Given items a and b picked, and c not picked
    const { result } = renderHook(
      () => useBulkItemEdit(['a', 'b'], { enabled: true }),
      { wrapper },
    )

    // Then the map holds a's two rows and b's one row, and nothing of c
    await waitFor(() =>
      expect(result.current.access.stocksByItem).toBeDefined(),
    )
    const map = result.current.access.stocksByItem
    expect(
      map
        ?.get('a')
        ?.map((s) => s.locationId)
        .sort(),
    ).toEqual(['home', 'office'])
    expect(map?.get('b')?.map((s) => s.locationId)).toEqual(['home'])
    expect(map?.has('c')).toBe(false)
  })

  it('lets a person in local mode change every section', async () => {
    const { result } = renderHook(
      () => useBulkItemEdit(['a'], { enabled: true }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.access.recipes).toBeDefined())
    expect(result.current.access.canEditCatalog).toBe(true)
    expect(result.current.access.showMemberNote).toBe(false)
    expect(result.current.access.scope).toBe('device')
  })

  it('reads nothing while it is not enabled', async () => {
    const { result } = renderHook(
      () => useBulkItemEdit(['a'], { enabled: false }),
      { wrapper },
    )
    // A short wait: a read that was started would have answered by then
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current.access.stocksByItem).toBeUndefined()
  })

  // Review M3 of tasks B.5 and B.6: the stock rows must be read again when
  // the dialog opens. A row changed with no invalidation (a log write in
  // another place, another tab) must not be planned from the old copy.
  it('reads the rows again each time it is enabled, and gives none from before', async () => {
    // Given the hook enabled once, with a's home row read
    const { result, rerender } = renderHook(
      ({ enabled }) => useBulkItemEdit(['a'], { enabled }),
      { wrapper, initialProps: { enabled: true } },
    )
    await waitFor(() =>
      expect(result.current.access.stocksByItem).toBeDefined(),
    )
    const before = result.current.access.stocksByItem
      ?.get('a')
      ?.find((s) => s.locationId === 'home')
    expect(before?.unpackedQuantity).toBe(0)

    // When the row changes with no invalidation, and the hook is turned off
    // and on again (the dialog closes and opens)
    await db.itemStocks.update('s1', { unpackedQuantity: 0.5 })
    rerender({ enabled: false })
    rerender({ enabled: true })

    // Then it gives no rows until the new read answers, then the new row
    expect(result.current.access.stocksByItem).toBeUndefined()
    await waitFor(() =>
      expect(
        result.current.access.stocksByItem
          ?.get('a')
          ?.find((s) => s.locationId === 'home')?.unpackedQuantity,
      ).toBe(0.5),
    )
  })

  // Main session review T3 of tasks B.7 and B.8
  it('says the reads failed when the fresh stock read fails', async () => {
    // Given the stock read fails
    vi.mocked(getItemStocksForItems).mockRejectedValue(new Error('disk'))

    // When the hook is enabled
    const { result } = renderHook(
      () => useBulkItemEdit(['a'], { enabled: true }),
      { wrapper },
    )

    // Then it gives no rows and says the reads failed
    await waitFor(() => expect(result.current.access.readsFailed).toBe(true))
    expect(result.current.access.stocksByItem).toBeUndefined()
    vi.mocked(getItemStocksForItems).mockReset()
  })
})
