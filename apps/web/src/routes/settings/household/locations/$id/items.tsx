import { createFileRoute, Navigate } from '@tanstack/react-router'
import { Fragment, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ItemCard } from '@/components/item/ItemCard'
import { ItemListToolbar } from '@/components/item/ItemListToolbar'
import {
  NewItemDialog,
  useAddItemDialog,
} from '@/components/item/NewItemDialog'
import {
  RemoveLocationItemsDialog,
  type RemoveLocationItemsRow,
  sortRemoveRows,
} from '@/components/location/RemoveLocationItemsDialog'
import { SelectAllCheckbox } from '@/components/pantry/SelectAllCheckbox'
import { EffectBothWaysHeader } from '@/components/reference/EffectBothWaysSection'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { useTagTypes } from '@/hooks'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useItemTickDraft } from '@/hooks/useItemTickDraft'
import {
  useCartCountsAtLocation,
  useItemsAtLocation,
  useSetLocationItems,
} from '@/hooks/useLocationItems'
import { useLocationLayout } from '@/hooks/useLocationLayout'
import { useHouseholdLocations } from '@/hooks/useLocations'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipes } from '@/hooks/useRecipes'
import { useLayoutTabSave } from '@/hooks/useRelationTabSave'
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
import { isStockedHere } from '@/lib/quantityUtils'
import { showSaveError } from '@/lib/saveError'
import { sortItems } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import {
  getCurrentQuantity,
  MAX_SET_ITEMS,
  type PantryItem,
  type Recipe,
  type Vendor,
} from '@/types'

// The location Items tab (location items tab plan, PR W2; design
// docs/features/locations/2026-12-18-location-items-tab-design.md, sections 3
// and 5). Every item of the household; a tick means "stocked at THIS
// location" (the page's location, never the active one). Ticks are a draft;
// the top bar Save adds and removes them in one write.
export const Route = createFileRoute('/settings/household/locations/$id/items')(
  { component: LocationItemsTab },
)

function LocationItemsTab() {
  const { id: locationId } = Route.useParams()
  const { roleAt, roleKnown } = usePermissions()
  // No role at the location ("No access"): no Items tab (design section 4,
  // owner answer Q4). The layout hides the tab; a typed URL goes to Info.
  // Local mode: `roleAt` is always `organizer`.
  if (roleKnown && roleAt(locationId) === null) {
    return (
      <Navigate
        to="/settings/household/locations/$id"
        params={{ id: locationId }}
        replace
      />
    )
  }
  return <LocationItemsList locationId={locationId} />
}

function LocationItemsList({ locationId }: { locationId: string }) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const { unit, packageUnit } = useUnitName()
  const { data: items = [], isLoading } = useItemsAtLocation(locationId)
  const { data: locations } = useHouseholdLocations()
  // As stored: location names never get `capitalize`
  const locationName = locations?.find((l) => l.id === locationId)?.name ?? ''
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()
  const { data: vendors = [] } = useVendors()
  const { data: recipes = [] } = useRecipes()
  const setItems = useSetLocationItems()
  const addItemDialog = useAddItemDialog()
  const layout = useLocationLayout()

  // Roles at THIS location (design section 5, the role table). Organizer:
  // all rows. Participant: add, and untick only the ticks of this draft.
  // Viewer: read only. Local mode: `roleAt` is always `organizer`.
  const { roleAt, canEditCatalog, roleKnown } = usePermissions()
  const role = roleAt(locationId)
  const canEdit = role === 'participant' || role === 'organizer'
  const canRemoveSaved = role === 'organizer'

  const saved = useMemo(
    () => (isLoading ? [] : items.filter(isStockedHere).map((i) => i.id)),
    [items, isLoading],
  )
  const draft = useItemTickDraft(
    saved,
    isLoading ? undefined : items.map((i) => i.id),
    { canEdit, canRemoveSaved },
  )

  const { sortBy, sortDirection, setSortBy, setSortDirection } =
    useSortFilter('location-items')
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

  // ── Save ──
  // The form lock (design guide *Patterns › Forms*, *While a save runs*):
  // ticks, Select all and Save are off while the Save runs.
  const lock = useFormLock()
  const saving = lock.locked || setItems.isPending
  const tooMany =
    draft.added.length > MAX_SET_ITEMS || draft.removed.length > MAX_SET_ITEMS
  const [confirmOpen, setConfirmOpen] = useState(false)
  // The answer of a Save that waits for the confirm. The leave dialog's Save
  // waits for it too (design guide *The unsaved changes dialog*, "If the
  // save needs to ask something first").
  const confirmAnswer = useRef<((saved: boolean) => void) | null>(null)
  const counts = useCartCountsAtLocation(locationId, confirmOpen)

  const write = async (): Promise<boolean> => {
    // The list on screen now, so the end of the Save takes out of the draft
    // only what was sent
    const sent = draft.shown
    try {
      await setItems.mutateAsync({
        locationId,
        addItemIds: [...draft.added],
        removeItemIds: [...draft.removed],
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
    if (!draft.dirty || tooMany) return false
    if (draft.removed.length === 0) return (await lock.run(write)) ?? false
    // A removal asks first (owner answer Q1)
    setConfirmOpen(true)
    return new Promise<boolean>((resolve) => {
      confirmAnswer.current = resolve
    })
  }

  const endConfirm = (result: boolean) => {
    setConfirmOpen(false)
    confirmAnswer.current?.(result)
    confirmAnswer.current = null
  }

  const { canSave, saveSlot } = useLayoutTabSave(layout, {
    dirty: draft.dirty,
    isPending: saving || tooMany,
    canEdit,
    save,
  })

  // ── Rows ──
  const tagMap = useMemo(
    () => Object.fromEntries(tags.map((tag) => [tag.id, tag])),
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
        map.set(ri.itemId, [...(map.get(ri.itemId) ?? []), recipe])
      }
    }
    return map
  }, [recipes])
  const {
    quantities: allQuantities,
    expiryDates: allExpiryDates,
    purchaseDates: allPurchaseDates,
  } = useItemSortData(items)

  const activeTagIds = useMemo(
    () => Object.values(filterState).flat(),
    [filterState],
  )
  const handleTagClick = (clickedTagId: string) => {
    const tag = tags.find((row) => row.id === clickedTagId)
    const tagType = tag && tagTypes.find((row) => row.id === tag.typeId)
    if (!tagType) return
    const existing = filterState[tagType.id] || []
    if (existing.includes(clickedTagId)) {
      const next = existing.filter((id) => id !== clickedTagId)
      if (next.length === 0) {
        const { [tagType.id]: _, ...rest } = filterState
        setFilterState(rest)
      } else {
        setFilterState({ ...filterState, [tagType.id]: next })
      }
      return
    }
    setFilterState({
      ...filterState,
      [tagType.id]: [...existing, clickedTagId],
    })
  }

  // Search alone, or all filters; then sort (the same as the other tabs)
  const searchedItems = items.filter((item) => rowNameIncludes(item, search))
  const hasExactMatch = searchedItems.some((item) =>
    rowNameEquals(item, search),
  )
  const filtered = filterItemsByTrackingUnit(
    filterItemsByConsumable(
      filterItemsByRecipes(
        filterItemsByVendors(
          filterItems(items, filterState, tags),
          selectedVendorIds,
        ),
        selectedRecipeIds,
        recipes,
      ),
      consumableFilter,
    ),
    trackingUnitFilter,
  )
  // The Effects axis is the last step of Branch B: the main list, and the
  // "Both ways" rows at the end, under their heading (design 10.11.2)
  const effect = useEffectFilter()
  const effectSplit = effect.split(filtered)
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
  // Groups follow the SAVED list, not the draft, so a row does not jump to
  // the other group under the finger (design section 3, *Row order*)
  const savedSet = new Set(saved)
  const stockedItems = sortedItems.filter((item) => savedSet.has(item.id))
  const otherItems = sortedItems.filter((item) => !savedSet.has(item.id))
  // The "Both ways" rows follow the same assigned-first rule, under their own
  // heading (owner ruling on PR #707): ticked rows first, then a divider.
  const bothAssignedItems = bothWaysItems.filter((item) =>
    savedSet.has(item.id),
  )
  const bothUnassignedItems = bothWaysItems.filter(
    (item) => !savedSet.has(item.id),
  )
  const shownIds = [
    ...sortedItems,
    ...bothAssignedItems,
    ...bothUnassignedItems,
  ].map((item) => item.id)

  // Select all shown: tri-state over the rows the person may change
  const pressable = shownIds.filter(draft.canPress)
  const tickedCount = pressable.filter(draft.isTicked).length
  const selectAllChecked: boolean | 'indeterminate' =
    pressable.length > 0 && tickedCount === pressable.length
      ? true
      : tickedCount > 0
        ? 'indeterminate'
        : false

  // ── The confirm ──
  const onHandText = (item: PantryItem): string | null => {
    const amount = getCurrentQuantity(item)
    if (!(amount > 0)) return null
    const word =
      item.targetUnit === 'measurement'
        ? unit(item.measurementUnitNames)
        : packageUnit(item)
    return `${Math.round(amount * 100) / 100} ${word}`.trim()
  }
  const confirmRows: RemoveLocationItemsRow[] = sortRemoveRows(
    draft.removed.flatMap((id) => {
      const item = items.find((row) => row.id === id)
      if (!item) return []
      return [
        {
          id,
          label: displayName(item),
          onHand: onHandText(item),
          inCart: (counts?.get(id) ?? 0) > 0,
        },
      ]
    }),
  )

  const readOnlyNote =
    role === 'organizer'
      ? null
      : role === 'participant'
        ? t('settings.locations.items.participantNote', {
            location: locationName,
          })
        : roleKnown
          ? t('settings.locations.items.viewerNote', {
              location: locationName,
            })
          : null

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
              // Create needs the catalog right AND the right to add here
              onCreateFromSearch={
                canEditCatalog && canEdit && !saving
                  ? addItemDialog.openWith
                  : undefined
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
                disabled={pressable.length === 0 || saving}
                onSelectShown={() => draft.setMany(shownIds, true)}
                onDeselectShown={() => draft.setMany(shownIds, false)}
              />
            ) : undefined
          }
        />
        {readOnlyNote && <ReadOnlyNote text={readOnlyNote} />}
        {tooMany && (
          <p role="alert" className="px-4 py-2 text-sm text-foreground-muted">
            {t('settings.locations.items.tooMany', { max: MAX_SET_ITEMS })}
          </p>
        )}

        {!isLoading && items.length === 0 && !search.trim() && (
          <EmptyState
            title={t('settings.locations.items.empty.title')}
            description={t('settings.locations.items.empty.description', {
              location: locationName,
            })}
          />
        )}

        {[
          { key: 'stocked', rows: stockedItems },
          { key: 'other', rows: otherItems },
          { key: 'bothAssigned', rows: bothAssignedItems },
          { key: 'bothUnassigned', rows: bothUnassignedItems },
        ].map(({ key, rows }) => (
          <Fragment key={key}>
            {key === 'bothAssigned' && (
              <EffectBothWaysHeader count={bothWaysItems.length} />
            )}
            {key === 'bothUnassigned' &&
              bothAssignedItems.length > 0 &&
              bothUnassignedItems.length > 0 && (
                <div className="h-px bg-accessory-default" />
              )}
            {key === 'other' &&
              stockedItems.length > 0 &&
              otherItems.length > 0 && (
                <div className="h-px bg-accessory-default" />
              )}
            <div className="space-y-px">
              {rows.map((item) => (
                <div
                  key={item.id}
                  className={
                    key === 'stocked' || key === 'bothAssigned'
                      ? 'bg-background-surface'
                      : ''
                  }
                >
                  <ItemCard
                    lastPurchaseDate={allPurchaseDates?.get(item.id)}
                    mode="tag-assignment"
                    item={item}
                    tags={(item.tagIds ?? [])
                      .map((id) => tagMap[id])
                      .filter((tag): tag is NonNullable<typeof tag> => !!tag)}
                    tagTypes={tagTypes}
                    showTags={false}
                    showTagSummary={false}
                    showExpiration={false}
                    // A plain list (owner request): no amounts
                    showStock={false}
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
              ))}
            </div>
          </Fragment>
        ))}
        {sortedItems.length === 0 &&
          bothWaysItems.length === 0 &&
          items.length > 0 &&
          !search.trim() && (
            <p className="text-sm text-foreground-muted py-4 px-1">
              {t('settings.locations.items.emptyFiltered')}
            </p>
          )}
        {sortedItems.length === 0 && search.trim() && (
          <SearchNoMatch
            query={search}
            searchLabel={t('itemListToolbar.searchPlaceholder')}
            onClear={() => setSearch('')}
          />
        )}

        <NewItemDialog
          {...addItemDialog.dialogProps}
          // Catalog only; the new item enters the draft ticked, and Save
          // stocks it (owner answer Q3). Discard leaves it in the catalog.
          onSuccess={(item) => draft.add(item.id)}
          context={{
            catalogOnly: true,
            note: {
              text: t('items.addDialog.context.location'),
              target: locationName,
              targetClassName: 'normal-case',
            },
          }}
        />
        <RemoveLocationItemsDialog
          open={confirmOpen}
          locationName={locationName}
          rows={confirmRows}
          isPending={saving}
          onCancel={() => endConfirm(false)}
          onConfirm={async () => {
            const result = (await lock.run(write)) ?? false
            endConfirm(result)
          }}
        />
      </div>
    </FormLockProvider>
  )
}
