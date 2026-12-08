import { cleanText, parseNoteTarget } from '@/types'

// The one check of a backup file's location note row (notes plan PR 5,
// review fix). Both import paths use it, so a row is skipped in both modes
// for the same reasons:
//
// | Row | Why it is skipped |
// |---|---|
// | no `locationId`, `targetKey` or `text` string | GraphQL would refuse the whole mutation (`String!`) |
// | a key `parseNoteTarget` cannot read | the server skips it too |
// | a blank text | no text is no note (the server skips it too) |
// | a text over 1000 code points | the server refuses the WHOLE batch (`TEXT_TOO_LONG`) |
// | an `updatedAt` that is not a time | the server refuses the WHOLE batch (`BAD_USER_INPUT`) |
//
// The local import then also skips a row whose location or target row the
// database does not have. The cloud import leaves that check to the server
// (it skips such a row) and to the import check (a location the caller
// cannot write).

/** A note row an import can send or store. */
export interface UsableBackupNote {
  locationId: string
  targetKey: string
  /** Cleaned by `cleanText`, never empty. */
  text: string
  /** Missing in the file: the time of the import. */
  updatedAt?: Date
}

/** The row as an import uses it, or `null` when the import must skip it. */
export function usableBackupNote(row: unknown): UsableBackupNote | null {
  const raw = row as Record<string, unknown> | null | undefined
  if (!raw) return null
  const { locationId, targetKey, text, updatedAt } = raw
  if (typeof locationId !== 'string' || locationId === '') return null
  if (typeof targetKey !== 'string' || !parseNoteTarget(targetKey)) return null
  if (typeof text !== 'string') return null
  let cleaned: string | null
  try {
    cleaned = cleanText(text)
  } catch {
    return null
  }
  if (cleaned === null) return null
  if (updatedAt == null) return { locationId, targetKey, text: cleaned }
  const time =
    updatedAt instanceof Date
      ? updatedAt
      : typeof updatedAt === 'string'
        ? new Date(updatedAt)
        : null
  if (!time || Number.isNaN(time.getTime())) return null
  return { locationId, targetKey, text: cleaned, updatedAt: time }
}
