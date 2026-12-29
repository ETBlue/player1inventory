// `useMoveStock` in CLOUD mode (move stock plan M2.2). The generated Apollo
// hooks are replaced by `cloudServerStub`, so the real cloud branch runs and
// every request is recorded with its variables.
import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isStockChangedError, MoveStockError } from '@/lib/moveStock'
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
import { useMoveStock } from './useMoveStock'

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

const BASE = '2027-01-05T10:00:00.000Z'

describe('useMoveStock — cloud mode', () => {
  beforeEach(() => {
    localStorage.setItem('data-mode', 'cloud')
    localStorage.setItem(activeLocationStorageKey('cloud'), LOC_A)
    resetCloudServer()
    refetchSpy.mockClear()
    seedCloudHousehold(CLOUD_LOCATIONS)
  })

  afterEach(() => {
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('cloud'))
  })

  it('user moving stock sends one moveStock request with the choices', async () => {
    // Given the hook in cloud mode
    const { result } = renderHook(() => useMoveStock(), { wrapper })

    // When 2 packs move from the first location to a new row at the second
    await result.current.mutateAsync({
      itemId: 'item-milk',
      fromLocationId: LOC_A,
      toLocationId: LOC_B,
      packedQuantity: 2,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: new Date(BASE),
      toBaseUpdatedAt: null,
      newTargetQuantity: 3,
      newRefillThreshold: 1,
      makeActive: true,
      dateChoice: 'TARGET',
    })

    // Then one request went out, with the base times as ISO text
    expect(cloudServer.calls.useMoveStockMutation).toStrictEqual([
      {
        input: {
          itemId: 'item-milk',
          fromLocationId: LOC_A,
          toLocationId: LOC_B,
          packedQuantity: 2,
          unpackedQuantity: 0,
          fromBaseUpdatedAt: BASE,
          toBaseUpdatedAt: null,
          dateChoice: 'TARGET',
          newTargetQuantity: 3,
          newRefillThreshold: 1,
          makeActive: true,
        },
      },
    ])
    // And the stock lists and the log reads are read again
    const list = refetchSpy.mock.calls[0]?.[0] as unknown[]
    expect(list).toEqual(
      expect.arrayContaining([
        'ItemStocksForItem',
        'AllItemStocks',
        'ItemLogs',
        'LastPurchaseDates',
      ]),
    )
  })

  it('a STOCK_CHANGED refusal becomes the same error as in local mode', async () => {
    // Given the server refuses because a row changed
    cloudServer.results.useMoveStockMutation = () => {
      throw new CombinedGraphQLErrors({
        errors: [
          {
            message: 'The stock changed.',
            extensions: { code: 'BAD_USER_INPUT', reason: 'STOCK_CHANGED' },
          },
        ],
      })
    }
    const { result } = renderHook(() => useMoveStock(), { wrapper })

    // When the user moves
    const move = result.current.mutateAsync({
      itemId: 'item-milk',
      fromLocationId: LOC_A,
      toLocationId: LOC_B,
      packedQuantity: 1,
      unpackedQuantity: 0,
      fromBaseUpdatedAt: BASE,
      toBaseUpdatedAt: BASE,
    })

    // Then it rejects with a MoveStockError the dialog can read
    const err = await move.catch((e: unknown) => e)
    expect(err).toBeInstanceOf(MoveStockError)
    expect(isStockChangedError(err)).toBe(true)
    // And only the stock rows are read again, so the dialog shows them
    expect(refetchSpy).toHaveBeenCalledTimes(1)
    expect(refetchSpy.mock.calls[0]?.[0]).toEqual([
      'ItemStocksForItem',
      'LastPurchaseDates',
    ])
  })
})
