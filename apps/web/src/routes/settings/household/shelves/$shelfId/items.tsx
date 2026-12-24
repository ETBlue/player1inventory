import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { Fragment, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import {
  NewItemDialog,
  useAddItemDialog,
} from '@/components/item/NewItemDialog'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { EffectBothWaysHeader } from '@/components/reference/EffectBothWaysSection'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { useInnerPageScrollRef } from '@/components/shared/LayoutInnerPages'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { useItems, useTagTypes } from '@/hooks'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useItemTickDraft } from '@/hooks/useItemTickDraft'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipes } from '@/hooks/useRecipes'
import { useLayoutTabSave } from '@/hooks/useRelationTabSave'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { useShelfLayout } from '@/hooks/useShelfLayout'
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
  const { data: shelf, isLoading: shelfLoading } = useShelfQuery(shelfId)
  const updateShelf = useUpdateShelfMutation()
  const layout = useShelfLayout()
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

  // ── The draft (location items tab plan, task W4.2; design
  // docs/features/locations/2026-12-18-location-items-tab-design.md,
  // section 3) ──
  // A tick changes only the draft. The top bar Save sends ONE `updateShelf`
  // with `itemIds` built from the saved list of the latest render plus the
  // draft (`shown` repeats no id).
  const isSelection = shelf?.type === 'selection'
  const saved = useMemo(
    () => (shelfLoading || !shelf ? [] : (shelf.itemIds ?? [])),
    [shelf, shelfLoading],
  )
  const canEdit = canEditCatalog && isSelection
  const draft = useItemTickDraft(
    saved,
    isLoading ? undefined : items.map((item) => item.id),
    { canEdit },
  )
  // The form lock (design guide *Patterns › Forms*, *While a save runs*):
  // ticks, Select all and Save are off while the Save runs.
  const lock = useFormLock()
  const saving = lock.locked || updateShelf.isPending

  const write = async (): Promise<boolean> => {
    if (!shelf) return false
    // The list on screen now, so the end of the Save takes out of the draft
    // only what was sent
    const sent = draft.shown
    try {
      await updateShelf.mutateAsync({ id: shelf.id, data: { itemIds: sent } })
    } catch (err) {
      // The draft stays, so the person can press Save again
      showSaveError(err)
      return false
    }
    draft.reset(sent)
    toast.success(t('items.detail.saved'))
    return true
  }
  const save = async (): Promise<boolean> => {
    if (!draft.dirty || !shelf) return false
    return (await lock.run(write)) ?? false
  }
  const { canSave, saveSlot } = useLayoutTabSave(layout, {
    dirty: draft.dirty,
    isPending: saving,
    canEdit,
    save,
  })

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

  // After Add Item created the item: put it on this shelf at once, as
  // before (not through the draft; the same as the tag and vendor tabs,
  // whose create carries the relation). The write sends the SAVED list plus
  // the new item, so the draft is not sent; it stays a draft.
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
  // Above the early return: a hook runs on every render
  const effect = useEffectFilter()

  if (shelf && !isSelection) {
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
  // The Effects axis is the last step of Branch B: the main list, and the
  // "Both ways" rows at the end, under their heading (design 10.11.2)
  const effectSplit = effect.split(recipeFiltered)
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

  // Two-bucket ordering: assigned before unassigned, each keeping the sort
  // order. There is deliberately no active/inactive split — "inactive" is
  // the "Active here" switch, a per-location fact, and this page edits a global
  // item↔shelf relation. Worse, useItems() joins the ACTIVE location, so an
  // item stocked only elsewhere arrives zeroed and a bare isInactive() would
  // sink it (the stockId trap in lib/quantityUtils.ts).
  // The groups follow the SAVED list, not the draft, so a row does not jump
  // to the other group under the finger (design section 3).
  const savedSet = new Set(saved)
  const assignedItems = sortedItems.filter((item) => savedSet.has(item.id))
  const unassignedItems = sortedItems.filter((item) => !savedSet.has(item.id))
  // The "Both ways" rows follow the same assigned-first rule, under their own
  // heading (owner ruling on PR #707): ticked rows first, then a divider.
  const bothAssignedItems = bothWaysItems.filter((item) =>
    savedSet.has(item.id),
  )
  const bothUnassignedItems = bothWaysItems.filter(
    (item) => !savedSet.has(item.id),
  )
  const filteredItems = [
    ...assignedItems,
    ...unassignedItems,
    ...bothAssignedItems,
    ...bothUnassignedItems,
  ]
  const shownIds = filteredItems.map((item) => item.id)

  // Select all shown: tri-state over the rows on screen
  const tickedCount = shownIds.filter(draft.isTicked).length
  const selectAllChecked: boolean | 'indeterminate' =
    shownIds.length > 0 && tickedCount === shownIds.length
      ? true
      : tickedCount > 0
        ? 'indeterminate'
        : false

  return (
    // The lock reaches every part inside, also the portalled Save
    <FormLockProvider lock={lock}>
      <div className="max-w-2xl mx-auto">
        <TopBarSaveButton
          saveSlot={saveSlot}
          onClick={save}
          disabled={!canSave}
          isLoading={saving}
        />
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
                canEditCatalog && !saving ? addItemDialog.openWith : undefined
              }
              createReadOnlyNote={
                roleKnown && !canEditCatalog
                  ? t('items.createReadOnly')
                  : undefined
              }
              hasExactMatch={hasExactMatch}
              isCreating={saving}
            />
          }
          selectAll={
            canEdit ? (
              <SelectAllCheckbox
                checked={selectAllChecked}
                disabled={shownIds.length === 0 || saving}
                onSelectShown={() => draft.setMany(shownIds, true)}
                onDeselectShown={() => draft.setMany(shownIds, false)}
              />
            ) : undefined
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
          { key: 'bothAssigned', items: bothAssignedItems },
          { key: 'bothUnassigned', items: bothUnassignedItems },
        ].map(({ key, items: bucketItems }) => (
          <Fragment key={key}>
            {key === 'bothAssigned' && (
              <EffectBothWaysHeader count={bothWaysItems.length} />
            )}
            {key === 'bothUnassigned' &&
              bothAssignedItems.length > 0 &&
              bothUnassignedItems.length > 0 && (
                <div className="h-px bg-accessory-default" />
              )}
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
                    className={
                      key === 'assigned' || key === 'bothAssigned'
                        ? 'bg-background-surface'
                        : ''
                    }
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
                      effect={effect.entryOf(item.id)}
                      isChecked={draft.isTicked(item.id)}
                      onCheckboxToggle={() => draft.press(item.id)}
                      disabled={saving || !draft.canPress(item.id)}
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
            trackingUnitFilter.kind !== 'all' ||
            effect.active) &&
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
    </FormLockProvider>
  )
}
