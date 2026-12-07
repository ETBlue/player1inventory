import { isBeingBought, type LocalizedNames, parseCartId } from '@p1i/types'
import { CARTS, HOUSEHOLD, ITEMS, LOCATIONS, VENDORS } from '../documents.js'
import {
  allowedLocations,
  type CartRowOrigin,
  type CartsQueryResult,
  cartRowOrigin,
  type HouseholdRow,
  type ItemQueryRow,
  type LocationRow,
  namesMap,
  type PackageSize,
  packageSize,
  pickLocation,
  type QueryRunner,
  ToolError,
  type VendorRef,
} from '../shared.js'
import { type VendorQueryRow, vendorRefs } from './listVendors.js'

// The `get_carts` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{ locationId?, vendorId? }`. What is in the carts at one location.
//
// - The carts of the location, found by `parseCartId` (the location is the
//   part before the FIRST colon; a vendor id may hold a colon).
// - Only rows being bought (`isBeingBought`: `quantity > 0`). A row at 0 is
//   pinned, not bought. A cart with no such row is left out.
// - `quantity` is the cart amount in packages, so `unit` is the package unit.
// - `vendor: null` is the "No vendor" cart.
// - `packageSize` = how big one package is (`amountPerPackage` in the
//   measurement unit names), so the agent can say "2 bottles of 500 ml".
//   `null` when the item has no amount per package or no measurement unit
//   (`packageSize` in `shared.ts`). Always present, `null` like `vendor`.
//   An empty `unit: {}` means the item has no package unit saved; that is
//   the data, and no unit is made up for it.
// - `addedBy` = the person who put the row in the cart (`{ id, name,
//   deleted }`), or null when their account row is gone. A later add by
//   another person merges into the row and does not change it.
// - `addedAt` / `updatedAt` = when the row was made / last changed, ISO 8601.
//   Null = unknown: the row is older than these times (added 2026-12-07).

export interface GetCartsInput {
  locationId?: string
  vendorId?: string
}

export interface CartLine extends CartRowOrigin {
  itemId: string
  names: LocalizedNames
  quantity: number
  unit: LocalizedNames
  packageSize: PackageSize | null
}

export interface GetCartsAnswer {
  household: { id: string; name: string }
  location: { id: string; name: string }
  carts: { vendor: VendorRef | null; items: CartLine[] }[]
}

export interface CartsData {
  household: HouseholdRow
  locations: LocationRow[]
  carts: CartsQueryResult
  items: ItemQueryRow[]
  vendors: VendorQueryRow[]
}

/** The answer from the query results. Pure. */
export function shapeCarts(data: CartsData, input: GetCartsInput): GetCartsAnswer {
  const location = pickLocation(allowedLocations(data.locations), input.locationId, data.household)
  const vendors = new Map(vendorRefs(data.vendors).map((v) => [v.id, v]))
  if (input.vendorId !== undefined && !vendors.has(input.vendorId)) {
    throw new ToolError('No vendor of this household has that id.')
  }
  const items = new Map(data.items.map((item) => [item.id, item]))
  const carts: GetCartsAnswer['carts'] = []
  for (const cart of data.carts.allCarts) {
    const parsed = parseCartId(cart.id)
    if (parsed.locationId !== location.id) continue
    if (input.vendorId !== undefined && parsed.vendorId !== input.vendorId) continue
    const lines: CartLine[] = []
    for (const row of data.carts.allCartItems) {
      if (row.cartId !== cart.id || !isBeingBought(row)) continue
      const item = items.get(row.itemId)
      lines.push({
        itemId: row.itemId,
        names: namesMap(item?.names),
        quantity: row.quantity,
        unit: namesMap(item?.packageUnitNames),
        packageSize: item ? packageSize(item) : null,
        ...cartRowOrigin(row),
      })
    }
    if (lines.length === 0) continue
    const vendor =
      parsed.vendorId === null ? null : (vendors.get(parsed.vendorId) ?? { id: parsed.vendorId, names: {} })
    carts.push({ vendor, items: lines })
  }
  return {
    household: { id: data.household.id, name: data.household.name },
    location: { id: location.id, name: location.name },
    carts,
  }
}

export async function getCarts(query: QueryRunner, input: GetCartsInput): Promise<GetCartsAnswer> {
  const [{ household }, { locations }, carts, { items }, { vendors }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ locations: LocationRow[] }>(LOCATIONS),
    query<CartsQueryResult>(CARTS),
    query<{ items: ItemQueryRow[] }>(ITEMS),
    query<{ vendors: VendorQueryRow[] }>(VENDORS),
  ])
  return shapeCarts({ household, locations, carts, items, vendors }, input)
}
