import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { useApolloClient } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as operations from '@/db/operations'
import {
  CartItemsDocument,
  type CheckoutMutationVariables,
} from '@/generated/graphql'
import { elementAt } from '@/test/narrow'
import {
  isCartChangedError,
  useAbandonCart,
  useAddToCart,
  useCheckout,
  useLastPurchasedByVendor,
  useRemoveFromCart,
  useUpdateCartItem,
  useVendorCart,
} from './useShoppingCart'

vi.mock('@/db/operations', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...original,
    checkout: vi.fn().mockResolvedValue(undefined),
    getCart: vi.fn().mockResolvedValue({ id: 'cart-1' }),
    getCartItems: vi.fn().mockResolvedValue([]),
    addToCart: vi.fn().mockResolvedValue(undefined),
    updateCartItem: vi.fn().mockResolvedValue(undefined),
    removeFromCart: vi.fn().mockResolvedValue(undefined),
    abandonCart: vi.fn().mockResolvedValue(undefined),
  }
})

// The `items` argument cloud `checkout` requires since households H3b task
// B.5: the cart rows the screen showed as being bought, each with the amount
// it showed. The server compares them with the cart and refuses with
// `CART_CHANGED` when they differ. Two rows, so a hook that sent only the
// first, or reshaped them, is visible.
const CHECKOUT_ITEMS = [
  { cartItemId: 'ci-1', quantity: 2 },
  { cartItemId: 'ci-2', quantity: 0.5 },
]

// The option object Apollo hands a generated mutate function, with the real
// generated variables type. This is the file issue #340 was filed for: three
// `useCheckout` calls here omitted the required `items` argument and the whole
// gate stayed green, because nothing type-checked the file AND this mock
// ignored its arguments. Both halves are now closed — `tsconfig.test.json`
// checks the file, and `variables` below is the schema's own shape, so an
// assertion naming a field `CheckoutMutationVariables` does not declare fails
// to compile.
type MutateCall<V> = {
  variables: V
  // Apollo's own type is `InternalRefetchQueriesInclude`: a mixed list of
  // operation-name strings and `{ query, variables }` objects. The assertions
  // below narrow each entry with their own type predicate, so the list is left
  // as `unknown[]` rather than restating Apollo's union.
  refetchQueries?: unknown[]
}

const mockCloudCheckout = vi
  .fn<(options: MutateCall<CheckoutMutationVariables>) => Promise<unknown>>()
  .mockResolvedValue({
    data: { checkout: { id: 'cart-1', status: 'completed' } },
  })
const mockAbandonCartFn = vi
  .fn()
  .mockResolvedValue({ data: { abandonCart: { id: 'cart-1' } } })
const mockUseVendorCartQuery = vi.fn()
const mockUseAllCartsQuery = vi.fn().mockReturnValue({
  data: undefined,
  loading: false,
  error: undefined,
})
const mockAddToCartFn = vi
  .fn()
  .mockResolvedValue({ data: { addToCart: { id: 'ci-1' } } })
const mockRemoveFromCartFn = vi
  .fn()
  .mockResolvedValue({ data: { removeFromCart: true } })
const mockUpdateCartItemFn = vi
  .fn()
  .mockResolvedValue({ data: { updateCartItem: { id: 'ci-1' } } })

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    // `useVendorCart` gates its cloud read on `useCloudLocationKnown`, which
    // reads this. This per-file factory REPLACES the one in `src/test/setup.ts`
    // rather than layering on it, so the real Apollo hook would run and demand
    // a provider. It reports NO locations, so `activeLocationId` — the
    // `'local'` sentinel here — is never "known" and the cloud read stays
    // skipped; the tests below set `data` on the query stub directly.
    useGetLocationsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useAllCartsQuery: () => mockUseAllCartsQuery(),
    useVendorCartQuery: () => mockUseVendorCartQuery(),
    useCartItemsQuery: () => ({
      data: undefined,
      loading: false,
      error: undefined,
    }),
    useAddToCartMutation: () => [mockAddToCartFn, { loading: false }],
    useUpdateCartItemMutation: () => [mockUpdateCartItemFn, { loading: false }],
    useRemoveFromCartMutation: () => [mockRemoveFromCartFn, { loading: false }],
    useCheckoutMutation: () => [mockCloudCheckout, {}],
    useAbandonCartMutation: () => [mockAbandonCartFn, { loading: false }],
  }
})

function createWrapper(queryClient?: QueryClient) {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children)
}

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

// ─── useVendorCart ────────────────────────────────────────────────────────────

// The LOCATION behaviour of these hooks is proved in
// `useShoppingCart.cloud.test.tsx`, which drives the real generated hooks
// through `MockedProvider` with TWO locations. This file stubs the generated
// hooks, so it can only pin the shapes each branch produces — never which
// location a request named.
describe('useVendorCart (cloud mode)', () => {
  it('deserializes lastPurchasedAt to Date in cloud mode', async () => {
    // Given the wire format the server sends: ISO 8601, produced by the `Cart`
    // type resolver in apps/server/src/resolvers/cart.resolver.ts
    localStorage.setItem('data-mode', 'cloud')
    mockUseVendorCartQuery.mockReturnValue({
      data: {
        vendorCart: {
          id: 'local:vendor-1',
          lastPurchasedAt: '2026-01-15T10:00:00.000Z',
        },
      },
      loading: false,
      error: undefined,
    })

    const { result } = renderHook(() => useVendorCart('vendor-1'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(result.current.data).toBeDefined())
    const cart = result.current.data as { lastPurchasedAt: unknown } | undefined
    expect(cart?.lastPurchasedAt).toBeInstanceOf(Date)
    expect((cart?.lastPurchasedAt as Date).getTime()).toBe(
      new Date('2026-01-15T10:00:00.000Z').getTime(),
    )
  })

  it('deserializes a legacy epoch-millis lastPurchasedAt to Date in cloud mode', async () => {
    // Given the wire format the server sent while `Cart.lastPurchasedAt` had no
    // type resolver: epoch millis as a digit-string. The client must not be the
    // thing that breaks if that regresses again — a plain `new Date()` on this
    // yields an Invalid Date whose NaN getTime() kills the sort silently.
    localStorage.setItem('data-mode', 'cloud')
    mockUseVendorCartQuery.mockReturnValue({
      data: {
        vendorCart: { id: 'local:vendor-1', lastPurchasedAt: '1787827334343' },
      },
      loading: false,
      error: undefined,
    })

    const { result } = renderHook(() => useVendorCart('vendor-1'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(result.current.data).toBeDefined())
    const cart = result.current.data as { lastPurchasedAt: unknown } | undefined
    expect(cart?.lastPurchasedAt).toBeInstanceOf(Date)
    expect((cart?.lastPurchasedAt as Date).getTime()).toBe(1787827334343)
  })
})

// ─── useLastPurchasedByVendor ─────────────────────────────────────────────────

describe('useLastPurchasedByVendor (cloud mode)', () => {
  it('user can sort by last purchased in cloud mode — the map is keyed by the parsed vendor id', async () => {
    // Given cloud carts with COMPOSITE ids (`${locationId}:${vendorId}`) since
    // PR 3b re-keyed `Cart.id`, in both lastPurchasedAt wire formats: ISO 8601
    // (what the server's `Cart` type resolver sends) and the epoch-millis
    // digit-string it sent while that resolver was missing — backups from that
    // window still carry the latter.
    //
    // No `active-location-id:cloud` slot is set here and no provider is
    // mounted, so `useActiveLocation()` returns the `'local'` sentinel — which
    // is why every id below is prefixed `local:`. The two-location proof is in
    // `useShoppingCart.cloud.test.tsx`.
    localStorage.setItem('data-mode', 'cloud')
    const vendor3Millis = new Date('2026-03-03T00:00:00.000Z').getTime()
    mockUseAllCartsQuery.mockReturnValue({
      data: {
        allCarts: [
          {
            id: 'local:no-vendor',
            lastPurchasedAt: '2026-02-02T00:00:00.000Z',
          },
          { id: 'local:vendor-1', lastPurchasedAt: '2026-01-15T10:00:00.000Z' },
          { id: 'local:vendor-2', lastPurchasedAt: null },
          { id: 'local:vendor-3', lastPurchasedAt: String(vendor3Millis) },
        ],
      },
      loading: false,
      error: undefined,
    })

    // When the hook runs in cloud mode
    const { result } = renderHook(() => useLastPurchasedByVendor(), {
      wrapper: createWrapper(),
    })

    // Then each vendor id maps to its cart's lastPurchasedAt as a Date
    await waitFor(() => expect(result.current.data?.size).toBe(4))
    const map = result.current.data as Map<string | null, Date | null>
    expect(map.get('vendor-1')).toBeInstanceOf(Date)
    expect((map.get('vendor-1') as Date).getTime()).toBe(
      new Date('2026-01-15T10:00:00.000Z').getTime(),
    )
    // And the no-vendor cart is keyed by `null`, not by the string 'no-vendor'
    expect(map.has('no-vendor')).toBe(false)
    expect((map.get(null) as Date).getTime()).toBe(
      new Date('2026-02-02T00:00:00.000Z').getTime(),
    )
    // And a never-purchased cart maps to null
    expect(map.get('vendor-2')).toBeNull()
    // And an epoch-millis cart is a real Date, not an Invalid Date — the sort
    // comparator does `getTime()` on these, and NaN makes `sort` a no-op
    expect(map.get('vendor-3')).toBeInstanceOf(Date)
    expect((map.get('vendor-3') as Date).getTime()).toBe(vendor3Millis)
  })
})

describe('useCheckout (cloud mode)', () => {
  it('user can checkout — refetches items so packedQuantity updates on screen', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When checkout is called
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync({
        cartId: 'cart-123',
        items: CHECKOUT_ITEMS,
      })
    })

    // Then the computed per-item totals reach the server. Asserting the
    // `items` VALUE, not just that the mutation fired: the hook dropping the
    // argument leaves every refetchQueries assertion below green.
    expect(mockCloudCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({
          cartId: 'cart-123',
          items: CHECKOUT_ITEMS,
        }),
      }),
    )

    // And the Apollo mutation must be called with GetItemsDocument in refetchQueries
    // so that item packedQuantity values are refreshed after checkout
    expect(mockCloudCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        refetchQueries: expect.arrayContaining([
          expect.objectContaining({
            query: expect.objectContaining({ kind: 'Document' }),
          }),
        ]),
      }),
    )

    // More specifically: GetItemsDocument must be included (not just Cart-related docs)
    const callArgs = elementAt(mockCloudCheckout.mock.calls)[0]
    const queriedDocs = (callArgs.refetchQueries ?? [])
      .filter(
        (
          rq,
        ): rq is {
          query: { definitions: Array<{ name?: { value: string } }> }
        } => typeof rq === 'object' && rq !== null && 'query' in rq,
      )
      .map((rq) => rq.query.definitions[0]?.name?.value)
    expect(queriedDocs).toContain('GetItems')
  })

  it('user can clear the cart note at checkout — the note time goes as ISO text and the notes are read again', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(),
    })

    // When checkout asks to clear the note the dialog showed
    await act(async () => {
      await result.current.mutateAsync({
        cartId: 'cart-123',
        items: CHECKOUT_ITEMS,
        clearNoteUpdatedAt: new Date('2026-12-09T10:00:00.000Z'),
      })
    })

    // Then the server gets the note time, and LocationNotes is read again
    const callArgs = elementAt(mockCloudCheckout.mock.calls)[0]
    expect(callArgs.variables).toEqual(
      expect.objectContaining({
        clearNoteUpdatedAt: '2026-12-09T10:00:00.000Z',
      }),
    )
    expect(callArgs.refetchQueries).toContain('LocationNotes')
  })

  it('a checkout that keeps the note sends no clear', async () => {
    localStorage.setItem('data-mode', 'cloud')
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync({
        cartId: 'cart-123',
        items: CHECKOUT_ITEMS,
      })
    })

    const callArgs = elementAt(mockCloudCheckout.mock.calls)[0]
    expect(Object.keys(callArgs.variables ?? {})).not.toContain(
      'clearNoteUpdatedAt',
    )
  })
})

// ─── useCheckout — lastPurchase invalidation ──────────────────────────────────

describe('useCheckout (local mode) — refetches lastPurchase for inactive queries', () => {
  it('user can checkout — inactive lastPurchase queries are background-refetched so pantry badge shows fresh data immediately on next view', async () => {
    // Given local mode and a QueryClient with production staleTime
    localStorage.setItem('data-mode', 'local')
    const stalePurchaseDate = new Date('2026-01-01T00:00:00.000Z') // old purchase date
    const freshPurchaseDate = new Date('2026-04-07T10:00:00.000Z') // today (post-checkout)

    const lastPurchaseFn = vi.fn().mockResolvedValue(freshPurchaseDate)

    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          staleTime: 1000 * 60 * 5, // same as production main.tsx
        },
      },
    })

    // Prime the cache with the stale (pre-checkout) data.
    // prefetchQuery also registers the queryFn on the cache entry, which is required
    // for background-refetch (invalidateQueries with refetchType: 'all') to work.
    // This simulates an ItemCard that was visited on the pantry page before the user
    // navigated to the shopping page (observer unsubscribed, data still in cache).
    await queryClient.prefetchQuery({
      queryKey: ['items', 'item-1', 'lastPurchase'],
      queryFn: lastPurchaseFn,
    })

    // Reset: the prefetch above counts as 1 call; we only care about post-checkout calls
    lastPurchaseFn.mockClear()

    // Sanity: data is cached and NOT invalidated (within staleTime window)
    expect(
      queryClient.getQueryData(['items', 'item-1', 'lastPurchase']),
    ).toEqual(freshPurchaseDate)
    // Force the cache to show the stale date so we can detect the refetch
    queryClient.setQueryData(
      ['items', 'item-1', 'lastPurchase'],
      stalePurchaseDate,
    )

    // When the checkout mutation fires (user is on shopping page; pantry is unmounted — no active observers)
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(queryClient),
    })

    await act(async () => {
      // `items` is required by `CheckoutArgs`. The local branch reads only
      // each row's place — local `checkout` (src/db/operations.ts) computes
      // the numbers itself from the stock rows.
      await result.current.mutateAsync({
        cartId: 'cart-1',
        items: CHECKOUT_ITEMS,
      })
    })

    // Then: the lastPurchase queryFn must have been called (background refetch fired).
    // Without refetchType: 'all', invalidateQueries only marks active queries stale
    // and skips inactive ones — the stale date stays in cache until the user opens pantry,
    // causing a visible flash of old expiration data on the badge.
    await waitFor(() => expect(lastPurchaseFn).toHaveBeenCalled())

    // And the cached value must be the fresh post-checkout date (not the stale one)
    expect(
      queryClient.getQueryData(['items', 'item-1', 'lastPurchase']),
    ).toEqual(freshPurchaseDate)
  })
})

describe('useAddToCart (cloud mode)', () => {
  // A client whose `query` and `refetchQueries` the test can read. The stub in
  // `src/test/setup.ts` returns a NEW object on every call.
  function stableClient() {
    const client = {
      cache: { evict: vi.fn(), gc: vi.fn() },
      query: vi.fn().mockResolvedValue({ data: {} }),
      refetchQueries: vi.fn(() =>
        Object.assign(Promise.resolve([]), { queries: [], results: [] }),
      ),
    }
    vi.mocked(useApolloClient).mockReturnValue(
      client as unknown as ReturnType<typeof useApolloClient>,
    )
    return client
  }

  it('user can add to cart — the cart rows, AllCartItems and AllCarts are read again before it resolves, the last two as documents so they are read even when unmounted', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')
    const client = stableClient()

    // When useAddToCart fires the mutation
    const { result } = renderHook(() => useAddToCart(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync({
        cartId: 'c-1',
        itemId: 'i-1',
        quantity: 1,
      })
    })

    // Then the add was sent once, with no refetchQueries of its own (a failed
    // read must not reject a saved add)
    expect(mockAddToCartFn).toHaveBeenCalledTimes(1)
    const callArgs = elementAt(mockAddToCartFn.mock.calls)[0]
    expect(callArgs?.refetchQueries).toBeUndefined()

    // And, before the call resolved, the mounted cart rows were read again by
    // name, and AllCartItems and AllCarts by document (`client.query`), which
    // runs even when the shopping index is not mounted
    expect(client.refetchQueries).toHaveBeenCalledWith({
      include: ['CartItems'],
    })
    const docNames = client.query.mock.calls.map(
      (call) =>
        (
          call as unknown as [
            { query: { definitions: Array<{ name?: { value: string } }> } },
          ]
        )[0].query.definitions[0]?.name?.value,
    )
    expect(docNames).toEqual(['AllCartItems', 'AllCarts'])
  })
})

describe('useRemoveFromCart (cloud mode)', () => {
  it('user can remove from cart — refetches AllCartItems and AllCarts as DocumentNodes so stale shopping index cache is always refreshed even when unmounted', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When useRemoveFromCart fires the mutation
    const { result } = renderHook(() => useRemoveFromCart(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync('ci-1')
    })

    // Then the mutation call must include AllCartItems and AllCarts as DocumentNodes
    expect(mockRemoveFromCartFn).toHaveBeenCalled()
    const callArgs = elementAt(mockRemoveFromCartFn.mock.calls)[0]
    const refetchQueries: unknown[] = callArgs?.refetchQueries ?? []
    const docNames = refetchQueries
      .filter(
        (
          rq,
        ): rq is {
          query: { definitions: Array<{ name?: { value: string } }> }
        } => typeof rq === 'object' && rq !== null && 'query' in rq,
      )
      .map((rq) => rq.query.definitions[0]?.name?.value)
    expect(docNames).toContain('AllCartItems')
    expect(docNames).toContain('AllCarts')
  })
})

describe('useUpdateCartItem (cloud mode)', () => {
  it('user can update cart item — refetches AllCartItems and AllCarts as DocumentNodes so stale shopping index cache is always refreshed even when unmounted', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When useUpdateCartItem fires the mutation
    const { result } = renderHook(() => useUpdateCartItem(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync({ cartItemId: 'ci-1', quantity: 2 })
    })

    // Then the mutation call must include AllCartItems and AllCarts as DocumentNodes
    expect(mockUpdateCartItemFn).toHaveBeenCalled()
    const callArgs = elementAt(mockUpdateCartItemFn.mock.calls)[0]
    const refetchQueries: unknown[] = callArgs?.refetchQueries ?? []
    const docNames = refetchQueries
      .filter(
        (
          rq,
        ): rq is {
          query: { definitions: Array<{ name?: { value: string } }> }
        } => typeof rq === 'object' && rq !== null && 'query' in rq,
      )
      .map((rq) => rq.query.definitions[0]?.name?.value)
    expect(docNames).toContain('AllCartItems')
    expect(docNames).toContain('AllCarts')
  })
})

describe('useCheckout (cloud mode) — AllCartItems and AllCarts refetch strategy', () => {
  it('user can checkout — refetches AllCartItems and AllCarts as DocumentNodes so stale shopping index cache is always refreshed even when unmounted', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When checkout is called
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync({
        cartId: 'cart-123',
        items: CHECKOUT_ITEMS,
      })
    })

    // Then the computed per-item totals reach the server
    expect(elementAt(mockCloudCheckout.mock.calls)[0].variables.items).toEqual(
      CHECKOUT_ITEMS,
    )

    // And the mutation call must include AllCartItems and AllCarts as DocumentNodes
    expect(mockCloudCheckout).toHaveBeenCalled()
    const callArgs = elementAt(mockCloudCheckout.mock.calls)[0]
    const refetchQueries: unknown[] = callArgs?.refetchQueries ?? []
    const docNames = refetchQueries
      .filter(
        (
          rq,
        ): rq is {
          query: { definitions: Array<{ name?: { value: string } }> }
        } => typeof rq === 'object' && rq !== null && 'query' in rq,
      )
      .map((rq) => rq.query.definitions[0]?.name?.value)
    expect(docNames).toContain('AllCartItems')
    expect(docNames).toContain('AllCarts')
  })
})

describe('useAbandonCart (cloud mode)', () => {
  it('user can abandon cart — refetches AllCartItems and AllCarts as DocumentNodes so stale shopping index cache is always refreshed even when unmounted', async () => {
    // Given cloud mode
    localStorage.setItem('data-mode', 'cloud')

    // When abandonCart is called
    const { result } = renderHook(() => useAbandonCart(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      await result.current.mutateAsync('cart-123')
    })

    // Then the mutation call must include AllCartItems and AllCarts as DocumentNodes
    expect(mockAbandonCartFn).toHaveBeenCalled()
    const callArgs = elementAt(mockAbandonCartFn.mock.calls)[0]
    const refetchQueries: unknown[] = callArgs?.refetchQueries ?? []
    const docNames = refetchQueries
      .filter(
        (
          rq,
        ): rq is {
          query: { definitions: Array<{ name?: { value: string } }> }
        } => typeof rq === 'object' && rq !== null && 'query' in rq,
      )
      .map((rq) => rq.query.definitions[0]?.name?.value)
    expect(docNames).toContain('AllCartItems')
    expect(docNames).toContain('AllCarts')
  })
})

// ─── useCheckout: CART_CHANGED (households H3b task B.5) ─────────────────────

describe('useCheckout (cloud mode) — the cart changed after the screen loaded', () => {
  function cartChanged(code: string) {
    return new CombinedGraphQLErrors({
      data: null,
      errors: [{ message: 'refused', extensions: { code } }],
    })
  }

  // A client whose `query` the test can read. The stub in `src/test/setup.ts`
  // returns a NEW object on every call, so its `query` cannot be inspected.
  function stableClient() {
    const client = {
      cache: { evict: vi.fn(), gc: vi.fn() },
      query: vi.fn().mockResolvedValue({ data: {} }),
    }
    vi.mocked(useApolloClient).mockReturnValue(
      client as unknown as ReturnType<typeof useApolloClient>,
    )
    return client
  }

  it('user whose cart changed gets the cart reloaded from the server, and the refusal passed on', async () => {
    // Given cloud mode, and a server that refuses with CART_CHANGED
    localStorage.setItem('data-mode', 'cloud')
    const client = stableClient()
    mockCloudCheckout.mockRejectedValueOnce(cartChanged('CART_CHANGED'))
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(),
    })

    // When the page checks out
    let caught: unknown
    await act(async () => {
      try {
        await result.current.mutateAsync({
          cartId: 'loc-1:no-vendor',
          items: CHECKOUT_ITEMS,
        })
      } catch (err) {
        caught = err
      }
    })

    // Then the error reaches the page, still recognisable
    expect(isCartChangedError(caught)).toBe(true)
    // And this cart's rows were read again from the server, into the same
    // cache entry `useCartItems` watches
    expect(client.query).toHaveBeenCalledTimes(1)
    expect(client.query).toHaveBeenCalledWith({
      query: CartItemsDocument,
      variables: { cartId: 'loc-1:no-vendor' },
      fetchPolicy: 'network-only',
    })
  })

  it('any other refusal does not reload the cart', async () => {
    // A negative control: it shows the reload is tied to CART_CHANGED.
    localStorage.setItem('data-mode', 'cloud')
    const client = stableClient()
    mockCloudCheckout.mockRejectedValueOnce(cartChanged('FORBIDDEN'))
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(),
    })

    let caught: unknown
    await act(async () => {
      try {
        await result.current.mutateAsync({
          cartId: 'loc-1:no-vendor',
          items: CHECKOUT_ITEMS,
        })
      } catch (err) {
        caught = err
      }
    })

    expect(isCartChangedError(caught)).toBe(false)
    expect(caught).toBeDefined()
    expect(client.query).not.toHaveBeenCalled()
  })
})

describe('useCheckout (local mode) — the place of each line', () => {
  it("user's checkout on the total view passes each line's place to local checkout", async () => {
    // Given local mode (sub-locations plan PR W2b, Q55)
    localStorage.setItem('data-mode', 'local')
    vi.mocked(operations.checkout).mockClear()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { result } = renderHook(() => useCheckout(), {
      wrapper: createWrapper(queryClient),
    })

    // When one line names a sub-location and one names none
    await act(async () => {
      await result.current.mutateAsync({
        cartId: 'house:no-vendor',
        items: [
          { cartItemId: 'ci-1', quantity: 2, locationId: 'bag' },
          { cartItemId: 'ci-2', quantity: 1 },
        ],
      })
    })

    // Then local checkout gets the place of the first line only
    expect(vi.mocked(operations.checkout)).toHaveBeenCalledWith(
      'house:no-vendor',
      {},
      { placeOf: { 'ci-1': 'bag' } },
    )
  })
})
