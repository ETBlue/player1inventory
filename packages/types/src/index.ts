import type { LocalizedNames } from './catalogNames'
import type { Link } from './links'

export const DEFAULT_PACKAGE_UNIT = 'pack'

export type ExpirationMode = 'disabled' | 'date' | 'days from purchase'

// Global item identity AND stock CONFIGURATION — how the item is packaged,
// measured, expires and is consumed. None of that varies by location, so it
// lives here (moved off ItemStock in v16, "global stock settings"). What is
// genuinely per-location — how much is here, when THIS one expires — stays on
// ItemStock.
export interface Item {
  id: string
  // The mirror of `names` for old web bundles only: the first name in
  // NAME_LANGUAGES order (`mirrorName`). New code reads `names`.
  name: string
  // The name in each language (design 2026-11-28, catalog names). Optional in
  // the type for now: old Dexie rows, E2E seeds and test fixtures have no map.
  //
  // READS fill it: the local reads in db/operations.ts (`withNames`), the cloud
  // query hooks and the import's existing-data fetch (the `deserialize*`
  // helpers in lib/deserialization.ts). The local WRITERS write it, and their
  // results carry it (apps/web/src/lib/catalogNameWrites.ts). Since task W.4
  // the cloud write hooks deserialize their mutation results too.
  //
  // A write hook SENDS a map only from its own `newNames` field (or the
  // `names` of a create input), never from a map inside `updates`: see
  // apps/web/src/lib/catalogNameInput.ts.
  names?: LocalizedNames
  // The item's links, in order: `{ url, kind? }` (catalog templates design
  // 2026-12-10, 5.1). The kind is read from the host when absent
  // (`linkKindOf`). Optional: a Dexie row from before v25 and an old backup
  // row have none; read it through `storedLinksOf` or `withItemNames`
  // (lib/catalogRows.ts), which also turns an old `wikidataUrl` into a list.
  links?: Link[]
  // The MIRROR of `links` for old web bundles and old backups (design 5.3):
  // the URL of the first link whose kind is `wikidata`. The local writers
  // write it with the list; new code reads `links`. Plan PR L4 drops it.
  wikidataUrl?: string
  // What this item is (notes design 2026-12-07, D1 and D4): plain text, at
  // most 1000 code points. Optional, non-indexed. Until Dexie v24 and the
  // notes plan PR 5 this text was `note`; the v24 upgrade moves it, and
  // `withItemNames` (apps/web/src/lib/catalogRows.ts) still reads an old
  // `note` from a seed or an old backup. The server dropped its `note`
  // mirror in notes PR 8. New code never writes `note`.
  description?: string
  tagIds: string[]
  vendorIds?: string[]

  // Dual-unit tracking (global configuration). `packageUnit` and
  // `measurementUnit` are mirrors of the two maps below, for old web bundles
  // only (`mirrorName`; missing when the map is empty). New code reads the
  // maps. The maps are optional for the same reason as `names`, and they are
  // filled in the same places (`withItemNames`, `deserializeItem`).
  packageUnit?: string
  measurementUnit?: string
  packageUnitNames?: LocalizedNames
  measurementUnitNames?: LocalizedNames
  amountPerPackage?: number

  // Which unit quantities are tracked in (global configuration)
  targetUnit: 'package' | 'measurement'

  // Consumption step size (global configuration)
  consumeAmount: number

  // Expiration configuration (the due DATE itself is per-location)
  estimatedDueDays?: number
  expirationThreshold?: number // Days before expiration to show warning
  expirationMode?: ExpirationMode

  // `false` for an item that is not used up (cups, slippers). It counts whole
  // packages only, and the card shows one square per piece. Optional, because
  // an item stored before this field existed has no value: a missing value
  // means consumable. Read it through `isConsumable`, never as a bare truthy
  // check, or a missing value reads as "not consumable".
  consumable?: boolean

  // Metadata
  createdAt: Date
  updatedAt: Date
}

/**
 * Is this item used up (tissue paper), or not (cups)? A missing or `null`
 * value means consumable: Dexie rows and backup files from before the field
 * existed carry none.
 */
export function isConsumable(item: {
  consumable?: boolean | null | undefined
}): boolean {
  return item.consumable !== false
}

/**
 * Is this item active at this location? A boolean `isActive` decides, whatever
 * the target is (an active row with target 0 has "no target"). A missing or
 * `null` value is old data: a Dexie row, a backup file or a test fixture
 * written before the field existed. It keeps the old rule, so target 0 reads
 * as inactive. Every writer writes the value; this fallback is only for rows
 * nobody wrote since then.
 *
 * The parameter is structural on purpose, so a caller can pass a live form
 * value or a GraphQL row as well as an `ItemStock`.
 */
export function isStockActive(stock: {
  isActive?: boolean | null | undefined
  targetQuantity: number
}): boolean {
  return typeof stock.isActive === 'boolean'
    ? stock.isActive
    : stock.targetQuantity !== 0
}

// Per-(item × location) stocking STATE. A (itemId, locationId) pair is unique.
// An item is "stocked at" a location iff an ItemStock row exists for that pair.
//
// Configuration (units, packaging, expiration mode, consume amount) is NOT
// here — it is global and lives on `Item` since v16.
export interface ItemStock {
  id: string
  itemId: string
  locationId: string

  // The "Active here" switch: is the item in use AT THIS LOCATION? `false`
  // shows it as inactive here and keeps its target and refill. Optional
  // because old data has none: a Dexie row, a backup file or a test fixture
  // written before the field existed. Never read it directly; read it through
  // `isStockActive` (above), which gives a missing value the old meaning
  // (target 0 = inactive). The web reads that through isInactive /
  // isStockedHere / isInactiveHere in apps/web/src/lib/quantityUtils.ts.
  isActive?: boolean

  // Quantity state. Target 0 on an ACTIVE row means "no target".
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number

  // Expiration state: when the stock in THIS location expires.
  dueDate?: Date

  // When a person or an event last stated this row's on-hand amount (MCP
  // design 2026-12-06, M1). Missing = never checked. Optional like
  // `isActive`: an old Dexie row, a backup or a test fixture may not have it.
  // NOT a `StockFields` key (see there): it is not state a form edits.
  lastCheckedAt?: Date

  // Metadata
  createdAt: Date
  updatedAt: Date
}

// The per-location stock STATE fields of an ItemStock, without the join keys or
// per-row metadata. Used by quantity/expiration helpers and forms that operate
// on stock values regardless of which row they came from.
//
// `lastCheckedAt` is left out on purpose (MCP design 2026-12-06, 5.1).
// `STOCK_FIELD_KEYS` (apps/web/src/lib/itemStock.ts) must list every key of
// this type, and `updateItem` routes those keys to the stock row while
// `pickStockFields` copies them in copy-on-add. In the list, a new row would
// get ANOTHER location's check time. So it stays out, and `PantryItem` carries
// it as its own member.
export type StockFields = Omit<
  ItemStock,
  'id' | 'itemId' | 'locationId' | 'createdAt' | 'updatedAt' | 'lastCheckedAt'
>

// The global stock CONFIGURATION half — the eight fields that moved off
// ItemStock onto Item in v16. Quantity/expiration helpers need both halves, so
// they take `StockFields & StockConfigFields`; a PantryItem satisfies that.
export type StockConfigFields = Pick<
  Item,
  | 'packageUnit'
  | 'measurementUnit'
  | 'amountPerPackage'
  | 'targetUnit'
  | 'consumeAmount'
  | 'estimatedDueDays'
  | 'expirationThreshold'
  | 'expirationMode'
>

// A global Item (identity + stock configuration) joined with its
// active-location ItemStock state. This is the runtime shape the
// pantry/shopping/cooking pages consume — the hooks join an Item with its
// ItemStock for the active location so existing read sites keep reading
// `item.packedQuantity`, `item.targetQuantity`, `item.packageUnit`, etc.
// unchanged, regardless of which half each field now lives on.
//
// `stockId`/`locationId` identify the underlying ItemStock row (for writes).
// When an item is NOT stocked in the active location, the join yields zeroed
// stock fields and `stockId` is undefined.
export type PantryItem = Item &
  StockFields & {
    stockId?: string
    locationId?: string
    // The joined row's check time. `joinItemStock` spreads every stock row
    // key onto the item, so the value arrives at run time; only the type is
    // new. Not in `StockFields`: see there.
    lastCheckedAt?: Date
  }

export interface Tag {
  id: string
  // A mirror of `names` for old bundles only. See `Item.name`.
  name: string
  names?: LocalizedNames
  // What this row is (notes design 2026-12-07, D1). Plain text, at most 1000
  // code points (`cleanText`). Optional: old rows have none.
  description?: string
  typeId: string
  parentId?: string
}

export enum TagColor {
  orange = 'orange',
  brown = 'brown',
  green = 'green',
  teal = 'teal',
  cyan = 'cyan',
  blue = 'blue',
  indigo = 'indigo',
  purple = 'purple',
  pink = 'pink',
  rose = 'rose',
}

export interface TagType {
  id: string
  // A mirror of `names` for old bundles only. See `Item.name`.
  name: string
  names?: LocalizedNames
  // What this row is (notes design 2026-12-07, D1). Plain text, at most 1000
  // code points (`cleanText`). Optional: old rows have none.
  description?: string
  color: TagColor
}

export interface InventoryLog {
  id: string
  itemId: string
  // The location this log belongs to. Added in the Location feature (PR D);
  // existing logs are migrated to DEFAULT_LOCATION_ID. Optional for back-compat
  // with cloud/export payloads that predate the field.
  locationId?: string
  delta: number
  quantity: number
  note?: string
  // The kind of change: `purchase`, `cooking` or `stockCount` (see
  // `inventoryLog.ts`). Older rows hold an i18n key path instead, such as
  // `shopping.log.purchasedAt`, and the oldest rows only a `note`.
  logKey?: string
  // Data, not text: ids plus a name snapshot for new rows (a list of recipes
  // is an array), plain names for older rows.
  logParams?: Record<string, unknown>
  occurredAt: Date
  createdAt: Date
}

export interface ShoppingCart {
  // Cart id is `${locationId}:${vendorId | 'no-vendor'}` (per location × vendor).
  // Added in the Location feature (PR D); previously the id was just the vendor
  // id or 'no-vendor'.
  id: string
  lastPurchasedAt?: Date
  // The branch of the vendor at this location: a short text and links (cart
  // description feature). Not indexed. A row with neither key has none.
  description?: string
  links?: Link[]
}

// The cart id rules (`cartIdFor`, `parseCartId`) live in `./cartId`, so
// `./notes` can import them without an import cycle through this file.
export * from './cartId'

export interface CartItem {
  id: string
  cartId: string
  itemId: string
  quantity: number
}

/**
 * Is this cart row being bought on this trip?
 *
 * A row at quantity 0 is PINNED. It stays in the permanent cart, is not bought,
 * and gets no inventory log. Anything above 0 is being bought.
 *
 * This is the only JavaScript copy. Two places must give the same answer:
 *
 * | Side | Where | Form |
 * |---|---|---|
 * | web | the cloud shopping page, `checkoutRows` in `apps/web/src/routes/shopping/$vendorId.tsx` | this function |
 * | server | `checkout` in `apps/server/src/resolvers/cart.resolver.ts` | the SQL filter `quantity: { gt: 0 }` |
 *
 * ── WHY THEY MUST AGREE ──
 *
 * Since households H3b task B.5 the cloud `checkout` mutation takes the rows
 * the screen showed as being bought (`{ cartItemId, quantity }`), and refuses
 * the whole checkout with `CART_CHANGED` when that list is not exactly the
 * cart's rows with `quantity > 0`. So if the web rule and the SQL filter ever
 * disagreed, every checkout of a cart holding the row they disagree about
 * would be refused. Change the SQL filter in the same commit if this rule
 * changes. (Until task B.5 the server also called this function, and a
 * mismatch failed with `BAD_USER_INPUT`.)
 *
 * `apps/server/src/lib/isBeingBought.test.ts` pins its answers.
 */
export function isBeingBought(cartItem: { quantity: number }): boolean {
  return cartItem.quantity > 0
}

export interface Vendor {
  id: string
  // A mirror of `names` for old bundles only. See `Item.name`.
  name: string
  names?: LocalizedNames
  // What this row is (notes design 2026-12-07, D1). Plain text, at most 1000
  // code points (`cleanText`). Optional: old rows have none.
  description?: string
  // The vendor's links, in order, each with a kind (`website`, `online-shop`,
  // `store-list`; catalog templates design 5.1). Optional: a row from before
  // Dexie v25 has none.
  links?: Link[]
  createdAt: Date
}

export interface RecipeItem {
  itemId: string
  defaultAmount: number // in item's native unit (measurement or package)
}

export interface Recipe {
  id: string
  // A mirror of `names` for old bundles only. See `Item.name`.
  name: string
  names?: LocalizedNames
  // What this row is (notes design 2026-12-07, D1). Plain text, at most 1000
  // code points (`cleanText`). Optional: old rows have none.
  description?: string
  items: RecipeItem[]
  createdAt: Date
  updatedAt: Date
  lastCookedAt?: Date
}

// A filter shelf's Consumable rule. The same two values as the item list's
// Consumable filter, without 'all'.
export type ConsumableRule = 'consumable' | 'notConsumable'

/**
 * The Consumable rule a stored value names, or `undefined` for any other
 * value. The column is JSON with no schema, so a hand-edited backup or row can
 * hold anything. Callers pass `filterConfig?.consumable`.
 */
export function consumableRuleOf(value: unknown): ConsumableRule | undefined {
  return value === 'consumable' || value === 'notConsumable' ? value : undefined
}

export interface FilterConfig {
  tagIds?: string[]
  vendorIds?: string[]
  recipeIds?: string[]
  // No key: any item. Read it through `consumableRuleOf`, which answers
  // `undefined` for any value that is not a rule.
  consumable?: ConsumableRule
}

export interface Shelf {
  id: string
  // A mirror of `names` for old bundles only. See `Item.name`.
  name: string
  names?: LocalizedNames
  // What this row is (notes design 2026-12-07, D1). Plain text, at most 1000
  // code points (`cleanText`). Optional: old rows have none.
  description?: string
  type: 'filter' | 'selection' | 'system'
  order: number
  filterConfig?: FilterConfig
  itemIds?: string[]
  createdAt: Date
  updatedAt: Date
}

// The id of the default, undeletable location. Every fresh DB and every
// upgraded DB is guaranteed to contain a Location with this id ('My Home').
export const DEFAULT_LOCATION_ID = 'local'

export interface Location {
  id: string
  name: string
  // What this row is (notes design 2026-12-07, D1). Plain text, at most 1000
  // code points (`cleanText`). Optional: old rows have none.
  description?: string
  order: number
  // LOCAL MODE ONLY. The local user's single undeletable location ("My Home").
  // Exactly one local row carries `true`, and its id is DEFAULT_LOCATION_ID.
  // Not derivable from `order`: LocationList disables dragging *of* the default
  // row, but another row dragged above it still displaces it, so the default's
  // order is not stable.
  //
  // Cloud rows never carry it (households H3a, task 3.12). A household has no
  // default location: any location can be deleted, the last one too since
  // households H5 task F.7 (before, the server refused it with
  // `LAST_LOCATION`). Where cloud code needs "the
  // fallback location", it uses the FIRST location (the server returns them
  // by `order`). So code must test `isDefault === true`, never just read it.
  isDefault?: boolean
  // Sub-locations (design 2026-12-25, 2.1 and 2.2). The parent location, or
  // absent (cloud: null) for a top location. Only the tree writers set it:
  // the Dexie tree operations (`createLocation`, `moveLocation`,
  // `deleteLocation`, the import) and the server's `lib/locationTree.ts`.
  // A parent that is not in the list reads as a top location
  // (`buildLocationTree`).
  parentId?: string | null
  // CLOUD ONLY: the top of this row's tree (`id` on a top location). Local
  // mode does not store it: it has no role checks (design 2.2).
  topLocationId?: string
  // The three warning switches and the "Not checked" days (design 4.7).
  // Optional: a row stored before them has none, and a missing switch is
  // off (180 days). Sub-locations plan PR W3 builds the UI; the fields travel
  // in backups since PR W1a.
  warnExpiring?: boolean
  warnNotChecked?: boolean
  notCheckedDays?: number
  warnLowStock?: boolean
  createdAt: Date
  updatedAt: Date
}

// The quantity rules shared by the web and the server (households H3b, task
// B.1). `quantity.ts` imports two types back from this file. That import is
// type-only, so it is erased at build time and makes no runtime cycle.
export * from './quantity'

// The expiry date rules shared by the web and the server (sub-locations plan
// PR S2): `inferExpirationMode` and `computeExpiryDate`.
export * from './expiration'

// The location role rules shared by the web and the server (households H5c,
// decision T33): the rank map, `locationRoleAtLeast` and
// `canChangeLocationRole`.
export * from './locationRoles'

// The inventory log kinds and the stock count rule shared by the web and the
// server (design 2026-11-25, inventory log layout).
export * from './inventoryLog'

// The catalog name languages and the name helpers shared by the web and the
// server (design 2026-11-28, catalog names in two languages).
export * from './catalogNames'

// The same-unit rule of bulk edit, shared by the web and the server (design
// 2026-12-05 bulk edit items, decision B10): `sameTrackingUnit` and
// `sameUnitNames`.
export * from './trackingUnit'

// The limits of the personal access tokens (MCP shopping design 2026-12-06,
// section 9.2): the name length and the number of open tokens.
export * from './accessTokens'

// The text rule for descriptions and notes (design 2026-12-07, decision C2):
// `cleanText`, `TEXT_MAX_LENGTH`, `textLength` and `TextTooLongError`.
export * from './longText'

// The note targets (design 2026-12-07, section 5.2): `noteTargetKey`,
// `parseNoteTarget`, `noteTargetOfCart` and `noteTargetOfGroup`, and the
// local `LocationNote` row.
export * from './notes'

// The built-in nutrients and effects, the value in force, the effect groups
// and the nutrient suggestion (catalog templates design 2026-12-10, section 10).
export * from './reference'
export * from './effects'
export * from './nutrientLimits'

// The client version check: the level the web sends and the codes of a refusal.
export * from './clientApiLevel'

// The link shape and its rules (catalog templates design 2026-12-10, 5.1 and
// 5.2): `Link`, `LINK_KINDS`, `linkKindOf`, `linkLabel` and `checkLinks`.
export * from './links'

// The Settings Items tabs' "tick, then Save" writes (location Items tab design
// 2026-12-18): `MAX_SET_ITEMS` and `setItemsProblem`.
export * from './setItems'

// The 26 built-in vendor categories (vendor categories design 2026-12-19,
// section 3): `VENDOR_CATEGORIES`, `isVendorCategory` and
// `normalizeVendorCategories`.
export * from './vendorCategories'

// The location tree rules (sub-locations design 2026-12-25, 2.3):
// `buildLocationTree`, `levelOf`, `heightOf`, `subtreeIds`, `topOf`,
// `locationPath`, `canMoveTo`, `canAddInside` and `deepestTree`.
export * from './locationTree'

// The interchangeable group rules (design 2026-12-26, 2.3 and 3.1):
// `itemGroupAmountOf`, `itemGroupStatusOf`, `itemGroupShoppingNeedOf`,
// `countsAsFromPair` and `convertCountsAs`.
export * from './itemGroups'

// The move stock rules (move stock design 2026-12-28, 2.3 and 3.2):
// `MOVE_LOG_KEY`, `purchaseDateOfLog`, `newestPurchaseDate`,
// `movedStockDate` and `moveNeedsDateChoice`.
export * from './moveStock'
