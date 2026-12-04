// The same-unit rule of bulk edit (design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, decision B10,
// owner answer O2: "same KIND only").
//
// A bulk edit may set a target, a refill or a consume amount only when every
// picked item counts in the same unit. Otherwise "Target 2" would mean 2
// packages for one item and 2 g for another. The server refuses such a call
// (`UNITS_DIFFER`), and the web uses the same rule to turn the fields off.
// Both call this file, so the two sides cannot disagree.
//
// Tested in apps/server/src/lib/trackingUnit.test.ts (this package has no
// test runner).

import { type LocalizedNames, NAME_LANGUAGES, normaliseNames } from './catalogNames'

type MaybeNames = LocalizedNames | null | undefined

/**
 * The fields of an item the rule reads. Any other field is ignored.
 * `targetUnit` may be missing: an old local Dexie row can lack it, and the
 * app reads such a row as packages (`targetUnit ?? 'package'`).
 */
export interface TrackingUnitItem {
  targetUnit?: 'package' | 'measurement' | null | undefined
  measurementUnitNames: MaybeNames
}

/**
 * `true` when two measurement unit maps name the same unit: in each language
 * both maps hold, the names are equal (spaces at the ends and case ignored),
 * AND the maps share at least one language. So `{ en: 'g' }` and
 * `{ en: 'g', tw: '克' }` agree, but `{ en: 'g' }` and `{ tw: '克' }` do not:
 * nothing shows they are the same unit.
 */
export function sameUnitNames(a: MaybeNames, b: MaybeNames): boolean {
  const left = normaliseNames(a)
  const right = normaliseNames(b)
  let shared = 0
  for (const lang of NAME_LANGUAGES) {
    const l = left[lang]
    const r = right[lang]
    if (l === undefined || r === undefined) continue
    if (l.toLowerCase() !== r.toLowerCase()) return false
    shared += 1
  }
  return shared > 0
}

/**
 * `true` when every item counts in the same kind of unit:
 *
 * | Items | Answer |
 * |---|---|
 * | none, or one | `true` |
 * | no `targetUnit` | counted as packages |
 * | all in packages | `true`, whatever each package is called |
 * | all in a measurement unit | `true` when EVERY pair agrees (`sameUnitNames`) |
 * | packages and a measurement unit mixed | `false` |
 *
 * Every pair is checked, not each item against the first: `{ en: 'g' }`,
 * `{ en: 'g', tw: '克' }` and `{ en: 'g', tw: '公克' }` each agree with the
 * first, but the last two disagree in TW.
 */
export function sameTrackingUnit(items: readonly TrackingUnitItem[]): boolean {
  if (items.length <= 1) return true
  const kinds = new Set(items.map((item) => item.targetUnit ?? 'package'))
  if (kinds.size > 1) return false
  if (kinds.has('package')) return true
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (!sameUnitNames(items[i]?.measurementUnitNames, items[j]?.measurementUnitNames)) {
        return false
      }
    }
  }
  return true
}
