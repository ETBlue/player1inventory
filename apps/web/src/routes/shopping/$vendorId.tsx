import {
  createFileRoute,
  Link,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  Loader2,
  Settings,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import { ItemSearchTail } from '@/components/item/ItemSearchTail'
import {
  NewItemDialog,
  useAddItemDialog,
} from '@/components/item/NewItemDialog'
import { NoLocationsGate } from '@/components/location/NoLocationsGate'
import {
  PlaceChoiceList,
  type PlaceChoiceRow,
} from '@/components/location/PlaceChoiceList'
import { ActiveSubLocationViewMenu } from '@/components/location/SubLocationViewMenu'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { EmptyState } from '@/components/shared/EmptyState'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { CartAmountDialog } from '@/components/shopping/CartAmountDialog'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  useAbandonCart,
  useAddToCart,
  useCartItems,
  useCheckout,
  useItemsInView,
  useRemoveFromCart,
  useTags,
  useTagTypes,
  useUpdateCartItem,
  useUpdateItem,
  useVendorCart,
  useVendors,
} from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import {
  useActiveLocationRights,
  useCreateHere,
} from '@/hooks/useActiveLocationRights'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useItemSearchTailWiring } from '@/hooks/useItemSearchTailWiring'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useLocationNotes } from '@/hooks/useLocationNotes'
import { useLocationNotesPlace, useNotesPanel } from '@/hooks/useNotesPanel'
import { useRecipes } from '@/hooks/useRecipes'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { isCartChangedError } from '@/hooks/useShoppingCart'
import { useShoppingCartList } from '@/hooks/useShoppingCartList'
import { useShowStock } from '@/hooks/useShowStock'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { rowNameIncludes } from '@/lib/catalogNameRows'
import { namesOrLegacy } from '@/lib/catalogRows'
import { switcherEntry } from '@/lib/entitySwitcherGroups'
import {
  filterItems,
  filterItemsByConsumable,
  filterItemsByRecipes,
} from '@/lib/filterUtils'
import { aboutOf, cartAboutOf } from '@/lib/noteAbout'
import { isInactiveHere, isStockedHere } from '@/lib/quantityUtils'
import { showSaveError } from '@/lib/saveError'
import { loadNavigationHistory } from '@/lib/sessionStorage'
import {
  CART_BACK_FALLBACK,
  shoppingListSortForBack,
} from '@/lib/shoppingListSort'
import { sortItems } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import { checkoutPlaces } from '@/lib/treePlaces'
import {
  isBeingBought,
  noteTargetKey,
  noteTargetOfGroup,
  type PantryItem,
  PURCHASE_LOG_KEY,
  type PurchaseLogParams,
} from '@/types'

export const Route = createFileRoute('/shopping/$vendorId')({
  component: VendorCartRoute,
})

// Households H5 task F.7: with no location, the page is not rendered at all
// (`NoLocationsGate`), so none of its location-scoped reads run.
function VendorCartRoute() {
  const { vendorId } = Route.useParams()
  return (
    <NoLocationsGate>
      {/* Keyed by the vendor id: the title's switcher moves from one cart to
          another on this same route, and a new cart must start clean (open
          dialogs, pending rows). */}
      <VendorCart key={vendorId} />
    </NoLocationsGate>
  )
}

function VendorCart() {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  const displayName = useDisplayName()
  // A cart row's unit in the app language; with none, "pack" / 包
  const { packageUnit: packageUnitOf } = useUnitName()
  const language = useAppLanguage()
  // Households H5: creating from search needs the catalog AND the location
  // right; quick update and the cart need the location right (task F.6).
  const { canCreate, createReadOnlyNote } = useCreateHere()
  const { canEditHere, isViewerHere } = useActiveLocationRights()
  // The disabled cart controls name the view-only note in
  // `aria-describedby`. Only for a KNOWN viewer: the note renders only then,
  // and an id that names nothing tells a screen reader nothing.
  const viewOnlyNoteId = useId()
  const navigate = useNavigate()
  // Back returns to the Shopping list the user came from, with its sort and
  // direction (`backTarget`, `lib/backTarget.ts`). With no such page in the
  // history, it opens the list sorted by recent, as before.
  const { goBack } = useAppNavigation(CART_BACK_FALLBACK)
  const { vendorId: vendorIdParam } = Route.useParams()
  const cartVendorId: string | null =
    vendorIdParam === 'no-vendor' ? null : vendorIdParam
  // The switcher's carts: the Shopping list Back goes to, in its sort. The
  // history is read on each render; the tracker writes it after each visit.
  const currentUrl = useRouterState({
    select: (s) => s.location.pathname + (s.location.searchStr ?? ''),
  })
  const listSort = shoppingListSortForBack(loadNavigationHistory(), currentUrl)
  const cartList = useShoppingCartList(listSort.sort, listSort.dir)

  // On the total view (sub-locations plan PR W2b, design 4.4) an item
  // stocked anywhere in the tree is its total line, with its places
  const {
    data: items = [],
    isLoading,
    refetch: refetchItems,
  } = useItemsInView()
  const showStock = useShowStock()
  const { data: tags = [], isLoading: isTagsLoading } = useTags()
  const { data: tagTypes = [], isLoading: isTagTypesLoading } = useTagTypes()
  const { data: vendors = [] } = useVendors()
  const { data: cart, isLoading: isCartLoading } = useVendorCart(cartVendorId)
  const { data: cartItems = [] } = useCartItems(cart?.id)
  const addToCart = useAddToCart()
  const updateCartItem = useUpdateCartItem()
  const removeFromCart = useRemoveFromCart()
  const checkout = useCheckout()
  const abandonCart = useAbandonCart()

  const vendor = vendors.find((v) => v.id === cartVendorId)

  // Create from search opens Add Item (search Create design,
  // docs/features/items/2026-12-04-search-create-add-item-design.md). As
  // before: the item is stocked here and gets this cart's vendor; it is not
  // put into the cart.
  const addItemDialog = useAddItemDialog()
  const updateItem = useUpdateItem()

  const [showAbandonDialog, setShowAbandonDialog] = useState(false)
  const [showCheckoutDialog, setShowCheckoutDialog] = useState(false)
  // "Clear the note" in the checkout confirm: UNCHECKED each time it opens
  // (notes design L11, owner answer 19). The cart note is also the Pantry
  // vendor view's note, so keeping it is the safe default.
  // Ticked: the `updatedAt` of the note shown when the box was ticked; the
  // checkout clears the note only if it is still that one.
  const [clearNoteAt, setClearNoteAt] = useState<Date | null>(null)
  const clearNoteId = useId()
  // The place the person picked for a line in the checkout confirm (item id
  // → location id; sub-locations plan PR W2b, Q55). Cleared each time the
  // confirm opens, so the default shows again.
  const [checkoutPicks, setCheckoutPicks] = useState<Record<string, string>>({})

  // The notes of the cart page (notes design 10.3, L2): the location note,
  // then the cart note, which IS the location x vendor note. The No vendor
  // cart ('no-vendor') maps to vendor:none, the note of the Pantry
  // "No vendor" view too (L3, T13).
  const { activeLocationId, activeLocation } = useActiveLocation()
  const cartNoteTarget = noteTargetOfGroup('vendor', vendorIdParam)
  const locationPlace = useLocationNotesPlace()
  const notes = useNotesPanel([
    locationPlace,
    {
      target: cartNoteTarget,
      heading: (
        <NoteHeading
          target={cartNoteTarget}
          name={vendor ? displayName(vendor) : t('shopping.noVendor')}
        />
      ),
      // The vendor's description and links; none for the No vendor cart (P4)
      // and the cart's own (the branch and its address), after it. The No
      // vendor cart has none (cart description design Q1).
      about: [
        vendor ? aboutOf(vendor, displayName(vendor)) : undefined,
        vendor && activeLocation
          ? cartAboutOf(
              cart,
              { vendor: displayName(vendor), location: activeLocation.name },
              t,
            )
          : undefined,
      ],
    },
  ])
  const { data: locationNotes } = useLocationNotes(
    activeLocationId || undefined,
  )
  const cartNote = locationNotes?.get(noteTargetKey(cartNoteTarget))
  // Another person changed (or cleared) the note while the box was ticked:
  // the dialog now shows their note, so untick. The person must tick again
  // to clear it (review of PR 7; L9, L11).
  if (
    clearNoteAt !== null &&
    cartNote?.updatedAt.getTime() !== clearNoteAt.getTime()
  ) {
    setClearNoteAt(null)
  }
  const [pendingItemIds, setPendingItemIds] = useState<Set<string>>(new Set())
  const [isCheckoutRefetching, setIsCheckoutRefetching] = useState(false)
  // The open `CartAmountDialog`, or null. It opens only for a row already in
  // the cart. `initialAmount` is read once, when it opens, so a live update to
  // the row does not reset what the user typed.
  const [amountDialog, setAmountDialog] = useState<{
    itemId: string
    initialAmount: number
  } | null>(null)

  const { data: recipes = [], isLoading: isRecipesLoading } = useRecipes()

  // A cart sorts by stock by default, low stock on top. With `'asc'` (the
  // direction `useSortFilter` starts at), `'stock'` puts items below their
  // refill level first, then items at it, then the rest (`sortItems`). A choice
  // saved in `localStorage['shopping-sort-prefs']` still wins.
  const { sortBy, sortDirection, setSortBy, setSortDirection } = useSortFilter(
    'shopping',
    { defaultSortBy: 'stock' },
  )
  const {
    search,
    setSearch,
    filterState,
    selectedRecipeIds,
    consumableFilter,
    trackingUnitFilter,
  } = useUrlSearchAndFilters()

  const allDataLoaded =
    !isLoading && !isTagsLoading && !isTagTypesLoading && !isRecipesLoading
  const scrollRef = useRef<HTMLDivElement>(null)
  const { restoreScroll } = useScrollRestoration(currentUrl, scrollRef)
  useEffect(() => {
    if (allDataLoaded) restoreScroll()
  }, [allDataLoaded, restoreScroll])

  const cartItemMap = new Map(cartItems.map((ci) => [ci.itemId, ci]))

  const {
    quantities: allQuantities,
    expiryDates: allExpiryDates,
    purchaseDates: allPurchaseDates,
  } = useItemSortData(items)

  // R4: scope this page to items stocked in the active location, matching
  // both the vendor cart card and the pantry (getStockedItems). useItems()
  // joins every global item against the active location's ItemStock, so an
  // item not stocked here arrives as ZERO_STOCK (targetQuantity: 0, no
  // `isActive`, no stockId) — it reads as inactive, so it is
  // indistinguishable from a real inactive item unless stockId is checked. An item with no ItemStock row here has nothing to check out
  // against, so listing it on this page was always the anomaly.
  //
  // BOTH MODES since PR 3b. Cloud used to bypass this gate because of the
  // CART, not the item: a cloud `Cart` had no `locationId`, so this page's
  // cart held items stocked in other locations and gating the list would have
  // hidden rows the cart genuinely contained. PR 3a added the column and PR 3b
  // re-keyed `Cart.id` to `${locationId}:${vendorId | 'no-vendor'}`, so the
  // cart this page opens is one location's cart in both modes.
  //
  // Memoized because its identity feeds `inGroupIds` below, which is a
  // dependency of the search tail's derivation.
  const vendorScopedItems: PantryItem[] = useMemo(
    () =>
      (cartVendorId === null
        ? items.filter((i) => !(i.vendorIds ?? []).length)
        : items.filter((i) => (i.vendorIds ?? []).includes(cartVendorId))
      ).filter(isStockedHere),
    [items, cartVendorId],
  )

  const searchedItems = vendorScopedItems.filter((item) =>
    rowNameIncludes(item, search),
  )

  // The ids this page ALREADY renders — already location-scoped. An item
  // carrying this vendor but stocked elsewhere is deliberately absent, so the
  // tail sees it as "not stocked here" and one press promotes it straight into
  // the list above (no vendor step left to take — it already has the vendor).
  const inGroupIds = useMemo(
    () => new Set(vendorScopedItems.map((i) => i.id)),
    [vendorScopedItems],
  )

  const tagFiltered = filterItems(vendorScopedItems, filterState, tags)
  const filteredItems = filterItemsByTrackingUnit(
    filterItemsByConsumable(
      filterItemsByRecipes(tagFiltered, selectedRecipeIds, recipes),
      consumableFilter,
    ),
    trackingUnitFilter,
  )

  // The Effects axis is the last step of Branch B: one list (owner review of
  // PR #707, round 2)
  const effect = useEffectFilter()
  const displayItems = search.trim()
    ? searchedItems
    : effect.filter(filteredItems)

  const cartSectionItems = sortItems(
    displayItems.filter((item) => cartItemMap.has(item.id)),
    allQuantities ?? new Map(),
    allExpiryDates ?? new Map(),
    allPurchaseDates ?? new Map(),
    sortBy,
    sortDirection,
    language,
  )

  const pendingItems = sortItems(
    displayItems.filter((item) => !cartItemMap.has(item.id)),
    allQuantities ?? new Map(),
    allExpiryDates ?? new Map(),
    allPurchaseDates ?? new Map(),
    sortBy,
    sortDirection,
    language,
  )

  // Bucket 2's action on a real vendor cart. The no-vendor cart gets a NOTE
  // instead (see `renderVendorsNote` below): its group is "items with no
  // vendor at all", so an "apply" there would mean stripping every vendor from
  // the item — destructive, not additive, and the opposite of every other
  // bucket-2 action in the feature.
  async function handleApplyVendor(item: PantryItem) {
    if (!cartVendorId) return
    await updateItem.mutateAsync({
      id: item.id,
      updates: { vendorIds: [...(item.vendorIds ?? []), cartVendorId] },
    })
  }

  // The no-vendor cart's bucket 2 is inert but never silent: each row says
  // which vendor groups already hold the item. Vendor names render as stored
  // (`normal-case`) — they are user-specified and may use intentional casing.
  const renderVendorsNote = (item: PantryItem) => (
    <span className="normal-case">
      {t('items.searchTail.inVendors', {
        vendors: vendors
          .filter((v) => (item.vendorIds ?? []).includes(v.id))
          .map((v) => displayName(v))
          .join(', '),
      })}
    </span>
  )

  // Tail rows are not cart rows: no checkbox, and for a not-stocked-here item
  // no stock rendering at all — its joined stock is ZERO_STOCK, so a quantity,
  // progress bar or inactive dimming would report a location it is not in.
  //
  // No `mode` prop — deliberately left at the 'pantry' default. `mode="shopping"`
  // would set isAmountControllable, which (a) trips ItemCard's dev warning
  // "controlAmount requires onAmountChange" on every tail row, since no
  // onAmountChange is passed here, and (b) reserves a `mr-28` right inset for
  // amount controls that can never render on a tail row (they require
  // isChecked). In ItemSearchTail's layout the action button sits outside the
  // card, so that lane would just be dead space. Do not add it back in PRs B/C.
  function renderTailItemCard(item: PantryItem) {
    return (
      <ItemCard
        // Bucket-3 rows (NOT stocked here) are absent from the sort-data
        // source, so this is `undefined` for them. That matches what the
        // old per-card query returned — no stock here means no purchase
        // here — and the expiry chip is hidden anyway, because it also
        // requires `currentQuantity > 0`.
        lastPurchaseDate={allPurchaseDates?.get(item.id)}
        item={item}
        tags={tags.filter((t) => item.tagIds.includes(t.id))}
        tagTypes={tagTypes}
        showTags={false}
        showTagSummary={false}
        showStock={showStock(item)}
      />
    )
  }

  // The wiring hook owns deriving the two buckets (useItemSearchTail), the
  // one-mutation-at-a-time pending id, gating bucket 3's "Add to <location>"
  // action on a resolved active location, and applying this page's sort to
  // both buckets — the tail is part of this list, not a separate widget.
  //
  // The no-vendor cart's groupNote-vs-groupAction choice stays here: the
  // no-vendor cart always gets `groupNote`, a real vendor cart only gets
  // `groupAction` once `vendor` has resolved — its name is in the button
  // label, and a vendor.name of '' would render "Apply " while pressing it
  // appends a nonexistent id. When cartVendorId is set but `vendor` has not
  // resolved yet (or the vendor was deleted), neither is passed, so section 2
  // is simply absent for that render — the unresolved/deleted-vendor window.
  const { tailProps, hasTail, hasExactGlobalMatch } = useItemSearchTailWiring({
    inGroupIds,
    query: search,
    renderItem: renderTailItemCard,
    sortTail: (list) =>
      sortItems(
        list,
        allQuantities ?? new Map(),
        allExpiryDates ?? new Map(),
        allPurchaseDates ?? new Map(),
        sortBy,
        sortDirection,
        language,
      ),
    ...(cartVendorId !== null && vendor
      ? {
          groupAction: {
            label: t('items.searchTail.applyVendor', {
              vendor: displayName(vendor),
            }),
            onAction: handleApplyVendor,
            icon: <ArrowUpFromLine />,
          },
        }
      : {}),
    ...(cartVendorId === null ? { groupNote: renderVendorsNote } : {}),
  })

  // `vendorScopedItems` is already filtered to stocked-here items (above) in
  // BOTH modes since PR 3b, so `isInactiveHere`'s `stockId` check is a no-op
  // here and this is equivalent to `isInactive` — reusing `isInactiveHere`
  // keeps the predicate consistent with the card and the pantry. Cloud used to
  // take a bare `isInactive` split, because its list above was not
  // stocked-here-filtered while the cart had no location.
  const isInactiveForDisplay = (item: PantryItem) => isInactiveHere(item)
  const activeCartItems = cartSectionItems.filter(
    (item) => !isInactiveForDisplay(item),
  )
  const inactiveCartItems = cartSectionItems.filter(isInactiveForDisplay)
  const activePendingItems = pendingItems.filter(
    (item) => !isInactiveForDisplay(item),
  )
  const inactivePendingItems = pendingItems.filter(isInactiveForDisplay)

  const cartTotal = cartItems
    .filter((ci) => {
      const item = items.find((i) => i.id === ci.itemId)
      if (!item) return false
      return cartVendorId === null
        ? !(item.vendorIds ?? []).length
        : (item.vendorIds ?? []).includes(cartVendorId)
    })
    .reduce((sum, ci) => sum + ci.quantity, 0)

  // What the cloud `checkout` is told: every row of this cart being bought
  // (`isBeingBought`, `quantity > 0`), with the amount this screen shows.
  // ALL of the cart's rows, not only the ones the vendor filter above keeps:
  // the server buys every row being bought and refuses with `CART_CHANGED`
  // when the list leaves one out. The server computes each log total itself
  // (households H3b task B.5); before that the page sent one total per item
  // (issue #336). Local `checkout` ignores this.
  //
  // On the total view each line also says where its new stock goes
  // (`checkoutPlaces`, Q55): the place with the item's target, or the place
  // the person picked in the confirm. Left out for the cart's own location,
  // so the own view sends what it always sent.
  const checkoutLines = cartItems.filter(isBeingBought).map((ci) => {
    const item = items.find((i) => i.id === ci.itemId)
    const places = item ? checkoutPlaces(item) : []
    const picked = checkoutPicks[ci.itemId]
    const place = places.some((p) => p.locationId === picked)
      ? picked
      : places[0]?.locationId
    return { ci, item, places, place }
  })
  const checkoutRows = checkoutLines.map(({ ci, place }) => ({
    cartItemId: ci.id,
    quantity: ci.quantity,
    ...(place && place !== activeLocationId ? { locationId: place } : {}),
  }))
  // The lines whose stock may go to more than one place: the confirm asks
  const checkoutChoiceRows: PlaceChoiceRow[] = checkoutLines.flatMap(
    ({ item, places, place }) =>
      item && place && places.length > 1
        ? [
            {
              id: item.id,
              itemLabel: displayName(item),
              value: place,
              options: places.map((p) => ({
                value: p.locationId,
                label: p.label,
              })),
            },
          ]
        : [],
  )

  function handleToggleCart(item: PantryItem) {
    const ci = cartItemMap.get(item.id)
    const clearPending = () =>
      setPendingItemIds((prev) => {
        const s = new Set(prev)
        s.delete(item.id)
        return s
      })
    // Before, a failed write only cleared the pending row and said nothing
    const failed = (err: unknown) => {
      clearPending()
      showSaveError(err)
    }
    if (ci) {
      setPendingItemIds((prev) => new Set(prev).add(item.id))
      removeFromCart.mutate(ci.id, {
        onSuccess: clearPending,
        onError: failed,
      })
    } else if (cart) {
      // Ticking adds ONE pack at once, with no dialog (owner request
      // 2026-11-30). The amount button opens the dialog for any other amount.
      // The row stays pending until the cart rows are read again:
      // `useAddToCart` resolves only after that read, so there is no moment
      // where the row is enabled and still unticked, and a fast second tap
      // cannot add a second pack.
      setPendingItemIds((prev) => new Set(prev).add(item.id))
      addToCart.mutate(
        { cartId: cart.id, itemId: item.id, quantity: 1 },
        { onSuccess: clearPending, onError: failed },
      )
    }
  }

  // ONE request per Save, whatever the amount. It rejects on a failure, so
  // the dialog stays open and shows the error itself.
  async function handleSaveAmount(amount: number) {
    if (!amountDialog) return
    const ci = cartItemMap.get(amountDialog.itemId)
    if (ci) {
      await updateCartItem.mutateAsync({ cartItemId: ci.id, quantity: amount })
    } else if (cart) {
      // The row was removed elsewhere while the dialog was open (a live
      // update). Add it again with the typed amount, so it is not lost.
      // `addToCart` is an upsert: if the row came back in the meantime, it
      // ADDS this amount to it.
      await addToCart.mutateAsync({
        cartId: cart.id,
        itemId: amountDialog.itemId,
        quantity: amount,
      })
    }
    setAmountDialog(null)
  }

  const amountDialogItem = amountDialog
    ? vendorScopedItems.find((i) => i.id === amountDialog.itemId)
    : undefined

  function renderItemCard(item: PantryItem) {
    const ci = cartItemMap.get(item.id)
    const itemTags = tags.filter((t) => item.tagIds.includes(t.id))
    return (
      <div key={item.id}>
        <ItemCard
          lastPurchaseDate={allPurchaseDates?.get(item.id)}
          item={item}
          tags={itemTags}
          tagTypes={tagTypes}
          mode="shopping"
          showTags={false}
          showTagSummary={false}
          isChecked={!!ci}
          // A location viewer sees what is in the cart and how much, but
          // cannot change it (households H5 task F.6)
          disabled={pendingItemIds.has(item.id) || !cart || !canEditHere}
          // and is told why: the controls point at the view-only note
          controlsDescribedBy={isViewerHere ? viewOnlyNoteId : undefined}
          isPending={pendingItemIds.has(item.id)}
          {...(ci ? { controlAmount: ci.quantity } : {})}
          onCheckboxToggle={() => handleToggleCart(item)}
          amountUnit={packageUnitOf(item)}
          effect={effect.entryOf(item.id)}
          onAmountEdit={() => {
            if (!ci) return
            setAmountDialog({
              itemId: item.id,
              initialAmount: ci.quantity,
            })
          }}
        />
      </div>
    )
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <ListHeaderRows
        row1={
          <>
            <LocationSwitcher className="lg:hidden" />
            <Button
              size="icon"
              variant="neutral-ghost"
              className="-mx-1 lg:w-auto lg:px-3"
              aria-label={t('common.goBack')}
              onClick={goBack}
              icon={<ArrowLeft />}
            >
              <span className="hidden lg:inline">{t('common.goBack')}</span>
            </Button>
            {/* The page h1. On a phone this page is full-screen (no bottom
                bar, `isFullscreenPage`), so `Layout` drops its sr-only
                app-name h1 and this is the only one. Preflight gives an h1
                the inherited size and weight, so it looks like the span it
                was before 2026-12-05. */}
            {/* The title is an entity switcher: the vendor name opens the other
                carts, in the order of the Shopping list Back goes to (design
                docs/global/navigation/2026-12-05-entity-switcher-design.md).
                A pick REPLACES the history entry, so Back still goes to the
                list. */}
            {/* `w-0` with `flex-1`: the h1 takes the free space and the name
                truncates. Without it the name's full width counts as the
                row's smallest width, so on a 320 px phone the main column
                grew past the screen and Done was cut off (measured
                2026-12-06, with the settings link added). */}
            <h1
              aria-live="polite"
              aria-atomic="true"
              className="flex-1 min-w-0 w-0"
            >
              <EntitySwitcher
                kind="cart"
                currentId={vendorIdParam}
                currentLabel={
                  vendor ? displayName(vendor) : t('shopping.noVendor')
                }
                groups={[
                  {
                    id: 'all',
                    entries: cartList.entries.map((entry) =>
                      entry.vendor
                        ? switcherEntry(entry.vendor, displayName)
                        : { id: entry.id, label: t('shopping.noVendor') },
                    ),
                  },
                ]}
                onSelect={(id) =>
                  navigate({
                    to: '/shopping/$vendorId',
                    params: { vendorId: id },
                    replace: true,
                  })
                }
                nameClassName="normal-case"
              />
            </h1>
            <span
              aria-live="polite"
              aria-atomic="true"
              className="text-sm whitespace-nowrap"
            >
              {t('shopping.toolbar.cartCount', { count: cartTotal })}
            </span>
            {/* No abandon and no checkout for a location viewer (H5 task F.6) */}
            {canEditHere && cartItems.length > 0 && (
              <>
                <Button
                  size="icon"
                  variant="destructive-ghost"
                  className="lg:w-auto lg:px-3"
                  onClick={() => setShowAbandonDialog(true)}
                  icon={<X />}
                  aria-label={t('common.cancel')}
                >
                  <span className="hidden lg:inline">{t('common.cancel')}</span>
                </Button>
                <Button
                  size="icon"
                  className="lg:w-auto lg:px-3"
                  disabled={
                    isCartLoading || !cartItems.some((ci) => ci.quantity > 0)
                  }
                  onClick={() => {
                    setClearNoteAt(null)
                    setCheckoutPicks({})
                    setShowCheckoutDialog(true)
                  }}
                  icon={<Check />}
                  aria-label={t('common.done')}
                >
                  <span className="hidden lg:inline">{t('common.done')}</span>
                </Button>
              </>
            )}
            {/* Only on a location with sub-locations (design 4.3) */}
            <ActiveSubLocationViewMenu />
            {notes.button}
            {/* The vendor's settings page: the same icon link as the Pantry
                vendor view (owner request 2026-12-06). The LAST control of
                the row, after Cancel and Done (owner request, the same day),
                so the Tab order ends on it too. The no-vendor cart has no
                vendor, so no link. Every role sees it: the settings page is
                read-only for a household member. */}
            {cartVendorId !== null && (
              <Link
                to="/settings/household/vendors/$id"
                params={{ id: cartVendorId }}
                aria-label={t('pantry.detail.vendorSettings')}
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
            )}
          </>
        }
        // Between row 1 and row 2, with one line under it (toolbar line gaps
        // follow-up). Row 1 draws its own line above it.
        note={
          isViewerHere && (
            <ReadOnlyNote
              id={viewOnlyNoteId}
              text={t('common.locationViewOnly', { location: locationName })}
            />
          )
        }
        // The open notes panel lies over the page, right under row 1: it
        // does not push the cart down (follow-ups after #570)
        overlay={notes.panel}
        row2={
          <ItemListToolbar
            variant="row2"
            sortBy={sortBy}
            sortDirection={sortDirection}
            onSortChange={(f, d) => {
              setSortBy(f)
              setSortDirection(d)
            }}
            items={vendorScopedItems}
            recipes={recipes}
            onCreateFromSearch={
              // Creating here also stocks the item here: a catalog right AND a
              // location right (households H5 tasks F.5 and F.6). No button,
              // no Enter, and a note that says why.
              canCreate ? addItemDialog.openWith : undefined
            }
            createReadOnlyNote={
              // A viewer already sees the same reason above the list
              isViewerHere ? undefined : createReadOnlyNote
            }
            hasExactMatch={hasExactGlobalMatch}
          />
        }
      />
      <div
        ref={scrollRef}
        className="relative overflow-y-auto [container-type:size]"
      >
        {cartSectionItems.length > 0 && (
          <>
            <div className="space-y-px">
              {activeCartItems.map((item) => (
                <div key={item.id} className="bg-background-surface">
                  {renderItemCard(item)}
                </div>
              ))}
              {inactiveCartItems.map((item) => (
                <div key={item.id} className="bg-background-surface">
                  {renderItemCard(item)}
                </div>
              ))}
            </div>
            <div className="h-px bg-accessory-default" />
          </>
        )}

        {pendingItems.length > 0 && (
          <div className="space-y-px mb-4">
            {activePendingItems.map((item) => renderItemCard(item))}
            {inactivePendingItems.length > 0 && (
              <ListSectionDivider>
                {t('shopping.inactiveItems', {
                  count: inactivePendingItems.length,
                })}
              </ListSectionDivider>
            )}
            {inactivePendingItems.map((item) => renderItemCard(item))}
          </div>
        )}

        {search.trim() && <ItemSearchTail {...tailProps} />}

        {displayItems.length === 0 &&
          !hasTail &&
          (vendorScopedItems.length === 0 ? (
            <EmptyState
              title={t('shopping.empty.title')}
              description={t('shopping.empty.description')}
            />
          ) : search.trim() ? (
            // A search that finds nothing says so and names the query; the
            // filter message is only for filters (design guide *Patterns ›
            // Search*, *When nothing matches*)
            <SearchNoMatch
              query={search}
              searchLabel={t('itemListToolbar.searchPlaceholder')}
              onClear={() => setSearch('')}
            />
          ) : (
            <EmptyState
              title={t('shopping.emptyFiltered.title')}
              description={t('shopping.emptyFiltered.description')}
            />
          ))}

        {isCheckoutRefetching && (
          <div className="absolute inset-0 bg-overlay">
            <div className="sticky top-0 flex h-[100cqh] items-center justify-center">
              <Loader2 className="size-8 animate-spin text-foreground-muted" />
            </div>
          </div>
        )}
      </div>

      {amountDialogItem && amountDialog && (
        <CartAmountDialog
          key={amountDialog.itemId}
          item={amountDialogItem}
          initialAmount={amountDialog.initialAmount}
          onClose={() => setAmountDialog(null)}
          onSubmit={handleSaveAmount}
        />
      )}

      <AlertDialog open={showAbandonDialog} onOpenChange={setShowAbandonDialog}>
        <AlertDialogContent
          onEscapeKeyDown={(e) => {
            if (abandonCart.isPending) e.preventDefault()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('shopping.abandonDialog.title')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            {t('shopping.abandonDialog.description')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={abandonCart.isPending}>
              {t('common.back')}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              isLoading={abandonCart.isPending}
              onClick={async () => {
                if (cart) {
                  try {
                    await abandonCart.mutateAsync(cart.id)
                    navigate({
                      to: '/shopping',
                      search: { sort: 'recent', dir: 'desc' },
                      replace: true,
                    })
                    setShowAbandonDialog(false)
                  } catch (err) {
                    // The dialog stays open so the user can retry. Before,
                    // nothing on screen said the cart was not abandoned.
                    showSaveError(err)
                  }
                }
              }}
            >
              {t('common.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={showCheckoutDialog}
        onOpenChange={setShowCheckoutDialog}
      >
        <AlertDialogContent
          onEscapeKeyDown={(e) => {
            if (checkout.isPending) e.preventDefault()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('shopping.checkoutDialog.title')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            {t('shopping.checkoutDialog.description')}
          </AlertDialogDescription>
          {/* Where each line's new stock goes, when more than one place of
              the tree has the item's target (Q55) */}
          <PlaceChoiceList
            heading={t('shopping.checkoutDialog.places')}
            rows={checkoutChoiceRows}
            disabled={checkout.isPending}
            onChange={(itemId, locationId) =>
              setCheckoutPicks((prev) => ({ ...prev, [itemId]: locationId }))
            }
          />
          {/* The cart note and "Clear the note", unchecked (notes design
              10.4, L11). Only when the cart has a note here. */}
          {cartNote && (
            <div className="space-y-2">
              <div className="max-h-40 overflow-y-auto rounded-sm bg-background-elevated px-3 py-2">
                <p className="text-sm font-medium">
                  <NoteHeading
                    target={cartNoteTarget}
                    name={vendor ? displayName(vendor) : t('shopping.noVendor')}
                  />
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-foreground-muted">
                  {cartNote.text}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id={clearNoteId}
                  checked={clearNoteAt !== null}
                  disabled={checkout.isPending}
                  onCheckedChange={(v) =>
                    setClearNoteAt(v === true ? cartNote.updatedAt : null)
                  }
                />
                <label htmlFor={clearNoteId} className="text-sm">
                  {t('shopping.checkoutDialog.clearNote')}
                </label>
              </div>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={checkout.isPending}>
              {t('common.back')}
            </AlertDialogCancel>
            <Button
              isLoading={checkout.isPending}
              onClick={async () => {
                if (cart) {
                  // Data, not text (design 2026-11-25, inventory log
                  // layout): the vendor's id and a snapshot of its name,
                  // both `null` for the no-vendor cart. No `note`: the Log
                  // tab builds the label in the reader's language, with the
                  // vendor's CURRENT name while it still exists.
                  // Catalog names (plan task W.6): `vendorName` is the name
                  // this page shows (`displayName`, catalog names D.3), and
                  // `vendorNames` the whole map, which a deleted vendor's
                  // log row shows in the reader's language.
                  const logParams: PurchaseLogParams = {
                    vendorId: cartVendorId,
                    vendorName: vendor ? displayName(vendor) : null,
                    vendorNames: vendor
                      ? namesOrLegacy(vendor.names, vendor.name)
                      : null,
                  }
                  try {
                    await checkout.mutateAsync({
                      cartId: cart.id,
                      items: checkoutRows,
                      logKey: PURCHASE_LOG_KEY,
                      logParams,
                      // Only when ticked, with the time of the note shown
                      // when it was ticked: a note changed since stays (L11)
                      ...(clearNoteAt !== null
                        ? { clearNoteUpdatedAt: clearNoteAt }
                        : {}),
                    })
                    navigate({
                      to: '/shopping',
                      search: { sort: 'recent', dir: 'desc' },
                      replace: true,
                    })
                    setShowCheckoutDialog(false)
                  } catch (err) {
                    // The shared cart changed after this screen loaded (cloud
                    // only). `useCheckout` has already reloaded the cart's
                    // rows, so close the dialog and let the user check the
                    // cart again before retrying.
                    if (isCartChangedError(err)) {
                      setShowCheckoutDialog(false)
                      toast.error(t('shopping.cartChanged'))
                    } else {
                      // Any other failure: the dialog stays open so the user
                      // can retry. Before, nothing on screen said so.
                      showSaveError(err)
                    }
                    return
                  }
                  setIsCheckoutRefetching(true)
                  try {
                    await refetchItems()
                  } finally {
                    setIsCheckoutRefetching(false)
                  }
                }
              }}
            >
              {t('common.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <NewItemDialog
        {...addItemDialog.dialogProps}
        // No navigation: the new item shows under "not in this list" or in
        // the cart's list, as before
        onSuccess={() => {}}
        context={{
          vendorIds: cartVendorId ? [cartVendorId] : [],
          ...(vendor
            ? {
                // A vendor name keeps its own casing (no `capitalize`)
                note: {
                  text: t('items.addDialog.context.vendor'),
                  target: displayName(vendor),
                },
              }
            : {}),
        }}
      />
    </div>
  )
}
