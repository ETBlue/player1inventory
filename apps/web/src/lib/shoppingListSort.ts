// The sort of the Shopping list (`/shopping?sort=…&dir=…`), read in one place:
// by the route's `validateSearch`, and by the cart page's switcher, which
// lists the carts in the order of the Shopping list that Back goes to
// (design `docs/global/navigation/2026-12-05-entity-switcher-design.md`).

import { backTarget } from '@/lib/backTarget'
import type { NavigationEntry } from '@/lib/navigationHistory'

export type ShoppingListSort = 'recent' | 'alpha' | 'count'
export type ShoppingListDir = 'asc' | 'desc'

/** Where the cart page's Back goes when the history has no page for it. */
export const CART_BACK_FALLBACK = '/shopping?sort=recent&dir=desc'

/** The sort and direction in a Shopping list search. Unknown values give the defaults. */
export function parseShoppingListSearch(s: Record<string, unknown>): {
  sort: ShoppingListSort
  dir: ShoppingListDir
} {
  return {
    sort: ['alpha', 'count'].includes(s.sort as string)
      ? (s.sort as 'alpha' | 'count')
      : 'recent',
    dir: s.dir === 'asc' ? 'asc' : 'desc',
  }
}

/**
 * The sort of the Shopping list the cart page's Back goes to. When Back goes
 * anywhere else (an item page that opened the cart, or the fallback), the
 * fallback's sort: most recent first.
 */
export function shoppingListSortForBack(
  history: readonly NavigationEntry[],
  current: string,
): { sort: ShoppingListSort; dir: ShoppingListDir } {
  const { to } = backTarget(history, current, CART_BACK_FALLBACK)
  const [path = '', query = ''] = to.split('?')
  const pathname = path.length > 1 ? path.replace(/\/$/, '') : path
  if (pathname !== '/shopping') return { sort: 'recent', dir: 'desc' }
  return parseShoppingListSearch(
    Object.fromEntries(new URLSearchParams(query.split('#')[0])),
  )
}
