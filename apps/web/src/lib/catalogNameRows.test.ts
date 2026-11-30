import { describe, expect, it } from 'vitest'
import {
  compareRowsByName,
  rowNameEquals,
  rowNameIncludes,
  shownName,
  sortRowsByName,
} from './catalogNameRows'

const milk = { id: 'milk', name: 'Milk', names: { en: 'Milk', tw: '牛奶' } }

describe('catalogNameRows', () => {
  it('search matches a name in any language', () => {
    expect(rowNameIncludes(milk, 'mil')).toBe(true)
    expect(rowNameIncludes(milk, '牛')).toBe(true)
    expect(rowNameIncludes(milk, 'egg')).toBe(false)
  })

  it('search reads the old name when the row has no map', () => {
    expect(rowNameIncludes({ name: 'Eggs' }, 'egg')).toBe(true)
  })

  it('exact match is true for any language, ignoring case and end spaces', () => {
    expect(rowNameEquals(milk, ' milk ')).toBe(true)
    expect(rowNameEquals(milk, '牛奶')).toBe(true)
    expect(rowNameEquals(milk, 'mil')).toBe(false)
    expect(rowNameEquals(milk, '')).toBe(false)
  })

  it('shows the name in the app language', () => {
    expect(shownName(milk, 'tw')).toBe('牛奶')
    expect(shownName(milk, 'en')).toBe('Milk')
  })

  it('sorts tw rows by the shown name in Zhuyin order', () => {
    // By the EN mirror the order is a, b, c (Eggs, Milk, Rice). By the
    // shown TW names in Zhuyin it is c, b, a (米 ㄇ, 牛奶 ㄋ, 雞蛋 ㄐ).
    const rows = [
      { id: 'a', name: 'Eggs', names: { en: 'Eggs', tw: '雞蛋' } },
      { id: 'b', name: 'Milk', names: { en: 'Milk', tw: '牛奶' } },
      { id: 'c', name: 'Rice', names: { en: 'Rice', tw: '米' } },
    ]
    expect(sortRowsByName(rows, 'tw').map((r) => r.id)).toEqual(['c', 'b', 'a'])
  })

  it('breaks a tie between equal names by id', () => {
    // The collator gives 0 for "Milk" and "milk", and for "Item 01" and
    // "Item 1". The id decides, whatever the input order.
    const z = { id: 'z', name: 'milk' }
    const a = { id: 'a', name: 'Milk' }
    expect(sortRowsByName([z, a], 'en').map((r) => r.id)).toEqual(['a', 'z'])
    expect(sortRowsByName([a, z], 'en').map((r) => r.id)).toEqual(['a', 'z'])
    expect(
      compareRowsByName(
        { id: 'b', name: 'Item 01' },
        { id: 'a', name: 'Item 1' },
        'tw',
      ),
    ).toBeGreaterThan(0)
  })
})
