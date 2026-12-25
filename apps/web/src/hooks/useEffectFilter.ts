import { useMemo } from 'react'
import { useItemsByEffect } from '@/hooks/useNutrients'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import {
  type EffectAxisPick,
  filterByEffect,
  type MinEvidenceChoice,
} from '@/lib/effectFilter'
import type {
  ItemEffectMatchView,
  ItemsByEffectView,
} from '@/lib/referenceView'
import type { EffectPick } from '@/types'

/**
 * How the effect filter matched one item. `group` is `bothWays` when the
 * item has links in both directions: its card then shows both badges.
 */
export interface ItemEffectEntry {
  match: ItemEffectMatchView
  group: 'main' | 'bothWays'
}

export interface EffectFilter {
  /** Picks are set AND no search is typed (a search ignores every filter). */
  active: boolean
  /** The answer is not there yet: the list is empty until it is. */
  isLoading: boolean
  picks: readonly EffectAxisPick[]
  minEvidence: MinEvidenceChoice | undefined
  /**
   * The last step of Branch B (`routes/CLAUDE.md`, *filter pipeline*): the
   * items of the list the other axes left that match the picks, in the
   * list's own order. ONE list: an item with links in both directions stays
   * in it (owner review of PR #707, round 2). Not active: every item.
   */
  filter: <T extends { id: string }>(items: readonly T[]) => T[]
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
  const { search, effectPicks, minEvidence } = useUrlSearchAndFilters()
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
    filter: (items) => (active ? filterByEffect(items, view) : [...items]),
    entryOf: (itemId) => (active ? entries.get(itemId) : undefined),
  }
}
