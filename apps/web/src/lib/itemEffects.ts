// The derived effects of one item, for the Nutrients section of the item Info tab (catalog
// templates design 2026-12-10, section 10.10; plan PR N3b). One line per
// effect and direction, for example "Blood lipids ↓ (Dietary fibre)". The
// rule is `effectsOfItem` from `@p1i/types`, the same one the effect filter
// and the server run; this file only turns its answer into lines.
import {
  type EffectDirection,
  type EffectiveReference,
  type EvidenceLevel,
  effectsOfItem,
  evidenceRank,
  type ItemNutrientInput,
  type Link,
} from '@/types'
import type { NutrientEffectView, NutrientView } from './referenceView'

export interface DerivedEffectLine {
  effectRef: string
  direction: EffectDirection
  /** The strongest evidence of the counted links. */
  evidence: EvidenceLevel
  /** The item's nutrients that reach the effect, in the item's order. */
  viaRefs: string[]
  /** The sources of every counted link, each URL once. */
  sources: Link[]
}

/**
 * The reference `effectsOfItem` reads, from the merged views. It reads only
 * the nutrients' `ref` and `parentRef` and the links' ends, direction,
 * evidence, `hidden` and `retired`; the views carry all of them.
 */
function referenceOfViews(
  nutrients: readonly NutrientView[],
): EffectiveReference {
  return {
    nutrients: nutrients.map((n) => ({ ref: n.ref, parentRef: n.parentRef })),
    effects: [],
    nutrientEffects: nutrients.flatMap((n) => n.effects),
  } as unknown as EffectiveReference
}

/** The lines, lowering ones first, then by effect ref. `declined` rows never count. */
export function derivedEffectLines(
  itemNutrients: readonly ItemNutrientInput[],
  nutrients: readonly NutrientView[],
): DerivedEffectLine[] {
  const byEffect = effectsOfItem(itemNutrients, referenceOfViews(nutrients))
  const lines: DerivedEffectLine[] = []
  for (const [effectRef, effect] of Object.entries(byEffect)) {
    for (const direction of ['lowers', 'raises'] as const) {
      const counted = effect[direction]
      if (counted.length === 0) continue
      const viaRefs: string[] = []
      const sources: Link[] = []
      let evidence: EvidenceLevel = 'household'
      for (const { link, via } of counted) {
        if (evidenceRank(link.evidence) < evidenceRank(evidence)) {
          evidence = link.evidence
        }
        for (const ref of via) if (!viaRefs.includes(ref)) viaRefs.push(ref)
        for (const source of (link as unknown as NutrientEffectView).links) {
          if (!sources.some((s) => s.url === source.url)) sources.push(source)
        }
      }
      lines.push({ effectRef, direction, evidence, viaRefs, sources })
    }
  }
  return lines.sort(
    (a, b) =>
      (a.direction === b.direction ? 0 : a.direction === 'lowers' ? -1 : 1) ||
      a.effectRef.localeCompare(b.effectRef),
  )
}
