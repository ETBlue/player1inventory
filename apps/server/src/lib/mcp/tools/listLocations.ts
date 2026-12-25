import { locationPath } from '@p1i/types'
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
// or null. `parentId` and `path` (sub-locations plan PR S1, design 5.3): the
// location this one sits inside (null for a top location), and the names
// from the top down, "House › Go bag › Power".

export interface ListLocationsAnswer {
  household: PlaceRef
  defaultLocationId: string | null
  locations: (PlaceRef & {
    role: string
    lastVisitedAt: string | null
    parentId: string | null
    path: string
  })[]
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
      parentId: row.parentId ?? null,
      // Built from every row the query answered: a sub-location is listed
      // with the same role as its top, so the whole chain is there.
      path: locationPath(rows, row.id),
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
