// The link suggestion review (vendor links design 2026-12-17, 4.4; plan PR
// V1b, task V1b.3). The MCP writer, `suggest_links`, is
// `createLinkSuggestions` in lib/linkSuggestions.ts.
//
// | Field | Role | Writes | Activity |
// |---|---|---|---|
// | `linkSuggestions(state)` | `member` | nothing | none |
// | `acceptLinkSuggestions(ids)` | `manager` | appends each PENDING row to the END of its vendor's links (`linksForWrite`), deletes it; skips `NOT_FOUND`, `ALREADY_LINKED` (deleted), `LINKS_TOO_MANY` (stays pending) | LINKS_ADDED `{ count }`, last |
// | `rejectLinkSuggestions(ids)` | `manager` | state `rejected`, `rejectedAt` now | none |
// | `restoreLinkSuggestions(ids)` | `manager` | state `pending` again; SKIPS a row whose address is a link of its vendor now | none |
// | `deleteLinkSuggestions(ids)` | `manager` | deletes REJECTED rows only | none |
//
// Why a server-side accept, not "fill the form, then Save" (design 4.4): a
// manager reviews many vendors on one page, with no vendor form. The accept
// appends to the STORED list, so it never overwrites it. A Save from a vendor
// form opened BEFORE the accept still sends the old list and drops the new
// link: the same gap as two people editing one vendor (plan, *Traps*).
//
// Every write that changed something publishes one household-level `CATALOG`
// event AFTER the commit.
import { LINKS_MAX, linkUrlKey } from '@p1i/types'
import { Prisma } from '@prisma/client'
import { requireAuth } from '../context.js'
import type { LinkSuggestion, Resolvers } from '../generated/graphql.js'
import { accountNameOf } from '../lib/accountNameBatch.js'
import { recordActivity } from '../lib/activity.js'
import { requireCatalogRole } from '../lib/authz.js'
import { linksForWrite } from '../lib/links.js'
import {
  type LinkSuggestionRow,
  linkOf,
  MAX_LINK_SUGGESTION_IDS,
  urlKeysOf,
  vendorLinksOf,
} from '../lib/linkSuggestions.js'
import { badInput } from '../lib/nameSuggestions.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'

function toGraphQL(row: LinkSuggestionRow): LinkSuggestion {
  return {
    id: row.id,
    vendorId: row.vendorId,
    url: row.url,
    kind: row.kind,
    title: row.title,
    state: row.state,
    createdAt: row.createdAt.toISOString(),
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    // Resolved below, from `suggestedById`.
    suggestedBy: null,
    __suggestedById: row.suggestedById,
  } as LinkSuggestion
}

function tooMany(count: number) {
  if (count > MAX_LINK_SUGGESTION_IDS) throw badInput(`At most ${MAX_LINK_SUGGESTION_IDS} per call.`, 'TOO_MANY_IDS')
}

/** Oldest first; the id breaks a tie, so the order is stable. */
function byAge(a: LinkSuggestionRow, b: LinkSuggestionRow): number {
  return a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1)
}

export const linkSuggestionResolvers: Resolvers = {
  Query: {
    linkSuggestions: async (_, { state }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const rows = (await prisma.linkSuggestion.findMany({ where: { householdId, state } })) as LinkSuggestionRow[]
      return rows.sort(byAge).map(toGraphQL)
    },
  },

  Mutation: {
    acceptLinkSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      tooMany(ids.length)
      const result = await prisma.$transaction(async (tx) => {
        // Only this household's PENDING rows. Another household's id, a
        // rejected row and a deleted row are all NOT_FOUND.
        const rows = (
          (await tx.linkSuggestion.findMany({
            where: { householdId, id: { in: [...ids] }, state: 'pending' },
          })) as LinkSuggestionRow[]
        ).sort(byAge)
        const vendorIds = [...new Set(rows.map((r) => r.vendorId))].sort()
        // Lock the vendor rows, in one order, so two accepts (or an accept
        // and a vendor Save) on one vendor run one after the other and each
        // appends to the list the other wrote.
        if (vendorIds.length > 0) {
          await tx.$queryRaw`SELECT id FROM "Vendor" WHERE id IN (${Prisma.join(vendorIds)}) AND "householdId" = ${householdId} ORDER BY id COLLATE "C" FOR UPDATE`
        }
        const links = await vendorLinksOf(tx, householdId, vendorIds)

        const found = new Set(rows.map((r) => r.id))
        const skipped: { id: string; reason: string }[] = []
        for (const id of ids) if (!found.has(id)) skipped.push({ id, reason: 'NOT_FOUND' })

        const done: string[] = []
        let added = 0
        for (const vendorId of vendorIds) {
          const stored = links.get(vendorId) ?? []
          const next = [...stored]
          const keys = urlKeysOf(next)
          for (const row of rows.filter((r) => r.vendorId === vendorId)) {
            if (keys.has(linkUrlKey(row.url))) {
              // Nothing left to propose: the suggestion goes.
              skipped.push({ id: row.id, reason: 'ALREADY_LINKED' })
              done.push(row.id)
            } else if (next.length >= LINKS_MAX) {
              // No room. The suggestion stays pending, for after a person
              // removes a link.
              skipped.push({ id: row.id, reason: 'LINKS_TOO_MANY' })
            } else {
              next.push(linkOf(row))
              keys.add(linkUrlKey(row.url))
              done.push(row.id)
              added += 1
            }
          }
          if (next.length > stored.length) {
            await tx.vendor.updateMany({
              where: { id: vendorId, householdId },
              data: { ...linksForWrite({ links: next }, { entity: 'vendor' }) },
            })
          }
        }
        if (done.length > 0) await tx.linkSuggestion.deleteMany({ where: { householdId, id: { in: done } } })
        if (added > 0) {
          await recordActivity(tx, { householdId, actorId: userId, action: 'LINKS_ADDED', details: { count: added } })
        }
        return { added, skipped, changed: done.length > 0 }
        // One write per vendor (each gets its own list), so the time grows
        // with the vendors: the longer limit (`lib/transactionLimits.ts`).
      }, LONG_TRANSACTION)
      if (result.changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return { added: result.added, skipped: result.skipped }
    },

    rejectLinkSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length)
      const done = await prisma.linkSuggestion.updateMany({
        where: { householdId, id: { in: [...ids] }, state: 'pending' },
        data: { state: 'rejected', rejectedAt: new Date() },
      })
      if (done.count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return done.count
    },

    restoreLinkSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length)
      const restored = await prisma.$transaction(async (tx) => {
        const rows = (await tx.linkSuggestion.findMany({
          where: { householdId, id: { in: [...ids] }, state: 'rejected' },
        })) as LinkSuggestionRow[]
        const links = await vendorLinksOf(
          tx,
          householdId,
          rows.map((r) => r.vendorId),
        )
        // A row whose address a person added by hand in the meantime has
        // nothing left to propose. It stays rejected (only a person deletes a
        // rejected row).
        const back = rows
          .filter((row) => {
            const stored = links.get(row.vendorId)
            return stored !== undefined && !urlKeysOf(stored).has(row.urlKey)
          })
          .map((row) => row.id)
        if (back.length === 0) return 0
        const done = await tx.linkSuggestion.updateMany({
          where: { householdId, id: { in: back } },
          data: { state: 'pending', rejectedAt: null },
        })
        return done.count
      })
      if (restored > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return restored
    },

    // Delete forever. Only REJECTED rows: a pending one is skipped, not
    // refused, the rule of deleteNameSuggestions.
    deleteLinkSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length)
      const gone = await prisma.linkSuggestion.deleteMany({
        where: { householdId, id: { in: [...ids] }, state: 'rejected' },
      })
      if (gone.count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return gone.count
    },
  },

  LinkSuggestion: {
    // One `User` read per request for all rows (`accountNameOf`).
    suggestedBy: async (row, _, ctx) => {
      const userId = (row as unknown as { __suggestedById: string }).__suggestedById
      const account = await accountNameOf(ctx, userId)
      if (!account) return null
      return { userId, displayName: account.displayName, deleted: account.deleted, isMe: userId === ctx.userId }
    },
  },
}
