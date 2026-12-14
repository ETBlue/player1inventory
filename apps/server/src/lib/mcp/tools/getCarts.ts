import { isBeingBought, type LocalizedNames, parseCartId } from '@p1i/types'
import { CARTS, HOUSEHOLD, ITEMS, LOCATION_NOTES, LOCATIONS, VENDORS } from '../documents.js'
import {
  allowedLocations,
  type CartRowOrigin,
  type CartsQueryResult,
  cartRowOrigin,
  findNote,
  type LinkAnswer,
  linkAnswers,
  type HouseholdRow,
  type ItemQueryRow,
  type ItemTagsAndLinks,
  tagsAndLinks,
  type LocationRow,
  type NoteAnswer,
  type NoteQueryRow,
  namesMap,
  noteOf,
  type PackageSize,
  type PlaceRef,
  packageSize,
  pickLocation,
  placeRef,
  type QueryRunner,
  ToolError,
  type VendorWithDescription,
} from '../shared.js'
import { type VendorQueryRow, vendorsWithDescription } from './listVendors.js'

// The `get_carts` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{ locationId?, vendorId? }`. What is in the carts at one location.
//
// - The carts of the location, found by `parseCartId` (the location is the
//   part before the FIRST colon; a vendor id may hold a colon).
// - Only rows being bought (`isBeingBought`: `quantity > 0`). A row at 0 is
//   pinned, not bought. A cart with no such row is left out, UNLESS it has
//   a note (notes plan PR 4, trap T14): then it is kept with `items: []`, so
//   the agent reads the note. A note of a vendor that has no cart row at all
//   gives a cart too, after the carts with rows.
// - Notes and descriptions (notes plan PR 4; design
//   docs/global/notes/2026-12-07-notes-design.md, section 8.2):
//   `locationNote` is the note of the location; each cart's `note` is the
//   note of that location × vendor (the No vendor cart: the vendor note with
//   no id). Only notes of THIS location (`findNote` checks the location).
//   Shelf and recipe notes are not given (no tool reads shelves or
//   recipes). `description` of the household, the location, each cart's
//   vendor and each line's item; null when none is written.
// - Cart description plan PR 1, task 1.6 (design 5.7): each cart has its
//   own `description` (that shop at this location: the branch and its
//   address; null when none) and `links` (`title` only on a link that has
//   one, as for items). The No vendor cart has neither (null and `[]`): it
//   is not a shop. A cart with only a description or links (no line, no
//   note) is NOT listed: a description lasts, so it would be listed for
//   ever. Its address is in `get_shopping_needs` with `vendorId`.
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

export interface CartLine extends CartRowOrigin, ItemTagsAndLinks {
  itemId: string
  names: LocalizedNames
  /** The item's description, or null. */
  description: string | null
  quantity: number
  unit: LocalizedNames
  packageSize: PackageSize | null
}

export interface GetCartsAnswer {
  household: PlaceRef
  location: PlaceRef
  locationNote: NoteAnswer | null
  carts: {
    vendor: VendorWithDescription | null
    note: NoteAnswer | null
    /** The cart's own description (the branch and its address), or null. */
    description: string | null
    links: LinkAnswer[]
    items: CartLine[]
  }[]
}

export interface CartsData {
  household: HouseholdRow
  locations: LocationRow[]
  carts: CartsQueryResult
  items: ItemQueryRow[]
  vendors: VendorQueryRow[]
  /** The notes of the location read (`locationNotes`). */
  notes: NoteQueryRow[]
}

/** The answer from the query results. Pure. */
export function shapeCarts(data: CartsData, input: GetCartsInput): GetCartsAnswer {
  const location = pickLocation(allowedLocations(data.locations), input.locationId, data.household)
  const vendors = new Map(vendorsWithDescription(data.vendors).map((v) => [v.id, v]))
  if (input.vendorId !== undefined && !vendors.has(input.vendorId)) {
    throw new ToolError('No vendor of this household has that id.')
  }
  const items = new Map(data.items.map((item) => [item.id, item]))
  const vendorOf = (vendorId: string | null): VendorWithDescription | null =>
    vendorId === null ? null : (vendors.get(vendorId) ?? { id: vendorId, names: {}, description: null })
  const carts: GetCartsAnswer['carts'] = []
  // The vendors whose cart is in the answer or was looked at ('' = No vendor).
  const seen = new Set<string>()
  for (const cart of data.carts.allCarts) {
    const parsed = parseCartId(cart.id)
    if (parsed.locationId !== location.id) continue
    if (input.vendorId !== undefined && parsed.vendorId !== input.vendorId) continue
    seen.add(parsed.vendorId ?? '')
    const lines: CartLine[] = []
    for (const row of data.carts.allCartItems) {
      if (row.cartId !== cart.id || !isBeingBought(row)) continue
      const item = items.get(row.itemId)
      lines.push({
        itemId: row.itemId,
        names: namesMap(item?.names),
        description: item?.description ?? null,
        ...tagsAndLinks(item),
        quantity: row.quantity,
        unit: namesMap(item?.packageUnitNames),
        packageSize: item ? packageSize(item) : null,
        ...cartRowOrigin(row),
      })
    }
    const note = findNote(data.notes, location.id, 'VENDOR', parsed.vendorId)
    // The No vendor cart is not a shop: it has no description and no links.
    const description = parsed.vendorId === null ? null : (cart.description ?? null)
    const links = parsed.vendorId === null ? [] : linkAnswers(cart.links)
    // A cart with no line is kept only for its note (trap T14). A description
    // or links alone do not keep it.
    if (lines.length === 0 && note === null) continue
    carts.push({ vendor: vendorOf(parsed.vendorId), note, description, links, items: lines })
  }
  // A cart note of a vendor with no cart row at this location: the cart is
  // empty, but the note is for the people who shop there.
  for (const row of data.notes) {
    if (row.locationId !== location.id || row.kind !== 'VENDOR') continue
    if (input.vendorId !== undefined && row.targetId !== input.vendorId) continue
    if (seen.has(row.targetId ?? '')) continue
    seen.add(row.targetId ?? '')
    carts.push({
      vendor: vendorOf(row.targetId),
      note: noteOf(row),
      description: null,
      links: [],
      items: [],
    })
  }
  return {
    household: placeRef(data.household),
    location: placeRef(location),
    locationNote: findNote(data.notes, location.id, 'LOCATION', null),
    carts,
  }
}

export async function getCarts(query: QueryRunner, input: GetCartsInput): Promise<GetCartsAnswer> {
  const [{ household }, { locations }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ locations: LocationRow[] }>(LOCATIONS),
  ])
  // Pick the location before reading its notes: `locationNotes` checks the
  // location role on its own, but this gives the clearer message.
  const location = pickLocation(allowedLocations(locations), input.locationId, household)
  const [carts, { items }, { vendors }, { locationNotes }] = await Promise.all([
    query<CartsQueryResult>(CARTS),
    query<{ items: ItemQueryRow[] }>(ITEMS),
    query<{ vendors: VendorQueryRow[] }>(VENDORS),
    query<{ locationNotes: NoteQueryRow[] }>(LOCATION_NOTES, { locationId: location.id }),
  ])
  return shapeCarts(
    { household, locations, carts, items, vendors, notes: locationNotes },
    { ...input, locationId: location.id },
  )
}
