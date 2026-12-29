import { getCurrentQuantity } from '@/lib/quantityUtils'
import type { StockPlace, TreePantryItem } from '@/lib/treeStock'

// Which places a cook on the total view takes an item from (sub-locations
// plan PR W2b, design 4.4, owner answer of 2026-12-28 on PR #749). A
// checkout always writes to the cart's location, so it needs nothing here.
// What the person sees: design guide *Patterns › List Toolbars*,
// *Sub-locations in the list*.

/** One part of a cook: how much is taken from one place. */
export interface CookingTake {
  locationId: string
  amount: number
}

/**
 * The places of a line in expiry order: the earliest date first. The
 * location itself has no fixed first place: it comes where its date puts
 * it. A place with no date comes after the places with a date; equal dates
 * (and places with no date) keep the tree order.
 */
export function cookingPlaceOrder(item: TreePantryItem): StockPlace[] {
  const places = item.places ?? []
  const time = (place: StockPlace) =>
    place.item.dueDate instanceof Date &&
    !Number.isNaN(place.item.dueDate.getTime())
      ? place.item.dueDate.getTime()
      : Number.POSITIVE_INFINITY
  return places
    .map((place, index) => ({ place, index }))
    .sort((a, b) => {
      const timeA = time(a.place)
      const timeB = time(b.place)
      if (timeA !== timeB) return timeA < timeB ? -1 : 1
      return a.index - b.index
    })
    .map(({ place }) => place)
}

/**
 * The places of a line that hold some stock, in expiry order. The Done
 * confirm lists them when there are two or more; all are ticked at first.
 */
export function cookingPlaceChoices(item: TreePantryItem): StockPlace[] {
  return cookingPlaceOrder(item).filter(
    (place) => getCurrentQuantity(place.item) > 0,
  )
}

/**
 * How a cook takes `amount` of an item: from the ticked places, in expiry
 * order, each up to its stock. `chosenLocationIds` left out means every
 * place (the default). One ticked place gives all of it.
 *
 * What the chosen places do not hold goes on the first take, so the log
 * keeps the full amount (the stock stops at 0). With no stock in any chosen
 * place, the whole amount goes on the first chosen place; with no choice,
 * on the active location when it is one of the places.
 */
export function cookingTakes(
  item: TreePantryItem,
  amount: number,
  activeLocationId: string,
  chosenLocationIds?: readonly string[],
): CookingTake[] {
  const places = item.places ?? []
  if (places.length === 0) return [{ locationId: activeLocationId, amount }]

  const chosen =
    chosenLocationIds && chosenLocationIds.length > 0
      ? new Set(chosenLocationIds)
      : undefined
  const order = cookingPlaceOrder(item).filter(
    (place) => !chosen || chosen.has(place.locationId),
  )
  const takes: CookingTake[] = []
  let left = amount
  for (const place of order) {
    if (left <= 0) break
    const has = Math.max(0, getCurrentQuantity(place.item))
    if (has <= 0) continue
    const take = Math.min(has, left)
    takes.push({ locationId: place.locationId, amount: take })
    left -= take
  }
  if (left > 0) {
    const first = takes[0]
    if (first) first.amount += left
    else {
      const fallback =
        chosen || !places.some((p) => p.locationId === activeLocationId)
          ? (order[0]?.locationId ?? activeLocationId)
          : activeLocationId
      takes.push({ locationId: fallback, amount: left })
    }
  }
  return takes
}
