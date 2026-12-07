import type { DocumentNode } from 'graphql'
import { fromNamePairs, type LocalizedNames } from '@p1i/types'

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
  myRole: string | null
  lastVisitedAt: string | null
}

/** The household as `documents.ts` selects it. */
export interface HouseholdRow {
  id: string
  name: string
  stockFreshDays: number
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

/** An item as `documents.ts` selects it. */
export interface ItemQueryRow extends UnitFields {
  id: string
  names: NamePair[]
  vendorIds: string[] | null
  consumeAmount: number
}

/** The carts and cart rows as `documents.ts` selects them. */
export interface CartsQueryResult {
  allCarts: { id: string }[]
  allCartItems: { id: string; cartId: string; itemId: string; quantity: number }[]
}
