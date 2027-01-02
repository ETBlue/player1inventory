import { useItems, useStockedItems } from '@/hooks/useItems'
import { useRecipes } from '@/hooks/useRecipes'
import { useShelvesQuery } from '@/hooks/useShelves'
import { useTags } from '@/hooks/useTags'
import { useVendors } from '@/hooks/useVendors'
import { cookingRecipe, nonConsumableItemIds } from '@/lib/recipeConsumables'
import { matchesFilterConfig } from '@/lib/shelfUtils'
import type { PantryItem, Recipe, Shelf, Vendor } from '@/types'

// The entries of the Pantry shelf, vendor and recipe lists, in list order.
// The group views (`components/recipe/RecipeGroupView`, `components/shelf/ShelfGroupView`, `components/vendor/VendorGroupView`) render from these
// hooks, and so do the entity switchers of the shelf, vendor and recipe
// views (design `docs/global/navigation/2026-12-05-entity-switcher-design.md`).
// One source, so the switcher can never list the groups in another order.

/** The id of the pseudo-group of items in no shelf, vendor or recipe. */
export const UNSORTED_GROUP_ID = 'unsorted'

export interface PantryGroupEntry<T> {
  /** The row's id, or `UNSORTED_GROUP_ID`. */
  id: string
  /** The shelf, vendor or recipe; `null` for the unsorted pseudo-group. */
  row: T | null
  /** At least one of its items has stock in the active location. */
  stockedHere: boolean
}

export interface PantryGroups<T> {
  isLoading: boolean
  /** In list order: the groups stocked here first, then the others. */
  entries: PantryGroupEntry<T>[]
  /** The group's items, stocked in the active location. Takes `UNSORTED_GROUP_ID`. */
  getItems: (id: string) => PantryItem[]
}

/**
 * The list order of a Pantry group list:
 *
 * 1. the rows stocked here, in the order given;
 * 2. the unsorted pseudo-group, when it is shown and stocked here;
 * 3. the other rows, in the order given;
 * 4. the unsorted pseudo-group, when it is shown and NOT stocked here (it
 *    "sinks" below the "not stocked here" divider).
 *
 * Two filters, not a sort: each half keeps the order of `rows`.
 */
export function orderPantryGroups<T extends { id: string }>(
  rows: readonly T[],
  isStockedHere: (id: string) => boolean,
  unsorted: { shown: boolean; stockedHere: boolean },
): PantryGroupEntry<T>[] {
  const entry = (row: T): PantryGroupEntry<T> => ({
    id: row.id,
    row,
    stockedHere: isStockedHere(row.id),
  })
  const unsortedEntry: PantryGroupEntry<T> = {
    id: UNSORTED_GROUP_ID,
    row: null,
    stockedHere: unsorted.stockedHere,
  }
  const all = rows.map(entry)
  return [
    ...all.filter((e) => e.stockedHere),
    ...(unsorted.shown && unsorted.stockedHere ? [unsortedEntry] : []),
    ...all.filter((e) => !e.stockedHere),
    ...(unsorted.shown && !unsorted.stockedHere ? [unsortedEntry] : []),
  ]
}

/**
 * The Pantry shelf list: shelves by their `order`. "Unsorted" is always
 * shown (it is the only way to items on no shelf); with nothing here it
 * sinks below the divider.
 */
export function usePantryShelfGroups(): PantryGroups<Shelf> {
  const { data: shelves, isLoading: shelvesLoading } = useShelvesQuery()
  const { data: items, isLoading: itemsLoading } = useStockedItems()
  const { data: recipes = [] } = useRecipes()
  const { data: tags = [] } = useTags()

  const getShelfItems = (shelfId: string): PantryItem[] => {
    if (!items || !shelves) return []

    const shelf = shelves.find((s: Shelf) => s.id === shelfId)
    if (!shelf) return []

    if (shelf.type === 'selection') {
      const ids = new Set(shelf.itemIds ?? [])
      return items.filter((item: PantryItem) => ids.has(item.id))
    }

    const { filterConfig } = shelf
    if (!filterConfig) return items

    return items.filter((item: PantryItem) =>
      matchesFilterConfig(item, filterConfig, recipes, tags),
    )
  }

  const getUnsortedItems = (): PantryItem[] => {
    if (!items || !shelves) return []

    const selectionItemIds = new Set<string>()
    for (const shelf of shelves) {
      if (shelf.type === 'selection' && shelf.itemIds) {
        for (const id of shelf.itemIds) selectionItemIds.add(id)
      }
    }

    const filterMatchedIds = new Set<string>()
    for (const shelf of shelves) {
      if (shelf.type === 'filter' && shelf.filterConfig) {
        for (const item of items) {
          if (matchesFilterConfig(item, shelf.filterConfig, recipes, tags)) {
            filterMatchedIds.add(item.id)
          }
        }
      }
    }

    return items.filter(
      (item: PantryItem) =>
        !selectionItemIds.has(item.id) && !filterMatchedIds.has(item.id),
    )
  }

  const getItems = (id: string) =>
    id === UNSORTED_GROUP_ID ? getUnsortedItems() : getShelfItems(id)

  const sortedShelves = [...(shelves ?? [])].sort((a, b) => a.order - b.order)

  // A shelf is "stocked here" when at least one of its items has stock in the
  // active location. `getShelfItems` resolves against `useStockedItems()`,
  // which is already location-scoped, so an empty resolved list is the signal.
  const entries = orderPantryGroups(
    sortedShelves,
    (id) => getShelfItems(id).length > 0,
    { shown: true, stockedHere: getUnsortedItems().length > 0 },
  )

  return { isLoading: shelvesLoading || itemsLoading, entries, getItems }
}

/**
 * The Pantry vendor list: vendors in the order `useVendors` gives them.
 * "No vendor" is shown when some item anywhere has no vendor; with none of
 * them stocked here it sinks below the divider.
 */
export function usePantryVendorGroups(): PantryGroups<Vendor> {
  const { data: vendors = [], isLoading: vendorsLoading } = useVendors()
  const { data: items = [], isLoading: itemsLoading } = useStockedItems()
  // Only used to tell "no unfiled items exist at all" from "unfiled items
  // exist but none are stocked here" — `items` above cannot see the latter.
  const { data: allItems = [], isLoading: allItemsLoading } = useItems()

  const getItems = (vendorId: string): PantryItem[] =>
    vendorId === UNSORTED_GROUP_ID
      ? items.filter((i) => !i.vendorIds || i.vendorIds.length === 0)
      : items.filter((i) => i.vendorIds?.includes(vendorId))

  const hasUnsortedAnywhere = allItems.some((i) => !i.vendorIds?.length)
  const entries = orderPantryGroups(vendors, (id) => getItems(id).length > 0, {
    shown: hasUnsortedAnywhere,
    stockedHere: getItems(UNSORTED_GROUP_ID).length > 0,
  })

  return {
    isLoading: vendorsLoading || itemsLoading || allItemsLoading,
    entries,
    getItems,
  }
}

/**
 * The Pantry recipe list: recipes in the order `useRecipes` gives them,
 * each read without its non-consumable items (`cookingRecipe`). "Not added
 * to recipe" is shown when some item anywhere is in no recipe.
 */
export function usePantryRecipeGroups(): PantryGroups<Recipe> {
  const { data: storedRecipes = [], isLoading: recipesLoading } = useRecipes()
  const { data: items = [], isLoading: itemsLoading } = useStockedItems()
  // Only used to tell "every item anywhere belongs to a recipe" from "unfiled
  // items exist but none are stocked here" — `items` above cannot see the latter.
  const { data: allItems = [], isLoading: allItemsLoading } = useItems()

  // Only consumable items can be in a recipe (owner decision 2026-11-26), so
  // every recipe is read without its non-consumable items, the same way the
  // cooking page reads it (`cookingRecipe`). A non-consumable item then
  // counts as "Not added to recipe". `allItems`, not `items`: the ids must
  // cover items not stocked here too.
  const nonConsumable = nonConsumableItemIds(allItems)
  const recipes = storedRecipes.map((r) => cookingRecipe(r, nonConsumable))
  const allRecipeItemIds = new Set(
    recipes.flatMap((r) => r.items.map((ri) => ri.itemId)),
  )

  const getItems = (recipeId: string): PantryItem[] => {
    if (recipeId === UNSORTED_GROUP_ID) {
      return items.filter((i) => !allRecipeItemIds.has(i.id))
    }
    const recipe = recipes.find((r) => r.id === recipeId)
    if (!recipe) return []
    const ids = new Set(recipe.items.map((ri) => ri.itemId))
    return items.filter((i) => ids.has(i.id))
  }

  const hasUnsortedAnywhere = allItems.some((i) => !allRecipeItemIds.has(i.id))
  const entries = orderPantryGroups(recipes, (id) => getItems(id).length > 0, {
    shown: hasUnsortedAnywhere,
    stockedHere: getItems(UNSORTED_GROUP_ID).length > 0,
  })

  return {
    isLoading: recipesLoading || itemsLoading || allItemsLoading,
    entries,
    getItems,
  }
}
