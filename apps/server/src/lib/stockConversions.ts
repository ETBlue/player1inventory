import type { Prisma } from '@prisma/client'
import type { Context } from '../context.js'
import { requireLocationItems, requireLocationRole } from './authz.js'
import { writeStock } from './itemStockWrite.js'

/**
 * ══════════════════════════════════════════════════════════════════════════
 * STOCK CONVERSIONS: one item's numbers at several locations, in one write.
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Two mutations send a list of `UnitSwitchStockConversionInput`:
 *
 * | Mutation | When |
 * |---|---|
 * | `applyUnitSwitch` (resolvers/itemStock.resolver.ts) | a unit switch, or Consumable turned off on the item page or in quick edit |
 * | `applyShelfFilterPicks` (resolvers/shelf.resolver.ts) | "Mark as not consumable" in a filter shelf's picks dialog |
 *
 * Both use the helpers here, so the location rule and the write cannot drift
 * apart (design decision C26, docs/features/shelf/2026-12-01-shelf-filter-
 * consumable-design.md). Moved out of `applyUnitSwitch` with no change of
 * behaviour; its tests are the proof.
 */

// The five state fields and the `isActive` switch, all optional on input. A
// key absent from `input` is left untouched on an existing row — this is a
// merge, not a replace.
export type StockInput = {
  targetQuantity?: number | null
  refillThreshold?: number | null
  packedQuantity?: number | null
  unpackedQuantity?: number | null
  dueDate?: string | null
  isActive?: boolean | null
}

// Narrower than `StockWrite`: every number here is a plain number, never
// Prisma's `{ increment: n }` form. That matters because `applyUnitSwitch`
// spreads this result into an `itemStock.create`, where a column typed
// `number` cannot take the increment object. `StockData` is still assignable
// to `StockWrite`, so `writeStock` takes it unchanged.
export type StockData = {
  targetQuantity?: number
  refillThreshold?: number
  packedQuantity?: number
  unpackedQuantity?: number
  dueDate?: Date | null
  isActive?: boolean
}

/**
 * The `writeStock` data for one GraphQL `ItemStockInput`. `upsertItemStock`
 * uses it too. Moved here from resolvers/itemStock.resolver.ts (shelf PR A,
 * task A.3), unchanged.
 */
export function toStockData(input: StockInput): StockData {
  const data: StockData = {}
  if (input.targetQuantity != null) data.targetQuantity = input.targetQuantity
  if (input.refillThreshold != null) data.refillThreshold = input.refillThreshold
  if (input.packedQuantity != null) data.packedQuantity = input.packedQuantity
  if (input.unpackedQuantity != null) data.unpackedQuantity = input.unpackedQuantity
  if ('dueDate' in input) data.dueDate = input.dueDate ? new Date(input.dueDate) : null
  // Only a boolean is copied. `null` means "leave it", like a missing key:
  // the column is NOT NULL, so Prisma would refuse a `null`.
  if (typeof input.isActive === 'boolean') data.isActive = input.isActive
  return data
}

/** One location's numbers after the change (GraphQL `UnitSwitchStockConversionInput`). */
export type StockConversion = {
  locationId: string
  quantities: StockInput
}

/**
 * ── AUTHORIZATION: every location, before anything is written ────────────
 *
 * The conversions name several locations. Decided 2026-09-20: if the caller
 * lacks `participant` on ANY of them, the whole mutation fails with FORBIDDEN
 * and nothing changes.
 *
 * Converting only the locations the caller may write would leave the item in
 * mixed units across locations — the exact corruption the transaction exists
 * to prevent, just authorized rather than accidental.
 *
 * Call it BEFORE the transaction opens, so a refusal has written nothing even
 * if rollback were broken.
 *
 * Since households H3a task 3.5 this can fire: a household member may hold
 * `viewer` on one of the named locations.
 *
 * Each location must also be a location of the ITEM's household
 * (`requireLocationItems`, lib/authz.ts). With the caller's catalog check,
 * that keeps the item, its stock rows and its recipes in one household.
 */
export async function requireStockConversions(
  ctx: Context,
  itemId: string,
  conversions: readonly StockConversion[],
): Promise<void> {
  for (const conversion of conversions) {
    await requireLocationRole(ctx, conversion.locationId, 'participant')
    await requireLocationItems(ctx, conversion.locationId, [itemId])
  }
}

/**
 * Write EVERY named location, not just one. The conversion factor
 * (`amountPerPackage`) is global, so every stocked location converts by it.
 *
 * `tx` is required, not optional, and passed to `writeStock` as its fourth
 * argument. `writeStock` defaults to the module-level `prisma`, so a write
 * without it would run OUTSIDE the caller's transaction, survive a rollback,
 * and leave `Item` on the new settings with a location still holding the old
 * numbers.
 *
 * This loop held its own `tx.itemStock.upsert` until cloud locations PR 5
 * task 3 — a third copy of the same upsert, with its own hand-written list of
 * the five zero defaults — because `writeStock` took no client parameter then.
 */
export async function writeStockConversions(
  tx: Prisma.TransactionClient,
  itemId: string,
  conversions: readonly StockConversion[],
): Promise<void> {
  for (const conversion of conversions) {
    await writeStock(itemId, conversion.locationId, toStockData(conversion.quantities), tx)
  }
}
