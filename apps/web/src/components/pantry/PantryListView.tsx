import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BulkEditDialog } from '@/components/item/BulkEditDialog'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import { ItemSearchTail } from '@/components/item/ItemSearchTail'
import { NewItemDialog } from '@/components/item/NewItemDialog'
import { QuickUpdateDialog } from '@/components/item/QuickUpdateDialog'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { SelectModeBar } from '@/components/pantry/SelectModeBar'
import { SelectModeButton } from '@/components/pantry/SelectModeButton'
import { EffectBothWaysSection } from '@/components/reference/EffectBothWaysSection'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { ViewToggle } from '@/components/shared/ViewToggle'
import { Button } from '@/components/ui/button'
import { useQuickUpdateSave, useStockedItems } from '@/hooks'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import {
  useActiveLocationRights,
  useCreateHere,
} from '@/hooks/useActiveLocationRights'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useItemSearchTailWiring } from '@/hooks/useItemSearchTailWiring'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useLocationNotesPlace, useNotesPanel } from '@/hooks/useNotesPanel'
import { usePantryBulkEdit } from '@/hooks/usePantryBulkEdit'
import { useRecipes } from '@/hooks/useRecipes'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { useShowStock } from '@/hooks/useShowStock'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useTags, useTagTypes } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { useVendors } from '@/hooks/useVendors'
import { rowNameIncludes } from '@/lib/catalogNameRows'
import {
  filterItems,
  filterItemsByConsumable,
  filterItemsByRecipes,
  filterItemsByVendors,
} from '@/lib/filterUtils'
import { isInactive } from '@/lib/quantityUtils'
import { sortItems } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import { getStoredGroupBy, setPantryView } from '@/lib/viewPreference'
import type { PantryItem, Recipe, Vendor } from '@/types'

export function PantryListView() {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  const language = useAppLanguage()
  // Households H5: creating from search needs the catalog AND the location
  // right; quick update and the cart need the location right (task F.6).
  const { canCreate, createReadOnlyNote } = useCreateHere()
  const { canEditHere, isViewerHere } = useActiveLocationRights()
  const navigate = useNavigate()

  const { data: items = [], isLoading } = useStockedItems()
  // The location note (notes design 10.3): the button in row 1, the panel in
  // the header's note slot
  const locationPlace = useLocationNotesPlace()
  const notes = useNotesPanel([locationPlace])
  const { data: tags = [], isLoading: isTagsLoading } = useTags()
  const { data: tagTypes = [], isLoading: isTagTypesLoading } = useTagTypes()
  const { data: vendors = [], isLoading: isVendorsLoading } = useVendors()
  const { data: recipes = [], isLoading: isRecipesLoading } = useRecipes()
  const showStock = useShowStock()
  const [pendingItemIds, setPendingItemIds] = useState<Set<string>>(new Set())
  const [quickUpdateItemId, setQuickUpdateItemId] = useState<string | null>(
    null,
  )
  const quickUpdateItem = items.find((i) => i.id === quickUpdateItemId) ?? null
  const quickUpdateSave = useQuickUpdateSave(quickUpdateItem)
  const [newItemOpen, setNewItemOpen] = useState(false)
  const [newItemInitialName, setNewItemInitialName] = useState('')

  // Select mode (bulk edit items, design B3 to B7). Every stocked-here item
  // can be picked, also one a search or filter hides now (owner answer O3).
  const bulk = usePantryBulkEdit(items)

  const handleCreateFromSearch = (query: string) => {
    setNewItemInitialName(query)
    setNewItemOpen(true)
  }

  const { sortBy, sortDirection, setSortBy, setSortDirection } = useSortFilter(
    'pantry',
    { defaultSortBy: 'expiring' },
  )

  const {
    search,
    setSearch,
    filterState,
    setFilterState,
    isTagsVisible,
    selectedVendorIds,
    selectedRecipeIds,
    consumableFilter,
    trackingUnitFilter,
    toggleVendorId,
    toggleRecipeId,
  } = useUrlSearchAndFilters()

  const allDataLoaded =
    !isLoading &&
    !isTagsLoading &&
    !isTagTypesLoading &&
    !isVendorsLoading &&
    !isRecipesLoading
  const currentUrl = useRouterState({
    select: (s) => s.location.pathname + (s.location.searchStr ?? ''),
  })
  const scrollRef = useRef<HTMLDivElement>(null)
  const { restoreScroll } = useScrollRestoration(currentUrl, scrollRef)
  useEffect(() => {
    if (allDataLoaded) restoreScroll()
  }, [allDataLoaded, restoreScroll])

  const vendorMap = useMemo(() => {
    const map = new Map<string, Vendor[]>()
    for (const item of items) {
      map.set(
        item.id,
        vendors.filter((v) => item.vendorIds?.includes(v.id) ?? false),
      )
    }
    return map
  }, [items, vendors])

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

  const searchedItems = items.filter((item) => rowNameIncludes(item, search))

  const tagFiltered = filterItems(items, filterState, tags)
  const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
  const filteredItems = filterItemsByTrackingUnit(
    filterItemsByConsumable(
      filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes),
      consumableFilter,
    ),
    trackingUnitFilter,
  )

  // The Effects axis is the last step of Branch B: the main list, and the
  // "Both ways" section at the end of the list (design 10.11.2)
  const effect = useEffectFilter()
  const effectSplit = effect.split(filteredItems)

  const {
    quantities: allQuantities,
    expiryDates: allExpiryDates,
    purchaseDates: allPurchaseDates,
  } = useItemSortData(items)

  const sortedItems = sortItems(
    search.trim() ? searchedItems : effectSplit.main,
    allQuantities ?? new Map(),
    allExpiryDates ?? new Map(),
    allPurchaseDates ?? new Map(),
    sortBy,
    sortDirection,
    language,
  )
  const bothWaysItems = search.trim()
    ? []
    : sortItems(
        effectSplit.bothWays,
        allQuantities ?? new Map(),
        allExpiryDates ?? new Map(),
        allPurchaseDates ?? new Map(),
        sortBy,
        sortDirection,
        language,
      )

  const activeItems = sortedItems.filter((item) => !isInactive(item))
  const inactiveItems = sortedItems.filter((item) => isInactive(item))

  const activeTagIds = useMemo(
    () => Object.values(filterState).flat(),
    [filterState],
  )

  const handleTagClick = (tagId: string) => {
    const tag = tags.find((t) => t.id === tagId)
    if (!tag) return

    const tagType = tagTypes.find((t) => t.id === tag.typeId)
    if (!tagType) return

    const existingTags = filterState[tagType.id] || []

    if (existingTags.includes(tagId)) {
      const newTags = existingTags.filter((id) => id !== tagId)
      if (newTags.length === 0) {
        const { [tagType.id]: _, ...rest } = filterState
        setFilterState(rest)
      } else {
        setFilterState({
          ...filterState,
          [tagType.id]: newTags,
        })
      }
      return
    }

    setFilterState({
      ...filterState,
      [tagType.id]: [...existingTags, tagId],
    })
  }

  const handleVendorClick = (vendorId: string) => {
    toggleVendorId(vendorId)
  }

  const handleRecipeClick = (recipeId: string) => {
    toggleRecipeId(recipeId)
  }

  // The ids the pantry ALREADY renders — deliberately the FULL stocked-here
  // set (`items`, from useStockedItems()), NOT the filtered/sorted display
  // list. Bucket 1 is every item stocked in the active location, so bucket 2
  // (stocked here, absent from the page's list) is empty by construction —
  // which is why this page passes neither `groupAction` nor `groupNote`
  // below. Sourcing this from a filtered variable (e.g. the tag/vendor
  // filtered list) would wrongly land a filtered-out stocked-here item in
  // bucket 2 instead of bucket 1 — but NOT render it nowhere: while a search
  // is active, `searchedItems` above is built from the full `items` and
  // bypasses the filters entirely, so the item would still show in the main
  // list. Only the TAIL would omit it (bucket 2 is unreachable here — no
  // groupAction/groupNote — so it would just silently vanish from the tail).
  const inGroupIds = useMemo(() => new Set(items.map((i) => i.id)), [items])

  // Tail rows can include items outside the pantry's own `items` (stocked
  // here) array — bucket 3 is exactly the items NOT stocked here — so their
  // vendor badges can't come from `vendorMap`, which is only keyed over
  // `items`. Computed directly per row instead; these lists are always small
  // while a search is active. `recipeMap` doesn't have this problem — it's
  // already built from the global `recipes` list, not from `items`.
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
        showTags={isTagsVisible}
        vendors={vendors.filter((v) => (item.vendorIds ?? []).includes(v.id))}
        recipes={recipeMap.get(item.id) ?? []}
        activeVendorIds={selectedVendorIds}
        activeRecipeIds={selectedRecipeIds}
        activeTagIds={activeTagIds}
        showStock={showStock(item)}
        onTagClick={handleTagClick}
        onVendorClick={handleVendorClick}
        onRecipeClick={handleRecipeClick}
      />
    )
  }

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
  })

  if (isLoading) {
    return <LoadingSpinner />
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      {/* Two rows at every width (bulk edit polish, BP1 and BP2). Row 1: the
          switcher (phone; the sidebar has it on desktop), the view toggle and
          Add. Row 2: sort ... search, with Select at its end. In Select mode
          the bar takes the place of row 1 (BP7); row 2 stays (P3). */}
      <ListHeaderRows
        row1={
          <>
            <LocationSwitcher className="lg:hidden" />
            <ViewToggle
              current="list"
              onChange={(view) => {
                if (view === 'group') {
                  setPantryView('group')
                  navigate({
                    to: '/',
                    search: { groupBy: getStoredGroupBy() },
                  })
                }
              }}
            />
            <span className="flex-1" />
            {notes.button}
            {/* Adding stocks an item here: a location write (H5 task F.6) */}
            {canEditHere && (
              <Button
                size="icon"
                className="lg:w-auto lg:px-3"
                aria-label={t('pantry.addItem')}
                onClick={() => setNewItemOpen(true)}
              >
                <Plus />
                <span className="hidden lg:inline">{t('common.add')}</span>
              </Button>
            )}
          </>
        }
        selectBar={
          bulk.active ? (
            <SelectModeBar
              count={bulk.pickedIds.length}
              onCancel={bulk.cancel}
              onEdit={bulk.openDialog}
            />
          ) : undefined
        }
        // The select-all row under row 2: the shown main and "Inactive here"
        // rows; never the search tail (design B4; select-all checkbox design)
        selectAll={
          bulk.active ? (
            <SelectAllCheckbox
              {...bulk.selectAllProps(
                [...sortedItems, ...bothWaysItems].map((item) => item.id),
              )}
            />
          ) : undefined
        }
        // The open notes panel lies over the list, right under row 1: it
        // does not push the list down (follow-ups after #570)
        overlay={notes.panel}
        row2={
          <ItemListToolbar
            variant="row2"
            sortBy={sortBy}
            sortDirection={sortDirection}
            onSortChange={(field, direction) => {
              setSortBy(field)
              setSortDirection(direction)
            }}
            isRelationsToggleEnabled
            items={items}
            onCreateFromSearch={
              // Creating here also stocks the item here: a catalog right AND
              // a location right (households H5 tasks F.5 and F.6). No
              // button, no Enter, and a note that says why.
              canCreate ? handleCreateFromSearch : undefined
            }
            createReadOnlyNote={createReadOnlyNote}
            hasExactMatch={hasExactGlobalMatch}
            vendors={vendors}
            recipes={recipes}
          >
            {/* Select mode writes stock here, so it needs the location right
                (design B3; a household member may use it, owner answer O4) */}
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
      <div
        ref={scrollRef}
        data-testid="pantry-scroll"
        className="overflow-y-auto [container-type:size]"
      >
        {items.length === 0 && !hasTail ? (
          <div className="text-center py-16 text-foreground-muted flex flex-col items-center gap-6">
            <div>
              <p>{t('pantry.empty.title')}</p>
              <p className="text-sm mt-1">
                {isViewerHere
                  ? t('common.locationViewOnly', { location: locationName })
                  : t('pantry.empty.description')}
              </p>
            </div>
            {canEditHere && (
              <Button
                size="lg"
                className="px-8"
                onClick={() => setNewItemOpen(true)}
              >
                <Plus />
                {/* The Add button's name: it opens the same empty Add Item.
                    "Create item" belongs to the search row's Create, which
                    opens Add Item with the typed name (bug doc
                    2026-12-09-bug-cooking-ime-and-create-item-names) */}
                {t('pantry.addItem')}
              </Button>
            )}
          </div>
        ) : sortedItems.length === 0 &&
          bothWaysItems.length === 0 &&
          !hasTail &&
          search.trim() ? (
          // A search that finds nothing names the query and offers to clear
          // it (design guide *Patterns › Search*, *When nothing matches*).
          // It must be the SAME condition the displayed list is built from
          // (`search.trim() ? searchedItems : filteredItems`): a live search
          // ignores every filter, so only the search can have emptied the
          // list. With no search, only the filters can have.
          <SearchNoMatch
            query={search}
            searchLabel={t('itemListToolbar.searchPlaceholder')}
            onClear={() => setSearch('')}
          />
        ) : sortedItems.length === 0 &&
          bothWaysItems.length === 0 &&
          !hasTail ? (
          <div className="text-center py-12 text-foreground-muted">
            <p>{t('pantry.emptyFiltered.title')}</p>
            <p className="text-sm mt-1">
              {t('pantry.emptyFiltered.description')}
            </p>
          </div>
        ) : (
          <div className="bg-background-base flex flex-col gap-px mb-4">
            {activeItems.map((item) => (
              <ItemCard
                lastPurchaseDate={allPurchaseDates?.get(item.id)}
                key={item.id}
                item={item}
                tags={tags.filter((t) => item.tagIds.includes(t.id))}
                tagTypes={tagTypes}
                showTags={isTagsVisible}
                vendors={vendorMap.get(item.id) ?? []}
                recipes={recipeMap.get(item.id) ?? []}
                activeVendorIds={selectedVendorIds}
                activeRecipeIds={selectedRecipeIds}
                activeTagIds={activeTagIds}
                isPending={pendingItemIds.has(item.id)}
                // A location viewer may not change the stock (households H5 task F.6)
                {...(canEditHere && {
                  onQuickUpdate: () => setQuickUpdateItemId(item.id),
                })}
                onTagClick={handleTagClick}
                onVendorClick={handleVendorClick}
                onRecipeClick={handleRecipeClick}
                effect={effect.entryOf(item.id)}
                {...bulk.cardProps(item)}
              />
            ))}

            {inactiveItems.length > 0 && (
              <ListSectionDivider>
                {t('shopping.inactiveItems', { count: inactiveItems.length })}
              </ListSectionDivider>
            )}

            {inactiveItems.map((item) => (
              <ItemCard
                lastPurchaseDate={allPurchaseDates?.get(item.id)}
                key={item.id}
                item={item}
                tags={tags.filter((t) => item.tagIds.includes(t.id))}
                tagTypes={tagTypes}
                showTags={isTagsVisible}
                vendors={vendorMap.get(item.id) ?? []}
                recipes={recipeMap.get(item.id) ?? []}
                activeVendorIds={selectedVendorIds}
                activeRecipeIds={selectedRecipeIds}
                activeTagIds={activeTagIds}
                isPending={pendingItemIds.has(item.id)}
                // A location viewer may not change the stock (households H5 task F.6)
                {...(canEditHere && {
                  onQuickUpdate: () => setQuickUpdateItemId(item.id),
                })}
                onTagClick={handleTagClick}
                onVendorClick={handleVendorClick}
                onRecipeClick={handleRecipeClick}
                effect={effect.entryOf(item.id)}
                {...bulk.cardProps(item)}
              />
            ))}

            <EffectBothWaysSection count={bothWaysItems.length}>
              {bothWaysItems.map((item) => (
                <ItemCard
                  lastPurchaseDate={allPurchaseDates?.get(item.id)}
                  key={item.id}
                  item={item}
                  tags={tags.filter((t) => item.tagIds.includes(t.id))}
                  tagTypes={tagTypes}
                  showTags={isTagsVisible}
                  vendors={vendorMap.get(item.id) ?? []}
                  recipes={recipeMap.get(item.id) ?? []}
                  activeVendorIds={selectedVendorIds}
                  activeRecipeIds={selectedRecipeIds}
                  activeTagIds={activeTagIds}
                  isPending={pendingItemIds.has(item.id)}
                  {...(canEditHere && {
                    onQuickUpdate: () => setQuickUpdateItemId(item.id),
                  })}
                  onTagClick={handleTagClick}
                  onVendorClick={handleVendorClick}
                  onRecipeClick={handleRecipeClick}
                  effect={effect.entryOf(item.id)}
                  {...bulk.cardProps(item)}
                />
              ))}
            </EffectBothWaysSection>

            {search.trim() && <ItemSearchTail {...tailProps} />}
          </div>
        )}
        {quickUpdateItem && (
          <QuickUpdateDialog
            item={quickUpdateItem}
            isOpen={true}
            onClose={() => setQuickUpdateItemId(null)}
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
      {bulk.dialogOpen && (
        <BulkEditDialog
          items={bulk.pickedItems}
          isOpen={true}
          onClose={bulk.closeDialog}
          access={bulk.access}
          onSave={bulk.onSave}
        />
      )}
      <NewItemDialog
        open={newItemOpen}
        onOpenChange={setNewItemOpen}
        initialName={newItemInitialName}
      />
    </div>
  )
}
