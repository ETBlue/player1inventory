// The ONE writer of the location tree columns, `Location.parentId` and
// `Location.topLocationId` (sub-locations design 2026-12-25, 2.3; plan PR S1,
// task S1.3). `createLocation`, `moveLocation`, `deleteLocation`, the location
// import and the first location of a household all write through here.
//
// `topLocationId` is a stored copy of the top of the `parentId` chain, kept so
// a role check stays one read (lib/authz.ts: every role on a sub-location is
// the role on its top location). A wrong copy gives wrong access, so nothing
// else may write either column. `assertTreeConsistent`
// (src/test/assertTreeConsistent.ts) checks the copy after every tree test.
//
// Every function here reads the tree through `tx` and expects the caller to
// hold the household lock (`lockHouseholdOrForbid`, decision T16), so two tree
// writes at the same time cannot build a cycle (design 2.3, risk R4).
//
// The pure rules (levels, cycles, paths) are in `@p1i/types`
// (packages/types/src/locationTree.ts), shared with the web.

import { randomUUID } from 'node:crypto'
import { GraphQLError } from 'graphql'
import type { Prisma } from '@prisma/client'
import {
  canAddInside,
  canMoveTo,
  DEFAULT_LOCATION_DEPTH,
  deepestTree,
  heightOf,
  levelOf,
  type LocationTreeProblem,
  subtreeIds,
  topOf,
} from '@p1i/types'
import { forbidden } from './authz.js'

type Tx = Prisma.TransactionClient

/** One location as the tree writers read it. */
export interface TreeRow {
  id: string
  name: string
  parentId: string | null
  topLocationId: string
}

/** The refusal of a tree write: `BAD_USER_INPUT` with `extensions.reason`. */
export function treeRefusal(
  reason: LocationTreeProblem | 'LOCATION_MOVE_CHANGED' | 'SUB_LOCATION_HAS_NO_MEMBERS',
  message: string,
  extensions: Record<string, unknown> = {},
): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', reason, ...extensions } })
}

const MESSAGES: Record<LocationTreeProblem, string> = {
  LOCATION_CYCLE: 'A location cannot go inside itself or inside a location that is inside it.',
  LOCATION_TREE_TOO_DEEP: 'This would make the location tree deeper than the household allows.',
}

/** Every location of `householdId`, with its tree columns. */
export async function householdTree(tx: Tx, householdId: string): Promise<TreeRow[]> {
  const rows = await tx.location.findMany({
    where: { householdId },
    select: { id: true, name: true, parentId: true, topLocationId: true },
  })
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    parentId: row.parentId ?? null,
    topLocationId: row.topLocationId,
  }))
}

/** The household's depth setting (Q43). */
export async function maxDepthOf(tx: Tx, householdId: string): Promise<number> {
  const row = await tx.household.findUnique({
    where: { id: householdId },
    select: { maxLocationDepth: true },
  })
  return row?.maxLocationDepth ?? DEFAULT_LOCATION_DEPTH
}

/**
 * The id and the tree columns of a NEW location (plan P2).
 *
 * The id is made here with `randomUUID()`, so a top location can name itself
 * in `topLocationId` in the same INSERT (a row may point to itself in one
 * statement). A sub-location takes its parent's top. A parent that is not a
 * location of `householdId` is `FORBIDDEN`; a parent at the deepest level
 * the setting allows is `LOCATION_TREE_TOO_DEEP`.
 *
 * `id` lets the import keep the id in the file. `rows` lets a caller that
 * already read the tree (the import) skip the read.
 */
export async function newLocationData(
  tx: Tx,
  args: { householdId: string; parentId?: string | null; id?: string; rows?: readonly TreeRow[] },
): Promise<{ id: string; parentId: string | null; topLocationId: string }> {
  const id = args.id ?? randomUUID()
  const parentId = args.parentId ?? null
  if (parentId === null) return { id, parentId: null, topLocationId: id }
  const rows = args.rows ?? (await householdTree(tx, args.householdId))
  const parent = rows.find((row) => row.id === parentId)
  if (!parent) throw forbidden()
  const depth = await maxDepthOf(tx, args.householdId)
  if (canAddInside(rows, parentId, depth) !== 'ok') {
    throw treeRefusal('LOCATION_TREE_TOO_DEEP', MESSAGES.LOCATION_TREE_TOO_DEEP)
  }
  return { id, parentId, topLocationId: parent.topLocationId }
}

/**
 * Refuse a move that breaks a tree rule (design 2.3): `LOCATION_CYCLE` or
 * `LOCATION_TREE_TOO_DEEP`. Read-only; call it before any write.
 */
export function requireMoveAllowed(
  rows: readonly TreeRow[],
  id: string,
  newParentId: string | null,
  maxDepth: number,
): void {
  const verdict = canMoveTo(rows, id, newParentId, maxDepth)
  if (verdict !== 'ok') throw treeRefusal(verdict, MESSAGES[verdict])
}

/**
 * Move `id`, with everything under it, inside `newParentId` (`null` makes it
 * a top location: a promotion). At most two statements: the row's
 * `parentId`, then `topLocationId` of the whole subtree when the top
 * changes. `rows` is the tree as read under the lock, before the move.
 *
 * Returns the old and the new top. The caller has already checked the rules
 * (`requireMoveAllowed`) and the roles, and writes the member rows a
 * promotion or a demotion needs.
 */
export async function moveSubtree(
  tx: Tx,
  rows: readonly TreeRow[],
  id: string,
  newParentId: string | null,
): Promise<{ fromTop: string; toTop: string }> {
  const fromTop = topOf(rows, id)
  const toTop = newParentId === null ? id : topOf(rows, newParentId)
  await tx.location.update({ where: { id }, data: { parentId: newParentId } })
  if (toTop !== fromTop) {
    await tx.location.updateMany({
      where: { id: { in: subtreeIds(rows, id) } },
      data: { topLocationId: toTop },
    })
  }
  return { fromTop, toTop }
}

/**
 * Delete `id` (design 2.4, Q59). Two modes:
 *
 * | Mode | What happens |
 * |---|---|
 * | `moveUp` (the default) | the children move up one level: into `id`'s parent, or, when `id` is a top location, each child becomes a top location with its own subtree |
 * | `deleteAll` | `id` and every row under it go in ONE statement (the `NO ACTION` keys are checked at its end) |
 *
 * Returns the number of locations deleted and the children that became top
 * locations (the caller gives them the deleted top's members, owner answer
 * N3). The stock, carts, logs and notes of each deleted row go by cascade.
 */
export async function deleteWithChildren(
  tx: Tx,
  rows: readonly TreeRow[],
  id: string,
  mode: 'moveUp' | 'deleteAll',
): Promise<{ deleted: number; promoted: string[] }> {
  if (mode === 'deleteAll') {
    const { count } = await tx.location.deleteMany({ where: { id: { in: subtreeIds(rows, id) } } })
    return { deleted: count, promoted: [] }
  }
  const row = rows.find((r) => r.id === id)
  const children = rows.filter((r) => r.parentId === id)
  const promoted: string[] = []
  if (row && row.parentId !== null) {
    // Inside the same tree: the top does not change.
    if (children.length > 0) {
      await tx.location.updateMany({ where: { parentId: id }, data: { parentId: row.parentId } })
    }
  } else {
    for (const child of children) {
      await moveSubtree(tx, rows, child.id, null)
      promoted.push(child.id)
    }
  }
  await tx.location.delete({ where: { id } })
  return { deleted: 1, promoted }
}

/**
 * Refuse a depth setting below the deepest tree of the household (design
 * 2.3): `LOCATION_TREE_TOO_DEEP` with `extensions.locationName` (the top of
 * that tree) and `extensions.depth` (its levels).
 */
export function requireDepthFits(rows: readonly TreeRow[], depth: number): void {
  const deepest = deepestTree(rows)
  if (deepest && deepest.depth > depth) {
    throw treeRefusal(
      'LOCATION_TREE_TOO_DEEP',
      `${deepest.top.name} is ${deepest.depth} levels deep.`,
      { locationName: deepest.top.name, depth: deepest.depth },
    )
  }
}

/** One location of an import, as the tree check reads it. */
export interface ImportedTreeRow {
  id: string
  name: string
  parentId?: string | null
}

/**
 * Check the tree of a location import before any write (sub-locations design
 * 5.2, owner answer N12), and give the order to create the NEW rows in:
 * parents before children.
 *
 * - `stored`: the household's locations as they are now (`householdTree`).
 * - `input`: the import's locations. A row whose id is in `existing` is
 *   already stored; an import never moves it, so its stored parent counts and
 *   its `parentId` in the file is not read.
 *
 * | The file has | Answer |
 * |---|---|
 * | a parent that is neither in the file nor a location of the household | `FORBIDDEN` |
 * | a cycle | `LOCATION_CYCLE` |
 * | a row deeper than `maxDepth` | `LOCATION_TREE_TOO_DEEP`, with `locationName` (the top of that tree) and `depth` (its levels) |
 *
 * Returns the ids of the new rows in creation order, and the parents outside
 * the file (the caller checks the caller's role on those).
 */
export function planImportedTree(
  stored: readonly TreeRow[],
  input: readonly ImportedTreeRow[],
  existing: ReadonlySet<string>,
  maxDepth: number,
): { order: string[]; outsideParents: string[] } {
  const combined = new Map<string, { id: string; name: string; parentId: string | null }>()
  for (const row of stored) combined.set(row.id, { id: row.id, name: row.name, parentId: row.parentId })
  const fresh = input.filter((row) => !existing.has(row.id))
  for (const row of fresh) {
    combined.set(row.id, { id: row.id, name: row.name, parentId: row.parentId ?? null })
  }
  const inFile = new Set(input.map((row) => row.id))
  const outsideParents = new Set<string>()
  for (const row of fresh) {
    const parentId = row.parentId ?? null
    if (parentId === null) continue
    if (!combined.has(parentId)) throw forbidden()
    if (!inFile.has(parentId)) outsideParents.add(parentId)
  }
  // A cycle: walking up from a new row comes back to a row already seen.
  for (const row of fresh) {
    const seen = new Set<string>()
    let current: string | null = row.id
    while (current !== null) {
      if (seen.has(current)) throw treeRefusal('LOCATION_CYCLE', MESSAGES.LOCATION_CYCLE)
      seen.add(current)
      current = combined.get(current)?.parentId ?? null
    }
  }
  const rows = [...combined.values()]
  for (const row of fresh) {
    if (levelOf(rows, row.id) > maxDepth) {
      const top = topOf(rows, row.id)
      const depth = heightOf(rows, top)
      const locationName = combined.get(top)?.name ?? ''
      throw treeRefusal(
        'LOCATION_TREE_TOO_DEEP',
        `${locationName} is ${depth} levels deep. The household allows ${maxDepth}.`,
        { locationName, depth },
      )
    }
  }
  const order = fresh
    .map((row, index) => ({ id: row.id, level: levelOf(rows, row.id), index }))
    .sort((a, b) => a.level - b.level || a.index - b.index)
    .map((entry) => entry.id)
  return { order, outsideParents: [...outsideParents] }
}
