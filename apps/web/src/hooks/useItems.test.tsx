import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import {
  addInventoryLog,
  addItemToLocation,
  addToCart,
  createItem,
  createLocation,
  createRecipe,
  getItem,
  getItemStock,
  upsertItemStock,
} from '@/db/operations'
import { GetRecipesDocument } from '@/generated/graphql'
import { callArgs } from '@/test/narrow'
import { asPantryDataResult } from '@/test/pantryData'
import type { PantryItem } from '@/types'
import { cartIdFor, DEFAULT_LOCATION_ID } from '@/types'
import {
  ActiveLocationProvider,
  activeLocationStorageKey,
} from './useActiveLocation'
import { useItemSortData } from './useItemSortData'
import { useItemStocks } from './useItemStocks'
import {
  useAddItemToLocation,
  useApplyUnitSwitch,
  useBulkUpdateItems,
  useCartItemCountByItem,
  useCreateItem,
  useDeleteItem,
  useInventoryLogCountByItem,
  useItem,
  useItems,
  useRemoveItemFromLocation,
  useStockedItems,
  useUpdateItem,
} from './useItems'
import { useRecipes } from './useRecipes'
import { useCartItems } from './useShoppingCart'

const mockUseGetItemQuery = vi.fn()
const mockUseGetItemsQuery = vi.fn()
const mockCloudCreate = vi.fn()
const mockCloudUpdate = vi.fn()
const mockCloudDelete = vi.fn()
const mockUseDeleteItemMutationOptions = vi.fn()
const mockUseLastPurchaseDatesQuery = vi.fn()
const mockCloudAddToLocation = vi.fn()
const mockCloudRemoveFromLocation = vi.fn()
// Since Task 9 `useCreateItem` and `useUpdateItem` mount this hook in BOTH
// modes (a hook cannot sit behind the mode branch), so it has to be stubbed
// here or the real Apollo hook demands a provider. It resolves with a null row:
// the cloud create path tolerates one and returns the item unjoined. What each
// mutation actually SENDS is pinned in `useItemStockWrites.cloud.test.tsx`,
// which drives the real hooks through MockedProvider.
const mockCloudUpsertStock = vi
  .fn()
  .mockResolvedValue({ data: { upsertItemStock: null } })
const mockCloudApplyUnitSwitch = vi
  .fn()
  .mockResolvedValue({ data: { applyUnitSwitch: null } })

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    // `useItems` reads the catalog from `GetItems` in a household with no
    // location (households H5, review of task F.7). This factory replaces
    // setup.ts's, so it must stub that hook too: the real one needs an
    // ApolloProvider even when skipped.
    useGetItemsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
      networkStatus: 7,
      refetch: () => Promise.resolve(),
    }),
    useGetItemQuery: () => mockUseGetItemQuery(),
    // The pantry hooks read `PantryData` now, not `GetItems`. The cloud
    // fixtures below are still written as item lists; `asPantryDataResult`
    // lifts each item's inline stock values into the ItemStock row the join
    // reads. `useItemStocksForItemQuery` (the detail page's second half) is
    // stubbed empty — this file's `useItem` cases assert the item, and the
    // per-location row picking is covered in `useItems.cloud.test.tsx`.
    usePantryDataQuery: () => asPantryDataResult(mockUseGetItemsQuery()),
    useItemStocksForItemQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useAddItemToLocationMutation: () => [mockCloudAddToLocation, {}],
    useRemoveItemFromLocationMutation: () => [mockCloudRemoveFromLocation, {}],
    useCreateItemMutation: () => [mockCloudCreate, {}],
    useUpdateItemMutation: () => [mockCloudUpdate, {}],
    useUpsertItemStockMutation: () => [mockCloudUpsertStock, {}],
    // Mounted UNCONDITIONALLY by `useApplyUnitSwitch` since PR 3c made it
    // dual-mode — a hook cannot sit behind the mode branch, so a local-mode
    // test rendering it would otherwise reach the real Apollo hook.
    useApplyUnitSwitchMutation: () => [mockCloudApplyUnitSwitch, {}],
    // Mounted in both modes by `useBulkUpdateItems`, for the same reason.
    useBulkUpdateItemsMutation: () => [vi.fn(), {}],
    useDeleteItemMutation: (options: unknown) => {
      mockUseDeleteItemMutationOptions(options)
      return [mockCloudDelete, {}]
    },
    useLastPurchaseDatesQuery: (opts: unknown) =>
      mockUseLastPurchaseDatesQuery(opts),
    // Cloud read paths that are `skip`ped in local mode but would still demand
    // an ApolloProvider. Stubbed so local-mode hooks can be rendered here.
    useCartItemsQuery: () => ({ data: undefined, loading: false }),
    // Mounted unconditionally by the two count hooks since PR 3c made them
    // dual-mode. Skipped in local mode, but a hook cannot sit behind the mode
    // branch, so without these the real Apollo hook runs and demands a
    // provider.
    useInventoryLogCountByItemQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useCartItemCountByItemQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useGetRecipesQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    // The cloud location gate (`useCloudLocationKnown`) reads the location list
    // to check the active id is real before sending `PantryData` or
    // `LastPurchaseDates`.
    // These fixtures pin the ACTIVE location (`ActiveLocationProvider`'s
    // provider-less fallback, `DEFAULT_LOCATION_ID`), so the gate must see it in
    // the list or every cloud read here would stay `isLoading`.

    // Mounted by `ActiveLocationProvider` in every mode (the bulk edit test
    // that checks the ACTIVE location needs the provider)
    // `useSubLocationView` (sub-locations PR W2), called by `useStockedItems`
    useLocationViewPreferencesQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useSetLocationViewPreferenceMutation: () => [vi.fn(), {}],
    useGetLocationsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useBootstrapCartsMutation: () => [vi.fn(), {}],
    useMarkLocationVisitedMutation: () => [vi.fn(), {}],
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

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

// ─── useItems ────────────────────────────────────────────────────────────────

describe('useItems (cloud mode)', () => {
  it('user can fetch items list via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo returns items
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetItemsQuery.mockReturnValue({
      data: {
        items: [
          {
            id: 'item-1',
            name: 'Milk',
            tagIds: [],
            targetUnit: 'package',
            targetQuantity: 2,
            refillThreshold: 1,
            packedQuantity: 0,
            unpackedQuantity: 0,
            consumeAmount: 1,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    })

    // When the hook is called
    const { result } = renderHook(() => useItems(), {
      wrapper: createWrapper(),
    })

    // Then it returns items from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.[0]?.name).toBe('Milk')
  })
})

// ─── useItem ─────────────────────────────────────────────────────────────────

describe('useItem (cloud mode)', () => {
  it('user can fetch a single item via Apollo in cloud mode', async () => {
    // Given cloud mode is active and Apollo returns an item
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetItemQuery.mockReturnValue({
      data: {
        item: {
          id: 'item-1',
          name: 'Milk',
          tagIds: [],
          targetUnit: 'package',
          targetQuantity: 2,
          refillThreshold: 1,
          packedQuantity: 0,
          unpackedQuantity: 0,
          consumeAmount: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
      loading: false,
      error: undefined,
    })

    // When the hook is called with an item id
    const { result } = renderHook(() => useItem('item-1'), {
      wrapper: createWrapper(),
    })

    // Then it returns the item from Apollo
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.name).toBe('Milk')
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isError).toBe(false)
  })

  it('returns undefined data while Apollo is loading in cloud mode', () => {
    // Given cloud mode and Apollo is still loading
    localStorage.setItem('data-mode', 'cloud')
    mockUseGetItemQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
    })

    // When the hook is called
    const { result } = renderHook(() => useItem('item-1'), {
      wrapper: createWrapper(),
    })

    // Then it shows loading state
    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(true)
  })
})

// ─── useCreateItem ────────────────────────────────────────────────────────────

describe('useCreateItem (cloud mode)', () => {
  it('user creating a non-consumable item in cloud mode sends consumable: false', async () => {
    localStorage.setItem('data-mode', 'cloud')
    mockCloudCreate.mockResolvedValue({
      data: {
        createItem: {
          id: 'item-cups',
          name: 'Cups',
          tagIds: [],
          targetUnit: 'package',
          consumeAmount: 1,
          consumable: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    })
    const { result } = renderHook(() => useCreateItem(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      name: 'Cups',
      tagIds: [],
      targetUnit: 'package',
      consumable: false,
    })
    const sent = mockCloudCreate.mock.calls[0]?.[0]?.variables?.input as Record<
      string,
      unknown
    >
    expect(sent.consumable).toBe(false)
  })

  it('user can create an item via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudCreate.mockResolvedValue({
      data: {
        createItem: {
          id: 'item-new',
          name: 'Cheese',
          tagIds: [],
          targetUnit: 'package',
          targetQuantity: 0,
          refillThreshold: 0,
          packedQuantity: 0,
          unpackedQuantity: 0,
          consumeAmount: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    })
    mockUseGetItemsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    })

    // When the mutation is called with full item data
    const { result } = renderHook(() => useCreateItem(), {
      wrapper: createWrapper(),
    })
    const itemInput = {
      name: 'Cheese',
      tagIds: [],
      targetUnit: 'package' as const,
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      consumeAmount: 1,
    }
    const created = await result.current.mutateAsync(itemInput)

    // Then it delegates to cloudCreate with CONFIGURATION ONLY.
    //
    // This assertion used to read
    //   `expect(mockCloudCreate).toHaveBeenCalledWith({
    //      variables: { input: { ...itemInput, dueDate: null } } })`
    // which PINNED THE BUG instead of catching it. `CreateItemInput` has
    // declared none of the five per-location state fields since cloud
    // locations PR 5, so that payload failed GraphQL validation and NO cloud
    // item could be created at all — 23 cloud E2E tests. The test stayed green
    // the whole time, because every web test mocks the Apollo client rather
    // than validating variables against the schema.
    const sent = mockCloudCreate.mock.calls[0]?.[0]?.variables?.input as Record<
      string,
      unknown
    >
    expect(sent).toEqual({
      name: 'Cheese',
      tagIds: [],
      targetUnit: 'package',
      consumeAmount: 1,
    })

    // And the five are absent as KEYS, not merely undefined-valued.
    //
    // This loop is the half `toEqual` cannot do, and it is the half that
    // matters. `toEqual` ignores a key whose value is `undefined`, and so does
    // Apollo's JSON serialisation of variables — so an undefined-valued key is
    // harmless. A key carrying a real value is not: GraphQL rejects an
    // undeclared input field whatever it holds, and `0` is a real value.
    //
    // It also catches the one mistake the compile-time guard in
    // `toCreateItemInput` cannot see. tsc excess-property-checks only the keys
    // an object literal WRITES; a `...input` spread is exempt, so reinstating
    // the spread would type-check cleanly and send all four quantities again.
    // Here it turns this loop red.
    //
    // WHY `Object.keys` AND NOT `Object.hasOwn`: `Object.hasOwn` is ES2022 and
    // this project's `lib` is ES2020, so `tsc` reports TS2550 for it. Biome's
    // `noPrototypeBuiltins` rejects `Object.prototype.hasOwnProperty.call` and
    // offers `Object.hasOwn` as a SAFE fix, which `lint-staged`'s
    // `biome check --write --unsafe` applies — reintroducing the type error
    // inside the commit that was meant to remove it. `Object.keys` is the one
    // form both tools accept, and it still lists a key whose value is
    // `undefined`, which is what this loop has to see.
    const sentKeys = Object.keys(sent)
    for (const key of [
      'targetQuantity',
      'refillThreshold',
      'packedQuantity',
      'unpackedQuantity',
      'dueDate',
    ]) {
      expect(sentKeys).not.toContain(key)
    }
    expect((created as { name: string } | undefined)?.name).toBe('Cheese')
  })
})

// ─── useUpdateItem ────────────────────────────────────────────────────────────

describe('useUpdateItem (cloud mode)', () => {
  it('user can update an item via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdate.mockResolvedValue({
      data: { updateItem: { id: 'item-1', name: 'Whole Milk' } },
    })
    mockUseGetItemsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    })

    // When the mutation is called
    const { result } = renderHook(() => useUpdateItem(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      id: 'item-1',
      updates: { name: 'Whole Milk' },
    })

    // Then it delegates to cloudUpdate
    expect(mockCloudUpdate).toHaveBeenCalled()
  })

  it('omits absent optional fields so the server leaves them untouched', async () => {
    // Given cloud mode and an update that omits all optional clearable fields
    localStorage.setItem('data-mode', 'cloud')
    mockCloudUpdate.mockResolvedValue({
      data: { updateItem: { id: 'item-1', name: 'Milk' } },
    })
    mockUseGetItemsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    })

    // When the mutation is called with only required fields (no optional fields)
    const { result } = renderHook(() => useUpdateItem(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({
      id: 'item-1',
      updates: { name: 'Milk' },
    })

    // Then the GraphQL input does NOT include optional clearable fields
    // (absent fields are omitted so the server leaves them untouched)
    const callArg = callArgs(mockCloudUpdate.mock, 0)[0]
    const input = callArg?.variables?.input ?? {}
    expect(input).not.toHaveProperty('packageUnit')
    expect(input).not.toHaveProperty('measurementUnit')
    expect(input).not.toHaveProperty('amountPerPackage')
    expect(input).not.toHaveProperty('estimatedDueDays')
    expect(input).not.toHaveProperty('expirationThreshold')
    expect(input).not.toHaveProperty('dueDate')
  })
})

// ─── useDeleteItem ────────────────────────────────────────────────────────────

describe('useDeleteItem (cloud mode)', () => {
  it('user can delete an item via Apollo in cloud mode', async () => {
    // Given cloud mode and Apollo mutation resolves
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDelete.mockResolvedValue({ data: { deleteItem: true } })
    mockUseGetItemsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    })

    // When the mutation is called with id and no vendorIds
    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })
    const deleted = await result.current.mutateAsync({ id: 'item-1' })

    // Then it delegates to cloudDelete with the correct variables
    expect(mockCloudDelete).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { id: 'item-1' } }),
    )
    expect(deleted).toBe(true)
  })

  it('user can delete an item in cloud mode — GetItemsDocument and GetRecipesDocument are refetched per call', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')
    mockCloudDelete.mockResolvedValue({ data: { deleteItem: true } })
    mockUseGetItemsQuery.mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
      refetch: vi.fn(),
    })

    // When deleteItem.mutate is called
    const { result } = renderHook(() => useDeleteItem(), {
      wrapper: createWrapper(),
    })
    await result.current.mutateAsync({ id: 'item-1' })

    // Then cloudDelete is called with GetItemsDocument and GetRecipesDocument in refetchQueries
    // (ensures cooking page item counts update after item deletion)
    expect(mockCloudDelete).toHaveBeenCalledWith(
      expect.objectContaining({
        refetchQueries: expect.arrayContaining([
          expect.objectContaining({ query: GetRecipesDocument }),
        ]),
      }),
    )
  })
})

describe('useStockedItems (local mode)', () => {
  it('returns only items stocked in the active location', async () => {
    // Given local mode with one item stocked here and one stocked elsewhere
    await db.items.clear()
    await db.itemStocks.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
    const cabin = await createLocation('Cabin')
    await createItem({ name: 'Milk', tagIds: [] }, DEFAULT_LOCATION_ID)
    await createItem({ name: 'Firewood', tagIds: [] }, cabin.id)

    // When the hook reads the active (default) location
    const { result } = renderHook(() => useStockedItems(), {
      wrapper: createWrapper(),
    })

    // Then only the default-location item is returned
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.map((i) => i.name)).toEqual(['Milk'])
  })
})

describe('useRemoveItemFromLocation (local mode)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
  })

  it('user can remove an item from the active location and the pantry updates without a reload', async () => {
    // Given two items stocked in the active (default) location, already cached
    const milk = await createItem(
      { name: 'Milk', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    await createItem({ name: 'Eggs', tagIds: [] }, DEFAULT_LOCATION_ID)

    const { result } = renderHook(
      () => ({
        stocked: useStockedItems(),
        remove: useRemoveItemFromLocation(),
      }),
      { wrapper: createWrapper() },
    )
    await waitFor(() => expect(result.current.stocked.data).toHaveLength(2))

    // When the user removes one from the active location
    await result.current.remove.mutateAsync({ itemId: milk.id })

    // Then the cached pantry query re-resolves on its own (invalidated), with
    // no manual refetch and no page reload
    await waitFor(() =>
      expect(result.current.stocked.data?.map((i) => i.name)).toEqual(['Eggs']),
    )
    expect(await getItemStock(milk.id, DEFAULT_LOCATION_ID)).toBeUndefined()
  })

  it('user can remove an item from a non-active location by passing an explicit locationId', async () => {
    // Given an item stocked in both the active location and a cabin
    const cabin = await createLocation('Cabin')
    const beans = await createItem(
      { name: 'Beans', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    await addItemToLocation(beans.id, cabin.id)

    const { result } = renderHook(() => useRemoveItemFromLocation(), {
      wrapper: createWrapper(),
    })

    // When the pager removes it from the cabin while the default is active
    await result.current.mutateAsync({
      itemId: beans.id,
      locationId: cabin.id,
    })

    // Then only the cabin's stock is gone
    expect(await getItemStock(beans.id, cabin.id)).toBeUndefined()
    expect(await getItemStock(beans.id, DEFAULT_LOCATION_ID)).toBeDefined()
  })

  it('user can add an item to a non-active location by passing an explicit locationId', async () => {
    // Given an item stocked only in the active (default) location, and a cabin
    const cabin = await createLocation('Cabin')
    const beans = await createItem(
      { name: 'Beans', tagIds: [], packedQuantity: 4, targetQuantity: 6 },
      DEFAULT_LOCATION_ID,
    )

    const { result } = renderHook(() => useAddItemToLocation(), {
      wrapper: createWrapper(),
    })

    // When the pager stocks it in the cabin while the default is active
    await result.current.mutateAsync({ itemId: beans.id, locationId: cabin.id })

    // Then the copy lands in the cabin (quantities zeroed, settings inherited)
    // and the active location's own stock is untouched
    const cabinStock = await getItemStock(beans.id, cabin.id)
    expect(cabinStock?.packedQuantity).toBe(0)
    expect(cabinStock?.targetQuantity).toBe(6)
    expect(
      (await getItemStock(beans.id, DEFAULT_LOCATION_ID))?.packedQuantity,
    ).toBe(4)
  })

  it('user can save stock to a non-active location by passing an explicit locationId', async () => {
    // Given an item stocked in both the active location and a cabin
    const cabin = await createLocation('Cabin')
    const beans = await createItem(
      { name: 'Beans', tagIds: [], packedQuantity: 4 },
      DEFAULT_LOCATION_ID,
    )
    await addItemToLocation(beans.id, cabin.id)

    const { result } = renderHook(
      () => ({
        update: useUpdateItem(),
        stocks: useItemStocks(beans.id),
      }),
      { wrapper: createWrapper() },
    )
    await waitFor(() => expect(result.current.stocks.data).toHaveLength(2))

    // When the Stock pager saves while viewing the cabin page
    await result.current.update.mutateAsync({
      id: beans.id,
      updates: { packedQuantity: 9 },
      locationId: cabin.id,
    })

    // Then the cabin's stock row takes the change, the active location's does
    // not, and the cached raw-stock reader re-resolves on its own
    expect((await getItemStock(beans.id, cabin.id))?.packedQuantity).toBe(9)
    expect(
      (await getItemStock(beans.id, DEFAULT_LOCATION_ID))?.packedQuantity,
    ).toBe(4)
    await waitFor(() =>
      expect(
        result.current.stocks.data?.find((s) => s.locationId === cabin.id)
          ?.packedQuantity,
      ).toBe(9),
    )
  })
})

// Since 2026-11-26 a stock count that raises the amount moves the last
// purchase date (`getLastPurchaseDate`), so a save must make the sort and
// expiry reader read it again. Before, only `['items']` and `['itemStocks']`
// were invalidated, so the pantry kept the old date until it mounted again.
describe('useUpdateItem refreshes the last purchase date (local mode)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
    mockUseLastPurchaseDatesQuery.mockReturnValue({ data: undefined })
  })

  it('user saving a higher amount sees the last purchase date move without a reload', async () => {
    // Given an item bought long ago
    const item = await createItem(
      { name: 'Beans', tagIds: [], packedQuantity: 1 },
      DEFAULT_LOCATION_ID,
    )
    const bought = new Date('2026-01-01T00:00:00.000Z')
    await addInventoryLog({
      itemId: item.id,
      locationId: DEFAULT_LOCATION_ID,
      delta: 1,
      quantity: 1,
      occurredAt: bought,
      logKey: 'purchase',
    })
    const pantryItems = [
      (await getItem(item.id, DEFAULT_LOCATION_ID)) as PantryItem,
    ]

    const { result } = renderHook(
      () => ({
        update: useUpdateItem(),
        sort: useItemSortData(pantryItems),
      }),
      { wrapper: createWrapper() },
    )
    await waitFor(() =>
      expect(result.current.sort.purchaseDates?.get(item.id)?.getTime()).toBe(
        bought.getTime(),
      ),
    )

    // When the user counts the stock and saves a higher amount
    await result.current.update.mutateAsync({
      id: item.id,
      updates: { packedQuantity: 4 },
    })

    // Then the cached date moves to the stock count, on its own
    await waitFor(() =>
      expect(
        result.current.sort.purchaseDates?.get(item.id)?.getTime(),
      ).toBeGreaterThan(bought.getTime()),
    )
  })
})

// Every query family the cascade changes must re-resolve after a removal from
// the active location. Asserted through the REAL consumer hooks sharing one
// QueryClient with the mutation — not by spying on invalidateQueries, which
// would only prove the call was made, not that anything re-read.
describe('useRemoveItemFromLocation invalidates every affected query family', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.cartItems.clear()
    await db.shoppingCarts.clear()
    await db.locations.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
    // useItemSortData's cloud branch is skipped in local mode but still calls
    // the Apollo hook; give it a shape it can destructure.
    mockUseLastPurchaseDatesQuery.mockReturnValue({ data: undefined })
  })

  it('stock, cart, sort and count reads all re-resolve after a removal', async () => {
    // Given an item stocked in the active location, with a purchase log and a
    // cart entry — one live reader cached per affected key family
    const item = await createItem(
      { name: 'Beans', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    await addInventoryLog({
      itemId: item.id,
      locationId: DEFAULT_LOCATION_ID,
      delta: 2,
      quantity: 2,
      occurredAt: new Date(),
    })
    const cartId = cartIdFor(DEFAULT_LOCATION_ID, null)
    await db.shoppingCarts.put({ id: cartId })
    await addToCart(cartId, item.id, 1)
    const pantryItems = [
      (await getItem(item.id, DEFAULT_LOCATION_ID)) as PantryItem,
    ]

    const { result } = renderHook(
      () => ({
        stocks: useItemStocks(item.id), // ['itemStocks', …]
        cartItems: useCartItems(cartId), // ['cart', …]
        sort: useItemSortData(pantryItems), // ['sort', …]
        logCount: useInventoryLogCountByItem(item.id), // ['inventoryLogs', …]
        cartCount: useCartItemCountByItem(item.id), // ['cartItems', …]
        remove: useRemoveItemFromLocation(),
      }),
      { wrapper: createWrapper() },
    )

    await waitFor(() => {
      expect(result.current.stocks.data).toHaveLength(1)
      expect(result.current.cartItems.data).toHaveLength(1)
      expect(result.current.sort.purchaseDates?.get(item.id)).toBeInstanceOf(
        Date,
      )
      expect(result.current.logCount.data).toBe(1)
      expect(result.current.cartCount.data).toBe(1)
    })

    // When the item is removed from the active location
    await result.current.remove.mutateAsync({ itemId: item.id })

    // Then every cached reader re-resolves on its own
    await waitFor(() => {
      expect(result.current.stocks.data).toEqual([])
      expect(result.current.cartItems.data).toEqual([])
      expect(result.current.sort.purchaseDates?.get(item.id)).toBeNull()
      expect(result.current.logCount.data).toBe(0)
      expect(result.current.cartCount.data).toBe(0)
    })
  })

  // The remove confirmation names ONE location, so the counts it shows must be
  // scoped to it — an item-global count would tell the user more is being
  // deleted than actually is.
  it('the count hooks report per-location totals and re-resolve after that location is removed', async () => {
    // Given an item stocked in two locations, each with its own log and cart
    // entry
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      { name: 'Beans', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    await addItemToLocation(item.id, cabin.id)
    for (const locationId of [DEFAULT_LOCATION_ID, cabin.id]) {
      await addInventoryLog({
        itemId: item.id,
        locationId,
        delta: 1,
        quantity: 1,
        occurredAt: new Date(),
      })
      const cartId = cartIdFor(locationId, null)
      await db.shoppingCarts.put({ id: cartId })
      await addToCart(cartId, item.id, 1)
    }

    const { result } = renderHook(
      () => ({
        hereLogs: useInventoryLogCountByItem(item.id, DEFAULT_LOCATION_ID),
        hereCart: useCartItemCountByItem(item.id, DEFAULT_LOCATION_ID),
        cabinLogs: useInventoryLogCountByItem(item.id, cabin.id),
        cabinCart: useCartItemCountByItem(item.id, cabin.id),
        remove: useRemoveItemFromLocation(),
      }),
      { wrapper: createWrapper() },
    )

    // Then each location reports only its own rows
    await waitFor(() => {
      expect(result.current.hereLogs.data).toBe(1)
      expect(result.current.hereCart.data).toBe(1)
      expect(result.current.cabinLogs.data).toBe(1)
      expect(result.current.cabinCart.data).toBe(1)
    })

    // When the cabin's stock is removed
    await result.current.remove.mutateAsync({
      itemId: item.id,
      locationId: cabin.id,
    })

    // Then the cabin's counts drop to zero and the default location's are
    // untouched
    await waitFor(() => {
      expect(result.current.cabinLogs.data).toBe(0)
      expect(result.current.cabinCart.data).toBe(0)
    })
    expect(result.current.hereLogs.data).toBe(1)
    expect(result.current.hereCart.data).toBe(1)
  })
})

// Cloud mode has no locations and no ItemStock backend (deferred in PR D), so
// both location mutations are Dexie-only. Firing them in cloud mode would write
// to (or, for remove, irreversibly destroy) local rows the cloud UI never
// reads — a silent false success. They refuse loudly instead. Task 2 still owns
// the component-level guard that keeps the controls off screen in cloud mode;
// this is the safety net underneath it.
// Both location mutations are dual-mode since PR 2 Task 8. What matters at this
// level is that the cloud branch goes to the SERVER and does not touch Dexie —
// the end-to-end behaviour against the real documents is
// `useItemLocationMutations.cloud.test.tsx`.
describe('location mutations go to the cloud in cloud mode', () => {
  const CLOUD_LOCATION = 'clw3loc0a0000s9f8h7g6d5e4'

  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.inventoryLogs.clear()
    await db.locations.clear()
    localStorage.removeItem(activeLocationStorageKey('local'))
    mockCloudAddToLocation.mockResolvedValue({
      data: { addItemToLocation: {} },
    })
    mockCloudRemoveFromLocation.mockResolvedValue({
      data: { removeItemFromLocation: true },
    })
  })

  it('useRemoveItemFromLocation sends the cloud mutation and deletes no local row', async () => {
    // Given an item stocked in local Dexie, and the app in cloud mode
    const item = await createItem({ name: 'Milk', tagIds: [] })
    localStorage.setItem('data-mode', 'cloud')

    const { result } = renderHook(() => useRemoveItemFromLocation(), {
      wrapper: createWrapper(),
    })

    // When the item is un-stocked from a named cloud location — an explicit id,
    // as the Stock-tab pager passes; no ActiveLocationProvider is mounted here,
    // so the active-location default is left to the .cloud test file
    await result.current.mutateAsync({
      itemId: item.id,
      locationId: CLOUD_LOCATION,
    })

    // Then the request went to the server with that location, and the untouched
    // local row proves Dexie was not the target
    // The VARIABLES are what this assertion is about. Since 2026-11-18 the
    // call carries nothing else: the lists are read again afterwards by
    // `refetchAfterWrite` (see `stockListRefetches`), not by the mutation.
    expect(mockCloudRemoveFromLocation).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { itemId: item.id, locationId: CLOUD_LOCATION },
      }),
    )
    expect(await getItemStock(item.id, DEFAULT_LOCATION_ID)).toBeDefined()
  })

  it('useAddItemToLocation sends the cloud mutation and writes no local row', async () => {
    // Given a global item with no stock anywhere, and the app in cloud mode
    const item = await createItem({ name: 'Flour', tagIds: [] })
    await db.itemStocks.clear()
    localStorage.setItem('data-mode', 'cloud')

    const { result } = renderHook(() => useAddItemToLocation(), {
      wrapper: createWrapper(),
    })

    // When it is stocked in a named cloud location
    await result.current.mutateAsync({
      itemId: item.id,
      locationId: CLOUD_LOCATION,
    })

    // Then the server was asked, and Dexie still holds nothing
    expect(mockCloudAddToLocation).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { itemId: item.id, locationId: CLOUD_LOCATION },
      }),
    )
    expect(await db.itemStocks.toArray()).toHaveLength(0)
  })
})

// A unit switch writes the Item, every location's ItemStock and every affected
// recipe in ONE transaction — so every family it touched has to be invalidated
// in one pass. A missed invalidation shows up as a stale screen after a
// SUCCESSFUL save, never as an error, so it is asserted through the REAL
// consumer hooks sharing one QueryClient with the mutation rather than by
// spying on invalidateQueries (which would only prove the call was made).
describe('useApplyUnitSwitch invalidates every affected query family', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.locations.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
  })

  it('the item, both location stock rows and the recipe all re-resolve after a unit switch', async () => {
    // Given an item tracked in grams (500 g per pack), stocked in the active
    // location and a cabin, used by one recipe — one live reader cached per
    // affected key family
    const cabin = await createLocation('Cabin')
    const item = await createItem(
      {
        name: 'Flour',
        tagIds: [],
        packageUnit: 'pack',
        measurementUnit: 'g',
        amountPerPackage: 500,
        targetUnit: 'measurement',
        consumeAmount: 100,
        targetQuantity: 1000,
        refillThreshold: 200,
        unpackedQuantity: 250,
      },
      DEFAULT_LOCATION_ID,
    )
    await upsertItemStock(item.id, cabin.id, {
      targetQuantity: 2000,
      refillThreshold: 500,
      unpackedQuantity: 100,
    })
    const recipe = await createRecipe({
      name: 'Bread',
      items: [{ itemId: item.id, defaultAmount: 500 }],
    })

    const { result } = renderHook(
      () => ({
        item: useItem(item.id), // ['items', id, …]
        stocks: useItemStocks(item.id), // ['itemStocks', …]
        recipes: useRecipes(), // ['recipes']
        apply: useApplyUnitSwitch(),
      }),
      { wrapper: createWrapper() },
    )

    await waitFor(() => {
      expect(result.current.item.data?.targetUnit).toBe('measurement')
      expect(result.current.stocks.data).toHaveLength(2)
      expect(result.current.recipes.data?.[0]?.items[0]?.defaultAmount).toBe(
        500,
      )
    })

    // When the switch to packages is committed
    await result.current.apply.mutateAsync({
      itemId: item.id,
      updates: { targetUnit: 'package', consumeAmount: 1 },
      stockConversions: [
        {
          locationId: DEFAULT_LOCATION_ID,
          quantities: {
            unpackedQuantity: 0.5,
            targetQuantity: 2,
            refillThreshold: 0.4,
          },
        },
        {
          locationId: cabin.id,
          quantities: {
            unpackedQuantity: 0.2,
            targetQuantity: 4,
            refillThreshold: 1,
          },
        },
      ],
      recipeUpdates: [
        {
          recipeId: recipe.id,
          items: [{ itemId: item.id, defaultAmount: 1 }],
        },
      ],
    })

    // Then every cached reader re-resolves on its own — the screen is not stale
    await waitFor(() => {
      // the Item's configuration, joined with the active location's new numbers
      expect(result.current.item.data?.targetUnit).toBe('package')
      expect(result.current.item.data?.targetQuantity).toBe(2)
      // the OTHER location's raw stock row, which only ['itemStocks'] covers
      expect(
        result.current.stocks.data?.find((s) => s.locationId === cabin.id)
          ?.targetQuantity,
      ).toBe(4)
      // the recipe amount, which only ['recipes'] covers
      expect(result.current.recipes.data?.[0]?.items[0]?.defaultAmount).toBe(1)
    })
  })
})

// Catalog names (plan task W.4). The local writer applies the same rule as
// the server: `names` wins over `name`. So a stored map that came in with a
// spread of the row would make a TW name edit write the EN mirror, or lose
// the edit. The hook drops every map from `updates`; only `newNames` sends one.
describe('useUpdateItem and the catalog name maps (local mode)', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
  })

  it('user in TW can rename 牛奶 to 鮮奶 on an item with both names, from a spread of the stored row', async () => {
    // Given an item with { en: 'Milk', tw: '牛奶' } and the unit { en: 'bottle', tw: '瓶' }
    const milk = await createItem(
      {
        name: '牛奶',
        names: { en: 'Milk', tw: '牛奶' },
        packageUnit: '瓶',
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        tagIds: [],
      },
      DEFAULT_LOCATION_ID,
    )
    const { result } = renderHook(() => useUpdateItem(), {
      wrapper: createWrapper(),
    })

    // When the save is built from the stored row with a new TW name
    await result.current.mutateAsync({
      id: milk.id,
      updates: { ...milk, name: '鮮奶', packageUnit: '瓶' },
    })

    // Then the TW name is the new mirror and the EN name stays
    const stored = await getItem(milk.id)
    expect(stored?.name).toBe('鮮奶')
    expect(stored?.names).toEqual({ en: 'Milk', tw: '鮮奶' })
    expect(stored?.packageUnit).toBe('瓶')
    expect(stored?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
  })

  it('user can save a new names map passed in `newNames`', async () => {
    const milk = await createItem(
      { name: 'Milk', tagIds: [] },
      DEFAULT_LOCATION_ID,
    )
    const { result } = renderHook(() => useUpdateItem(), {
      wrapper: createWrapper(),
    })

    await result.current.mutateAsync({
      id: milk.id,
      updates: {},
      newNames: { names: { en: 'Milk', tw: '牛奶' } },
    })

    const stored = await getItem(milk.id)
    expect(stored?.names).toEqual({ en: 'Milk', tw: '牛奶' })
  })
})

// Bulk edit (plan task B.2): ONE Dexie transaction, then every family it
// touched is read again before `mutateAsync` resolves. Asserted through the
// real reader hooks sharing one QueryClient, as for the unit switch above.
describe('useBulkUpdateItems (local mode)', () => {
  beforeEach(async () => {
    // `useItem` calls the (skipped) cloud read in every mode
    mockUseGetItemQuery.mockReturnValue({ data: undefined, loading: false })
    await db.items.clear()
    await db.itemStocks.clear()
    await db.recipes.clear()
    await db.locations.clear()
    localStorage.removeItem('data-mode')
    localStorage.removeItem(activeLocationStorageKey('local'))
  })

  it('user saving a bulk edit sees every picked item change once the call resolves', async () => {
    // Given two items stocked at the active location, read by live hooks
    const rice = await createItem(
      { name: 'Rice', tagIds: [], targetQuantity: 3, refillThreshold: 1 },
      DEFAULT_LOCATION_ID,
    )
    const salt = await createItem(
      { name: 'Salt', tagIds: [], targetQuantity: 2, refillThreshold: 0 },
      DEFAULT_LOCATION_ID,
    )
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { result } = renderHook(
      () => ({
        rice: useItem(rice.id),
        salt: useItem(salt.id),
        bulk: useBulkUpdateItems(),
      }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        ),
      },
    )
    await waitFor(() => {
      expect(result.current.rice.data?.targetQuantity).toBe(3)
      expect(result.current.salt.data?.targetQuantity).toBe(2)
    })

    // When one Target is set for both, with no location named
    await result.current.bulk.mutateAsync({
      itemIds: [rice.id, salt.id],
      stock: { targetQuantity: 5 },
    })

    // Then no read is still running when the call resolves: the screens
    // read again BEFORE it resolved (the dialog ends Select mode then)
    expect(queryClient.isFetching()).toBe(0)
    // And both readers show the new Target, at the ACTIVE location
    await waitFor(() => {
      expect(result.current.rice.data?.targetQuantity).toBe(5)
      expect(result.current.salt.data?.targetQuantity).toBe(5)
    })
    expect(
      (await getItemStock(rice.id, DEFAULT_LOCATION_ID))?.targetQuantity,
    ).toBe(5)
  })

  it('user saving a bulk edit with no location named writes at the ACTIVE location, not the default one', async () => {
    // Given an item stocked at the default location AND at the Cabin, and
    // the Cabin active (review: a hard-coded DEFAULT_LOCATION_ID must fail)
    const rice = await createItem(
      { name: 'Rice', tagIds: [], targetQuantity: 3, refillThreshold: 1 },
      DEFAULT_LOCATION_ID,
    )
    const cabin = await createLocation('Cabin')
    await upsertItemStock(rice.id, cabin.id, { targetQuantity: 4 })
    localStorage.setItem(activeLocationStorageKey('local'), cabin.id)
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { result } = renderHook(() => useBulkUpdateItems(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <ActiveLocationProvider>{children}</ActiveLocationProvider>
        </QueryClientProvider>
      ),
    })

    // When a Target is saved with no location named
    await waitFor(async () => {
      await result.current.mutateAsync({
        itemIds: [rice.id],
        stock: { targetQuantity: 9 },
      })
      // Then the Cabin row changed, and the default row did not
      expect((await getItemStock(rice.id, cabin.id))?.targetQuantity).toBe(9)
    })
    expect(
      (await getItemStock(rice.id, DEFAULT_LOCATION_ID))?.targetQuantity,
    ).toBe(3)
  })

  it('a refused bulk edit rejects and writes nothing', async () => {
    // Given an item that is NOT stocked at the active location
    const rice = await createItem(
      { name: 'Rice', tagIds: [], targetQuantity: 3, refillThreshold: 1 },
      DEFAULT_LOCATION_ID,
    )
    const elsewhere = await createLocation('Cabin')
    const salt = await createItem(
      { name: 'Salt', tagIds: [], targetQuantity: 2, refillThreshold: 0 },
      elsewhere.id,
    )
    const { result } = renderHook(() => useBulkUpdateItems(), {
      wrapper: createWrapper(),
    })

    // When both get a Target here
    await expect(
      result.current.mutateAsync({
        itemIds: [rice.id, salt.id],
        stock: { targetQuantity: 5 },
      }),
    ).rejects.toThrow('Not stocked at this location')

    // Then Rice kept its Target
    expect(
      (await getItemStock(rice.id, DEFAULT_LOCATION_ID))?.targetQuantity,
    ).toBe(3)
  })
})
