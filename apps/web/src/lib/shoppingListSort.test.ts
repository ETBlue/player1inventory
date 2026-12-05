import { describe, expect, it } from 'vitest'
import type { NavigationEntry } from './navigationHistory'
import { shoppingListSortForBack } from './shoppingListSort'

const entry = (url: string, index: number): NavigationEntry => ({
  url,
  index,
  key: `k${index}`,
})

describe('shoppingListSortForBack', () => {
  it('reads the sort of the Shopping list Back goes to', () => {
    const history = [
      entry('/shopping?sort=alpha&dir=asc', 0),
      entry('/shopping/costco', 1),
    ]
    expect(shoppingListSortForBack(history, '/shopping/costco')).toEqual({
      sort: 'alpha',
      dir: 'asc',
    })
  })

  it('reads it after switches too: the cart entries are one level, never the target', () => {
    // A switch replaces the entry, so only the newest cart is in the history
    const history = [
      entry('/shopping?sort=count&dir=desc', 0),
      entry('/shopping/aldi', 1),
    ]
    expect(shoppingListSortForBack(history, '/shopping/aldi')).toEqual({
      sort: 'count',
      dir: 'desc',
    })
  })

  it('uses most recent first when Back goes to another page', () => {
    // The cart was opened from an item page (a lower opener: Back returns there)
    const history = [
      entry('/shopping?sort=alpha&dir=asc', 0),
      entry('/items/milk', 1),
      entry('/shopping/costco', 2),
    ]
    expect(shoppingListSortForBack(history, '/shopping/costco')).toEqual({
      sort: 'recent',
      dir: 'desc',
    })
  })

  it('uses most recent first with no history', () => {
    expect(shoppingListSortForBack([], '/shopping/costco')).toEqual({
      sort: 'recent',
      dir: 'desc',
    })
  })
})
