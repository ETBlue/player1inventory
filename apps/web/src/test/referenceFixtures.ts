// Nutrient and effect views for stories and tests (catalog templates plan
// PR N3). Built from the REAL built-in data through the same pure function
// the app reads (`effectiveReference`), so a fixture cannot drift from the
// data's shape.

import {
  type EffectView,
  effectViewsOf,
  type NutrientView,
  nutrientViewsOf,
} from '@/lib/referenceView'
import {
  BUILT_IN_REFERENCE,
  effectiveReference,
  type OwnReferenceInput,
  type ReferenceOverrideInput,
} from '@/types'

const NO_OWN: OwnReferenceInput = {
  nutrients: [],
  effects: [],
  nutrientEffects: [],
}

export function referenceViews(
  overrides: readonly ReferenceOverrideInput[] = [],
  own: OwnReferenceInput = NO_OWN,
): { nutrients: NutrientView[]; effects: EffectView[] } {
  const reference = effectiveReference(BUILT_IN_REFERENCE, overrides, own)
  return {
    nutrients: nutrientViewsOf(reference),
    effects: effectViewsOf(reference),
  }
}

function rowOf<T extends { ref: string }>(rows: readonly T[], ref: string): T {
  const row = rows.find((r) => r.ref === ref)
  if (!row) throw new Error(`No row ${ref}`)
  return row
}

export function nutrientView(
  ref: string,
  overrides: readonly ReferenceOverrideInput[] = [],
): NutrientView {
  return rowOf(referenceViews(overrides).nutrients, ref)
}

export function effectView(
  ref: string,
  overrides: readonly ReferenceOverrideInput[] = [],
): EffectView {
  return rowOf(referenceViews(overrides).effects, ref)
}

/** A household version of the calcium nutrient, made at an OLDER rev, so the built-in value "changed". */
export const CALCIUM_VERSION: ReferenceOverrideInput = {
  kind: 'nutrient',
  key: 'calcium',
  data: {
    names: { en: 'Calcium (our dietitian)', tw: '鈣' },
    description: 'We follow the 2025 advice of our dietitian.',
  },
  baseRev: 0,
}
