import {
  getCurrentQuantity,
  getPieceCounts,
  getStockStatus,
  isInactive,
} from '@/lib/quantityUtils'
import type { Item, ItemStock, PantryItem } from '@/types'
import { isConsumable } from '@/types'
import { joinItemStock } from './itemStock'

// The total view of a location with sub-locations (sub-locations plan PR W2,
// design 4.3 and 4.4). What the person sees: design guide
// *Patterns › List Toolbars*, *Sub-locations in the list*.

/** One place in the tree that holds the item: its own joined stock row. */
export interface StockPlace {
  locationId: string
  /** The place's path below the active location, or the active location's
   * own name for its own place ("Go bag › Power"). */
  label: string
  item: PantryItem
}

/**
 * A pantry line on the total view. `places` is set only when the item is in a
 * sub-location: on the own view, and for an item stocked only in the active
 * location itself, the line is exactly today's line.
 */
export type TreePantryItem = PantryItem & {
  places?: StockPlace[]
  /** The status the card shows (the worst of its places). Set with `places`. */
  treeStatus?: CardStockStatus
}

export type CardStockStatus = 'error' | 'warning' | 'ok'

const STATUS_RANK: Record<CardStockStatus, number> = {
  ok: 0,
  warning: 1,
  error: 2,
}

/**
 * The status an item card shows for one joined stock row. A non-consumable
 * item counts whole pieces (`getPieceCounts`), the same numbers as its bar.
 * `ItemCard` calls this too, so the card and the total view agree.
 */
export function cardStockStatus(item: PantryItem): CardStockStatus {
  const pieces = isConsumable(item) ? undefined : getPieceCounts(item, item)
  return pieces
    ? getStockStatus(pieces.inStock, pieces.refillThreshold)
    : getStockStatus(getCurrentQuantity(item), item.refillThreshold)
}

/** The worst status of the active places; `ok` when none is active. */
export function worstStatus(items: readonly PantryItem[]): CardStockStatus {
  let worst: CardStockStatus = 'ok'
  for (const item of items) {
    if (isInactive(item)) continue
    const status = cardStockStatus(item)
    if (STATUS_RANK[status] > STATUS_RANK[worst]) worst = status
  }
  return worst
}

export interface MergeTreeStockInput {
  items: readonly Item[]
  /** The stock rows of the active location AND every place below it. */
  stocks: readonly ItemStock[]
  activeLocationId: string
  /** The active location first, then its sub-locations in tree order. A row
   * whose location is not in this list is left out (never another tree). */
  placeOrder: readonly string[]
  /** The label of each place (see `StockPlace.label`). */
  labelOf: (locationId: string) => string
  /** "Show warnings from sub-locations" (Q56). Off: the line's colour and
   * expiry come from the active location's own row only. */
  includeWarnings: boolean
}

/**
 * One line per item stocked anywhere in the tree (design 4.4, Q44):
 *
 * | The item is in | The line |
 * |---|---|
 * | the active location only | today's line, no `places` |
 * | one sub-location only | that place's own row, with `places` (one) |
 * | two or more places | the totals of every place, with `places` |
 *
 * The totals add up the packed, unpacked, target and refill numbers (the
 * units are the item's own, so every place uses the same units). The line
 * is active when one place is active. The status is the worst of the active
 * places, and the expiry date the first one. With warnings off, both come
 * from the active location's own row only.
 */
export function mergeTreeStock({
  items,
  stocks,
  activeLocationId,
  placeOrder,
  labelOf,
  includeWarnings,
}: MergeTreeStockInput): TreePantryItem[] {
  const rank = new Map(placeOrder.map((id, index) => [id, index]))
  const stocksByItem = new Map<string, ItemStock[]>()
  for (const stock of stocks) {
    if (!rank.has(stock.locationId)) continue
    const list = stocksByItem.get(stock.itemId) ?? []
    list.push(stock)
    stocksByItem.set(stock.itemId, list)
  }

  const result: TreePantryItem[] = []
  for (const item of items) {
    const rows = stocksByItem.get(item.id)
    if (!rows || rows.length === 0) continue
    rows.sort(
      (a, b) => (rank.get(a.locationId) ?? 0) - (rank.get(b.locationId) ?? 0),
    )
    const places: StockPlace[] = rows.map((row) => ({
      locationId: row.locationId,
      label: labelOf(row.locationId),
      item: joinItemStock(item, row, row.locationId),
    }))
    const own = places.find((place) => place.locationId === activeLocationId)

    if (places.length === 1) {
      const only = places[0] as StockPlace
      if (own) {
        result.push(only.item)
        continue
      }
      // With warnings off, a bag's expiry does not show on the parent.
      const { dueDate, ...rest } = only.item
      result.push({
        ...rest,
        ...(includeWarnings && dueDate ? { dueDate } : {}),
        places,
        treeStatus: includeWarnings ? worstStatus([only.item]) : 'ok',
      })
      continue
    }

    const placeItems = places.map((place) => place.item)
    const base = own?.item ?? placeItems[0]
    if (!base) continue
    const sum = (
      key:
        | 'packedQuantity'
        | 'unpackedQuantity'
        | 'targetQuantity'
        | 'refillThreshold',
    ) => placeItems.reduce((total, place) => total + (place[key] ?? 0), 0)
    const warningItems = includeWarnings ? placeItems : own ? [own.item] : []
    const dueDates = warningItems
      .filter((place) => !isInactive(place))
      .map((place) => place.dueDate)
      .filter((date): date is Date => date instanceof Date)
      .sort((a, b) => a.getTime() - b.getTime())
    const { dueDate: _ownDueDate, ...baseRest } = base
    void _ownDueDate
    result.push({
      ...baseRest,
      ...(dueDates[0] ? { dueDate: dueDates[0] } : {}),
      packedQuantity: sum('packedQuantity'),
      unpackedQuantity: sum('unpackedQuantity'),
      targetQuantity: sum('targetQuantity'),
      refillThreshold: sum('refillThreshold'),
      isActive: placeItems.some((place) => !isInactive(place)),
      locationId: activeLocationId,
      places,
      treeStatus: worstStatus(warningItems),
    })
  }
  return result
}
