// The interchangeable group rules (可互替群組) that the web (both modes) and the
// server (MCP, `locationWarnings`) share. Design:
// docs/features/items/2026-12-26-interchangeable-groups-design.md, 2.3 and
// 3.1; plan PR G1a, task G1a.2.
//
// THE GROUP HAS NO QUANTITY OF ITS OWN. Its amount at a location is always
// computed here from the members' stock rows at that location, so checkout,
// cooking and imports keep writing only `ItemStock`, and nothing can drift.
//
// This package has no test runner. The tests live in
// `apps/server/src/lib/itemGroups.test.ts` (plan decision P5).
//
// In code, always say `itemGroup`, never a bare `group`: the Pantry group-by
// views already use that word (plan decision P1).
//
// Nothing here may import from `apps/web` or `apps/server`.
import { isStockActive, type StockConfigFields, type StockFields } from './index'
import { getCurrentQuantity, getStockStatus, type ShoppingNeed } from './quantity'

/** A member of a group: the item and how many group units ONE unit of its
 * tracked unit (`targetUnit`) is worth. */
export interface ItemGroupMemberRef {
  itemId: string
  countsAs: number
}

/** A member's stock row, joined with the item's configuration (a joined
 * `PantryItem` fits), with the ids the sum needs. */
export type ItemGroupMemberStock = StockFields &
  StockConfigFields & { itemId: string; locationId: string }

/** The group's own target fields at one location (`ItemGroupStock`). */
export interface ItemGroupStockRow {
  isActive?: boolean | null
  targetQuantity: number
  refillThreshold: number
}

/**
 * The group amount at ONE location (design 3.1): the sum of
 * `getCurrentQuantity(row) × countsAs` over the members' stock rows at
 * `locationId`. A member that is "not active" there still counts (it is still
 * food in the fridge). Rows of other locations and of items that are not
 * members are skipped, so a caller may pass every row it holds.
 */
export function itemGroupAmountOf(
  members: readonly ItemGroupMemberRef[],
  stocks: readonly ItemGroupMemberStock[],
  locationId: string,
): number {
  const countsAsOf = new Map(members.map((m) => [m.itemId, m.countsAs]))
  let amount = 0
  for (const row of stocks) {
    if (row.locationId !== locationId) continue
    const countsAs = countsAsOf.get(row.itemId)
    if (countsAs === undefined) continue
    amount += getCurrentQuantity(row) * countsAs
  }
  return amount
}

/** True when the group has a target at the location: an active group row
 * with a target above 0. Otherwise the group shows "no target". */
function hasItemGroupTarget(
  groupStock: ItemGroupStockRow | null | undefined,
): groupStock is ItemGroupStockRow {
  return !!groupStock && isStockActive(groupStock) && groupStock.targetQuantity > 0
}

/**
 * The group status at a location: `getStockStatus(amount, refill)` when the
 * group row there is active and its target is above 0. `null` = no target
 * (no row, an inactive row, or target 0).
 */
export function itemGroupStatusOf(
  amount: number,
  groupStock: ItemGroupStockRow | null | undefined,
): 'error' | 'warning' | 'ok' | null {
  if (!hasItemGroupTarget(groupStock)) return null
  return getStockStatus(amount, groupStock.refillThreshold)
}

/**
 * Is the group something to buy at this location? The same shape as
 * `shoppingNeedOf`: `error` is `below_refill`, `warning` is `at_refill`,
 * anything else `null`. `inCart` is the group amount already in a cart
 * (design 4.4: "3 / 8 份, 4 份 in the cart"); it counts as on hand.
 */
export function itemGroupShoppingNeedOf(
  amount: number,
  groupStock: ItemGroupStockRow | null | undefined,
  inCart = 0,
): ShoppingNeed | null {
  const status = itemGroupStatusOf(amount + inCart, groupStock)
  if (status === 'error') return 'below_refill'
  if (status === 'warning') return 'at_refill'
  return null
}

/**
 * The stored "counts as" from the form's two fields (design 2.3):
 * "[memberAmount] g = [groupAmount] 份" → groupAmount ÷ memberAmount. So
 * "[250] g = [1] 份" is 0.004. `null` when a side is not a positive number.
 */
export function countsAsFromPair(memberAmount: number, groupAmount: number): number | null {
  if (!(memberAmount > 0) || !(groupAmount > 0)) return null
  if (!Number.isFinite(memberAmount) || !Number.isFinite(groupAmount)) return null
  return groupAmount / memberAmount
}

/**
 * "Counts as" after the member's tracked unit changes (the unit switch,
 * design 2.3). `factor` = how many NEW units one OLD unit is. From packages
 * to grams with 500 g per package, the factor is 500, so 4 份 per package
 * becomes 0.008 份 per gram. Back to packages, the factor is 1 / 500. A
 * factor that is not a positive number keeps the value.
 */
export function convertCountsAs(countsAs: number, factor: number): number {
  if (!(factor > 0) || !Number.isFinite(factor)) return countsAs
  return countsAs / factor
}
