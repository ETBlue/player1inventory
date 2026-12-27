// The local "Include sub-locations" / "{name} only" choice and the "Show
// warnings from sub-locations" switch (sub-locations design 4.3, plan P3).
// Cloud keeps them in `LocationPreference` on the server; local mode keeps
// them here, per location, on this device. A personal view choice, not
// household data: never in a backup.

/** The `localStorage` key. One JSON object: location id → choice. */
export const SUB_LOCATION_VIEW_KEY = 'sub-location-view'

/** Fired on `window` after a write, so every mounted page reads it again. */
export const SUB_LOCATION_VIEW_EVENT = 'p1i:sub-location-view'

export interface SubLocationViewChoice {
  includeSubLocations: boolean
  includeSubLocationWarnings: boolean
}

/** The default before a person picks (owner answer N5): both on. */
export const DEFAULT_SUB_LOCATION_VIEW: SubLocationViewChoice = {
  includeSubLocations: true,
  includeSubLocationWarnings: true,
}

type Stored = Record<string, Partial<SubLocationViewChoice>>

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
  const stored = readAll()[locationId] ?? {}
  return {
    includeSubLocations:
      typeof stored.includeSubLocations === 'boolean'
        ? stored.includeSubLocations
        : DEFAULT_SUB_LOCATION_VIEW.includeSubLocations,
    includeSubLocationWarnings:
      typeof stored.includeSubLocationWarnings === 'boolean'
        ? stored.includeSubLocationWarnings
        : DEFAULT_SUB_LOCATION_VIEW.includeSubLocationWarnings,
  }
}

/** Saves a part of one location's choice. A value left out keeps the saved one. */
export function writeSubLocationView(
  locationId: string,
  change: Partial<SubLocationViewChoice>,
): void {
  const all = readAll()
  all[locationId] = { ...all[locationId], ...change }
  try {
    localStorage.setItem(SUB_LOCATION_VIEW_KEY, JSON.stringify(all))
  } catch {
    // A full or blocked storage keeps the choice for this page only
  }
  window.dispatchEvent(new Event(SUB_LOCATION_VIEW_EVENT))
}
