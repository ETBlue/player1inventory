// Nutrients and effects as the screens read them, in BOTH modes (catalog
// templates plan PR N2, task N2.3). One shape, so a screen never asks which
// mode it is in:
//
// | Mode | Source | Mapper |
// |---|---|---|
// | local | `effectiveReference` over Dexie (`getLocalReference`) | `nutrientViewsOf`, `effectViewsOf`, `itemsByEffectOfGroups` |
// | cloud | the `Nutrients`, `Effects`, `ItemsByEffect` queries | `nutrientViewOfWire`, `effectViewOfWire`, `itemsByEffectOfWire` |
//
// The shape follows the GraphQL types of design 10.7, with three changes:
// names are a map (`{ en?, tw? }`), a description is `LocalizedText` (built
// in), a string (written by the household) or `null`, and a link has no
// `kind: null` or `title: null` (`storedLinksOf`).

import type { ItemNutrientRow } from '@/db/referenceRows'
import type {
  EffectsQuery,
  ItemNutrientFieldsFragment,
  ItemsByEffectQuery,
  NutrientEffectFieldsFragment,
  NutrientLimitFieldsFragment,
  NutrientsQuery,
} from '@/generated/graphql'
import {
  type EffectDirection,
  type EffectGroups,
  type EffectiveEffect,
  type EffectiveNutrient,
  type EffectiveNutrientEffect,
  type EffectiveReference,
  EVIDENCE_LEVELS,
  type EvidenceLevel,
  fromNamePairs,
  type Link,
  type LocalizedText,
  type NutrientLimit,
  type NutrientLimits,
  type ReferenceDescription,
  type ReferenceNames,
  type ReferenceOrigin,
  storedLinksOf,
} from '@/types'

export interface RetiredView {
  since: string
  reason: LocalizedText
  links: Link[]
}

export interface NutrientEffectView {
  ref: string
  origin: ReferenceOrigin
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  evidence: EvidenceLevel
  /** A household version hides this built-in link. */
  hidden: boolean
  /** The link, or a built-in end of it, is retired. */
  retired: boolean
  links: Link[]
  description: ReferenceDescription
  /** For a household version only: the built-in value. */
  builtIn: {
    rev: number
    direction: EffectDirection
    evidence: EvidenceLevel
    description: ReferenceDescription
    links: Link[]
  } | null
  builtInChangedSince: boolean
}

export interface NutrientView {
  ref: string
  origin: ReferenceOrigin
  names: ReferenceNames
  description: ReferenceDescription
  parentRef: string | null
  standardIds: { infoods: string[]; fdc: number[] }
  limits: NutrientLimits
  links: Link[]
  retired: RetiredView | null
  builtIn: {
    rev: number
    names: ReferenceNames
    description: ReferenceDescription
    limits: NutrientLimits
    links: Link[]
  } | null
  builtInChangedSince: boolean
  /** The links whose nutrient is this one: hidden and retired links too, each marked. */
  effects: NutrientEffectView[]
}

export interface EffectView {
  ref: string
  origin: ReferenceOrigin
  names: ReferenceNames
  description: ReferenceDescription
  /** The direction that is good for health; `null` when it has none. */
  goodDirection: EffectDirection | null
  links: Link[]
  retired: RetiredView | null
  builtIn: {
    rev: number
    names: ReferenceNames
    description: ReferenceDescription
    goodDirection: EffectDirection | null
    links: Link[]
  } | null
  builtInChangedSince: boolean
}

export interface ItemNutrientView {
  nutrientRef: string
  level: 'contains' | 'high' | 'declined'
  amount: number | null
  unit: string | null
  basis: string | null
  links: Link[]
}

/** A link that counts for an item, and the item's nutrients that reach it. */
export interface ItemEffectLinkView {
  linkRef: string
  origin: ReferenceOrigin
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  evidence: EvidenceLevel
  viaRefs: string[]
}

export interface ItemEffectMatchView {
  itemId: string
  strongestEvidence: EvidenceLevel
  matches: Array<{
    effectRef: string
    direction: EffectDirection
    lowers: ItemEffectLinkView[]
    raises: ItemEffectLinkView[]
  }>
}

export interface ItemsByEffectView {
  /** The items that go only the picked way. */
  main: ItemEffectMatchView[]
  /** The items that go both ways for a pick (design 10.11.2). */
  bothWays: ItemEffectMatchView[]
  /** `main` counted per strongest level, every level present. */
  mainCounts: Record<EvidenceLevel, number>
  hiddenCount: number
}

// ── Local: from the pure answer ──

function linkViewOf(link: EffectiveNutrientEffect): NutrientEffectView {
  return {
    ref: link.ref,
    origin: link.origin,
    nutrientRef: link.nutrientRef,
    effectRef: link.effectRef,
    direction: link.direction,
    evidence: link.evidence,
    hidden: link.hidden,
    retired: link.retired,
    links: storedLinksOf(link.links),
    description: link.description,
    builtIn: link.builtIn
      ? {
          rev: link.builtIn.rev,
          direction: link.builtIn.direction,
          evidence: link.builtIn.evidence,
          description: link.builtIn.description,
          links: storedLinksOf(link.builtIn.links),
        }
      : null,
    builtInChangedSince: link.builtInChangedSince,
  }
}

function retiredViewOf(
  retired: EffectiveNutrient['retired'],
): RetiredView | null {
  return retired
    ? {
        since: retired.since,
        reason: retired.reason,
        links: storedLinksOf(retired.links),
      }
    : null
}

function nutrientViewOf(
  row: EffectiveNutrient,
  links: readonly EffectiveNutrientEffect[],
): NutrientView {
  return {
    ref: row.ref,
    origin: row.origin,
    names: row.names,
    description: row.description,
    parentRef: row.parentRef,
    standardIds: {
      infoods: row.standardIds.infoods ?? [],
      fdc: row.standardIds.fdc ?? [],
    },
    limits: row.limits,
    links: storedLinksOf(row.links),
    retired: retiredViewOf(row.retired),
    builtIn: row.builtIn
      ? {
          rev: row.builtIn.rev,
          names: row.builtIn.names,
          description: row.builtIn.description,
          limits: row.builtIn.limits,
          links: storedLinksOf(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
    effects: links.filter((l) => l.nutrientRef === row.ref).map(linkViewOf),
  }
}

function effectViewOf(row: EffectiveEffect): EffectView {
  return {
    ref: row.ref,
    origin: row.origin,
    names: row.names,
    description: row.description,
    goodDirection: row.goodDirection,
    links: storedLinksOf(row.links),
    retired: retiredViewOf(row.retired),
    builtIn: row.builtIn
      ? {
          rev: row.builtIn.rev,
          names: row.builtIn.names,
          description: row.builtIn.description,
          goodDirection: row.builtIn.goodDirection ?? null,
          links: storedLinksOf(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
  }
}

export function nutrientViewsOf(reference: EffectiveReference): NutrientView[] {
  return reference.nutrients.map((row) =>
    nutrientViewOf(row, reference.nutrientEffects),
  )
}

export function effectViewsOf(reference: EffectiveReference): EffectView[] {
  return reference.effects.map(effectViewOf)
}

export function itemNutrientViewOfRow(row: ItemNutrientRow): ItemNutrientView {
  return {
    nutrientRef: row.nutrientRef,
    level: row.level,
    amount: row.amount ?? null,
    unit: row.unit ?? null,
    basis: row.basis ?? null,
    links: storedLinksOf(row.links),
  }
}

function countedViewOf(
  counted: EffectGroups<unknown>['main'][number]['matches'][number]['lowers'][number],
): ItemEffectLinkView {
  return {
    linkRef: counted.link.ref,
    origin: counted.link.origin,
    nutrientRef: counted.link.nutrientRef,
    effectRef: counted.link.effectRef,
    direction: counted.link.direction,
    evidence: counted.link.evidence,
    viaRefs: counted.via,
  }
}

/** The local groups (`effectGroupsOf` over `{ id, nutrients }` items). */
export function itemsByEffectOfGroups(
  groups: EffectGroups<{ id: string }>,
): ItemsByEffectView {
  const entry = (
    e: EffectGroups<{ id: string }>['main'][number],
  ): ItemEffectMatchView => ({
    itemId: e.item.id,
    strongestEvidence: e.strongest,
    matches: e.matches.map((m) => ({
      effectRef: m.pick.effectRef,
      direction: m.pick.direction,
      lowers: m.lowers.map(countedViewOf),
      raises: m.raises.map(countedViewOf),
    })),
  })
  return {
    main: groups.main.map(entry),
    bothWays: groups.bothWays.map(entry),
    mainCounts: { ...groups.mainCounts },
    hiddenCount: groups.hiddenCount,
  }
}

// ── Cloud: from the GraphQL answer ──

type WireText = { lang?: string | null; value: string }
type WireLink = { url: string; kind?: string | null; title?: string | null }

/** A `ReferenceText` list: no entry is no text; one entry with no `lang` is the household's text. */
export function descriptionOfWire(
  texts: readonly WireText[],
): ReferenceDescription {
  if (texts.length === 0) return null
  const plain = texts.find((t) => t.lang == null)
  if (plain) return plain.value
  return {
    en: texts.find((t) => t.lang === 'en')?.value ?? '',
    tw: texts.find((t) => t.lang === 'tw')?.value ?? '',
  }
}

function localizedOfWire(texts: readonly WireText[]): LocalizedText {
  return {
    en: texts.find((t) => t.lang === 'en')?.value ?? '',
    tw: texts.find((t) => t.lang === 'tw')?.value ?? '',
  }
}

const linksOfWire = (links: readonly WireLink[]): Link[] => storedLinksOf(links)

function limitOfWire(
  limit: NutrientLimitFieldsFragment | null | undefined,
): NutrientLimit | undefined {
  if (!limit) return undefined
  if (limit.type === 'text') {
    return {
      type: 'text',
      text: localizedOfWire(limit.text),
      ...(limit.source ? { source: limit.source } : {}),
      ...(limit.proposal ? { proposal: true as const } : {}),
    }
  }
  return {
    type: 'amount',
    unit: (limit.unit ?? 'g') as 'g' | 'mg' | 'µg',
    ...(limit.measure != null ? { measure: limit.measure } : {}),
    ...(limit.per100g != null ? { per100g: limit.per100g } : {}),
    ...(limit.per100mL != null ? { per100mL: limit.per100mL } : {}),
    ...(limit.per100kcal != null ? { per100kcal: limit.per100kcal } : {}),
    ...(limit.kcalRule === 'liquidOr' || limit.kcalRule === 'and'
      ? { kcalRule: limit.kcalRule }
      : {}),
    source: limit.source ?? '',
    ...(limit.proposal ? { proposal: true as const } : {}),
  }
}

function limitsOfWire(limits: {
  contains?: NutrientLimitFieldsFragment | null
  high?: NutrientLimitFieldsFragment | null
}): NutrientLimits {
  const contains = limitOfWire(limits.contains)
  const high = limitOfWire(limits.high)
  return {
    ...(contains ? { contains } : {}),
    ...(high ? { high } : {}),
  }
}

function retiredOfWire(
  retired:
    | { since: string; reason: readonly WireText[]; links: readonly WireLink[] }
    | null
    | undefined,
): RetiredView | null {
  return retired
    ? {
        since: retired.since,
        reason: localizedOfWire(retired.reason),
        links: linksOfWire(retired.links),
      }
    : null
}

export function linkViewOfWire(
  link: NutrientEffectFieldsFragment,
): NutrientEffectView {
  return {
    ref: link.ref,
    origin: link.origin,
    nutrientRef: link.nutrientRef,
    effectRef: link.effectRef,
    direction: link.direction,
    evidence: link.evidence,
    hidden: link.hidden,
    retired: link.retired,
    links: linksOfWire(link.links),
    description: descriptionOfWire(link.description),
    builtIn: link.builtIn
      ? {
          rev: link.builtIn.rev,
          direction: link.builtIn.direction,
          evidence: link.builtIn.evidence,
          description: descriptionOfWire(link.builtIn.description),
          links: linksOfWire(link.builtIn.links),
        }
      : null,
    builtInChangedSince: link.builtInChangedSince,
  }
}

export function nutrientViewOfWire(
  row: NutrientsQuery['nutrients'][number],
): NutrientView {
  return {
    ref: row.ref,
    origin: row.origin,
    names: fromNamePairs(row.names),
    description: descriptionOfWire(row.description),
    parentRef: row.parentRef ?? null,
    standardIds: {
      infoods: [...row.standardIds.infoods],
      fdc: [...row.standardIds.fdc],
    },
    limits: limitsOfWire(row.limits),
    links: linksOfWire(row.links),
    retired: retiredOfWire(row.retired),
    builtIn: row.builtIn
      ? {
          rev: row.builtIn.rev,
          names: fromNamePairs(row.builtIn.names),
          description: descriptionOfWire(row.builtIn.description),
          limits: limitsOfWire(row.builtIn.limits),
          links: linksOfWire(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
    effects: row.effects.map(linkViewOfWire),
  }
}

export function effectViewOfWire(
  row: EffectsQuery['effects'][number],
): EffectView {
  return {
    ref: row.ref,
    origin: row.origin,
    names: fromNamePairs(row.names),
    description: descriptionOfWire(row.description),
    goodDirection: row.goodDirection ?? null,
    links: linksOfWire(row.links),
    retired: retiredOfWire(row.retired),
    builtIn: row.builtIn
      ? {
          rev: row.builtIn.rev,
          names: fromNamePairs(row.builtIn.names),
          description: descriptionOfWire(row.builtIn.description),
          goodDirection: row.builtIn.goodDirection ?? null,
          links: linksOfWire(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
  }
}

export function itemNutrientViewOfWire(
  row: ItemNutrientFieldsFragment,
): ItemNutrientView {
  return {
    nutrientRef: row.nutrientRef,
    level: row.level,
    amount: row.amount ?? null,
    unit: row.unit ?? null,
    basis: row.basis ?? null,
    links: linksOfWire(row.links),
  }
}

type WireMatch = ItemsByEffectQuery['itemsByEffect']['main'][number]
type WireCounted = WireMatch['matches'][number]['lowers'][number]

function countedOfWire(c: WireCounted): ItemEffectLinkView {
  return {
    linkRef: c.link.ref,
    origin: c.link.origin,
    nutrientRef: c.link.nutrientRef,
    effectRef: c.link.effectRef,
    direction: c.link.direction,
    evidence: c.link.evidence,
    viaRefs: [...c.viaRefs],
  }
}

function matchOfWire(m: WireMatch): ItemEffectMatchView {
  return {
    itemId: m.item.id,
    strongestEvidence: m.strongestEvidence,
    matches: m.matches.map((p) => ({
      effectRef: p.effectRef,
      direction: p.direction,
      lowers: p.lowers.map(countedOfWire),
      raises: p.raises.map(countedOfWire),
    })),
  }
}

export function itemsByEffectOfWire(
  answer: ItemsByEffectQuery['itemsByEffect'],
): ItemsByEffectView {
  const mainCounts = Object.fromEntries(
    EVIDENCE_LEVELS.map((level) => [level, 0]),
  ) as Record<EvidenceLevel, number>
  for (const c of answer.mainCountsByLevel) mainCounts[c.level] = c.count
  return {
    main: answer.main.map(matchOfWire),
    bothWays: answer.bothWays.map(matchOfWire),
    mainCounts,
    hiddenCount: answer.hiddenCount,
  }
}
