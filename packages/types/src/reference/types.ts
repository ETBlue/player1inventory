// The types of the built-in nutrient and effect data (catalog templates design
// 2026-12-10, sections 10.2 and 10.5). The data itself is in `nutrients.ts`,
// `effects.ts` and `nutrientEffects.ts` beside this file.
//
// Built-in data is evidence based. Only the app maker changes it, in a
// reviewed PR with sources. A household can make its OWN version of a row (an
// override) and restore the built-in value at any time (`effective.ts`).

import type { Link } from '../links'

/** A text in both app languages. */
export interface LocalizedText {
  en: string
  tw: string
}

/**
 * One source link: the `Link` of the links rules (design section 5.1,
 * `packages/types/src/links.ts`, plan PR L1). Plan PR N1a gave it its own
 * structure so N1a and L1 could merge in either order; since plan PR N1b it
 * is the same type, so there is one link type in the package.
 * `kind` is left out in the built-in data: a reader gets it from the host.
 */
export type ReferenceLink = Link

/** The three kinds of reference rows (Prisma enum `ReferenceKind`, PR N1b). */
export type ReferenceKind = 'nutrient' | 'effect' | 'nutrientEffect'

export const REFERENCE_KINDS: readonly ReferenceKind[] = [
  'nutrient',
  'effect',
  'nutrientEffect',
]

/** The evidence of a built-in nutrient → effect link (design 10.4.2). */
export type BuiltInEvidence = 'authorised' | 'review' | 'mixed'

/**
 * Every evidence level, `household` included: an own link and a household
 * version of a built-in link always show `household` (design 10.2.2).
 */
export type EvidenceLevel = BuiltInEvidence | 'household'

/** The levels, strongest first (design 10.11.3). */
export const EVIDENCE_LEVELS: readonly EvidenceLevel[] = [
  'authorised',
  'review',
  'mixed',
  'household',
]

/** A smaller number is stronger evidence. */
export function evidenceRank(level: EvidenceLevel): number {
  return EVIDENCE_LEVELS.indexOf(level)
}

/** Is `level` at least as strong as `min`? */
export function evidenceAtLeast(
  level: EvidenceLevel,
  min: EvidenceLevel,
): boolean {
  return evidenceRank(level) <= evidenceRank(min)
}

export type EffectDirection = 'lowers' | 'raises'

/** A retired built-in row stays in the data; its key is never removed. */
export interface Retired {
  since: string // a date, YYYY-MM-DD
  reason: LocalizedText
  links: ReferenceLink[]
}

export type AmountUnit = 'g' | 'mg' | 'µg'

/**
 * A limit with numbers (design 10.3.5). The amount of the food, per 100 g
 * (solid) or per 100 mL (liquid) as sold, must reach it.
 *
 * `per100kcal` and `kcalRule` model the two kinds of energy rule in the
 * sources:
 *
 * | `kcalRule` | Meaning | Source |
 * |---|---|---|
 * | `liquidOr` | a LIQUID meets the limit per 100 mL OR per 100 kcal | TW rule, point 4(3)2 and 4(4)2 |
 * | `and` | the food must ALSO reach `per100kcal` | the EU omega-3 claims |
 */
export interface AmountLimit {
  type: 'amount'
  unit: AmountUnit
  /** What the number counts, when it is not the plain nutrient: `RE`, `α-TE`, `EPA + DHA`. */
  measure?: string
  per100g?: number
  per100mL?: number
  per100kcal?: number
  kcalRule?: 'liquidOr' | 'and'
  /** The URL of the rule. */
  source: string
  /** No law sets this level; it is a proposal (design 10.3.2, rule 3). */
  proposal?: true
}

/** A rule that is not one number: a food category, a label, a share of energy. */
export interface TextLimit {
  type: 'text'
  text: LocalizedText
  source?: string
  proposal?: true
}

export type NutrientLimit = AmountLimit | TextLimit

/** No `contains` limit: a group that only holds child nutrients. */
export interface NutrientLimits {
  contains?: NutrientLimit
  high?: NutrientLimit
}

/** The standard ids of a nutrient (design 10.3.3). */
export interface StandardIds {
  /** INFOODS tagnames, checked in an FAO file or a copy of one (see the PR N1a notes in `nutrients.ts`). */
  infoods?: string[]
  /**
   * INFOODS tagnames found ONLY in a third-party list, not in any FAO file or
   * copy of one (checked 2026-12-10). Kept so the next check knows where to
   * look; do not show them as standard ids.
   */
  infoodsUnverified?: string[]
  /** FoodData Central nutrient ids (`nutrient.id` of the FDC API). */
  fdc?: number[]
}

export interface BuiltInNutrient {
  /** Stable, never reused, never removed (retire it instead). */
  key: string
  /** +1 at each content change. `reference.test.ts` pins a hash per row. */
  rev: number
  names: LocalizedText
  /** The definition and the inclusion rule. */
  description: LocalizedText
  parentKey?: string
  standardIds: StandardIds
  limits: NutrientLimits
  links: ReferenceLink[]
  retired?: Retired
}

export interface BuiltInEffect {
  key: string
  rev: number
  names: LocalizedText
  description: LocalizedText
  /**
   * The direction that is good for health: `lowers` when less is better
   * (inflammatory markers), `raises` when more is better (bowel regularity).
   * Left out when the effect has no clear good direction. The effect filter
   * colours an effect by it (owner decision 2026-12-25).
   *
   * Adding this field in REFERENCE_VERSION 1 did NOT bump any rev: a
   * household version made before it has no good direction, so the built-in
   * value reaches it, and there is nothing for the household to review. A
   * later CHANGE of a good direction does bump the rev, like any other field.
   */
  goodDirection?: EffectDirection
  links: ReferenceLink[]
  retired?: Retired
}

export interface BuiltInNutrientEffect {
  /** `<nutrientKey>><effectKey>`: one link per nutrient and effect. */
  key: string
  rev: number
  nutrientKey: string
  effectKey: string
  direction: EffectDirection
  evidence: BuiltInEvidence
  links: ReferenceLink[]
  /** The careful one-line wording. */
  description: LocalizedText
  retired?: Retired
}

/** The key of a built-in nutrient → effect link. */
export function nutrientEffectKey(nutrientKey: string, effectKey: string) {
  return `${nutrientKey}>${effectKey}`
}

/**
 * A pointer to a reference row: a built-in key, or the id of a household's
 * own row. As text: `b:<key>` or `h:<id>` (design 10.8, `nutrientRef`).
 */
export type ReferenceRef =
  | { origin: 'builtIn'; key: string }
  | { origin: 'own'; id: string }

export function refOf(ref: ReferenceRef): string {
  return ref.origin === 'builtIn' ? `b:${ref.key}` : `h:${ref.id}`
}

/** The ref a text names, or `null` when it is not `b:<key>` or `h:<id>`. */
export function parseRef(text: string): ReferenceRef | null {
  const rest = text.slice(2)
  if (rest === '') return null
  if (text.startsWith('b:')) return { origin: 'builtIn', key: rest }
  if (text.startsWith('h:')) return { origin: 'own', id: rest }
  return null
}
