import { useQueries } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NoLocationsGate } from '@/components/location/NoLocationsGate'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { NoteMark } from '@/components/notes/NoteMark'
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
import { useAllActiveCarts, useItems } from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useDataMode } from '@/hooks/useDataMode'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useNotedTargets, useNotesPanel } from '@/hooks/useNotesPanel'
import { useListScrollRestoration } from '@/hooks/useScrollRestoration'
import { useShoppingCartList } from '@/hooks/useShoppingCartList'
import { useVendors } from '@/hooks/useVendors'
import { parseShoppingListSearch } from '@/lib/shoppingListSort'
import { cartIdFor, noteTargetOfGroup, type Vendor } from '@/types'

export const Route = createFileRoute('/shopping/')({
  component: ShoppingIndexRoute,
  validateSearch: parseShoppingListSearch,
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
  const locationName = useActiveLocationName()
  const displayName = useDisplayName()
  const navigate = useNavigate()
  const { sort, dir } = Route.useSearch()

  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { activeLocationId } = useActiveLocation()

  const { data: allCarts = [] } = useAllActiveCarts()
  // The location note (notes design 10.3): the button in the toolbar, the
  // panel under it. A cart card shows the note mark when its cart note (the
  // location x vendor note, L2) exists at THIS location (T17).
  const notes = useNotesPanel([
    {
      target: { kind: 'location' },
      heading: <NoteHeading target={{ kind: 'location' }} />,
    },
  ])
  const hasNote = useNotedTargets()
  const markFor = (vendorId: string | null) =>
    hasNote(noteTargetOfGroup('vendor', vendorId)) ? <NoteMark /> : undefined
  const { data: items = [], isLoading: itemsLoading } = useItems()
  const { isLoading: vendorsLoading } = useVendors()
  // The cards, in the list order (`hooks/useShoppingCartList.ts`). The cart
  // page's switcher reads the same entries, so the two orders cannot drift.
  const { entries, noVendorCount, noVendorInactiveCount, vendorCartCounts } =
    useShoppingCartList(sort, dir)
  // Keeps the list where it was when a cart page's Back (or the browser
  // Back) brings the person here again. The cards need the vendors and the
  // items, so the restore waits for both. One key for every sort: a sort
  // change replaces the URL in place and must not jump to another slot.
  const scrollRef = useListScrollRestoration(
    'shopping-list',
    !itemsLoading && !vendorsLoading,
  )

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

  const stockedHalf = entries.filter((e) => e.stockedHere)
  const unstockedHalf = entries.filter((e) => !e.stockedHere)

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
        mark={markFor(vendor.id)}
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
        mark={markFor(null)}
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
      <div>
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
          <div className="flex-1" />
          {notes.button}
          {/* The vendor settings list: the same icon-only link as the cart's
            vendor settings link (owner request 2026-12-06). The LAST control
            of the row. The page lists every vendor's cart, so it links to the
            list, not one vendor. Every role sees it: the list is read-only for
            a household member. */}
          <Link
            to="/settings/household/vendors"
            aria-label={t('settings.vendors.manage')}
          >
            <Button
              variant="neutral-ghost"
              size="icon"
              tabIndex={-1}
              aria-hidden={true}
            >
              <Settings />
            </Button>
          </Link>
        </Toolbar>
        {notes.panel}
      </div>
      <div
        ref={scrollRef}
        data-testid="shopping-list-scroll"
        className="overflow-y-auto divide-y divide-accessory-default"
      >
        {stockedHalf.map((e) =>
          e.vendor ? renderVendorCard(e.vendor) : renderNoVendorCard(),
        )}
        {unstockedHalf.length > 0 && (
          <ListSectionDivider>
            {t('common.notStockedHere', {
              count: unstockedHalf.length,
              location: locationName,
            })}
          </ListSectionDivider>
        )}
        {unstockedHalf.map((e) =>
          e.vendor ? renderVendorCard(e.vendor) : renderNoVendorCard(),
        )}
      </div>
    </div>
  )
}
