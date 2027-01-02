import { describe, expect, it } from 'vitest'
import {
  orderWarningEntries,
  shownLocationWarnings,
  type WarningKind,
  warningPlaceIds,
} from './locationWarnings'

// House › Go bag › Power, and Car with its own counts. Car is a separate
// tree, so its counts must never reach House.
const rows = [
  { id: 'house' },
  { id: 'bag', parentId: 'house' },
  { id: 'power', parentId: 'bag' },
  { id: 'car' },
]
const own = new Map([
  ['house', { expiring: 1, notChecked: 0, low: 0 }],
  ['bag', { expiring: 0, notChecked: 2, low: 0 }],
  ['power', { expiring: 0, notChecked: 0, low: 1 }],
  ['car', { expiring: 5, notChecked: 5, low: 5 }],
])
const include = { includeSubLocations: true }
const only = { includeSubLocations: false }

describe('shownLocationWarnings', () => {
  it('user sees a parent add every sub-location with Include sub-locations on', () => {
    const shown = shownLocationWarnings(rows, own, () => include)
    expect(shown.get('house')).toEqual({ expiring: 1, notChecked: 2, low: 1 })
    expect(shown.get('bag')).toEqual({ expiring: 0, notChecked: 2, low: 1 })
    expect(shown.get('car')).toEqual({ expiring: 5, notChecked: 5, low: 5 })
  })

  it('user sees only the own counts with Include sub-locations off', () => {
    const shown = shownLocationWarnings(rows, own, (id) =>
      id === 'house' ? only : include,
    )
    expect(shown.get('house')).toEqual({ expiring: 1, notChecked: 0, low: 0 })
    // Each location uses its own choice
    expect(shown.get('bag')).toEqual({ expiring: 0, notChecked: 2, low: 1 })
  })

  it('user sees a parent with no warning of its own show its sub-locations', () => {
    // My Home counts 0 itself; the Go bag below it counts 2 (owner request
    // 2027-01-02: the parent's mark must not hide them)
    const shown = shownLocationWarnings(
      [{ id: 'house' }, { id: 'bag', parentId: 'house' }],
      new Map([['bag', { expiring: 0, notChecked: 2, low: 0 }]]),
      () => include,
    )
    expect(shown.get('house')).toEqual({ expiring: 0, notChecked: 2, low: 0 })
  })

  it('a location with no own row counts 0', () => {
    const shown = shownLocationWarnings(
      [{ id: 'empty' }],
      new Map(),
      () => include,
    )
    expect(shown.get('empty')).toEqual({ expiring: 0, notChecked: 0, low: 0 })
  })
})

describe('warningPlaceIds (the warning panel)', () => {
  it('user sees the location and every place below it with Include sub-locations on, never another tree', () => {
    expect(warningPlaceIds(rows, 'house', () => include)).toEqual([
      'house',
      'bag',
      'power',
    ])
  })

  it('user sees the location alone with Include sub-locations off', () => {
    expect(warningPlaceIds(rows, 'house', () => only)).toEqual(['house'])
  })
})

describe('orderWarningEntries', () => {
  const entry = (name: string, kinds: WarningKind[], at = 'house') => ({
    name,
    kinds,
    at,
  })

  it('user sees expiring items first, then not checked, then low, by name inside each', () => {
    const ordered = orderWarningEntries(
      [
        entry('Apples', ['low']),
        entry('Rice', ['notChecked']),
        entry('Milk', ['notChecked', 'low']),
        entry('Yogurt', ['expiring']),
        entry('Bread', ['expiring', 'low']),
      ],
      (row) => row.name,
    )
    expect(ordered.map((row) => row.name)).toEqual([
      'Bread',
      'Yogurt',
      'Milk',
      'Rice',
      'Apples',
    ])
  })

  it('keeps the input order for the same name and warning (the location first)', () => {
    const ordered = orderWarningEntries(
      [entry('Water', ['low'], 'house'), entry('Water', ['low'], 'bag')],
      (row) => row.name,
    )
    expect(ordered.map((row) => row.at)).toEqual(['house', 'bag'])
  })
})
