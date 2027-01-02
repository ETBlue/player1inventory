// The local "Include sub-locations" switch (sub-locations design 4.3, plan
// P3). Cloud keeps it in `LocationPreference` on the server; local mode keeps
// it here, per location, on this device. A personal view choice, not
// household data: never in a backup.
//
// Until 2027-01-02 a second switch, `includeSubLocationWarnings`, was kept
// here too. It is gone: each sub-location's warnings now follow that
// sub-location's own warning settings. An old stored value is ignored on
// read and dropped on the next write.

/** The `localStorage` key. One JSON object: location id → choice. */
export const SUB_LOCATION_VIEW_KEY = 'sub-location-view'

/** Fired on `window` after a write, so every mounted page reads it again. */
export const SUB_LOCATION_VIEW_EVENT = 'p1i:sub-location-view'

export interface SubLocationViewChoice {
  includeSubLocations: boolean
}

/** The default before a person picks (owner answer N5): on. */
export const DEFAULT_SUB_LOCATION_VIEW: SubLocationViewChoice = {
  includeSubLocations: true,
}

// `unknown` values: an old or hand-edited entry may hold anything
type Stored = Record<string, Record<string, unknown>>

function readAll(): Stored {
  try {
    const text = localStorage.getItem(SUB_LOCATION_VIEW_KEY)
    if (!text) return {}
    const parsed: unknown = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? (parsed as Stored) : {}
  } catch {
    return {}
  }
}

/** The stored choice of one location, with the default for a missing value. */
export function readSubLocationView(locationId: string): SubLocationViewChoice {
  const stored = readAll()[locationId]
  const value =
    stored && typeof stored === 'object'
      ? stored.includeSubLocations
      : undefined
  return {
    includeSubLocations:
      typeof value === 'boolean'
        ? value
        : DEFAULT_SUB_LOCATION_VIEW.includeSubLocations,
  }
}

/** Saves a part of one location's choice. A value left out keeps the saved one. */
export function writeSubLocationView(
  locationId: string,
  change: Partial<SubLocationViewChoice>,
): void {
  const all = readAll()
  const { includeSubLocationWarnings: _old, ...kept } =
    all[locationId] && typeof all[locationId] === 'object'
      ? all[locationId]
      : {}
  void _old
  all[locationId] = { ...kept, ...change }
  try {
    localStorage.setItem(SUB_LOCATION_VIEW_KEY, JSON.stringify(all))
  } catch {
    // A full or blocked storage keeps the choice for this page only
  }
  window.dispatchEvent(new Event(SUB_LOCATION_VIEW_EVENT))
}
