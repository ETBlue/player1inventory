import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createItem, getItemStock, upsertItemStock } from '@/db/operations'
import { useApplyShelfFilterPicks } from './useApplyShelfFilterPicks'
import { useItems } from './useItems'

// A gate on `getAllItems` — the queryFn behind `useItems()`'s `['items']` key,
// which `useApplyShelfFilterPicks`'s `onSuccess` invalidates. Holding a
// REFETCH open (the gate stays off until the test turns it on, so the initial
// load is untouched) is what makes "the invalidation has not landed yet" an
// observable state — mirrors the `shelfGate` technique in
// `ShelfDetailView.test.tsx` (see `hooks/CLAUDE.md`).
const itemsGate = { hold: false, release: null as null | (() => void) }

vi.mock('@/db/operations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...actual,
    getAllItems: vi.fn(
      async (...args: Parameters<typeof actual.getAllItems>) => {
        if (itemsGate.hold) {
          await new Promise<void>((resolve) => {
            itemsGate.release = resolve
          })
        }
        return actual.getAllItems(...args)
      },
    ),
  }
})

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

// The gate is module-level shared state, so a test that finishes with `hold`
// still true would hang the NEXT test's first `getAllItems` call.
afterEach(async () => {
  itemsGate.hold = false
  itemsGate.release?.()
  itemsGate.release = null
  localStorage.clear()
  vi.clearAllMocks()
  await db.items.clear()
  await db.itemStocks.clear()
})

describe('useApplyShelfFilterPicks (local mode)', () => {
  it('mutateAsync resolves only after the invalidated queries refetch', async () => {
    // Given a real item (applyShelfFilterPicksBatch re-reads it inside its own
    // transaction, so it must actually exist in Dexie), and an active
    // `useItems()` reader sharing the QueryClient so the ['items']
    // invalidation actually triggers a refetch rather than a no-op against no
    // subscribers
    const item = await createItem({ name: 'Milk', tagIds: [] })
    const wrapper = createWrapper()
    const { result } = renderHook(
      () => ({
        apply: useApplyShelfFilterPicks(),
        items: useItems(),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.items.data).toBeDefined())

    // When the picks are applied, with the refetch held open. Mirrors
    // `ShelfDetailView.test.tsx`'s gate sequence: the triggering call is
    // wrapped in an async `act()` (not awaiting the mutation itself, only the
    // callback body, so `pending` is still in flight once `act()` settles),
    // and `waitFor` carries the wait across the async Dexie transaction and
    // the subsequent `['items']` refetch reaching the gate.
    itemsGate.hold = true
    let settled = false
    let pending!: Promise<void>
    await act(async () => {
      pending = result.current.apply
        .mutateAsync({ item, addTagIds: ['frozen'], addVendorIds: [] })
        .then(() => {
          settled = true
        })
    })

    // Then it has NOT resolved while the refetch is still in flight
    await waitFor(() => expect(itemsGate.release).not.toBeNull())
    // Everything already resolvable resolves.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(settled).toBe(false)

    // And it resolves once the refetch lands
    await act(async () => {
      itemsGate.release?.()
      await pending
    })
    expect(settled).toBe(true)
  })
})

// Shelf consumable plan task B.4: "Mark as not consumable" from a shelf.
describe('useApplyShelfFilterPicks (local mode) with the Consumable flag', () => {
  it('user who marks an item not consumable from a shelf gets the flag and the stock rows written', async () => {
    // Given Milk stocked at two locations, with opened stock at the first
    const item = await createItem({ name: 'Milk', tagIds: [] })
    await upsertItemStock(item.id, 'home', {
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 0.5,
    })
    await upsertItemStock(item.id, 'office', {
      packedQuantity: 1,
      unpackedQuantity: 0,
      targetQuantity: 3,
      refillThreshold: 1,
    })
    const { result } = renderHook(() => useApplyShelfFilterPicks(), {
      wrapper: createWrapper(),
    })

    // When the press marks it not consumable, with both locations converted
    await act(async () => {
      await result.current.mutateAsync({
        item,
        addTagIds: [],
        addVendorIds: [],
        consumable: false,
        stockConversions: [
          {
            locationId: 'home',
            quantities: {
              unpackedQuantity: 0,
              targetQuantity: 3,
              refillThreshold: 1,
            },
          },
          {
            locationId: 'office',
            quantities: {
              unpackedQuantity: 0,
              targetQuantity: 4,
              refillThreshold: 2,
            },
          },
        ],
      })
    })

    // Then the batch got both: the flag, and each location's own numbers
    expect((await db.items.get(item.id))?.consumable).toBe(false)
    expect(await getItemStock(item.id, 'home')).toMatchObject({
      packedQuantity: 2,
      unpackedQuantity: 0,
      targetQuantity: 3,
      refillThreshold: 1,
    })
    expect(await getItemStock(item.id, 'office')).toMatchObject({
      targetQuantity: 4,
      refillThreshold: 2,
    })
  })

  it('the stock reads are invalidated after a picks write', async () => {
    const item = await createItem({ name: 'Milk', tagIds: [] })
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useApplyShelfFilterPicks(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    })

    await act(async () => {
      await result.current.mutateAsync({
        item,
        addTagIds: [],
        addVendorIds: [],
        consumable: false,
      })
    })

    // The pantry and the Stock tab read ['itemStocks', …]; ['items'] does
    // not cover that key
    const keys = invalidate.mock.calls.map((call) => call[0]?.queryKey)
    expect(keys).toContainEqual(['itemStocks'])
    expect(keys).toContainEqual(['items'])
  })
})
