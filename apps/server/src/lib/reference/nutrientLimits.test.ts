import {
  BUILT_IN_NUTRIENTS,
  type NutrientLimits,
  nutrientSuggestion,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'

// `nutrientSuggestion` in `packages/types/src/nutrientLimits.ts` (catalog
// templates design 2026-12-10, section 10.3.5): `high` when the amount reaches
// the "high in" limit, else `contains` when it reaches the "contains" limit,
// else nothing. The package has no test runner, so its tests run here.

function limitsOf(key: string): NutrientLimits {
  const row = BUILT_IN_NUTRIENTS.find((n) => n.key === key)
  if (!row) throw new Error(`no nutrient ${key}`)
  return row.limits
}

const CALCIUM = limitsOf('calcium') // TW: contains 180 mg / 100 g, high 360
const EPA_DHA = limitsOf('epa-dha') // EU: 40 mg, high 80, per 100 g AND per 100 kcal

describe('nutrientSuggestion', () => {
  it('suggests "high" at or above the "high in" limit', () => {
    expect(
      nutrientSuggestion({ value: 710, unit: 'mg', basis: '100g' }, CALCIUM),
    ).toBe('high')
    expect(
      nutrientSuggestion({ value: 360, unit: 'mg', basis: '100g' }, CALCIUM),
    ).toBe('high')
  })

  it('suggests "contains" between the two limits', () => {
    expect(
      nutrientSuggestion({ value: 180, unit: 'mg', basis: '100g' }, CALCIUM),
    ).toBe('contains')
    expect(
      nutrientSuggestion({ value: 359, unit: 'mg', basis: '100g' }, CALCIUM),
    ).toBe('contains')
  })

  it('suggests nothing below the "contains" limit (yoghurt, 121 mg calcium)', () => {
    expect(
      nutrientSuggestion({ value: 121, unit: 'mg', basis: '100g' }, CALCIUM),
    ).toBeNull()
  })

  it('suggests nothing for a text rule', () => {
    expect(
      nutrientSuggestion(
        { value: 5000, unit: 'mg', basis: '100g' },
        limitsOf('histamine'),
      ),
    ).toBeNull()
  })

  it('suggests nothing for a group with no limits', () => {
    expect(
      nutrientSuggestion({ value: 99, unit: 'g', basis: '100g' }, limitsOf('vitamins')),
    ).toBeNull()
  })

  it('converts the unit of the amount to the unit of the limit', () => {
    expect(
      nutrientSuggestion({ value: 0.2, unit: 'g', basis: '100g' }, CALCIUM),
    ).toBe('contains')
    expect(
      nutrientSuggestion({ value: 100_000, unit: 'µg', basis: '100g' }, CALCIUM),
    ).toBeNull()
  })

  it('a liquid uses the 100 mL limit, or the 100 kcal limit of the TW rule', () => {
    // Milk-like: 100 mg per 100 mL and 61 kcal per 100 mL.
    // 100 ≥ 90 mg / 100 mL → contains.
    expect(
      nutrientSuggestion({ value: 100, unit: 'mg', basis: '100mL' }, CALCIUM),
    ).toBe('contains')
    // 80 mg per 100 mL is under 90, but 80 / 50 kcal × 100 = 160 mg per
    // 100 kcal ≥ 120 → high (TW: per 100 mL OR per 100 kcal).
    expect(
      nutrientSuggestion(
        { value: 80, unit: 'mg', basis: '100mL', kcal: 50 },
        CALCIUM,
      ),
    ).toBe('high')
    // A solid never uses the per 100 kcal column of the TW rule.
    expect(
      nutrientSuggestion({ value: 100, unit: 'mg', basis: '100g', kcal: 50 }, CALCIUM),
    ).toBeNull()
  })

  it('an EU omega-3 rule needs the amount per 100 g AND per 100 kcal', () => {
    // Salmon (FDC 175167): 1,966 mg EPA + DHA, 208 kcal → 945 mg per 100 kcal.
    expect(
      nutrientSuggestion(
        { value: 1966, unit: 'mg', basis: '100g', kcal: 208 },
        EPA_DHA,
      ),
    ).toBe('high')
    // 50 mg per 100 g but 900 kcal: 5.6 mg per 100 kcal, under 40.
    expect(
      nutrientSuggestion({ value: 50, unit: 'mg', basis: '100g', kcal: 900 }, EPA_DHA),
    ).toBeNull()
    // The energy is not known: the rule cannot be checked, so no suggestion.
    expect(
      nutrientSuggestion({ value: 1966, unit: 'mg', basis: '100g' }, EPA_DHA),
    ).toBeNull()
  })
})
