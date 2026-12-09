import type { PlaceNote } from '@/hooks/useLocationNotes'
import { noteTargetKey } from '@/types'

// The "new" dot of the notes button (notes design 2026-12-07, L10 and
// section 10.2; notes plan task 7.1).
//
// One `localStorage` key, `notes-seen`, holds a JSON map of the note times
// this device has shown:
//
//   { "<locationId>|<targetKey>": "<updatedAt ISO>" }
//
// A note is "unseen" when its `updatedAt` differs from the stored time, and
// it was not written by the person on this device (`updatedBy.isMe`). So a
// note the person saved never shows the dot, and a note someone else changed
// shows it until the panel that holds it is opened here.
//
// Per device on purpose: it is a hint, not data. Every access is in
// try/catch: a private window or blocked site data may throw, and then every
// note counts as seen (no dot is better than a dot that never goes away).

export const NOTES_SEEN_KEY = 'notes-seen'

type SeenMap = Record<string, string>

function seenKey(locationId: string, note: PlaceNote): string {
  return `${locationId}|${noteTargetKey(note.target)}`
}

function readSeen(): SeenMap | null {
  try {
    const raw = localStorage.getItem(NOTES_SEEN_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
      return {}
    return parsed as SeenMap
  } catch {
    return null
  }
}

/** `true` when this device has not shown this version of the note. */
export function isNoteUnseen(locationId: string, note: PlaceNote): boolean {
  if (note.updatedBy?.isMe) return false
  const seen = readSeen()
  // Storage that cannot be read: treat as seen (no dot)
  if (seen === null) return false
  return seen[seenKey(locationId, note)] !== note.updatedAt.toISOString()
}

/** Remember that these notes were shown on this device. */
export function markNotesSeen(
  locationId: string,
  notes: readonly PlaceNote[],
): void {
  if (notes.length === 0) return
  const seen = readSeen()
  if (seen === null) return
  let changed = false
  for (const note of notes) {
    const key = seenKey(locationId, note)
    const at = note.updatedAt.toISOString()
    if (seen[key] !== at) {
      seen[key] = at
      changed = true
    }
  }
  if (!changed) return
  try {
    localStorage.setItem(NOTES_SEEN_KEY, JSON.stringify(seen))
  } catch {
    // A full or blocked storage: the dot may show again next time. Harmless.
  }
}
