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
const both = { includeSubLocations: true, includeSubLocationWarnings: true }

describe('shownLocationWarnings', () => {
  it('user sees a parent add every sub-location with both choices on', () => {
    const shown = shownLocationWarnings(rows, own, () => both)
    expect(shown.get('house')).toEqual({ expiring: 1, notChecked: 2, low: 1 })
    expect(shown.get('bag')).toEqual({ expiring: 0, notChecked: 2, low: 1 })
    expect(shown.get('car')).toEqual({ expiring: 5, notChecked: 5, low: 5 })
  })

  it('user sees only the own counts with "{name} only"', () => {
    const shown = shownLocationWarnings(rows, own, (id) =>
      id === 'house'
        ? { includeSubLocations: false, includeSubLocationWarnings: true }
        : both,
    )
    expect(shown.get('house')).toEqual({ expiring: 1, notChecked: 0, low: 0 })
    // Each location uses its own choice
    expect(shown.get('bag')).toEqual({ expiring: 0, notChecked: 2, low: 1 })
  })

  it('user sees only the own counts with "Show warnings from sub-locations" off', () => {
    const shown = shownLocationWarnings(rows, own, (id) =>
      id === 'house'
        ? { includeSubLocations: true, includeSubLocationWarnings: false }
        : both,
    )
    expect(shown.get('house')).toEqual({ expiring: 1, notChecked: 0, low: 0 })
  })

  it('a location with no own row counts 0', () => {
    const shown = shownLocationWarnings(
      [{ id: 'empty' }],
      new Map(),
      () => both,
    )
    expect(shown.get('empty')).toEqual({ expiring: 0, notChecked: 0, low: 0 })
  })
})

describe('warningPlaceIds (the warning panel)', () => {
  it('user sees the location and every place below it with both choices on, never another tree', () => {
    expect(warningPlaceIds(rows, 'house', () => both)).toEqual([
      'house',
      'bag',
      'power',
    ])
  })

  it('user sees the location alone with "{name} only" or the warnings choice off', () => {
    expect(
      warningPlaceIds(rows, 'house', () => ({
        includeSubLocations: false,
        includeSubLocationWarnings: true,
      })),
    ).toEqual(['house'])
    expect(
      warningPlaceIds(rows, 'house', () => ({
        includeSubLocations: true,
        includeSubLocationWarnings: false,
      })),
    ).toEqual(['house'])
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
