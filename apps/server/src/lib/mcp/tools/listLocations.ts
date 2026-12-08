import { HOUSEHOLD, LOCATIONS } from '../documents.js'
import {
  allowedLocations,
  defaultLocation,
  type HouseholdRow,
  type LocationRow,
  type PlaceRef,
  placeRef,
  type QueryRunner,
} from '../shared.js'

// The `list_locations` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{}`. The locations the token may read, and the default one.
// `description` (notes plan PR 4): what the household and each location is,
// or null.

export interface ListLocationsAnswer {
  household: PlaceRef
  defaultLocationId: string | null
  locations: (PlaceRef & { role: string; lastVisitedAt: string | null })[]
}

/** The answer from the two query results. Pure. */
export function shapeLocations(household: HouseholdRow, rows: readonly LocationRow[]): ListLocationsAnswer {
  const allowed = allowedLocations(rows)
  return {
    household: placeRef(household),
    defaultLocationId: defaultLocation(allowed)?.id ?? null,
    locations: allowed.map((row) => ({
      ...placeRef(row),
      role: row.myRole as string,
      lastVisitedAt: row.lastVisitedAt,
    })),
  }
}

export async function listLocations(query: QueryRunner): Promise<ListLocationsAnswer> {
  const [{ household }, { locations }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ locations: LocationRow[] }>(LOCATIONS),
  ])
  return shapeLocations(household, locations)
}
