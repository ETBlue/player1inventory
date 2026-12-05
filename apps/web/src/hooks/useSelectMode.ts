import { useCallback, useMemo, useState } from 'react'

/**
 * Select mode of an item list (bulk edit items, design
 * docs/features/items/2026-12-05-bulk-edit-items-design.md, B5 to B7).
 *
 * Page state, not URL state: leaving the page ends it.
 *
 * `existingIds`: every item the list could pick (the items stocked at the
 * active location), NOT only the shown ones. A pick hidden by a later filter
 * or search stays picked (owner answer O3). A picked item that is deleted
 * (another tab, a live update) leaves the picks: `pickedIds` holds only ids
 * that still exist.
 */
export function useSelectMode(existingIds: readonly string[] | undefined) {
  const [active, setActive] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())

  const existing = useMemo(
    () => (existingIds ? new Set(existingIds) : undefined),
    [existingIds],
  )
  const pickedIds = useMemo(
    () => [...picked].filter((id) => !existing || existing.has(id)),
    [picked, existing],
  )

  const start = useCallback(() => {
    setPicked(new Set())
    setActive(true)
  }, [])
  // Cancel, and the end after a save (B19): Select mode ends, the picks go.
  const end = useCallback(() => {
    setActive(false)
    setPicked(new Set())
  }, [])
  const toggle = useCallback((id: string) => {
    setPicked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
  // B6: adds every shown row; picks that are not shown stay.
  const selectAllShown = useCallback((shownIds: readonly string[]) => {
    setPicked((current) => new Set([...current, ...shownIds]))
  }, [])
  // The select-all checkbox when checked: removes every shown row; picks
  // that are not shown stay (select-all checkbox design, section 2).
  const deselectShown = useCallback((shownIds: readonly string[]) => {
    setPicked((current) => {
      const shown = new Set(shownIds)
      return new Set([...current].filter((id) => !shown.has(id)))
    })
  }, [])
  const isPicked = useCallback(
    (id: string) => picked.has(id) && (!existing || existing.has(id)),
    [picked, existing],
  )

  return {
    active,
    pickedIds,
    start,
    end,
    toggle,
    selectAllShown,
    deselectShown,
    isPicked,
  }
}

/**
 * The state of the select-all checkbox (design
 * docs/features/items/2026-12-05-bulk-select-all-checkbox-design.md,
 * section 2): `true` when every shown id is picked, `false` when none is (or
 * nothing is shown), `'indeterminate'` when some are. A pick that is not
 * shown does not count.
 */
export function selectAllState(
  shownIds: readonly string[],
  isPicked: (id: string) => boolean,
): boolean | 'indeterminate' {
  if (shownIds.length === 0) return false
  const picked = shownIds.filter(isPicked).length
  if (picked === 0) return false
  return picked === shownIds.length ? true : 'indeterminate'
}
