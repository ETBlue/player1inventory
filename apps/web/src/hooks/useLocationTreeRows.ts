import { useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  type LocationFolds,
  type LocationTreeRowView,
  locationTreeRows,
} from '@/lib/locationTreeRows'
import type { LocationTreeRow } from '@/types'

/**
 * The `localStorage` key of the fold states of the location tree
 * (sub-locations design 4.2: "Other open or folded states are remembered on
 * the device"). One set for the switchers and Settings › Locations, so a
 * branch opened in one place is open in the others. A view preference, not
 * household data: never in a backup.
 */
export const LOCATION_FOLDS_KEY = 'location-tree-folds'

/** Fired on `window` after a write, so every mounted tree reads it again. */
const FOLDS_EVENT = 'p1i:location-tree-folds'

const EMPTY: LocationFolds = {}
let cachedText: string | null = null
let cachedFolds: LocationFolds = EMPTY

function readFolds(): LocationFolds {
  let text: string | null = null
  try {
    text = localStorage.getItem(LOCATION_FOLDS_KEY)
  } catch {
    return EMPTY
  }
  if (text === cachedText) return cachedFolds
  cachedText = text
  try {
    const parsed: unknown = text ? JSON.parse(text) : {}
    cachedFolds =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? Object.fromEntries(
            Object.entries(parsed).filter(
              (entry): entry is [string, boolean] =>
                typeof entry[1] === 'boolean',
            ),
          )
        : EMPTY
  } catch {
    cachedFolds = EMPTY
  }
  return cachedFolds
}

function subscribe(onChange: () => void) {
  window.addEventListener(FOLDS_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(FOLDS_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function writeFold(id: string, open: boolean) {
  const next = { ...readFolds(), [id]: open }
  try {
    localStorage.setItem(LOCATION_FOLDS_KEY, JSON.stringify(next))
  } catch {
    // A full or blocked storage: the fold still changes for this page view
    // through the event below, it is only not remembered.
  }
  window.dispatchEvent(new Event(FOLDS_EVENT))
}

/**
 * The location tree of a list, as the location switchers and Settings ›
 * Locations show it (sub-locations plan tasks W1a.5 and W1a.6).
 *
 * - `sortedRows`: the list, already sorted by the person's **Sort by**; the
 *   sort then applies among the children of each parent.
 * - `activeId`: the row whose branch opens by default (the active location,
 *   or the location of the page).
 *
 * Answers `visible` (the rows a folded parent does not hide), `all` (every
 * row, for a search), and `toggle(id)`, which opens or folds a row and
 * remembers it in `localStorage` on this device.
 */
export function useLocationTreeRows<Row extends LocationTreeRow>(
  sortedRows: readonly Row[],
  activeId: string | null | undefined,
): {
  visible: LocationTreeRowView<Row>[]
  all: LocationTreeRowView<Row>[]
  toggle: (id: string) => void
} {
  const folds = useSyncExternalStore(subscribe, readFolds, () => EMPTY)
  const { all, visible } = useMemo(
    () => locationTreeRows(sortedRows, folds, activeId),
    [sortedRows, folds, activeId],
  )
  const toggle = useCallback(
    (id: string) => {
      const view = all.find((v) => v.row.id === id)
      if (view) writeFold(id, !view.open)
    },
    [all],
  )
  return { visible, all, toggle }
}
