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
  useItems,
  useQuickUpdatePlace,
  useQuickUpdateSave,
  useStockedItems,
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
import { usePantryRecipeGroups } from '@/hooks/usePantryGroups'
import { useRecipes, useUpdateRecipe } from '@/hooks/useRecipes'
import { useShowStock } from '@/hooks/useShowStock'
import { useSortFilter } from '@/hooks/useSortFilter'
import { useTags, useTagTypes } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { useVendors } from '@/hooks/useVendors'
import { rowNameIncludes } from '@/lib/catalogNameRows'
import { pantrySwitcherGroups } from '@/lib/entitySwitcherGroups'
import { aboutOf } from '@/lib/noteAbout'
import { isInactive } from '@/lib/quantityUtils'
import { cookingRecipe, nonConsumableItemIds } from '@/lib/recipeConsumables'
import { showSaveError } from '@/lib/saveError'
import { type SortDirection, type SortField, sortItems } from '@/lib/sortUtils'
import { isConsumable, noteTargetOfGroup, type PantryItem } from '@/types'

interface RecipeDetailViewProps {
  recipeId: string
}

export function RecipeDetailView({ recipeId }: RecipeDetailViewProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  // The rows of the title's switcher: the Pantry recipe list, in its order
  const { entries: switcherEntries } = usePantryRecipeGroups()
  const language = useAppLanguage()
  const navigate = useNavigate()
  const isUnsorted = recipeId === 'unsorted'
  // Creating from search also stocks the item here: a catalog right AND a
  // location right, the same rule as the shelf view (households H5 F.5, F.6)
  const { canCreate, createReadOnlyNote } = useCreateHere()
  const addItemDialog = useAddItemDialog()

  const { data: allItems = [], isLoading: isItemsLoading } = useStockedItems()
  const { data: storedRecipes = [], isLoading: isRecipesLoading } = useRecipes()
  // Every item, stocked here or not, only to know which are not consumable.
  const { data: everyItem = [] } = useItems()
  // Only consumable items can be in a recipe (owner decision 2026-11-26).
  // Each recipe is read without its non-consumable items, like the cooking
  // page and the recipe group view, so an old link made before the rule
  // shows nowhere here: not in the list, not as a badge.
  const recipes = useMemo(() => {
    const nonConsumable = nonConsumableItemIds(everyItem)
    return storedRecipes.map((r) => cookingRecipe(r, nonConsumable))
  }, [storedRecipes, everyItem])
  const { data: vendors = [] } = useVendors()
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()

  const updateRecipe = useUpdateRecipe()
  // Its own instance, so the toolbar's Create spins for this write only, not
  // for the search tail's "Add to recipe" (which uses `updateRecipe`)
  const addCreatedToRecipeWrite = useUpdateRecipe()
  const showStock = useShowStock()

  const {
    sortBy: localSortBy,
    sortDirection: localSortDirection,
    setSortBy,
    setSortDirection,
  } = useSortFilter('recipe-detail', { defaultSortBy: 'name' })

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

  const recipe = recipes.find((r) => r.id === recipeId)

  const { quantities, expiryDates, purchaseDates } = useItemSortData(allItems)

  const inScopeItems = useMemo((): PantryItem[] => {
    if (isUnsorted) {
      const allIds = new Set(
        recipes.flatMap((r) => r.items.map((ri) => ri.itemId)),
      )
      return allItems.filter((i) => !allIds.has(i.id))
    }
    if (!recipe) return []
    const ids = new Set(recipe.items.map((ri) => ri.itemId))
    return allItems.filter((i) => ids.has(i.id))
  }, [isUnsorted, allItems, recipes, recipe])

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
  // not a test can observe the difference. As on `VendorDetailView`, swapping
  // in `displayedItems` is an EQUIVALENT MUTANT today: this page's only
  // narrowing of `inScopeItems` is the same name match the tail already
  // applies, so the two sets agree on every id the tail can ask about. That
  // is an accident of the current derivation, not a licence.
  const inGroupIds = useMemo(
    () => new Set(inScopeItems.map((i) => i.id)),
    [inScopeItems],
  )

  // Keyed by walking the global `recipes` list rather than
  // `allItems`, so it resolves bucket-3 rows (not stocked here, hence
  // absent from `allItems`) just as well as list rows. Both renderers below
  // read it, so a tail row carries exactly the recipe badges its list-row
  // counterpart would. Vendor badges must still be computed per row from the
  // full `vendors` list, for the same reason `vendorMap` (keyed over
  // `allItems`) cannot serve tail rows.
  const recipeMap = new Map<string, typeof recipes>()
  for (const r of recipes) {
    for (const ri of r.items) {
      const existing = recipeMap.get(ri.itemId) ?? []
      recipeMap.set(ri.itemId, [...existing, r])
    }
  }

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

  // Bucket 2's action on a real recipe page. Membership lives on the RECIPE
  // (`Recipe.items: RecipeItem[]`), not on the item, so this appends a
  // `RecipeItem` and writes the whole array back — the shape
  // `settings/household/recipes/$id/items.tsx` already uses. The dedup check is
  // LOAD-BEARING, not decorative: any time an item already in this recipe
  // renders in bucket 2 with a live button, a second press appends a SECOND
  // `RecipeItem` with the same `itemId`, which cooking then double-counts as
  // an ingredient. Do not "clean it up".
  //
  // The tail's OWN press no longer opens that window: `useUpdateRecipe`'s
  // local `onSuccess` RETURNS its `['recipes']` invalidation, so `mutateAsync`
  // resolves only once `recipe.items` has refetched, and the wiring hook
  // re-enables the rows against fresh data. Cloud is NOT an exception here —
  // both of `useUpdateRecipe`'s cloud branches (`mutate` and `mutateAsync`)
  // go through `runCloudUpdate` in `useRecipes.ts`, which awaits
  // `refetchAfterWrite` over `GetRecipes` and `GetRecipe` after the write
  // (a failed read does not reject the save). What the guard
  // still covers is every path that does NOT await that refetch — `mutate`
  // call sites, whose continuation runs without awaiting the returned promise
  // (e.g. `items/$id/recipes.tsx:45`) — and any concurrent write
  // (another surface, another tab) landing between this render and the press.
  async function handleAddToRecipe(item: PantryItem) {
    if (isUnsorted || !recipe) return
    if (recipe.items.some((ri) => ri.itemId === item.id)) return
    // Only consumable items can be in a recipe (owner decision 2026-11-26).
    // The row shows a note instead of the button; this covers the press.
    if (!isConsumable(item)) return
    await updateRecipe.mutateAsync({
      id: recipe.id,
      updates: {
        items: [
          ...recipe.items,
          // `|| 1`, NOT `?? 1`: an item may legitimately carry consumeAmount 0
          // (explicitly set, imported, or created while 0 was the default),
          // and `defaultAmount: 0` means "optional, unchecked" in cooking — so
          // `?? 1` would add an ingredient that silently does nothing. Same
          // reasoning, same operator, as `settings/household/recipes/$id/items.tsx`.
          { itemId: item.id, defaultAmount: item.consumeAmount || 1 },
        ],
      },
    })
  }

  // The "Not added to recipe" page's bucket 2 is inert but never silent: its
  // group is "items in NO recipe", so an action there would have to REMOVE the
  // item from every recipe — destructive, the opposite of every other bucket-2
  // action. Each row names the recipes already holding it instead. Recipe
  // names ARE subject to the app's title-case convention (only vendor and
  // location names are excluded), so this `capitalize` is the mirror image of
  // `VendorDetailView`'s `normal-case`.
  const renderRecipesNote = (item: PantryItem) => (
    <span className="capitalize">
      {t('items.searchTail.inRecipes', {
        recipes: (recipeMap.get(item.id) ?? [])
          .map((r) => displayName(r))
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
  // The unresolved-recipe window gets NEITHER descriptor: when no recipe in
  // `useRecipes()` carries `recipeId` — it was deleted, or the id never
  // existed at all (a stale bookmark, a hand-typed `?id=`), since
  // `validateSearch` in `routes/index.tsx` passes `id` through as an
  // arbitrary string with no existence check — there would be no
  // `recipe.items` to append to, so bucket 2 is simply absent for that
  // render. A still-loading `useRecipes()` is NOT one of those cases: the
  // `<LoadingSpinner />` below returns before any tail is rendered.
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
    ...(!isUnsorted && recipe
      ? {
          groupAction: {
            label: t('items.searchTail.addToRecipe'),
            onAction: handleAddToRecipe,
            icon: <ArrowUpFromLine />,
            blockedNote: (item: PantryItem) =>
              isConsumable(item) ? null : t('items.searchTail.notConsumable'),
          },
        }
      : {}),
    ...(isUnsorted ? { groupNote: renderRecipesNote } : {}),
  })

  // Search Create (docs/features/items/2026-12-04-search-create-add-item-design.md):
  // after Add Item created the item (stocked here), a real recipe page adds
  // it to this recipe, the same way as the recipe's Items tab
  // (`settings/household/recipes/$id/items.tsx`). It appends to the STORED
  // items, not to `recipe.items`: that list hides old non-consumable links,
  // and writing it back would delete them.
  const addCreatedToRecipe = async (newItem: PantryItem) => {
    const stored = storedRecipes.find((r) => r.id === recipeId)
    if (isUnsorted || !stored) return
    try {
      await addCreatedToRecipeWrite.mutateAsync({
        id: stored.id,
        updates: {
          items: [
            ...stored.items,
            // `|| 1`, not `?? 1`: `defaultAmount: 0` means "optional,
            // unchecked" in cooking (see `handleAddToRecipe` above)
            { itemId: newItem.id, defaultAmount: newItem.consumeAmount || 1 },
          ],
        },
      })
    } catch (err) {
      // The item is created; only the recipe write failed
      showSaveError(err)
    }
  }

  const handleSortChange = (field: SortField, dir: SortDirection) => {
    setSortBy(field)
    setSortDirection(dir)
  }

  const isLoading = isItemsLoading || isRecipesLoading

  // The notes of this view (notes design 10.3, L5): the location note
  // first, then the note for this recipe at this location. The "none" view
  // ('unsorted') maps to the recipe:none note (L3, T13), so the vendor one is
  // the same note as the No vendor cart's.
  const narrowTarget = noteTargetOfGroup('recipe', recipeId)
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
              recipe
                ? displayName(recipe)
                : t('pantry.detail.fallbackTitle.recipe')
            }
          />
        ),
        // None for "Not added to recipe" (P4)
        about: recipe ? aboutOf(recipe, displayName(recipe)) : undefined,
      },
    ],
    { warnings: true },
  )

  if (isLoading) {
    return <LoadingSpinner />
  }

  const title = isUnsorted
    ? t('pantry.group.noRecipe')
    : recipe
      ? displayName(recipe)
      : t('pantry.detail.fallbackTitle.recipe')

  const vendorMap = new Map(
    allItems.map((item) => [
      item.id,
      vendors.filter((v) => item.vendorIds?.includes(v.id) ?? false),
    ]),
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
                navigate({ to: '/', search: { groupBy: 'recipe' } })
              }
              aria-label={t('common.goBack')}
            >
              <ArrowLeft />
              <span className="hidden lg:inline">{t('common.goBack')}</span>
            </Button>
            {/* The page h1 holds the entity switcher: the recipe name opens
                the other recipes, in the order of the Pantry recipe list
                (design docs/global/navigation/2026-12-05-entity-switcher-design.md).
                A pick REPLACES the history entry, so Go back still opens the
                list. `w-0`: the name takes only the free space and
                truncates, so a long name cannot push the buttons after it
                off a phone screen (issue #544). */}
            <h1 className="flex-1 min-w-0 w-0 text-base font-regular">
              <EntitySwitcher
                kind="recipe"
                currentId={recipeId}
                currentLabel={title}
                groups={pantrySwitcherGroups(
                  switcherEntries,
                  displayName,
                  t('pantry.group.noRecipe'),
                )}
                onSelect={(id) =>
                  navigate({
                    to: '/',
                    search: { groupBy: 'recipe', id },
                    replace: true,
                  })
                }
                nameClassName="capitalize"
              />
            </h1>
            {notes.button}
            {!isUnsorted && (
              <Link
                to="/settings/household/recipes/$id"
                params={{ id: recipeId }}
                aria-label={t('pantry.detail.recipeSettings')}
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
            isCreating={addCreatedToRecipeWrite.isPending}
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
              `sortedItems` alone left a populated recipe searched for a
              non-matching query with no list, no tail and no message — a
              blank pane (issue #267). Widening the guard alone would print
              "No items are assigned to this recipe" while items ARE assigned
              and merely do not match the query. Same arrangement as
              `routes/shopping/$vendorId.tsx`. */}
          {!hasTail &&
            displayedItems.length === 0 &&
            (sortedItems.length > 0 ? (
              // A search that finds nothing names the query and offers to
              // clear it (design guide *Patterns › Search*, *When nothing
              // matches*). The second line stays mode-aware on
              // `isUnsorted`: on the `unsorted` page "is assigned to this
              // recipe" would be false about every row. This view has no
              // filter case (`hideFiltersToggle` on both pages), so a
              // non-empty source list with an empty displayed list means a
              // search is running.
              <SearchNoMatch
                query={search}
                searchLabel={t('itemListToolbar.searchPlaceholder')}
                onClear={() => setSearch('')}
                description={
                  isUnsorted
                    ? t('pantry.detail.noMatch.recipeUnsorted')
                    : t('pantry.detail.noMatch.recipe')
                }
              />
            ) : (
              <div className="text-center py-12 text-foreground-muted">
                <p className="font-medium">{t('pantry.detail.noItems')}</p>
                <p className="text-sm mt-1">
                  {isUnsorted
                    ? t('pantry.detail.recipe.allAssigned')
                    : t('pantry.detail.recipe.noneAssigned')}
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
      <NewItemDialog
        {...addItemDialog.dialogProps}
        // No navigation: the new item shows in this list
        onSuccess={(newItem) => void addCreatedToRecipe(newItem)}
        context={
          !isUnsorted && recipe
            ? {
                // A recipe refuses a non-consumable item (design D6)
                consumable: true,
                consumableNote: t('items.addDialog.context.recipeConsumable'),
                note: {
                  text: t('items.addDialog.context.recipe'),
                  target: displayName(recipe),
                  targetClassName: 'capitalize',
                },
              }
            : // The "not in a recipe" page: create only, no follow-up
              {}
        }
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
