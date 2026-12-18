import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  getAllItems,
  getCartItemsAtLocation,
  setLocationItems,
} from '@/db/operations'
import {
  useAllCartItemsQuery,
  usePantryDataQuery,
  useSetLocationItemsMutation,
} from '@/generated/graphql'
import { parseCartId } from '@/types'
import { useDataMode } from './useDataMode'
import {
  evictRemoveCascade,
  evictStockLists,
  joinPantryData,
  stockListRefetches,
} from './useItems'

// The hooks of the location Items tab (location items tab plan, tasks W2.2
// and W2.6; design docs/features/locations/2026-12-18-location-items-tab-design.md,
// section 5). Each one takes the location of the PAGE, never the active
// location: Settings pages do not follow the active location.

/**
 * The whole item catalog, each item joined with ONE location's stock row.
 * An item with no row there comes back with `stockId: undefined`, so
 * `isStockedHere` reads "stocked at this location" in both modes.
 *
 * Cloud reads `PantryData` with this location's id: the same document the
 * pantry reads, so live updates (`STOCK`, `CATALOG`) refetch it too.
 */
export function useItemsAtLocation(locationId: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    // Under `['items']`, so every item write that invalidates the items
    // family refreshes this list too
    queryKey: ['items', { locationId }],
    queryFn: () => getAllItems(locationId),
    enabled: !isCloud && !!locationId,
  })

  const cloud = usePantryDataQuery({
    variables: { locationId },
    skip: !isCloud || !locationId,
    fetchPolicy: 'cache-and-network',
  })
  const cloudData = useMemo(
    () => joinPantryData(cloud.data, locationId, false),
    [cloud.data, locationId],
  )

  if (isCloud) {
    return { data: cloudData, isLoading: cloud.loading && !cloud.data }
  }
  return { data: local.data, isLoading: local.isPending }
}

/**
 * The number of cart rows of each item in the carts of one location, for
 * the confirm of the location Items tab. The filter is the one the remove
 * deletes by (the location part of the cart id). `enabled: false` reads
 * nothing: the confirm asks only while it is open.
 */
export function useCartCountsAtLocation(locationId: string, enabled: boolean) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['cart', 'atLocation', locationId],
    queryFn: () => getCartItemsAtLocation(locationId),
    enabled: !isCloud && enabled,
  })
  const cloud = useAllCartItemsQuery({
    skip: !isCloud || !enabled,
    fetchPolicy: 'cache-and-network',
  })

  const rows = isCloud
    ? cloud.data?.allCartItems.filter(
        (row) => parseCartId(row.cartId).locationId === locationId,
      )
    : local.data
  return useMemo(() => {
    if (!rows) return undefined
    const counts = new Map<string, number>()
    for (const row of rows) {
      counts.set(row.itemId, (counts.get(row.itemId) ?? 0) + 1)
    }
    return counts
  }, [rows])
}

export interface SetLocationItemsVars {
  locationId: string
  addItemIds: string[]
  removeItemIds: string[]
}

/**
 * The location Items tab's Save: adds and removes many items at one location
 * in one write (local: `setLocationItems` in one Dexie transaction; cloud:
 * the `setLocationItems` mutation, one transaction on the server).
 *
 * Afterwards it refreshes what `useRemoveItemFromLocation` refreshes: the
 * stock lists, and the logs and cart rows a removal deletes.
 */
export function useSetLocationItems() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const local = useMutation({
    mutationFn: ({
      locationId,
      addItemIds,
      removeItemIds,
    }: SetLocationItemsVars) =>
      setLocationItems(locationId, addItemIds, removeItemIds),
    // Awaited, so the list holds the new stock rows before the tab empties
    // its draft (no flicker back to the old ticks)
    onSuccess: () =>
      Promise.all(
        [
          ['items'],
          ['itemStocks'],
          ['cart'],
          ['sort'],
          ['inventoryLogs'],
          ['cartItems'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  })

  const [cloudSet, { loading }] = useSetLocationItemsMutation({
    update: (cache) => {
      evictStockLists(cache)
      evictRemoveCascade(cache)
    },
  })

  if (mode === 'cloud') {
    return {
      mutateAsync: async (vars: SetLocationItemsVars) => {
        await cloudSet({ variables: vars })
        await refetchAfterWrite(stockListRefetches(vars.locationId))
      },
      isPending: loading || isRefetching,
    }
  }
  return { mutateAsync: local.mutateAsync, isPending: local.isPending }
}
