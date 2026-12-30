import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowUpFromLine, Settings } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BulkEditDialog } from '@/components/item/BulkEditDialog'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import { ItemSearchTail } from '@/components/item/ItemSearchTail'
import { quickEditMoveAction } from '@/components/item/MoveStockAction'
import {
  NewItemDialog,
  useAddItemDialog,
} from '@/components/item/NewItemDialog'
import { QuickUpdateDialog } from '@/components/item/QuickUpdateDialog'
import { ActiveSubLocationViewMenu } from '@/components/location/SubLocationViewMenu'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { SelectModeBar } from '@/components/pantry/SelectModeBar'
import { SelectModeButton } from '@/components/pantry/SelectModeButton'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { Button } from '@/components/ui/button'
import {
  useQuickUpdatePlace,
  useQuickUpdateSave,
  useStockedItems,
  useUpdateItem,
} from '@/hooks'
import {
  useActiveLocationRights,
  useCreateHere,
} from '@/hooks/useActiveLocationRights'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useItemSearchTailWiring } from '@/hooks/useItemSearchTailWiring'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useLocationNotesPlace, useNotesPanel } from '@/hooks/useNotesPanel'
import { usePantryBulkEdit } from '@/hooks/usePantryBulkEdit'
import { usePantryVendorGroups } from '@/hooks/usePantryGroups'
import { useRecipes } from '@/hooks/useRecipes'
import { useShowStock } from '@/hooks/useShowStock'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useTags, useTagTypes } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { useVendors } from '@/hooks/useVendors'
import { rowNameIncludes } from '@/lib/catalogNameRows'
import { pantrySwitcherGroups } from '@/lib/entitySwitcherGroups'
import { aboutOf } from '@/lib/noteAbout'
import { isInactive } from '@/lib/quantityUtils'
import { type SortDirection, type SortField, sortItems } from '@/lib/sortUtils'
import { noteTargetOfGroup, type PantryItem, type Recipe } from '@/types'

interface VendorDetailViewProps {
  vendorId: string
}

export function VendorDetailView({ vendorId }: VendorDetailViewProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  // The rows of the title's switcher: the Pantry vendor list, in its order
  const { entries: switcherEntries } = usePantryVendorGroups()
  const language = useAppLanguage()
  const navigate = useNavigate()
  const isUnsorted = vendorId === 'unsorted'
  // Creating from search also stocks the item here: a catalog right AND a
  // location right, the same rule as the shelf view (households H5 F.5, F.6)
  const { canCreate, createReadOnlyNote } = useCreateHere()
  const addItemDialog = useAddItemDialog()

  const { data: allItems = [], isLoading: isItemsLoading } = useStockedItems()
  const { data: vendors = [], isLoading: isVendorsLoading } = useVendors()
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()
  // No `isLoading` wiring, following `ShelfDetailView` — recipe badges are
  // decoration, so an empty first render is preferable to gating the whole
  // page's spinner on a second query.
  const { data: recipes = [] } = useRecipes()

  const updateItem = useUpdateItem()
  const showStock = useShowStock()

  const {
    sortBy: localSortBy,
    sortDirection: localSortDirection,
    setSortBy,
    setSortDirection,
  } = useSortFilter('vendor-detail', { defaultSortBy: 'name' })

  const sortBy: SortField = localSortBy
  const sortDirection: SortDirection = localSortDirection

  const { search, setSearch, isTagsVisible } = useUrlSearchAndFilters()

  const [pendingItemIds, setPendingItemIds] = useState<Set<string>>(new Set())
  const { canEditHere } = useActiveLocationRights()
  const [quickUpdateItemId, setQuickUpdateItemId] = useState<string | null>(
    null,
  )
  const quickUpdateItem =
    allItems.find((i) => i.id === quickUpdateItemId) ?? null
  // The total view: which place the dialog changes (sub-locations PR W2)
  const quickUpdatePlace = useQuickUpdatePlace(quickUpdateItem)
  const quickUpdateSave = useQuickUpdateSave(quickUpdatePlace.item)

  const vendor = vendors.find((v) => v.id === vendorId)

  const { quantities, expiryDates, purchaseDates } = useItemSortData(allItems)

  const inScopeItems = useMemo((): PantryItem[] => {
    if (isUnsorted) {
      return allItems.filter((i) => !i.vendorIds || i.vendorIds.length === 0)
    }
    return allItems.filter((i) => i.vendorIds?.includes(vendorId))
  }, [isUnsorted, allItems, vendorId])

  // Select mode (bulk edit items, design B3 to B7). Every item of this group
  // stocked here can be picked, also one a search hides now (owner answer O3).
  const bulk = usePantryBulkEdit(inScopeItems)

  const sortedItems = useMemo((): PantryItem[] => {
    return sortItems(
      inScopeItems,
      quantities ?? new Map(),
      expiryDates ?? new Map(),
      purchaseDates ?? new Map(),
      sortBy,
      sortDirection,
      language,
    )
  }, [
    inScopeItems,
    quantities,
    expiryDates,
    purchaseDates,
    sortBy,
    sortDirection,
    language,
  ])

  const trimmedSearch = search.trim()

  const displayedItems = useMemo(() => {
    if (!trimmedSearch) return sortedItems
    return sortedItems.filter((item) => rowNameIncludes(item, trimmedSearch))
  }, [sortedItems, trimmedSearch])

  // Sourced from `inScopeItems`, the PRE-search location-scoped list, because
  // that is what `inGroupIds` is DEFINED to be — `hooks/CLAUDE.md` on
  // `useItemSearchTail`: "must be the page's own already-location-scoped
  // list". Reading it off a post-search value is wrong by contract, whether or
  // not a test can observe the difference.
  //
  // Today it cannot: swapping in `displayedItems` is an equivalent mutant
  // here, since the tail only ever consults `inGroupIds` for items whose name
  // matches the query and `displayedItems` narrows these same items (via
  // `sortedItems`, a reorder) by exactly that same name match and nothing
  // else — so the two sets agree on every id the tail can ask
  // about. That is an accident of the current derivation, not a licence.
  const inGroupIds = useMemo(
    () => new Set(inScopeItems.map((i) => i.id)),
    [inScopeItems],
  )

  // Keyed by walking the global `recipes` list rather than `allItems`, so it
  // resolves bucket-3 rows (not stocked here, hence absent from `allItems`)
  // just as well as list rows — the same shape `RecipeDetailView` and
  // `ShelfDetailView` use. Both renderers below read it, so a tail row
  // carries exactly the recipe badges its list-row counterpart would. Vendor
  // badges are still computed per row from the full `vendors` list, for the
  // same reason: a map keyed over `allItems` cannot serve tail rows.
  //
  // Defined HERE, above the `isLoading` early return below, because it is a
  // `useMemo`: Rules of Hooks require it to run on every render, so it cannot
  // sit after a conditional return. `ShelfDetailView` builds the same map as a
  // plain `const` *below* its early return (`ShelfDetailView.tsx:326`) and its
  // `renderTailItemCard` closes over it fine — the renderer is only ever
  // CALLED during JSX render, after that line. Memoization is the only reason
  // the placement differs.
  const recipeMap = useMemo(() => {
    const map = new Map<string, Recipe[]>()
    for (const recipe of recipes) {
      for (const ri of recipe.items) {
        const existing = map.get(ri.itemId) ?? []
        map.set(ri.itemId, [...existing, recipe])
      }
    }
    return map
  }, [recipes])

  function renderTailItemCard(item: PantryItem) {
    return (
      <ItemCard
        // Bucket-3 rows (NOT stocked here) are absent from the sort-data
        // source, so this is `undefined` for them. That matches what the
        // old per-card query returned — no stock here means no purchase
        // here — and the expiry chip is hidden anyway, because it also
        // requires `currentQuantity > 0`.
        lastPurchaseDate={purchaseDates?.get(item.id)}
        item={item}
        tags={tags.filter((t) => item.tagIds.includes(t.id))}
        tagTypes={tagTypes}
        vendors={vendors.filter((v) => (item.vendorIds ?? []).includes(v.id))}
        recipes={recipeMap.get(item.id) ?? []}
        showTags={isTagsVisible}
        showStock={showStock(item)}
      />
    )
  }

  // Bucket 2's action on a real vendor page: pressing it APPENDS this vendor
  // to the item's vendorIds. The dedup check is LOAD-BEARING, not decorative:
  // any time an item already carrying this vendor renders in bucket 2 with a
  // live button, a second press appends a DUPLICATE vendor id. Do not "clean
  // it up".
  //
  // The tail's OWN press no longer opens that window: `useUpdateItem`'s local
  // `onSuccess` RETURNS its `['items']` + `['itemStocks']` invalidations, and
  // `['items']` covers BOTH item lists by prefix — `useStockedItems()`
  // (`['items', 'stocked', {locationId}]`), which feeds `inGroupIds`, and
  // `useItems()` (`['items', {locationId}]`), which feeds the tail's buckets —
  // so `mutateAsync` resolves only once the two have resettled together and
  // the wiring hook re-enables the rows against fresh data. What the guard
  // still covers is every path that does NOT await that refetch: `mutate` call
  // sites, cloud mode (whose `useUpdateItem` does not wait for its `GetItems`
  // refetch after a configuration edit like this one; it waits only for the
  // stock lists after a stock edit), and any concurrent write from another
  // surface or tab landing between this render and the press.
  async function handleApplyVendor(item: PantryItem) {
    if (isUnsorted || !vendor) return
    if ((item.vendorIds ?? []).includes(vendor.id)) return
    await updateItem.mutateAsync({
      id: item.id,
      updates: { vendorIds: [...(item.vendorIds ?? []), vendor.id] },
    })
  }

  // The "No vendor" page's bucket 2 is inert but never silent: its group is
  // "items with NO vendor at all", so an action there would have to STRIP
  // every vendor — destructive, the opposite of every other bucket-2 action.
  // Each row says which vendor groups already hold the item instead, the same
  // shape the no-vendor cart uses (`shopping/$vendorId.tsx`). Vendor names
  // render as stored (`normal-case`) — vendors are excluded from the app's
  // title-case convention.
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

  // `sortTail` hands both tail sections the page's own sort. Bucket-3 rows
  // carry no entry in the sort maps, which `sortItems` handles explicitly —
  // same accepted residual, and same reasoning, as `ShelfDetailView`.
  //
  // `query` is the RAW search value: `useItemSearchTail` trims internally.
  //
  // The unresolved-vendor window gets NEITHER descriptor: when no vendor in
  // `useVendors()` carries `vendorId` — it was deleted, or the id never
  // existed at all (a stale bookmark, a hand-typed `?id=`), since
  // `validateSearch` in `routes/index.tsx` passes `id` through as an
  // arbitrary string with no existence check — its name is in the button
  // label and pressing it would append a nonexistent id, so bucket 2 is
  // simply absent for that render. A still-loading `useVendors()` is NOT one
  // of those cases: the `<LoadingSpinner />` below returns before any tail is
  // rendered.
  const { tailProps, hasTail, hasExactGlobalMatch } = useItemSearchTailWiring({
    inGroupIds,
    query: search,
    renderItem: renderTailItemCard,
    sortTail: (list) =>
      sortItems(
        list,
        quantities ?? new Map(),
        expiryDates ?? new Map(),
        purchaseDates ?? new Map(),
        sortBy,
        sortDirection,
        language,
      ),
    ...(!isUnsorted && vendor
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
    ...(isUnsorted ? { groupNote: renderVendorsNote } : {}),
  })

  const handleSortChange = (field: SortField, dir: SortDirection) => {
    setSortBy(field)
    setSortDirection(dir)
  }

  const isLoading = isItemsLoading || isVendorsLoading

  // The notes of this view (notes design 10.3, L5): the location note
  // first, then the note for this vendor at this location. The "none" view
  // ('unsorted') maps to the vendor:none note (L3, T13), so the vendor one is
  // the same note as the No vendor cart's.
  const narrowTarget = noteTargetOfGroup('vendor', vendorId)
  const locationPlace = useLocationNotesPlace()
  const notes = useNotesPanel(
    [
      locationPlace,
      {
        target: narrowTarget,
        heading: (
          <NoteHeading
            target={narrowTarget}
            name={
              vendor
                ? displayName(vendor)
                : t('pantry.detail.fallbackTitle.vendor')
            }
          />
        ),
        // The vendor's description and links; none for "No vendor" (P4)
        about: vendor ? aboutOf(vendor, displayName(vendor)) : undefined,
      },
    ],
    { warnings: true },
  )

  if (isLoading) {
    return <LoadingSpinner />
  }

  const title = isUnsorted
    ? t('pantry.group.noVendor')
    : vendor
      ? displayName(vendor)
      : t('pantry.detail.fallbackTitle.vendor')

  const renderItemCard = (item: PantryItem) => (
    <ItemCard
      lastPurchaseDate={purchaseDates?.get(item.id)}
      key={item.id}
      item={item}
      tags={tags.filter((t) => item.tagIds.includes(t.id))}
      tagTypes={tagTypes}
      vendors={vendors.filter((v) => item.vendorIds?.includes(v.id) ?? false)}
      recipes={recipeMap.get(item.id) ?? []}
      showTags={isTagsVisible}
      disabled={pendingItemIds.has(item.id)}
      isPending={pendingItemIds.has(item.id)}
      // A location viewer may not change the stock (households H5 task F.6)
      {...(canEditHere && {
        onQuickUpdate: () => setQuickUpdateItemId(item.id),
      })}
      {...bulk.cardProps(item)}
    />
  )

  const activeDisplayed = displayedItems.filter((item) => !isInactive(item))
  const inactiveDisplayed = displayedItems.filter((item) => isInactive(item))

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      {/* Two rows (bulk edit items, design B2, owner Q1; bulk edit polish
          BP1, BP3). Row 1: the location switcher (phone), Back, the title and
          the settings link. Row 2: the item list toolbar (sort, relations,
          search, relations ... Select). In Select mode the bar takes the
          place of row 1 (BP7); row 2 stays (P3). */}
      <ListHeaderRows
        // The page h1 is in row 1; it stays (sr-only) while the bar
        // replaces row 1
        title={title}
        row1={
          <>
            {/* Leftmost, ahead of the back button — the placement every
              other toolbar uses (shopping, cooking, pantry group views). */}
            <LocationSwitcher className="lg:hidden" />
            <Button
              variant="neutral-ghost"
              size="icon"
              className="lg:w-auto lg:mr-3 flex-shrink-0"
              onClick={() =>
                navigate({ to: '/', search: { groupBy: 'vendor' } })
              }
              aria-label={t('common.goBack')}
            >
              <ArrowLeft />
              <span className="hidden lg:inline">{t('common.goBack')}</span>
            </Button>
            {/* The page h1 holds the entity switcher: the vendor name opens
                the other vendors, in the order of the Pantry vendor list
                (design docs/global/navigation/2026-12-05-entity-switcher-design.md).
                A pick REPLACES the history entry, so Go back still opens the
                list. `w-0`: the name takes only the free space and
                truncates, so a long name cannot push the buttons after it
                off a phone screen (issue #544). */}
            <h1 className="flex-1 min-w-0 w-0 text-base font-regular">
              <EntitySwitcher
                kind="vendor"
                currentId={vendorId}
                currentLabel={title}
                groups={pantrySwitcherGroups(
                  switcherEntries,
                  displayName,
                  t('pantry.group.noVendor'),
                )}
                onSelect={(id) =>
                  navigate({
                    to: '/',
                    search: { groupBy: 'vendor', id },
                    replace: true,
                  })
                }
                nameClassName="normal-case"
              />
            </h1>
            {notes.button}
            {!isUnsorted && (
              <Link
                to="/settings/household/vendors/$id"
                params={{ id: vendorId }}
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
        // The open notes panel lies over the list, right under row 1: it
        // does not push the list down (follow-ups after #570)
        overlay={notes.panel}
        selectBar={
          bulk.active ? (
            <SelectModeBar
              count={bulk.pickedIds.length}
              onCancel={bulk.cancel}
              onEdit={bulk.openDialog}
              onMarkChecked={bulk.markChecked}
              isMarkingChecked={bulk.isMarkingChecked}
            />
          ) : undefined
        }
        // The select-all row under row 2: the shown main and "Inactive here"
        // rows; never the search tail (design B4; select-all checkbox design)
        selectAll={
          bulk.active ? (
            <SelectAllCheckbox
              {...bulk.selectAllProps(displayedItems.map((item) => item.id))}
            />
          ) : undefined
        }
        row2={
          <ItemListToolbar
            // Only on a location with sub-locations (design 4.3)
            viewMenu={<ActiveSubLocationViewMenu />}
            variant="row2"
            sortBy={sortBy}
            sortDirection={sortDirection}
            onSortChange={handleSortChange}
            isRelationsToggleEnabled={true}
            hideFiltersToggle={true}
            items={inScopeItems}
            // Create from search opens Add Item, like the shelf view. No
            // button, no Enter, and a note that says why without the rights.
            onCreateFromSearch={canCreate ? addItemDialog.openWith : undefined}
            createReadOnlyNote={createReadOnlyNote}
            hasExactMatch={hasExactGlobalMatch}
          >
            {/* Select mode writes stock here: the location right (design B3) */}
            {canEditHere && (
              <SelectModeButton
                ref={bulk.selectButtonRef}
                active={bulk.active}
                onToggle={bulk.active ? bulk.end : bulk.start}
              />
            )}
          </ItemListToolbar>
        }
      />

      <div className="overflow-y-auto">
        <div className="flex flex-col gap-px">
          {activeDisplayed.map(renderItemCard)}
          {inactiveDisplayed.length > 0 && (
            <ListSectionDivider>
              {t('shopping.inactiveItems', { count: inactiveDisplayed.length })}
            </ListSectionDivider>
          )}
          {inactiveDisplayed.map(renderItemCard)}

          {trimmedSearch && <ItemSearchTail {...tailProps} />}

          {/* The guard reads the POST-search list; the message is chosen off
              the PRE-search list. Both halves are needed. Gating on
              `sortedItems` alone left a populated vendor searched for a
              non-matching query with no list, no tail and no message — a
              blank pane (issue #267). Widening the guard alone would print
              "No items are assigned to this vendor" while items ARE
              assigned and merely do not match the query. Same arrangement as
              `routes/shopping/$vendorId.tsx`. */}
          {!hasTail &&
            displayedItems.length === 0 &&
            (sortedItems.length > 0 ? (
              // A search that finds nothing names the query and offers to
              // clear it (design guide *Patterns › Search*, *When nothing
              // matches*). The second line stays mode-aware on
              // `isUnsorted`: on the `unsorted` page "is assigned to this
              // vendor" would be false about every row. This view has no
              // filter case (`hideFiltersToggle` on both pages), so a
              // non-empty source list with an empty displayed list means a
              // search is running.
              <SearchNoMatch
                query={search}
                searchLabel={t('itemListToolbar.searchPlaceholder')}
                onClear={() => setSearch('')}
                description={
                  isUnsorted
                    ? t('pantry.detail.noMatch.vendorUnsorted')
                    : t('pantry.detail.noMatch.vendor')
                }
              />
            ) : (
              <div className="text-center py-12 text-foreground-muted">
                <p className="font-medium">{t('pantry.detail.noItems')}</p>
                <p className="text-sm mt-1">
                  {isUnsorted
                    ? t('pantry.detail.vendor.allAssigned')
                    : t('pantry.detail.vendor.noneAssigned')}
                </p>
              </div>
            ))}
        </div>
      </div>
      {bulk.dialogOpen && (
        <BulkEditDialog
          items={bulk.pickedItems}
          isOpen={true}
          onClose={bulk.closeDialog}
          access={bulk.access}
          onSave={bulk.onSave}
        />
      )}
      {/* Search Create (docs/features/items/2026-12-04-search-create-add-item-design.md).
          The item is stocked here. On a real vendor page the create sends
          this vendor, as the cart page does, so the item shows in this list.
          The "No vendor" page sends none. */}
      <NewItemDialog
        {...addItemDialog.dialogProps}
        // No navigation: the new item shows in this list
        onSuccess={() => {}}
        context={{
          vendorIds: !isUnsorted && vendor ? [vendor.id] : [],
          ...(!isUnsorted && vendor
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
      {quickUpdateItem && (
        <QuickUpdateDialog
          item={quickUpdatePlace.item ?? quickUpdateItem}
          places={quickUpdatePlace.places}
          onSelectPlace={quickUpdatePlace.onSelectPlace}
          isOpen={true}
          onClose={() => setQuickUpdateItemId(null)}
          moveAction={quickEditMoveAction(
            quickUpdatePlace.item ?? quickUpdateItem,
            () => setQuickUpdateItemId(null),
          )}
          settingsAccess={quickUpdateSave.settingsAccess}
          onSubmit={async (updates, settings) => {
            // `useQuickUpdateSave` writes the stock, and the stock settings
            // when the dialog hands a change over (plan task Q.6).
            setPendingItemIds((prev) => new Set(prev).add(quickUpdateItem.id))
            try {
              await quickUpdateSave.save(updates, settings)
              setQuickUpdateItemId(null)
            } finally {
              setPendingItemIds((prev) => {
                const next = new Set(prev)
                next.delete(quickUpdateItem.id)
                return next
              })
            }
          }}
        />
      )}
    </div>
  )
}
