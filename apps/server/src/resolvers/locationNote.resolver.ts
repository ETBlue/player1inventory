import { GraphQLError } from 'graphql'
import { type NoteTarget, noteTargetKey, parseNoteTarget } from '@p1i/types'
import {
  type CatalogModel,
  householdOfLocation,
  requireCatalogIds,
  requireCatalogRole,
  requireLocationInHousehold,
  requireLocationRole,
} from '../lib/authz.js'
import { accountNameOf } from '../lib/accountNameBatch.js'
import { cleanTextOrRefuse } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { publishChange } from '../lib/publishChange.js'
import { type Context, requireAuth } from '../context.js'
import type { LocationNote, NoteTargetInput, NoteTargetKind, Resolvers } from '../generated/graphql.js'

// The location notes (notes plan PR 2, task 2.5; design
// docs/global/notes/2026-12-07-notes-design.md, sections 5.2 and 6.2).
//
// | Field             | Role at the location  | Decision |
// |-------------------|-----------------------|----------|
// | `locationNotes`   | `viewer`              | L7       |
// | `setLocationNote` | `participant`         | L7       |
//
// | Field              | Household role | Why |
// |--------------------|----------------|-----|
// | `notesDeletedWith` | `manager`      | the role of `deleteLocation`, `deleteVendor`, `deleteShelf` and `deleteRecipe` (gap G7) |
//
// ── TWO PEOPLE EDIT AT ONCE (decision L9) ──
//
// Each write sends `baseUpdatedAt`, the `updatedAt` of the note the screen
// showed (null: it showed no note). The write is refused with
// `NOTE_CHANGED` when the stored note is not that note any more.
//
// The check is made TWICE, so a race between two writes cannot lose one:
//
// 1. A read by key, inside the transaction, compared with `baseUpdatedAt`.
//    This gives the answer for the usual case.
// 2. The write itself is conditional. A change is `updateMany({ where: { id,
//    updatedAt: <the time read> } })` and a clear is the same `deleteMany`.
//    Postgres runs at READ COMMITTED: when two writes both passed step 1,
//    the second UPDATE waits for the first one's row lock, then checks its
//    WHERE again on the new row, matches 0 rows, and is refused. A first note
//    is a `create`; the loser of two first writes gets `P2002` on the unique
//    key `(locationId, targetKey)`.
//
// Not `upsert` (the plan's first word): Prisma's upsert on a unique key can
// run as `INSERT … ON CONFLICT DO UPDATE`, and then the loser of a race would
// overwrite the winner's note with no error.

/** `extensions.reason` when the stored note is not the one the screen showed. */
export const NOTE_CHANGED = 'NOTE_CHANGED'

function noteChanged(): GraphQLError {
  return new GraphQLError('This note changed after it was loaded. Load it again and retry.', {
    extensions: { code: 'BAD_USER_INPUT', reason: NOTE_CHANGED },
  })
}

function badInput(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } })
}

/** The stored row. The GraphQL fields below read it. */
interface NoteRow {
  id: string
  locationId: string
  targetKey: string
  vendorId: string | null
  shelfId: string | null
  recipeId: string | null
  text: string
  updatedAt: Date
  updatedById: string | null
}

const MODEL_OF: Record<'vendor' | 'shelf' | 'recipe', CatalogModel> = {
  vendor: 'vendor',
  shelf: 'shelf',
  recipe: 'recipe',
}

/** The GraphQL target as the shared `NoteTarget`. Refuses a LOCATION with an id. */
function targetOf(input: NoteTargetInput): NoteTarget {
  if (input.kind === 'LOCATION') {
    if (input.id != null) throw badInput('A LOCATION note target takes no id.')
    return { kind: 'location' }
  }
  const kind = input.kind.toLowerCase() as 'vendor' | 'shelf' | 'recipe'
  return { kind, id: input.id ?? null }
}

/** The three foreign key columns of a target: one set for a real id, none otherwise. */
function foreignKeysOf(target: NoteTarget): Pick<NoteRow, 'vendorId' | 'shelfId' | 'recipeId'> {
  return {
    vendorId: target.kind === 'vendor' ? target.id : null,
    shelfId: target.kind === 'shelf' ? target.id : null,
    recipeId: target.kind === 'recipe' ? target.id : null,
  }
}

/** `baseUpdatedAt` as epoch milliseconds, or null. Refuses a value that is not a time. */
function baseTimeOf(baseUpdatedAt: string | null | undefined): number | null {
  if (baseUpdatedAt == null) return null
  const time = Date.parse(baseUpdatedAt)
  if (Number.isNaN(time)) throw badInput('baseUpdatedAt is not an ISO 8601 time.')
  return time
}

function prismaCodeOf(err: unknown): unknown {
  return typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined
}

/** `extensions.reason` when the note's vendor, shelf or recipe was deleted during the write. */
export const NOTE_TARGET_GONE = 'NOTE_TARGET_GONE'

/**
 * The target of a stored row. A key no shape matches is a data bug (only a
 * bad import could write one; PR 3's imports check keys with
 * `parseNoteTarget`). It throws, naming the key, instead of showing the note
 * as a LOCATION note: a wrong place is worse than an error.
 */
function storedTargetOf(row: NoteRow): NoteTarget {
  const target = parseNoteTarget(row.targetKey)
  if (!target) throw new Error(`LocationNote ${row.id} has an unknown targetKey "${row.targetKey}"`)
  return target
}

/** The foreign key column a vendor, shelf or recipe delete cascades through. */
const COLUMN_OF = { VENDOR: 'vendorId', SHELF: 'shelfId', RECIPE: 'recipeId' } as const

/** Thrown inside the transaction when a conditional write matched no row. */
class LostRace extends Error {}

export const locationNoteResolvers: Pick<Resolvers, 'Query' | 'Mutation' | 'LocationNote'> = {
  Query: {
    locationNotes: async (_, { locationId }, ctx) => {
      await requireLocationRole(ctx, locationId, 'viewer')
      const rows = (await prisma.locationNote.findMany({ where: { locationId } })) as NoteRow[]
      // A fixed order, so two reads compare equal: the location note first,
      // then by key.
      rows.sort((a, b) =>
        a.targetKey === 'location' ? -1 : b.targetKey === 'location' ? 1 : a.targetKey.localeCompare(b.targetKey),
      )
      return rows as unknown as LocationNote[]
    },

    // How many notes a delete would remove (notes design gap G7). The same
    // role as the delete, and the same row check. The count reads the
    // columns the delete cascades through (`locationId`, `vendorId`,
    // `shelfId`, `recipeId`), so it counts exactly what the delete removes.
    // The `location: { householdId }` filter keeps the count inside the
    // caller's household.
    //
    // Every location of the household counts, also one where the caller has
    // no location role: the delete removes those notes too. Only the number
    // leaves the server.
    notesDeletedWith: async (_, { kind, id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      let where: Record<string, unknown>
      if (kind === 'LOCATION') {
        await requireLocationInHousehold(ctx, id, householdId)
        where = { locationId: id, location: { householdId } }
      } else {
        const model = MODEL_OF[kind.toLowerCase() as 'vendor' | 'shelf' | 'recipe']
        await requireCatalogIds(ctx, householdId, model, [id])
        where = { [COLUMN_OF[kind]]: id, location: { householdId } }
      }
      // `findMany` and a length, not `count`: a household has few notes,
      // and the shared fake (`locationNoteFake.ts`) models `findMany` only.
      const rows = await prisma.locationNote.findMany({ where, select: { id: true } })
      return rows.length
    },
  },

  Mutation: {
    setLocationNote: async (_, { locationId, target: input, text, baseUpdatedAt }, ctx) => {
      const userId = requireAuth(ctx)

      // 1. The role, before anything is read.
      await requireLocationRole(ctx, locationId, 'participant')

      // 2. The target must belong to the LOCATION's household.
      const target = targetOf(input)
      if (target.kind !== 'location' && target.id !== null) {
        await requireCatalogIds(ctx, await householdOfLocation(locationId), MODEL_OF[target.kind], [target.id])
      }

      // 3. The text rule (C2) and the base time.
      const cleaned = cleanTextOrRefuse(text, 'text')
      const baseTime = baseTimeOf(baseUpdatedAt)
      const targetKey = noteTargetKey(target)

      // 4. One transaction: read, compare, write (see the file comment).
      let result: { row: NoteRow | null; changed: boolean }
      try {
        result = await prisma.$transaction(async (tx) => {
          const existing = (await tx.locationNote.findUnique({
            where: { locationId_targetKey: { locationId, targetKey } },
          })) as NoteRow | null
          const storedTime = existing ? existing.updatedAt.getTime() : null
          if (storedTime !== baseTime) throw noteChanged()

          if ((existing?.text ?? null) === cleaned) return { row: existing, changed: false }

          if (cleaned === null) {
            // Never reached with no `existing` (that is "same text" above),
            // but a `where` with an undefined id would match EVERY row.
            if (!existing) return { row: null, changed: false }
            const { count } = await tx.locationNote.deleteMany({
              where: { id: existing.id, updatedAt: existing.updatedAt },
            })
            if (count === 0) throw new LostRace()
            return { row: null, changed: true }
          }

          const now = new Date()
          if (existing) {
            const { count } = await tx.locationNote.updateMany({
              where: { id: existing.id, updatedAt: existing.updatedAt },
              data: { text: cleaned, updatedAt: now, updatedById: userId },
            })
            if (count === 0) throw new LostRace()
            return { row: { ...existing, text: cleaned, updatedAt: now, updatedById: userId }, changed: true }
          }

          const created = (await tx.locationNote.create({
            data: {
              locationId,
              targetKey,
              ...foreignKeysOf(target),
              text: cleaned,
              updatedAt: now,
              updatedById: userId,
            },
          })) as NoteRow
          return { row: created, changed: true }
        })
      } catch (err) {
        if (err instanceof LostRace || prismaCodeOf(err) === 'P2002') throw noteChanged()
        // P2003: the vendor, shelf or recipe was deleted after
        // `requireCatalogIds` passed, so the foreign key refused the create.
        if (prismaCodeOf(err) === 'P2003') {
          throw new GraphQLError('The vendor, shelf or recipe of this note no longer exists.', {
            extensions: { code: 'BAD_USER_INPUT', reason: NOTE_TARGET_GONE },
          })
        }
        throw err
      }

      // 5. After the commit, and only when something changed.
      if (result.changed) await publishChange(ctx, ['NOTE'], [{ locationId }])
      return result.row as unknown as LocationNote | null
    },
  },

  LocationNote: {
    kind: (row) => storedTargetOf(row as unknown as NoteRow).kind.toUpperCase() as NoteTargetKind,
    targetId: (row) => {
      const target = storedTargetOf(row as unknown as NoteRow)
      return target.kind !== 'location' ? target.id : null
    },
    // ISO 8601, never the epoch text a `Date` would become (trap T18).
    updatedAt: (row) => (row as unknown as NoteRow).updatedAt.toISOString(),
    // One `User` read per request for all rows (`accountNameOf`).
    updatedBy: async (row, _, ctx: Context) => {
      const by = (row as unknown as NoteRow).updatedById
      if (!by) return null
      const account = await accountNameOf(ctx, by)
      if (!account) return null
      return { userId: by, displayName: account.displayName, deleted: account.deleted, isMe: by === ctx.userId }
    },
  },
}
