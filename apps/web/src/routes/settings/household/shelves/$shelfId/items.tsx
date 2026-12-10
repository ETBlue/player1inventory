import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import {
  NewItemDialog,
  useAddItemDialog,
} from '@/components/item/NewItemDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { useInnerPageScrollRef } from '@/components/shared/LayoutInnerPages'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { useItems, useTagTypes } from '@/hooks'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useItemSortData } from '@/hooks/useItemSortData'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipes } from '@/hooks/useRecipes'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { useShelfQuery, useUpdateShelfMutation } from '@/hooks/useShelves'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useTags } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { useVendors } from '@/hooks/useVendors'
import { rowNameEquals, rowNameIncludes } from '@/lib/catalogNameRows'
import {
  filterItems,
  filterItemsByConsumable,
  filterItemsByRecipes,
  filterItemsByVendors,
} from '@/lib/filterUtils'
import { showSaveError } from '@/lib/saveError'
import { sortItems } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import type { PantryItem, Recipe, Vendor } from '@/types'

export const Route = createFileRoute(
  '/settings/household/shelves/$shelfId/items',
)({
  component: ShelfItemsTab,
})

function ShelfItemsTab() {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const { shelfId } = Route.useParams()
  const { data: shelf } = useShelfQuery(shelfId)
  const updateShelf = useUpdateShelfMutation()
  // Create from search opens Add Item (search Create design). Catalog only:
  // this page edits a global item↔shelf relation, so a new item is stocked
  // in no location.
  const addItemDialog = useAddItemDialog()
  // A household member sees the assignments read only (households H5 task
  // F.5): the checkboxes show what is assigned but are disabled, and there
  // is no "Create item" from search.
  const { canEditCatalog, roleKnown } = usePermissions()
  const { data: items = [], isLoading } = useItems()
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()
  const { data: vendors = [] } = useVendors()
  const { data: recipes = [] } = useRecipes()

  const { sortBy, sortDirection, setSortBy, setSortDirection } =
    useSortFilter('shelf-items')

  const {
    search,
    setSearch,
    filterState,
    setFilterState,
    selectedVendorIds,
    selectedRecipeIds,
    consumableFilter,
    trackingUnitFilter,
    toggleVendorId,
    toggleRecipeId,
  } = useUrlSearchAndFilters()

  // Scroll restoration: save on unmount, restore after data loads
  const currentUrl = useRouterState({
    select: (s) => s.location.pathname + (s.location.searchStr ?? ''),
  })
  // The scroll container is owned by the parent LayoutInnerPages (children render
  // inside its overflow-y-auto div via <Outlet>); read its ref from context.
  const fallbackScrollRef = useRef<HTMLElement>(null)
  const scrollRef = useInnerPageScrollRef() ?? fallbackScrollRef
  const { restoreScroll } = useScrollRestoration(currentUrl, scrollRef)
  useEffect(() => {
    if (!isLoading) restoreScroll()
  }, [isLoading, restoreScroll])

  const [savingItemIds, setSavingItemIds] = useState<Set<string>>(new Set())

  const tagMap = useMemo(
    () => Object.fromEntries(tags.map((t) => [t.id, t])),
    [tags],
  )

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

  const {
    quantities: allQuantities,
    expiryDates: allExpiryDates,
    purchaseDates: allPurchaseDates,
  } = useItemSortData(items)

  const isAssigned = (itemId: string) =>
    shelf?.itemIds?.includes(itemId) ?? false

  const handleToggle = async (itemId: string) => {
    if (!shelf) return
    if (savingItemIds.has(itemId)) return
    const currentIds = shelf.itemIds ?? []
    const newIds = currentIds.includes(itemId)
      ? currentIds.filter((id) => id !== itemId)
      : [...currentIds, itemId]

    setSavingItemIds((prev) => new Set(prev).add(itemId))
    try {
      await updateShelf.mutateAsync({ id: shelf.id, data: { itemIds: newIds } })
    } catch (err) {
      // Shown, not left unhandled: this runs straight off a click
      showSaveError(err)
    } finally {
      setSavingItemIds((prev) => {
        const next = new Set(prev)
        next.delete(itemId)
        return next
      })
    }
  }

  const activeTagIds = useMemo(
    () => Object.values(filterState).flat(),
    [filterState],
  )

  const handleTagClick = (clickedTagId: string) => {
    const tag = tags.find((t) => t.id === clickedTagId)
    if (!tag) return
    const tagType = tagTypes.find((t) => t.id === tag.typeId)
    if (!tagType) return
    const existingTags = filterState[tagType.id] || []
    if (existingTags.includes(clickedTagId)) {
      const newTags = existingTags.filter((id) => id !== clickedTagId)
      if (newTags.length === 0) {
        const { [tagType.id]: _, ...rest } = filterState
        setFilterState(rest)
      } else {
        setFilterState({ ...filterState, [tagType.id]: newTags })
      }
      return
    }
    setFilterState({
      ...filterState,
      [tagType.id]: [...existingTags, clickedTagId],
    })
  }

  // After Add Item created the item: put it on this shelf, as before
  const addCreatedToShelf = async (newItem: PantryItem) => {
    if (!shelf) return
    try {
      const currentIds = shelf.itemIds ?? []
      await updateShelf.mutateAsync({
        id: shelf.id,
        data: { itemIds: [...currentIds, newItem.id] },
      })
    } catch (err) {
      // The item is created; only the shelf write failed. The dialog is
      // closed, so a second Create cannot make a second item.
      showSaveError(err)
    }
  }

  // Not applicable for non-selection shelves
  if (shelf && shelf.type !== 'selection') {
    return (
      <EmptyState
        title={t('settings.shelves.notApplicable')}
        description={t('settings.shelves.items.notApplicable')}
      />
    )
  }

  // Branch A: search only
  const searchedItems = items.filter((item) => rowNameIncludes(item, search))
  const hasExactMatch = searchedItems.some((item) =>
    rowNameEquals(item, search),
  )

  // Branch B: all filters
  const tagFiltered = filterItems(items, filterState, tags)
  const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
  const recipeFiltered = filterItemsByTrackingUnit(
    filterItemsByConsumable(
      filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes),
      consumableFilter,
    ),
    trackingUnitFilter,
  )

  // Converge at sort
  const sortedItems = sortItems(
    search.trim() ? searchedItems : recipeFiltered,
    allQuantities ?? new Map(),
    allExpiryDates ?? new Map(),
    allPurchaseDates ?? new Map(),
    sortBy,
    sortDirection,
    language,
  )

  // Two-bucket ordering: assigned before unassigned, each keeping the sort
  // order. There is deliberately no active/inactive split — "inactive" is
  // the "Active here" switch, a per-location fact, and this page edits a global
  // item↔shelf relation. Worse, useItems() joins the ACTIVE location, so an
  // item stocked only elsewhere arrives zeroed and a bare isInactive() would
  // sink it (the stockId trap in lib/quantityUtils.ts).
  const assignedItems = sortedItems.filter((item) => isAssigned(item.id))
  const unassignedItems = sortedItems.filter((item) => !isAssigned(item.id))
  const filteredItems = [...assignedItems, ...unassignedItems]

  return (
    <div className="max-w-2xl mx-auto">
      {/* The toolbar stays on screen while the list scrolls (bulk edit
          polish, BP6): this tab lives in the page's scroll area, so the
          rows are sticky. Row 1 is the page's own toolbar. */}
      <ListHeaderRows
        sticky
        row2={
          <ItemListToolbar
            variant="row2"
            sortBy={sortBy}
            sortDirection={sortDirection}
            onSortChange={(field, direction) => {
              setSortBy(field)
              setSortDirection(direction)
            }}
            items={items}
            vendors={vendors}
            recipes={recipes}
            onCreateFromSearch={
              canEditCatalog ? addItemDialog.openWith : undefined
            }
            createReadOnlyNote={
              roleKnown && !canEditCatalog
                ? t('items.createReadOnly')
                : undefined
            }
            hasExactMatch={hasExactMatch}
            isCreating={updateShelf.isPending}
          />
        }
      />

      {items.length === 0 && !search.trim() && (
        <EmptyState
          title={t('settings.shelves.items.empty.title')}
          description={t('settings.shelves.items.empty.description')}
        />
      )}

      {[
        { key: 'assigned', items: assignedItems },
        { key: 'unassigned', items: unassignedItems },
      ].map(({ key, items: bucketItems }) => (
        <Fragment key={key}>
          {key === 'unassigned' &&
            assignedItems.length > 0 &&
            unassignedItems.length > 0 && (
              <div className="h-px bg-accessory-default" />
            )}
          <div className="space-y-px">
            {bucketItems.map((item) => {
              const itemTags = (item.tagIds ?? [])
                .map((tid) => tagMap[tid])
                .filter((t): t is NonNullable<typeof t> => t != null)

              return (
                <div
                  key={item.id}
                  className={key === 'assigned' ? 'bg-background-surface' : ''}
                >
                  <ItemCard
                    lastPurchaseDate={allPurchaseDates?.get(item.id)}
                    mode="tag-assignment"
                    item={item}
                    tags={itemTags}
                    tagTypes={tagTypes}
                    showTags={false}
                    showTagSummary={false}
                    showExpiration={false}
                    // Global shelf↔item assignment page: never show the active
                    // location's stock (quantity, unit, bar, severity tint,
                    // inactive dimming).
                    showStock={false}
                    // The description line, on the Settings Items tabs only (notes
                    // plan PR 6, design D7)
                    showDescription
                    vendors={vendorMap.get(item.id) ?? []}
                    recipes={recipeMap.get(item.id) ?? []}
                    onTagClick={handleTagClick}
                    onVendorClick={toggleVendorId}
                    onRecipeClick={toggleRecipeId}
                    activeTagIds={activeTagIds}
                    activeVendorIds={selectedVendorIds}
                    activeRecipeIds={selectedRecipeIds}
                    isChecked={isAssigned(item.id)}
                    onCheckboxToggle={() => handleToggle(item.id)}
                    disabled={!canEditCatalog || savingItemIds.has(item.id)}
                  />
                </div>
              )
            })}
          </div>
        </Fragment>
      ))}
      {filteredItems.length === 0 &&
        (Object.values(filterState).some((ids) => ids.length > 0) ||
          selectedVendorIds.length > 0 ||
          selectedRecipeIds.length > 0 ||
          consumableFilter !== 'all' ||
          trackingUnitFilter.kind !== 'all') &&
        !search.trim() && (
          <p className="text-sm text-foreground-muted py-4 px-1">
            {t('settings.tags.items.emptyFiltered')}
          </p>
        )}
      {filteredItems.length === 0 && search.trim() && (
        // A search that finds nothing says so and names the query (design
        // guide *Patterns › Search*, *When nothing matches*)
        <SearchNoMatch
          query={search}
          searchLabel={t('itemListToolbar.searchPlaceholder')}
          onClear={() => setSearch('')}
        />
      )}
      <NewItemDialog
        {...addItemDialog.dialogProps}
        // No navigation: the new item shows in this list, checked
        onSuccess={(newItem) => void addCreatedToShelf(newItem)}
        context={{
          catalogOnly: true,
          ...(shelf
            ? {
                note: {
                  text: t('items.addDialog.context.shelf'),
                  target: displayName(shelf),
                  targetClassName: 'capitalize',
                },
              }
            : {}),
        }}
      />
    </div>
  )
}
