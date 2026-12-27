import type { DocumentNode } from 'graphql'
import { fromNamePairs, getCurrentQuantity, type LocalizedNames, linkKindOf, shoppingNeedOf } from '@p1i/types'

// What the four MCP tools share (MCP plan PR 2b, task 2b.5; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, sections 9.4 and 9.5).
// Everything here is pure, so each rule is tested on its own.

/** Runs one query document for the caller of this tool call (`runQuery`). */
export type QueryRunner = <T>(document: DocumentNode, variables?: Record<string, unknown>) => Promise<T>

/**
 * A refusal a tool gives on purpose, with a message for the agent. The MCP
 * server answers it as a tool error (`isError: true`), not as "Internal error".
 */
export class ToolError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ToolError'
  }
}

/** The message when a `locationId` is outside the locations the token reads. */
export const CANNOT_READ_LOCATION = 'This token cannot read that location.'

/** One `LocalizedName` of the GraphQL answer. */
export interface NamePair {
  lang: string
  value: string
}

/** `[{ lang, value }]` → `{ en?, tw? }`, the map every answer gives. */
export function namesMap(pairs: readonly NamePair[] | null | undefined): LocalizedNames {
  return fromNamePairs(pairs)
}

/** A row of the `locations` query, as `documents.ts` selects it. */
export interface LocationRow {
  id: string
  name: string
  // Optional in this type only so small test fixtures may leave it out; the
  // query always selects it (notes plan PR 4). Missing reads as null.
  description?: string | null
  myRole: string | null
  lastVisitedAt: string | null
  // The parent location, or null for a top location (sub-locations plan PR
  // S1). Optional in this type only for small test fixtures; the query
  // always selects it. Missing reads as null.
  parentId?: string | null
}

/** The household as `documents.ts` selects it. */
export interface HouseholdRow {
  id: string
  name: string
  /** Optional for small test fixtures, like `LocationRow.description`. */
  description?: string | null
  stockFreshDays: number
}

/** `{ id, name, description }`: the household or a location in a tool answer. */
export interface PlaceRef {
  id: string
  name: string
  /** What it is, written by the people of the household. Null when none. */
  description: string | null
}

/** The household or a location as a tool answers it (notes plan PR 4). */
export function placeRef(row: { id: string; name: string; description?: string | null }): PlaceRef {
  return { id: row.id, name: row.name, description: row.description ?? null }
}

/**
 * The locations the token may read: the rows where the person holds a
 * location role (`myRole` not null). `locations` already answers only those
 * today; the filter keeps the rule here even if that query changes.
 */
export function allowedLocations(rows: readonly LocationRow[]): LocationRow[] {
  return rows.filter((row) => row.myRole !== null)
}

/**
 * The location a tool reads when it gets no `locationId` (design M10):
 * 1. the newest `lastVisitedAt` among the ALLOWED rows;
 * 2. else the first allowed row, in the order `locations` gave;
 * 3. else none.
 * A row without a role is never picked, even with a newer visit.
 */
export function defaultLocation(allowed: readonly LocationRow[]): LocationRow | undefined {
  let newest: LocationRow | undefined
  for (const row of allowed) {
    if (row.myRole === null || row.lastVisitedAt === null) continue
    if (!newest || Date.parse(row.lastVisitedAt) > Date.parse(newest.lastVisitedAt ?? '')) newest = row
  }
  return newest ?? allowed.find((row) => row.myRole !== null)
}

/**
 * The location a tool reads: the one asked for, which must be allowed, or
 * the default. Throws a `ToolError` the agent can show.
 */
export function pickLocation(
  allowed: readonly LocationRow[],
  locationId: string | undefined,
  household: { name: string },
): LocationRow {
  if (locationId !== undefined) {
    const found = allowed.find((row) => row.id === locationId)
    if (!found) throw new ToolError(CANNOT_READ_LOCATION)
    return found
  }
  const fallback = defaultLocation(allowed)
  if (!fallback) throw new ToolError(`This token can read no location in ${household.name}.`)
  return fallback
}

/** The fields of an item that decide its unit, as `documents.ts` selects them. */
export interface UnitFields {
  targetUnit: string
  measurementUnit: string | null
  amountPerPackage: number | null
  packageUnitNames: readonly NamePair[]
  measurementUnitNames: readonly NamePair[]
}

/**
 * True when the item counts its amount in the measurement unit (grams, ml),
 * the same test `getCurrentQuantity` (`@p1i/types`) makes.
 */
export function tracksInMeasurement(item: UnitFields): boolean {
  return item.targetUnit === 'measurement' && !!item.measurementUnit && !!item.amountPerPackage
}

/**
 * The unit names of an amount ON HAND: the measurement unit when the item
 * counts in it, else the package unit.
 */
export function unitNames(item: UnitFields): LocalizedNames {
  return namesMap(tracksInMeasurement(item) ? item.measurementUnitNames : item.packageUnitNames)
}

/** The size of one package in the measurement unit, e.g. 500 g. */
export interface PackageSize {
  amount: number
  unit: LocalizedNames
}

/**
 * The size of one package: `amountPerPackage` in the measurement unit
 * names. `null` when the item lacks either one (no amount, an amount of 0,
 * or no measurement unit). It does not look at `targetUnit`: an item counted
 * in packages can still say how big a package is.
 */
export function packageSize(
  item: Pick<UnitFields, 'measurementUnit' | 'amountPerPackage' | 'measurementUnitNames'>,
): PackageSize | null {
  if (!item.measurementUnit || !item.amountPerPackage) return null
  return { amount: item.amountPerPackage, unit: namesMap(item.measurementUnitNames) }
}

/** `{ id, names }` of a vendor, or `null` for the "No vendor" cart. */
export interface VendorRef {
  id: string
  names: LocalizedNames
}

/**
 * A vendor with its description (notes plan PR 4): `list_vendors`, the
 * carts of `get_carts`, and the vendor `get_shopping_needs` was asked about.
 * The `vendors` and `carts` of each shopping line stay `VendorRef`, so a
 * long description is not repeated on every line.
 */
export interface VendorWithDescription extends VendorRef {
  description: string | null
}

/** An item as `documents.ts` selects it. */
export interface ItemQueryRow extends UnitFields {
  id: string
  names: NamePair[]
  /** Optional for small test fixtures; the query always selects it (notes plan PR 4). */
  description?: string | null
  vendorIds: string[] | null
  consumeAmount: number
  /** Optional for small test fixtures; the query selects both (catalog templates plan PR M1). */
  tagIds?: string[] | null
  links?: LinkQueryRow[] | null
  /** Optional for small test fixtures; the query selects it (catalog templates plan PR N1d). */
  nutrients?: ItemNutrientQueryRow[] | null
}

/** One `ItemNutrient` of an item, as `documents.ts` selects it. */
export interface ItemNutrientQueryRow {
  nutrientRef: string
  level: 'contains' | 'high' | 'declined'
  amount: number | null
  unit: string | null
  basis: string | null
  links: LinkQueryRow[]
}

/**
 * One `Link` as `documents.ts` selects it. `title` since catalog templates
 * plan PR L1b; optional for small test fixtures.
 */
export interface LinkQueryRow {
  url: string
  kind: string | null
  title?: string | null
}

/**
 * A link in a tool answer: always with a kind. `title` only when the link has
 * one: text a person in the household wrote (plan PR L1b).
 */
export interface LinkAnswer {
  url: string
  kind: string
  title?: string
}

/**
 * Each link with its kind (`wikidata`, `fdc`, ...). A stored link may have no
 * kind (the web reads it from the host), so a missing kind is read here with
 * `linkKindOf`: `other` for a host it does not know. A link with no title has
 * no `title` key, to keep the answer short.
 */
export function linkAnswers(links: readonly LinkQueryRow[] | null | undefined): LinkAnswer[] {
  return (links ?? []).map((link) => {
    const answer: LinkAnswer = { url: link.url, kind: link.kind ?? linkKindOf(link.url) }
    if (link.title) answer.title = link.title
    return answer
  })
}

/**
 * An item's tags, links and nutrients in a tool answer (catalog templates
 * design 9.5 and 10.14).
 */
export interface ItemTagsAndLinks {
  tagIds: string[]
  links: LinkAnswer[]
  /**
   * The item's nutrients (catalog templates plan PR N1d): the nutrient's ref
   * (`b:<key>` built-in, `h:<id>` the household's own; names in
   * list_nutrients), `contains` or `high`, the amount per 100 g or 100 mL when
   * known, and the sources. A `declined` row ("this food does not have it",
   * a refused suggestion) is never listed.
   */
  nutrients: ItemNutrientAnswer[]
}

export interface ItemNutrientAnswer {
  nutrientRef: string
  level: 'contains' | 'high'
  amount: number | null
  unit: string | null
  basis: string | null
  links: LinkAnswer[]
}

/** The item's nutrients, without the declined rows. */
export function itemNutrientsOf(rows: readonly ItemNutrientQueryRow[] | null | undefined): ItemNutrientAnswer[] {
  const answer: ItemNutrientAnswer[] = []
  for (const row of rows ?? []) {
    if (row.level === 'declined') continue
    answer.push({
      nutrientRef: row.nutrientRef,
      level: row.level,
      amount: row.amount,
      unit: row.unit,
      basis: row.basis,
      links: linkAnswers(row.links),
    })
  }
  return answer
}

/** The tags, links and nutrients of an item row; empty lists for a missing item. */
export function tagsAndLinks(
  item: Pick<ItemQueryRow, 'tagIds' | 'links' | 'nutrients'> | undefined,
): ItemTagsAndLinks {
  return {
    tagIds: item?.tagIds ?? [],
    links: linkAnswers(item?.links),
    nutrients: itemNutrientsOf(item?.nutrients),
  }
}

/** One cart row as `documents.ts` selects it. */
export interface CartItemQueryRow {
  id: string
  cartId: string
  itemId: string
  quantity: number
  // Optional in this type only so small test fixtures may leave them out;
  // the query always selects them. Missing reads as null.
  addedAt?: string | null
  updatedAt?: string | null
  addedBy?: PersonQueryRow | null
}

/** The carts and cart rows as `documents.ts` selects them. */
export interface CartsQueryResult {
  /** `description` and `links` are optional for small test fixtures; the query selects both. */
  allCarts: { id: string; description?: string | null; links?: LinkQueryRow[] | null }[]
  allCartItems: CartItemQueryRow[]
}

/** A GraphQL `PersonRef`, as `documents.ts` selects it. */
export interface PersonQueryRow {
  userId: string
  displayName: string
  deleted: boolean
}

/**
 * A person in a tool answer: who added a cart row, or who last wrote a note.
 * `deleted` is true when the account is deleted; the name is then the
 * stored one.
 */
export interface Person {
  id: string
  name: string
  deleted: boolean
}

/** A `PersonRef` as a tool answers it. `null` when the account row is gone. */
export function personOf(row: PersonQueryRow | null | undefined): Person | null {
  return row ? { id: row.userId, name: row.displayName, deleted: row.deleted } : null
}

/** Who added a cart row and when (2026-12-07). Null times: the row is older than that. */
export interface CartRowOrigin {
  addedBy: Person | null
  addedAt: string | null
  updatedAt: string | null
}

/**
 * Who added a cart row and when. `addedBy` is null when the person's
 * account row is gone. A null time means "unknown": the row was not
 * written since the times were added (2026-12-07).
 */
export function cartRowOrigin(row: CartItemQueryRow): CartRowOrigin {
  return {
    addedBy: personOf(row.addedBy),
    addedAt: row.addedAt ?? null,
    updatedAt: row.updatedAt ?? null,
  }
}

/** The kinds of a `LocationNote` (`NoteTargetKind` in GraphQL). */
export type NoteKind = 'LOCATION' | 'VENDOR' | 'SHELF' | 'RECIPE'

/** One `LocationNote`, as `documents.ts` selects it. */
export interface NoteQueryRow {
  locationId: string
  kind: NoteKind
  /** Null for the location note and for a "none" group (the No vendor cart). */
  targetId: string | null
  text: string
  updatedAt: string
  updatedBy: PersonQueryRow | null
}

/**
 * A note in a tool answer (notes plan PR 4; design 8.2): a short message
 * from the people at a location. `updatedBy` is null when the account row
 * is gone or the note came from a local backup.
 */
export interface NoteAnswer {
  text: string
  updatedAt: string
  updatedBy: Person | null
}

export function noteOf(row: NoteQueryRow): NoteAnswer {
  return { text: row.text, updatedAt: row.updatedAt, updatedBy: personOf(row.updatedBy) }
}

/**
 * The note of one target at one location, or `null`. It checks the
 * location too: the notes query reads one location, but a note of another
 * location must never be given as this one's.
 * `targetId: null` with kind `VENDOR` is the No vendor cart's note.
 */
export function findNote(
  notes: readonly NoteQueryRow[],
  locationId: string,
  kind: NoteKind,
  targetId: string | null,
): NoteAnswer | null {
  const row = notes.find((n) => n.locationId === locationId && n.kind === kind && n.targetId === targetId)
  return row ? noteOf(row) : null
}

/** A stock row as `documents.ts` selects it (`STOCK_FIELDS`). */
export interface StockQueryRow {
  id: string
  itemId: string
  /**
   * The row's location (interchangeable groups plan PR G2). `ITEM_STOCKS`
   * selects it. Optional in this type only so small test fixtures may leave
   * it out; missing reads as the location the tool read.
   */
  locationId?: string
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number
  isActive: boolean
  lastCheckedAt: string | null
}

/** `below_refill` (the app's "empty"), `at_refill` (the app's "low") or `ok`. */
export type NeedStatus = 'below_refill' | 'at_refill' | 'ok'

/**
 * The need and the amount on hand of one stock row, by the app's own rules
 * (`shoppingNeedOf`, `getCurrentQuantity` in `@p1i/types`). An inactive row
 * is `ok`: the app does not ask to buy it.
 */
export function stockNeedOf(
  stock: Omit<StockQueryRow, 'id'>,
  item: Pick<ItemQueryRow, 'targetUnit' | 'measurementUnit' | 'amountPerPackage' | 'consumeAmount'>,
): { status: NeedStatus; onHand: number } {
  const joined = {
    ...stock,
    targetUnit: item.targetUnit === 'measurement' ? ('measurement' as const) : ('package' as const),
    measurementUnit: item.measurementUnit ?? undefined,
    amountPerPackage: item.amountPerPackage ?? undefined,
    consumeAmount: item.consumeAmount,
  }
  return { status: shoppingNeedOf(joined) ?? 'ok', onHand: getCurrentQuantity(joined) }
}
