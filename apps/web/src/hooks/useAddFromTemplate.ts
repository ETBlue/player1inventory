// The React side of "Add from template" (catalog templates design 7, 7.3.1;
// plan PR T2). The rules live in `lib/addFromTemplate.ts`; these hooks give
// it the household's rows, the stock location and the writer of the mode.
import { useApolloClient } from '@apollo/client/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  getAllItems,
  getAllTags,
  getAllTagTypes,
  getItemStocksByLocation,
  getVendors,
} from '@/db/operations'
import { usePantryDataQuery } from '@/generated/graphql'
import {
  type HouseholdCatalog,
  runTemplatePlanCloud,
  runTemplatePlanLocal,
  type TemplatePlan,
  type TemplateRunOptions,
} from '@/lib/addFromTemplate'
import { loadTemplate } from '@/lib/templateLoader'
import { nutrientLimitsOf, templateNutrientRows } from '@/lib/templateNutrients'
import { useActiveLocation } from './useActiveLocation'
import { useActiveLocationRights } from './useActiveLocationRights'
import { useDataMode } from './useDataMode'
import { useItems } from './useItems'
import { useLocations } from './useLocations'
import { useNutrients, useReplaceItemNutrients } from './useNutrients'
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
 *
 * Each new item also gets its template nutrients, as a whole, in one more
 * write after the run (owner change 2026-12-17, `lib/templateNutrients.ts`).
 * When that write fails the items stay, a toast says so, and the items show
 * under "Add nutrients" on the "Add from template" page.
 *
 * An emergency pack plan with a new location (plan PR T4) creates it first;
 * `onLocationCreated` gets its id as soon as it exists.
 */
export function useRunTemplatePlan(): (
  plan: TemplatePlan,
  onProgress?: (done: number, total: number) => void,
  onLocationCreated?: TemplateRunOptions['onLocationCreated'],
) => Promise<Map<string, string>> {
  const { mode } = useDataMode()
  const client = useApolloClient()
  const queryClient = useQueryClient()
  const { activeLocationId } = useActiveLocation()
  const { t } = useTranslation()
  const nutrients = useNutrients()
  const { replaceItemNutrients } = useReplaceItemNutrients()
  const writeItems = useCallback(
    async (
      plan: TemplatePlan,
      onProgress?: (done: number, total: number) => void,
      onLocationCreated?: TemplateRunOptions['onLocationCreated'],
    ) => {
      if (mode === 'cloud') {
        try {
          return await runTemplatePlanCloud(client, plan, {
            onProgress,
            onLocationCreated,
          })
        } finally {
          await client.refetchQueries({ include: 'active' }).catch(() => {})
        }
      }
      try {
        return await runTemplatePlanLocal(plan, activeLocationId, {
          onProgress,
          onLocationCreated,
        })
      } finally {
        await queryClient.invalidateQueries()
      }
    },
    [mode, client, queryClient, activeLocationId],
  )
  return useCallback(
    async (plan, onProgress, onLocationCreated) => {
      const itemIds = await writeItems(plan, onProgress, onLocationCreated)
      try {
        const template = await loadTemplate()
        const limits = nutrientLimitsOf(nutrients.data)
        const entries = plan.items.flatMap((planned) => {
          const itemId = itemIds.get(planned.key)
          const rows = templateNutrientRows(
            template.templateItems.find((item) => item.key === planned.key),
            limits,
          )
          return itemId && rows.length > 0
            ? [{ itemId, rows, dropsRows: false }]
            : []
        })
        await replaceItemNutrients(entries)
      } catch {
        toast.error(t('addFromTemplate.nutrientsFailed'))
      }
      return itemIds
    },
    [writeItems, nutrients.data, replaceItemNutrients, t],
  )
}

/**
 * The ids of the items stocked at one location, or `undefined` while they
 * load (or with no location). An emergency pack that reuses a location
 * passes these as `alreadyStocked`, so the preview counts only the rows the
 * writer writes (owner review round 3 of plan PR T4, 2026-12-25). Cloud
 * reads `PantryData` for that location, the pantry's own document.
 */
export function useStockedItemIdsAt(
  locationId: string | undefined,
): ReadonlySet<string> | undefined {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const local = useQuery({
    queryKey: ['itemStocks', 'location', locationId],
    queryFn: () => getItemStocksByLocation(locationId ?? ''),
    enabled: !isCloud && locationId !== undefined,
  })
  const cloud = usePantryDataQuery({
    variables: { locationId: locationId ?? '' },
    skip: !isCloud || locationId === undefined,
    fetchPolicy: 'cache-and-network',
  })
  const rows = isCloud ? cloud.data?.itemStocks : local.data
  return useMemo(
    () =>
      locationId === undefined || rows === undefined
        ? undefined
        : new Set(rows.map((row) => row.itemId)),
    [locationId, rows],
  )
}
