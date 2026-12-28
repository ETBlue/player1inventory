import { useAppLanguage } from '@/hooks/useDisplayName'
import { useItemsInView } from '@/hooks/useItems'
import { orderPantryGroups } from '@/hooks/usePantryGroups'
import { useLastPurchasedByVendor } from '@/hooks/useShoppingCart'
import { useVendorCartCounts } from '@/hooks/useVendorCartCounts'
import { useVendors } from '@/hooks/useVendors'
import { compareRowsByName } from '@/lib/catalogNameRows'
import { isInactiveHere, isStockedHere } from '@/lib/quantityUtils'
import type { PantryItem, Vendor } from '@/types'

/** The Shopping list's sort: most recent purchase, name, or item count. */
export type ShoppingCartSort = 'recent' | 'alpha' | 'count'
export type ShoppingCartDir = 'asc' | 'desc'

/** The `$vendorId` of the cart of items with no vendor. */
export const NO_VENDOR_CART_ID = 'no-vendor'

export interface ShoppingCartEntry {
  /** The vendor id, or `NO_VENDOR_CART_ID` (the `$vendorId` of its cart page). */
  id: string
  /** The vendor; `null` for the "No vendor" cart. */
  vendor: Vendor | null
  /** At least one of its items is stocked at the active location. */
  stockedHere: boolean
}

/**
 * The carts of the Shopping list (`/shopping`), in its order: the vendors
 * sorted by `sort` and `dir`, the ones with items stocked here first, the
 * "No vendor" cart after them (or below the divider when none of its items
 * is here; left out when every item has a vendor). The Shopping list
 * renders from it, and so does the cart page's switcher (design
 * `docs/global/navigation/2026-12-05-entity-switcher-design.md`).
 */
export function useShoppingCartList(
  sort: ShoppingCartSort,
  dir: ShoppingCartDir,
) {
  const language = useAppLanguage()
  const { data: vendors = [] } = useVendors()
  const { data: items = [] } = useItemsInView()
  const vendorCartCounts = useVendorCartCounts()
  const { data: lastPurchasedByVendor } = useLastPurchasedByVendor()

  // No-vendor card mirrors useVendorCartCounts()'s location-scoping, which has
  // no mode branch since PR 3b — a cloud cart is per location now, so the count
  // matches what the card opens onto in both modes.
  const noVendorItems = items.filter((i: PantryItem) => !i.vendorIds?.length)
  const noVendorScopedItems = noVendorItems.filter(isStockedHere)
  const noVendorCount = noVendorScopedItems.length
  const noVendorInactiveCount =
    noVendorScopedItems.filter(isInactiveHere).length

  const sortedVendors = [...vendors].sort((a, b) => {
    let cmp = 0
    if (sort === 'alpha') {
      cmp = compareRowsByName(a, b, language)
    } else if (sort === 'count') {
      cmp =
        (vendorCartCounts.get(b.id)?.count ?? 0) -
        (vendorCartCounts.get(a.id)?.count ?? 0)
    } else {
      const aTime = lastPurchasedByVendor?.get(a.id)?.getTime() ?? 0
      const bTime = lastPurchasedByVendor?.get(b.id)?.getTime() ?? 0
      cmp = bTime - aTime
    }
    return dir === 'asc' ? -cmp : cmp
  })

  // A vendor is "stocked here" when at least one of its items has stock in the
  // active location. `useVendorCartCounts()` already computes that count
  // location-scoped, and a vendor with nothing stocked here has no map entry
  // at all — hence the `?? 0`. Both modes since PR 3b.
  //
  // The "No vendor" zero is ambiguous: it means either nothing is unfiled
  // anywhere (stay hidden) or unfiled items exist but are stocked in other
  // locations (shown, below the divider).
  const entries: ShoppingCartEntry[] = orderPantryGroups(
    sortedVendors,
    (id) => (vendorCartCounts.get(id)?.count ?? 0) > 0,
    { shown: noVendorItems.length > 0, stockedHere: noVendorCount > 0 },
  ).map((entry) => ({
    id: entry.row ? entry.id : NO_VENDOR_CART_ID,
    vendor: entry.row,
    stockedHere: entry.stockedHere,
  }))

  return { entries, noVendorCount, noVendorInactiveCount, vendorCartCounts }
}
