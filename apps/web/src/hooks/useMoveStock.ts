import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import {
  getLastPurchaseDate,
  type MoveStockInput,
  moveStock,
} from '@/db/operations'
import {
  useLastPurchaseDatesQuery,
  useMoveStockMutation,
} from '@/generated/graphql'
import { hasGraphQLErrorReason } from '@/lib/graphqlErrorCode'
import { MOVE_REASONS, MoveStockError } from '@/lib/moveStock'
import { useActiveLocation } from './useActiveLocation'
import { useDataMode } from './useDataMode'
import {
  evictStockLists,
  pantryVariables,
  stockListRefetches,
} from './useItems'
import { useSubLocationView } from './useSubLocationView'

export type { MoveStockInput } from '@/db/operations'

// Move stock between two locations (move stock plan M2.2; design
// `docs/features/locations/2026-12-28-move-stock-design.md`). Local mode runs
// `moveStock` (`db/operations.ts`), cloud sends `moveStock`.
//
// A refusal rejects. `isStockChangedError` (`lib/moveStock.ts`) tells the
// dialog when a row changed after it read it (both modes).
//
// After a move every list that shows stock, logs or a purchase date is read
// again, at BOTH places: the live `STOCK` and `LOG` events never reach the tab
// that made the change.
export function useMoveStock() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  const { totalView } = useSubLocationView()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()

  const local = useMutation({
    mutationFn: (input: MoveStockInput) => moveStock(input),
    // A refused move because a row changed: read the rows again, so the
    // dialog shows the new amounts.
    onError: (err) =>
      err instanceof MoveStockError && err.reason === MOVE_REASONS.STOCK_CHANGED
        ? Promise.all([
            queryClient.invalidateQueries({ queryKey: ['itemStocks'] }),
            queryClient.invalidateQueries({ queryKey: ['moveStock'] }),
          ])
        : undefined,
    // `['items']` covers the joined reads and the logs (`['items', id,
    // 'logs', …]`) by prefix; `['sort']` the purchase dates.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['items'] }),
        queryClient.invalidateQueries({ queryKey: ['itemStocks'] }),
        queryClient.invalidateQueries({ queryKey: ['sort'] }),
        queryClient.invalidateQueries({ queryKey: ['moveStock'] }),
      ]),
  })

  const [cloudMove, { loading: cloudLoading }] = useMoveStockMutation({
    update: (cache) => evictStockLists(cache),
  })

  if (mode === 'cloud') {
    const runCloud = async (input: MoveStockInput) => {
      const result = await sendCloud(input)
      // The pantry of the active location (both places may be in it, in
      // the total view), every item stock list, and the log reads by NAME
      // (only a mounted one is asked).
      await refetchAfterWrite([
        ...stockListRefetches(
          activeLocationId,
          pantryVariables(activeLocationId, totalView),
        ),
        'AllItemStocks',
        'ItemLogs',
        'InventoryLogCountByItem',
        'LastPurchaseDates',
      ])
      return result.data?.moveStock
    }
    // One error class per refusal, in both modes (hooks/CLAUDE.md): the
    // server's `extensions.reason` becomes the `MoveStockError` local mode
    // throws.
    const sendCloud = async (input: MoveStockInput) => {
      try {
        return await cloudMove({
          variables: {
            input: {
              itemId: input.itemId,
              fromLocationId: input.fromLocationId,
              toLocationId: input.toLocationId,
              packedQuantity: input.packedQuantity,
              unpackedQuantity: input.unpackedQuantity,
              fromBaseUpdatedAt: new Date(
                input.fromBaseUpdatedAt,
              ).toISOString(),
              toBaseUpdatedAt:
                input.toBaseUpdatedAt === null
                  ? null
                  : new Date(input.toBaseUpdatedAt).toISOString(),
              ...(input.dateChoice ? { dateChoice: input.dateChoice } : {}),
              ...(input.newTargetQuantity !== undefined
                ? { newTargetQuantity: input.newTargetQuantity }
                : {}),
              ...(input.newRefillThreshold !== undefined
                ? { newRefillThreshold: input.newRefillThreshold }
                : {}),
              ...(input.makeActive ? { makeActive: true } : {}),
            },
          },
        })
      } catch (err) {
        const reason = Object.values(MOVE_REASONS).find((r) =>
          hasGraphQLErrorReason(err, r),
        )
        if (reason === MOVE_REASONS.STOCK_CHANGED) {
          // The rows changed: read them again BEFORE the dialog gets the
          // error, so it shows the new amounts (design 4; the notes rule).
          await refetchAfterWrite(['ItemStocksForItem', 'LastPurchaseDates'])
        }
        if (reason) throw new MoveStockError(reason, String(err))
        throw err
      }
    }
    return {
      mutateAsync: runCloud,
      isPending: cloudLoading || isRefetching,
    }
  }

  return {
    mutateAsync: (input: MoveStockInput) => local.mutateAsync(input),
    isPending: local.isPending,
  }
}

/**
 * The last purchase date of one item at each of the given locations, for the
 * move dialog's "days from purchase" preview. `enabled: false` reads nothing.
 * A missing entry means "not read yet"; `null` means "no purchase".
 */
export function useMovePurchaseDates(
  itemId: string,
  locationIds: readonly string[],
  enabled: boolean,
): Map<string, Date | null> {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const [first = '', second = ''] = locationIds

  const local = useQueries({
    queries: locationIds.map((locationId) => ({
      queryKey: ['moveStock', 'purchaseDate', itemId, locationId],
      queryFn: () => getLastPurchaseDate(itemId, locationId),
      enabled: enabled && !isCloud && !!itemId && !!locationId,
    })),
  })

  // Two fixed hooks (a hook cannot sit in a loop): the source and the
  // target. The server answers one location per query.
  const cloudFirst = useLastPurchaseDatesQuery({
    variables: { itemIds: [itemId], locationId: first },
    skip: !enabled || !isCloud || !itemId || !first,
    fetchPolicy: 'cache-and-network',
  })
  const cloudSecond = useLastPurchaseDatesQuery({
    variables: { itemIds: [itemId], locationId: second },
    skip: !enabled || !isCloud || !itemId || !second,
    fetchPolicy: 'cache-and-network',
  })

  const dates = new Map<string, Date | null>()
  if (isCloud) {
    const read = (
      locationId: string,
      data:
        | { lastPurchaseDates: { itemId: string; date?: string | null }[] }
        | undefined,
    ) => {
      if (!locationId || !data) return
      const row = data.lastPurchaseDates.find((r) => r.itemId === itemId)
      dates.set(locationId, row?.date ? new Date(row.date) : null)
    }
    read(first, cloudFirst.data)
    read(second, cloudSecond.data)
    return dates
  }
  locationIds.forEach((locationId, index) => {
    const query = local[index]
    if (query?.data !== undefined) dates.set(locationId, query.data)
  })
  return dates
}
