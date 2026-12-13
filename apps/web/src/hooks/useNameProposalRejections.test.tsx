import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createVendor } from '@/db/operations'
import {
  useNameProposalRejections,
  useNameProposalRejectionWrites,
} from './useNameProposalRejections'

// The rejected template proposals in local mode (catalog templates plan PR
// M2b, Dexie v27). The read is checked again after each write through the
// same hook tree, so a missing invalidation shows as an old answer. The
// cloud half is tested through the page (`names.cloud.test.tsx`, real
// Apollo).

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

beforeEach(async () => {
  localStorage.removeItem('data-mode')
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('useNameProposalRejections (local)', () => {
  it('user can reject a template proposal and restore it, and the list follows', async () => {
    // Given a vendor with only an EN name
    const costco = await createVendor('Costco')
    const { result } = renderHook(
      () => ({
        list: useNameProposalRejections(),
        writes: useNameProposalRejectionWrites(),
      }),
      { wrapper: makeWrapper() },
    )
    await waitFor(() => expect(result.current.list.data).toEqual([]))

    // When the proposal is rejected (with outer spaces)
    let added = 0
    await act(async () => {
      added = await result.current.writes.reject([
        {
          kind: 'vendor',
          targetId: costco.id,
          field: 'names',
          lang: 'tw',
          text: ' 好市多 ',
        },
      ])
    })

    // Then one row is new, and the read shows it trimmed, with no person
    expect(added).toBe(1)
    await waitFor(() => expect(result.current.list.data).toHaveLength(1))
    const [row] = result.current.list.data ?? []
    expect(row).toMatchObject({
      kind: 'vendor',
      targetId: costco.id,
      field: 'names',
      lang: 'tw',
      text: '好市多',
      by: null,
    })

    // When it is restored, twice
    let restored = 0
    let again = 0
    await act(async () => {
      restored = await result.current.writes.restore([row?.id ?? ''])
      again = await result.current.writes.restore([row?.id ?? ''])
    })

    // Then the first answers 1, the second 0, and the list is empty again
    expect([restored, again]).toEqual([1, 0])
    await waitFor(() => expect(result.current.list.data).toEqual([]))
  })

  it('skip gives [] and reads nothing', async () => {
    const { result } = renderHook(
      () => useNameProposalRejections({ skip: true }),
      { wrapper: makeWrapper() },
    )
    expect(result.current).toEqual({
      data: [],
      isLoading: false,
      isError: false,
    })
  })
})
