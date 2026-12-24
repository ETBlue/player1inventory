import { useMemo } from 'react'
import { useItemsByEffect } from '@/hooks/useNutrients'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import {
  type EffectAxisPick,
  levelCountsOf,
  type MinEvidenceChoice,
  splitByEffect,
} from '@/lib/effectFilter'
import type {
  ItemEffectMatchView,
  ItemsByEffectView,
} from '@/lib/referenceView'
import type { EffectPick, EvidenceLevel } from '@/types'

/** How the effect filter placed one item: its match and its group. */
export interface ItemEffectEntry {
  match: ItemEffectMatchView
  group: 'main' | 'bothWays'
}

export interface EffectFilter {
  /** Picks are set AND no search is typed (a search ignores every filter). */
  active: boolean
  /** The answer is not there yet: the lists are empty until it is. */
  isLoading: boolean
  picks: readonly EffectAxisPick[]
  minEvidence: MinEvidenceChoice | undefined
  strongestLevel: EvidenceLevel | undefined
  /**
   * The last step of Branch B (`routes/CLAUDE.md`, *filter pipeline*): the
   * list the other axes left, split into the main list and the "Both ways"
   * list. Not active: every item is in `main`.
   */
  split: <T extends { id: string }>(
    items: readonly T[],
  ) => { main: T[]; bothWays: T[] }
  /** The shown main list per strongest level (the count line). */
  levelCounts: (
    items: readonly { id: string }[],
  ) => Record<EvidenceLevel, number>
  /** For `ItemCard`'s `effect` prop; `undefined` when not active. */
  entryOf: (itemId: string) => ItemEffectEntry | undefined
}

const EMPTY: ItemsByEffectView = {
  main: [],
  bothWays: [],
  mainCounts: { authorised: 0, review: 0, mixed: 0, household: 0 },
  hiddenCount: 0,
}

/**
 * The effect filter of an item list (catalog templates design 10.11, plan
 * PR N5). Reads the axis from the URL, asks `useItemsByEffect` (the server's
 * `itemsByEffect` in cloud, the same pure function on Dexie in local), and
 * joins the answer's item ids to the page's own list.
 */
export function useEffectFilter(): EffectFilter {
  const { search, effectPicks, minEvidence, strongestLevel } =
    useUrlSearchAndFilters()
  const active = effectPicks.length > 0 && !search.trim()
  const picks = useMemo<EffectPick[]>(
    () =>
      effectPicks.map((p) =>
        minEvidence === undefined ? { ...p } : { ...p, minEvidence },
      ),
    [effectPicks, minEvidence],
  )
  const { data, isLoading } = useItemsByEffect(active ? picks : undefined)
  const view = data ?? EMPTY
  const entries = useMemo(() => {
    const map = new Map<string, ItemEffectEntry>()
    for (const match of view.main)
      map.set(match.itemId, { match, group: 'main' })
    for (const match of view.bothWays) {
      map.set(match.itemId, { match, group: 'bothWays' })
    }
    return map
  }, [view])

  return {
    active,
    isLoading: active && isLoading,
    picks: effectPicks,
    minEvidence,
    strongestLevel,
    split: (items) =>
      active
        ? splitByEffect(items, view, strongestLevel)
        : { main: [...items], bothWays: [] },
    levelCounts: (items) => levelCountsOf(items, view),
    entryOf: (itemId) => (active ? entries.get(itemId) : undefined),
  }
}
