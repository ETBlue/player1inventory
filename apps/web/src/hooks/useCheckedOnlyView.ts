import { useCallback, useState } from 'react'

// The "Checked only" view of a list with ticks (design guide *Patterns ›
// List Toolbars*, *Checked only*). "Checked" means ticked on screen NOW,
// saved or not. The rows ticked when the view was turned on are kept, so a
// row the person unticks stays on screen until the view is turned off.

export interface CheckedOnlyView {
  /** The view is on. */
  on: boolean
  /** Turns the view on (keeping the rows ticked now) or off. */
  toggle: () => void
  /** Turns the view off ("Clear filter"). */
  off: () => void
  /** The view shows this id: always when off. */
  shows: (id: string) => boolean
  /** The rows the view shows: every row when off. */
  filter: <T extends { id: string }>(rows: readonly T[]) => T[]
}

/**
 * @param ticked the ids ticked on screen now (`useItemTickDraft().shown`)
 * @param isTicked the same, as a test (`useItemTickDraft().isTicked`)
 */
export function useCheckedOnlyView(
  ticked: readonly string[],
  isTicked: (id: string) => boolean,
): CheckedOnlyView {
  const [kept, setKept] = useState<ReadonlySet<string> | null>(null)
  const toggle = useCallback(
    () => setKept((current) => (current ? null : new Set(ticked))),
    [ticked],
  )
  const off = useCallback(() => setKept(null), [])
  const shows = useCallback(
    (id: string) => !kept || isTicked(id) || kept.has(id),
    [kept, isTicked],
  )
  const filter = useCallback(
    <T extends { id: string }>(rows: readonly T[]): T[] =>
      kept
        ? rows.filter((row) => isTicked(row.id) || kept.has(row.id))
        : [...rows],
    [kept, isTicked],
  )
  return { on: kept !== null, toggle, off, shows, filter }
}
