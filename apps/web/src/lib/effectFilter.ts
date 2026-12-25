// The effect filter of the item lists (catalog templates design 2026-12-10,
// sections 10.11 to 10.11.3; plan PR N5). What people see and why: the
// design guide `patterns/nutrients-and-effects.mdx`, *The effect filter*.
//
// The sorting itself is `effectGroupsOf` from `@p1i/types`, run by the
// server (`itemsByEffect`) or by `localItemsByEffect`. This file only:
// - reads and writes the URL params of the Effects axis;
// - keeps the items of the answer in the list a page already filtered by the
//   other axes ("the other axes filter first", design 10.11.1), in the
//   list's own order: one list, no "Both ways" section (owner review of
//   PR #707, round 2);
// - builds the badges of a card;
// - gives each effect and direction its tone (healthy, unhealthy, neutral)
//   and counts the items of each Effects choice.
import type {
  EffectView,
  ItemEffectLinkView,
  ItemNutrientView,
  ItemsByEffectView,
  NutrientView,
} from '@/lib/referenceView'
import {
  type EffectDirection,
  type EvidenceLevel,
  evidenceAtLeast,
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

/**
 * The items of a list that the other axes already filtered which match the
 * picks, in the list's own order. An item with links in both directions
 * matches too: it stays in the same list and shows both badges (owner
 * review of PR #707, round 2). An item with no link to the picks is hidden.
 */
export function filterByEffect<T extends { id: string }>(
  items: readonly T[],
  view: ItemsByEffectView,
): T[] {
  const ids = new Set([
    ...view.main.map((m) => m.itemId),
    ...view.bothWays.map((m) => m.itemId),
  ])
  return items.filter((item) => ids.has(item.id))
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
}

/**
 * The badges of one card. A main item gets one badge per pick it matched,
 * in the picked direction. An item with links in both directions gets both
 * directions of each pick it matched, the picked one first. Each badge has
 * the colour of its own direction's tone, like the Effects menu.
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
      })
    }
  }
  return badges
}

/**
 * The colour group of an effect and direction (owner review of PR #707):
 * `healthy` when the direction is the effect's good direction, `unhealthy`
 * when it is the other one, `neutral` when the effect has no good direction.
 * The Effects menu groups its choices by tone, and the card badge has the
 * same colour.
 */
export type EffectTone = 'healthy' | 'unhealthy' | 'neutral'

/** The menu's group order. */
export const EFFECT_TONES: readonly EffectTone[] = [
  'healthy',
  'unhealthy',
  'neutral',
]

/**
 * The good direction of an effect, or `undefined` when it has none: the
 * household's value, else the built-in one (`EffectView.goodDirection`).
 */
export function goodDirectionOf(
  effect: Pick<EffectView, 'goodDirection'>,
): EffectDirection | undefined {
  return effect.goodDirection ?? undefined
}

export function toneOf(
  direction: EffectDirection,
  good: EffectDirection | undefined,
): EffectTone {
  if (good === undefined) return 'neutral'
  return direction === good ? 'healthy' : 'unhealthy'
}

/** One choice of the Effects axis menu, with its shown effect name. */
export interface EffectChoice extends EffectAxisPick {
  /** The effect's display name (from `nameOf`), already in the app language. */
  label: string
  tone: EffectTone
}

/**
 * The choices of the Effects axis menu: each effect and direction that at
 * least one link reaches, so the menu never offers a choice that can show
 * nothing in any household. A hidden or retired link and a retired effect do
 * not count. Sorted by tone (healthy, unhealthy, neutral), then by shown
 * name, "lowers" before "raises".
 */
export function effectChoicesOf<
  E extends Pick<EffectView, 'ref' | 'retired' | 'goodDirection'>,
>(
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
      choices.push({
        effectRef: effect.ref,
        direction,
        label: nameOf(effect),
        tone: toneOf(direction, goodDirectionOf(effect)),
      })
    }
  }
  return choices.sort(
    (a, b) =>
      EFFECT_TONES.indexOf(a.tone) - EFFECT_TONES.indexOf(b.tone) ||
      a.label.localeCompare(b.label) ||
      a.effectRef.localeCompare(b.effectRef) ||
      DIRECTIONS.indexOf(a.direction) - DIRECTIONS.indexOf(b.direction),
  )
}

/**
 * How many of `items` each Effects choice would show (main list and Both
 * ways together), keyed `<effect ref>:<direction>`. The Effects menu shows
 * it like the other filters' counts (owner review of PR #707).
 *
 * It uses data the page already reads: every item's nutrients
 * (`useAllItemNutrients`, one request) and the nutrient links
 * (`useNutrients`). No request per choice. The rules are those of
 * `effectsOfItem` (`@p1i/types`): a nutrient also counts the links of its
 * parents, `declined` counts nothing, a hidden or retired link counts
 * nothing, and `minEvidence` drops weaker links.
 */
export function effectChoiceCounts(
  items: readonly { id: string }[],
  nutrientsByItem: ReadonlyMap<string, readonly ItemNutrientView[]>,
  nutrients: readonly Pick<NutrientView, 'ref' | 'parentRef' | 'effects'>[],
  minEvidence?: EvidenceLevel,
): Map<string, number> {
  const parentOf = new Map<string, string | null>()
  const pairsOf = new Map<string, string[]>()
  for (const nutrient of nutrients) {
    parentOf.set(nutrient.ref, nutrient.parentRef)
    for (const link of nutrient.effects) {
      if (link.hidden || link.retired) continue
      if (
        minEvidence !== undefined &&
        !evidenceAtLeast(link.evidence, minEvidence)
      ) {
        continue
      }
      const list = pairsOf.get(link.nutrientRef) ?? []
      list.push(`${link.effectRef}:${link.direction}`)
      pairsOf.set(link.nutrientRef, list)
    }
  }
  const counts = new Map<string, number>()
  for (const item of items) {
    const pairs = new Set<string>()
    for (const row of nutrientsByItem.get(item.id) ?? []) {
      if (row.level === 'declined') continue
      const seen = new Set<string>()
      let ref: string | null | undefined = row.nutrientRef
      while (ref && !seen.has(ref)) {
        seen.add(ref)
        for (const pair of pairsOf.get(ref) ?? []) pairs.add(pair)
        ref = parentOf.get(ref)
      }
    }
    for (const pair of pairs) counts.set(pair, (counts.get(pair) ?? 0) + 1)
  }
  return counts
}
