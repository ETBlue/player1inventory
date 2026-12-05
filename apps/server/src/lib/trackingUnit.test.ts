import { describe, expect, it } from 'vitest'
import { sameTrackingUnit, sameUnitNames } from '@p1i/types'

// The shared same-unit rule in `packages/types/src/trackingUnit.ts` (design
// 2026-12-05 bulk edit items, decision B10, owner answer O2). The package has
// no test runner, so its tests run here, from the server.
//
// The rule, in words: a bulk edit may set a target, a refill or a consume
// amount only when every picked item is tracked in the same KIND of unit.
// - Every item in packages: the same kind, whatever each package is called.
// - Every item in a measurement unit: the same kind only when the unit names
//   agree (trimmed, case ignored) in each language both hold, and they share
//   at least one language.
// - Packages mixed with a measurement unit: never.

const pkg = (names: Record<string, string> = {}) => ({
  targetUnit: 'package' as const,
  measurementUnitNames: names,
})
const measured = (names: Record<string, string> | null) => ({
  targetUnit: 'measurement' as const,
  measurementUnitNames: names,
})

describe('sameTrackingUnit', () => {
  it('no item is the same unit', () => {
    expect(sameTrackingUnit([])).toBe(true)
  })

  it('one item is the same unit', () => {
    expect(sameTrackingUnit([measured({ en: 'g' })])).toBe(true)
  })

  it('two package items with different package names are the same unit', () => {
    // Given a bag item and a bottle item. The package names sit on another
    // field; the measurement names differ on purpose, to show they do not
    // count for a package item either.
    const bag = { ...pkg({ en: 'g' }), packageUnitNames: { en: 'bag' } }
    const bottle = { ...pkg({ en: 'ml' }), packageUnitNames: { en: 'bottle' } }

    expect(sameTrackingUnit([bag, bottle])).toBe(true)
  })

  it('two items in g are the same unit', () => {
    expect(sameTrackingUnit([measured({ en: 'g' }), measured({ en: 'g' })])).toBe(true)
  })

  it('g with and without a TW name is the same unit', () => {
    expect(
      sameTrackingUnit([measured({ en: 'g' }), measured({ en: 'g', tw: '克' })]),
    ).toBe(true)
  })

  it('g and ml are not the same unit', () => {
    expect(sameTrackingUnit([measured({ en: 'g' }), measured({ en: 'ml' })])).toBe(false)
  })

  it('an EN-only name and a TW-only name are not the same unit', () => {
    expect(sameTrackingUnit([measured({ en: 'g' }), measured({ tw: '克' })])).toBe(false)
  })

  it('a package item and an item in g are not the same unit', () => {
    expect(sameTrackingUnit([pkg(), measured({ en: 'g' })])).toBe(false)
  })

  it('spaces and case are ignored', () => {
    expect(sameTrackingUnit([measured({ en: ' G ' }), measured({ en: 'g' })])).toBe(true)
  })

  it('checks every pair, not only each item against the first', () => {
    // Given g, then g + 克, then g + 公克. Each agrees with the FIRST item
    // (EN 'g' only), but the second and the third disagree in TW.
    expect(
      sameTrackingUnit([
        measured({ en: 'g' }),
        measured({ en: 'g', tw: '克' }),
        measured({ en: 'g', tw: '公克' }),
      ]),
    ).toBe(false)
  })

  it('an item with no targetUnit counts as packages', () => {
    // An old local Dexie row may have no targetUnit. The app reads it as
    // packages (`targetUnit ?? 'package'`), so the rule must too.
    const old = { measurementUnitNames: { en: 'g' } }
    const oldNull = { targetUnit: null, measurementUnitNames: { en: 'g' } }
    expect(sameTrackingUnit([old, pkg()])).toBe(true)
    expect(sameTrackingUnit([oldNull, pkg()])).toBe(true)
    expect(sameTrackingUnit([old, measured({ en: 'g' })])).toBe(false)
  })

  it('two measurement items with no unit name are not the same unit', () => {
    expect(sameTrackingUnit([measured(null), measured({})])).toBe(false)
  })
})

describe('sameUnitNames', () => {
  it('agrees when the shared languages match', () => {
    expect(sameUnitNames({ en: 'g', tw: '克' }, { tw: ' 克 ' })).toBe(true)
  })

  it('disagrees when a shared language differs', () => {
    expect(sameUnitNames({ en: 'g', tw: '克' }, { en: 'g', tw: '公克' })).toBe(false)
  })

  it('disagrees when no language is shared', () => {
    expect(sameUnitNames({ en: 'g' }, { tw: '克' })).toBe(false)
  })

  it('disagrees when either map is missing', () => {
    expect(sameUnitNames(undefined, { en: 'g' })).toBe(false)
    expect(sameUnitNames({ en: 'g' }, null)).toBe(false)
  })
})
