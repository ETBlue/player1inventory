import { useApolloClient } from '@apollo/client/react'
import { MockedProvider } from '@apollo/client/testing/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  ApplyShelfFilterPicksDocument,
  type ApplyShelfFilterPicksMutationVariables,
  GetItemsDocument,
  type GetItemsQuery,
  GetRecipesDocument,
  ItemCountByRecipeDocument,
  ItemStocksForItemDocument,
  PantryDataDocument,
  useItemCountByRecipeQuery,
  useItemStocksForItemQuery,
} from '@/generated/graphql'
import {
  cloudItem,
  cloudStock,
  getLocationsMock,
  LOC_A,
  LOC_B,
} from '@/test/cloudFixtures'
import type { PantryItem } from '@/types'
import { useApplyShelfFilterPicks } from './useApplyShelfFilterPicks'
import * as dataModeHooks from './useDataMode'

// The REAL generated hooks and the REAL `useApolloClient`, driven through
// `MockedProvider`. The bug (docs/global/bugs/
// 2026-11-18-bug-failed-refetch-rejects-saved-write.md): with
// `awaitRefetchQueries: true`, one failed read REJECTED a write the server had
// saved, and the shelf filter dialog showed an inline error.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)
vi.mock('./useDataMode', () => ({ useDataMode: vi.fn() }))

const MILK = cloudItem('item-milk', 'Milk')

let tagIds: string[] = []
// When true, `GetItems` fails with a GraphQL error.
let failItems = false
let applied = 0

const MOCKS = [
  {
    request: { query: GetItemsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: () =>
      failItems
        ? {
            errors: [
              {
                message: 'down',
                extensions: { code: 'INTERNAL_SERVER_ERROR' },
              },
            ],
          }
        : { data: { items: [{ ...MILK, tagIds }] } },
  },
  {
    request: { query: GetRecipesDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { recipes: [] } },
  },
  {
    request: { query: ApplyShelfFilterPicksDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (vars: Record<string, unknown>) => {
      applied += 1
      const input = vars.input as { addTagIds: string[] }
      tagIds = [...tagIds, ...input.addTagIds]
      return {
        data: {
          applyShelfFilterPicks: {
            __typename: 'Item',
            id: 'item-milk',
            consumable: true,
          },
        },
      }
    },
  },
]

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MockedProvider
      cache={createCache()}
      mocks={MOCKS}
      mockLinkDefaultOptions={{ delay: 0 }}
    >
      <QueryClientProvider client={new QueryClient()}>
        {children}
      </QueryClientProvider>
    </MockedProvider>
  )
}

// Only `item.id` is read (see `ApplyShelfFilterPicksVars`).
const ITEM = { id: 'item-milk' } as PantryItem

const PICKS = { item: ITEM, addTagIds: ['tag-dairy'], addVendorIds: [] }

describe('useApplyShelfFilterPicks (cloud) when the refresh fails', () => {
  beforeEach(() => {
    vi.mocked(dataModeHooks.useDataMode).mockReturnValue({
      mode: 'cloud',
      setMode: vi.fn(),
    })
    tagIds = []
    failItems = false
    applied = 0
  })

  it("user's shelf picks are not shown as failed when the refresh fails", async () => {
    // Given the item list cannot be read
    failItems = true
    const { result } = renderHook(() => useApplyShelfFilterPicks(), {
      wrapper,
    })

    // When the user applies a shelf's picks, which the server saves
    await result.current.mutateAsync(PICKS)

    // Then the call resolved, and the picks were saved once
    expect(applied).toBe(1)
    expect(tagIds).toEqual(['tag-dairy'])
  })

  it('a failed apply still rejects', async () => {
    const { result } = renderHook(() => useApplyShelfFilterPicks(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MockedProvider
          cache={createCache()}
          mocks={[
            {
              request: {
                query: ApplyShelfFilterPicksDocument,
                variables: () => true,
              },
              result: {
                errors: [{ message: 'no', extensions: { code: 'FORBIDDEN' } }],
              },
            },
          ]}
          mockLinkDefaultOptions={{ delay: 0 }}
        >
          <QueryClientProvider client={new QueryClient()}>
            {children}
          </QueryClientProvider>
        </MockedProvider>
      ),
    })

    await expect(result.current.mutateAsync(PICKS)).rejects.toThrow('no')
  })

  it('mutateAsync resolves only after the item list has been read again', async () => {
    // Control: nothing is mounted but the hook, so only the awaited read can
    // put `GetItems` in the cache. The shelf filter dialog works out the axes
    // again from this list after its `await`.
    const { result } = renderHook(
      () => ({ apply: useApplyShelfFilterPicks(), client: useApolloClient() }),
      { wrapper },
    )

    await result.current.apply.mutateAsync(PICKS)

    expect(
      result.current.client.readQuery<GetItemsQuery>({
        query: GetItemsDocument,
      })?.items[0]?.tagIds,
    ).toEqual(['tag-dairy'])
  })
})

// Shelf consumable plan task B.4: "Mark as (not) consumable" from a shelf.
describe('useApplyShelfFilterPicks (cloud) with the Consumable flag', () => {
  // The variables of every `ApplyShelfFilterPicks` the hook sent, typed, so a
  // wrong key in an assertion is a type error.
  let sent: ApplyShelfFilterPicksMutationVariables[] = []
  let served: Record<string, number> = {}
  const count = (op: string) => {
    served[op] = (served[op] ?? 0) + 1
  }

  const mocks = [
    getLocationsMock,
    {
      // The recipe page's item count. A press can add or remove a recipe
      // link, so the count is read again.
      request: {
        query: ItemCountByRecipeDocument,
        variables: { recipeId: 'recipe-breakfast' },
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => {
        count('ItemCountByRecipe')
        return { data: { itemCountByRecipe: 1 } }
      },
    },
    {
      request: { query: GetItemsDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => ({ data: { items: [MILK] } }),
    },
    {
      request: { query: GetRecipesDocument },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: { data: { recipes: [] } },
    },
    {
      // Every location is answered and counted, so a refetch of the wrong
      // location is seen as a wrong count, not as a link error.
      request: { query: PantryDataDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (vars: Record<string, unknown>) => {
        count(`PantryData:${String(vars.locationId)}`)
        return { data: { items: [MILK], itemStocks: [] } }
      },
    },
    {
      request: {
        query: ItemStocksForItemDocument,
        variables: { itemId: 'item-milk' },
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: () => {
        count('ItemStocksForItem')
        return {
          data: {
            itemStocksForItem: [
              cloudStock('stock-milk', 'item-milk', LOC_A, {
                targetQuantity: 3,
                refillThreshold: 1,
                packedQuantity: 2,
                unpackedQuantity: 0,
              }),
            ],
          },
        }
      },
    },
    {
      request: { query: ApplyShelfFilterPicksDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (vars: Record<string, unknown>) => {
        sent.push(vars as ApplyShelfFilterPicksMutationVariables)
        return {
          data: {
            applyShelfFilterPicks: {
              __typename: 'Item',
              id: 'item-milk',
              consumable: false,
            },
          },
        }
      },
    },
  ]

  function consumableWrapper({ children }: { children: ReactNode }) {
    return (
      <MockedProvider
        cache={createCache()}
        mocks={mocks}
        mockLinkDefaultOptions={{ delay: 0 }}
      >
        <QueryClientProvider client={new QueryClient()}>
          {children}
        </QueryClientProvider>
      </MockedProvider>
    )
  }

  // The hook, and the item Stock tab's read of the item's stock rows, which
  // is active on screen, so a refetch by name reaches it.
  const renderWithStockRead = () =>
    renderHook(
      () => ({
        apply: useApplyShelfFilterPicks(),
        stocks: useItemStocksForItemQuery({
          variables: { itemId: 'item-milk' },
        }),
        recipeCount: useItemCountByRecipeQuery({
          variables: { recipeId: 'recipe-breakfast' },
        }),
        client: useApolloClient(),
      }),
      { wrapper: consumableWrapper },
    )

  beforeEach(() => {
    vi.mocked(dataModeHooks.useDataMode).mockReturnValue({
      mode: 'cloud',
      setMode: vi.fn(),
    })
    localStorage.clear()
    sent = []
    served = {}
  })

  it('user who marks an item not consumable from a shelf sends the flag and every location', async () => {
    const { result } = renderWithStockRead()
    await waitFor(() => expect(served.ItemStocksForItem).toBe(1))
    // The second location's pantry is in the cache, not on screen
    await result.current.client.query({
      query: PantryDataDocument,
      variables: { locationId: LOC_B },
    })
    const cachedOffice = () =>
      result.current.client.readQuery({
        query: PantryDataDocument,
        variables: { locationId: LOC_B },
      })
    expect(cachedOffice()).not.toBeNull()

    // When the press marks Milk not consumable, with two locations converted
    await result.current.apply.mutateAsync({
      ...PICKS,
      consumable: false,
      stockConversions: [
        {
          locationId: LOC_A,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 3,
            refillThreshold: 1,
          },
        },
        {
          locationId: LOC_B,
          quantities: {
            unpackedQuantity: 0,
            targetQuantity: 4,
            refillThreshold: 2,
          },
        },
      ],
    })

    // Then ONE write carries the flag and both locations' numbers
    expect(sent).toHaveLength(1)
    expect(sent[0]?.input.consumable).toBe(false)
    expect(sent[0]?.input.stockConversions).toEqual([
      {
        locationId: LOC_A,
        quantities: {
          unpackedQuantity: 0,
          targetQuantity: 3,
          refillThreshold: 1,
        },
      },
      {
        locationId: LOC_B,
        quantities: {
          unpackedQuantity: 0,
          targetQuantity: 4,
          refillThreshold: 2,
        },
      },
    ])
    // And the stock reads were read again: the pantry of the active
    // location (the first one, LOC_A) and the item's own stock rows
    expect(served[`PantryData:${LOC_A}`]).toBe(1)
    expect(served.ItemStocksForItem).toBe(2)
    // And the cached pantry of the other location was dropped, so it is read
    // again when it is shown
    expect(cachedOffice()).toBeNull()
  })

  it('a press with no Consumable value sends consumable: null and no stock rows', async () => {
    const { result } = renderWithStockRead()
    await waitFor(() => expect(served.ItemStocksForItem).toBe(1))
    // A pantry in the cache, not on screen
    await result.current.client.query({
      query: PantryDataDocument,
      variables: { locationId: LOC_B },
    })

    await result.current.apply.mutateAsync(PICKS)

    expect(sent).toHaveLength(1)
    const input = sent[0]?.input
    expect(input?.consumable).toBeNull()
    expect(Object.keys(input ?? {})).not.toContain('stockConversions')
    // No stock row changed, so no stock list is read again or dropped
    expect(served.ItemStocksForItem).toBe(1)
    expect(served[`PantryData:${LOC_A}`]).toBeUndefined()
    expect(
      result.current.client.readQuery({
        query: PantryDataDocument,
        variables: { locationId: LOC_B },
      }),
    ).not.toBeNull()
  })

  it('a press reads the recipe item counts again', async () => {
    // A press can add the item to a recipe, or remove it from every recipe
    const { result } = renderWithStockRead()
    await waitFor(() => expect(served.ItemCountByRecipe).toBe(1))

    await result.current.apply.mutateAsync({ ...PICKS, consumable: false })

    expect(served.ItemCountByRecipe).toBe(2)
  })

  it('user who marks an item consumable from a shelf sends consumable: true', async () => {
    const { result } = renderWithStockRead()
    await waitFor(() => expect(served.ItemStocksForItem).toBe(1))

    await result.current.apply.mutateAsync({ ...PICKS, consumable: true })

    expect(sent[0]?.input.consumable).toBe(true)
  })
})
