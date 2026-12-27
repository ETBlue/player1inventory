import { describe, expect, it } from 'vitest'
import {
  LocationImportTreeError,
  planLocalLocationImport,
} from './locationImportTree'

// The local import's tree plan (sub-locations plan task W1a.7; design 5.2,
// N12). Fixture: the file holds the tree House › Go bag › Power with the
// CHILD first, so "keep the file's order" and "parents first" differ.

const FILE = [
  { id: 'power', name: 'Power', parentId: 'bag' },
  { id: 'bag', name: 'Go bag', parentId: 'house' },
  { id: 'house', name: 'House' },
  { id: 'car', name: 'Car', parentId: null },
]

describe('planLocalLocationImport', () => {
  it('writes parents before children', () => {
    const rows = planLocalLocationImport([], FILE, 4)
    expect(rows.map((r) => r.id)).toEqual(['house', 'car', 'bag', 'power'])
    expect(rows.find((r) => r.id === 'power')?.parentId).toBe('bag')
  })

  it('a row with no parentId, or null, is written as a top location with no key', () => {
    const rows = planLocalLocationImport([], FILE, 4)
    const car = rows.find((r) => r.id === 'car')
    expect(car && 'parentId' in car).toBe(false)
  })

  it('refuses a tree deeper than the setting, naming the tree and its depth', () => {
    let error: unknown
    try {
      planLocalLocationImport([], FILE, 1)
    } catch (err) {
      error = err
    }
    expect(error).toBeInstanceOf(LocationImportTreeError)
    expect(error).toMatchObject({
      reason: 'LOCATION_TREE_TOO_DEEP',
      locationName: 'House',
      depth: 2,
    })
  })

  it('accepts a tree exactly as deep as the setting', () => {
    expect(planLocalLocationImport([], FILE, 2)).toHaveLength(4)
  })

  it('refuses a loop', () => {
    expect(() =>
      planLocalLocationImport(
        [],
        [
          { id: 'a', name: 'A', parentId: 'b' },
          { id: 'b', name: 'B', parentId: 'a' },
        ],
        4,
      ),
    ).toThrow(expect.objectContaining({ reason: 'LOCATION_CYCLE' }))
  })

  it('a stored location keeps its stored parent (an import never moves it)', () => {
    const stored = [
      { id: 'house', name: 'House' },
      { id: 'car', name: 'Car' },
      { id: 'bag', name: 'Go bag', parentId: 'car' },
    ]
    const rows = planLocalLocationImport(stored, FILE, 4)
    expect(rows.find((r) => r.id === 'bag')?.parentId).toBe('car')
  })

  it('a parent that is not in the file and not stored makes a top location', () => {
    const rows = planLocalLocationImport(
      [],
      [{ id: 'pouch', name: 'Pouch', parentId: 'gone' }],
      4,
    )
    expect(rows[0] && 'parentId' in rows[0]).toBe(false)
  })

  it('"My Home" is always a top location (N11)', () => {
    const rows = planLocalLocationImport(
      [{ id: 'car', name: 'Car' }],
      [{ id: 'local', name: 'My Home', isDefault: true, parentId: 'car' }],
      4,
    )
    expect(rows[0] && 'parentId' in rows[0]).toBe(false)
  })
})
