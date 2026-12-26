import { describe, expect, it } from 'vitest'
import {
  hasSubLocations,
  locationTreeRows,
  reorderAmongSiblings,
  searchLocationTreeRows,
} from './locationTreeRows'

// The tree rows of the switchers and Settings › Locations (sub-locations
// plan tasks W1a.5 and W1a.6). Fixture: House › Go bag › Power, House ›
// Kitchen, and a second top location Car with Car › Trunk.

const ROWS = [
  { id: 'house', name: 'House' },
  { id: 'bag', name: 'Go bag', parentId: 'house' },
  { id: 'power', name: 'Power', parentId: 'bag' },
  { id: 'kitchen', name: 'Kitchen', parentId: 'house' },
  { id: 'car', name: 'Car' },
  { id: 'trunk', name: 'Trunk', parentId: 'car' },
]

const ids = (views: { row: { id: string } }[]) => views.map((v) => v.row.id)

describe('locationTreeRows', () => {
  it('folds every branch by default', () => {
    const { visible } = locationTreeRows(ROWS, {}, null)
    expect(ids(visible)).toEqual(['house', 'car'])
  })

  it('opens the branch that holds the active location', () => {
    const { visible } = locationTreeRows(ROWS, {}, 'power')
    expect(ids(visible)).toEqual(['house', 'bag', 'power', 'kitchen', 'car'])
    expect(visible.find((v) => v.row.id === 'power')?.depth).toBe(2)
  })

  it('a branch the person folded stays folded, also with the active row in it', () => {
    const { visible } = locationTreeRows(ROWS, { bag: false }, 'power')
    expect(ids(visible)).toEqual(['house', 'bag', 'kitchen', 'car'])
  })

  it('a branch the person opened stays open', () => {
    const { visible } = locationTreeRows(ROWS, { car: true }, null)
    expect(ids(visible)).toEqual(['house', 'car', 'trunk'])
  })

  it('every row has its parent path, depth and child count', () => {
    const { all } = locationTreeRows(ROWS, {}, null)
    const power = all.find((v) => v.row.id === 'power')
    expect(power).toMatchObject({
      depth: 2,
      parentId: 'bag',
      parentPath: 'House › Go bag',
      childCount: 0,
    })
    expect(all.find((v) => v.row.id === 'house')).toMatchObject({
      parentPath: '',
      childCount: 2,
    })
    expect(ids(all)).toHaveLength(6)
  })

  it('keeps the list order among the children of each parent (the sort)', () => {
    const sortedByName = [...ROWS].sort((a, b) => a.name.localeCompare(b.name))
    const { all } = locationTreeRows(sortedByName, {}, null)
    expect(ids(all)).toEqual([
      'car',
      'trunk',
      'house',
      'bag',
      'power',
      'kitchen',
    ])
  })
})

describe('hasSubLocations', () => {
  it('is false for a flat list and for a parent not in the list', () => {
    expect(hasSubLocations([{ id: 'a' }, { id: 'b', parentId: 'gone' }])).toBe(
      false,
    )
    expect(hasSubLocations(ROWS)).toBe(true)
  })
})

describe('reorderAmongSiblings', () => {
  it('moves a row among its siblings; children follow their parents', () => {
    expect(reorderAmongSiblings(ROWS, 'kitchen', 'bag')).toEqual([
      'house',
      'kitchen',
      'bag',
      'power',
      'car',
      'trunk',
    ])
    expect(reorderAmongSiblings(ROWS, 'car', 'house')).toEqual([
      'car',
      'trunk',
      'house',
      'bag',
      'power',
      'kitchen',
    ])
  })

  it('ignores a drop on a row of another parent', () => {
    expect(reorderAmongSiblings(ROWS, 'kitchen', 'trunk')).toBeNull()
    expect(reorderAmongSiblings(ROWS, 'bag', 'car')).toBeNull()
  })
})

describe('searchLocationTreeRows', () => {
  const all = locationTreeRows(ROWS, {}, null).all

  it('keeps every parent of a match, open, in tree order', () => {
    // Given every branch folded, a search for "pow"
    const shown = searchLocationTreeRows(all, 'pow')
    // Then Power shows inside House › Go bag, both open; nothing else shows
    expect(ids(shown)).toEqual(['house', 'bag', 'power'])
    expect(shown.map((v) => v.open)).toEqual([true, true, false])
    expect(shown.map((v) => v.matched)).toEqual([false, false, true])
    expect(shown.map((v) => v.depth)).toEqual([0, 1, 2])
  })

  it('a parent that matches itself is a match, and its other children stay out', () => {
    const shown = searchLocationTreeRows(all, 'HOUSE')
    expect(ids(shown)).toEqual(['house'])
    expect(shown[0]?.matched).toBe(true)
  })

  it('finds matches in two trees', () => {
    const shown = searchLocationTreeRows(all, 'k')
    // Kitchen (House) and Trunk (Car)
    expect(ids(shown)).toEqual(['house', 'kitchen', 'car', 'trunk'])
  })

  it('finds nothing for a name nobody has', () => {
    expect(searchLocationTreeRows(all, 'zzz')).toEqual([])
  })
})
