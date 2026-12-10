// The nutrient suggestion (catalog templates design 2026-12-10, section
// 10.3.5, owner answer Q2): the app shows a food's raw amount next to the
// limits and SUGGESTS a level; the person accepts or declines it. The
// template never links an item to a nutrient on its own.
import type {
  AmountLimit,
  AmountUnit,
  NutrientLimit,
  NutrientLimits,
} from './reference/types'

/** A food's amount of one nutrient, as sold. */
export interface NutrientAmount {
  value: number
  unit: AmountUnit
  /** Per 100 g (solid or semi-solid) or per 100 mL (liquid). */
  basis: '100g' | '100mL'
  /** The food's energy per the same basis, when known. Needed by the per 100 kcal rules. */
  kcal?: number
}

const MICROGRAMS: Record<AmountUnit, number> = {
  g: 1_000_000,
  mg: 1_000,
  µg: 1,
}

/** A tolerance for amounts that came through a unit change (0.3 g = 300 mg). */
const EPSILON = 1e-9

function convert(value: number, from: AmountUnit, to: AmountUnit): number {
  return (value * MICROGRAMS[from]) / MICROGRAMS[to]
}

function reaches(value: number, limit: number | undefined): boolean {
  return limit !== undefined && value >= limit - EPSILON * Math.max(1, limit)
}

/** Does the amount reach this limit? A text rule is never reached by a number. */
function meets(amount: NutrientAmount, limit: NutrientLimit | undefined): boolean {
  if (!limit || limit.type !== 'amount') return false
  const a: AmountLimit = limit
  const value = convert(amount.value, amount.unit, a.unit)
  const perBasis = reaches(value, amount.basis === '100g' ? a.per100g : a.per100mL)
  const perKcal =
    amount.kcal !== undefined && amount.kcal > 0
      ? reaches((value / amount.kcal) * 100, a.per100kcal)
      : false

  switch (a.kcalRule) {
    case 'and':
      // EU omega-3: per 100 g AND per 100 kcal. Without the energy the rule
      // cannot be checked, so it is not reached.
      return perBasis && perKcal
    case 'liquidOr':
      // TW rule: a liquid per 100 mL OR per 100 kcal; a solid per 100 g only.
      return amount.basis === '100mL' ? perBasis || perKcal : perBasis
    default:
      return perBasis
  }
}

/**
 * `high` when the amount reaches the "high in" limit, else `contains` when it
 * reaches the "contains" limit, else `null`. A text rule (a food category, a
 * label, a share of energy) gives `null`: the person judges it.
 */
export function nutrientSuggestion(
  amount: NutrientAmount,
  limits: NutrientLimits,
): 'high' | 'contains' | null {
  if (meets(amount, limits.high)) return 'high'
  if (meets(amount, limits.contains)) return 'contains'
  return null
}
