import { CombinedGraphQLErrors } from '@apollo/client/errors'
import { useApolloClient } from '@apollo/client/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  abandonCart,
  addToCart,
  checkout,
  getAllCarts,
  getCart,
  getCartItems,
  getCartsOfVendor,
  getLastPurchasedByVendor,
  removeFromCart,
  setCartDescription,
  updateCartItem,
} from '@/db/operations'
import {
  AllCartItemsDocument,
  AllCartsDocument,
  CartItemsDocument,
  GetItemsDocument,
  useAbandonCartMutation,
  useAddToCartMutation,
  useAllCartsQuery,
  useCartItemsQuery,
  useCheckoutMutation,
  useRemoveFromCartMutation,
  useSetCartDescriptionMutation,
  useUpdateCartItemMutation,
  useVendorCartQuery,
} from '@/generated/graphql'
import { descriptionVar } from '@/lib/descriptionInput'
import { deserializeCart } from '@/lib/deserialization'
import { hasGraphQLErrorReason } from '@/lib/graphqlErrorCode'
import { linksVar } from '@/lib/linkInput'
import {
  type CartItem,
  LINK_KIND_INVALID,
  LINK_TITLE_TOO_LONG,
  LINK_URL_INVALID,
  LINKS_TOO_MANY,
  type LinkInputLike,
  type LinkProblemReason,
  LinksInvalidError,
  parseCartId,
  type ShoppingCart,
  TEXT_MAX_LENGTH,
  TextTooLongError,
} from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useCloudLocationKnown } from './useCloudLocationKnown'
import { useDataMode } from './useDataMode'
import { useServerAnswered } from './useServerAnswered'

export function useCartItems(cartId: string | undefined) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['cart', cartId, 'items'],
    queryFn: () => {
      if (!cartId) throw new Error('cartId required')
      return getCartItems(cartId)
    },
    enabled: !!cartId && !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useCartItemsQuery({
    variables: { cartId: cartId ?? '' },
    skip: !isCloud || !cartId,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data?.cartItems as CartItem[] | undefined,
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

export function useAddToCart() {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const localMutation = useMutation({
    mutationFn: ({
      cartId,
      itemId,
      quantity,
    }: {
      cartId: string
      itemId: string
      quantity: number
    }) => addToCart(cartId, itemId, quantity),
    // RETURNED, so TanStack waits for the cart rows to be read again before
    // the caller's `onSuccess` runs and before `mutateAsync` resolves. The cart
    // page keeps a ticked row pending until then, so a fast second tap cannot
    // add a second pack (review of the cart tick, 2026-11-30).
    onSuccess: (_, { cartId }) =>
      queryClient.invalidateQueries({ queryKey: ['cart', cartId, 'items'] }),
  })

  const [cloudAddToCart, { loading: cloudAddToCartLoading }] =
    useAddToCartMutation()

  if (mode === 'cloud') {
    // Send the add, then wait for the cart rows and the two lists of the
    // shopping index to be read again, for the same reason as the local
    // branch. `refetchAfterWrite`, not `awaitRefetchQueries`: a failed READ
    // must not reject an add the server saved (hooks/CLAUDE.md, *Reading
    // again after a cloud write*). The two `{ query }` entries are read even
    // when the shopping index is not mounted.
    const addAndRead = async (vars: {
      cartId: string
      itemId: string
      quantity: number
    }) => {
      const result = await cloudAddToCart({ variables: vars })
      await refetchAfterWrite([
        'CartItems',
        { query: AllCartItemsDocument },
        { query: AllCartsDocument },
      ])
      return result.data?.addToCart
    }
    return {
      mutate: (
        vars: { cartId: string; itemId: string; quantity: number },
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        addAndRead(vars).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: addAndRead,
      isPending: cloudAddToCartLoading || isRefetching,
    }
  }

  return localMutation
}

export function useUpdateCartItem() {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()

  const localMutation = useMutation({
    mutationFn: ({
      cartItemId,
      quantity,
    }: {
      cartItemId: string
      quantity: number
    }) => updateCartItem(cartItemId, quantity),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })

  const [cloudUpdateCartItem, { loading: cloudUpdateCartItemLoading }] =
    useUpdateCartItemMutation()

  if (mode === 'cloud') {
    return {
      mutate: (
        {
          cartItemId,
          quantity,
        }: {
          cartItemId: string
          quantity: number
        },
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudUpdateCartItem({
          variables: { id: cartItemId, quantity },
          refetchQueries: [
            'CartItems',
            { query: AllCartItemsDocument },
            { query: AllCartsDocument },
          ],
        }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: ({
        cartItemId,
        quantity,
      }: {
        cartItemId: string
        quantity: number
      }) =>
        cloudUpdateCartItem({
          variables: { id: cartItemId, quantity },
          refetchQueries: [
            'CartItems',
            { query: AllCartItemsDocument },
            { query: AllCartsDocument },
          ],
        }).then((r) => r.data?.updateCartItem),
      isPending: cloudUpdateCartItemLoading,
    }
  }

  return localMutation
}

export function useRemoveFromCart() {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()

  const localMutation = useMutation({
    mutationFn: removeFromCart,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })

  const [cloudRemoveFromCart, { loading: cloudRemoveFromCartLoading }] =
    useRemoveFromCartMutation()

  if (mode === 'cloud') {
    return {
      mutate: (
        id: string,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudRemoveFromCart({
          variables: { id },
          refetchQueries: [
            'CartItems',
            { query: AllCartItemsDocument },
            { query: AllCartsDocument },
          ],
        }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (id: string) =>
        cloudRemoveFromCart({
          variables: { id },
          refetchQueries: [
            'CartItems',
            { query: AllCartItemsDocument },
            { query: AllCartsDocument },
          ],
        }).then((r) => r.data?.removeFromCart),
      isPending: cloudRemoveFromCartLoading,
    }
  }

  return localMutation
}

/**
 * What `useCheckout` is called with.
 *
 * `items` lists the cart rows the screen showed as being bought
 * (`quantity > 0`), each with the amount it showed. The cloud `checkout`
 * buys exactly those rows, or refuses with `CART_CHANGED` when the shared
 * cart changed after the screen loaded (households H3b task B.5). The server
 * computes every inventory log total itself; the client no longer sends one.
 * See the doc string on `CheckoutItemInput` in
 * apps/server/src/schema/cart.graphql.
 *
 * It is REQUIRED even though the LOCAL branch ignores it. Local mode has one
 * user and reads its own cart inside `checkout` (src/db/operations.ts).
 * Making the field optional would let the one cloud call site drop it, and
 * the server would answer `CART_CHANGED` for every cart with rows being
 * bought; required means `tsc` catches that instead.
 */
interface CheckoutArgs {
  cartId: string
  /**
   * `locationId`: where the line's new stock goes, a place in the cart's
   * location tree (sub-locations plan PR W2b, Q55). Left out: the cart's
   * location. Local mode reads only this field of `items`.
   */
  items: { cartItemId: string; quantity: number; locationId?: string }[]
  note?: string
  logKey?: string
  logParams?: Record<string, unknown>
  /**
   * Clear the cart note (notes design L11): the `updatedAt` of the note the
   * confirm dialog showed. The note goes only when it still has that time.
   * Left out: the note stays (the default).
   */
  clearNoteUpdatedAt?: Date
}

/**
 * The cloud `checkout` variable for `clearNoteUpdatedAt`, and the notes query
 * to read again when it is set (the cart note may be gone).
 */
function clearNoteVars(clearNoteUpdatedAt: Date | undefined) {
  return clearNoteUpdatedAt
    ? { clearNoteUpdatedAt: clearNoteUpdatedAt.toISOString() }
    : {}
}
function clearNoteRefetches(clearNoteUpdatedAt: Date | undefined): string[] {
  return clearNoteUpdatedAt ? ['LocationNotes'] : []
}

/**
 * True when a cloud `checkout` was refused because the cart changed after the
 * screen loaded (server error code `CART_CHANGED`, plan decision P4). Reads
 * `extensions.code`, never the message.
 */
export function isCartChangedError(err: unknown): boolean {
  return (
    CombinedGraphQLErrors.is(err) &&
    err.errors.some((e) => e.extensions?.code === 'CART_CHANGED')
  )
}

export function useCheckout() {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()
  // Always call at top level (Rules of Hooks). Safe in local mode because
  // main.tsx wraps every render with a no-op ApolloProvider.
  const client = useApolloClient()

  const localMutation = useMutation({
    // Local mode has one user, and local `checkout` reads its own cart and
    // stock rows: of `items` it reads only each line's place. Only the cloud
    // branch, where the cart is shared, has to say what it showed.
    mutationFn: ({
      cartId,
      items,
      logKey,
      logParams,
      clearNoteUpdatedAt,
    }: CheckoutArgs) => {
      // The place of each line (sub-locations plan PR W2b); the amounts
      // come from the local cart rows
      const placeOf: Record<string, string> = {}
      for (const row of items) {
        if (row.locationId) placeOf[row.cartItemId] = row.locationId
      }
      return checkout(
        cartId,
        {
          ...(logKey ? { logKey } : {}),
          ...(logParams ? { logParams } : {}),
        },
        {
          ...(clearNoteUpdatedAt ? { clearNoteUpdatedAt } : {}),
          ...(Object.keys(placeOf).length > 0 ? { placeOf } : {}),
        },
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locationNotes'] })
      queryClient.invalidateQueries({ queryKey: ['cart'] })
      queryClient.invalidateQueries({ queryKey: ['items'], refetchType: 'all' })
      queryClient.invalidateQueries({ queryKey: ['sort', 'purchaseDates'] })
    },
  })

  const [cloudCheckout, { loading: cloudCheckoutLoading }] =
    useCheckoutMutation()

  // On `CART_CHANGED` the screen is out of date: a co-member changed or bought
  // the cart. Read this cart's rows again from the server, so the page shows
  // the cart as it is now, then let the error through for the page to show
  // its message. A failed reload must not hide the refusal, so its error is
  // dropped.
  //
  // `network-only` and the same document and variables as `useCartItems`,
  // so the result lands in the cache entry the page is watching.
  async function reloadChangedCart(err: unknown, cartId: string) {
    if (!isCartChangedError(err)) return
    try {
      await client.query({
        query: CartItemsDocument,
        variables: { cartId },
        fetchPolicy: 'network-only',
      })
    } catch {
      // the refusal below is what the user needs to see
    }
  }

  if (mode === 'cloud') {
    return {
      mutate: (
        {
          cartId,
          items,
          note,
          logKey,
          logParams,
          clearNoteUpdatedAt,
        }: CheckoutArgs,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudCheckout({
          variables: {
            cartId,
            // Spread unconditionally, unlike the three optional fields below:
            // `items` is non-null in the schema. An empty list is accepted
            // only while the cart has no rows being bought.
            items,
            ...(note ? { note } : {}),
            ...(logKey ? { logKey } : {}),
            ...(logParams ? { logParams } : {}),
            ...clearNoteVars(clearNoteUpdatedAt),
          },
          refetchQueries: [
            { query: CartItemsDocument, variables: { cartId } },
            { query: GetItemsDocument },
            'VendorCart',
            { query: AllCartsDocument },
            { query: AllCartItemsDocument },
            ...clearNoteRefetches(clearNoteUpdatedAt),
          ],
        }).then(
          async () => {
            client.cache.evict({
              id: 'ROOT_QUERY',
              fieldName: 'lastPurchaseDates',
            })
            client.cache.gc()
            await queryClient.invalidateQueries({ queryKey: ['cart'] })
            await queryClient.invalidateQueries({
              queryKey: ['items'],
              refetchType: 'all',
            })
            await queryClient.invalidateQueries({
              queryKey: ['sort', 'purchaseDates'],
            })
            options?.onSuccess?.()
          },
          async (err) => {
            await reloadChangedCart(err, cartId)
            options?.onError?.(err)
          },
        ),
      mutateAsync: async ({
        cartId,
        items,
        note,
        logKey,
        logParams,
        clearNoteUpdatedAt,
      }: CheckoutArgs) => {
        let r: Awaited<ReturnType<typeof cloudCheckout>>
        try {
          r = await cloudCheckout({
            variables: {
              cartId,
              // Spread unconditionally, unlike the three optional fields below:
              // `items` is non-null in the schema. An empty list is accepted
              // only while the cart has no rows being bought.
              items,
              ...(note ? { note } : {}),
              ...(logKey ? { logKey } : {}),
              ...(logParams ? { logParams } : {}),
              ...clearNoteVars(clearNoteUpdatedAt),
            },
            refetchQueries: [
              { query: CartItemsDocument, variables: { cartId } },
              { query: GetItemsDocument },
              'VendorCart',
              { query: AllCartsDocument },
              { query: AllCartItemsDocument },
              ...clearNoteRefetches(clearNoteUpdatedAt),
            ],
          })
        } catch (err) {
          await reloadChangedCart(err, cartId)
          throw err
        }
        client.cache.evict({
          id: 'ROOT_QUERY',
          fieldName: 'lastPurchaseDates',
        })
        client.cache.gc()
        await queryClient.invalidateQueries({ queryKey: ['cart'] })
        await queryClient.invalidateQueries({
          queryKey: ['items'],
          refetchType: 'all',
        })
        await queryClient.invalidateQueries({
          queryKey: ['sort', 'purchaseDates'],
        })
        return r.data?.checkout
      },
      isPending: cloudCheckoutLoading,
    }
  }

  return localMutation
}

export function useAbandonCart() {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()

  const localMutation = useMutation({
    mutationFn: abandonCart,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })

  const [cloudAbandonCart, { loading: cloudAbandonCartLoading }] =
    useAbandonCartMutation()

  if (mode === 'cloud') {
    return {
      mutate: (
        cartId: string,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudAbandonCart({
          variables: { cartId },
          refetchQueries: [
            { query: CartItemsDocument, variables: { cartId } },
            'VendorCart',
            { query: AllCartsDocument },
            { query: AllCartItemsDocument },
          ],
        }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (cartId: string) =>
        cloudAbandonCart({
          variables: { cartId },
          refetchQueries: [
            { query: CartItemsDocument, variables: { cartId } },
            'VendorCart',
            { query: AllCartsDocument },
            { query: AllCartItemsDocument },
          ],
        }).then((r) => r.data?.abandonCart),
      isPending: cloudAbandonCartLoading,
    }
  }

  return localMutation
}

export function useVendorCart(vendorId: string | null) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()
  // `vendorCart` asks the `viewer` location role on `locationId` (households
  // H5 task F.2). It creates a missing cart only for `participant` or higher;
  // a viewer gets an empty cart and nothing is saved. Sending the `'local'`
  // sentinel of a fresh cloud session would still be refused with FORBIDDEN
  // and Apollo would keep that request as a live observer — see
  // `useCloudLocationKnown`.
  const locationKnown = useCloudLocationKnown(activeLocationId, isCloud)

  const local = useQuery({
    queryKey: ['cart', 'vendor', vendorId, { locationId: activeLocationId }],
    // getCart is a pure read now — it may resolve `undefined` if the cart
    // hasn't been bootstrapped for this location yet. TanStack Query forbids
    // a queryFn resolving to `undefined`, so coalesce to `null`.
    queryFn: () =>
      getCart(vendorId, activeLocationId).then((cart) => cart ?? null),
    enabled: !isCloud,
  })

  const cloud = useVendorCartQuery({
    variables: { vendorId: vendorId, locationId: activeLocationId },
    skip: !isCloud || !locationKnown,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data?.vendorCart
        ? deserializeCart(cloud.data.vendorCart as Record<string, unknown>)
        : undefined,
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

export function useAllActiveCarts() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()

  const local = useQuery({
    queryKey: ['cart', 'all-active', { locationId: activeLocationId }],
    queryFn: () => getAllCarts(activeLocationId),
    enabled: !isCloud,
  })

  // `allCarts` is whole-account on purpose — one query serves every location,
  // and the export path needs all of them. The ACTIVE location's subset is
  // filtered out of it here, which is what the local branch returns too.
  // Filtering by `parseCartId`, never by `id.startsWith(locationId + ':')`: a
  // location id is not a prefix-free code, so a prefix test can match a cart
  // at a different location whose id happens to start with the same text.
  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useAllCartsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data:
        cloud.data?.allCarts
          ?.filter((c) => parseCartId(c.id).locationId === activeLocationId)
          .map((c) => deserializeCart(c as Record<string, unknown>)) ?? [],
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data ?? [],
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

/**
 * The carts of one vendor, one per location, from the carts that exist. The
 * Notes tab of the vendor page reads its branches from it (cart description
 * design 6.1). Parse the ids with `parseCartId`: the location is in the id.
 *
 * Cloud reads `AllCarts`, the same query as `useAllActiveCarts`, so Apollo
 * serves it from one cache entry. Local keys its read under `['cart', ...]`,
 * which every cart writer invalidates.
 *
 * `answer` says whether `data` can be trusted as the base of an edit:
 *
 * | `answer` | Cloud | Local |
 * |---|---|---|
 * | `waiting` | no answer from the server yet. `data` may hold saved cache rows | Dexie has not answered |
 * | `answered` | the server answered at least once since this mount | Dexie answered |
 * | `failed` | the first read failed. `data` may hold saved cache rows | the read failed |
 *
 * After an app update the saved cache can say "no description" for a cart that
 * has one (`apollo/cloudCache.ts`). So offer no edit before `answered`.
 */
export function useCartsOfVendor(vendorId: string | undefined) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['cart', 'of-vendor', vendorId],
    queryFn: () => getCartsOfVendor(vendorId as string),
    enabled: !isCloud && !!vendorId,
  })

  // `cache-and-network`, as for `useAllActiveCarts`: the default `cache-first`
  // never refreshes the IndexedDB snapshot the cloud cache is restored from.
  const cloud = useAllCartsQuery({
    skip: !isCloud || !vendorId,
    fetchPolicy: 'cache-and-network',
  })

  // `isLoading` cannot say this: it is `false` as soon as saved cache rows
  // show, while the network answer is still open. And "ready with no error" is
  // not enough either: see `useServerAnswered`
  const serverAnswered = useServerAnswered(cloud, isCloud)

  if (isCloud) {
    return {
      // No look at `cloud.error` here: after a failed read, a cache write by
      // another answer clears it, and the server still has not answered
      answer: serverAnswered
        ? ('answered' as const)
        : vendorId && !cloud.loading
          ? ('failed' as const)
          : ('waiting' as const),
      data:
        cloud.data?.allCarts
          ?.filter((c) => parseCartId(c.id).vendorId === vendorId)
          .map((c) => deserializeCart(c as Record<string, unknown>)) ?? [],
      // `&& !cloud.data`: cached data is not a spinner. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // An error only when there is nothing to show (offline keeps the cache).
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    answer:
      local.data !== undefined
        ? ('answered' as const)
        : local.isError
          ? ('failed' as const)
          : ('waiting' as const),
    data: local.data ?? [],
    // A disabled query (no vendor id) is pending forever: it is not loading.
    isLoading: !!vendorId && (local.isPending ?? false),
    isError: local.isError,
  }
}

export interface SetCartDescriptionVars {
  locationId: string
  vendorId: string
  /** Absent keeps. Blank (or `undefined` when named) clears. */
  description?: string | null | undefined
  /** Absent or `null` keeps. `[]` clears. */
  links?: readonly LinkInputLike[] | null
}

const LINK_REASONS: readonly LinkProblemReason[] = [
  LINK_URL_INVALID,
  LINKS_TOO_MANY,
  LINK_KIND_INVALID,
  LINK_TITLE_TOO_LONG,
]

/**
 * The error a cloud cart description write rejects with: the server's two
 * refusals become the local error classes, so a component catches the same
 * class in both modes. It reads `extensions.reason`, never the message, and the
 * position of a broken link from `extensions.index`.
 */
function cartDescriptionWriteError(err: unknown): unknown {
  if (hasGraphQLErrorReason(err, 'TEXT_TOO_LONG')) {
    return new TextTooLongError(TEXT_MAX_LENGTH + 1)
  }
  if (CombinedGraphQLErrors.is(err)) {
    for (const e of err.errors) {
      const reason = LINK_REASONS.find((r) => r === e.extensions?.reason)
      if (reason) {
        const index = e.extensions?.index
        return new LinksInvalidError({
          reason,
          url: '',
          index: typeof index === 'number' ? index : 0,
        })
      }
    }
  }
  return err
}

/**
 * Saves the description and links of one cart (a vendor at a location), in
 * both modes. Rejects with `TextTooLongError` or `LinksInvalidError` in both.
 * Resolves with the saved cart.
 *
 * Cloud: `VendorCart` (the cart page) and `AllCarts` (the Notes tab) are read
 * again before it resolves. It uses `refetchAfterWrite`, so a failed READ does
 * not reject a write the server saved (hooks/CLAUDE.md, *Reading again after a
 * cloud write*). A refused write reads nothing.
 */
export function useSetCartDescription(): {
  mutateAsync: (vars: SetCartDescriptionVars) => Promise<ShoppingCart>
  isPending: boolean
} {
  const { mode } = useDataMode()
  const queryClient = useQueryClient()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const local = useMutation({
    // `descriptionVar`: a `description` that is named but `undefined` clears,
    // in local mode as in cloud mode.
    mutationFn: ({ locationId, vendorId, ...input }: SetCartDescriptionVars) =>
      setCartDescription(locationId, vendorId, {
        ...descriptionVar(input),
        ...(input.links !== undefined && { links: input.links }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cart'] }),
  })

  const [cloudSet, { loading }] = useSetCartDescriptionMutation()

  if (mode === 'cloud') {
    return {
      mutateAsync: async (vars) => {
        let result: Awaited<ReturnType<typeof cloudSet>>
        try {
          result = await cloudSet({
            variables: {
              locationId: vars.locationId,
              vendorId: vars.vendorId,
              ...descriptionVar(vars),
              ...linksVar(vars),
            },
          })
        } catch (err) {
          throw cartDescriptionWriteError(err)
        }
        await refetchAfterWrite(['VendorCart', { query: AllCartsDocument }])
        return deserializeCart(
          (result.data?.setCartDescription ?? {}) as Record<string, unknown>,
        )
      },
      isPending: loading || isRefetching,
    }
  }

  return { mutateAsync: local.mutateAsync, isPending: local.isPending }
}

export function useLastPurchasedByVendor() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()

  const local = useQuery({
    queryKey: [
      'cart',
      'last-purchased-by-vendor',
      { locationId: activeLocationId },
    ],
    queryFn: () => getLastPurchasedByVendor(activeLocationId),
    enabled: !isCloud,
  })

  // Same query useAllActiveCarts runs, so Apollo serves it from cache — no
  // extra round trip — and checkout's refetchQueries already lists AllCarts,
  // so the map refreshes on checkout without invalidation of its own.
  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  //
  // Carrying the policy here too costs nothing: this hook and
  // `useAllActiveCarts` only ever mount together (`routes/shopping/index.tsx`),
  // and Apollo deduplicates the identical in-flight operation into one request.
  const cloud = useAllCartsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    // Since PR 3b a cloud cart id is `${locationId}:${vendorId | 'no-vendor'}`,
    // the same shape local mode uses, so `parseCartId` gives both halves. The
    // comment that used to sit here said cloud ids were BARE and that
    // `parseCartId` must not be used — true before the re-key, false after it.
    //
    // Carts at other locations are dropped. Without that filter one vendor's
    // two carts — one per location — would both write the same map key, and
    // whichever came last in `allCarts` would win: the shopping page would sort
    // by another location's purchase date.
    const map = new Map<string | null, Date | null>()
    for (const cart of cloud.data?.allCarts ?? []) {
      const { locationId, vendorId } = parseCartId(cart.id)
      if (locationId !== activeLocationId) continue
      const { lastPurchasedAt } = deserializeCart(
        cart as Record<string, unknown>,
      )
      map.set(vendorId, lastPurchasedAt ?? null)
    }
    return {
      data: map,
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}
