import {
  cartIdFor,
  displayName,
  isBeingBought,
  isStockStale,
  itemGroupAmountOf,
  type ItemGroupMemberStock,
  itemGroupShoppingNeedOf,
  type LocalizedNames,
  parseCartId,
  roundToStep,
} from '@p1i/types'
import {
  CARTS,
  HOUSEHOLD,
  ITEM_GROUP_STOCKS,
  ITEM_GROUPS,
  ITEM_STOCKS,
  ITEMS,
  LOCATION_NOTES,
  LOCATIONS,
  VENDORS,
} from '../documents.js'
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
  type NamePair,
  type NeedStatus,
  type NoteAnswer,
  type NoteQueryRow,
  namesMap,
  type PackageSize,
  type PlaceRef,
  packageSize,
  pickLocation,
  placeRef,
  type QueryRunner,
  type StockQueryRow,
  stockNeedOf,
  ToolError,
  unitNames,
  type VendorRef,
  type VendorWithDescription,
} from '../shared.js'
import { EFFECTS, ITEMS_BY_EFFECT, NUTRIENTS } from '../documents.js'
import {
  type EffectDirection,
  type EffectsQueryResult,
  type EvidenceLevel,
  type NutrientsQueryResult,
  type ReferenceNames,
  referenceNamesOf,
} from '../nutrientShapes.js'
import {
  checkPicks,
  type EffectPickInput,
  type ItemsByEffectRow,
  type PickAnswer,
  pickAnswersOf,
  picksVariable,
} from './getItemsByEffect.js'
import { type VendorQueryRow, vendorRefs, vendorsWithDescription } from './listVendors.js'

// The `get_shopping_needs` tool (MCP plan PR 2b, task 2b.5; design 9.5).
// Input `{ locationId?, vendorId?, freshWithinHours? }`. What to buy for one
// location, by the app's own stock rules.
//
// ── THE RULES ──
//
// - Which items: stocked at THIS location and active here, and
//   `shoppingNeedOf(row)` is not null (rule M11, `@p1i/types`). `status` is
//   `below_refill` (the app's "empty") or `at_refill` (the app's "low"). An
//   item low only at another location is not here: only this location's
//   stock rows are read.
// - `onHand` = `getCurrentQuantity` (the tracking unit). `unit` is the
//   measurement unit names when the item counts in it, else the package unit.
// - `inCart` = the cart amount for this item at this location, over ALL its
//   carts (every vendor and "No vendor"), in packages (0 when none). It is
//   NOT added to `onHand`.
// - `carts` = which carts hold that amount: one entry per cart at this
//   location where the item is being bought (`quantity > 0`), `vendor: null`
//   for the "No vendor" cart. The sum of `carts[].quantity` is `inCart`. An
//   empty array when in no cart. Order: vendor carts by English vendor name,
//   then vendor id; the "No vendor" cart last. Each entry also says who put
//   the item in that cart and when (`addedBy`, `addedAt`, `updatedAt`, as
//   in `get_carts`; added 2026-12-07 later the same day). Added 2026-12-07: with
//   `vendorId`, an item in `lowSoldHereNotInCart` can have `inCart > 0`
//   (it is in ANOTHER vendor's cart), and `carts` says which.
// - `packageSize` = one package in the measurement unit, or `null`
//   (`packageSize` in `shared.ts`, the same as `get_carts`).
// - `fresh` = `!isStockStale(lastCheckedAt, freshWithinHours / 24, now)`.
//   Exactly `freshWithinHours` old is still fresh.
// - Order: fresh first, not fresh last; inside, by English name, then id.
// - Notes and descriptions (notes plan PR 4; design
//   docs/global/notes/2026-12-07-notes-design.md, section 8.2):
//   `locationNote` = the note of THIS location, or null. `description` of
//   the household, the location and each line's item; null when none. The
//   `vendors` and `carts` of each line stay `{ id, names }`, so a vendor's
//   description is not repeated on every line.
//
// With `vendorId`, three groups, and items sold only at OTHER vendors left out:
// - `inThisCart`: the rows being bought in this vendor's cart here. A row
//   whose item is NOT low is here too (the person put it in on purpose),
//   with `status: "ok"`.
// - `lowSoldHereNotInCart`: low, sold at this vendor, not in this cart.
// - `lowNoVendorSet`: low, with no vendor set, not in this cart.
// - `vendor` has its `description`, and `cartNote` is the note of this
//   location × vendor (the cart note), or null. `cartDescription` and
//   `cartLinks` are the description and the links of that cart (cart
//   description plan PR 1, task 1.6; the branch and its address); null and
//   `[]` when the vendor has no saved cart row here.
//
// Interchangeable groups (可互替群組; plan PR G2, task G2.1; design
// docs/features/items/2026-12-26-interchangeable-groups-design.md, 6.2):
// - Each item line has `groupId`: the group the item is in, or null.
// - `groupNeeds` (in both answer shapes): the groups to buy at THIS location.
//   A group is listed when its group row here is active with a target above
//   0 and `itemGroupShoppingNeedOf(amount, row)` is not null. `onHand` is the
//   group amount here (`itemGroupAmountOf`: only this location's stock rows,
//   a member that is not active here still counts), rounded to 2 places.
//   Like an item line, the cart is NOT added to `onHand`; each member has
//   its own `inCart` (packages, every cart here).
// - With `vendorId`: a group is listed only when at least one member is sold
//   at that vendor (the Shopping cart rule, design 4.4, plan P10), and
//   `members` lists only those members. `onHand` still counts every member.
// - Order: by English name, then id. `effects` picks do not filter
//   `groupNeeds`.

export const FRESH_WITHIN_HOURS_MIN = 1
export const FRESH_WITHIN_HOURS_MAX = 8760

export type { NeedStatus, StockQueryRow }

export interface GetShoppingNeedsInput {
  locationId?: string
  vendorId?: string
  freshWithinHours?: number
  /**
   * Effect picks (catalog templates plan PR N1d, design 10.14): keep only the
   * needs of items an effect pick matches, and list the "both ways" items
   * apart. The same picks as `get_items_by_effect`.
   */
  effects?: EffectPickInput[]
}

/**
 * One cart at this location that holds some of the item, with who put it
 * there and when (`addedBy`, `addedAt`, `updatedAt`, the same as a
 * `get_carts` line).
 */
export interface CartShare extends CartRowOrigin {
  vendor: VendorRef | null
  quantity: number
}

export interface NeedLine extends ItemTagsAndLinks {
  itemId: string
  names: LocalizedNames
  /** The item's description, or null. */
  description: string | null
  status: NeedStatus
  onHand: number
  refillThreshold: number
  target: number
  unit: LocalizedNames
  inCart: number
  carts: CartShare[]
  packageSize: PackageSize | null
  vendors: VendorRef[]
  lastCheckedAt: string | null
  fresh: boolean
  /** The interchangeable group the item is in, or null (plan PR G2). */
  groupId: string | null
}

/** A row of `ITEM_GROUPS`. */
export interface ItemGroupQueryRow {
  id: string
  names: NamePair[]
  description: string | null
  unitNames: NamePair[]
  members: { itemId: string; countsAs: number }[]
}

/** A row of `ITEM_GROUP_STOCKS`. */
export interface ItemGroupStockQueryRow {
  groupId: string
  locationId: string
  isActive: boolean
  targetQuantity: number
  refillThreshold: number
}

/** One member of a group need. `onHand` and `inCart` are the item's own. */
export interface GroupNeedMember {
  itemId: string
  names: LocalizedNames
  /** In the item's tracked unit (`unit`). */
  onHand: number
  /** Group units per ONE `unit` of the item. */
  countsAs: number
  unit: LocalizedNames
  /** Packages in every cart at this location. */
  inCart: number
  vendors: VendorRef[]
}

/** A group to buy (design 6.2): "buy any member". In group units. */
export interface GroupNeed {
  groupId: string
  names: LocalizedNames
  description: string | null
  unit: LocalizedNames
  status: Exclude<NeedStatus, 'ok'>
  onHand: number
  target: number
  refill: number
  members: GroupNeedMember[]
}

interface Common {
  household: PlaceRef
  location: PlaceRef
  locationNote: NoteAnswer | null
  freshWithinHours: number
  groupNeeds: GroupNeed[]
}

export type GetShoppingNeedsAnswer =
  | (Common & { needs: NeedLine[] })
  | (Common & {
      vendor: VendorWithDescription
      cartNote: NoteAnswer | null
      cartDescription: string | null
      cartLinks: LinkAnswer[]
      inThisCart: NeedLine[]
      lowSoldHereNotInCart: NeedLine[]
      lowNoVendorSet: NeedLine[]
    })

export interface ShoppingData {
  household: HouseholdRow
  locations: LocationRow[]
  stocks: StockQueryRow[]
  items: ItemQueryRow[]
  vendors: VendorQueryRow[]
  carts: CartsQueryResult
  /** The notes of the location read (`locationNotes`). */
  notes: NoteQueryRow[]
  /** The household's groups (`itemGroups`). */
  itemGroups: ItemGroupQueryRow[]
  /** The group rows of the location read (`itemGroupStocks`). */
  itemGroupStocks: ItemGroupStockQueryRow[]
}

/** The stock row of an item not stocked here: nothing on hand, inactive. */
const NOT_STOCKED: Omit<StockQueryRow, 'id' | 'itemId' | 'locationId'> = {
  targetQuantity: 0,
  refillThreshold: 0,
  packedQuantity: 0,
  unpackedQuantity: 0,
  isActive: false,
  lastCheckedAt: null,
}

function byFreshThenName(a: NeedLine, b: NeedLine): number {
  if (a.fresh !== b.fresh) return a.fresh ? -1 : 1
  const nameA = displayName(a.names, 'en')
  const nameB = displayName(b.names, 'en')
  if (nameA !== nameB) return nameA < nameB ? -1 : 1
  return a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0
}

function byVendorNameNoVendorLast(a: CartShare, b: CartShare): number {
  if (a.vendor === null || b.vendor === null) {
    if (a.vendor === b.vendor) return 0
    return a.vendor === null ? 1 : -1
  }
  const nameA = displayName(a.vendor.names, 'en')
  const nameB = displayName(b.vendor.names, 'en')
  if (nameA !== nameB) return nameA < nameB ? -1 : 1
  return a.vendor.id < b.vendor.id ? -1 : a.vendor.id > b.vendor.id ? 1 : 0
}

/** The answer from the query results. Pure: `now` is passed in. */
export function shapeShoppingNeeds(
  data: ShoppingData,
  input: GetShoppingNeedsInput,
  now: Date,
): GetShoppingNeedsAnswer {
  const location = pickLocation(allowedLocations(data.locations), input.locationId, data.household)
  const freshWithinHours = input.freshWithinHours ?? data.household.stockFreshDays * 24
  const vendors = new Map(vendorRefs(data.vendors).map((v) => [v.id, v]))
  const items = new Map(data.items.map((item) => [item.id, item]))
  // Only THIS location's stock rows (a row without `locationId` is a small
  // test fixture's row of the location read).
  const stocks = data.stocks.filter((s) => (s.locationId ?? location.id) === location.id)
  const groupIdOf = new Map<string, string>()
  for (const group of data.itemGroups) for (const m of group.members) groupIdOf.set(m.itemId, group.id)

  // The cart rows being bought at THIS location, with their vendor.
  const cartRows = data.carts.allCartItems
    .filter(isBeingBought)
    .map((row) => ({ ...row, cart: parseCartId(row.cartId) }))
    .filter((row) => row.cart.locationId === location.id)
  const inCartOf = (itemId: string) =>
    cartRows.filter((row) => row.itemId === itemId).reduce((sum, row) => sum + row.quantity, 0)
  const cartsOf = (itemId: string): CartShare[] => {
    // Keyed by vendor id ('' for "No vendor"), so two rows of one cart add up.
    const byVendor = new Map<string, CartShare>()
    for (const row of cartRows) {
      if (row.itemId !== itemId) continue
      const vendorId = row.cart.vendorId
      const share = byVendor.get(vendorId ?? '')
      if (share) {
        // Two rows of one item in one cart cannot be stored
        // (`@@unique([cartId, itemId])`). If they ever arrive, the amounts
        // add up and the first row's "added by" and times stay.
        share.quantity += row.quantity
        continue
      }
      byVendor.set(vendorId ?? '', {
        vendor: vendorId === null ? null : (vendors.get(vendorId) ?? { id: vendorId, names: {} }),
        quantity: row.quantity,
        ...cartRowOrigin(row),
      })
    }
    return [...byVendor.values()].sort(byVendorNameNoVendorLast)
  }

  function line(stock: Omit<StockQueryRow, 'id'>, item: ItemQueryRow): NeedLine {
    const { status, onHand } = stockNeedOf(stock, item)
    const lastChecked = stock.lastCheckedAt === null ? null : new Date(stock.lastCheckedAt)
    return {
      itemId: item.id,
      names: namesMap(item.names),
      description: item.description ?? null,
      ...tagsAndLinks(item),
      status,
      onHand,
      refillThreshold: stock.refillThreshold,
      target: stock.targetQuantity,
      unit: unitNames(item),
      inCart: inCartOf(item.id),
      carts: cartsOf(item.id),
      packageSize: packageSize(item),
      vendors: vendorsOf(item),
      lastCheckedAt: stock.lastCheckedAt,
      fresh: !isStockStale(lastChecked, freshWithinHours / 24, now),
      groupId: groupIdOf.get(item.id) ?? null,
    }
  }

  const vendorsOf = (item: ItemQueryRow): VendorRef[] =>
    (item.vendorIds ?? []).map((id) => vendors.get(id) ?? { id, names: {} })
  const stockOf = new Map(stocks.map((s) => [s.itemId, s]))

  // The group needs at THIS location (design 6.2).
  function groupNeedsFor(vendorId: string | undefined): GroupNeed[] {
    const needs: GroupNeed[] = []
    for (const group of data.itemGroups) {
      const groupStock = data.itemGroupStocks.find((r) => r.groupId === group.id && r.locationId === location.id)
      const memberRows: ItemGroupMemberStock[] = []
      const members: GroupNeedMember[] = []
      for (const m of group.members) {
        const item = items.get(m.itemId)
        if (!item) continue
        const stock = stockOf.get(m.itemId)
        const { onHand } = stockNeedOf(stock ?? { itemId: m.itemId, ...NOT_STOCKED }, item)
        if (stock) {
          memberRows.push({
            ...stock,
            locationId: stock.locationId ?? location.id,
            targetUnit: item.targetUnit === 'measurement' ? 'measurement' : 'package',
            measurementUnit: item.measurementUnit ?? undefined,
            amountPerPackage: item.amountPerPackage ?? undefined,
            consumeAmount: item.consumeAmount,
          })
        }
        members.push({
          itemId: item.id,
          names: namesMap(item.names),
          onHand,
          countsAs: m.countsAs,
          unit: unitNames(item),
          inCart: inCartOf(item.id),
          vendors: vendorsOf(item),
        })
      }
      const amount = itemGroupAmountOf(group.members, memberRows, location.id)
      const status = itemGroupShoppingNeedOf(amount, groupStock)
      if (status === null || !groupStock) continue
      const listed = vendorId === undefined ? members : members.filter((m) => m.vendors.some((v) => v.id === vendorId))
      if (listed.length === 0) continue
      needs.push({
        groupId: group.id,
        names: namesMap(group.names),
        description: group.description ?? null,
        unit: namesMap(group.unitNames),
        status,
        onHand: roundToStep(amount, 0.01),
        target: groupStock.targetQuantity,
        refill: groupStock.refillThreshold,
        members: listed,
      })
    }
    return needs.sort((a, b) => {
      const nameA = displayName(a.names, 'en')
      const nameB = displayName(b.names, 'en')
      if (nameA !== nameB) return nameA < nameB ? -1 : 1
      return a.groupId < b.groupId ? -1 : a.groupId > b.groupId ? 1 : 0
    })
  }

  const lines: NeedLine[] = []
  for (const stock of stocks) {
    const item = items.get(stock.itemId)
    if (item) lines.push(line(stock, item))
  }
  const low = lines.filter((l) => l.status !== 'ok')

  const common: Common = {
    household: placeRef(data.household),
    location: placeRef(location),
    locationNote: findNote(data.notes, location.id, 'LOCATION', null),
    freshWithinHours,
    groupNeeds: groupNeedsFor(input.vendorId),
  }
  if (input.vendorId === undefined) return { ...common, needs: low.sort(byFreshThenName) }

  const vendor = vendorsWithDescription(data.vendors).find((v) => v.id === input.vendorId)
  if (!vendor) throw new ToolError('No vendor of this household has that id.')
  const savedCart = data.carts.allCarts.find((c) => c.id === cartIdFor(location.id, vendor.id))
  const inCartIds = new Set(cartRows.filter((row) => row.cart.vendorId === vendor.id).map((row) => row.itemId))
  const inThisCart: NeedLine[] = []
  for (const itemId of inCartIds) {
    const item = items.get(itemId)
    if (!item) continue
    inThisCart.push(line(stockOf.get(itemId) ?? { itemId, ...NOT_STOCKED }, item))
  }
  const notInCart = low.filter((l) => !inCartIds.has(l.itemId))
  return {
    ...common,
    vendor,
    cartNote: findNote(data.notes, location.id, 'VENDOR', vendor.id),
    // The saved cart row of this vendor here; none: null and [].
    cartDescription: savedCart?.description ?? null,
    cartLinks: linkAnswers(savedCart?.links),
    inThisCart: inThisCart.sort(byFreshThenName),
    lowSoldHereNotInCart: notInCart.filter((l) => l.vendors.some((v) => v.id === vendor.id)).sort(byFreshThenName),
    lowNoVendorSet: notInCart.filter((l) => l.vendors.length === 0).sort(byFreshThenName),
  }
}

// ── With `effects` (catalog templates plan PR N1d; design 10.14) ──
//
// The server sorts the items into `main` and `bothWays` (`itemsByEffect`,
// through `effectGroupsOf`); this only keeps the lines of those items:
//
// - every list of the answer (`needs`, or the three vendor groups) keeps the
//   lines of `main` items, each with `effects` (the picks that matched, with
//   their links);
// - `bothWays` holds the lines of the "both ways" items in the same shape
//   (a list, or the three vendor groups), each with BOTH sides named;
// - `effectPicks` echoes the picks with the effect names; `leftOutByEffects`
//   counts the lines no pick matched.

/** A need line with the effect picks that matched its item. */
export interface EffectNeedLine extends NeedLine {
  effects: PickAnswer[]
}

export interface EffectPickEcho {
  effectRef: string
  effectNames: LocalizedNames
  direction: EffectDirection
  minEvidence: EvidenceLevel | null
}

interface EffectCommon {
  effectPicks: EffectPickEcho[]
  leftOutByEffects: number
}

export type ShoppingNeedsByEffectAnswer =
  | (Common & EffectCommon & { needs: EffectNeedLine[]; bothWays: EffectNeedLine[] })
  | (Common &
      EffectCommon & {
        vendor: VendorWithDescription
        cartNote: NoteAnswer | null
        cartDescription: string | null
        cartLinks: LinkAnswer[]
        inThisCart: EffectNeedLine[]
        lowSoldHereNotInCart: EffectNeedLine[]
        lowNoVendorSet: EffectNeedLine[]
        bothWays: {
          inThisCart: EffectNeedLine[]
          lowSoldHereNotInCart: EffectNeedLine[]
          lowNoVendorSet: EffectNeedLine[]
        }
      })

/**
 * Splits an answer by the server's effect groups. Pure. An item in neither
 * group is left out (and counted). It never decides a group itself.
 */
export function applyEffectPicks(
  answer: GetShoppingNeedsAnswer,
  byEffect: ItemsByEffectRow,
  names: ReferenceNames,
  picks: readonly EffectPickInput[],
): ShoppingNeedsByEffectAnswer {
  const mainOf = new Map(byEffect.main.map((row) => [row.item.id, pickAnswersOf(row, names)]))
  const bothOf = new Map(byEffect.bothWays.map((row) => [row.item.id, pickAnswersOf(row, names)]))
  let leftOut = 0
  const split = (lines: NeedLine[]) => {
    const main: EffectNeedLine[] = []
    const both: EffectNeedLine[] = []
    for (const line of lines) {
      const asMain = mainOf.get(line.itemId)
      const asBoth = bothOf.get(line.itemId)
      if (asMain) main.push({ ...line, effects: asMain })
      else if (asBoth) both.push({ ...line, effects: asBoth })
      else leftOut += 1
    }
    return { main, both }
  }
  const effectPicks = picks.map((pick) => ({
    effectRef: pick.effectRef,
    effectNames: names.effect(pick.effectRef),
    direction: pick.direction,
    minEvidence: pick.minEvidence ?? null,
  }))

  if ('needs' in answer) {
    const { main, both } = split(answer.needs)
    return { ...answer, needs: main, bothWays: both, effectPicks, leftOutByEffects: leftOut }
  }
  const cart = split(answer.inThisCart)
  const soldHere = split(answer.lowSoldHereNotInCart)
  const noVendor = split(answer.lowNoVendorSet)
  return {
    ...answer,
    inThisCart: cart.main,
    lowSoldHereNotInCart: soldHere.main,
    lowNoVendorSet: noVendor.main,
    bothWays: { inThisCart: cart.both, lowSoldHereNotInCart: soldHere.both, lowNoVendorSet: noVendor.both },
    effectPicks,
    leftOutByEffects: leftOut,
  }
}

export async function getShoppingNeeds(
  query: QueryRunner,
  input: GetShoppingNeedsInput,
  now: Date = new Date(),
): Promise<GetShoppingNeedsAnswer | ShoppingNeedsByEffectAnswer> {
  const [{ household }, { locations }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ locations: LocationRow[] }>(LOCATIONS),
  ])
  // Pick the location before reading its stock: `itemStocks` checks the
  // location role on its own, but this gives the clearer message.
  const location = pickLocation(allowedLocations(locations), input.locationId, household)
  const [{ itemStocks }, { items }, { vendors }, carts, { locationNotes }, { itemGroups }, { itemGroupStocks }] =
    await Promise.all([
      query<{ itemStocks: StockQueryRow[] }>(ITEM_STOCKS, { locationId: location.id }),
      query<{ items: ItemQueryRow[] }>(ITEMS),
      query<{ vendors: VendorQueryRow[] }>(VENDORS),
      query<CartsQueryResult>(CARTS),
      query<{ locationNotes: NoteQueryRow[] }>(LOCATION_NOTES, { locationId: location.id }),
      query<{ itemGroups: ItemGroupQueryRow[] }>(ITEM_GROUPS),
      query<{ itemGroupStocks: ItemGroupStockQueryRow[] }>(ITEM_GROUP_STOCKS, { locationId: location.id }),
    ])
  const answer = shapeShoppingNeeds(
    { household, locations, stocks: itemStocks, items, vendors, carts, notes: locationNotes, itemGroups, itemGroupStocks },
    { ...input, locationId: location.id },
    now,
  )
  if (!input.effects) return answer

  const [nutrients, effects] = await Promise.all([
    query<NutrientsQueryResult>(NUTRIENTS),
    query<EffectsQueryResult>(EFFECTS),
  ])
  checkPicks(input.effects, effects)
  // No `locationId`: the stock comes from `itemStocks` above, so the
  // effect query reads no location.
  const { itemsByEffect } = await query<{ itemsByEffect: ItemsByEffectRow }>(ITEMS_BY_EFFECT, {
    picks: picksVariable(input.effects),
  })
  return applyEffectPicks(answer, itemsByEffect, referenceNamesOf(nutrients.nutrients, effects.effects), input.effects)
}
