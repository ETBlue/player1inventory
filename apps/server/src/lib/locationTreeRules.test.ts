import { describe, expect, it } from 'vitest'
import {
  buildLocationTree,
  canAddInside,
  canMoveTo,
  deepestTree,
  heightOf,
  levelOf,
  locationPath,
  subtreeIds,
  topOf,
} from '@p1i/types'

// The pure location tree rules in `packages/types/src/locationTree.ts`
// (sub-locations design 2026-12-25, 2.3; plan PR S1, task S1.2). The test
// lives here, like `vendorCategoryRules.test.ts`, because the package has no
// test runner of its own.

// House › Go bag › Power, and a second top location Car with nothing inside.
const ROWS = [
  { id: 'house', parentId: null, name: 'House' },
  { id: 'bag', parentId: 'house', name: 'Go bag' },
  { id: 'power', parentId: 'bag', name: 'Power' },
  { id: 'car', parentId: null, name: 'Car' },
]

describe('levelOf, heightOf, topOf, subtreeIds', () => {
  it('counts the top as level 0', () => {
    expect(levelOf(ROWS, 'house')).toBe(0)
    expect(levelOf(ROWS, 'bag')).toBe(1)
    expect(levelOf(ROWS, 'power')).toBe(2)
  })

  it('counts the levels under a row', () => {
    expect(heightOf(ROWS, 'house')).toBe(2)
    expect(heightOf(ROWS, 'bag')).toBe(1)
    expect(heightOf(ROWS, 'power')).toBe(0)
    expect(heightOf(ROWS, 'car')).toBe(0)
  })

  it('finds the top of every row', () => {
    expect(topOf(ROWS, 'power')).toBe('house')
    expect(topOf(ROWS, 'house')).toBe('house')
    expect(topOf(ROWS, 'car')).toBe('car')
  })

  it('lists a row and everything under it, parents first', () => {
    expect(subtreeIds(ROWS, 'house')).toEqual(['house', 'bag', 'power'])
    expect(subtreeIds(ROWS, 'bag')).toEqual(['bag', 'power'])
    expect(subtreeIds(ROWS, 'car')).toEqual(['car'])
  })
})

describe('locationPath', () => {
  it('joins the names from the top down', () => {
    expect(locationPath(ROWS, 'power')).toBe('House › Go bag › Power')
    expect(locationPath(ROWS, 'car')).toBe('Car')
  })
})

describe('canMoveTo', () => {
  it('allows a move up to the depth limit and refuses one level over it', () => {
    // Go bag (height 1) into Car (level 0): level 0 + 1 + 1 = 2.
    expect(canMoveTo(ROWS, 'bag', 'car', 2)).toBe('ok')
    expect(canMoveTo(ROWS, 'bag', 'car', 1)).toBe('LOCATION_TREE_TOO_DEEP')
  })

  it('counts the height of the moved subtree', () => {
    // House (height 2) into Car: 0 + 1 + 2 = 3.
    expect(canMoveTo(ROWS, 'house', 'car', 3)).toBe('ok')
    expect(canMoveTo(ROWS, 'house', 'car', 2)).toBe('LOCATION_TREE_TOO_DEEP')
  })

  it('refuses a move into the row itself', () => {
    expect(canMoveTo(ROWS, 'bag', 'bag', 8)).toBe('LOCATION_CYCLE')
  })

  it('refuses a move into its own child and its own grandchild', () => {
    expect(canMoveTo(ROWS, 'bag', 'power', 8)).toBe('LOCATION_CYCLE')
    expect(canMoveTo(ROWS, 'house', 'power', 8)).toBe('LOCATION_CYCLE')
  })

  it('allows a promotion when the subtree fits', () => {
    expect(canMoveTo(ROWS, 'bag', null, 4)).toBe('ok')
  })
})

describe('canAddInside', () => {
  it('allows a new row at the limit and refuses one over it', () => {
    // Inside Power (level 2): the new row is level 3.
    expect(canAddInside(ROWS, 'power', 3)).toBe('ok')
    expect(canAddInside(ROWS, 'power', 2)).toBe('LOCATION_TREE_TOO_DEEP')
  })
})

describe('deepestTree', () => {
  it('names the deepest top and its height', () => {
    const deepest = deepestTree(ROWS)
    expect(deepest?.top.name).toBe('House')
    expect(deepest?.depth).toBe(2)
  })

  it('is null for no rows', () => {
    expect(deepestTree([])).toBeNull()
  })
})

describe('a broken list never crashes the tree', () => {
  it('reads a row whose parent is missing as a top row', () => {
    const rows = [
      { id: 'orphan', parentId: 'gone', name: 'Orphan' },
      { id: 'child', parentId: 'orphan', name: 'Child' },
    ]
    expect(levelOf(rows, 'orphan')).toBe(0)
    expect(topOf(rows, 'child')).toBe('orphan')
    expect(locationPath(rows, 'child')).toBe('Orphan › Child')
    expect(buildLocationTree(rows).map((node) => node.row.id)).toEqual(['orphan'])
  })

  it('stops at a loop instead of running forever', () => {
    const rows = [
      { id: 'a', parentId: 'b', name: 'A' },
      { id: 'b', parentId: 'a', name: 'B' },
    ]
    expect(levelOf(rows, 'a')).toBe(1)
    expect(subtreeIds(rows, 'a')).toEqual(['a', 'b'])
    expect(heightOf(rows, 'a')).toBe(1)
  })
})

describe('buildLocationTree', () => {
  it('nests every row under its parent, tops in list order', () => {
    const tree = buildLocationTree(ROWS)
    expect(tree.map((node) => node.row.id)).toEqual(['house', 'car'])
    expect(tree[0]?.children.map((node) => node.row.id)).toEqual(['bag'])
    expect(tree[0]?.children[0]?.children.map((node) => node.row.id)).toEqual(['power'])
  })
})
