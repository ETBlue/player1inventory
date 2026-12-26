// The vendor category review (vendor categories design 2026-12-19, 4.3, 5.2,
// 5.3 and 7; plan PR VC1b, task VC1b.2). The MCP writer,
// `suggest_vendor_categories`, is `createVendorCategorySuggestions` in
// lib/vendorCategorySuggestions.ts.
//
// | Field | Role | Writes | Activity |
// |---|---|---|---|
// | `vendorCategorySuggestions(state)` | `member` | nothing | none |
// | `addVendorCategories(entries)` | `manager` | appends each key to its vendor's `categories` (`vendorCategoriesForWrite`); deletes the PENDING rows of the keys the vendors now have; skips `NOT_FOUND`, `CATEGORY_INVALID`, `ALREADY_SET` | VENDOR_CATEGORIES_ADDED `{ count }`, last |
// | `rejectVendorCategories(entries)` | `manager` | a pending row becomes `rejected`; no row → a new `template` row, `rejected`; a rejected row stays | none |
// | `restoreVendorCategorySuggestions(ids)` | `manager` | a rejected `agent` row becomes `pending` (deleted when its vendor has the key now); a rejected `template` row is deleted | none |
// | `deleteVendorCategorySuggestions(ids)` | `manager` | deletes REJECTED rows only | none |
//
// ONE add path and ONE reject path serve both sources (plan, *What the
// design got wrong*): the key is the vendor and the category for both.
//
// Every vendor id an entry names goes through `requireCatalogIds` BEFORE the
// transaction (another household's id refuses the call). Row ids are read
// with a `householdId` filter, so another household's row is simply not
// found.
//
// Every write that changed something publishes one household-level `CATALOG`
// event AFTER the commit.
import { isVendorCategory } from '@p1i/types'
import { Prisma } from '@prisma/client'
import { requireAuth } from '../context.js'
import type { Resolvers, VendorCategorySuggestion } from '../generated/graphql.js'
import { accountNameOf } from '../lib/accountNameBatch.js'
import { recordActivity } from '../lib/activity.js'
import { requireCatalogIds, requireCatalogRole } from '../lib/authz.js'
import { badInput } from '../lib/nameSuggestions.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { vendorCategoriesForWrite } from '../lib/vendorCategories.js'
import {
  entryKey,
  MAX_VENDOR_CATEGORY_IDS,
  type VendorCategorySuggestionRow,
  vendorCategoriesOf,
} from '../lib/vendorCategorySuggestions.js'

function toGraphQL(row: VendorCategorySuggestionRow): VendorCategorySuggestion {
  return {
    id: row.id,
    vendorId: row.vendorId,
    category: row.category,
    source: row.source,
    state: row.state,
    createdAt: row.createdAt.toISOString(),
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    // Resolved below, from `suggestedById`.
    suggestedBy: null,
    __suggestedById: row.suggestedById,
  } as VendorCategorySuggestion
}

function tooMany(count: number) {
  if (count > MAX_VENDOR_CATEGORY_IDS) throw badInput(`At most ${MAX_VENDOR_CATEGORY_IDS} per call.`, 'TOO_MANY_IDS')
}

/** Oldest first; the id breaks a tie, so the order is stable. */
function byAge(a: VendorCategorySuggestionRow, b: VendorCategorySuggestionRow): number {
  return a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1)
}

type Entry = { vendorId: string; category: string }

/** The role check, the size check and the vendor id check, in that order. All BEFORE any transaction. */
async function checkEntries(ctx: Parameters<typeof requireCatalogRole>[0], entries: readonly Entry[]) {
  const householdId = await requireCatalogRole(ctx, 'manager')
  const userId = requireAuth(ctx)
  tooMany(entries.length)
  const vendorIds = [...new Set(entries.map((e) => e.vendorId))].sort()
  await requireCatalogIds(ctx, householdId, 'vendor', vendorIds, { missing: 'allow' })
  return { householdId, userId, vendorIds }
}

export const vendorCategorySuggestionResolvers: Resolvers = {
  Query: {
    vendorCategorySuggestions: async (_, { state }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const rows = (await prisma.vendorCategorySuggestion.findMany({
        where: { householdId, state },
      })) as VendorCategorySuggestionRow[]
      return rows.sort(byAge).map(toGraphQL)
    },
  },

  Mutation: {
    addVendorCategories: async (_, { entries }, ctx) => {
      const { householdId, userId, vendorIds } = await checkEntries(ctx, entries)
      const result = await prisma.$transaction(async (tx) => {
        // Lock the vendor rows, in one order, so two adds (or an add and a
        // vendor Save) on one vendor run one after the other and each
        // appends to the list the other wrote.
        if (vendorIds.length > 0) {
          await tx.$queryRaw`SELECT id FROM "Vendor" WHERE id IN (${Prisma.join(vendorIds)}) AND "householdId" = ${householdId} ORDER BY id COLLATE "C" FOR UPDATE`
        }
        const stored = await vendorCategoriesOf(tx, householdId, vendorIds)
        const next = new Map([...stored].map(([id, list]) => [id, [...list]]))

        const skipped: { index: number; reason: string }[] = []
        // The keys each vendor has after this call: their PENDING rows go.
        const settled = new Set<string>()
        let added = 0
        entries.forEach((entry, index) => {
          const list = next.get(entry.vendorId)
          if (!list) return void skipped.push({ index, reason: 'NOT_FOUND' })
          if (!isVendorCategory(entry.category)) return void skipped.push({ index, reason: 'CATEGORY_INVALID' })
          settled.add(entryKey(entry.vendorId, entry.category))
          if (list.includes(entry.category)) return void skipped.push({ index, reason: 'ALREADY_SET' })
          list.push(entry.category)
          added += 1
        })

        // One write per vendor whose list grew (each gets its own list).
        for (const [vendorId, list] of next) {
          if (list.length === (stored.get(vendorId) ?? []).length) continue
          await tx.vendor.updateMany({
            where: { id: vendorId, householdId },
            data: { ...vendorCategoriesForWrite({ categories: list }) },
          })
        }
        let removed = 0
        if (settled.size > 0) {
          const pending = (await tx.vendorCategorySuggestion.findMany({
            where: { householdId, vendorId: { in: vendorIds }, state: 'pending' },
            select: { id: true, vendorId: true, category: true },
          })) as Pick<VendorCategorySuggestionRow, 'id' | 'vendorId' | 'category'>[]
          const done = pending.filter((row) => settled.has(entryKey(row.vendorId, row.category))).map((row) => row.id)
          if (done.length > 0) {
            removed = (await tx.vendorCategorySuggestion.deleteMany({ where: { householdId, id: { in: done } } })).count
          }
        }
        if (added > 0) {
          await recordActivity(tx, {
            householdId,
            actorId: userId,
            action: 'VENDOR_CATEGORIES_ADDED',
            details: { count: added },
          })
        }
        return { added, skipped, changed: added > 0 || removed > 0 }
        // One write per vendor, so the time grows with the vendors: the
        // longer limit (`lib/transactionLimits.ts`).
      }, LONG_TRANSACTION)
      if (result.changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return { added: result.added, skipped: result.skipped }
    },

    rejectVendorCategories: async (_, { entries }, ctx) => {
      const { householdId, userId, vendorIds } = await checkEntries(ctx, entries)
      const changed = await prisma.$transaction(async (tx) => {
        if (vendorIds.length === 0) return 0
        const vendors = await vendorCategoriesOf(tx, householdId, vendorIds)
        const rows = (await tx.vendorCategorySuggestion.findMany({
          where: { householdId, vendorId: { in: vendorIds } },
          select: { id: true, vendorId: true, category: true, state: true },
        })) as Pick<VendorCategorySuggestionRow, 'id' | 'vendorId' | 'category' | 'state'>[]
        const rowOf = new Map(rows.map((row) => [entryKey(row.vendorId, row.category), row]))

        const toReject: string[] = []
        const creates: Prisma.VendorCategorySuggestionCreateManyInput[] = []
        const seen = new Set<string>()
        const now = new Date()
        for (const { vendorId, category } of entries) {
          // A missing vendor or an unknown key: nothing to remember.
          if (!vendors.has(vendorId) || !isVendorCategory(category)) continue
          const key = entryKey(vendorId, category)
          if (seen.has(key)) continue
          seen.add(key)
          const row = rowOf.get(key)
          if (row?.state === 'pending') toReject.push(row.id)
          else if (!row) {
            creates.push({ householdId, vendorId, category, source: 'template', state: 'rejected', rejectedById: userId, rejectedAt: now })
          }
          // A rejected row stays as it is.
        }
        let count = 0
        if (toReject.length > 0) {
          count += (
            await tx.vendorCategorySuggestion.updateMany({
              where: { householdId, id: { in: toReject }, state: 'pending' },
              data: { state: 'rejected', rejectedById: userId, rejectedAt: now },
            })
          ).count
        }
        if (creates.length > 0) {
          // A row another call stored meanwhile is left alone (ON CONFLICT
          // DO NOTHING): the key is rejected or waiting either way.
          count += (await tx.vendorCategorySuggestion.createMany({ data: creates, skipDuplicates: true })).count
        }
        return count
      })
      if (changed > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return changed
    },

    restoreVendorCategorySuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length)
      const changed = await prisma.$transaction(async (tx) => {
        const rows = (await tx.vendorCategorySuggestion.findMany({
          where: { householdId, id: { in: [...ids] }, state: 'rejected' },
        })) as VendorCategorySuggestionRow[]
        if (rows.length === 0) return 0
        const vendors = await vendorCategoriesOf(
          tx,
          householdId,
          rows.map((r) => r.vendorId),
        )
        // A template row is only a "no": restoring it deletes it, so the
        // template may propose the key again. An agent row waits again,
        // unless its vendor has the key now: then nothing is left to propose.
        const back: string[] = []
        const gone: string[] = []
        for (const row of rows) {
          const has = vendors.get(row.vendorId)?.includes(row.category) ?? false
          if (row.source === 'agent' && !has) back.push(row.id)
          else gone.push(row.id)
        }
        let count = 0
        if (back.length > 0) {
          count += (
            await tx.vendorCategorySuggestion.updateMany({
              where: { householdId, id: { in: back }, state: 'rejected' },
              data: { state: 'pending', rejectedById: null, rejectedAt: null },
            })
          ).count
        }
        if (gone.length > 0) {
          count += (await tx.vendorCategorySuggestion.deleteMany({ where: { householdId, id: { in: gone }, state: 'rejected' } })).count
        }
        return count
      })
      if (changed > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return changed
    },

    // Delete forever. Only REJECTED rows: a pending one is skipped, not
    // refused, the rule of deleteLinkSuggestions.
    deleteVendorCategorySuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length)
      const gone = await prisma.vendorCategorySuggestion.deleteMany({
        where: { householdId, id: { in: [...ids] }, state: 'rejected' },
      })
      if (gone.count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return gone.count
    },
  },

  VendorCategorySuggestion: {
    // One `User` read per request for all rows (`accountNameOf`).
    suggestedBy: async (row, _, ctx) => {
      const userId = (row as unknown as { __suggestedById: string | null }).__suggestedById
      if (!userId) return null
      const account = await accountNameOf(ctx, userId)
      if (!account) return null
      return { userId, displayName: account.displayName, deleted: account.deleted, isMe: userId === ctx.userId }
    },
  },
}
