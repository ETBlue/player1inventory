// The rules of a location move (sub-locations plan tasks W1b.1 and W1b.2;
// design 2.4, 3.3, 4.6). Pure functions: the choices of the Info tab's
// "Parent location" field and the "who gains, who loses access" compare of
// the move confirm.

import { canMoveTo, type LocationTreeRow, subtreeIds, topOf } from '@/types'
import { locationTreeRows } from './locationTreeRows'

/** Why a choice can or cannot be picked. */
export type MoveTargetStatus =
  | 'ok'
  | 'current'
  | 'inside'
  | 'tooDeep'
  | 'notOrganizer'

export interface MoveTarget {
  /** The new parent; `null` is "None (top location)". */
  id: string | null
  name: string
  /** 0 for a top location; the field indents by it. */
  depth: number
  status: MoveTargetStatus
  /** The name of the target's top location (for the `notOrganizer` reason). */
  topName: string
}

interface Row extends LocationTreeRow {
  name: string
}

/**
 * The choices of the "Parent location" field, in tree order: "None (top
 * location)" first, then every location, parents before children.
 *
 * Every row is shown. A row that cannot be picked says why, and is never
 * hidden (design guide *Patterns › Permissions*): `inside` (the location
 * itself or one of its sub-locations: a move there would be a loop),
 * `notOrganizer` (cloud: a move to another tree needs `organizer` at its
 * top, Q45), `tooDeep` (the depth setting, Q43). `current` is the stored
 * parent: the field may always pick it again.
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
    targets.push({
      id: view.row.id,
      name: view.row.name,
      depth: view.depth,
      status: inside.has(view.row.id) ? 'inside' : statusOf(view.row.id),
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
