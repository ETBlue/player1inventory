// Rejected TEMPLATE name proposals in local mode (Dexie v27; catalog
// templates plan PR M2b, design 9.6, owner decision 3 of 2026-12-13). The
// local twins of the cloud `rejectedNameProposals`, `rejectNameProposals`
// and `restoreNameProposals` (`apps/server/src/resolvers/nameSuggestion.resolver.ts`).
//
// | Writer | Rule (the server's) |
// |---|---|
// | `rejectNameProposalsLocal(proposals)` | the text is trimmed; a blank text, a unit field on a non-item or an unknown language is skipped (the server refuses the call; the page never sends one); a row that is gone is skipped; the same row, field, language and text is stored once. Answers how many were new |
// | `restoreNameProposalsLocal(ids)` | deletes the rows. Answers how many |
// | `deleteNameProposalRejectionsOf(kind, id)` | the cascade of a catalog row delete (the cloud ON DELETE CASCADE) |
import { NAME_LANGUAGES } from '@/types'
import { db, type NameProposalRejectionRow } from './index'

export type RejectionKind = NameProposalRejectionRow['kind']

/** One template proposal to reject (the cloud `NameProposalInput`). */
export interface NameProposalInputLocal {
  kind: RejectionKind
  targetId: string
  field: NameProposalRejectionRow['field']
  lang: string
  text: string
}

/** Every stored rejection, oldest first (the cloud order). */
export async function getNameProposalRejections(): Promise<
  NameProposalRejectionRow[]
> {
  const rows = await db.nameProposalRejections.toArray()
  return rows.sort(
    (a, b) =>
      a.rejectedAt.getTime() - b.rejectedAt.getTime() ||
      a.id.localeCompare(b.id),
  )
}

const TABLE_OF = {
  item: () => db.items,
  tag: () => db.tags,
  tagType: () => db.tagTypes,
  vendor: () => db.vendors,
  recipe: () => db.recipes,
  shelf: () => db.shelves,
} as const

/** The input rules of the server's `cleanInput`, as a skip. */
function usable(p: NameProposalInputLocal): NameProposalInputLocal | null {
  if (!(p.kind in TABLE_OF)) return null
  if (p.field !== 'names' && p.kind !== 'item') return null
  if (!(NAME_LANGUAGES as readonly string[]).includes(p.lang)) return null
  const text = p.text.trim()
  if (text === '' || /[\r\n]/.test(text)) return null
  return { ...p, text }
}

/**
 * Store rejected template proposals. One `rw` transaction. Answers how
 * many rows were new.
 */
export async function rejectNameProposalsLocal(
  proposals: readonly NameProposalInputLocal[],
  rejectedAt: Date = new Date(),
): Promise<number> {
  const clean = proposals.flatMap((p) => {
    const ok = usable(p)
    return ok ? [ok] : []
  })
  if (clean.length === 0) return 0
  return db.transaction(
    'rw',
    [
      db.nameProposalRejections,
      db.items,
      db.tags,
      db.tagTypes,
      db.vendors,
      db.recipes,
      db.shelves,
    ],
    async () => {
      let added = 0
      for (const p of clean) {
        const row = await TABLE_OF[p.kind]().get(p.targetId)
        if (!row) continue
        const stored = await db.nameProposalRejections.get({
          kind: p.kind,
          targetId: p.targetId,
          field: p.field,
          lang: p.lang,
          text: p.text,
        })
        if (stored) continue
        await db.nameProposalRejections.add({
          id: crypto.randomUUID(),
          ...p,
          rejectedAt,
        })
        added += 1
      }
      return added
    },
  )
}

/** Forget rejections: the page proposes the texts again. */
export async function restoreNameProposalsLocal(
  ids: readonly string[],
): Promise<number> {
  if (ids.length === 0) return 0
  return db.transaction('rw', db.nameProposalRejections, async () => {
    const stored = await db.nameProposalRejections.bulkGet([...ids])
    const found = stored.flatMap((row) => (row ? [row.id] : []))
    await db.nameProposalRejections.bulkDelete(found)
    return found.length
  })
}

/**
 * The cascade of a catalog row delete: its rejections go with it. Call it
 * inside the delete's own transaction when there is one (that transaction
 * must list `db.nameProposalRejections`).
 */
export async function deleteNameProposalRejectionsOf(
  kind: RejectionKind,
  id: string,
): Promise<void> {
  await db.nameProposalRejections
    .where('targetId')
    .equals(id)
    .filter((row) => row.kind === kind)
    .delete()
}
