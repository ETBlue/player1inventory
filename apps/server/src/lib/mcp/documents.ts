import { parse } from 'graphql'

// Every GraphQL document the MCP tools run (MCP plan PR 2b, task 2b.5). Each
// one reads existing root fields only, so every role check is the resolver's
// own. `readOnly.test.ts` parses every export of this file and fails on any
// operation that is not a `query`. Add a document here, never inline in a tool.

const NAMES = 'names { lang value }'

const PERSON = 'userId displayName deleted'

/**
 * The household the token reads. `stockFreshDays` for `get_shopping_needs`.
 * `description` (notes plan PR 4): what the household is.
 */
export const HOUSEHOLD = parse(`query McpHousehold { household { id name description stockFreshDays } }`)

/** The locations of the household the person holds a role on, with their descriptions. */
export const LOCATIONS = parse(`query McpLocations { locations { id name description myRole lastVisitedAt } }`)

/** The vendors of the household, with both names and their descriptions. */
export const VENDORS = parse(`query McpVendors { vendors { id ${NAMES} description } }`)

/**
 * Every note at one location (notes plan PR 4; design
 * docs/global/notes/2026-12-07-notes-design.md, section 8.1). The resolver
 * asks location role `viewer`, so a location without a role gives no notes.
 */
export const LOCATION_NOTES = parse(`query McpLocationNotes($locationId: ID!) {
  locationNotes(locationId: $locationId) { locationId kind targetId text updatedAt updatedBy { ${PERSON} } }
}`)

/**
 * The items of the household: names, description, units and the stock
 * settings. `tagIds` and `links` since catalog templates plan PR M1 (design
 * 9.5), so an agent can read an item's tags and its sources.
 */
export const ITEMS = parse(`query McpItems {
  items {
    id
    ${NAMES}
    description
    tagIds
    links { url kind }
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
  allCartItems { id cartId itemId quantity addedAt updatedAt addedBy { ${PERSON} } }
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

/**
 * Every tag type and tag of the household (`list_tags`, catalog templates
 * plan PR M1): names, description, the type and the parent.
 */
export const TAGS = parse(`query McpTags {
  tagTypes { id ${NAMES} description }
  tags { id ${NAMES} description typeId parentId }
}`)

/**
 * Every name map of the catalog, and the pending suggestions
 * (`list_missing_names`, catalog templates plan PR M1, design 9.5). Built-in
 * nutrients and effects come back too; the tool keeps the `own` ones only.
 * `nameSuggestions` asks household role `member`, like the catalog reads.
 */
export const CATALOG_NAMES = parse(`query McpCatalogNames {
  items { id ${NAMES} packageUnitNames { lang value } measurementUnitNames { lang value } }
  tagTypes { id ${NAMES} }
  tags { id ${NAMES} }
  vendors { id ${NAMES} }
  recipes { id ${NAMES} }
  shelves { id ${NAMES} }
  nutrients { ref origin ${NAMES} }
  effects { ref origin ${NAMES} }
  nameSuggestions { kind targetId field lang }
}`)
