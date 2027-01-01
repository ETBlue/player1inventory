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
import { ShelfFilterPicksDialog } from '@/components/shelf/ShelfFilterPicksDialog'
import { Button } from '@/components/ui/button'
import {
  useQuickUpdatePlace,
  useQuickUpdateSave,
  useStockedItems,
} from '@/hooks'
import {
  useActiveLocationRights,
  useCreateHere,
} from '@/hooks/useActiveLocationRights'
import {
  type ApplyShelfFilterPicksVars,
  useApplyShelfFilterPicks,
} from '@/hooks/useApplyShelfFilterPicks'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useItemSearchTailWiring } from '@/hooks/useItemSearchTailWiring'
import { useItemSortData } from '@/hooks/useItemSortData'
import { useItemStocks } from '@/hooks/useItemStocks'
import { useLocations } from '@/hooks/useLocations'
import { useLocationNotesPlace, useNotesPanel } from '@/hooks/useNotesPanel'
import { usePantryBulkEdit } from '@/hooks/usePantryBulkEdit'
import { usePantryShelfGroups } from '@/hooks/usePantryGroups'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipes } from '@/hooks/useRecipes'
import {
  useShelfQuery,
  useShelvesQuery,
  useUpdateShelfMutation,
} from '@/hooks/useShelves'
import { useShowStock } from '@/hooks/useShowStock'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useTags, useTagTypes } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { useVendors } from '@/hooks/useVendors'
import { rowNameIncludes } from '@/lib/catalogNameRows'
import { pantrySwitcherGroups } from '@/lib/entitySwitcherGroups'
import {
  filterItems,
  filterItemsByConsumable,
  filterItemsByRecipes,
  filterItemsByVendors,
} from '@/lib/filterUtils'
import {
  type ConversionEdits,
  conversionsWithEdits,
  type ItemSettingsPlan,
  locationRolesStatus,
  planItemSettingsChange,
} from '@/lib/itemSettingsChange'
import { aboutOf } from '@/lib/noteAbout'
import { isInactive } from '@/lib/quantityUtils'
import { showSaveError } from '@/lib/saveError'
import {
  deriveFilterAxes,
  type FilterPicks,
  isFilterConfigSatisfiable,
  matchesFilterConfig,
} from '@/lib/shelfUtils'
import { type SortDirection, type SortField, sortItems } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import {
  consumableRuleOf,
  isConsumable,
  noteTargetOfGroup,
  type PantryItem,
} from '@/types'

interface ShelfDetailViewProps {
  shelfId: string
}

export function ShelfDetailView({ shelfId }: ShelfDetailViewProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  // The rows of the title's switcher: the Pantry shelf list, in its order
  const { entries: switcherEntries } = usePantryShelfGroups()
  const language = useAppLanguage()
  // Households H5: creating from search needs the catalog AND the location
  // right; quick update and the cart need the location right (task F.6).
  const { canCreate, createReadOnlyNote } = useCreateHere()
  const { canEditHere } = useActiveLocationRights()
  const navigate = useNavigate()
  const isUnsorted = shelfId === 'unsorted'

  const { data: allItems = [], isLoading: isItemsLoading } = useStockedItems()
  const { data: allShelves = [], isLoading: isShelvesLoading } =
    useShelvesQuery()
  const { data: shelf, isLoading: isShelfLoading } = useShelfQuery(
    isUnsorted ? '' : shelfId,
  )
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()
  const { data: vendors = [] } = useVendors()
  // `recipesData` stays `undefined` while loading: the "Mark as not
  // consumable" plan must not be built from an empty list (C28).
  const { data: recipesData, isError: recipesFailed } = useRecipes()
  const recipes = useMemo(() => recipesData ?? [], [recipesData])
  const { packageUnit } = useUnitName()

  const updateShelf = useUpdateShelfMutation()
  // Its own instance, so the toolbar's Create spins for this write only, not
  // for the search tail's "Add to shelf" (which uses `updateShelf`)
  const addCreatedToShelfWrite = useUpdateShelfMutation()
  const addItemDialog = useAddItemDialog()
  const showStock = useShowStock()
  const applyPicks = useApplyShelfFilterPicks()
  const [picksItem, setPicksItem] = useState<PantryItem | null>(null)

  const {
    sortBy: localSortBy,
    sortDirection: localSortDirection,
    setSortBy,
    setSortDirection,
  } = useSortFilter('shelf-detail', { defaultSortBy: 'name' })

  const sortBy: SortField = localSortBy
  const sortDirection: SortDirection = localSortDirection

  const {
    search,
    setSearch,
    isTagsVisible,
    filterState,
    selectedVendorIds,
    selectedRecipeIds,
    consumableFilter,
    trackingUnitFilter,
  } = useUrlSearchAndFilters()

  const [pendingItemIds, setPendingItemIds] = useState<Set<string>>(new Set())
  const [quickUpdateItemId, setQuickUpdateItemId] = useState<string | null>(
    null,
  )
  const quickUpdateItem =
    allItems.find((i) => i.id === quickUpdateItemId) ?? null
  // The total view: which place the dialog changes (sub-locations PR W2)
  const quickUpdatePlace = useQuickUpdatePlace(quickUpdateItem)
  const quickUpdateSave = useQuickUpdateSave(quickUpdatePlace.item)

  const { quantities, expiryDates, purchaseDates } = useItemSortData(allItems)

  const inShelfItems = useMemo((): PantryItem[] => {
    if (isUnsorted) {
      const selectionShelfItemIds = new Set<string>()
      for (const s of allShelves) {
        if (s.type === 'selection') {
          for (const id of s.itemIds ?? []) {
            selectionShelfItemIds.add(id)
          }
        }
      }
      const filterMatchedItemIds = new Set<string>()
      for (const s of allShelves) {
        if (s.type === 'filter' && s.filterConfig) {
          for (const item of allItems) {
            if (matchesFilterConfig(item, s.filterConfig, recipes, tags)) {
              filterMatchedItemIds.add(item.id)
            }
          }
        }
      }
      return allItems.filter(
        (item) =>
          !selectionShelfItemIds.has(item.id) &&
          !filterMatchedItemIds.has(item.id),
      )
    }

    if (!shelf) return []

    if (shelf.type === 'filter') {
      const { filterConfig } = shelf
      if (!filterConfig) return []
      return allItems.filter((item) =>
        matchesFilterConfig(item, filterConfig, recipes, tags),
      )
    }

    const itemMap = new Map(allItems.map((i) => [i.id, i]))
    return (shelf.itemIds ?? []).flatMap((id) => {
      const item = itemMap.get(id)
      return item ? [item] : []
    })
  }, [isUnsorted, shelf, allItems, allShelves, recipes, tags])

  // Select mode (bulk edit items, design B3 to B7). Every item of this group
  // stocked here can be picked, also one a search hides now (owner answer O3).
  const bulk = usePantryBulkEdit(inShelfItems)

  const sortedInShelfItems = useMemo((): PantryItem[] => {
    return sortItems(
      inShelfItems,
      quantities ?? new Map(),
      expiryDates ?? new Map(),
      purchaseDates ?? new Map(),
      sortBy,
      sortDirection,
      language,
    )
  }, [
    inShelfItems,
    sortBy,
    sortDirection,
    quantities,
    expiryDates,
    purchaseDates,
    language,
  ])

  const trimmedSearch = search.trim()

  const filteredInShelfItems = useMemo(() => {
    if (trimmedSearch) {
      return sortedInShelfItems.filter((item) =>
        rowNameIncludes(item, trimmedSearch),
      )
    }
    if (!isUnsorted) return sortedInShelfItems
    const tagFiltered = filterItems(sortedInShelfItems, filterState, tags)
    const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
    return filterItemsByTrackingUnit(
      filterItemsByConsumable(
        filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes),
        consumableFilter,
      ),
      trackingUnitFilter,
    )
  }, [
    isUnsorted,
    sortedInShelfItems,
    trimmedSearch,
    filterState,
    selectedVendorIds,
    selectedRecipeIds,
    consumableFilter,
    trackingUnitFilter,
    recipes,
    tags,
  ])
  // The Effects axis, the last step of Branch B, on the `unsorted` page only
  // (the only one with filters): one list, already sorted (owner review of
  // PR #707, round 2).
  const effect = useEffectFilter()
  const effectActive = isUnsorted && effect.active
  const displayedInShelfItems = effectActive
    ? effect.filter(filteredInShelfItems)
    : filteredInShelfItems

  const inShelfItemIds = useMemo(
    () => new Set(inShelfItems.map((i) => i.id)),
    [inShelfItems],
  )

  // Tail rows can fall outside `allItems` (stocked-here items) — bucket 3 is
  // exactly the items NOT stocked here — so vendor badges can't come from the
  // `vendorMap` below, which is only keyed over `allItems`. Computed directly
  // per row instead (mirrors PantryListView's tail card). `recipeMap` doesn't
  // have this problem — like PantryListView's, it's built from the global
  // `recipes` list, not from `allItems`, so it already covers bucket-3 items.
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

  // Whether ANY item could be made to match — an axis naming only deleted
  // entities cannot be satisfied by any press, and `groupAction` is one
  // descriptor for the WHOLE section, so such a shelf keeps the inert
  // `groupNote` rather than showing a button that cannot work.
  const filterConfig = shelf?.type === 'filter' ? shelf.filterConfig : undefined
  const canJoinFilterShelf =
    !!filterConfig && isFilterConfigSatisfiable(filterConfig, vendors, recipes)

  const axesFor = (item: PantryItem) =>
    filterConfig
      ? deriveFilterAxes(
          item,
          filterConfig,
          tags,
          tagTypes,
          vendors,
          recipes,
          language,
        )
      : []

  // The dialog's item, re-read from `allItems` rather than the frozen
  // `picksItem` snapshot: `picksItem` is a `useState` set once at press time
  // and never updates again, so if the item's tags/vendors/recipes change
  // while the dialog is still open — a concurrent edit from another tab or
  // surface, whose write invalidates `['items']` — an in-dialog retry would
  // otherwise recompute axes against the SAME stale item and re-offer (and
  // re-write) an axis that already landed elsewhere. Deriving live from
  // `allItems` is what makes "the dialog recomputes which axes are met" true;
  // `ShelfDetailView.test.tsx:555-575` exercises exactly this by mutating the
  // item directly and invalidating `['items']` from outside the dialog. The
  // `?? picksItem` fallback exists only for a concurrent removal
  // mid-interaction — a bucket-2 row is stocked here, so it is normally
  // present in `allItems`.
  const livePicksItem = picksItem
    ? (allItems.find((i) => i.id === picksItem.id) ?? picksItem)
    : null

  // The shelf's Consumable rule, if any (shelf consumable design, section 6).
  const consumableRule = consumableRuleOf(filterConfig?.consumable)

  // "Mark as not consumable" converts the item's stock at every location and
  // removes it from its recipes, the same change as the item page and the
  // quick edit dialog (C12). The plan needs three reads (C28). The stock read
  // runs only while the dialog is open for a consumable item on a Not
  // consumable shelf: `''` turns it off.
  const needsPlan =
    !!livePicksItem &&
    consumableRule === 'notConsumable' &&
    isConsumable(livePicksItem)
  const { data: picksStocks, isError: picksStocksFailed } = useItemStocks(
    needsPlan && livePicksItem ? livePicksItem.id : '',
  )
  // Names and orders the rows; a missing name falls back to the location id,
  // so the plan does not wait for it (the Info tab's rule).
  const { data: locations, isError: locationsFailed } = useLocations()
  const { canEditLocation } = usePermissions()
  const locationRoles = locationRolesStatus({
    data: locations,
    isError: locationsFailed,
  })
  // Built on every render from the data on screen, and read once on Add.
  // `null` while a read loads, `'failed'` when one failed with nothing cached.
  let consumablePlan: ItemSettingsPlan | null | 'failed' | undefined
  if (needsPlan && livePicksItem) {
    if (recipesData === undefined || picksStocks === undefined) {
      consumablePlan = recipesFailed || picksStocksFailed ? 'failed' : null
    } else {
      consumablePlan = planItemSettingsChange({
        item: livePicksItem,
        // Only the flag changes. The unit and the package size stay as
        // stored: a measurement item never gets here (C11).
        next: {
          consumable: false,
          consumeAmount: livePicksItem.consumeAmount,
          targetUnit: livePicksItem.targetUnit,
          amountPerPackage: livePicksItem.amountPerPackage,
        },
        recipes: recipesData,
        stocks: picksStocks,
        locations,
        language,
      })
    }
  }

  // Applies the picks the user made (or the ones that needed no choice).
  const applyFilterPicks = async (
    item: PantryItem,
    picks: FilterPicks,
    edits: ConversionEdits,
  ) => {
    const recipe = picks.recipeId
      ? recipes.find((r) => r.id === picks.recipeId)
      : undefined
    // "Mark as not consumable": each location's numbers, with the Target and
    // Refill the person typed (C29). The dialog keeps Add off until the plan
    // is there, so a missing plan here is a bug, not a state to save in.
    let stockConversions: ApplyShelfFilterPicksVars['stockConversions']
    if (picks.consumable === false && needsPlan) {
      if (!consumablePlan || consumablePlan === 'failed') {
        throw new Error('applyFilterPicks: the stock plan is not ready.')
      }
      // Each field written out: no `undefined` value may reach the local
      // write, which spreads the fields into the stock row.
      stockConversions = conversionsWithEdits(consumablePlan, edits).map(
        (conversion) => ({
          locationId: conversion.locationId,
          quantities: {
            unpackedQuantity: conversion.after.unpackedQuantity,
            targetQuantity: conversion.after.targetQuantity,
            refillThreshold: conversion.after.refillThreshold,
          },
        }),
      )
    }
    await applyPicks.mutateAsync({
      item,
      addTagIds: picks.tagIds,
      addVendorIds: picks.vendorId ? [picks.vendorId] : [],
      ...(recipe ? { recipe: { id: recipe.id, items: recipe.items } } : {}),
      ...(picks.consumable !== undefined
        ? { consumable: picks.consumable }
        : {}),
      ...(stockConversions && stockConversions.length > 0
        ? { stockConversions }
        : {}),
    })
  }

  // Bucket 2's action, selection shelves only: pressing it appends the item
  // to the shelf's itemIds. The dedup check is the same "already-present"
  // guard `handleAddToSelectionShelf` used to run before this hook took over,
  // and it is LOAD-BEARING, not a defensive no-op: any time an item already on
  // this shelf renders in bucket 2 with a live button, a second press appends
  // a DUPLICATE id to `itemIds`. Do not "clean it up".
  //
  // The tail's OWN press no longer opens that window: `useUpdateShelfMutation`'s
  // local `onSuccess` RETURNS its `['shelves']` invalidation, so `mutateAsync`
  // resolves only once `shelf.itemIds` has refetched, and the wiring hook
  // re-enables the rows against fresh data. What the guard still covers is
  // every path that does NOT await that refetch — `mutate` call sites, cloud
  // mode, and any concurrent write (another surface, another tab) landing
  // between this render and the press.
  //
  // Filter shelves get a `groupAction` too: pressing it always opens
  // `ShelfFilterPicksDialog` (designer ruling, 2026-08-28, reversing the
  // direct-apply bypass this shipped with — see the dated addendum in
  // docs/features/items/2026-08-26-unified-item-search-design.md's "Filter
  // shelves" section). The dialog is a double-confirm step for the
  // tags/vendors/recipe about to be applied, not only a disambiguation
  // step, so it opens even when every axis has just one option.
  // `defaultPicksFor` still matters — the dialog uses it to pre-select a
  // single-option axis so Confirm is enabled immediately — but this
  // component no longer branches on option counts itself. `groupNote`
  // survives only for a shelf whose `filterConfig` is unsatisfiable
  // outright (e.g. a vendor or recipe axis naming only deleted entities);
  // `canJoinFilterShelf` above decides that once per shelf.
  //
  // System shelves and the `unsorted` pseudo-shelf get neither — they already
  // have no add path (handleAddToSelectionShelf used to early-return for
  // them), and inventing one is out of scope here.
  //
  // `sortTail` hands BOTH tail sections the same sort the page's own list
  // uses, so a search result no longer flips to name order mid-page.
  //
  // Residual, accepted: a bucket-3 row is not stocked here, so it carries
  // ZERO_STOCK and has no entry in any of the three sort maps (they are keyed
  // over `allItems`, i.e. stocked-here items). `sortItems` handles every one
  // of those absences explicitly — `?? 0`, `?? null`, `undefined` — so nothing
  // breaks, but under `stock`, `purchased` and `expiring` every bucket-3 row
  // then compares EQUAL to every other, and the section keeps the tail's own
  // name order. Only `name` actually reorders bucket 3. Bucket 2 IS stocked
  // here, so it is in the maps and sorts fully by every field.
  //
  // That residual is the shipped behaviour on the flat pantry already:
  // `PantryListView` passes `sortTail` while feeding `useItemSortData` from
  // `useStockedItems()` — the identical shape. Widening the sort-data source
  // to cover the tail is the expensive alternative and is deliberately not
  // taken: its expiry and purchase maps do one Dexie read per item and embed
  // a `join(',')` of the whole input list in their cache keys, so widening
  // busts both caches and multiplies the queries.
  const { tailProps, hasTail, hasExactGlobalMatch } = useItemSearchTailWiring({
    inGroupIds: inShelfItemIds,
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
    ...(shelf?.type === 'selection'
      ? {
          groupAction: {
            label: t('items.searchTail.addToShelf'),
            icon: <ArrowUpFromLine />,
            onAction: async (item: PantryItem) => {
              const currentIds = shelf.itemIds ?? []
              if (currentIds.includes(item.id)) return
              await updateShelf.mutateAsync({
                id: shelf.id,
                data: { itemIds: [...currentIds, item.id] },
              })
            },
          },
        }
      : {}),
    ...(shelf?.type === 'filter' && canJoinFilterShelf
      ? {
          groupAction: {
            label: t('items.searchTail.addToShelf'),
            icon: <ArrowUpFromLine />,
            // Joining a shelf with an unmet recipe axis adds the item to a
            // recipe. A non-consumable item cannot be in a recipe (owner
            // decision 2026-11-26), so that row shows why instead of a button.
            //
            // Two rules for a shelf with a Consumable rule:
            // - C16: on a Consumable shelf the dialog marks the item
            //   consumable FIRST, so the recipe link is allowed. The note
            //   above applies only when the rule is not Consumable.
            // - C11: a Not consumable shelf cannot turn a measurement item
            //   non-consumable (the Info tab does that, with the unit). The
            //   row says so instead of a button.
            blockedNote: (item: PantryItem) => {
              if (
                consumableRule === 'notConsumable' &&
                isConsumable(item) &&
                item.targetUnit === 'measurement'
              ) {
                return t('pantry.quickUpdate.settings.consumableOnInfoTab')
              }
              return consumableRule !== 'consumable' &&
                !isConsumable(item) &&
                axesFor(item).some(
                  (axis) => axis.kind === 'recipe' && axis.metBy === undefined,
                )
                ? t('items.searchTail.notConsumable')
                : null
            },
            onAction: async (item: PantryItem) => {
              // Always open the dialog — never apply directly, regardless
              // of how many options each axis offers (designer ruling,
              // 2026-08-28: "the concept is to provide a chance to double
              // confirm the tags/vendors/recipes that are about to be
              // applied to the item"). A single-option axis still needs no
              // interaction — `ShelfFilterPicksDialog` pre-selects it via
              // `defaultPicksFor` so Confirm is enabled immediately — but
              // the user always sees the picks before they land.
              //
              // This resolves immediately, so the wiring hook clears its
              // pending id right away and the row never spins. That is
              // correct: the dialog is modal and owns the wait from here,
              // including its own pending state and inline error.
              setPicksItem(item)
            },
          },
        }
      : {}),
    ...(shelf?.type === 'filter' && !canJoinFilterShelf
      ? {
          groupNote: () => (
            <span>{t('items.searchTail.notMatchingShelf')}</span>
          ),
        }
      : {}),
  })

  const handleSortChange = (field: SortField, dir: SortDirection) => {
    setSortBy(field)
    setSortDirection(dir)
  }

  // Create from search opens Add Item (search Create design,
  // docs/features/items/2026-12-04-search-create-add-item-design.md). The
  // item is stocked here, as before. A shelf with a Consumable rule fixes
  // the switch to the rule, so the new item shows on the shelf (D6). After
  // Create, a selection shelf gets the item, as before.
  const addCreatedToShelf = async (newItem: PantryItem) => {
    if (shelf?.type !== 'selection') return
    try {
      const currentIds = shelf.itemIds ?? []
      // Awaited, so a failed shelf write reaches the catch below
      await addCreatedToShelfWrite.mutateAsync({
        id: shelf.id,
        data: { itemIds: [...currentIds, newItem.id] },
      })
    } catch (err) {
      // The item is created; only the shelf write failed
      showSaveError(err)
    }
  }
  const consumableContext =
    consumableRule === 'notConsumable'
      ? {
          consumable: false,
          consumableNote: t('items.addDialog.context.shelfNotConsumable'),
        }
      : consumableRule === 'consumable'
        ? {
            consumable: true,
            consumableNote: t('items.addDialog.context.shelfConsumable'),
          }
        : {}

  const isLoading =
    isItemsLoading || isShelvesLoading || (!isUnsorted && isShelfLoading)

  // The notes of this view (notes design 10.3, L5): the location note
  // first, then the note for this shelf at this location. The "none" view
  // ('unsorted') maps to the shelf:none note (L3, T13), so the vendor one is
  // the same note as the No vendor cart's.
  const narrowTarget = noteTargetOfGroup('shelf', shelfId)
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
              shelf
                ? displayName(shelf)
                : t('pantry.detail.fallbackTitle.shelf')
            }
          />
        ),
        // None for "Unsorted" (P4)
        about:
          shelf && !isUnsorted ? aboutOf(shelf, displayName(shelf)) : undefined,
      },
    ],
    { warnings: true },
  )

  if (isLoading) {
    return <LoadingSpinner />
  }

  const shelfName = isUnsorted
    ? t('pantry.group.noShelf')
    : shelf
      ? displayName(shelf)
      : t('pantry.detail.fallbackTitle.shelf')

  const vendorMap = new Map(
    allItems.map((item) => [
      item.id,
      vendors.filter((v) => item.vendorIds?.includes(v.id) ?? false),
    ]),
  )

  const recipeMap = new Map<string, typeof recipes>()
  for (const recipe of recipes) {
    for (const ri of recipe.items) {
      const existing = recipeMap.get(ri.itemId) ?? []
      recipeMap.set(ri.itemId, [...existing, recipe])
    }
  }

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
        title={shelfName}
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
                navigate({ to: '/', search: { groupBy: 'shelf' } })
              }
              aria-label={t('common.goBack')}
            >
              <ArrowLeft />
              <span className="hidden lg:inline">{t('common.goBack')}</span>
            </Button>
            {/* The page h1 holds the entity switcher: the shelf name opens
                the other shelfs, in the order of the Pantry shelf list
                (design docs/global/navigation/2026-12-05-entity-switcher-design.md).
                A pick REPLACES the history entry, so Go back still opens the
                list. */}
            <h1 className="flex-1 min-w-0 text-base font-regular">
              <EntitySwitcher
                kind="shelf"
                currentId={shelfId}
                currentLabel={shelfName}
                groups={pantrySwitcherGroups(
                  switcherEntries,
                  displayName,
                  t('pantry.group.noShelf'),
                )}
                onSelect={(id) =>
                  navigate({
                    to: '/',
                    search: { groupBy: 'shelf', id },
                    replace: true,
                  })
                }
                nameClassName="capitalize"
              />
            </h1>
            {notes.button}
            {!isUnsorted && (
              <Link
                to="/settings/household/shelves/$shelfId"
                params={{ shelfId }}
                aria-label={t('pantry.shelfCard.settings')}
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
              {...bulk.selectAllProps(
                displayedInShelfItems.map((item) => item.id),
              )}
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
            hideFiltersToggle={!isUnsorted}
            items={inShelfItems}
            vendors={vendors}
            recipes={recipes}
            onCreateFromSearch={
              // Creating here also stocks the item here: a catalog right AND a
              // location right (households H5 tasks F.5 and F.6). No button,
              // no Enter, and a note that says why.
              canCreate ? addItemDialog.openWith : undefined
            }
            createReadOnlyNote={createReadOnlyNote}
            hasExactMatch={hasExactGlobalMatch}
            isCreating={addCreatedToShelfWrite.isPending}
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
          {(() => {
            const activeDisplayed = displayedInShelfItems.filter(
              (item) => !isInactive(item),
            )
            const inactiveDisplayed = displayedInShelfItems.filter((item) =>
              isInactive(item),
            )

            const renderItemCard = (item: PantryItem) => (
              <ItemCard
                lastPurchaseDate={purchaseDates?.get(item.id)}
                key={item.id}
                item={item}
                tags={tags.filter((t) => item.tagIds.includes(t.id))}
                tagTypes={tagTypes}
                vendors={vendorMap.get(item.id) ?? []}
                recipes={recipeMap.get(item.id) ?? []}
                showTags={isTagsVisible}
                disabled={pendingItemIds.has(item.id)}
                isPending={pendingItemIds.has(item.id)}
                // A location viewer may not change the stock (households H5 task F.6)
                {...(canEditHere && {
                  onQuickUpdate: () => setQuickUpdateItemId(item.id),
                })}
                effect={effectActive ? effect.entryOf(item.id) : undefined}
                {...bulk.cardProps(item)}
              />
            )

            return (
              <>
                {activeDisplayed.map(renderItemCard)}
                {inactiveDisplayed.length > 0 && (
                  <ListSectionDivider>
                    {t('shopping.inactiveItems', {
                      count: inactiveDisplayed.length,
                    })}
                  </ListSectionDivider>
                )}
                {inactiveDisplayed.map(renderItemCard)}
              </>
            )
          })()}

          {trimmedSearch && <ItemSearchTail {...tailProps} />}

          {/* The guard reads the POST-search list; the message is chosen off
              the PRE-search list. Both halves are needed. Gating on
              `sortedInShelfItems` alone left a populated shelf searched for a
              non-matching query with no list, no tail and no message — a
              blank pane (issue #267). Widening the guard alone would print
              one of the three messages below while the shelf DOES hold items
              that merely do not match. Same arrangement as
              `routes/shopping/$vendorId.tsx`.

              The two inner branches are this view only.

              `isUnsorted` picks the wording, the same way the empty-group
              message below does. This component renders two different
              pages: a real shelf, which lists the items ON it, and the
              `unsorted` page, which lists the items on NO shelf. On the
              `unsorted` page "is on this shelf" would be a false statement
              about every row, so those two cases get their own keys. Do not
              collapse this branch.

              `trimmedSearch` picks between the search wording and the
              filter wording. On the `unsorted` page
              `displayedInShelfItems` is also narrowed by the tag / vendor /
              recipe filters (`hideFiltersToggle={!isUnsorted}` above), so
              the list can be emptied with no search running at all, and a
              message naming a search would be wrong there. A real shelf has
              no filters toggle, so its filter case cannot be reached and
              needs no key — with no search and `!isUnsorted` the
              `displayedInShelfItems` memo returns `sortedInShelfItems`
              unchanged, which takes the other branch below. The other two
              detail views read `isUnsorted` here as well, but they pass
              `hideFiltersToggle={true}` on both pages and narrow by search
              only, so they need no filter branch — two keys each, not
              three. */}
          {!hasTail &&
            displayedInShelfItems.length === 0 &&
            (sortedInShelfItems.length > 0 && trimmedSearch ? (
              // A search that finds nothing names the query and offers to
              // clear it (design guide *Patterns › Search*, *When nothing
              // matches*). The second line is mode-aware on `isUnsorted`.
              <SearchNoMatch
                query={search}
                searchLabel={t('itemListToolbar.searchPlaceholder')}
                onClear={() => setSearch('')}
                description={
                  isUnsorted
                    ? t('pantry.detail.noMatch.shelfUnsorted')
                    : t('pantry.detail.noMatch.shelf')
                }
              />
            ) : (
              <div className="text-center py-12 text-foreground-muted">
                {sortedInShelfItems.length > 0 ? (
                  // Only the `unsorted` page can get here with no search:
                  // its filters emptied the list. A filter keeps its own
                  // message.
                  <>
                    <p className="font-medium">
                      {t('pantry.detail.noMatch.title')}
                    </p>
                    <p className="text-sm mt-1">
                      {t('pantry.detail.noMatch.shelfUnsortedFilters')}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-medium">{t('pantry.detail.noItems')}</p>
                    <p className="text-sm mt-1">
                      {isUnsorted
                        ? t('pantry.detail.shelf.allAssigned')
                        : shelf?.type === 'filter'
                          ? t('pantry.detail.shelf.noFilterMatch')
                          : t('pantry.detail.shelf.searchToAdd')}
                    </p>
                  </>
                )}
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
      <NewItemDialog
        {...addItemDialog.dialogProps}
        // No navigation: the new item shows on this shelf
        onSuccess={(newItem) => void addCreatedToShelf(newItem)}
        context={{
          ...consumableContext,
          ...(shelf?.type === 'selection'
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
      {livePicksItem && (
        <ShelfFilterPicksDialog
          open
          onOpenChange={(v) => !v && setPicksItem(null)}
          itemName={displayName(livePicksItem)}
          shelfName={shelfName}
          axes={axesFor(livePicksItem)}
          consumablePlan={consumablePlan}
          switchedToUnit={packageUnit(livePicksItem)}
          canEditLocation={canEditLocation}
          locationRoles={locationRoles}
          onConfirm={(picks, edits) =>
            applyFilterPicks(livePicksItem, picks, edits)
          }
        />
      )}
    </div>
  )
}
