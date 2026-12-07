import { HOUSEHOLD, VENDORS } from '../documents.js'
import { type HouseholdRow, type NamePair, namesMap, type QueryRunner, type VendorRef } from '../shared.js'

// The `list_vendors` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{}`. Every vendor of the household, with both names, so the agent
// can match "Costco" or 「好市多」.

export interface VendorQueryRow {
  id: string
  names: NamePair[]
}

export interface ListVendorsAnswer {
  household: { id: string; name: string }
  vendors: VendorRef[]
}

/** The `{ id, names }` of every vendor. Pure. */
export function vendorRefs(rows: readonly VendorQueryRow[]): VendorRef[] {
  return rows.map((row) => ({ id: row.id, names: namesMap(row.names) }))
}

/** The answer from the two query results. Pure. */
export function shapeVendors(household: HouseholdRow, rows: readonly VendorQueryRow[]): ListVendorsAnswer {
  return { household: { id: household.id, name: household.name }, vendors: vendorRefs(rows) }
}

export async function listVendors(query: QueryRunner): Promise<ListVendorsAnswer> {
  const [{ household }, { vendors }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ vendors: VendorQueryRow[] }>(VENDORS),
  ])
  return shapeVendors(household, vendors)
}
