// The interchangeable group reads and writes (可互替群組; design
// docs/features/items/2026-12-26-interchangeable-groups-design.md, 3 and 5;
// plan PR G1a, tasks G1a.3 to G1a.6 and G1a.8).
//
// ── ROLES (owner answers GQ1 C and GQ3 A) ──
//
// | Field | Check |
// |---|---|
// | `itemGroups`, `itemGroupDeleteImpact` | `requireCatalogRole(ctx, 'member')` |
// | `itemGroupStocks` | `requireLocationRole(ctx, locationId, 'viewer')` (the tree is covered) |
// | every group and member write, "move the targets" and "give back" included | `requireCatalogRole(ctx, 'manager')` ONLY. It applies at every location, with no per-location role check: a group is household-wide catalog data, like item info, vendors, recipes and tags |
// | `setItemGroupStock` | `requireLocationRole(ctx, locationId, 'participant')`, the same rule as an item's target at one location (`upsertItemStock`) |
//
// Every id a write attaches goes through `requireCatalogIds` BEFORE the
// transaction (it reads with the global client).
//
// ── THE RACE GUARD (design 3.6) ──
//
// `lib/itemGroupGuard.ts`. A save of a group, a member row or a group stock
// row writes only while the stored `updatedAt` is still the `baseUpdatedAt`
// the screen showed: a conditional `updateMany` / `deleteMany` inside the
// transaction. Zero rows → `ITEM_GROUP_CHANGED`, and the whole transaction
// rolls back (the member stock rows of `setItemGroupStock` and the moved
// targets of `addItemGroupMembers` too). Never an upsert.
//
// ── LIVE UPDATES (design 6.1) ──
//
// After the commit, and only when something changed: `CATALOG` for every
// group and member write; `STOCK` at the locations whose stock or group stock
// rows changed ("move the targets", "give back", `setItemGroupStock`).
//
// ── NO ACTIVITY ROWS ──
//
// Catalog writes are not in the activity log (design 5), so nothing here
// calls `recordActivity`.
import { GraphQLError } from 'graphql'
import { isStockActive, roundToStep, STOCK_COUNT_LOG_KEY, stockCountChange } from '@p1i/types'
import { Prisma } from '@prisma/client'
import {
  householdOfLocation,
  requireCatalogIds,
  requireCatalogRole,
  requireLocationItems,
  requireLocationRole,
} from '../lib/authz.js'
import { namePairsOf, namesForWrite, unitNamesForWrite } from '../lib/catalogNames.js'
import { nonConsumableItemIds, notConsumableError } from '../lib/consumable.js'
import {
  baseTimeOf,
  ItemGroupLostRace,
  itemGroupChanged,
  requiredBaseTime,
} from '../lib/itemGroupGuard.js'
import { writeStock, type StockWrite } from '../lib/itemStockWrite.js'
import { descriptionForWrite } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { publishChange, publishHouseholdChange } from '../lib/publishChange.js'
import { type StockInput, toStockData } from '../lib/stockConversions.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { type Context, requireAuth } from '../context.js'
import type { ItemGroup, ItemGroupStock, Resolvers } from '../generated/graphql.js'
import { locationIdsAfterRoleCheck } from './itemStock.resolver.js'

/** `extensions.reason` when a member's "counts as" is not a number above 0. */
export const COUNTS_AS_NOT_POSITIVE = 'COUNTS_AS_NOT_POSITIVE'
/** `extensions.reason` when an item is already in another group (Q4); `extensions.groupId` names it. */
export const ITEM_IN_OTHER_GROUP = 'ITEM_IN_OTHER_GROUP'
/** `extensions.reason` when a group target or refill level is below 0 or not a number. */
export const ITEM_GROUP_AMOUNT_NEGATIVE = 'ITEM_GROUP_AMOUNT_NEGATIVE'

export type GroupRow = {
  id: string
  name: string
  names: unknown
  description: string | null
  unit: string | null
  unitNames: unknown
  householdId: string
  updatedAt: Date
}
export type MemberRow = { groupId: string; itemId: string; countsAs: number; order: number; updatedAt: Date }
export type GroupStockRow = {
  id: string
  groupId: string
  locationId: string
  isActive: boolean
  targetQuantity: number
  refillThreshold: number
  updatedAt: Date
}
type StockRow = {
  id: string
  itemId: string
  locationId: string
  isActive: boolean
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number
}

function badInput(message: string, reason?: string, extra: Record<string, unknown> = {}): GraphQLError {
  return new GraphQLError(message, {
    extensions: { code: 'BAD_USER_INPUT', ...(reason ? { reason } : {}), ...extra },
  })
}

function inOtherGroup(groupId: string | null): GraphQLError {
  return badInput('This item is already in another interchangeable group.', ITEM_IN_OTHER_GROUP, { groupId })
}

function prismaCodeOf(err: unknown): unknown {
  return typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined
}

function requirePositiveCountsAs(entries: readonly { itemId: string; countsAs: number }[]): void {
  const bad = entries.filter((e) => !(Number.isFinite(e.countsAs) && e.countsAs > 0)).map((e) => e.itemId)
  if (bad.length > 0) {
    throw badInput('"Counts as" must be a number above 0.', COUNTS_AS_NOT_POSITIVE, { itemIds: bad })
  }
}

function requireAmount(value: number | null | undefined, field: string): void {
  if (value == null) return
  if (!(Number.isFinite(value) && value >= 0)) {
    throw badInput(`${field} must be a number of 0 or more.`, ITEM_GROUP_AMOUNT_NEGATIVE, { field })
  }
}

function requireNoRepeats(ids: readonly string[]): void {
  if (new Set(ids).size !== ids.length) throw badInput('An item is listed twice.')
}

export function memberToGraphQL(row: MemberRow) {
  return {
    groupId: row.groupId,
    itemId: row.itemId,
    countsAs: row.countsAs,
    order: row.order,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function groupToGraphQL(row: GroupRow, members: readonly MemberRow[]): ItemGroup {
  return {
    id: row.id,
    name: row.name,
    names: namePairsOf(row.names),
    description: row.description,
    unit: row.unit,
    unitNames: namePairsOf(row.unitNames),
    members: members.map(memberToGraphQL),
    updatedAt: row.updatedAt.toISOString(),
  } as ItemGroup
}

export function groupStockToGraphQL(row: GroupStockRow): ItemGroupStock {
  return {
    id: row.id,
    groupId: row.groupId,
    locationId: row.locationId,
    isActive: row.isActive,
    targetQuantity: row.targetQuantity,
    refillThreshold: row.refillThreshold,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export const MEMBER_ORDER = [{ groupId: 'asc' }, { order: 'asc' }, { itemId: 'asc' }] as const

/** One group with its members, after a write. Two reads. */
async function readGroup(householdId: string, groupId: string): Promise<ItemGroup> {
  const row = (await prisma.itemGroup.findFirst({ where: { id: groupId, householdId } })) as GroupRow | null
  if (!row) throw itemGroupChanged()
  const members = (await prisma.itemGroupMember.findMany({
    where: { groupId },
    orderBy: [...MEMBER_ORDER],
  })) as MemberRow[]
  return groupToGraphQL(row, members)
}

/**
 * "Move the targets to the group" (design 3.2), at EVERY location, under the
 * catalog rule only (owner answer GQ1 C). For each stock row of the added
 * items that is active and has a target or a refill level: add (member
 * target × counts as) to the group target at that location, and the same for
 * the refill level; then set the member's own target and refill level to 0.
 * A target is not a count, so `lastCheckedAt` stays as it is.
 *
 * Queries: one stock read, one stock `updateMany`, one group stock read, one
 * `update` per location that already has a group row, one `createMany`.
 * Answers the locations whose rows changed.
 */
async function moveTargetsToItemGroup(
  tx: Prisma.TransactionClient,
  groupId: string,
  entries: readonly { itemId: string; countsAs: number }[],
): Promise<string[]> {
  const countsAsOf = new Map(entries.map((e) => [e.itemId, e.countsAs]))
  const stocks = (await tx.itemStock.findMany({
    where: { itemId: { in: [...countsAsOf.keys()] } },
  })) as StockRow[]
  const moving = stocks.filter((s) => isStockActive(s) && (s.targetQuantity > 0 || s.refillThreshold > 0))
  if (moving.length === 0) return []

  const add = new Map<string, { target: number; refill: number }>()
  for (const s of moving) {
    const countsAs = countsAsOf.get(s.itemId) ?? 0
    const sum = add.get(s.locationId) ?? { target: 0, refill: 0 }
    sum.target += s.targetQuantity * countsAs
    sum.refill += s.refillThreshold * countsAs
    add.set(s.locationId, sum)
  }
  await tx.itemStock.updateMany({
    where: { id: { in: moving.map((s) => s.id) } },
    data: { targetQuantity: 0, refillThreshold: 0 },
  })
  const locationIds = [...add.keys()]
  const existing = (await tx.itemGroupStock.findMany({
    where: { groupId, locationId: { in: locationIds } },
  })) as GroupStockRow[]
  for (const row of existing) {
    const sum = add.get(row.locationId)
    if (!sum) continue
    await tx.itemGroupStock.update({
      where: { id: row.id },
      data: { targetQuantity: { increment: sum.target }, refillThreshold: { increment: sum.refill } },
    })
  }
  const missing = locationIds.filter((id) => !existing.some((r) => r.locationId === id))
  if (missing.length > 0) {
    await tx.itemGroupStock.createMany({
      data: missing.map((locationId) => {
        const sum = add.get(locationId) ?? { target: 0, refill: 0 }
        return { groupId, locationId, isActive: true, targetQuantity: sum.target, refillThreshold: sum.refill }
      }),
    })
  }
  return locationIds
}

/**
 * "Give back" its share (design 3.4), at EVERY location, under the catalog
 * rule only (GQ1 C). At each location where the removed item is stocked,
 * active, with its own target 0, and the group has an active row with a
 * target above 0: the item gets the group target in its own unit (group
 * target ÷ counts as, rounded by `giveBackAmount`), and the same for the
 * refill level. The group rows do not change. Answers the locations whose
 * rows changed.
 */
/** The "give back" step: 0.1 (owner, 2026-12-28). */
const GIVE_BACK_STEP = 0.1

/**
 * Rounds a given-back amount to 0.1. A value above 0 never becomes 0: it
 * becomes at least 0.1, so a member never loses its target by rounding. 0
 * stays 0 (a group refill of 0 gives back a refill of 0).
 */
function giveBackAmount(value: number): number {
  if (value <= 0) return 0
  return Math.max(GIVE_BACK_STEP, roundToStep(value, GIVE_BACK_STEP))
}

async function giveBackItemGroupTargets(
  tx: Prisma.TransactionClient,
  member: MemberRow,
): Promise<string[]> {
  const stocks = (await tx.itemStock.findMany({ where: { itemId: member.itemId } })) as StockRow[]
  const candidates = stocks.filter((s) => isStockActive(s) && s.targetQuantity === 0)
  if (candidates.length === 0) return []
  const groupRows = (await tx.itemGroupStock.findMany({
    where: {
      groupId: member.groupId,
      locationId: { in: candidates.map((s) => s.locationId) },
      targetQuantity: { gt: 0 },
    },
  })) as GroupStockRow[]
  const changed: string[] = []
  for (const row of groupRows) {
    if (!isStockActive(row)) continue
    const stock = candidates.find((s) => s.locationId === row.locationId)
    if (!stock) continue
    await tx.itemStock.updateMany({
      where: { id: stock.id },
      data: {
        targetQuantity: giveBackAmount(row.targetQuantity / member.countsAs),
        refillThreshold: giveBackAmount(row.refillThreshold / member.countsAs),
      },
    })
    changed.push(row.locationId)
  }
  return changed
}

/** Turns the guard's lost race and the unique index into the reasons people see. */
function mapWriteError(err: unknown): never {
  if (err instanceof ItemGroupLostRace) throw itemGroupChanged()
  if (prismaCodeOf(err) === 'P2002') {
    // A race the read did not see: the item went into a group in between.
    throw inOtherGroup(null)
  }
  // P2003 / P2025: the group was deleted after `requireCatalogIds` passed.
  if (prismaCodeOf(err) === 'P2003' || prismaCodeOf(err) === 'P2025') throw itemGroupChanged()
  throw err
}

async function publishGroupWrite(ctx: Context, householdId: string, stockLocationIds: readonly string[]) {
  await publishHouseholdChange(ctx, ['CATALOG'], householdId)
  if (stockLocationIds.length > 0) {
    await publishChange(
      ctx,
      ['STOCK'],
      [...new Set(stockLocationIds)].map((locationId) => ({ locationId, householdId })),
    )
  }
}

export const itemGroupResolvers: Pick<Resolvers, 'Query' | 'Mutation'> = {
  Query: {
    itemGroups: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const groups = (await prisma.itemGroup.findMany({
        where: { householdId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      })) as GroupRow[]
      if (groups.length === 0) return []
      const members = (await prisma.itemGroupMember.findMany({
        where: { group: { householdId } },
        orderBy: [...MEMBER_ORDER],
      })) as MemberRow[]
      return groups.map((g) => groupToGraphQL(g, members.filter((m) => m.groupId === g.id)))
    },

    // One role check on `locationId`; it covers the tree below it (a role on
    // a sub-location is the role on its top). The same as `itemStocks`.
    itemGroupStocks: async (_, { locationId, includeSubLocations }, ctx) => {
      const locationIds = await locationIdsAfterRoleCheck(
        requireLocationRole(ctx, locationId, 'viewer'),
        locationId,
        includeSubLocations,
      )
      const rows = (await prisma.itemGroupStock.findMany({
        where: { locationId: locationIds.length === 1 ? locationIds[0] : { in: locationIds } },
      })) as GroupStockRow[]
      return rows.map(groupStockToGraphQL)
    },

    itemGroupDeleteImpact: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      await requireCatalogIds(ctx, householdId, 'itemGroup', [id])
      const stocks = (await prisma.itemGroupStock.findMany({
        where: { groupId: id, targetQuantity: { gt: 0 } },
      })) as GroupStockRow[]
      const lines = (await prisma.recipeGroupLine.findMany({ where: { groupId: id } })) as {
        recipeId: string
      }[]
      return {
        locationIds: [...new Set(stocks.filter((s) => isStockActive(s)).map((s) => s.locationId))].sort(),
        recipeIds: [...new Set(lines.map((l) => l.recipeId))].sort(),
      }
    },
  },

  Mutation: {
    createItemGroup: async (_, { names, description, unitNames }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const nameWrite = namesForWrite({ names })
      if (!nameWrite) throw badInput('A group needs a name.')
      const row = (await prisma.itemGroup.create({
        data: {
          ...nameWrite,
          ...descriptionForWrite({ description }),
          ...(unitNamesForWrite('unit', { names: unitNames ?? [] }) ?? {}),
          householdId,
        },
      })) as GroupRow
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return groupToGraphQL(row, [])
    },

    updateItemGroup: async (_, { id, baseUpdatedAt, names, description, unitNames }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const base = requiredBaseTime(baseUpdatedAt)
      await requireCatalogIds(ctx, householdId, 'itemGroup', [id])
      let changed = false
      try {
        changed = await prisma.$transaction(async (tx) => {
          const stored = (await tx.itemGroup.findFirst({ where: { id, householdId } })) as GroupRow | null
          if (!stored || stored.updatedAt.getTime() !== base.getTime()) throw new ItemGroupLostRace()
          const data = {
            ...(namesForWrite({ names }) ?? {}),
            ...descriptionForWrite({ description, stored: stored.description }),
            ...(unitNamesForWrite('unit', { names: unitNames }) ?? {}),
          }
          if (Object.keys(data).length === 0) return false
          const { count } = await tx.itemGroup.updateMany({
            where: { id, householdId, updatedAt: stored.updatedAt },
            data,
          })
          if (count === 0) throw new ItemGroupLostRace()
          return true
        })
      } catch (err) {
        mapWriteError(err)
      }
      if (changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return readGroup(householdId, id)
    },

    deleteItemGroup: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // Members, group stock rows and recipe group lines go by cascade.
      const { count } = await prisma.itemGroup.deleteMany({ where: { id, householdId } })
      if (count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return count > 0
    },

    addItemGroupMembers: async (_, { groupId, members, moveTargets }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const itemIds = members.map((m) => m.itemId)
      requireNoRepeats(itemIds)
      requirePositiveCountsAs(members)
      const fromBase = new Map<string, number>()
      for (const m of members) {
        if (m.fromGroupId == null) continue
        fromBase.set(m.itemId, requiredBaseTime(m.fromBaseUpdatedAt).getTime())
      }
      const fromGroupIds = members.flatMap((m) => (m.fromGroupId == null ? [] : [m.fromGroupId]))
      await requireCatalogIds(ctx, householdId, 'itemGroup', [groupId, ...fromGroupIds])
      await requireCatalogIds(ctx, householdId, 'item', itemIds)
      const blocked = await nonConsumableItemIds(householdId, itemIds)
      if (blocked.size > 0) throw notConsumableError([...blocked])

      let result: { changed: boolean; stockLocationIds: string[] } = { changed: false, stockLocationIds: [] }
      try {
        result = await prisma.$transaction(async (tx) => {
          const rows = (await tx.itemGroupMember.findMany({
            where: { OR: [{ groupId }, { itemId: { in: itemIds } }] },
          })) as MemberRow[]
          const inThisGroup = new Set(rows.filter((r) => r.groupId === groupId).map((r) => r.itemId))
          const moving: MemberRow[] = []
          const adding: { itemId: string; countsAs: number }[] = []
          for (const entry of members) {
            // Already in this group: nothing is written for it (design 3.6, rule 5).
            if (inThisGroup.has(entry.itemId)) continue
            const other = rows.find((r) => r.itemId === entry.itemId && r.groupId !== groupId)
            if (other) {
              // "Move here" only when the person named that group (design 4.1).
              if (entry.fromGroupId !== other.groupId) throw inOtherGroup(other.groupId)
              if (other.updatedAt.getTime() !== fromBase.get(entry.itemId)) throw new ItemGroupLostRace()
              moving.push(other)
            }
            adding.push({ itemId: entry.itemId, countsAs: entry.countsAs })
          }
          if (moving.length > 0) {
            const { count } = await tx.itemGroupMember.deleteMany({
              where: {
                OR: moving.map((m) => ({ groupId: m.groupId, itemId: m.itemId, updatedAt: m.updatedAt })),
              },
            })
            if (count !== moving.length) throw new ItemGroupLostRace()
          }
          if (adding.length === 0) return { changed: false, stockLocationIds: [] }
          const top = rows.filter((r) => r.groupId === groupId).reduce((max, r) => Math.max(max, r.order), -1)
          await tx.itemGroupMember.createMany({
            data: adding.map((a, index) => ({
              groupId,
              itemId: a.itemId,
              countsAs: a.countsAs,
              order: top + 1 + index,
            })),
          })
          const stockLocationIds = moveTargets ? await moveTargetsToItemGroup(tx, groupId, adding) : []
          return { changed: true, stockLocationIds }
        }, LONG_TRANSACTION)
      } catch (err) {
        mapWriteError(err)
      }
      if (result.changed) await publishGroupWrite(ctx, householdId, result.stockLocationIds)
      return readGroup(householdId, groupId)
    },

    removeItemGroupMember: async (_, { groupId, itemId, baseUpdatedAt, giveBackTargets }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const base = requiredBaseTime(baseUpdatedAt)
      await requireCatalogIds(ctx, householdId, 'itemGroup', [groupId])
      let stockLocationIds: string[] = []
      try {
        stockLocationIds = await prisma.$transaction(async (tx) => {
          const member = (await tx.itemGroupMember.findUnique({
            where: { groupId_itemId: { groupId, itemId } },
          })) as MemberRow | null
          if (!member || member.updatedAt.getTime() !== base.getTime()) throw new ItemGroupLostRace()
          const { count } = await tx.itemGroupMember.deleteMany({
            where: { groupId, itemId, updatedAt: member.updatedAt },
          })
          if (count === 0) throw new ItemGroupLostRace()
          return giveBackTargets ? giveBackItemGroupTargets(tx, member) : []
        }, LONG_TRANSACTION)
      } catch (err) {
        mapWriteError(err)
      }
      await publishGroupWrite(ctx, householdId, stockLocationIds)
      return readGroup(householdId, groupId)
    },

    updateItemGroupMember: async (_, { groupId, itemId, baseUpdatedAt, countsAs }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const base = requiredBaseTime(baseUpdatedAt)
      requirePositiveCountsAs([{ itemId, countsAs }])
      await requireCatalogIds(ctx, householdId, 'itemGroup', [groupId])
      // One conditional statement: no transaction needed.
      const { count } = await prisma.itemGroupMember.updateMany({
        where: { groupId, itemId, updatedAt: base },
        data: { countsAs },
      })
      if (count === 0) throw itemGroupChanged()
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return readGroup(householdId, groupId)
    },

    reorderItemGroupMembers: async (_, { groupId, members }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      requireNoRepeats(members.map((m) => m.itemId))
      const bases = members.map((m) => ({ itemId: m.itemId, base: requiredBaseTime(m.baseUpdatedAt) }))
      await requireCatalogIds(ctx, householdId, 'itemGroup', [groupId])
      if (bases.length > 0) {
        try {
          await prisma.$transaction(async (tx) => {
            // Every row carries its own base (plan decision P9): a reorder is
            // never a new "last save wins". Any stale row refuses the whole
            // reorder, and the rows written before it roll back.
            for (const [index, entry] of bases.entries()) {
              const { count } = await tx.itemGroupMember.updateMany({
                where: { groupId, itemId: entry.itemId, updatedAt: entry.base },
                data: { order: index },
              })
              if (count === 0) throw new ItemGroupLostRace()
            }
          }, LONG_TRANSACTION)
        } catch (err) {
          mapWriteError(err)
        }
        await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      }
      return readGroup(householdId, groupId)
    },

    setItemGroupStock: async (
      _,
      { groupId, locationId, baseUpdatedAt, isActive, targetQuantity, refillThreshold, memberStocks },
      ctx,
    ) => {
      const userId = requireAuth(ctx)
      // The location rule, like an item's target at one location (GQ3 A).
      await requireLocationRole(ctx, locationId, 'participant')
      requireAmount(targetQuantity, 'targetQuantity')
      requireAmount(refillThreshold, 'refillThreshold')
      const baseTime = baseTimeOf(baseUpdatedAt)
      const householdId = await householdOfLocation(locationId)
      await requireCatalogIds(ctx, householdId, 'itemGroup', [groupId])
      const stocks = memberStocks ?? []
      const memberIds = stocks.map((m) => m.itemId)
      requireNoRepeats(memberIds)
      await requireLocationItems(ctx, locationId, memberIds)

      const fields: { isActive?: boolean; targetQuantity?: number; refillThreshold?: number } = {}
      if (isActive != null) fields.isActive = isActive
      if (targetQuantity != null) fields.targetQuantity = targetQuantity
      if (refillThreshold != null) fields.refillThreshold = refillThreshold

      let result: { row: GroupStockRow | null; changed: boolean; logged: boolean }
      try {
        result = await prisma.$transaction(async (tx) => {
          const existing = (await tx.itemGroupStock.findUnique({
            where: { groupId_locationId: { groupId, locationId } },
          })) as GroupStockRow | null
          const storedTime = existing ? existing.updatedAt.getTime() : null
          if (storedTime !== baseTime) throw new ItemGroupLostRace()

          let row = existing
          let changed = false
          if (existing) {
            const differs = (Object.keys(fields) as (keyof typeof fields)[]).some(
              (key) => fields[key] !== existing[key],
            )
            if (differs) {
              const { count } = await tx.itemGroupStock.updateMany({
                where: { id: existing.id, updatedAt: existing.updatedAt },
                data: fields,
              })
              if (count === 0) throw new ItemGroupLostRace()
              row = (await tx.itemGroupStock.findUnique({ where: { id: existing.id } })) as GroupStockRow
              changed = true
            }
          } else {
            // `baseUpdatedAt: null`: there was no row. A create that hits the
            // unique index (someone made it in between) is the same race.
            row = (await tx.itemGroupStock.create({
              data: {
                groupId,
                locationId,
                isActive: fields.isActive ?? true,
                targetQuantity: fields.targetQuantity ?? 0,
                refillThreshold: fields.refillThreshold ?? 0,
              },
            })) as GroupStockRow
            changed = true
          }

          // The members' stock at the same location, in the SAME transaction
          // (design 4.3). A stock count like `upsertItemStock`: an amount sets
          // `lastCheckedAt` (M1, M2), and a changed total writes one
          // `stockCount` log row per item.
          let logged = false
          if (stocks.length > 0) {
            await tx.$queryRaw`SELECT id FROM "ItemStock" WHERE "locationId" = ${locationId} AND "itemId" IN (${Prisma.join(memberIds)}) FOR UPDATE`
            const before = (await tx.itemStock.findMany({
              where: { locationId, itemId: { in: memberIds } },
            })) as StockRow[]
            const items = (await tx.item.findMany({
              where: { id: { in: memberIds }, householdId },
              select: { id: true, amountPerPackage: true },
            })) as { id: string; amountPerPackage: number | null }[]
            const now = new Date()
            const logs: Prisma.InventoryLogCreateManyInput[] = []
            for (const entry of stocks) {
              const input = entry.stock as StockInput
              const counted = input.packedQuantity != null || input.unpackedQuantity != null
              const data: StockWrite = { ...toStockData(input), ...(counted ? { lastCheckedAt: now } : {}) }
              const saved = await writeStock(entry.itemId, locationId, data, tx)
              const change = stockCountChange(
                before.find((s) => s.itemId === entry.itemId) ?? null,
                saved,
                items.find((i) => i.id === entry.itemId)?.amountPerPackage,
              )
              if (change) {
                logs.push({
                  itemId: entry.itemId,
                  locationId,
                  userId,
                  delta: change.delta,
                  quantity: change.quantity,
                  occurredAt: now,
                  logKey: STOCK_COUNT_LOG_KEY,
                })
              }
            }
            if (logs.length > 0) {
              await tx.inventoryLog.createMany({ data: logs })
              logged = true
            }
            changed = true
          }
          return { row, changed, logged }
        }, LONG_TRANSACTION)
      } catch (err) {
        if (err instanceof ItemGroupLostRace || prismaCodeOf(err) === 'P2002') throw itemGroupChanged()
        if (prismaCodeOf(err) === 'P2003') throw itemGroupChanged()
        throw err
      }
      if (result.changed) {
        await publishChange(ctx, result.logged ? ['STOCK', 'LOG'] : ['STOCK'], [{ locationId }])
      }
      if (!result.row) throw itemGroupChanged()
      return groupStockToGraphQL(result.row)
    },
  },
}

