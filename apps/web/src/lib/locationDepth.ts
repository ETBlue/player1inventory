// The local household's depth setting (sub-locations design 2.2 and 2.3,
// owner answer Q43; plan decision P3): how many levels may sit under a top
// location, 1 to 8, default 4. Cloud keeps it on the household
// (`Household.maxLocationDepth`). Local mode keeps it in `localStorage`, the
// way it keeps its location sort (`lib/locationSort.ts`). It is household
// data, so the local backup carries it too (PR W1b).

import {
  DEFAULT_LOCATION_DEPTH,
  MAX_LOCATION_DEPTH,
  MIN_LOCATION_DEPTH,
} from '@p1i/types'

/** The `localStorage` key of the local depth setting. */
export const LOCAL_LOCATION_DEPTH_KEY = 'location-depth'

/** Is `value` a depth the setting allows (a whole number, 1 to 8)? */
export function isLocationDepth(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_LOCATION_DEPTH &&
    value <= MAX_LOCATION_DEPTH
  )
}

/** The local depth setting. A missing or broken value reads as the default. */
export function readLocalLocationDepth(): number {
  try {
    const stored = Number(localStorage.getItem(LOCAL_LOCATION_DEPTH_KEY))
    return isLocationDepth(stored) ? stored : DEFAULT_LOCATION_DEPTH
  } catch {
    return DEFAULT_LOCATION_DEPTH
  }
}

/** Saves the local depth setting. The caller checks the deepest tree first. */
export function writeLocalLocationDepth(depth: number): void {
  if (!isLocationDepth(depth)) {
    throw new RangeError(
      `The depth must be a whole number from ${MIN_LOCATION_DEPTH} to ${MAX_LOCATION_DEPTH}.`,
    )
  }
  localStorage.setItem(LOCAL_LOCATION_DEPTH_KEY, String(depth))
}
