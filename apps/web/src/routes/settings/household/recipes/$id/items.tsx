import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { SquareCheck } from 'lucide-react'
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import {
  NewItemDialog,
  useAddItemDialog,
} from '@/components/item/NewItemDialog'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { useInnerPageScrollRef } from '@/components/shared/LayoutInnerPages'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { Button } from '@/components/ui/button'
import { useItems, useTags, useTagTypes } from '@/hooks'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useItemTickDraft } from '@/hooks/useItemTickDraft'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipeLayout } from '@/hooks/useRecipeLayout'
import { useRecipe, useRecipes, useUpdateRecipe } from '@/hooks/useRecipes'
import { useLayoutTabSave } from '@/hooks/useRelationTabSave'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { useVendors } from '@/hooks/useVendors'
import { rowNameEquals, rowNameIncludes } from '@/lib/catalogNameRows'
import {
  filterItems,
  filterItemsByRecipes,
  filterItemsByVendors,
} from '@/lib/filterUtils'
import { isListFiltered } from '@/lib/listFiltered'
import { roundToStep } from '@/lib/quantityUtils'
import { showSaveError } from '@/lib/saveError'
import { sortItems } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import {
  isConsumable,
  type PantryItem,
  type Recipe,
  type Vendor,
} from '@/types'

export const Route = createFileRoute('/settings/household/recipes/$id/items')({
  component: RecipeItemsTab,
})

function RecipeItemsTab() {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const { amountUnit } = useUnitName()
  const { id: recipeId } = Route.useParams()
  const { data: items = [], isLoading } = useItems()
  // The rows wait for the recipe: it decides which rows are assigned. Rows
  // drawn before it would all show as not assigned, then jump into the
  // assigned group with a checked box when it arrives.
  const { data: recipe, isLoading: recipeLoading } = useRecipe(recipeId)
  const updateRecipe = useUpdateRecipe()
  const layout = useRecipeLayout()
  // Create from search opens Add Item (search Create design). Catalog only:
  // this page edits a global item↔recipe relation, so a new item is stocked
  // in no location. Consumable is fixed on: a recipe refuses an item that is
  // not consumable (D6).
  const addItemDialog = useAddItemDialog()
  // A household member sees the assignments read only (households H5 task
  // F.5): the checkboxes show what is assigned but are disabled, and there
  // is no "Create item" from search.
  const { canEditCatalog, roleKnown } = usePermissions()
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()
  const { data: vendors = [] } = useVendors()
  const { data: allRecipes = [] } = useRecipes()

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
    for (const r of allRecipes) {
      for (const ri of r.items) {
        const existing = map.get(ri.itemId) ?? []
        map.set(ri.itemId, [...existing, r])
      }
    }
    return map
  }, [allRecipes])

  // ── The draft (location items tab plan, task W4.1; design
  // docs/features/locations/2026-12-18-location-items-tab-design.md,
  // section 3) ──
  // A tick and an amount change only the draft. The top bar Save sends ONE
  // `updateRecipe` with the whole list, built from the saved list of the
  // latest render plus the draft.
  const recipeItems = useMemo(() => recipe?.items ?? [], [recipe])
  const saved = useMemo(
    () => (recipeLoading ? [] : recipeItems.map((ri) => ri.itemId)),
    [recipeItems, recipeLoading],
  )
  const savedAmounts = useMemo(
    () =>
      Object.fromEntries(
        recipeItems.map((ri) => [ri.itemId, ri.defaultAmount]),
      ),
    [recipeItems],
  )
  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  )
  // A non-consumable item cannot be ADDED: cooking is only for consumable
  // items (owner decision 2026-11-26). A saved link made before the rule may
  // still be taken off.
  const canAddId = useCallback(
    (id: string) => {
      const item = itemById.get(id)
      return item === undefined || isConsumable(item)
    },
    [itemById],
  )
  const draft = useItemTickDraft(
    saved,
    isLoading ? undefined : items.map((item) => item.id),
    { canEdit: canEditCatalog, canAddId, savedAmounts },
  )
  // The form lock (design guide *Patterns › Forms*, *While a save runs*):
  // ticks, amounts, Select all and Save are off while the Save runs.
  const lock = useFormLock()
  const saving = lock.locked || updateRecipe.isPending

  // The amount a row shows: the person's change, else the saved amount, else
  // the item's consume amount. `|| 1`: an item may carry consumeAmount 0, and
  // defaultAmount 0 means "optional, unchecked" in cooking, so a new row
  // would silently do nothing.
  const amountOf = (itemId: string): number =>
    draft.amounts[itemId] ??
    savedAmounts[itemId] ??
    (itemById.get(itemId)?.consumeAmount || 1)

  const write = async (): Promise<boolean> => {
    // The list on screen now, so the end of the Save takes out of the draft
    // only what was sent
    const sent = draft.shown
    try {
      await updateRecipe.mutateAsync({
        id: recipeId,
        updates: {
          items: sent.map((itemId) => ({
            itemId,
            defaultAmount: amountOf(itemId),
          })),
        },
      })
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
    if (!draft.dirty || !recipe) return false
    return (await lock.run(write)) ?? false
  }
  const { canSave, saveSlot } = useLayoutTabSave(layout, {
    dirty: draft.dirty,
    isPending: saving,
    canEdit: canEditCatalog,
    save,
  })

  const { sortBy, sortDirection, setSortBy, setSortDirection } =
    useSortFilter('recipe-items')

  const {
    search,
    setSearch,
    filterState,
    setFilterState,
    selectedVendorIds,
    selectedRecipeIds,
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

  // Only consumable items are listed (owner request 2026-12-31): cooking
  // uses only those. An old link to an item that is not consumable (made
  // before 2026-11-26) still shows, with its note, so it never goes away
  // without a trace and the person can take it off.
  const savedIdSet = useMemo(() => new Set(saved), [saved])
  const listItems = useMemo(
    () => items.filter((item) => isConsumable(item) || savedIdSet.has(item.id)),
    [items, savedIdSet],
  )

  // "Checked only" (design guide *Patterns › List Toolbars*, *Checked
  // only*): the rows ticked on screen now, saved or not. `null` = off. The
  // set holds the rows ticked when the view was turned on, so a row the
  // person unticks stays on screen until the view is turned off.
  const [checkedOnlyKeep, setCheckedOnlyKeep] =
    useState<ReadonlySet<string> | null>(null)
  const checkedOnly = checkedOnlyKeep !== null
  const toggleCheckedOnly = () =>
    setCheckedOnlyKeep(checkedOnly ? null : new Set(draft.shown))

  const {
    quantities: allQuantities,
    expiryDates: allExpiryDates,
    purchaseDates: allPurchaseDates,
  } = useItemSortData(items)

  // Branch A: search only
  const searchedItems = listItems.filter((item) =>
    rowNameIncludes(item, search),
  )
  // The WHOLE catalog (#245): a non-consumable item with this name exists,
  // so Create would make a second one
  const hasExactMatch = items.some((item) => rowNameEquals(item, search))

  // Branch B: all filters
  // Pass tags to enable descendant expansion (selecting a parent tag matches its children too)
  const tagFiltered = filterItems(listItems, filterState, tags)
  const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
  // No Consumable filter on this page: every row is consumable
  const recipeFiltered = filterItemsByTrackingUnit(
    filterItemsByRecipes(vendorFiltered, selectedRecipeIds, allRecipes),
    trackingUnitFilter,
  )

  // The Effects axis is the last step of Branch B: one list, in the normal
  // assigned-first order (owner review of PR #707, round 2)
  const effect = useEffectFilter()
  const narrowedItems = search.trim()
    ? searchedItems
    : effect.filter(recipeFiltered) // trim guards whitespace-only input
  const displayItems = checkedOnlyKeep
    ? narrowedItems.filter(
        (item) => draft.isTicked(item.id) || checkedOnlyKeep.has(item.id),
      )
    : narrowedItems

  // Assigned-first sort. The groups follow the SAVED list, not the draft, so
  // a row does not jump to the other group under the finger (design
  // section 3).
  const savedSet = savedIdSet
  const assignedItems = displayItems.filter((item) => savedSet.has(item.id))
  const unassignedItems = displayItems.filter((item) => !savedSet.has(item.id))

  const sortedAssigned = sortItems(
    assignedItems,
    allQuantities ?? new Map(),
    allExpiryDates ?? new Map(),
    allPurchaseDates ?? new Map(),
    sortBy,
    sortDirection,
    language,
  )
  const sortedUnassigned = sortItems(
    unassignedItems,
    allQuantities ?? new Map(),
    allExpiryDates ?? new Map(),
    allPurchaseDates ?? new Map(),
    sortBy,
    sortDirection,
    language,
  )

  // Two-bucket ordering: assigned before unassigned, each keeping the sort
  // order above. There is deliberately no active/inactive split — "inactive"
  // is the "Active here" switch, a per-location fact, and this page edits a global
  // item↔recipe relation. Worse, useItems() joins the ACTIVE location, so an
  // item stocked only elsewhere arrives zeroed and a bare isInactive() would
  // sink it (the stockId trap in lib/quantityUtils.ts).
  const filteredItems = [...assignedItems, ...unassignedItems]
  const shownIds = recipeLoading ? [] : filteredItems.map((item) => item.id)

  // Select all shown shows only while the list is filtered (design guide
  // *Patterns › List Toolbars*, *The select-all checkbox*). It is a
  // tri-state over the rows on screen. A row that may not be ticked (an old
  // non-consumable link taken off) does not count.
  const filtered = isListFiltered({
    search,
    filterState,
    selectedVendorIds,
    selectedRecipeIds,
    trackingUnitFilter,
    effectActive: effect.active,
    viewActive: checkedOnly,
  })
  const selectableIds = shownIds.filter(
    (id) => draft.isTicked(id) || canAddId(id),
  )
  const tickedCount = selectableIds.filter(draft.isTicked).length
  const selectAllChecked: boolean | 'indeterminate' =
    selectableIds.length > 0 && tickedCount === selectableIds.length
      ? true
      : tickedCount > 0
        ? 'indeterminate'
        : false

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

  // After Add Item created the item: add it to this recipe at once, as
  // before (not through the draft; the same as the tag and vendor tabs,
  // whose create carries the relation). The write sends the SAVED list plus
  // the new item, so the draft is not sent; it stays a draft.
  const addCreatedToRecipe = async (newItem: PantryItem) => {
    try {
      const newRecipeItems = [
        ...recipeItems,
        { itemId: newItem.id, defaultAmount: newItem.consumeAmount || 1 },
      ]
      await updateRecipe.mutateAsync({
        id: recipeId,
        updates: { items: newRecipeItems },
      })
    } catch (err) {
      // The item is created; only the recipe write failed. The dialog is
      // closed, so a second Create cannot make a second item.
      showSaveError(err)
    }
  }

  const handleAdjustDefaultAmount = (itemId: string, delta: number) => {
    const item = itemById.get(itemId)
    const step = (item?.consumeAmount ?? 0) > 0 ? (item?.consumeAmount ?? 1) : 1
    const current = amountOf(itemId)
    const next = roundToStep(Math.max(0, current + delta * step), step)
    draft.setAmount(itemId, next)
  }

  return (
    // The lock reaches every part inside, also the portalled Save
    <FormLockProvider lock={lock}>
      <div className="space-y-0 max-w-2xl mx-auto">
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
              items={listItems}
              hideConsumableFilter
              viewMenu={
                <Button
                  size="icon"
                  variant={checkedOnly ? 'neutral' : 'neutral-ghost'}
                  onClick={toggleCheckedOnly}
                  aria-label={t('settings.recipes.items.checkedOnly.label')}
                  title={t('settings.recipes.items.checkedOnly.tooltip')}
                  aria-pressed={checkedOnly}
                  className="lg:w-auto lg:px-3 flex-shrink-0"
                >
                  <SquareCheck />
                  <span className="hidden lg:inline">
                    {t('settings.recipes.items.checkedOnly.text')}
                  </span>
                </Button>
              }
              vendors={vendors}
              recipes={allRecipes}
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
            canEditCatalog && filtered ? (
              <SelectAllCheckbox
                checked={selectAllChecked}
                disabled={selectableIds.length === 0 || saving}
                onSelectShown={() => draft.setMany(shownIds, true)}
                onDeselectShown={() => draft.setMany(shownIds, false)}
              />
            ) : undefined
          }
        />

        {listItems.length === 0 && !search.trim() && (
          <EmptyState
            title={t('settings.recipes.items.empty.title')}
            description={t('settings.recipes.items.empty.description')}
          />
        )}

        {!recipeLoading &&
          [
            { key: 'assigned', items: sortedAssigned },
            { key: 'unassigned', items: sortedUnassigned },
          ].map(({ key, items }) => (
            <Fragment key={key}>
              {key === 'unassigned' &&
                sortedAssigned.length > 0 &&
                sortedUnassigned.length > 0 && (
                  <div className="h-px bg-accessory-default" />
                )}
              <div className="space-y-px">
                {items.map((item) => {
                  const ticked = draft.isTicked(item.id)
                  // A non-consumable item is listed only when the recipe holds
                  // it (a link made before the rule). Its note says cooking
                  // does not use it. The checkbox names the note.
                  const consumable = isConsumable(item)
                  const noteId = consumable
                    ? undefined
                    : `recipe-item-note-${item.id}`
                  const itemTags = (item.tagIds ?? [])
                    .map((tid) => tagMap[tid])
                    .filter((t): t is NonNullable<typeof t> => t != null)

                  return (
                    <div
                      key={item.id}
                      className={
                        key === 'assigned' ? 'bg-background-surface' : ''
                      }
                    >
                      <ItemCard
                        lastPurchaseDate={allPurchaseDates?.get(item.id)}
                        mode="recipe-assignment"
                        item={item}
                        tags={itemTags}
                        tagTypes={tagTypes}
                        showTags={false}
                        showTagSummary={false}
                        showExpiration={false}
                        // Global recipe↔item assignment page: never show the
                        // active location's stock (quantity, unit, bar, severity
                        // tint, inactive dimming).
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
                        isChecked={ticked}
                        onCheckboxToggle={() => draft.press(item.id)}
                        {...(ticked
                          ? { controlAmount: amountOf(item.id) }
                          : {})}
                        // The unit cooking takes the amount in
                        amountUnit={amountUnit(item)}
                        minControlAmount={0}
                        onAmountChange={(delta) =>
                          handleAdjustDefaultAmount(item.id, delta)
                        }
                        disabled={saving || !draft.canPress(item.id)}
                        controlsDescribedBy={noteId}
                      />
                      {noteId && (
                        <p
                          id={noteId}
                          className="ml-10 px-3 pb-1 text-xs text-foreground-muted"
                        >
                          {t('settings.recipes.items.notUsedInCooking')}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </Fragment>
          ))}
        {filteredItems.length === 0 &&
          checkedOnly &&
          narrowedItems.length > 0 &&
          !search.trim() && (
            <p className="text-sm text-foreground-muted py-4 px-1">
              {t('settings.recipes.items.checkedOnly.empty')}
            </p>
          )}
        {narrowedItems.length === 0 &&
          (Object.values(filterState).some((ids) => ids.length > 0) ||
            selectedVendorIds.length > 0 ||
            selectedRecipeIds.length > 0 ||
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
          onSuccess={(newItem) => void addCreatedToRecipe(newItem)}
          context={{
            catalogOnly: true,
            consumable: true,
            consumableNote: t('items.addDialog.context.recipeConsumable'),
            ...(recipe
              ? {
                  note: {
                    text: t('items.addDialog.context.recipe'),
                    target: displayName(recipe),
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
