// The name suggestion review (catalog templates design 2026-12-10, 9.3 and
// 9.4; plan PR M1, task M1.3). The MCP writer, `suggest_names`, is
// `createNameSuggestions` in lib/nameSuggestions.ts.
//
// | Field | Role | Writes | Activity |
// |---|---|---|---|
// | `nameSuggestions(state)` | `member` | nothing | none |
// | `applyNames(fills)` | `manager` | the EMPTY languages of catalog rows; deletes the suggestion of each fill | NAMES_FILLED `{ count }`, last |
// | `rejectNameSuggestions(ids)` | `manager` | state `rejected`, `rejectedAt` now | none |
// | `restoreNameSuggestions(ids)` | `manager` | state `pending` again, or delete when the language is filled now | none |
//
// Every write first deletes the household's rejected rows older than 30 days
// (`deleteOldRejected`), in its own transaction: there is no job. Every write
// that changed something publishes one household-level `CATALOG` event AFTER
// the commit.
import { isNameLanguage, type LocalizedNames } from '@p1i/types'
import { requireAuth } from '../context.js'
import type { NameSuggestion, Resolvers } from '../generated/graphql.js'
import { recordActivity } from '../lib/activity.js'
import { requireCatalogIds, requireCatalogRole } from '../lib/authz.js'
import { accountNameOf } from '../lib/accountNameBatch.js'
import {
  badInput,
  type CatalogKind,
  cleanNameText,
  deleteOldRejected,
  fieldAllowed,
  filledText,
  type NameField,
  readTargets,
  rejectedStillKept,
  type SuggestionRow,
  TARGET_COLUMN,
  type TargetNames,
  targetOf,
  writeTargetField,
} from '../lib/nameSuggestions.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'

/** At most this many fills per `applyNames` (design 9.4). */
export const MAX_FILLS = 500
/** At most this many ids per reject or restore. */
export const MAX_SUGGESTION_IDS = 500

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
      const now = new Date()
      const wanted = state ?? 'pending'
      const rows = (await prisma.nameSuggestion.findMany({ where: { householdId, state: wanted } })) as SuggestionRow[]
      const kept = rows.filter((row) => wanted === 'pending' || rejectedStillKept(row, now))
      // A pending row whose language was filled by hand is hidden (design 9.1,
      // "Stale suggestions"). A rejected row stays listed until it expires.
      const targets = await targetsOf(prisma, householdId, kept.map(targetOf))
      const shown = kept.filter((row) => {
        const { kind, targetId } = targetOf(row)
        const target = targets.get(kind)?.get(targetId)
        if (!target) return false
        return wanted === 'rejected' || filledText(target, row.field, row.lang) === ''
      })
      shown.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
      return shown.map(toGraphQL)
    },
  },

  Mutation: {
    applyNames: async (_, { fills }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      tooMany(fills.length, MAX_FILLS, 'TOO_MANY_FILLS')
      const clean = fills.map((fill) => {
        const kind = fill.kind as CatalogKind
        const field = fill.field as NameField
        if (!fieldAllowed(kind, field)) throw badInput(`${field} is not a field of ${kind}.`, 'FIELD_NOT_ON_KIND')
        if (!isNameLanguage(fill.lang)) throw badInput(`Unknown name language: ${fill.lang}`, 'UNKNOWN_NAME_LANGUAGE')
        const text = cleanNameText(fill.text)
        if (text === null) throw badInput('A name is 1 to 100 characters on one line.', 'NAME_TEXT_INVALID')
        return { kind, field, lang: fill.lang, text, targetId: fill.targetId, skipId: fill.suggestionId ?? fill.targetId }
      })
      // Another household's id refuses the call; a deleted row is skipped.
      const idsByKind = new Map<CatalogKind, string[]>()
      for (const fill of clean) idsByKind.set(fill.kind, [...(idsByKind.get(fill.kind) ?? []), fill.targetId])
      for (const [kind, ids] of idsByKind) {
        await requireCatalogIds(ctx, householdId, kind, [...new Set(ids)], { missing: 'allow' })
      }

      const now = new Date()
      const result = await prisma.$transaction(async (tx) => {
        await deleteOldRejected(tx, householdId, now)
        const targets = await targetsOf(tx, householdId, clean)
        // The maps this call writes, so two fills of one row build on each other.
        const written = new Map<string, LocalizedNames>()
        let filled = 0
        let deleted = 0
        const skipped: string[] = []
        for (const fill of clean) {
          const target = targets.get(fill.kind)?.get(fill.targetId)
          if (!target) {
            skipped.push(fill.skipId)
            continue
          }
          const key = `${fill.kind}:${fill.targetId}:${fill.field}`
          const map = written.get(key) ?? target[fill.field]
          if ((map as Record<string, string | undefined>)[fill.lang]) {
            skipped.push(fill.skipId)
          } else {
            const next = { ...map, [fill.lang]: fill.text }
            await writeTargetField(tx, householdId, fill.kind, fill.targetId, fill.field, next)
            written.set(key, next)
            filled += 1
          }
          // The suggestion of this target, field and language goes either way.
          const gone = await tx.nameSuggestion.deleteMany({
            where: { householdId, [TARGET_COLUMN[fill.kind]]: fill.targetId, field: fill.field, lang: fill.lang },
          })
          deleted += gone.count
        }
        if (filled > 0) {
          await recordActivity(tx, { householdId, actorId: userId, action: 'NAMES_FILLED', details: { count: filled } })
        }
        return { filled, skipped, changed: filled + deleted > 0 }
      })
      if (result.changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return { filled: result.filled, skipped: result.skipped }
    },

    rejectNameSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length, MAX_SUGGESTION_IDS, 'TOO_MANY_IDS')
      const now = new Date()
      const count = await prisma.$transaction(async (tx) => {
        await deleteOldRejected(tx, householdId, now)
        const done = await tx.nameSuggestion.updateMany({
          where: { householdId, id: { in: [...ids] }, state: 'pending' },
          data: { state: 'rejected', rejectedAt: now },
        })
        return done.count
      })
      if (count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return count
    },

    restoreNameSuggestions: async (_, { ids }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      tooMany(ids.length, MAX_SUGGESTION_IDS, 'TOO_MANY_IDS')
      const now = new Date()
      const { restored, changed } = await prisma.$transaction(async (tx) => {
        await deleteOldRejected(tx, householdId, now)
        const rows = (await tx.nameSuggestion.findMany({
          where: { householdId, id: { in: [...ids] }, state: 'rejected' },
        })) as SuggestionRow[]
        const targets = await targetsOf(tx, householdId, rows.map(targetOf))
        const back: string[] = []
        const stale: string[] = []
        for (const row of rows) {
          const { kind, targetId } = targetOf(row)
          const target = targets.get(kind)?.get(targetId)
          // Filled in the meantime: the suggestion is of no use any more.
          if (!target || filledText(target, row.field, row.lang) !== '') stale.push(row.id)
          else back.push(row.id)
        }
        if (stale.length > 0) await tx.nameSuggestion.deleteMany({ where: { householdId, id: { in: stale } } })
        if (back.length > 0) {
          await tx.nameSuggestion.updateMany({
            where: { householdId, id: { in: back } },
            data: { state: 'pending', rejectedAt: null },
          })
        }
        return { restored: back.length, changed: rows.length > 0 }
      })
      if (changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return restored
    },
  },

  NameSuggestion: {
    // One `User` read per request for all rows (`accountNameOf`).
    suggestedBy: async (row, _, ctx) => {
      const by = (row as unknown as { __suggestedById: string }).__suggestedById
      const account = await accountNameOf(ctx, by)
      if (!account) return null
      return { userId: by, displayName: account.displayName, deleted: account.deleted, isMe: by === ctx.userId }
    },
  },
}
