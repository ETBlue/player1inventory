import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import { setTagItems, setVendorItems } from '@/db/operations'
import {
  useSetTagItemsMutation,
  useSetVendorItemsMutation,
} from '@/generated/graphql'
import { useDataMode } from './useDataMode'

// The Save of the tag and vendor Items tabs (location items tab plan, task
// W3.1; design docs/features/locations/2026-12-18-location-items-tab-design.md,
// sections 2 and 3). Each sends only the person's own ticks: the items to
// give the tag or vendor (`addItemIds`) and the items to take it from
// (`removeItemIds`). One write, all or nothing.
//
// - local: `setTagItems` / `setVendorItems` in one Dexie transaction.
// - cloud: the `setTagItems` / `setVendorItems` mutation (one transaction on
//   the server), then the item lists and counts are read again.

export interface SetTagItemsVars {
  tagId: string
  addItemIds: string[]
  removeItemIds: string[]
}

export interface SetVendorItemsVars {
  vendorId: string
  addItemIds: string[]
  removeItemIds: string[]
}

/** The answer of both hooks: the page awaits `mutateAsync`. */
export interface SetCatalogItems<Vars> {
  mutateAsync: (vars: Vars) => Promise<void>
  isPending: boolean
}

// Every key a change of `Item.tagIds` or `Item.vendorIds` reaches: the item
// lists and the counts live under `['items']`; `['sort']` does not depend on
// them. Awaited, so the list holds the new links before the tab empties its
// draft (no flicker back to the old ticks).
function useLocalSave<Vars>(write: (vars: Vars) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['items'] }),
  })
}

export function useSetTagItems(): SetCatalogItems<SetTagItemsVars> {
  const { mode } = useDataMode()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const local = useLocalSave((vars: SetTagItemsVars) =>
    setTagItems(vars.tagId, vars.addItemIds, vars.removeItemIds),
  )
  const [cloudSet, { loading }] = useSetTagItemsMutation()

  if (mode === 'cloud') {
    return {
      mutateAsync: async (vars) => {
        await cloudSet({ variables: vars })
        // The answer already updates each named item in the cache. The
        // lists and the counts are read again by name: only the mounted
        // ones are sent.
        await refetchAfterWrite([
          'GetItems',
          'ItemCountByTag',
          'ItemCountsByTag',
        ])
      },
      isPending: loading || isRefetching,
    }
  }
  return { mutateAsync: local.mutateAsync, isPending: local.isPending }
}

export function useSetVendorItems(): SetCatalogItems<SetVendorItemsVars> {
  const { mode } = useDataMode()
  const { refetchAfterWrite, isRefetching } = useRefetchAfterWrite()
  const local = useLocalSave((vars: SetVendorItemsVars) =>
    setVendorItems(vars.vendorId, vars.addItemIds, vars.removeItemIds),
  )
  const [cloudSet, { loading }] = useSetVendorItemsMutation()

  if (mode === 'cloud') {
    return {
      mutateAsync: async (vars) => {
        await cloudSet({ variables: vars })
        await refetchAfterWrite(['GetItems', 'ItemCountByVendor'])
      },
      isPending: loading || isRefetching,
    }
  }
  return { mutateAsync: local.mutateAsync, isPending: local.isPending }
}
