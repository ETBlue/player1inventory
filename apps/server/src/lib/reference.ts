// The value in force of one household's nutrients and effects (catalog
// templates design 2026-12-10, 10.2), read from the database and merged with
// the built-in data by the one pure function, `effectiveReference`
// (packages/types/src/reference/effective.ts). Plan PR N1b.
//
// The four household tables hold JSON columns (`data`, `names`, `limits`,
// `links`). This file reads them DEFENSIVELY: a value of the wrong shape (a
// hand-edited row, a later format) reads as "nothing", never as a throw, so
// one bad row cannot break the whole list. The writers of plan PR N1c are
// what keeps the shapes right.
import {
  BUILT_IN_REFERENCE,
  effectiveReference,
  type EffectiveReference,
  type EffectDirection,
  type LocalizedText,
  type NutrientLimit,
  type NutrientLimits,
  type OwnReferenceInput,
  type ReferenceLink,
  type ReferenceNames,
  type ReferenceOverrideInput,
} from '@p1i/types'
import { storedLinksOf } from './links.js'
import { prisma } from './prisma.js'

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** `{ en?, tw? }` with string values only; anything else is dropped. */
export function storedReferenceNames(value: unknown): ReferenceNames {
  if (!isObject(value)) return {}
  const out: ReferenceNames = {}
  if (typeof value.en === 'string' && value.en !== '') out.en = value.en
  if (typeof value.tw === 'string' && value.tw !== '') out.tw = value.tw
  return out
}

function storedLocalizedText(value: unknown): LocalizedText | undefined {
  if (!isObject(value) || typeof value.en !== 'string' || typeof value.tw !== 'string') return undefined
  return { en: value.en, tw: value.tw }
}

/** A household description: plain text, or (from a version) both languages. */
function storedDescription(value: unknown): LocalizedText | string | undefined {
  if (typeof value === 'string') return value
  return storedLocalizedText(value)
}

function storedLimit(value: unknown): NutrientLimit | undefined {
  if (!isObject(value)) return undefined
  if (value.type === 'text') {
    const text = storedLocalizedText(value.text)
    return text ? ({ ...value, text } as NutrientLimit) : undefined
  }
  if (value.type === 'amount' && typeof value.unit === 'string' && typeof value.source === 'string') {
    return value as unknown as NutrientLimit
  }
  return undefined
}

export function storedLimits(value: unknown): NutrientLimits {
  if (!isObject(value)) return {}
  const out: NutrientLimits = {}
  const contains = storedLimit(value.contains)
  const high = storedLimit(value.high)
  if (contains) out.contains = contains
  if (high) out.high = high
  return out
}

/** Only the fields a household version may replace (design 10.2.2), each checked. */
function overrideData(kind: string, value: unknown): Record<string, unknown> {
  if (!isObject(value)) return {}
  const out: Record<string, unknown> = {}
  if ('names' in value && kind !== 'nutrientEffect') out.names = storedReferenceNames(value.names)
  const description = storedDescription(value.description)
  if (description !== undefined) out.description = description
  if (Array.isArray(value.links)) out.links = storedLinksOf(value.links) satisfies ReferenceLink[]
  if (kind === 'nutrient' && 'limits' in value) out.limits = storedLimits(value.limits)
  if (kind === 'nutrientEffect' && (value.direction === 'lowers' || value.direction === 'raises')) {
    out.direction = value.direction satisfies EffectDirection
  }
  if (kind === 'effect' && (value.goodDirection === 'lowers' || value.goodDirection === 'raises')) {
    out.goodDirection = value.goodDirection satisfies EffectDirection
  }
  return out
}

/**
 * The value in force of every nutrient, effect and link of one household.
 * Four reads, one per table, all scoped by `householdId` (a `where` filter on a
 * read, not an authorization check: the caller checks the role first).
 */
export async function householdReference(householdId: string): Promise<EffectiveReference> {
  const [overrides, nutrients, effects, links] = await Promise.all([
    prisma.referenceOverride.findMany({
      where: { householdId },
      select: { kind: true, key: true, data: true, hidden: true, baseRev: true },
    }),
    prisma.nutrient.findMany({
      where: { householdId },
      select: {
        id: true,
        names: true,
        description: true,
        parentKey: true,
        parentId: true,
        limits: true,
        links: true,
      },
    }),
    prisma.effect.findMany({
      where: { householdId },
      select: { id: true, names: true, description: true, goodDirection: true, links: true },
    }),
    prisma.nutrientEffect.findMany({
      where: { householdId },
      select: {
        id: true,
        nutrientKey: true,
        nutrientId: true,
        effectKey: true,
        effectId: true,
        direction: true,
        links: true,
        description: true,
      },
    }),
  ])

  const overrideInput = overrides.map(
    (o) =>
      ({
        kind: o.kind,
        key: o.key,
        data: overrideData(o.kind, o.data),
        hidden: o.hidden,
        baseRev: o.baseRev,
      }) as ReferenceOverrideInput,
  )
  const own: OwnReferenceInput = {
    nutrients: nutrients.map((n) => ({
      id: n.id,
      names: storedReferenceNames(n.names),
      description: n.description,
      parentKey: n.parentKey,
      parentId: n.parentId,
      limits: storedLimits(n.limits),
      links: storedLinksOf(n.links),
    })),
    effects: effects.map((e) => ({
      id: e.id,
      names: storedReferenceNames(e.names),
      description: e.description,
      goodDirection: e.goodDirection,
      links: storedLinksOf(e.links),
    })),
    nutrientEffects: links.map((l) => ({
      id: l.id,
      nutrientKey: l.nutrientKey,
      nutrientId: l.nutrientId,
      effectKey: l.effectKey,
      effectId: l.effectId,
      direction: l.direction,
      links: storedLinksOf(l.links),
      description: l.description,
    })),
  }
  return effectiveReference(BUILT_IN_REFERENCE, overrideInput, own)
}
