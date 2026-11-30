import { compareRowsByName } from '@/lib/catalogNameRows'
import type { Language } from '@/lib/language'
import { getStockStatus, isInactive } from '@/lib/quantityUtils'
import type { PantryItem } from '@/types'

export type SortField = 'name' | 'stock' | 'purchased' | 'expiring'
export type SortDirection = 'asc' | 'desc'

/**
 * Items that are equal on the chosen sort field are put in ONE fixed order:
 * by the shown name in the app language (A to Z, whatever the direction,
 * with the app language's collator), then by id. `compareRowsByName` does
 * both (catalog names, task D.4).
 *
 * Without it, equal items kept the order they arrived in. In cloud mode that
 * is the server's row order, and the `items` query has no ORDER BY, so a
 * refetch could return the same items in another order. The pantry's default
 * sort is `expiring`, and every item with no expiry date is equal on it, so
 * the cards moved on screen, and Chrome's scroll anchoring moved the scroll
 * position with them (a list restored to the bottom jumped to the top).
 * Bug: docs/features/pantry/2026-11-30-bug-pantry-scroll-jumps-on-refetch.md
 */
function compareTies(
  a: PantryItem,
  b: PantryItem,
  language: Language,
): number {
  return compareRowsByName(a, b, language)
}

/**
 * A sorted copy of `items`. `language` is the app language: the `name` sort
 * and the tie-break compare the shown names with its collator, then the ids
 * (catalog names, task D.4).
 */
export function sortItems(
  items: PantryItem[],
  quantities: Map<string, number>,
  expiryDates: Map<string, Date | undefined>,
  purchaseDates: Map<string, Date | null>,
  sortBy: SortField,
  sortDirection: SortDirection,
  language: Language,
): PantryItem[] {
  // The chosen sort field and direction only. 0 means "equal on this field".
  function comparePrimary(a: PantryItem, b: PantryItem): number {
    let comparison = 0

    switch (sortBy) {
      case 'name':
        comparison = compareRowsByName(a, b, language)
        break

      case 'stock': {
        const qtyA = quantities.get(a.id) ?? 0
        const qtyB = quantities.get(b.id) ?? 0
        const statusRank: Record<ReturnType<typeof getStockStatus>, number> = {
          error: 0,
          warning: 1,
          ok: 2,
        }
        const rankDiff =
          statusRank[getStockStatus(qtyA, a.refillThreshold)] -
          statusRank[getStockStatus(qtyB, b.refillThreshold)]
        if (rankDiff !== 0) {
          comparison = rankDiff
          break // sortDirection flip applied below
        }
        const progressA = isInactive(a)
          ? qtyA > 0
            ? 1
            : 0
          : a.targetQuantity > 0
            ? qtyA / a.targetQuantity
            : 1
        const progressB = isInactive(b)
          ? qtyB > 0
            ? 1
            : 0
          : b.targetQuantity > 0
            ? qtyB / b.targetQuantity
            : 1
        comparison = progressA - progressB
        break
      }

      case 'purchased': {
        const dateA = purchaseDates.get(a.id) ?? null
        const dateB = purchaseDates.get(b.id) ?? null

        // null dates sort first when ascending (never purchased = oldest), last when descending
        if (!dateA && !dateB) return 0
        if (!dateA) return sortDirection === 'asc' ? -1 : 1
        if (!dateB) return sortDirection === 'asc' ? 1 : -1

        comparison = dateA.getTime() - dateB.getTime()
        break
      }

      case 'expiring': {
        const dateA = expiryDates.get(a.id)
        const dateB = expiryDates.get(b.id)

        if (!dateA && !dateB) return 0
        if (!dateA) return 1
        if (!dateB) return -1

        comparison = dateA.getTime() - dateB.getTime()
        break
      }
    }

    return sortDirection === 'asc' ? comparison : -comparison
  }

  return [...items].sort((a, b) => {
    const primary = comparePrimary(a, b)
    return primary !== 0 ? primary : compareTies(a, b, language)
  })
}
