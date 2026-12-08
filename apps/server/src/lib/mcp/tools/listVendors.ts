import { HOUSEHOLD, VENDORS } from '../documents.js'
import {
  type HouseholdRow,
  type NamePair,
  namesMap,
  type PlaceRef,
  placeRef,
  type QueryRunner,
  type VendorRef,
  type VendorWithDescription,
} from '../shared.js'

// The `list_vendors` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{}`. Every vendor of the household, with both names, so the agent
// can match "Costco" or 「好市多」. `description` (notes plan PR 4): what the
// vendor and the household is, or null.

export interface VendorQueryRow {
  id: string
  names: NamePair[]
  /** Optional for small test fixtures; the query always selects it (notes plan PR 4). */
  description?: string | null
}

export interface ListVendorsAnswer {
  household: PlaceRef
  vendors: VendorWithDescription[]
}

/**
 * The `{ id, names }` of every vendor: short, for the `vendors` and `carts`
 * of each shopping line. Pure.
 */
export function vendorRefs(rows: readonly VendorQueryRow[]): VendorRef[] {
  return rows.map((row) => ({ id: row.id, names: namesMap(row.names) }))
}

/** The `{ id, names, description }` of every vendor. Pure. */
export function vendorsWithDescription(rows: readonly VendorQueryRow[]): VendorWithDescription[] {
  return rows.map((row) => ({ id: row.id, names: namesMap(row.names), description: row.description ?? null }))
}

/** The answer from the two query results. Pure. */
export function shapeVendors(household: HouseholdRow, rows: readonly VendorQueryRow[]): ListVendorsAnswer {
  return { household: placeRef(household), vendors: vendorsWithDescription(rows) }
}

export async function listVendors(query: QueryRunner): Promise<ListVendorsAnswer> {
  const [{ household }, { vendors }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ vendors: VendorQueryRow[] }>(VENDORS),
  ])
  return shapeVendors(household, vendors)
}
