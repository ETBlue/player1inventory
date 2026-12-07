import { parse } from 'graphql'

// Every GraphQL document the MCP tools run (MCP plan PR 2b, task 2b.5). Each
// one reads existing root fields only, so every role check is the resolver's
// own. `readOnly.test.ts` parses every export of this file and fails on any
// operation that is not a `query`. Add a document here, never inline in a tool.

const NAMES = 'names { lang value }'

/** The household the token reads. `stockFreshDays` for `get_shopping_needs`. */
export const HOUSEHOLD = parse(`query McpHousehold { household { id name stockFreshDays } }`)

/** The locations of the household the person holds a role on. */
export const LOCATIONS = parse(`query McpLocations { locations { id name myRole lastVisitedAt } }`)

/** The vendors of the household, with both names. */
export const VENDORS = parse(`query McpVendors { vendors { id ${NAMES} } }`)

/** The items of the household: names, units and the stock settings. */
export const ITEMS = parse(`query McpItems {
  items {
    id
    ${NAMES}
    vendorIds
    packageUnitNames { lang value }
    measurementUnitNames { lang value }
    measurementUnit
    amountPerPackage
    targetUnit
    consumeAmount
  }
}`)

/**
 * Every cart and cart row at the locations the person holds a role on, with
 * who added each row and when (2026-12-07).
 */
export const CARTS = parse(`query McpCarts {
  allCarts { id }
  allCartItems { id cartId itemId quantity addedAt updatedAt addedBy { userId displayName deleted } }
}`)

/** The stock rows of one location. */
export const ITEM_STOCKS = parse(`query McpItemStocks($locationId: ID!) {
  itemStocks(locationId: $locationId) {
    id
    itemId
    targetQuantity
    refillThreshold
    packedQuantity
    unpackedQuantity
    isActive
    lastCheckedAt
  }
}`)
