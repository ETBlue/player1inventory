// Rejected TEMPLATE name proposals in a backup file (catalog templates plan
// PR M2b, task M2b.3; design 9.6, owner decision 3 of 2026-12-13).
//
// | File key | One row |
// |---|---|
// | `nameProposalRejections` | `{ kind, targetId, field, lang, text, rejectedAt }`; no id (a cloud id is global, a local one is the device's), no person |
//
// `kind` is the server's `CatalogKind` of the six catalog models (`item`,
// `tag`, `tagType`, `vendor`, `recipe`, `shelf`); a unit is a `field` of its
// item. The key is optional: an older file has none, and an import then
// keeps the stored rejections. The file `version` stays 1.
//
// The rules of an import, the same in both modes:
//
// | Row | What happens |
// |---|---|
// | a kind, field or language this app does not know; a unit field on a non-item; a text that is blank, over 100 code points or has a line break | skipped (`usableRejectionRow`). The server would refuse the WHOLE `rejectNameProposals` call for one such row |
// | a row whose catalog row is not in the database (local) or not in the file (cloud) | skipped. Cloud: an id that is not in the file may be another household's row, and that refuses the whole call (`FORBIDDEN`) |
// | the same row, field, language and text stored already | `skip`: kept. `replace` / `clear`: local writes the file's `rejectedAt`; cloud keeps the stored row (`rejectNameProposals` changes nothing on a stored text) |
//
// The cloud restore sends the rows to `rejectNameProposals` (no server
// change, and no bulk import exists for this model), at most 500 per call,
// after every other bulk pass, so the catalog rows exist. The person who
// restores is the one who "rejected" them, and `rejectedAt` is the time of
// the restore: the mutation takes no time. Known gap, in the plan.

import { db, type NameProposalRejectionRow } from '@/db'
import type { RejectedNameProposalsQuery } from '@/generated/graphql'
import { NAME_LANGUAGES } from '@/types'

export const REJECTION_KINDS = [
  'item',
  'tag',
  'tagType',
  'vendor',
  'recipe',
  'shelf',
] as const
type RejectionKind = (typeof REJECTION_KINDS)[number]

const FIELDS = ['names', 'packageUnitNames', 'measurementUnitNames'] as const

/** The server's limit of a name text (`MAX_SUGGESTION_TEXT`). */
const MAX_TEXT = 100

/** One row as the backup file stores it. */
export interface BackupNameProposalRejection {
  kind: RejectionKind
  targetId: string
  field: NameProposalRejectionRow['field']
  lang: string
  text: string
  /** ISO 8601 */
  rejectedAt: string
}

/** The row cleaned, or `null` when the server would refuse it. */
export function usableRejectionRow(
  row: unknown,
): BackupNameProposalRejection | null {
  if (typeof row !== 'object' || row === null) return null
  const r = row as Record<string, unknown>
  const { kind, targetId, field, lang, text, rejectedAt } = r
  if (!(REJECTION_KINDS as readonly unknown[]).includes(kind)) return null
  if (typeof targetId !== 'string' || targetId === '') return null
  if (!(FIELDS as readonly unknown[]).includes(field)) return null
  if (field !== 'names' && kind !== 'item') return null
  if (!(NAME_LANGUAGES as readonly unknown[]).includes(lang)) return null
  if (typeof text !== 'string') return null
  const clean = text.trim()
  if (clean === '' || /[\r\n]/.test(clean)) return null
  if ([...clean].length > MAX_TEXT) return null
  const time =
    typeof rejectedAt === 'string' && !Number.isNaN(Date.parse(rejectedAt))
      ? rejectedAt
      : new Date(0).toISOString()
  return {
    kind: kind as RejectionKind,
    targetId,
    field: field as BackupNameProposalRejection['field'],
    lang: lang as string,
    text: clean,
    rejectedAt: time,
  }
}

function rowsOf(payload: {
  nameProposalRejections?: unknown[]
}): BackupNameProposalRejection[] {
  return (payload.nameProposalRejections ?? []).flatMap((row) => {
    const usable = usableRejectionRow(row)
    return usable ? [usable] : []
  })
}

// ── The export ──

/** The key of a LOCAL backup, from Dexie. */
export async function localRejectionBackup(): Promise<
  BackupNameProposalRejection[]
> {
  const rows = await db.nameProposalRejections.toArray()
  return rows.map((row) => ({
    kind: row.kind,
    targetId: row.targetId,
    field: row.field,
    lang: row.lang,
    text: row.text,
    rejectedAt: row.rejectedAt.toISOString(),
  }))
}

/** The key of a CLOUD backup, from `rejectedNameProposals`. */
export function cloudRejectionBackup(
  rows: RejectedNameProposalsQuery['rejectedNameProposals'],
): BackupNameProposalRejection[] {
  // A nutrient or effect row has no web catalog row to name yet (plan PR N3)
  return rows.flatMap((row) => {
    const usable = usableRejectionRow({
      kind: row.kind,
      targetId: row.targetId,
      field: row.field,
      lang: row.lang,
      text: row.text,
      rejectedAt: row.rejectedAt,
    })
    return usable ? [usable] : []
  })
}

// ── The local import ──

const TABLE_OF = {
  item: () => db.items,
  tag: () => db.tags,
  tagType: () => db.tagTypes,
  vendor: () => db.vendors,
  recipe: () => db.recipes,
  shelf: () => db.shelves,
} as const

/**
 * Write the file's rejections into Dexie, in ONE `rw` transaction, after the
 * catalog rows. `skip` keeps a stored row; `replace` and `clear` write the
 * file's time (`clear` has emptied the table before).
 */
export async function importLocalRejections(
  payload: { nameProposalRejections?: unknown[] },
  strategy: 'skip' | 'replace' | 'clear',
): Promise<void> {
  const rows = rowsOf(payload)
  if (rows.length === 0) return
  await db.transaction(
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
      for (const row of rows) {
        if (!(await TABLE_OF[row.kind]().get(row.targetId))) continue
        const stored = await db.nameProposalRejections.get({
          kind: row.kind,
          targetId: row.targetId,
          field: row.field,
          lang: row.lang,
          text: row.text,
        })
        if (stored && strategy === 'skip') continue
        await db.nameProposalRejections.put({
          id: stored?.id ?? crypto.randomUUID(),
          ...row,
          rejectedAt: new Date(row.rejectedAt),
        })
      }
    },
  )
}

/** Empty the table (a `clear` restore). */
export async function clearLocalRejections(): Promise<void> {
  await db.nameProposalRejections.clear()
}

// ── The cloud import ──

const PAYLOAD_KEY: Record<RejectionKind, string> = {
  item: 'items',
  tag: 'tags',
  tagType: 'tagTypes',
  vendor: 'vendors',
  recipe: 'recipes',
  shelf: 'shelves',
}

/**
 * The `NameProposalInput` rows of a cloud restore: the usable rows whose
 * catalog row is IN THE FILE (see the header), one per key.
 */
export function cloudRejectionInputs(
  payload: Record<string, unknown> & { nameProposalRejections?: unknown[] },
): Array<Omit<BackupNameProposalRejection, 'rejectedAt'>> {
  const idsOf = new Map<RejectionKind, Set<string>>()
  for (const kind of REJECTION_KINDS) {
    const list = payload[PAYLOAD_KEY[kind]]
    idsOf.set(
      kind,
      new Set(
        (Array.isArray(list) ? list : []).flatMap((row) =>
          typeof row === 'object' &&
          row !== null &&
          typeof (row as { id?: unknown }).id === 'string'
            ? [(row as { id: string }).id]
            : [],
        ),
      ),
    )
  }
  const seen = new Set<string>()
  const out: Array<Omit<BackupNameProposalRejection, 'rejectedAt'>> = []
  for (const row of rowsOf(payload)) {
    if (!idsOf.get(row.kind)?.has(row.targetId)) continue
    const key = `${row.kind}:${row.targetId}:${row.field}:${row.lang}:${row.text}`
    if (seen.has(key)) continue
    seen.add(key)
    const { rejectedAt: _time, ...input } = row
    out.push(input)
  }
  return out
}
