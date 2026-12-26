// The rules of the location page's Move to… (sub-locations plan tasks
// W1b.1 and W1b.2; design 2.4, 3.3, 4.6). Pure functions: the picker's rows
// and the "who gains, who loses access" compare of the move confirm.

import { canMoveTo, type LocationTreeRow, subtreeIds, topOf } from '@/types'
import { locationTreeRows } from './locationTreeRows'

/** Why a picker row can or cannot be picked. */
export type MoveTargetStatus = 'ok' | 'current' | 'tooDeep' | 'notOrganizer'

export interface MoveTarget {
  /** The new parent; `null` is "No parent (top level)". */
  id: string | null
  name: string
  /** 0 for a top location; the picker indents by it. */
  depth: number
  status: MoveTargetStatus
  /** The name of the target's top location (for the `notOrganizer` reason). */
  topName: string
}

interface Row extends LocationTreeRow {
  name: string
}

/**
 * The rows of the Move to… picker, in tree order: "No parent (top level)"
 * first, then every location, parents before children.
 *
 * - The location itself and everything inside it are left out (a move there
 *   would be a loop).
 * - Every other row is shown. A row that cannot be picked says why, and is
 *   never hidden (design guide *Patterns › Permissions*): `current` (the
 *   location is already there), `notOrganizer` (cloud: a move to another
 *   tree needs `organizer` at its top, Q45), `tooDeep` (the depth setting,
 *   Q43).
 *
 * `isOrganizerAt` is the caller's rule for a top location; local mode
 * passes nothing (one person, every right).
 */
export function moveTargets<R extends Row>(
  sortedRows: readonly R[],
  id: string,
  maxDepth: number,
  isOrganizerAt?: (topId: string) => boolean,
): MoveTarget[] {
  const row = sortedRows.find((r) => r.id === id)
  if (!row) return []
  const currentParent = row.parentId ?? null
  const ownTop = topOf(sortedRows, id)
  const inside = new Set(subtreeIds(sortedRows, id))
  const nameOf = (rowId: string) =>
    sortedRows.find((r) => r.id === rowId)?.name ?? ''

  const statusOf = (parentId: string | null): MoveTargetStatus => {
    if (parentId === currentParent) return 'current'
    if (parentId !== null && isOrganizerAt) {
      const top = topOf(sortedRows, parentId)
      if (top !== ownTop && !isOrganizerAt(top)) return 'notOrganizer'
    }
    return canMoveTo(sortedRows, id, parentId, maxDepth) === 'ok'
      ? 'ok'
      : 'tooDeep'
  }

  const targets: MoveTarget[] = [
    { id: null, name: '', depth: 0, status: statusOf(null), topName: '' },
  ]
  for (const view of locationTreeRows(sortedRows, {}, null).all) {
    if (inside.has(view.row.id)) continue
    targets.push({
      id: view.row.id,
      name: view.row.name,
      depth: view.depth,
      status: statusOf(view.row.id),
      topName: nameOf(topOf(sortedRows, view.row.id)),
    })
  }
  return targets
}

export interface MovePerson {
  userId: string
  displayName: string
  role: string
}

/**
 * Who gains and who loses access when the people of `before` (the old top
 * location) are replaced by the people of `after`. The same compare as the
 * server's `moveLocation`: the move confirm sends these ids back as
 * `expectedGain` and `expectedLoss`.
 */
export function accessChange<P extends MovePerson>(
  before: readonly P[],
  after: readonly P[],
): { gain: P[]; loss: P[] } {
  const beforeIds = new Set(before.map((p) => p.userId))
  const afterIds = new Set(after.map((p) => p.userId))
  return {
    gain: after.filter((p) => !beforeIds.has(p.userId)),
    loss: before.filter((p) => !afterIds.has(p.userId)),
  }
}
