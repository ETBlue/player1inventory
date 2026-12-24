// The effect filter of the item lists (catalog templates design 2026-12-10,
// sections 10.11 to 10.11.3; plan PR N5). What people see and why: the
// design guide `patterns/nutrients-and-effects.mdx`, *The effect filter*.
//
// The sorting itself is `effectGroupsOf` from `@p1i/types`, run by the
// server (`itemsByEffect`) or by `localItemsByEffect`. This file only:
// - reads and writes the URL params of the Effects axis;
// - joins the answer's item ids to the list a page already filtered by the
//   other axes ("the other axes filter first", design 10.11.1);
// - counts the shown main list per strongest level (design 10.11.3);
// - builds the badges and the "Lowers: … Raises: …" line of a card.
import type {
  EffectView,
  ItemEffectLinkView,
  ItemsByEffectView,
  NutrientView,
} from '@/lib/referenceView'
import {
  type EffectDirection,
  EVIDENCE_LEVELS,
  type EvidenceLevel,
  evidenceRank,
  type ReferenceOrigin,
} from '@/types'

/** One choice of the Effects axis, as the URL holds it. */
export interface EffectAxisPick {
  effectRef: string
  direction: EffectDirection
}

/** The `minEvidence` choices of the axis menu (design 10.11.3). Absent: every level. */
export const MIN_EVIDENCE_CHOICES = ['review', 'authorised'] as const
export type MinEvidenceChoice = (typeof MIN_EVIDENCE_CHOICES)[number]

const DIRECTIONS: readonly EffectDirection[] = ['lowers', 'raises']

/**
 * `f_effects`: a comma list of `<effect ref>:<direction>`, for example
 * `b:inflammation:lowers`. A ref holds one colon (`b:` or `h:`), so the
 * direction is after the LAST colon. A broken part is dropped; a repeated
 * one counts once.
 */
export function parseEffectPicks(value: string | null): EffectAxisPick[] {
  const picks: EffectAxisPick[] = []
  for (const part of (value ?? '').split(',')) {
    const at = part.lastIndexOf(':')
    if (at <= 0) continue
    const effectRef = part.slice(0, at)
    const direction = part.slice(at + 1) as EffectDirection
    if (!DIRECTIONS.includes(direction) || !/^[bh]:.+/.test(effectRef)) continue
    if (picks.some((p) => samePick(p, { effectRef, direction }))) continue
    picks.push({ effectRef, direction })
  }
  return picks
}

export function effectPicksParam(picks: readonly EffectAxisPick[]): string {
  return picks.map((p) => `${p.effectRef}:${p.direction}`).join(',')
}

export function samePick(a: EffectAxisPick, b: EffectAxisPick): boolean {
  return a.effectRef === b.effectRef && a.direction === b.direction
}

/** `f_evidence`: `review` or `authorised`. Anything else reads as every level. */
export function parseMinEvidence(
  value: string | null,
): MinEvidenceChoice | undefined {
  return (MIN_EVIDENCE_CHOICES as readonly string[]).includes(value ?? '')
    ? (value as MinEvidenceChoice)
    : undefined
}

/** `f_strongest`: one evidence level, the per-level button of the count line. */
export function parseStrongest(
  value: string | null,
): EvidenceLevel | undefined {
  return (EVIDENCE_LEVELS as readonly string[]).includes(value ?? '')
    ? (value as EvidenceLevel)
    : undefined
}

/**
 * Splits a list that the other axes already filtered into the main list and
 * the "Both ways" list, in the list's own order. An item in neither group
 * is hidden. `strongest` narrows the MAIN list only: the "Both ways" list
 * is never filtered away without a trace (design 10.11.2).
 */
export function splitByEffect<T extends { id: string }>(
  items: readonly T[],
  view: ItemsByEffectView,
  strongest?: EvidenceLevel,
): { main: T[]; bothWays: T[] } {
  const mainLevel = new Map(
    view.main.map((m) => [m.itemId, m.strongestEvidence] as const),
  )
  const bothIds = new Set(view.bothWays.map((m) => m.itemId))
  const main: T[] = []
  const bothWays: T[] = []
  for (const item of items) {
    const level = mainLevel.get(item.id)
    if (level !== undefined) {
      if (strongest === undefined || level === strongest) main.push(item)
    } else if (bothIds.has(item.id)) {
      bothWays.push(item)
    }
  }
  return { main, bothWays }
}

/**
 * The main list counted per strongest level, over the items the other axes
 * left (design 10.11.3), every level present. Not narrowed by `strongest`:
 * the buttons must still show the other levels.
 */
export function levelCountsOf(
  items: readonly { id: string }[],
  view: ItemsByEffectView,
): Record<EvidenceLevel, number> {
  const counts = Object.fromEntries(
    EVIDENCE_LEVELS.map((level) => [level, 0]),
  ) as Record<EvidenceLevel, number>
  const mainLevel = new Map(
    view.main.map((m) => [m.itemId, m.strongestEvidence] as const),
  )
  for (const item of items) {
    const level = mainLevel.get(item.id)
    if (level !== undefined) counts[level] += 1
  }
  return counts
}

/** The strongest level of some links; `undefined` for none. */
export function strongestOf(
  links: readonly ItemEffectLinkView[],
): EvidenceLevel | undefined {
  let best: EvidenceLevel | undefined
  for (const link of links) {
    if (
      best === undefined ||
      evidenceRank(link.evidence) < evidenceRank(best)
    ) {
      best = link.evidence
    }
  }
  return best
}

/** One nutrient behind a badge or in the "Lowers: … Raises: …" line. */
export interface NutrientSide {
  nutrientRef: string
  /** The strongest level of this nutrient's counted links. */
  evidence: EvidenceLevel
  /** Not built in: a household version or the household's own link. */
  origin: ReferenceOrigin
  /** The counted links, for the sources in the popover. */
  linkRefs: string[]
}

/**
 * The nutrients of one direction, one entry per nutrient, strongest first
 * (then by ref, so the order never jumps). The nutrient is the LINK's
 * nutrient (a group like "Omega-3" when the link sits on the group).
 */
export function nutrientSidesOf(
  links: readonly ItemEffectLinkView[],
): NutrientSide[] {
  const byRef = new Map<string, NutrientSide>()
  for (const link of links) {
    const side = byRef.get(link.nutrientRef)
    if (!side) {
      byRef.set(link.nutrientRef, {
        nutrientRef: link.nutrientRef,
        evidence: link.evidence,
        origin: link.origin,
        linkRefs: [link.linkRef],
      })
      continue
    }
    if (evidenceRank(link.evidence) < evidenceRank(side.evidence)) {
      side.evidence = link.evidence
    }
    if (link.origin !== 'builtIn') side.origin = link.origin
    if (!side.linkRefs.includes(link.linkRef)) side.linkRefs.push(link.linkRef)
  }
  return [...byRef.values()].sort(
    (a, b) =>
      evidenceRank(a.evidence) - evidenceRank(b.evidence) ||
      a.nutrientRef.localeCompare(b.nutrientRef),
  )
}

/** One badge on a card: an effect, a direction and its strongest level. */
export interface EffectBadge {
  effectRef: string
  direction: EffectDirection
  evidence: EvidenceLevel
  sides: NutrientSide[]
  /** The direction against the person's pick, on a "Both ways" card. */
  against: boolean
}

/**
 * The badges of one card. A main item gets one badge per pick it matched,
 * in the picked direction. A "Both ways" item gets both directions of each
 * pick it matched, the picked one first; the other one is `against`.
 */
export function effectBadgesOf(
  match: ItemsByEffectView['main'][number],
  group: 'main' | 'bothWays',
): EffectBadge[] {
  const badges: EffectBadge[] = []
  for (const m of match.matches) {
    const directions =
      group === 'main'
        ? [m.direction]
        : [m.direction, m.direction === 'lowers' ? 'raises' : 'lowers']
    for (const direction of directions as EffectDirection[]) {
      const links = m[direction]
      const evidence = strongestOf(links)
      if (evidence === undefined) continue
      if (
        badges.some(
          (b) => b.effectRef === m.effectRef && b.direction === direction,
        )
      ) {
        continue
      }
      badges.push({
        effectRef: m.effectRef,
        direction,
        evidence,
        sides: nutrientSidesOf(links),
        against: direction !== m.direction,
      })
    }
  }
  return badges
}

/**
 * `Intl.ListFormat` for the app language. `lib` is ES2020, which has no
 * types for it, and an old browser may lack it: then a plain separator.
 */
export function formatList(
  parts: readonly string[],
  language: string,
  type: 'conjunction' | 'disjunction' = 'conjunction',
  fallbackSeparator = ', ',
): string {
  const ListFormat = (
    Intl as unknown as {
      ListFormat?: new (
        locale: string,
        options: { type: string; style: string },
      ) => { format: (list: readonly string[]) => string }
    }
  ).ListFormat
  if (!ListFormat) return parts.join(fallbackSeparator)
  const locale = language === 'tw' ? 'zh-Hant-TW' : 'en'
  return new ListFormat(locale, { type, style: 'long' }).format(parts)
}

/**
 * An effect name inside an EN sentence: "Inflammatory markers" becomes
 * "inflammatory markers", but a name that starts with two capitals ("IL-6
 * levels") keeps its case. TW has no case.
 */
export function nameInSentence(name: string, language: string): string {
  if (language !== 'en' || name.length < 2) return name
  const [first = '', second = ''] = [name.charAt(0), name.charAt(1)]
  if (second !== second.toLowerCase()) return name
  return first.toLowerCase() + name.slice(1)
}

/** One choice of the Effects axis menu, with its shown effect name. */
export interface EffectChoice extends EffectAxisPick {
  /** The effect's display name (from `nameOf`), already in the app language. */
  label: string
}

/**
 * The choices of the Effects axis menu: each effect and direction that at
 * least one link reaches, so the menu never offers a choice that can show
 * nothing in any household. A hidden or retired link and a retired effect do
 * not count. Sorted by shown name, "lowers" before "raises".
 */
export function effectChoicesOf<E extends Pick<EffectView, 'ref' | 'retired'>>(
  nutrients: readonly Pick<NutrientView, 'effects'>[],
  effects: readonly E[],
  nameOf: (effect: E) => string,
): EffectChoice[] {
  const reached = new Set<string>()
  for (const nutrient of nutrients) {
    for (const link of nutrient.effects) {
      if (link.hidden || link.retired) continue
      reached.add(`${link.effectRef}:${link.direction}`)
    }
  }
  const choices: EffectChoice[] = []
  for (const effect of effects) {
    if (effect.retired) continue
    for (const direction of DIRECTIONS) {
      if (!reached.has(`${effect.ref}:${direction}`)) continue
      choices.push({ effectRef: effect.ref, direction, label: nameOf(effect) })
    }
  }
  return choices.sort(
    (a, b) =>
      a.label.localeCompare(b.label) ||
      a.effectRef.localeCompare(b.effectRef) ||
      DIRECTIONS.indexOf(a.direction) - DIRECTIONS.indexOf(b.direction),
  )
}
