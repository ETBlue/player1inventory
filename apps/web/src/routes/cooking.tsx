import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Minus,
  Plus,
  Settings,
  X,
} from 'lucide-react'
import React, { useCallback, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ItemCard } from '@/components/item/ItemCard'
import { NoLocationsGate } from '@/components/location/NoLocationsGate'
import { PlaceChoiceList } from '@/components/location/PlaceChoiceList'
import { ActiveSubLocationViewMenu } from '@/components/location/SubLocationViewMenu'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { CookingControlBar } from '@/components/recipe/CookingControlBar'
import { NewRecipeDialog } from '@/components/recipe/NewRecipeDialog'
import { ListHeaderRows } from '@/components/shared/ListHeaderRows'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SearchNoMatch } from '@/components/shared/SearchNoMatch'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardMetadata,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { pantryVariables, useItemsInView, useTags, useTagTypes } from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useActiveLocationRights } from '@/hooks/useActiveLocationRights'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useItemSortData } from '@/hooks/useItemSortData'
import {
  NotesPlaces,
  useLocationNotesPlace,
  useNotesPanel,
} from '@/hooks/useNotesPanel'
import { usePermissions } from '@/hooks/usePermissions'
import { useConsumeRecipes, useRecipes } from '@/hooks/useRecipes'
import { useSubLocationView } from '@/hooks/useSubLocationView'
import { compareRowsByName, rowNameIncludes } from '@/lib/catalogNameRows'
import { namesOrLegacy } from '@/lib/catalogRows'
import { formatDate } from '@/lib/formatDate'
import { aboutOf } from '@/lib/noteAbout'
import {
  getCurrentQuantity,
  isEmptyStock,
  isLowStock,
  isStockedHere,
  roundToStep,
} from '@/lib/quantityUtils'
import {
  cookingRecipe,
  isNotConsumableError,
  nonConsumableItemIds,
} from '@/lib/recipeConsumables'
import { searchMatchRange } from '@/lib/searchMatchRange'
import { cookingPlaceChoices, cookingTakes } from '@/lib/treePlaces'
import type { TreePantryItem } from '@/lib/treeStock'
import { COOKING_LOG_KEY, type CookingLogParams } from '@/types'

function highlight(text: string, raw: string): React.ReactNode {
  // The mark shows what the search found, so it compares the same way
  // (`searchText`: NFKC, trim, lower case). `searchMatchRange` gives offsets
  // into the ORIGINAL text, because NFKC can change its length.
  const range = searchMatchRange(text, raw)
  if (!range) return text
  const [start, end] = range
  return (
    <>
      {text.slice(0, start)}
      <mark className="bg-background-highlight text-foreground-emphasized rounded-sm not-italic">
        {text.slice(start, end)}
      </mark>
      {text.slice(end)}
    </>
  )
}

export const Route = createFileRoute('/cooking')({
  component: CookingRoute,
  validateSearch: (search: Record<string, unknown>) => ({
    sort:
      search.sort === 'name' || search.sort === 'count'
        ? (search.sort as 'name' | 'count')
        : ('recent' as const),
    dir: search.dir === 'desc' ? ('desc' as const) : ('asc' as const),
    q: typeof search.q === 'string' ? search.q : '',
    expanded: typeof search.expanded === 'string' ? search.expanded : '',
  }),
})

// Households H5 task F.7: with no location, the page is not rendered at all
// (`NoLocationsGate`), so none of its location-scoped reads run.
function CookingRoute() {
  return (
    <NoLocationsGate>
      <CookingPage />
    </NoLocationsGate>
  )
}

function CookingPage() {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  // The location note (notes design 10.3): the button in row 1, the panel in
  // the header's note slot
  const locationPlace = useLocationNotesPlace()
  const notes = useNotesPanel([locationPlace])
  const displayName = useDisplayName()
  const language = useAppLanguage()
  // Creating a recipe is a catalog write: not for a household member
  // (households H5 task F.5). Cooking itself is a location right (F.6).
  const { canEditCatalog, roleKnown } = usePermissions()
  // Cooking writes this location's stock: `participant` or higher
  const { canEditHere, isViewerHere } = useActiveLocationRights()
  // The disabled checkboxes name the view-only note in `aria-describedby`.
  // Only for a KNOWN viewer: the note renders only then.
  const viewOnlyNoteId = useId()
  const navigate = useNavigate()
  const { sort, dir, q, expanded } = Route.useSearch()
  const { data: allRecipes = [] } = useRecipes()
  // On the total view (sub-locations plan PR W2b, design 4.4) an item
  // stocked anywhere in the tree is its total line, with its places: the
  // cook uses what the tree holds
  const { data: items = [] } = useItemsInView()
  const { activeLocationId } = useActiveLocation()
  const { totalView } = useSubLocationView()
  // Cooking is only for consumable items (owner decision 2026-11-26). Every
  // recipe on this page is the recipe WITHOUT its non-consumable items, so
  // the list, the counts, the sort by item count, the search and the consume
  // write all read one filtered list. A recipe still keeps its stored link;
  // only this page leaves it out. This is the only place that applies the
  // rule here: do not add a second filter further down.
  const recipes = useMemo(() => {
    const nonConsumableIds = nonConsumableItemIds(items)
    return allRecipes.map((recipe) => cookingRecipe(recipe, nonConsumableIds))
  }, [allRecipes, items])
  const consumeRecipes = useConsumeRecipes()
  // tags and tagTypes are passed to ItemCard for API consistency;
  // tag badges are suppressed in cooking mode by ItemCard itself
  const { data: tags = [] } = useTags()
  const { data: tagTypes = [] } = useTagTypes()

  // recipeId -> (itemId -> currentAmount)
  const [sessionAmounts, setSessionAmounts] = useState<
    Map<string, Map<string, number>>
  >(new Map())
  const expandedRecipeIds = useMemo(
    () => new Set(expanded ? expanded.split(',') : []),
    [expanded],
  )
  const [sessionServings, setSessionServings] = useState<Map<string, number>>(
    new Map(),
  )
  // Map<recipeId, Set<itemId>> — tracks which items are included per recipe
  const [checkedItemIds, setCheckedItemIds] = useState<
    Map<string, Set<string>>
  >(new Map())
  const [showDoneDialog, setShowDoneDialog] = useState(false)
  // The places the person ticked for an item in the Done confirm (item id →
  // location ids; owner answer of 2026-12-28 on PR #749). No entry means
  // every place that holds the item. Cleared each time the confirm opens, so
  // the default shows again.
  const [cookPicks, setCookPicks] = useState<Record<string, string[]>>({})
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [isConfirmingDone, setIsConfirmingDone] = useState(false)
  const [newRecipeDialogOpen, setNewRecipeDialogOpen] = useState(false)
  const [newRecipeInitialName, setNewRecipeInitialName] = useState('')

  // One request for the whole recipe list's dates. `purchaseDates` feeds each
  // `ItemCard`'s expiry estimate; the card no longer fetches its own (#305).
  const { expiryDates, purchaseDates } = useItemSortData(items)

  // An item is consumable in the active location only if it has stock there.
  // `useItems()` joins the active-location ItemStock; `stockId` is undefined when
  // the item isn't stocked here, so such recipe items are shown unavailable and
  // never consumed.
  //
  // BOTH MODES since PR 3b. Cloud used to bypass the gate — not because its
  // items lacked a `stockId` (they have carried one since PR 2), but because
  // `consumeRecipes` wrote the caller's DEFAULT location's stock, so cooking
  // consumed from a location this list was not scoped to. PR 3b Task 3 gave
  // `ConsumeRecipesInput` its own `locationId` and Task 4 made it required, so
  // the cook takes stock out of exactly the location this list is scoped to.
  const availableItemIds = useMemo(
    () => new Set(items.filter(isStockedHere).map((i) => i.id)),
    [items],
  )
  const isItemAvailable = (itemId: string) => availableItemIds.has(itemId)

  const sortedRecipes = useMemo(() => {
    const sorted = [...recipes].sort((a, b) => {
      if (sort === 'recent') {
        // Undefined (never cooked) always sorts last regardless of direction
        if (!a.lastCookedAt && !b.lastCookedAt) return 0
        if (!a.lastCookedAt) return 1
        if (!b.lastCookedAt) return -1
        const aTime = a.lastCookedAt.getTime()
        const bTime = b.lastCookedAt.getTime()
        // asc = most recently cooked first (mirrors "Expiring" where asc = soonest first)
        return dir === 'asc' ? bTime - aTime : aTime - bTime
      }
      if (sort === 'count') {
        const diff = a.items.length - b.items.length
        return dir === 'asc' ? diff : -diff
      }
      // Default: the shown name, then the id
      const cmp = compareRowsByName(a, b, language)
      return dir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [recipes, sort, dir, language])

  const lowerQuery = q.toLowerCase().trim()

  const displayRecipes = lowerQuery
    ? sortedRecipes.filter((recipe) => {
        // Any name, in any language (catalog names, task D.4). A row found
        // by its other-language name shows its shown name with no mark
        // (decision D4).
        const titleMatch = rowNameIncludes(recipe, lowerQuery)
        const itemMatch = recipe.items.some((ri) => {
          const item = items.find((i) => i.id === ri.itemId)
          return item ? rowNameIncludes(item, lowerQuery) : false
        })
        return titleMatch || itemMatch
      })
    : sortedRecipes

  // The set of recipe items stocked in the active location — the same value
  // that drives the card's availability line and its disabled state.
  const getAvailableRecipeItems = (recipe: (typeof recipes)[number]) =>
    recipe.items.filter((ri) => isItemAvailable(ri.itemId))

  // A recipe with nothing stocked here sinks below the divider. It stays
  // visible and stays disabled — position and interactivity are independent
  // axes, so this changes only where the card sits.
  //
  // BOTH MODES since PR 3b. Cloud used to skip the partition
  // (`!isCloud && ...`), because the availability set it partitions on was
  // itself un-scoped there — see `availableItemIds` above, which no longer
  // branches on the mode.
  //
  // Partitioning with two filters rather than a sort key: filter preserves
  // relative order, so the user's chosen sort survives within each half instead
  // of being overridden by a stocked-ness primary key.
  const isRecipeUnstockedHere = (recipe: (typeof recipes)[number]) =>
    getAvailableRecipeItems(recipe).length === 0
  const stockedRecipes = displayRecipes.filter((r) => !isRecipeUnstockedHere(r))
  const unstockedRecipes = displayRecipes.filter(isRecipeUnstockedHere)

  const getSearchMatchedItemIds = (
    recipe: (typeof recipes)[0],
  ): Set<string> | null => {
    if (!lowerQuery) return null
    const matched = recipe.items
      .filter((ri) => {
        const item = items.find((i) => i.id === ri.itemId)
        return item ? rowNameIncludes(item, lowerQuery) : false
      })
      .map((ri) => ri.itemId)
    return matched.length > 0 ? new Set(matched) : null
  }

  // Initializes amounts and servings for a recipe (idempotent — no-op if already initialized)
  const initializeAmountsAndServings = (
    recipeId: string,
    recipe: (typeof recipes)[0],
    currentAmounts: Map<string, Map<string, number>>,
    currentServings: Map<string, number>,
  ) => {
    if (currentAmounts.has(recipeId)) {
      return { amounts: currentAmounts, servings: currentServings }
    }
    const recipeAmountMap = new Map<string, number>()
    for (const ri of recipe.items) {
      recipeAmountMap.set(ri.itemId, ri.defaultAmount)
    }
    return {
      amounts: new Map(currentAmounts).set(recipeId, recipeAmountMap),
      servings: new Map(currentServings).set(recipeId, 1),
    }
  }

  // Returns the default checked item set for a recipe (items with defaultAmount
  // > 0 that are stocked in the active location — unavailable items are skipped).
  const getDefaultCheckedItems = (recipe: (typeof recipes)[0]): Set<string> => {
    const set = new Set<string>()
    for (const ri of recipe.items) {
      if (ri.defaultAmount > 0 && isItemAvailable(ri.itemId)) set.add(ri.itemId)
    }
    return set
  }

  const handleToggleExpand = (recipeId: string) => {
    const recipe = recipes.find((r) => r.id === recipeId)
    if (!recipe) return

    const newSet = new Set(expandedRecipeIds)
    if (newSet.has(recipeId)) {
      newSet.delete(recipeId)
      navigate({
        to: '/cooking',
        search: (prev) => ({
          sort: (prev.sort ?? 'recent') as 'name' | 'recent' | 'count',
          dir: (prev.dir ?? 'asc') as 'asc' | 'desc',
          q: prev.q ?? '',
          expanded: [...newSet].join(','),
        }),
        replace: true,
      })
      return
    }

    // Expanding — initialize amounts/servings if first time (checkedItemIds untouched)
    newSet.add(recipeId)
    const { amounts, servings } = initializeAmountsAndServings(
      recipeId,
      recipe,
      sessionAmounts,
      sessionServings,
    )
    navigate({
      to: '/cooking',
      search: (prev) => ({
        sort: (prev.sort ?? 'recent') as 'name' | 'recent' | 'count',
        dir: (prev.dir ?? 'asc') as 'asc' | 'desc',
        q: prev.q ?? '',
        expanded: [...newSet].join(','),
      }),
      replace: true,
    })
    setSessionAmounts(amounts)
    setSessionServings(servings)
  }

  const handleToggleRecipeCheckbox = (recipeId: string) => {
    const recipe = recipes.find((r) => r.id === recipeId)
    if (!recipe) return

    // Initialize amounts/servings if first time interacting
    const { amounts, servings } = initializeAmountsAndServings(
      recipeId,
      recipe,
      sessionAmounts,
      sessionServings,
    )
    setSessionAmounts(amounts)
    setSessionServings(servings)

    // Toggle based on default items (defaultAmount > 0); fall back to all items
    // if none have defaults. Unavailable items (not stocked here) are excluded.
    const currentChecked = checkedItemIds.get(recipeId) ?? new Set()
    const availableItems = recipe.items.filter((ri) =>
      isItemAvailable(ri.itemId),
    )
    const defaultItems = availableItems.filter((ri) => ri.defaultAmount > 0)
    const effectiveItems =
      defaultItems.length > 0 ? defaultItems : availableItems
    const allEffectiveChecked =
      effectiveItems.length > 0 &&
      effectiveItems.every((ri) => currentChecked.has(ri.itemId))

    const updatedItemIds = new Map(checkedItemIds)
    if (allEffectiveChecked) {
      // All effective items checked → uncheck all
      updatedItemIds.set(recipeId, new Set())
    } else {
      // Some or none checked → check all effective (available) items
      const toCheck =
        defaultItems.length > 0
          ? getDefaultCheckedItems(recipe)
          : new Set(availableItems.map((ri) => ri.itemId))
      updatedItemIds.set(recipeId, toCheck)
    }
    setCheckedItemIds(updatedItemIds)
  }

  const handleAdjustServings = (recipeId: string, delta: number) => {
    const current = sessionServings.get(recipeId) ?? 1
    const next = Math.max(1, current + delta)
    setSessionServings(new Map(sessionServings).set(recipeId, next))
  }

  const handleAdjustAmount = (
    recipeId: string,
    itemId: string,
    delta: number,
  ) => {
    const newAmounts = new Map(sessionAmounts)
    const recipeAmounts = new Map(newAmounts.get(recipeId) ?? [])
    const current = recipeAmounts.get(itemId) ?? 0
    const item = items.find((i) => i.id === itemId)
    const step = (item?.consumeAmount ?? 0) > 0 ? (item?.consumeAmount ?? 1) : 1
    const next = roundToStep(Math.max(0, current + delta * step), step)
    recipeAmounts.set(itemId, next)
    newAmounts.set(recipeId, recipeAmounts)
    setSessionAmounts(newAmounts)
  }

  const handleToggleItem = (recipeId: string, itemId: string) => {
    // Unavailable items (not stocked in the active location) can't be toggled.
    if (!isItemAvailable(itemId)) return
    const newCheckedItemIds = new Map(checkedItemIds)
    const itemSet = new Set(newCheckedItemIds.get(recipeId) ?? [])
    if (itemSet.has(itemId)) {
      itemSet.delete(itemId)
    } else {
      itemSet.add(itemId)
    }
    newCheckedItemIds.set(recipeId, itemSet)
    setCheckedItemIds(newCheckedItemIds)
  }

  // Aggregate total amounts per item across all checked recipes
  const totalByItemId = useMemo(() => {
    const totals = new Map<string, number>()
    for (const [recipeId, recipeAmounts] of sessionAmounts) {
      const servings = sessionServings.get(recipeId) ?? 1
      const included = checkedItemIds.get(recipeId) ?? new Set()
      // Only items the recipe still lists on THIS page. The session maps were
      // filled from an earlier render, so an item that turned non-consumable
      // since then (a live update) would otherwise still be consumed. This
      // reads the same filtered `recipes` list; it is not a second rule.
      const listed = new Set(
        recipes.find((r) => r.id === recipeId)?.items.map((ri) => ri.itemId),
      )
      for (const [itemId, amount] of recipeAmounts) {
        // Skip items not stocked in the active location — they can't be consumed.
        if (
          amount > 0 &&
          included.has(itemId) &&
          listed.has(itemId) &&
          availableItemIds.has(itemId)
        ) {
          totals.set(itemId, (totals.get(itemId) ?? 0) + servings * amount)
        }
      }
    }
    return totals
  }, [
    sessionAmounts,
    sessionServings,
    checkedItemIds,
    availableItemIds,
    recipes,
  ])

  // The places ticked in the Done confirm for a line that still hold the
  // item, in expiry order. Left out: every place (the default).
  const chosenPlacesOf = useCallback(
    (item: TreePantryItem) => {
      const picked = cookPicks[item.id]
      if (!picked) return undefined
      return cookingPlaceChoices(item).filter((place) =>
        picked.includes(place.locationId),
      )
    },
    [cookPicks],
  )

  // The items the Done confirm asks about: in two or more places of the
  // tree that hold some stock. The places are in expiry order (the
  // location itself where its date puts it), all ticked at first.
  const cookChoiceRows = Array.from(totalByItemId.keys()).flatMap((itemId) => {
    const item = items.find((i) => i.id === itemId)
    if (!item) return []
    const choices = cookingPlaceChoices(item)
    if (choices.length < 2) return []
    const chosen = chosenPlacesOf(item) ?? choices
    return [
      {
        id: item.id,
        itemLabel: displayName(item),
        checked: chosen.map((place) => place.locationId),
        options: choices.map((place) => {
          const quantity = getCurrentQuantity(place.item)
          const due = place.item.dueDate
          return {
            value: place.locationId,
            label: place.label,
            detail:
              due instanceof Date && !Number.isNaN(due.getTime())
                ? t('cooking.doneDialog.placeDetail', {
                    quantity,
                    date: formatDate(due, language),
                  })
                : t('cooking.doneDialog.placeDetailNoDate', { quantity }),
          }
        }),
      },
    ]
  })

  // Items that would go below 0 after consumption
  const insufficientItems = useMemo(() => {
    return Array.from(totalByItemId.entries())
      .map(([itemId, amount]) => {
        const item = items.find((i) => i.id === itemId)
        if (!item) return null
        // The ticked places give only their own stock; the default uses
        // every place of the line (its total)
        const chosen = chosenPlacesOf(item)
        const available = chosen
          ? chosen.reduce(
              (sum, place) => sum + Math.max(0, getCurrentQuantity(place.item)),
              0,
            )
          : getCurrentQuantity(item)
        if (available >= amount) return null
        return {
          item,
          requested: amount,
          available,
        }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  }, [totalByItemId, items, chosenPlacesOf])

  const handleConfirmDone = async () => {
    const now = new Date()

    // Build item → the recipes that used it, for the log. Ids plus a name
    // snapshot (design 2026-11-25, inventory log layout): the Log tab shows a
    // recipe's CURRENT name while it still exists.
    const recipesByItemId = new Map<string, CookingLogParams['recipes']>()
    for (const [recipeId, itemSet] of checkedItemIds) {
      const recipe = recipes.find((r) => r.id === recipeId)
      if (!recipe) continue
      for (const itemId of itemSet) {
        const list = recipesByItemId.get(itemId) ?? []
        // `name` is the name this page shows (`displayName`, catalog names D.3);
        // `names` the whole map (catalog names, plan task W.6).
        list.push({
          id: recipe.id,
          name: displayName(recipe),
          names: namesOrLegacy(recipe.names, recipe.name),
        })
        recipesByItemId.set(itemId, list)
      }
    }

    const cookedRecipeIds = [...checkedItemIds.entries()]
      .filter(([, itemSet]) => itemSet.size > 0)
      .map(([recipeId]) => recipeId)

    // Households H3b task B.6: the page sends the amount used (`delta` is
    // minus it, the inventory log's signed change) and no final numbers.
    // Cloud: the server computes them in one transaction. Local:
    // `useConsumeRecipes` computes them from `localStock`, as this page did
    // before.
    const itemInputs = Array.from(totalByItemId.entries()).flatMap(
      ([itemId, totalAmount]) => {
        const item = items.find((i) => i.id === itemId)
        if (!item) return []
        // Data only, no `note`. `recipes` may be empty; the Log tab then
        // says "Used in cooking".
        const logParams: CookingLogParams = {
          recipes: recipesByItemId.get(itemId) ?? [],
        }
        // One line per place it is taken from, in expiry order over the
        // ticked places. A take at the active location itself names no
        // place: the own view sends what it always sent.
        return cookingTakes(
          item,
          totalAmount,
          activeLocationId,
          chosenPlacesOf(item)?.map((place) => place.locationId),
        ).map((take) => ({
          itemId,
          delta: -take.amount,
          logKey: COOKING_LOG_KEY,
          logParams,
          ...(take.locationId !== activeLocationId
            ? { locationId: take.locationId }
            : {}),
        }))
      },
    )

    await consumeRecipes.mutateAsync({
      occurredAt: now,
      recipeIds: cookedRecipeIds,
      items: itemInputs,
      // Local mode computes the new numbers from these rows: one per place
      // on the total view
      localStock: items.flatMap((item) =>
        item.places ? item.places.map((place) => place.item) : [item],
      ),
      ...(totalView ? { pantry: pantryVariables(activeLocationId, true) } : {}),
    })

    // Reset session state (expand/collapse is preserved)
    setSessionServings(new Map())
    setSessionAmounts(new Map())
    setCheckedItemIds(new Map())
  }

  const handleConfirmCancel = () => {
    // Reset session state (expand/collapse is preserved)
    setSessionServings(new Map())
    setSessionAmounts(new Map())
    setCheckedItemIds(new Map())
    setShowCancelDialog(false)
  }

  const anyChecked = [...checkedItemIds.values()].some((set) => set.size > 0)
  const recipesBeingConsumed = [...checkedItemIds.values()].filter(
    (set) => set.size > 0,
  ).length
  const selectedRecipeNames = [...checkedItemIds.entries()]
    .filter(([, set]) => set.size > 0)
    .map(([recipeId]) =>
      displayName(recipes.find((r) => r.id === recipeId) ?? {}),
    )
    .filter(Boolean)
  const totalServings = [...checkedItemIds.entries()]
    .filter(([, set]) => set.size > 0)
    .reduce((sum, [recipeId]) => sum + (sessionServings.get(recipeId) ?? 1), 0)

  const renderRecipeCard = (recipe: (typeof recipes)[number]) => {
    const searchMatchedItemIds = getSearchMatchedItemIds(recipe)
    const isExpanded = searchMatchedItemIds
      ? true
      : expandedRecipeIds.has(recipe.id)
    const recipeAmounts = sessionAmounts.get(recipe.id)
    const checkedCount = checkedItemIds.get(recipe.id)?.size ?? 0
    const totalItemCount = recipe.items.length

    // Tri-state for recipe checkbox — based on default items (defaultAmount > 0);
    // falls back to all items when none have a default amount. Items not
    // stocked in the active location are unavailable and excluded.
    const availableRecipeItems = getAvailableRecipeItems(recipe)
    const defaultItemIds = new Set(
      availableRecipeItems
        .filter((ri) => ri.defaultAmount > 0)
        .map((ri) => ri.itemId),
    )
    const effectiveItemIds =
      defaultItemIds.size > 0
        ? defaultItemIds
        : new Set(availableRecipeItems.map((ri) => ri.itemId))
    const checkedEffectiveCount = [
      ...(checkedItemIds.get(recipe.id) ?? new Set()),
    ].filter((id) => effectiveItemIds.has(id)).length
    const recipeCheckState: boolean | 'indeterminate' =
      effectiveItemIds.size === 0
        ? false
        : checkedEffectiveCount === 0
          ? false
          : checkedEffectiveCount === effectiveItemIds.size
            ? true
            : 'indeterminate'

    // Stock status line — health is computed over the items that are
    // actually available here, so an item stocked only elsewhere is
    // absent from the counts rather than reported as empty (its
    // ZERO_STOCK join carries no switch and target 0, so it would
    // otherwise read as inactive).
    const availablePantryItems = availableRecipeItems
      .map((ri) => items.find((i) => i.id === ri.itemId))
      .filter((i): i is (typeof items)[number] => i !== undefined)
    const emptyCount = availablePantryItems.filter(isEmptyStock).length
    const lowStockCount = availablePantryItems.filter(isLowStock).length
    // Nothing stocked here means the checkbox can only ever be a
    // no-op, so it is disabled rather than silently inert. Expanding
    // and the name link stay live so the user can see why.
    const isRecipeUnavailable = availableRecipeItems.length === 0

    return (
      <React.Fragment key={recipe.id}>
        {/* The recipe's note at this location (notes design L6, 10.3): a
            small button in the card header and the panel BELOW the card (full
            width, in the list), above the items. It opens without expanding
            the items. Cooking
            has no "Not added to recipe" card, so the recipe:none note has no
            place here (L3). */}
        <NotesPlaces
          places={[
            {
              target: { kind: 'recipe', id: recipe.id },
              heading: (
                <NoteHeading
                  target={{ kind: 'recipe', id: recipe.id }}
                  name={displayName(recipe)}
                />
              ),
              about: aboutOf(recipe, displayName(recipe)),
            },
          ]}
          options={{
            size: 'sm',
            placeName: displayName(recipe),
            title: t('notes.buttonFor', { name: displayName(recipe) }),
            placement: 'inline',
          }}
        >
          {(recipeNotes) => (
            <div className={recipeCheckState ? 'bg-background-surface' : ''}>
              <Card className="relative mr-28" data-recipe-card={recipe.id}>
                {/* Dim the content, not the card (owner rule 2026-12-10):
                    the background stays, the same as an inactive Pantry
                    card and a Cooking item not stocked here (ItemCard dims
                    its header and content). */}
                <CardContent
                  className={isRecipeUnavailable ? 'opacity-muted' : undefined}
                >
                  {/* Row 1: checkbox | [name button] | [chevron button] | [serving stepper] */}
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`recipe-${recipe.id}`}
                      checked={recipeCheckState}
                      // A location viewer cannot cook (households H5 task F.6,
                      // decision O10): nothing can be checked
                      disabled={isRecipeUnavailable || !canEditHere}
                      // Points at the Row 3 status line ("0 / 2 here"), so
                      // a screen reader announces the stock status, which
                      // is WHY a recipe with nothing stocked here is
                      // disabled. For a location viewer the checkbox is
                      // disabled for another reason, so it also points at
                      // the view-only note (households H5). No axe or
                      // Biome rule covers this, so it is wired by hand.
                      aria-describedby={
                        isViewerHere
                          ? `recipe-status-${recipe.id} ${viewOnlyNoteId}`
                          : `recipe-status-${recipe.id}`
                      }
                      onCheckedChange={() =>
                        handleToggleRecipeCheckbox(recipe.id)
                      }
                      aria-label={displayName(recipe)}
                    />
                    {/* Name: navigates to recipe detail */}
                    <CardTitle className="truncate flex-1">
                      <Link
                        to="/settings/household/recipes/$id"
                        params={{ id: recipe.id }}
                        className="font-medium hover:underline capitalize"
                      >
                        {highlight(displayName(recipe), q)}
                      </Link>
                    </CardTitle>
                    {recipeNotes.button}
                    {/* Chevron: toggles expand/collapse. `aria-expanded` says
                    the state; the label alone ("Expand" / "Collapse") does
                    not say that a region opens. `aria-controls` names the
                    item list only while it is rendered: an id of an element
                    that is not there is not a valid reference. */}
                    <Button
                      size="icon-sm"
                      variant="neutral-ghost"
                      className="shrink-0 -m-2"
                      aria-expanded={isExpanded}
                      aria-controls={
                        isExpanded ? `recipe-items-${recipe.id}` : undefined
                      }
                      aria-label={t(
                        isExpanded
                          ? 'cooking.recipe.collapseName'
                          : 'cooking.recipe.expandName',
                        { name: displayName(recipe) },
                      )}
                      onClick={() => handleToggleExpand(recipe.id)}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronLeft className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                  {/* Serving stepper — always reserved, empty when no items checked */}
                  {recipeCheckState !== false && (
                    <div className="flex items-center items-stretch absolute -right-26 top-1.5">
                      <Button
                        variant="neutral-outline"
                        className="rounded-tr-none rounded-br-none"
                        size="icon"
                        aria-label={t('cooking.recipe.decreaseServings')}
                        onClick={() => handleAdjustServings(recipe.id, -1)}
                        disabled={(sessionServings.get(recipe.id) ?? 1) <= 1}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <span className="flex items-center justify-center text-sm text-center w-[2rem] border-b border-t border-accessory-emphasized">
                        {sessionServings.get(recipe.id) ?? 1}
                      </span>
                      <Button
                        variant="neutral-outline"
                        className="rounded-tl-none rounded-bl-none"
                        size="icon"
                        aria-label={t('cooking.recipe.increaseServings')}
                        onClick={() => handleAdjustServings(recipe.id, 1)}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  )}

                  {/* Row 2: subtitle */}
                  <CardMetadata className="mx-6">
                    {t('cooking.recipe.itemCount', {
                      count: checkedCount,
                      total: totalItemCount,
                    })}
                  </CardMetadata>
                  {/* Row 3: stock status — availability here, then health.
                            The id is referenced by the row-1 checkbox's
                            aria-describedby; it must stay unique per recipe. */}
                  <div
                    id={`recipe-status-${recipe.id}`}
                    className="mx-6 flex items-center gap-1 flex-wrap"
                  >
                    <span className="text-xs text-foreground-muted">
                      {t(
                        totalView
                          ? 'cooking.recipe.availableInTree'
                          : 'cooking.recipe.availableHere',
                        {
                          count: availableRecipeItems.length,
                          total: totalItemCount,
                          location: locationName,
                        },
                      )}
                    </span>
                    {emptyCount > 0 && (
                      <>
                        <span className="text-xs text-foreground-muted">·</span>
                        <span className="text-xs text-status-error-foreground">
                          {t('cooking.recipe.emptyCount', {
                            count: emptyCount,
                          })}
                        </span>
                      </>
                    )}
                    {lowStockCount > 0 && (
                      <>
                        <span className="text-xs text-foreground-muted">·</span>
                        <span className="text-xs text-status-warning-foreground">
                          {t('cooking.recipe.lowStockCount', {
                            count: lowStockCount,
                          })}
                        </span>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
              {/* The recipe's note panel: BELOW the card, full width, in the
                  list, so it pushes the items and the next recipes down
                  (follow-ups after #570; a panel opened from a list item
                  pushes content, one opened from the top bar covers it) */}
              {recipeNotes.panel}
            </div>
          )}
        </NotesPlaces>
        {isExpanded && (
          <div id={`recipe-items-${recipe.id}`} className="space-y-px">
            {recipe.items.length === 0 && (
              <p className="text-sm text-foreground-muted px-4">
                {t('cooking.recipe.noItems')}
              </p>
            )}
            {[...recipe.items]
              .sort((a, b) => {
                const dateA = expiryDates?.get(a.itemId)
                const dateB = expiryDates?.get(b.itemId)
                if (!dateA && !dateB) return 0
                if (!dateA) return 1
                if (!dateB) return -1
                return dateA.getTime() - dateB.getTime()
              })
              .filter((ri) =>
                searchMatchedItemIds
                  ? searchMatchedItemIds.has(ri.itemId)
                  : true,
              )
              .map((ri) => {
                const item = items.find((i) => i.id === ri.itemId)
                if (!item) return null
                const itemTags = tags.filter((t) => item.tagIds.includes(t.id))
                const amount = recipeAmounts?.get(ri.itemId) ?? ri.defaultAmount
                const available = isItemAvailable(ri.itemId)
                const isItemChecked =
                  available &&
                  (checkedItemIds.get(recipe.id)?.has(ri.itemId) ?? false)

                return (
                  <div
                    key={ri.itemId}
                    className={isItemChecked ? 'bg-background-surface' : ''}
                  >
                    {/* No opacity of its own: ItemCard already dims an
                        item not stocked here with `opacity-muted` (its
                        `showsInactive`: a not-stocked row reads inactive),
                        the same as an inactive Pantry card. A second
                        opacity here would stack (it was 0.5 × 0.8 = 0.4
                        until 2026-12-10). */}
                    <div>
                      <ItemCard
                        lastPurchaseDate={purchaseDates?.get(item.id)}
                        item={item}
                        tags={itemTags}
                        tagTypes={tagTypes}
                        mode="cooking"
                        showTags={false}
                        showTagSummary={false}
                        isChecked={isItemChecked}
                        disabled={!available || !canEditHere}
                        controlsDescribedBy={
                          isViewerHere ? viewOnlyNoteId : undefined
                        }
                        onCheckboxToggle={() =>
                          handleToggleItem(recipe.id, ri.itemId)
                        }
                        controlAmount={amount}
                        onAmountChange={(delta) =>
                          handleAdjustAmount(recipe.id, ri.itemId, delta)
                        }
                        highlightedName={
                          q ? highlight(displayName(item), q) : undefined
                        }
                      />
                    </div>
                    {!available && (
                      <p className="px-4 pb-1 text-xs text-foreground-muted">
                        {t(
                          totalView
                            ? 'cooking.recipe.unavailableInTree'
                            : 'cooking.recipe.unavailable',
                          { location: locationName },
                        )}
                      </p>
                    )}
                  </div>
                )
              })}
          </div>
        )}
      </React.Fragment>
    )
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      {/* The same header as the item lists (toolbar line gaps follow-up):
          row 1, the view-only note with one line under it, row 2 with its
          search subrow, then ONE 1px line. */}
      <ListHeaderRows
        row1={
          <>
            <LocationSwitcher className="lg:hidden" />
            <span className="flex-1">
              {t('cooking.toolbar.servingCount', { count: totalServings })}
            </span>
            {/* No cook button for a location viewer (H5 decision O10) */}
            {canEditHere && anyChecked && (
              // On a phone the top bar actions are icons with a name (the top
              // bar rule, design guide › Button); text from lg up
              <Button
                variant="destructive-ghost"
                size="icon"
                className="lg:w-auto lg:px-3"
                icon={<X />}
                aria-label={t('common.cancel')}
                onClick={() => setShowCancelDialog(true)}
              >
                <span className="hidden lg:inline">{t('common.cancel')}</span>
              </Button>
            )}
            {canEditHere && (
              <Button
                size="icon"
                className="lg:w-auto lg:px-3"
                icon={<Check />}
                aria-label={t('common.done')}
                disabled={!anyChecked}
                onClick={() => {
                  setCookPicks({})
                  setShowDoneDialog(true)
                }}
              >
                <span className="hidden lg:inline">{t('common.done')}</span>
              </Button>
            )}
            {notes.button}
            {/* The recipe settings list: the same icon link as the Pantry
                vendor and recipe views (owner request 2026-12-06). The LAST
                control of the row, after Cancel and Done (owner request, the
                same day), so the Tab order ends on it too. Every role sees
                it: the list is read-only for a household member. */}
            <Link
              to="/settings/household/recipes"
              aria-label={t('settings.recipes.manage')}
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
          </>
        }
        note={
          isViewerHere && (
            <ReadOnlyNote
              id={viewOnlyNoteId}
              text={t('common.locationViewOnly', { location: locationName })}
            />
          )
        }
        // The open location notes panel lies over the page, right under
        // row 1: it does not push the recipes down (follow-ups after #570)
        overlay={notes.panel}
        row2={
          <CookingControlBar
            // Only on a location with sub-locations (design 4.3)
            viewMenu={<ActiveSubLocationViewMenu />}
            allExpanded={
              recipes.length > 0 && expandedRecipeIds.size === recipes.length
            }
            onExpandAll={() =>
              navigate({
                to: '/cooking',
                search: (prev) => ({
                  sort: (prev.sort ?? 'recent') as 'name' | 'recent' | 'count',
                  dir: (prev.dir ?? 'asc') as 'asc' | 'desc',
                  q: prev.q ?? '',
                  expanded: recipes.map((r) => r.id).join(','),
                }),
                replace: true,
              })
            }
            onCollapseAll={() =>
              navigate({
                to: '/cooking',
                search: (prev) => ({
                  sort: (prev.sort ?? 'recent') as 'name' | 'recent' | 'count',
                  dir: (prev.dir ?? 'asc') as 'asc' | 'desc',
                  q: prev.q ?? '',
                  expanded: '',
                }),
                replace: true,
              })
            }
            createReadOnlyNote={
              roleKnown && !canEditCatalog
                ? t('cookingControlBar.createReadOnly')
                : undefined
            }
            onCreateRecipe={
              canEditCatalog
                ? (name) => {
                    setNewRecipeInitialName(name)
                    setNewRecipeDialogOpen(true)
                  }
                : undefined
            }
          />
        }
      />
      <div className="overflow-y-auto [container-type:size]">
        {sortedRecipes.length === 0 ? (
          <div className="text-center py-16 text-foreground-muted flex flex-col items-center gap-6">
            <div>
              <p>{t('cooking.empty.title')}</p>
              <p className="text-sm mt-1">
                {roleKnown && !canEditCatalog
                  ? t('settings.catalogReadOnly')
                  : t('cooking.empty.description')}
              </p>
            </div>
            {canEditCatalog && (
              <Button
                size="lg"
                className="px-8"
                onClick={() => setNewRecipeDialogOpen(true)}
              >
                <Plus />
                {t('cooking.empty.createButton')}
              </Button>
            )}
          </div>
        ) : displayRecipes.length === 0 && lowerQuery ? (
          // A search that finds nothing says so and names the query (design
          // guide *Patterns › Search*, *When nothing matches*)
          <SearchNoMatch
            query={q}
            searchLabel={t('cookingControlBar.searchPlaceholder')}
            onClear={() =>
              navigate({
                to: '/cooking',
                replace: true,
                search: { sort, dir, q: '', expanded },
              })
            }
          />
        ) : (
          <div className="space-y-px mb-4">
            {/* ONE keyed array for both sections (bug #724). A recipe moves
                from "not stocked" to "stocked" when the items arrive after
                the recipes (a slow network). In two arrays React unmounts
                the card and mounts a new one, so its open notes panel
                closed by itself. In one array the key keeps the card. */}
            {[
              ...stockedRecipes.map(renderRecipeCard),
              ...(unstockedRecipes.length > 0
                ? [
                    <ListSectionDivider key="not-stocked-divider">
                      {t('common.notStockedHere', {
                        count: unstockedRecipes.length,
                        location: locationName,
                      })}
                    </ListSectionDivider>,
                  ]
                : []),
              ...unstockedRecipes.map(renderRecipeCard),
            ]}
          </div>
        )}
      </div>
      {/* Done Confirmation Dialog */}
      <AlertDialog open={showDoneDialog} onOpenChange={setShowDoneDialog}>
        <AlertDialogContent
          onEscapeKeyDown={(e) => {
            if (isConfirmingDone) e.preventDefault()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('cooking.doneDialog.title', {
                count: recipesBeingConsumed,
                names: selectedRecipeNames.join(', '),
              })}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            {t('cooking.doneDialog.description')}
            {insufficientItems.length > 0 && (
              <span className="block mt-2 text-importance-destructive-foreground">
                {t('cooking.doneDialog.warningHeader')}
                {insufficientItems.map(({ item, requested, available }) => (
                  <span key={item.id} className="block">
                    {displayName(item)}: {requested}{' '}
                    {t('cooking.doneDialog.requested')}, {available}{' '}
                    {t('cooking.doneDialog.available')}
                  </span>
                ))}
              </span>
            )}
          </AlertDialogDescription>
          {/* Which places each item is taken from, when two or more places
              of the tree hold it */}
          <PlaceChoiceList
            heading={t('cooking.doneDialog.places')}
            hint={t('cooking.doneDialog.placesHint')}
            rows={cookChoiceRows}
            disabled={isConfirmingDone}
            onChange={(itemId, checked) =>
              setCookPicks((prev) => ({ ...prev, [itemId]: checked }))
            }
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isConfirmingDone}>
              {t('common.back')}
            </AlertDialogCancel>
            <Button
              isLoading={isConfirmingDone}
              onClick={async () => {
                setIsConfirmingDone(true)
                try {
                  await handleConfirmDone()
                  setShowDoneDialog(false)
                } catch (err) {
                  // The cook failed. In cloud mode nothing was written: the
                  // server runs the whole cook in one transaction (households
                  // H3b task B.6). The dialog stays open so the user can
                  // retry. One message for every cause, except an item that
                  // is no longer consumable (another tab turned it off): that
                  // one says why.
                  toast.error(
                    isNotConsumableError(err)
                      ? t('common.notConsumable')
                      : t('cooking.consumeFailed'),
                  )
                } finally {
                  setIsConfirmingDone(false)
                }
              }}
            >
              {t('common.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Cancel Confirmation Dialog */}
      <AlertDialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('cooking.cancelDialog.title')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            {t('cooking.cancelDialog.description')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.back')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmCancel}>
              {t('common.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <NewRecipeDialog
        open={newRecipeDialogOpen}
        onOpenChange={setNewRecipeDialogOpen}
        initialName={newRecipeInitialName}
      />
    </div>
  )
}
