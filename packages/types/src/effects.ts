// The derived effects of an item and the effect filter's three groups
// (catalog templates design 2026-12-10, sections 10.11.1 and 10.11.2). Used by
// the web lists and by the server's `itemsByEffect` and the MCP.
//
// An item's effects are never stored. They come from the item's nutrients and
// the nutrients' effect links, as `effectiveReference` answers them (so the
// household versions are already applied).
import type {
  EffectiveNutrientEffect,
  EffectiveReference,
} from './reference/effective'
import type { EffectDirection, EvidenceLevel } from './reference/types'
import { EVIDENCE_LEVELS, evidenceAtLeast, evidenceRank } from './reference/types'

/** One `ItemNutrient` row, as the filter reads it. */
export interface ItemNutrientInput {
  /** `b:<key>` or `h:<id>`. */
  nutrientRef: string
  level: 'contains' | 'high' | 'declined'
}

/** A nutrient → effect link that counts for an item. */
export interface CountedLink {
  link: EffectiveNutrientEffect
  /** The item's nutrients that reach this link (the nutrient itself or a child of it). */
  via: string[]
}

export interface ItemEffect {
  lowers: CountedLink[]
  raises: CountedLink[]
}

export interface EffectsOfItemOptions {
  /** Count only links at this level or stronger, in BOTH directions. Default: every level. */
  minEvidence?: EvidenceLevel
}

/**
 * The effects of one item, by effect ref: the links that lower it and the
 * links that raise it. An effect with no counted link is not in the answer.
 *
 * A link counts when ALL of these hold (design 10.11):
 * 1. the item has the link's nutrient, OR a child of it (the group rule goes
 *    DOWN only), at level `contains` or `high`, never `declined`;
 * 2. the link is not hidden by a household version and is not retired;
 * 3. its evidence is at least `minEvidence`.
 */
export function effectsOfItem(
  itemNutrients: readonly ItemNutrientInput[],
  reference: EffectiveReference,
  options: EffectsOfItemOptions = {},
): Record<string, ItemEffect> {
  const parentOf = new Map<string, string | null>()
  for (const n of reference.nutrients) parentOf.set(n.ref, n.parentRef)

  // Each nutrient the item has, and every ancestor of it: the item counts
  // the links on all of them. `reached` maps a nutrient ref to the item's own
  // nutrients that reach it.
  const reached = new Map<string, string[]>()
  for (const row of itemNutrients) {
    if (row.level === 'declined') continue
    const seen = new Set<string>()
    let ref: string | null | undefined = row.nutrientRef
    while (ref && !seen.has(ref)) {
      seen.add(ref)
      const via = reached.get(ref) ?? []
      if (!via.includes(row.nutrientRef)) via.push(row.nutrientRef)
      reached.set(ref, via)
      ref = parentOf.get(ref)
    }
  }

  const answer: Record<string, ItemEffect> = {}
  for (const link of reference.nutrientEffects) {
    if (link.hidden || link.retired) continue
    if (
      options.minEvidence !== undefined &&
      !evidenceAtLeast(link.evidence, options.minEvidence)
    ) {
      continue
    }
    const via = reached.get(link.nutrientRef)
    if (!via) continue
    const effect = answer[link.effectRef] ?? { lowers: [], raises: [] }
    effect[link.direction].push({ link, via: [...via] })
    answer[link.effectRef] = effect
  }
  return answer
}

/** One choice of the Effects axis: an effect and a direction (design 10.11). */
export interface EffectPick {
  effectRef: string
  direction: EffectDirection
  /** Default: every level (owner answer Q21). */
  minEvidence?: EvidenceLevel
}

/** How one pick sorted one item. */
export interface PickMatch {
  pick: EffectPick
  group: 'main' | 'bothWays'
  lowers: CountedLink[]
  raises: CountedLink[]
}

export interface EffectGroupEntry<T> {
  item: T
  /** The picks that placed the item in its group (main picks for a main item). */
  matches: PickMatch[]
  /** The strongest level among the links in the picked direction of those picks. */
  strongest: EvidenceLevel
}

export interface EffectGroups<T> {
  main: EffectGroupEntry<T>[]
  bothWays: EffectGroupEntry<T>[]
  hiddenCount: number
  /** The main list counted per strongest level (design 10.11.3). */
  mainCounts: Record<EvidenceLevel, number>
}

const other = (d: EffectDirection): EffectDirection =>
  d === 'lowers' ? 'raises' : 'lowers'

function strongestOf(matches: PickMatch[]): EvidenceLevel {
  let best: EvidenceLevel = 'household'
  for (const m of matches) {
    for (const counted of m[m.pick.direction]) {
      if (evidenceRank(counted.link.evidence) < evidenceRank(best)) {
        best = counted.link.evidence
      }
    }
  }
  return best
}

/**
 * Sorts items into the effect filter's three groups (design 10.11.1).
 *
 * Per pick "E ↓" (and the same, mirrored, for "E ↑"):
 *
 * | Lowering links | Raising links | Group |
 * |---|---|---|
 * | some | none | main |
 * | some | some | "Both ways" |
 * | none | any | hidden |
 *
 * Several picks are OR: main when main for at least one pick; else "Both
 * ways" when "Both ways" for at least one; else hidden. An item is listed at
 * most once. Items keep their input order. The app never weighs the two sides
 * against each other.
 */
export function effectGroupsOf<T extends { nutrients: readonly ItemNutrientInput[] }>(
  items: readonly T[],
  picks: readonly EffectPick[],
  reference: EffectiveReference,
): EffectGroups<T> {
  const main: EffectGroupEntry<T>[] = []
  const bothWays: EffectGroupEntry<T>[] = []
  let hiddenCount = 0

  for (const item of items) {
    const mainMatches: PickMatch[] = []
    const bothMatches: PickMatch[] = []
    for (const pick of picks) {
      const effects = effectsOfItem(
        item.nutrients,
        reference,
        pick.minEvidence === undefined ? {} : { minEvidence: pick.minEvidence },
      )
      const effect = effects[pick.effectRef]
      if (!effect) continue
      const matching = effect[pick.direction]
      const opposite = effect[other(pick.direction)]
      if (matching.length === 0) continue
      const group = opposite.length === 0 ? 'main' : 'bothWays'
      const match: PickMatch = {
        pick,
        group,
        lowers: effect.lowers,
        raises: effect.raises,
      }
      if (group === 'main') mainMatches.push(match)
      else bothMatches.push(match)
    }

    if (mainMatches.length > 0) {
      main.push({ item, matches: mainMatches, strongest: strongestOf(mainMatches) })
    } else if (bothMatches.length > 0) {
      bothWays.push({
        item,
        matches: bothMatches,
        strongest: strongestOf(bothMatches),
      })
    } else {
      hiddenCount += 1
    }
  }

  const mainCounts = Object.fromEntries(
    EVIDENCE_LEVELS.map((level) => [level, 0]),
  ) as Record<EvidenceLevel, number>
  for (const entry of main) mainCounts[entry.strongest] += 1

  return { main, bothWays, hiddenCount, mainCounts }
}
