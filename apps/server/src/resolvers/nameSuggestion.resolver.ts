// The name suggestion review (catalog templates design 2026-12-10, 9.3 and
// 9.4; plan PR M1, task M1.3). The MCP writer, `suggest_names`, is
// `createNameSuggestions` in lib/nameSuggestions.ts.
//
// | Field | Role | Writes | Activity |
// |---|---|---|---|
// | `nameSuggestions(state)` | `member` | nothing | none |
// | `applyNames(fills)` | `manager` | the EMPTY languages of catalog rows; deletes the PENDING row of each slot it fills or skips, and the row its `suggestionId` names | NAMES_FILLED `{ count }`, last |
// | `rejectNameSuggestions(ids)` | `manager` | state `rejected`, `rejectedAt` now | none |
// | `restoreNameSuggestions(ids)` | `manager` | state `pending` again; SKIPS a row whose slot already has a pending row or whose language is filled now (it stays rejected) | none |
// | `deleteNameSuggestions(ids)` | `manager` | deletes REJECTED rows only (plan PR M1b) | none |
// | `rejectedNameProposals` | `member` | nothing | none |
// | `rejectNameProposals(proposals)` | `manager` | one `NameProposalRejection` row per new text | none |
// | `restoreNameProposals(ids)` | `manager` | deletes `NameProposalRejection` rows | none |
//
// A rejected suggestion stays until a manager deletes it forever or restores
// it (owner decision 2026-12-13; until plan PR M1b every write deleted
// rejected rows older than 30 days). A slot (target, field, language) holds
// any number of rejected rows and at most ONE pending row (option A, the
// generated `pendingSlot` key). Only `deleteNameSuggestions` and the ON
// DELETE CASCADE of the catalog row remove a rejected row. Every write that changed something
// publishes one household-level `CATALOG` event AFTER the commit.
import { isNameLanguage, type LocalizedNames } from '@p1i/types'
import type { Prisma } from '@prisma/client'
import { requireAuth } from '../context.js'
import type { NameProposalRejection, NameSuggestion, Resolvers } from '../generated/graphql.js'
import { recordActivity } from '../lib/activity.js'
import { requireCatalogIds, requireCatalogRole } from '../lib/authz.js'
import { accountNameOf } from '../lib/accountNameBatch.js'
import {
  badInput,
  type CatalogKind,
  cleanNameText,
  fieldAllowed,
  filledText,
  type NameField,
  type ProposalRejectionRow,
  readTargets,
  type SuggestionRow,
  TARGET_COLUMN,
  type TargetNames,
  targetOf,
  writeTargetField,
} from '../lib/nameSuggestions.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'

/** At most this many fills per `applyNames` (design 9.4). */
export const MAX_FILLS = 500
/** At most this many ids per reject, restore or delete. */
export const MAX_SUGGESTION_IDS = 500
/** At most this many template proposals per `rejectNameProposals`. */
export const MAX_PROPOSALS = 500

/** The input rules of a name text (applyNames, rejectNameProposals). */
function cleanInput(input: { kind: string; field: string; lang: string; text: string }) {
  const kind = input.kind as CatalogKind
  const field = input.field as NameField
  if (!fieldAllowed(kind, field)) throw badInput(`${field} is not a field of ${kind}.`, 'FIELD_NOT_ON_KIND')
  if (!isNameLanguage(input.lang)) throw badInput(`Unknown name language: ${input.lang}`, 'UNKNOWN_NAME_LANGUAGE')
  const text = cleanNameText(input.text)
  if (text === null) throw badInput('A name is 1 to 100 characters on one line.', 'NAME_TEXT_INVALID')
  return { kind, field, lang: input.lang, text }
}

function proposalToGraphQL(row: ProposalRejectionRow): NameProposalRejection {
  const { kind, targetId } = targetOf(row)
  return {
    id: row.id,
    kind,
    targetId,
    field: row.field,
    lang: row.lang,
    text: row.text,
    rejectedAt: row.rejectedAt.toISOString(),
    // Resolved below, from `rejectedById`.
    rejectedBy: null,
    __rejectedById: row.rejectedById,
  } as NameProposalRejection
}

/** The account of `userId` as a `PersonRef`, or null when the row is gone. */
async function personRef(ctx: Parameters<typeof accountNameOf>[0], userId: string) {
  const account = await accountNameOf(ctx, userId)
  if (!account) return null
  return { userId, displayName: account.displayName, deleted: account.deleted, isMe: userId === ctx.userId }
}

function toGraphQL(row: SuggestionRow): NameSuggestion {
  const { kind, targetId } = targetOf(row)
  return {
    id: row.id,
    kind,
    targetId,
    field: row.field,
    lang: row.lang,
    text: row.text,
    source: row.source,
    state: row.state,
    createdAt: row.createdAt.toISOString(),
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    // Resolved below, from `suggestedById`.
    suggestedBy: null,
    __suggestedById: row.suggestedById,
  } as NameSuggestion
}

/** The targets of some rows, read per kind. */
async function targetsOf(
  db: Parameters<typeof readTargets>[0],
  householdId: string,
  rows: readonly { kind: CatalogKind; targetId: string }[],
): Promise<Map<CatalogKind, Map<string, TargetNames>>> {
  const ids = new Map<CatalogKind, string[]>()
  for (const { kind, targetId } of rows) ids.set(kind, [...(ids.get(kind) ?? []), targetId])
  const out = new Map<CatalogKind, Map<string, TargetNames>>()
  for (const [kind, list] of ids) out.set(kind, await readTargets(db, householdId, kind, [...new Set(list)]))
  return out
}

function tooMany(count: number, max: number, reason: string) {
  if (count > max) throw badInput(`At most ${max} per call.`, reason)
}

export const nameSuggestionResolvers: Resolvers = {
  Query: {
    nameSuggestions: async (_, { state }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const wanted = state ?? 'pending'
      const rows = (await prisma.nameSuggestion.findMany({ where: { householdId, state: wanted } })) as SuggestionRow[]
      // A pending row whose language was filled by hand is hidden (design 9.1,
      // "Stale suggestions"). A rejected row stays listed until a manager
      // deletes it forever or restores it (plan PR M1b).
      const targets = await targetsOf(prisma, householdId, rows.map(targetOf))
      const shown = rows.filter((row) => {
        const { kind, targetId } = targetOf(row)
        const target = targets.get(kind)?.get(targetId)
        if (!target) return false
        return wanted === 'rejected' || filledText(target, row.field, row.lang) === ''
      })
      shown.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
      return shown.map(toGraphQL)
    },

    rejectedNameProposals: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const rows = (await prisma.nameProposalRejection.findMany({ where: { householdId } })) as ProposalRejectionRow[]
      rows.sort((a, b) => a.rejectedAt.getTime() - b.rejectedAt.getTime() || (a.id < b.id ? -1 : 1))
      return rows.map(proposalToGraphQL)
    },
  },

  Mutation: {
    applyNames: async (_, { fills }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      tooMany(fills.length, MAX_FILLS, 'TOO_MANY_FILLS')
      const clean = fills.map((fill) => ({
        ...cleanInput(fill),
        targetId: fill.targetId,
        suggestionId: fill.suggestionId ?? null,
        skipId: fill.suggestionId ?? fill.targetId,
      }))
      // Another household's id refuses the call; a deleted row is skipped.
      const idsByKind = new Map<CatalogKind, string[]>()
      for (const fill of clean) idsByKind.set(fill.kind, [...(idsByKind.get(fill.kind) ?? []), fill.targetId])
      for (const [kind, ids] of idsByKind) {
        await requireCatalogIds(ctx, householdId, kind, [...new Set(ids)], { missing: 'allow' })
      }

      const result = await prisma.$transaction(async (tx) => {
        const targets = await targetsOf(tx, householdId, clean)
        // The maps this call writes, so two fills of one row build on each
        // other. Each map is written ONCE, after the loop: production pays
        // one slow round trip per query (`lib/transactionLimits.ts`).
        const written = new Map<string, { fill: (typeof clean)[number]; map: LocalizedNames }>()
        // The slots whose PENDING row goes, and the rows the fills came from.
        const slots: Record<string, string>[] = []
        const usedIds: string[] = []
        let filled = 0
        const skipped: string[] = []
        for (const fill of clean) {
          const target = targets.get(fill.kind)?.get(fill.targetId)
          if (!target) {
            skipped.push(fill.skipId)
            continue
          }
          const key = `${fill.kind}:${fill.targetId}:${fill.field}`
          const map = written.get(key)?.map ?? target[fill.field]
          if ((map as Record<string, string | undefined>)[fill.lang]) {
            skipped.push(fill.skipId)
          } else {
            written.set(key, { fill, map: { ...map, [fill.lang]: fill.text } })
            filled += 1
          }
          // The PENDING row of this slot goes either way: the language is
          // filled now, so it has nothing left to propose. The REJECTED rows
          // stay until a person deletes them (owner decision 2026-12-13).
          slots.push({ [TARGET_COLUMN[fill.kind]]: fill.targetId, field: fill.field, lang: fill.lang })
          // The row the fill came from goes too, also when it is a rejected
          // row a manager approved from the Rejected list.
          if (fill.suggestionId) usedIds.push(fill.suggestionId)
        }
        for (const { fill, map } of written.values()) {
          await writeTargetField(tx, householdId, fill.kind, fill.targetId, fill.field, map)
        }
        let deleted = 0
        if (slots.length > 0) {
          const gone = await tx.nameSuggestion.deleteMany({ where: { householdId, state: 'pending', OR: slots } })
          deleted += gone.count
        }
        if (usedIds.length > 0) {
          const used = await tx.nameSuggestion.deleteMany({ where: { householdId, id: { in: usedIds } } })
          deleted += used.count
        }
        if (filled > 0) {
          await recordActivity(tx, { householdId, actorId: userId, action: 'NAMES_FILLED', details: { count: filled } })
        }
        return { filled, skipped, changed: filled + deleted > 0 }
      }, LONG_TRANSACTION)
      if (result.changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return { filled: result.filled, skipped: result.skipped }
    },

    rejectNameSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length, MAX_SUGGESTION_IDS, 'TOO_MANY_IDS')
      const now = new Date()
      const done = await prisma.nameSuggestion.updateMany({
        where: { householdId, id: { in: [...ids] }, state: 'pending' },
        data: { state: 'rejected', rejectedAt: now },
      })
      const count = done.count
      if (count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return count
    },

    restoreNameSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length, MAX_SUGGESTION_IDS, 'TOO_MANY_IDS')
      const restored = await prisma.$transaction(async (tx) => {
        const rows = (await tx.nameSuggestion.findMany({
          where: { householdId, id: { in: [...ids] }, state: 'rejected' },
        })) as SuggestionRow[]
        const targets = await targetsOf(tx, householdId, rows.map(targetOf))
        // The slots that already hold a pending row (one pending row per slot).
        const slotOf = (row: SuggestionRow) => {
          const { kind, targetId } = targetOf(row)
          return `${kind}:${targetId}:${row.field}:${row.lang}`
        }
        const busy = new Set<string>()
        const byKind = new Map<CatalogKind, string[]>()
        for (const row of rows) {
          const { kind, targetId } = targetOf(row)
          byKind.set(kind, [...(byKind.get(kind) ?? []), targetId])
        }
        // ONE read for every kind (one slow round trip per query in production).
        const anyTarget = [...byKind].map(([kind, targetIds]) => ({ [TARGET_COLUMN[kind]]: { in: [...new Set(targetIds)] } }))
        if (anyTarget.length > 0) {
          const pending = (await tx.nameSuggestion.findMany({
            where: { householdId, state: 'pending', OR: anyTarget },
          })) as SuggestionRow[]
          for (const row of pending) busy.add(slotOf(row))
        }
        const back: string[] = []
        for (const row of rows) {
          const { kind, targetId } = targetOf(row)
          const target = targets.get(kind)?.get(targetId)
          // Filled in the meantime: nothing to propose. It stays rejected
          // (only a person deletes a rejected row).
          if (!target || filledText(target, row.field, row.lang) !== '') continue
          // Another suggestion already waits for this slot: restoring would
          // break "one pending row per slot". It stays rejected; the manager
          // rejects or approves the waiting one first.
          if (busy.has(slotOf(row))) continue
          busy.add(slotOf(row))
          back.push(row.id)
        }
        if (back.length > 0) {
          await tx.nameSuggestion.updateMany({
            where: { householdId, id: { in: back } },
            data: { state: 'pending', rejectedAt: null },
          })
        }
        return back.length
      }, LONG_TRANSACTION)
      if (restored > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return restored
    },

    // Delete forever (owner decision 2026-12-13). Only REJECTED rows: a
    // pending one is skipped, not refused. The list a manager sees can be
    // old (another manager restored a row a moment ago), and a skip keeps
    // that row instead of failing the whole call; the answer says how many
    // went. This is the rule of rejectNameSuggestions too (it skips a row
    // that is not pending). Another household's id never matches the
    // `householdId` filter, so it is skipped the same way.
    deleteNameSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length, MAX_SUGGESTION_IDS, 'TOO_MANY_IDS')
      const gone = await prisma.nameSuggestion.deleteMany({
        where: { householdId, id: { in: [...ids] }, state: 'rejected' },
      })
      if (gone.count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return gone.count
    },

    // Remember rejected TEMPLATE proposals (plan PR M1b). The proposal itself
    // is computed by the web and never stored; this stores only the "no".
    rejectNameProposals: async (_, { proposals }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      tooMany(proposals.length, MAX_PROPOSALS, 'TOO_MANY_PROPOSALS')
      const clean = proposals.map((p) => ({ ...cleanInput(p), targetId: p.targetId }))
      // Another household's id refuses the call; a deleted row is skipped.
      const idsByKind = new Map<CatalogKind, string[]>()
      for (const p of clean) idsByKind.set(p.kind, [...(idsByKind.get(p.kind) ?? []), p.targetId])
      for (const [kind, ids] of idsByKind) {
        await requireCatalogIds(ctx, householdId, kind, [...new Set(ids)], { missing: 'allow' })
      }

      const added = await prisma.$transaction(async (tx) => {
        const targets = await targetsOf(tx, householdId, clean)
        // ONE read of the stored rows for every kind, and ONE write.
        const stored = new Set<string>()
        const anyTarget = [...idsByKind].map(([kind, ids]) => ({ [TARGET_COLUMN[kind]]: { in: [...new Set(ids)] } }))
        if (anyTarget.length > 0) {
          const rows = (await tx.nameProposalRejection.findMany({
            where: { householdId, OR: anyTarget },
          })) as ProposalRejectionRow[]
          for (const row of rows) {
            const { kind, targetId } = targetOf(row)
            stored.add(`${kind}:${targetId}:${row.field}:${row.lang}:${row.text}`)
          }
        }
        const creates: Prisma.NameProposalRejectionCreateManyInput[] = []
        for (const p of clean) {
          if (!targets.get(p.kind)?.get(p.targetId)) continue
          const key = `${p.kind}:${p.targetId}:${p.field}:${p.lang}:${p.text}`
          if (stored.has(key)) continue
          stored.add(key)
          const column = TARGET_COLUMN[p.kind]
          creates.push({ householdId, [column]: p.targetId, field: p.field, lang: p.lang, text: p.text, rejectedById: userId })
        }
        if (creates.length === 0) return 0
        // `skipDuplicates`: a second manager who rejects the same text at the
        // same time already stored the row; this call adds nothing for it.
        const done = await tx.nameProposalRejection.createMany({ data: creates, skipDuplicates: true })
        return done.count
      }, LONG_TRANSACTION)
      if (added > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return added
    },

    // Forget rejected template proposals: the page proposes them again.
    restoreNameProposals: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length, MAX_SUGGESTION_IDS, 'TOO_MANY_IDS')
      const gone = await prisma.nameProposalRejection.deleteMany({ where: { householdId, id: { in: [...ids] } } })
      if (gone.count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return gone.count
    },
  },

  NameSuggestion: {
    // One `User` read per request for all rows (`accountNameOf`).
    suggestedBy: async (row, _, ctx) => personRef(ctx, (row as unknown as { __suggestedById: string }).__suggestedById),
  },

  NameProposalRejection: {
    // One `User` read per request for all rows (`accountNameOf`).
    rejectedBy: async (row, _, ctx) => personRef(ctx, (row as unknown as { __rejectedById: string }).__rejectedById),
  },
}
