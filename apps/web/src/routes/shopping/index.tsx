import { useQueries } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NoLocationsGate } from '@/components/location/NoLocationsGate'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { Toolbar } from '@/components/shared/Toolbar'
import { VendorCartCard } from '@/components/shopping/VendorCartCard'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { getCartItems } from '@/db/operations'
import { useAllCartItemsQuery } from '@/generated/graphql'
import {
  useAllActiveCarts,
  useItems,
  useLastPurchasedByVendor,
  useVendorCartCounts,
  useVendors,
} from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useDataMode } from '@/hooks/useDataMode'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { compareRowsByName } from '@/lib/catalogNameRows'
import { isInactiveHere, isStockedHere } from '@/lib/quantityUtils'
import { cartIdFor, type Vendor } from '@/types'

export const Route = createFileRoute('/shopping/')({
  component: ShoppingIndexRoute,
  validateSearch: (s: Record<string, unknown>) => ({
    sort: ['alpha', 'count'].includes(s.sort as string)
      ? (s.sort as 'alpha' | 'count')
      : 'recent',
    dir: s.dir === 'asc' ? 'asc' : 'desc',
  }),
})

// Households H5 task F.7: with no location, the page is not rendered at all
// (`NoLocationsGate`), so none of its location-scoped reads run.
function ShoppingIndexRoute() {
  return (
    <NoLocationsGate>
      <ShoppingIndex />
    </NoLocationsGate>
  )
}

function ShoppingIndex() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const navigate = useNavigate()
  const { sort, dir } = Route.useSearch()

  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()

  const { data: allCarts = [] } = useAllActiveCarts()
  const { data: vendors = [] } = useVendors()
  const { data: items = [] } = useItems()
  const vendorCartCounts = useVendorCartCounts()
  const { data: lastPurchasedByVendor } = useLastPurchasedByVendor()

  // Local mode: fan-out one TanStack Query per cart (reads from Dexie)
  const cartItemResults = useQueries({
    queries: allCarts.map((cart) => ({
      queryKey: ['cart', cart.id, 'items'],
      queryFn: () => getCartItems(cart.id),
      enabled: !isCloud,
    })),
  })

  // Cloud mode: fetch all cart items in one Apollo query, then group by cartId.
  // Using allCartItems (vs. per-cart cartItems) avoids an N+1 fan-out and ensures
  // every vendor card reflects its own cart, not the first cart's items.
  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from, so the vendor cards
  // would show the cart contents this device last saw. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const { data: allCartItemsData } = useAllCartItemsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })
  const cloudCartItemsGrouped = new Map<
    string,
    { id: string; cartId: string; itemId: string; quantity: number }[]
  >()
  if (isCloud && allCartItemsData?.allCartItems) {
    for (const ci of allCartItemsData.allCartItems) {
      const group = cloudCartItemsGrouped.get(ci.cartId) ?? []
      group.push(ci)
      cloudCartItemsGrouped.set(ci.cartId, group)
    }
  }

  const cartItemsMap = new Map(
    isCloud
      ? allCarts.map((cart) => [
          cart.id,
          cloudCartItemsGrouped.get(cart.id) ?? [],
        ])
      : allCarts.map((cart, i) => [cart.id, cartItemResults[i]?.data ?? []]),
  )

  function cartForVendor(vendorId: string | null) {
    // ONE id shape in BOTH modes since PR 3b re-keyed the cloud `Cart`:
    // `${locationId}:${vendorId | 'no-vendor'}`. Cloud used to key carts bare
    // (`'no-vendor'` / `<vendorId>`), which is why this used to branch.
    return allCarts.find((c) => c.id === cartIdFor(activeLocationId, vendorId))
  }

  function statsForVendor(vendorId: string | null) {
    const cart = cartForVendor(vendorId)
    if (!cart) return { checkedCount: 0, totalQuantity: 0 }
    const cartItems = cartItemsMap.get(cart.id) ?? []
    // Scope to items that belong to this vendor — matches what the cart page shows.
    // Without this, a cart with items spanning multiple vendors (e.g. imported from a
    // pre-vendor-carts backup) would show inflated counts on the no-vendor card.
    const scoped = cartItems.filter((ci) => {
      const item = items.find((i) => i.id === ci.itemId)
      if (!item) return false
      return vendorId === null
        ? !(item.vendorIds ?? []).length
        : (item.vendorIds ?? []).includes(vendorId)
    })
    return {
      checkedCount: scoped.filter((ci) => ci.quantity > 0).length,
      totalQuantity: scoped.reduce((sum, ci) => sum + ci.quantity, 0),
    }
  }

  // No-vendor card mirrors useVendorCartCounts()'s location-scoping, which has
  // no mode branch since PR 3b — a cloud cart is per location now, so the count
  // matches what the card opens onto in both modes.
  const noVendorItems = items.filter((i) => !(i.vendorIds ?? []).length)
  const noVendorScopedItems = noVendorItems.filter(isStockedHere)
  const noVendorCount = noVendorScopedItems.length
  const noVendorInactiveCount =
    noVendorScopedItems.filter(isInactiveHere).length
  // The no-vendor bucket's zero is ambiguous: it means either nothing is
  // unfiled anywhere (genuinely empty — stay hidden) or unfiled items exist but
  // are stocked in other locations (render, below the divider).
  const hasNoVendorItemsAnywhere = noVendorItems.length > 0
  const noVendorSinks = hasNoVendorItemsAnywhere && noVendorCount === 0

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
  // location-scoped, and a vendor with nothing stocked here has no map entry at
  // all — hence the `?? 0`.
  //
  // BOTH MODES since PR 3b. Cloud used to skip the partition entirely
  // (`!isCloud && ...`), because a cloud `Cart` had no `locationId` and
  // `useVendorCartCounts()` kept a global tally there — partitioning would have
  // split on a number that was not location-scoped. PR 3a added the column and
  // PR 3b re-keyed `Cart.id`, so that count is location-scoped in cloud too.
  //
  // Partitioning with two filters rather than a sort key: filter preserves
  // relative order, so the user's chosen sort survives within each half instead
  // of being overridden by a stocked-ness primary key.
  const isUnstockedHere = (vendorId: string) =>
    (vendorCartCounts.get(vendorId)?.count ?? 0) === 0
  const stockedVendors = sortedVendors.filter((v) => !isUnstockedHere(v.id))
  const unstockedVendors = sortedVendors.filter((v) => isUnstockedHere(v.id))
  const unstockedGroupCount = unstockedVendors.length + (noVendorSinks ? 1 : 0)

  const renderVendorCard = (vendor: Vendor) => {
    const availableCount = vendorCartCounts.get(vendor.id)?.count ?? 0
    const { checkedCount, totalQuantity } = statsForVendor(vendor.id)
    return (
      <VendorCartCard
        key={vendor.id}
        vendorName={displayName(vendor)}
        checkedCount={checkedCount}
        totalQuantity={totalQuantity}
        availableCount={availableCount}
        inactiveCount={vendorCartCounts.get(vendor.id)?.inactiveCount ?? 0}
        onClick={() =>
          navigate(
            // biome-ignore lint/suspicious/noExplicitAny: TanStack Router requires this cast for dynamic routes
            {
              to: '/shopping/$vendorId',
              params: { vendorId: vendor.id },
            } as any,
          )
        }
      />
    )
  }

  const renderNoVendorCard = () => {
    const { checkedCount, totalQuantity } = statsForVendor(null)
    return (
      <VendorCartCard
        key="no-vendor"
        vendorName={t('shopping.noVendor')}
        isNoVendor
        checkedCount={checkedCount}
        totalQuantity={totalQuantity}
        availableCount={noVendorCount}
        inactiveCount={noVendorInactiveCount}
        onClick={() =>
          navigate(
            // biome-ignore lint/suspicious/noExplicitAny: TanStack Router requires this cast for dynamic routes
            {
              to: '/shopping/$vendorId',
              params: { vendorId: 'no-vendor' },
            } as any,
          )
        }
      />
    )
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <Toolbar>
        <LocationSwitcher className="lg:hidden" />
        <div className="flex items-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="neutral-ghost" className="px-2 font-normal">
                {t(`shopping.cartList.sort.${sort}`)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                className={sort === 'recent' ? 'bg-background-elevated' : ''}
                onClick={() =>
                  navigate({
                    to: '/shopping',
                    search: { sort: 'recent', dir },
                    replace: true,
                  })
                }
              >
                {t('shopping.cartList.sort.recent')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className={sort === 'alpha' ? 'bg-background-elevated' : ''}
                onClick={() =>
                  navigate({
                    to: '/shopping',
                    search: { sort: 'alpha', dir },
                    replace: true,
                  })
                }
              >
                {t('shopping.cartList.sort.alpha')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className={sort === 'count' ? 'bg-background-elevated' : ''}
                onClick={() =>
                  navigate({
                    to: '/shopping',
                    search: { sort: 'count', dir },
                    replace: true,
                  })
                }
              >
                {t('shopping.cartList.sort.count')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size="icon"
            variant="neutral-ghost"
            aria-label={dir === 'asc' ? t('common.asc') : t('common.desc')}
            onClick={() =>
              navigate({
                to: '/shopping',
                search: { sort, dir: dir === 'asc' ? 'desc' : 'asc' },
                replace: true,
              })
            }
          >
            {dir === 'asc' ? <ArrowUp /> : <ArrowDown />}
          </Button>
        </div>
      </Toolbar>
      <div className="overflow-y-auto divide-y divide-accessory-default">
        {stockedVendors.map(renderVendorCard)}
        {hasNoVendorItemsAnywhere && !noVendorSinks && renderNoVendorCard()}
        {unstockedGroupCount > 0 && (
          <ListSectionDivider>
            {t('common.notStockedHere', { count: unstockedGroupCount })}
          </ListSectionDivider>
        )}
        {unstockedVendors.map(renderVendorCard)}
        {noVendorSinks && renderNoVendorCard()}
      </div>
    </div>
  )
}
