// The React side of "Add from template" (catalog templates design 7, 7.3.1;
// plan PR T2). The rules live in `lib/addFromTemplate.ts`; these hooks give
// it the household's rows, the stock location and the writer of the mode.
import { useApolloClient } from '@apollo/client/react'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import {
  getAllItems,
  getAllTags,
  getAllTagTypes,
  getVendors,
} from '@/db/operations'
import {
  type HouseholdCatalog,
  runTemplatePlanCloud,
  runTemplatePlanLocal,
  type TemplatePlan,
} from '@/lib/addFromTemplate'
import { useActiveLocation } from './useActiveLocation'
import { useActiveLocationRights } from './useActiveLocationRights'
import { useDataMode } from './useDataMode'
import { useItems } from './useItems'
import { useLocations } from './useLocations'
import { useTags, useTagTypes } from './useTags'
import { useVendors } from './useVendors'

/**
 * The household's items, tags, tag types and stores, for the match.
 *
 * `read()` gives the rows to plan with at the moment of the write: in local
 * mode it reads Dexie again (the freshest rows); in cloud it gives the
 * loaded lists. `catalog` is the same lists for the preview, `undefined`
 * while one of them loads.
 */
export function useTemplateHousehold(): {
  catalog: HouseholdCatalog | undefined
  read: () => Promise<HouseholdCatalog>
} {
  const { mode } = useDataMode()
  const items = useItems().data
  const tags = useTags().data
  const tagTypes = useTagTypes().data
  const vendors = useVendors().data
  const catalog =
    items && tags && tagTypes && vendors
      ? { items, tags, tagTypes, vendors }
      : undefined
  const read = useCallback(async (): Promise<HouseholdCatalog> => {
    if (mode !== 'cloud') {
      return {
        items: await getAllItems(),
        tags: await getAllTags(),
        tagTypes: await getAllTagTypes(),
        vendors: await getVendors(),
      }
    }
    if (!catalog) throw new Error('The household catalog has not loaded yet')
    return catalog
  }, [mode, catalog])
  return { catalog, read }
}

/**
 * Where the stock box would stock the new items (design 7.2 step 3, 7.3.1):
 *
 * - `waiting`: the cloud location list has not loaded, or the active id is
 *   still the `'local'` sentinel. The box waits; it never writes there.
 * - `none`: no location, or the person may not write stock at the active
 *   location (`participant` or above in cloud). No box: catalog only.
 * - `ready`: the box names the location.
 */
export type TemplateStockTarget =
  | { state: 'waiting' }
  | { state: 'none' }
  | { state: 'ready'; locationId: string; locationName: string }

export function useTemplateStockTarget(): TemplateStockTarget {
  const { mode } = useDataMode()
  const { activeLocationId, activeLocation } = useActiveLocation()
  const locations = useLocations()
  const { canEditHere } = useActiveLocationRights()
  if (locations.isLoading) return { state: 'waiting' }
  const list = locations.data ?? []
  if (mode === 'cloud') {
    if (list.length === 0) return { state: 'none' }
    // The provider moves the id from the sentinel to a real location after
    // the list loads; until then, wait
    if (!list.some((location) => location.id === activeLocationId)) {
      return { state: 'waiting' }
    }
  }
  if (!activeLocation) return { state: 'none' }
  if (!canEditHere) return { state: 'none' }
  return {
    state: 'ready',
    locationId: activeLocationId,
    locationName: activeLocation.name,
  }
}

/**
 * The writer of the current mode: Dexie, or the bulk imports. It answers the
 * new items' ids by template key. After a cloud
 * run (also a failed one) the active queries read again, so a second run
 * matches what the first one wrote.
 */
export function useRunTemplatePlan(): (
  plan: TemplatePlan,
  onProgress?: (done: number, total: number) => void,
) => Promise<Map<string, string>> {
  const { mode } = useDataMode()
  const client = useApolloClient()
  const queryClient = useQueryClient()
  const { activeLocationId } = useActiveLocation()
  return useCallback(
    async (plan, onProgress) => {
      if (mode === 'cloud') {
        try {
          return await runTemplatePlanCloud(client, plan, { onProgress })
        } finally {
          await client.refetchQueries({ include: 'active' }).catch(() => {})
        }
      }
      try {
        return await runTemplatePlanLocal(plan, activeLocationId, {
          onProgress,
        })
      } finally {
        await queryClient.invalidateQueries()
      }
    },
    [mode, client, queryClient, activeLocationId],
  )
}
