import type { LocalizedNames } from '@p1i/types'
import { type LinkAnswer, linkAnswers, type NamePair, namesMap } from './shared.js'

// What the nutrient and effect tools share (catalog templates plan PR N1d;
// design 10.2.5, 10.11 and 10.14): the rows as `documents.ts` selects them
// (`NUTRIENTS`, `EFFECTS`, `ITEMS_BY_EFFECT`) and the answer shapes. All pure.
//
// The tools never merge household versions or sort items by effect: the
// server does both (`effectiveReference`, `effectGroupsOf` in `@p1i/types`).
// These functions only change the SHAPE of the GraphQL answer.
//
// ── TEXTS ──
//
// A built-in text has both app languages; a text the household wrote has one
// entry with no language (design 10.5). So a `description` in an answer is:
//
// | Stored | Answer |
// |---|---|
// | built-in, two languages | `{ "en": "...", "tw": "..." }` |
// | written by the household | `"..."` (one string) |
// | none | `null` |

/** A `ReferenceText` of the GraphQL answer. */
export interface TextRow {
  lang: string | null
  value: string
}

/** A `Link` of the GraphQL answer. */
export interface LinkRow {
  url: string
  kind: string | null
  /** Since catalog templates plan PR L1b; optional for small test fixtures. */
  title?: string | null
}

export type TextAnswer = string | Record<string, string> | null

/** `[{ lang, value }]` → `{ en, tw }`, or the one household string, or null. */
export function textOf(rows: readonly TextRow[] | null | undefined): TextAnswer {
  const list = rows ?? []
  if (list.length === 0) return null
  const own = list.find((row) => row.lang === null)
  if (own) return own.value
  const map: Record<string, string> = {}
  for (const row of list) if (row.lang !== null) map[row.lang] = row.value
  return map
}

export type EffectDirection = 'lowers' | 'raises'
export type EvidenceLevel = 'authorised' | 'review' | 'mixed' | 'household'
export type ReferenceOrigin = 'builtIn' | 'household' | 'own'

/** A `NutrientEffect` as `documents.ts` selects it. */
export interface NutrientEffectRow {
  ref: string
  origin: ReferenceOrigin
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  evidence: EvidenceLevel
  hidden: boolean
  retired: boolean
  links: LinkRow[]
  description: TextRow[]
  builtIn: {
    rev: number
    direction: EffectDirection
    evidence: EvidenceLevel
    description: TextRow[]
    links: LinkRow[]
  } | null
  builtInChangedSince: boolean
}

export interface LimitRow {
  type: string
  unit: string | null
  measure: string | null
  per100g: number | null
  per100mL: number | null
  per100kcal: number | null
  kcalRule: string | null
  text: TextRow[]
  source: string | null
  proposal: boolean
}

export interface LimitsRow {
  contains: LimitRow | null
  high: LimitRow | null
}

export interface RetiredRow {
  since: string
  reason: TextRow[]
  links: LinkRow[]
}

/** A `Nutrient` as `documents.ts` selects it. */
export interface NutrientRow {
  ref: string
  origin: ReferenceOrigin
  names: NamePair[]
  description: TextRow[]
  parentRef: string | null
  standardIds: { infoods: string[]; fdc: number[] }
  limits: LimitsRow
  links: LinkRow[]
  retired: RetiredRow | null
  builtIn: { rev: number; names: NamePair[]; description: TextRow[]; limits: LimitsRow; links: LinkRow[] } | null
  builtInChangedSince: boolean
  effects: NutrientEffectRow[]
}

/** An `Effect` as `documents.ts` selects it. */
export interface EffectRow {
  ref: string
  origin: ReferenceOrigin
  names: NamePair[]
  description: TextRow[]
  goodDirection: EffectDirection | null
  links: LinkRow[]
  retired: RetiredRow | null
  builtIn: {
    rev: number
    names: NamePair[]
    description: TextRow[]
    goodDirection: EffectDirection | null
    links: LinkRow[]
  } | null
  builtInChangedSince: boolean
}

export interface NutrientsQueryResult {
  referenceVersion: number
  nutrients: NutrientRow[]
}

export interface EffectsQueryResult {
  effects: EffectRow[]
}

// ── Answers ──

export interface LimitAnswer {
  type: string
  unit: string | null
  measure: string | null
  per100g: number | null
  per100mL: number | null
  per100kcal: number | null
  kcalRule: string | null
  text: TextAnswer
  source: string | null
  proposal: boolean
}

export interface LimitsAnswer {
  contains: LimitAnswer | null
  high: LimitAnswer | null
}

function limitOf(row: LimitRow | null): LimitAnswer | null {
  if (!row) return null
  return {
    type: row.type,
    unit: row.unit,
    measure: row.measure,
    per100g: row.per100g,
    per100mL: row.per100mL,
    per100kcal: row.per100kcal,
    kcalRule: row.kcalRule,
    text: textOf(row.text),
    source: row.source,
    proposal: row.proposal,
  }
}

export function limitsOf(row: LimitsRow): LimitsAnswer {
  return { contains: limitOf(row.contains), high: limitOf(row.high) }
}

export interface RetiredAnswer {
  since: string
  reason: TextAnswer
  links: LinkAnswer[]
}

export function retiredOf(row: RetiredRow | null): RetiredAnswer | null {
  return row ? { since: row.since, reason: textOf(row.reason), links: linkAnswers(row.links) } : null
}

/**
 * The built-in value of a link that has a household version (design 10.2.5):
 * what the app maker reviewed. `null` for a built-in link with no version
 * and for an own link.
 */
export interface LinkBuiltInAnswer {
  direction: EffectDirection
  evidence: EvidenceLevel
  description: TextAnswer
  links: LinkAnswer[]
}

function linkBuiltInOf(row: NutrientEffectRow): LinkBuiltInAnswer | null {
  if (!row.builtIn) return null
  return {
    direction: row.builtIn.direction,
    evidence: row.builtIn.evidence,
    description: textOf(row.builtIn.description),
    links: linkAnswers(row.builtIn.links),
  }
}

/** The fields every link answer has, whichever end it is listed from. */
export interface LinkAnswerCommon {
  ref: string
  origin: ReferenceOrigin
  evidence: EvidenceLevel
  /** A household version hides this built-in link: it never counts. */
  hidden: boolean
  /** The link, or a built-in row at one of its ends, is retired: it never counts. */
  retired: boolean
  /** The sources. */
  links: LinkAnswer[]
  description: TextAnswer
  builtIn: LinkBuiltInAnswer | null
  builtInChangedSince: boolean
}

export function linkCommonOf(row: NutrientEffectRow): LinkAnswerCommon {
  return {
    ref: row.ref,
    origin: row.origin,
    evidence: row.evidence,
    hidden: row.hidden,
    retired: row.retired,
    links: linkAnswers(row.links),
    description: textOf(row.description),
    builtIn: linkBuiltInOf(row),
    builtInChangedSince: row.builtInChangedSince,
  }
}

/** The names of every nutrient and effect, by ref. A ref the answer lacks gets `{}`. */
export interface ReferenceNames {
  nutrient: (ref: string) => LocalizedNames
  effect: (ref: string) => LocalizedNames
}

export function referenceNamesOf(nutrients: readonly NutrientRow[], effects: readonly EffectRow[]): ReferenceNames {
  const nutrientNames = new Map(nutrients.map((row) => [row.ref, namesMap(row.names)]))
  const effectNames = new Map(effects.map((row) => [row.ref, namesMap(row.names)]))
  return {
    nutrient: (ref) => nutrientNames.get(ref) ?? {},
    effect: (ref) => effectNames.get(ref) ?? {},
  }
}
