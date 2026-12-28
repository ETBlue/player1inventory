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
// `parentId` since sub-locations plan PR S1 (design 5.3): `list_locations`
// builds each location's path from it.
export const LOCATIONS = parse(`query McpLocations { locations { id name description myRole lastVisitedAt parentId } }`)

/** The vendors of the household, with both names and their descriptions. */
// `links` since vendor links plan PR V1b (design 4.6): an agent sees which
// links a vendor has before it calls `suggest_links`.
export const VENDORS = parse(`query McpVendors { vendors { id ${NAMES} description links { url kind title } categories } }`)

/**
 * Every note at one location (notes plan PR 4; design
 * docs/global/notes/2026-12-07-notes-design.md, section 8.1). The resolver
 * asks location role `viewer`, so a location without a role gives no notes.
 */
export const LOCATION_NOTES = parse(`query McpLocationNotes($locationId: ID!) {
  locationNotes(locationId: $locationId) { locationId kind targetId text updatedAt updatedBy { ${PERSON} } }
}`)

/**
 * The fields of an item every item answer reads: names, description, units
 * and the stock settings. `tagIds` and `links` since catalog templates plan
 * PR M1 (design 9.5), so an agent can read an item's tags and its sources.
 * `nutrients` since plan PR N1d (design 10.14): the item's nutrient links
 * (`Item.nutrients` reads every item of a list in one query).
 */
const ITEM_FIELDS = `
    id
    ${NAMES}
    description
    tagIds
    links { url kind title }
    vendorIds
    packageUnitNames { lang value }
    measurementUnitNames { lang value }
    measurementUnit
    amountPerPackage
    targetUnit
    consumeAmount
    nutrients { nutrientRef level amount unit basis links { url kind title } }`

/** The items of the household. */
export const ITEMS = parse(`query McpItems {
  items {${ITEM_FIELDS}
  }
}`)

/**
 * Every cart and cart row at the locations the person holds a role on, with
 * who added each row and when (2026-12-07). Each cart also has its
 * `description` and `links` (cart description plan PR 1, task 1.6; design 5.7).
 * `get_carts` and `get_shopping_needs` both run this document.
 */
export const CARTS = parse(`query McpCarts {
  allCarts { id description links { url kind title } }
  allCartItems { id cartId itemId quantity addedAt updatedAt addedBy { ${PERSON} } }
}`)

const STOCK_FIELDS = `
    id
    itemId
    locationId
    targetQuantity
    refillThreshold
    packedQuantity
    unpackedQuantity
    isActive
    lastCheckedAt`

/** The stock rows of one location. */
export const ITEM_STOCKS = parse(`query McpItemStocks($locationId: ID!) {
  itemStocks(locationId: $locationId) {${STOCK_FIELDS}
  }
}`)

/**
 * The interchangeable groups of the household, with their members
 * (interchangeable groups plan PR G2, task G2.1; design 2026-12-26, 6.2).
 * `itemGroups` asks household role `member`, like the other catalog reads.
 */
export const ITEM_GROUPS = parse(`query McpItemGroups {
  itemGroups { id ${NAMES} description unitNames { lang value } members { itemId countsAs } }
}`)

/**
 * The group targets of one location (`itemGroupStocks` asks location role
 * `viewer` there). Only that location: no `includeSubLocations`, the same as
 * `ITEM_STOCKS`.
 */
export const ITEM_GROUP_STOCKS = parse(`query McpItemGroupStocks($locationId: ID!) {
  itemGroupStocks(locationId: $locationId) { groupId locationId isActive targetQuantity refillThreshold }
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

// ── Nutrients and effects (catalog templates plan PR N1d; design 10.2.5,
// 10.11 and 10.14). Each read asks household role `member` (the resolver's
// own check); `itemsByEffect` with a `locationId` also asks `viewer` there.

const TEXT = 'lang value'
const LINK = 'url kind title'
const LIMIT = `type unit measure per100g per100mL per100kcal kcalRule text { ${TEXT} } source proposal`
const LIMITS = `contains { ${LIMIT} } high { ${LIMIT} }`
const RETIRED = `retired { since reason { ${TEXT} } links { ${LINK} } }`
/** A nutrient -> effect link, with its built-in value when a household version is in force. */
const NUTRIENT_EFFECT = `
  ref origin nutrientRef effectRef direction evidence hidden retired
  links { ${LINK} } description { ${TEXT} }
  builtIn { rev direction evidence description { ${TEXT} } links { ${LINK} } }
  builtInChangedSince`

/**
 * Every nutrient (built-in rows, household versions and own rows, merged by
 * the server) with its effect links, and the version of the built-in data.
 */
export const NUTRIENTS = parse(`query McpNutrients {
  referenceVersion
  nutrients {
    ref origin ${NAMES} description { ${TEXT} } parentRef
    standardIds { infoods fdc }
    limits { ${LIMITS} }
    links { ${LINK} }
    ${RETIRED}
    builtIn { rev ${NAMES} description { ${TEXT} } limits { ${LIMITS} } links { ${LINK} } }
    builtInChangedSince
    effects {${NUTRIENT_EFFECT}
    }
  }
}`)

/** Every effect, merged the same way. */
export const EFFECTS = parse(`query McpEffects {
  effects {
    ref origin ${NAMES} description { ${TEXT} } goodDirection
    links { ${LINK} }
    ${RETIRED}
    builtIn { rev ${NAMES} description { ${TEXT} } goodDirection links { ${LINK} } }
    builtInChangedSince
  }
}`)

/**
 * The items sorted by effect picks (`get_items_by_effect`,
 * `get_shopping_needs` with `effects`). The server sorts them with
 * `effectGroupsOf` (`@p1i/types`), the same function the web uses: `main`,
 * `bothWays`, the counts. A tool never sorts them again.
 */
export const ITEMS_BY_EFFECT = parse(`query McpItemsByEffect($picks: [EffectPick!]!, $locationId: ID) {
  itemsByEffect(picks: $picks, locationId: $locationId) {
    main { ...McpEffectMatch }
    bothWays { ...McpEffectMatch }
    mainCountsByLevel { level count }
    hiddenCount
  }
}
fragment McpEffectMatch on ItemEffectMatch {
  item {${ITEM_FIELDS}
  }
  strongestEvidence
  matches {
    effectRef
    direction
    lowers { viaRefs link {${NUTRIENT_EFFECT}
    } }
    raises { viaRefs link {${NUTRIENT_EFFECT}
    } }
  }
  stock {${STOCK_FIELDS}
  }
}`)
