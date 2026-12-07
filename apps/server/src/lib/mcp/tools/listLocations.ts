import { HOUSEHOLD, LOCATIONS } from '../documents.js'
import {
  allowedLocations,
  defaultLocation,
  type HouseholdRow,
  type LocationRow,
  type QueryRunner,
} from '../shared.js'

// The `list_locations` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{}`. The locations the token may read, and the default one.

export interface ListLocationsAnswer {
  household: { id: string; name: string }
  defaultLocationId: string | null
  locations: { id: string; name: string; role: string; lastVisitedAt: string | null }[]
}

/** The answer from the two query results. Pure. */
export function shapeLocations(household: HouseholdRow, rows: readonly LocationRow[]): ListLocationsAnswer {
  const allowed = allowedLocations(rows)
  return {
    household: { id: household.id, name: household.name },
    defaultLocationId: defaultLocation(allowed)?.id ?? null,
    locations: allowed.map((row) => ({
      id: row.id,
      name: row.name,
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
