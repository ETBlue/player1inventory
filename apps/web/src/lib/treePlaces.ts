import { getCurrentQuantity, isInactive } from '@/lib/quantityUtils'
import type { StockPlace, TreePantryItem } from '@/lib/treeStock'

// Which place a write on the total view goes to (sub-locations plan PR W2b,
// design 4.4, Q55 and N6). What the person sees: design guide
// *Patterns › List Toolbars*, *Sub-locations in the list*.

/**
 * The places a checkout may put a line's new stock in (Q55).
 *
 * | The line | The places |
 * |---|---|
 * | no `places` (the location itself only, or the own view) | none: the cart's location, as before |
 * | one active place with a target | that place |
 * | two or more active places with a target | those places: the checkout asks |
 * | no active place with a target | every place of the line: the checkout asks when there are two or more |
 *
 * The order is the tree order of `places`: the location itself first.
 */
export function checkoutPlaces(item: TreePantryItem): StockPlace[] {
  const places = item.places ?? []
  if (places.length === 0) return []
  const withTarget = places.filter(
    (place) => !isInactive(place.item) && (place.item.targetQuantity ?? 0) > 0,
  )
  return withTarget.length > 0 ? withTarget : places
}

/** One part of a cook: how much is taken from one place. */
export interface CookingTake {
  locationId: string
  amount: number
}

/**
 * The places a cook takes an item from (owner answer N6): the location's own
 * stock first, then the place whose date comes first. A place with no date
 * comes after the places with a date; equal dates keep the tree order.
 * `pickedLocationId`: the person picked one place, so all of it comes from
 * there. What the tree does not hold goes on the first place, so the log
 * keeps the full amount (the stock stops at 0).
 */
export function cookingTakes(
  item: TreePantryItem,
  amount: number,
  activeLocationId: string,
  pickedLocationId?: string,
): CookingTake[] {
  const places = item.places ?? []
  if (places.length === 0) return [{ locationId: activeLocationId, amount }]
  if (pickedLocationId) return [{ locationId: pickedLocationId, amount }]

  const order = cookingPlaceOrder(item, activeLocationId)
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
    else
      takes.push({
        locationId: order[0]?.locationId ?? activeLocationId,
        amount: left,
      })
  }
  return takes
}

/** The places of a line in the order a cook takes from them (N6). */
export function cookingPlaceOrder(
  item: TreePantryItem,
  activeLocationId: string,
): StockPlace[] {
  const places = item.places ?? []
  const time = (place: StockPlace) =>
    place.item.dueDate instanceof Date
      ? place.item.dueDate.getTime()
      : Number.POSITIVE_INFINITY
  return places
    .map((place, index) => ({ place, index }))
    .sort((a, b) => {
      const ownA = a.place.locationId === activeLocationId ? 0 : 1
      const ownB = b.place.locationId === activeLocationId ? 0 : 1
      if (ownA !== ownB) return ownA - ownB
      const byDate = time(a.place) - time(b.place)
      if (byDate !== 0 && !Number.isNaN(byDate)) return byDate
      return a.index - b.index
    })
    .map(({ place }) => place)
}

/** The places of a line that hold some stock: the cook may pick one. */
export function cookingPlaceChoices(
  item: TreePantryItem,
  activeLocationId: string,
): StockPlace[] {
  return cookingPlaceOrder(item, activeLocationId).filter(
    (place) => getCurrentQuantity(place.item) > 0,
  )
}
