import { useApolloClient } from '@apollo/client/react'
import { useCallback, useState } from 'react'
import { refetchAfterWrite } from '@/apollo/refetchAfterWrite'
import { markStockCheckedLocal } from '@/db/operations'
import {
  LocationWarningsDocument,
  MarkStockCheckedDocument,
  type MarkStockCheckedMutation,
  type MarkStockCheckedMutationVariables,
} from '@/generated/graphql'
import { MAX_BULK_ITEMS } from '@/lib/bulkUpdateErrors'
import { useCloudLocationId } from './useCloudLocationId'
import { useDataMode } from './useDataMode'

/**
 * Mark as checked (sub-locations plan PR W3, task W3.2; design N10): "the
 * stock of these items was checked now", with no number changed. It clears
 * the "Not checked" warning of those rows.
 *
 * `mark(itemIds, placeIds)` marks the rows of the items at each place: the
 * active location, and on the total view every sub-location too. A place
 * where an item has no row is skipped, not created.
 *
 * | Mode | Write |
 * |---|---|
 * | cloud | `markStockChecked` per place, at most 200 ids a call (the server's limit); then `LocationWarnings` is read again |
 * | local | `markStockCheckedLocal` per place; the warning mark's `liveQuery` sees the write |
 *
 * The cloud write asks `participant` at the place (its top's role). The
 * Pantry shows the action only to a person who may change stock there.
 * The cloud writes go through `useApolloClient().mutate`, like
 * `useNameSuggestions.ts`.
 */
export function useMarkStockChecked() {
  const { mode } = useDataMode()
  const client = useApolloClient()
  const resolveCloudId = useCloudLocationId()
  const [isPending, setPending] = useState(false)

  const mark = useCallback(
    async (itemIds: readonly string[], placeIds: readonly string[]) => {
      if (itemIds.length === 0) return
      setPending(true)
      try {
        if (mode !== 'cloud') {
          for (const placeId of placeIds) {
            await markStockCheckedLocal(placeId, itemIds)
          }
          return
        }
        for (const [index, placeId] of placeIds.entries()) {
          // The first place is the active location: in a new cloud session
          // its id may still be the local sentinel, so resolve it at write
          // time (`useCloudLocationId`). The others come from the loaded tree.
          const locationId = index === 0 ? await resolveCloudId() : placeId
          if (!locationId) continue
          for (let i = 0; i < itemIds.length; i += MAX_BULK_ITEMS) {
            await client.mutate<
              MarkStockCheckedMutation,
              MarkStockCheckedMutationVariables
            >({
              mutation: MarkStockCheckedDocument,
              variables: {
                locationId,
                itemIds: itemIds.slice(i, i + MAX_BULK_ITEMS),
              },
            })
          }
        }
        await refetchAfterWrite(client, [LocationWarningsDocument])
      } finally {
        setPending(false)
      }
    },
    [mode, client, resolveCloudId],
  )

  return { mark, isPending }
}
