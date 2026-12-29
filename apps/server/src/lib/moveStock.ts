// `moveStock`: move an amount of one item's stock from one location to
// another, with its date (move stock design
// docs/features/locations/2026-12-28-move-stock-design.md, sections 2 to 4
// and 6; plan 2026-12-29-move-stock-plan.md, PR M1).
//
// | Step | Queries in a row |
// |---|---|
// | the role at both places and their households (`requireLocationsInOneHousehold`) | 1 |
// | the item check, both stock rows, the item, the location names, the purchase dates: sent together | 1 |
// | the transaction: BEGIN, the first row, the second row, the two logs, COMMIT | 5 |
//
// Every refusal comes BEFORE the transaction, except a row that changed
// after it was read: the guarded write then matches no row, the transaction
// rolls back, and the answer is `STOCK_CHANGED`. Never "last save wins".
import { GraphQLError } from 'graphql'
import type { Prisma, ItemStock as PrismaItemStock } from '@prisma/client'
import {
  getPackedTotal,
  MOVE_LOG_KEY,
  movedStockDate,
  type MoveDateChoice,
  type MoveInLogParams,
  type MoveOutLogParams,
} from '@p1i/types'
import { requireAuth, type Context } from '../context.js'
import { requireCatalogIds, requireLocationsInOneHousehold } from './authz.js'
import { baseTimeOf } from './itemGroupGuard.js'
import { prisma } from './prisma.js'
import { lastPurchaseDatesAt, purchaseKey } from './purchaseDates.js'
import { LONG_TRANSACTION } from './transactionLimits.js'

/** `extensions.reason` of each refusal (design 2.1, 2.2 and 4). */
export const MOVE_REASONS = {
  INVALID_AMOUNT: 'INVALID_AMOUNT',
  NOTHING_TO_MOVE: 'NOTHING_TO_MOVE',
  SAME_LOCATION: 'SAME_LOCATION',
  NOT_ENOUGH_STOCK: 'NOT_ENOUGH_STOCK',
  STOCK_CHANGED: 'STOCK_CHANGED',
} as const

export type MoveStockArgs = {
  itemId: string
  fromLocationId: string
  toLocationId: string
  packedQuantity: number
  unpackedQuantity: number
  fromBaseUpdatedAt: string
  toBaseUpdatedAt?: string | null
  dateChoice?: MoveDateChoice | null
  newTargetQuantity?: number | null
  newRefillThreshold?: number | null
  makeActive?: boolean | null
}

function refuse(reason: string, message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', reason } })
}

export function stockChanged(): GraphQLError {
  return refuse(MOVE_REASONS.STOCK_CHANGED, 'The stock changed after it was loaded. Check it and move again.')
}

function isAmount(value: number): boolean {
  return Number.isFinite(value) && value >= 0
}

/** The input checks that need no query (design 2.1 and 2.2). */
function checkInput(input: MoveStockArgs): void {
  const amounts = [input.packedQuantity, input.unpackedQuantity]
  const settings = [input.newTargetQuantity, input.newRefillThreshold].filter((v): v is number => v != null)
  if (![...amounts, ...settings].every(isAmount)) {
    throw refuse(MOVE_REASONS.INVALID_AMOUNT, 'Amounts must be numbers of 0 or more.')
  }
  if (input.packedQuantity === 0 && input.unpackedQuantity === 0) {
    throw refuse(MOVE_REASONS.NOTHING_TO_MOVE, 'Set an amount to move.')
  }
  if (input.fromLocationId === input.toLocationId) {
    throw refuse(MOVE_REASONS.SAME_LOCATION, 'The two locations are the same.')
  }
}

const sameTime = (row: PrismaItemStock, base: number) => row.updatedAt.getTime() === base

function holds(row: PrismaItemStock | undefined): boolean {
  return row !== undefined && (row.packedQuantity > 0 || row.unpackedQuantity > 0)
}

/**
 * Prisma's "no row matched" (P2025: a guarded `update` found another
 * `updatedAt`) or "this row already exists" (P2002: the target row was
 * created by someone else after the read).
 */
function isLostRace(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code
  return code === 'P2025' || code === 'P2002'
}

export async function moveStock(
  ctx: Context,
  input: MoveStockArgs,
): Promise<{ from: PrismaItemStock; to: PrismaItemStock }> {
  const userId = requireAuth(ctx)
  checkInput(input)
  const fromBase = baseTimeOf(input.fromBaseUpdatedAt)
  const toBase = baseTimeOf(input.toBaseUpdatedAt)
  if (fromBase === null) throw new GraphQLError('fromBaseUpdatedAt is required.', { extensions: { code: 'BAD_USER_INPUT' } })
  const { itemId, fromLocationId: fromId, toLocationId: toId } = input

  // Round 1: `participant` at both places, in one household (design 2.1).
  const householdId = await requireLocationsInOneHousehold(ctx, [fromId, toId], 'participant')

  // Round 2, sent together. The item check decides first: if it refuses,
  // the reads are dropped unused.
  const [itemCheck, reads] = await Promise.allSettled([
    requireCatalogIds(ctx, householdId, 'item', [itemId]),
    Promise.all([
      prisma.itemStock.findMany({ where: { itemId, locationId: { in: [fromId, toId] } } }),
      prisma.item.findUnique({ where: { id: itemId }, select: { amountPerPackage: true, expirationMode: true } }),
      prisma.location.findMany({ where: { id: { in: [fromId, toId] } }, select: { id: true, name: true } }),
      lastPurchaseDatesAt([itemId], [fromId, toId]),
    ]),
  ])
  if (itemCheck.status === 'rejected') throw itemCheck.reason
  if (reads.status === 'rejected') throw reads.reason
  const [rows, item, locations, purchases] = reads.value
  if (!item) throw stockChanged()
  const source = rows.find((r) => r.locationId === fromId)
  const target = rows.find((r) => r.locationId === toId)

  // The rows must be the ones the dialog showed (design 4).
  if (!source || !sameTime(source, fromBase)) throw stockChanged()
  if (toBase === null ? target !== undefined : !target || !sameTime(target, toBase)) throw stockChanged()
  if (input.packedQuantity > source.packedQuantity || input.unpackedQuantity > source.unpackedQuantity) {
    throw refuse(MOVE_REASONS.NOT_ENOUGH_STOCK, 'There is not that much stock to move.')
  }

  // The date the target gets (design 2.3). The server works it out from the
  // dates it read, never from a date the web sends.
  const dateInput = { targetHolds: holds(target), choice: input.dateChoice ?? null }
  const dueDate =
    item.expirationMode === 'date'
      ? movedStockDate({ ...dateInput, targetDate: target?.dueDate ?? null, movedDate: source.dueDate })
      : undefined
  const purchasedAt =
    item.expirationMode === 'days_from_purchase'
      ? movedStockDate({
          ...dateInput,
          targetDate: purchases.get(purchaseKey(itemId, toId)) ?? null,
          movedDate: purchases.get(purchaseKey(itemId, fromId)) ?? null,
        })
      : null

  const now = new Date()
  const perPackage = item.amountPerPackage != null ? { amountPerPackage: item.amountPerPackage } : {}
  const totalOf = (packedQuantity: number, unpackedQuantity: number) =>
    getPackedTotal({ packedQuantity, unpackedQuantity, ...perPackage })
  const moved = totalOf(input.packedQuantity, input.unpackedQuantity)
  const sourceAfter = {
    packedQuantity: source.packedQuantity - input.packedQuantity,
    unpackedQuantity: source.unpackedQuantity - input.unpackedQuantity,
  }
  const targetAfter = {
    packedQuantity: (target?.packedQuantity ?? 0) + input.packedQuantity,
    unpackedQuantity: (target?.unpackedQuantity ?? 0) + input.unpackedQuantity,
  }
  const nameOf = (id: string) => locations.find((l) => l.id === id)?.name ?? ''
  const outParams: MoveOutLogParams = { toLocationId: toId, toLocationName: nameOf(toId) }
  const inParams: MoveInLogParams = {
    fromLocationId: fromId,
    fromLocationName: nameOf(fromId),
    ...(purchasedAt ? { purchasedAt: purchasedAt.toISOString() } : {}),
  }

  const writeSource = (tx: Prisma.TransactionClient) =>
    tx.itemStock.update({
      where: { itemId_locationId: { itemId, locationId: fromId }, updatedAt: new Date(fromBase) },
      data: { ...sourceAfter, lastCheckedAt: now },
    })
  const writeTarget = (tx: Prisma.TransactionClient) =>
    toBase === null
      ? tx.itemStock.create({
          data: {
            itemId,
            locationId: toId,
            ...targetAfter,
            targetQuantity: input.newTargetQuantity ?? 0,
            refillThreshold: input.newRefillThreshold ?? 0,
            dueDate: dueDate ?? null,
            isActive: true,
            lastCheckedAt: now,
          },
        })
      : tx.itemStock.update({
          where: { itemId_locationId: { itemId, locationId: toId }, updatedAt: new Date(toBase) },
          data: {
            ...targetAfter,
            ...(dueDate !== undefined ? { dueDate } : {}),
            ...(input.makeActive ? { isActive: true } : {}),
            lastCheckedAt: now,
          },
        })

  try {
    return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // The two rows in order of `locationId`, whichever is the source
      // (design 4, *Lock order*): two moves in opposite directions at the
      // same moment then lock the rows in the same order, and never wait for
      // each other.
      let from: PrismaItemStock
      let to: PrismaItemStock
      if (fromId < toId) {
        from = await writeSource(tx)
        to = await writeTarget(tx)
      } else {
        to = await writeTarget(tx)
        from = await writeSource(tx)
      }
      // Both in PACKAGES, like every log row (design 3.1). `quantity` is the
      // on-hand total after the move.
      await tx.inventoryLog.createMany({
        data: [
          {
            itemId,
            locationId: fromId,
            userId,
            delta: -moved,
            quantity: totalOf(sourceAfter.packedQuantity, sourceAfter.unpackedQuantity),
            occurredAt: now,
            logKey: MOVE_LOG_KEY,
            logParams: outParams as unknown as Prisma.InputJsonValue,
          },
          {
            itemId,
            locationId: toId,
            userId,
            delta: moved,
            quantity: totalOf(targetAfter.packedQuantity, targetAfter.unpackedQuantity),
            occurredAt: now,
            logKey: MOVE_LOG_KEY,
            logParams: inParams as unknown as Prisma.InputJsonValue,
          },
        ],
      })
      // No `recordActivity`: no stock write records one (design 3.3).
      return { from, to }
    }, LONG_TRANSACTION)
  } catch (err) {
    if (isLostRace(err)) throw stockChanged()
    throw err
  }
}
