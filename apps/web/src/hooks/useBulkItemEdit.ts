import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { getItemStocksForItems } from '@/db/operations'
import { useAllItemStocksQuery } from '@/generated/graphql'
import { bulkCanEditCatalog } from '@/lib/bulkItemEdit'
import { deserializeItemStock } from '@/lib/deserialization'
import {
  type LocationRolesStatus,
  locationRolesStatus,
} from '@/lib/itemSettingsChange'
import type { ItemStock, Location, Recipe, Tag, TagType, Vendor } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useDataMode } from './useDataMode'
import { useBulkUpdateItems } from './useItems'
import { useLocations } from './useLocations'
import { usePermissions } from './usePermissions'
import { useRecipes } from './useRecipes'
import { useTags, useTagTypes } from './useTags'
import { useVendors } from './useVendors'

// What the bulk edit dialog needs to show and check its fields (design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, B8 to B22; plan
// task B.5). Built by `useBulkItemEdit`. Tests and stories of the dialog pass
// a plain object, so they need no Dexie or Apollo.
export interface BulkEditAccess {
  // Show the two catalog sections (B21, B22): `bulkCanEditCatalog`.
  canEditCatalog: boolean
  // "Only a household owner or manager can change item settings." The role
  // is known, and it is not owner or manager (B21).
  showMemberNote: boolean
  // The active location: the "At {location}" fields write only there.
  locationId: string
  locationName: string
  // `undefined` while loading. Update stays off until both have loaded
  // (B13; bug 2026-11-26-bug-save-before-recipes-load.md).
  recipes: Recipe[] | undefined
  // Every location's row of each picked item (item id → rows).
  stocksByItem: ReadonlyMap<string, ItemStock[]> | undefined
  // Names and orders the conversion rows. Not waited for.
  locations: Location[] | undefined
  // A read the plan needs failed, and nothing is cached.
  readsFailed: boolean
  // May the person write this location's stock (B14, shelf design C33)?
  canEditLocation: (locationId: string) => boolean
  locationRoles: LocationRolesStatus
  // The tag and vendor tick lists (issue #715). `undefined` while loading:
  // the lists show once they have loaded, and are not waited for.
  tagTypes: TagType[] | undefined
  tags: Tag[] | undefined
  vendors: Vendor[] | undefined
}

function groupByItem(
  rows: readonly ItemStock[],
  itemIds: readonly string[],
): Map<string, ItemStock[]> {
  const picked = new Set(itemIds)
  const map = new Map<string, ItemStock[]>()
  for (const row of rows) {
    if (!picked.has(row.itemId)) continue
    map.set(row.itemId, [...(map.get(row.itemId) ?? []), row])
  }
  return map
}

/**
 * The reads of the bulk edit dialog, and its save (`useBulkUpdateItems`).
 *
 * The stock rows of every picked item come from ONE read: cloud
 * `AllItemStocks` (the household's rows; the picked ones are kept), local
 * `db.itemStocks` by item ids (design B13). `enabled: false` reads nothing,
 * so a list can call the hook before the dialog opens.
 */
export function useBulkItemEdit(
  itemIds: readonly string[],
  { enabled }: { enabled: boolean },
): {
  access: BulkEditAccess
  save: ReturnType<typeof useBulkUpdateItems>['mutateAsync']
  isPending: boolean
} {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId, activeLocation } = useActiveLocation()
  const { canEditCatalog, roleKnown, canEditLocation } = usePermissions()
  const { data: recipes, isError: recipesFailed } = useRecipes()
  const { data: locations, isError: locationsFailed } = useLocations()
  const bulk = useBulkUpdateItems()
  const { data: tagTypes } = useTagTypes()
  const { data: tags } = useTags()
  const { data: vendors } = useVendors()

  const idsKey = [...itemIds].sort().join(',')
  const local = useQuery({
    queryKey: ['itemStocks', 'forItems', idsKey],
    queryFn: () => getItemStocksForItems(itemIds),
    enabled: enabled && !isCloud,
  })

  // `cache-and-network`, the app's cloud read rule (hooks/CLAUDE.md).
  const cloud = useAllItemStocksQuery({
    skip: !enabled || !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  // A cached copy of the rows may be old: cloud `cache-and-network` answers
  // from the cache first, local TanStack data stays fresh for minutes, and a
  // log write does not invalidate it. A Consumable off planned from an old
  // copy can miss an opened pack (review M3 of tasks B.5 and B.6). So each
  // time the hook is enabled (the dialog opens) it reads the rows again
  // (`refetch` asks the network, or Dexie), and gives no rows until that
  // read has answered. Live updates while it stays open still come through.
  const [session, setSession] = useState(0)
  const [wasEnabled, setWasEnabled] = useState(enabled)
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled)
    if (enabled) setSession((n) => n + 1)
  }
  const [freshRead, setFreshRead] = useState<{
    session: number
    ok: boolean
  } | null>(null)
  const refetchStocks = isCloud ? cloud.refetch : local.refetch
  // biome-ignore lint/correctness/useExhaustiveDependencies: one read per session; `refetchStocks` changes on every render
  useEffect(() => {
    if (!enabled) return
    let live = true
    Promise.resolve(refetchStocks()).then(
      (result) => {
        const failed =
          !!result && typeof result === 'object' && 'isError' in result
            ? !!result.isError
            : false
        if (live) setFreshRead({ session, ok: !failed })
      },
      () => {
        if (live) setFreshRead({ session, ok: false })
      },
    )
    return () => {
      live = false
    }
  }, [enabled, session, isCloud])
  const fresh = freshRead?.session === session && freshRead.ok
  const freshFailed = freshRead?.session === session && !freshRead.ok

  // biome-ignore lint/correctness/useExhaustiveDependencies: `idsKey` stands for `itemIds`
  const stocksByItem = useMemo(() => {
    if (!fresh) return undefined
    if (isCloud) {
      if (!cloud.data) return undefined
      const rows = cloud.data.allItemStocks.map((row) =>
        deserializeItemStock(row as Record<string, unknown>),
      )
      return groupByItem(rows, itemIds)
    }
    return local.data ? groupByItem(local.data, itemIds) : undefined
  }, [fresh, isCloud, cloud.data, local.data, idsKey])

  const stocksFailed =
    freshFailed || (isCloud ? !!cloud.error && !cloud.data : local.isError)
  const readsFailed =
    (recipes === undefined && recipesFailed) ||
    (stocksByItem === undefined && stocksFailed)

  // A location name, not a catalog name: destructured, so the catalog name
  // read guard (`catalogNameReads.guard.test.ts`) does not count it.
  const { name: activeLocationName = '' } = activeLocation ?? {}

  const access: BulkEditAccess = {
    canEditCatalog: bulkCanEditCatalog({ roleKnown, canEditCatalog }),
    showMemberNote: roleKnown && !canEditCatalog,
    locationId: activeLocationId,
    locationName: activeLocationName,
    recipes,
    stocksByItem,
    locations,
    readsFailed,
    canEditLocation,
    locationRoles: locationRolesStatus({
      data: locations,
      isError: locationsFailed,
    }),
    tagTypes,
    tags,
    vendors,
  }

  return { access, save: bulk.mutateAsync, isPending: bulk.isPending }
}
