// The location tree rules (sub-locations design 2026-12-25, 2.3; plan PR S1,
// task S1.2). Pure functions, shared by the server and both web modes, so the
// two sides never disagree on what a level, a cycle or a path is.
//
// Words used here:
//
// - A TOP location has no parent (`parentId` null or absent). Its level is 0.
// - The LEVEL of a row is the number of steps up to its top. A sub-location
//   right inside a top location is level 1.
// - The HEIGHT of a row is the number of levels below it. A row with no
//   children has height 0.
// - The household setting `maxLocationDepth` (Q43) is the deepest level any
//   row may have: 1 to 8, default 4.
//
// A row whose parent is not in the list is read as a top row, and a chain that
// loops is cut where it repeats. So an old or broken backup never makes these
// functions loop or throw.

/** The smallest, the largest and the default `maxLocationDepth` (Q43). */
export const MIN_LOCATION_DEPTH = 1
export const MAX_LOCATION_DEPTH = 8
export const DEFAULT_LOCATION_DEPTH = 4

/** The separator of a location path: "House › Go bag › Power" (design 4.1). */
export const LOCATION_PATH_SEPARATOR = ' › '

/** The refusal reasons of a tree write (design 2.3). */
export type LocationTreeProblem = 'LOCATION_CYCLE' | 'LOCATION_TREE_TOO_DEEP'

/** What the tree rules need to know about a location. */
export interface LocationTreeRow {
  id: string
  parentId?: string | null
  name?: string
}

/** One node of `buildLocationTree`. */
export interface LocationTreeNode<Row extends LocationTreeRow = LocationTreeRow> {
  row: Row
  children: LocationTreeNode<Row>[]
}

function byId<Row extends LocationTreeRow>(rows: readonly Row[]): Map<string, Row> {
  return new Map(rows.map((row) => [row.id, row]))
}

/**
 * The ids from `id` up to its top, `id` first. A parent that is missing ends
 * the chain (that row is the top). A repeated id ends it too, so a loop in a
 * broken list cannot make this run forever.
 */
function chainUp(rows: ReadonlyMap<string, LocationTreeRow>, id: string): string[] {
  const chain: string[] = []
  const seen = new Set<string>()
  let current: string | undefined = id
  while (current !== undefined && rows.has(current) && !seen.has(current)) {
    chain.push(current)
    seen.add(current)
    const parentId: string | null | undefined = rows.get(current)?.parentId
    current = parentId ?? undefined
  }
  return chain
}

/** The parent id of `id`, or null when it is a top row (or its parent is missing). */
function parentIn(rows: ReadonlyMap<string, LocationTreeRow>, id: string): string | null {
  const parentId = rows.get(id)?.parentId ?? null
  return parentId !== null && rows.has(parentId) ? parentId : null
}

/** The children of every row, by parent id. A row with a missing parent is nobody's child. */
function childrenOf<Row extends LocationTreeRow>(rows: readonly Row[]): Map<string, Row[]> {
  const map = byId(rows)
  const children = new Map<string, Row[]>()
  for (const row of rows) {
    const parentId = parentIn(map, row.id)
    if (parentId === null) continue
    const list = children.get(parentId) ?? []
    list.push(row)
    children.set(parentId, list)
  }
  return children
}

/**
 * The tree of `rows`: the top rows, each with its children, in the order of
 * `rows`. A row with a missing parent is a top row. A row in a loop (only a
 * broken list has one) is left out.
 */
export function buildLocationTree<Row extends LocationTreeRow>(
  rows: readonly Row[],
): LocationTreeNode<Row>[] {
  const children = childrenOf(rows)
  const map = byId(rows)
  const build = (row: Row, seen: Set<string>): LocationTreeNode<Row> => {
    seen.add(row.id)
    return {
      row,
      children: (children.get(row.id) ?? [])
        .filter((child) => !seen.has(child.id))
        .map((child) => build(child, seen)),
    }
  }
  return rows.filter((row) => parentIn(map, row.id) === null).map((row) => build(row, new Set()))
}

/** The level of `id`: 0 for a top row, 1 for a row right inside a top row, and so on. */
export function levelOf(rows: readonly LocationTreeRow[], id: string): number {
  return Math.max(chainUp(byId(rows), id).length - 1, 0)
}

/** The top row of `id` (`id` itself for a top row, or for an id not in `rows`). */
export function topOf(rows: readonly LocationTreeRow[], id: string): string {
  const chain = chainUp(byId(rows), id)
  return chain[chain.length - 1] ?? id
}

/** `id` and every row under it, `id` first, parents before children. */
export function subtreeIds(rows: readonly LocationTreeRow[], id: string): string[] {
  const children = childrenOf(rows)
  const out: string[] = []
  const seen = new Set<string>()
  const queue = [id]
  while (queue.length > 0) {
    const next = queue.shift() as string
    if (seen.has(next)) continue
    seen.add(next)
    out.push(next)
    for (const child of children.get(next) ?? []) queue.push(child.id)
  }
  return out
}

/** How many levels are under `id`: 0 for a row with no children. */
export function heightOf(rows: readonly LocationTreeRow[], id: string): number {
  const children = childrenOf(rows)
  const height = (current: string, seen: Set<string>): number => {
    seen.add(current)
    let max = 0
    for (const child of children.get(current) ?? []) {
      if (seen.has(child.id)) continue
      max = Math.max(max, 1 + height(child.id, seen))
    }
    return max
  }
  return height(id, new Set())
}

/** The names from the top down to `id`, joined with " › ": "House › Go bag › Power". */
export function locationPath(rows: readonly LocationTreeRow[], id: string): string {
  return chainUp(byId(rows), id)
    .reverse()
    .map((rowId) => rows.find((row) => row.id === rowId)?.name ?? '')
    .join(LOCATION_PATH_SEPARATOR)
}

/**
 * May `id` (with everything under it) move inside `newParentId`? `null` moves
 * it to the top (a promotion). The rules of design 2.3:
 *
 * | Case | Answer |
 * |---|---|
 * | the new parent is `id` itself, or any row under it | `LOCATION_CYCLE` |
 * | level(new parent) + 1 + height(`id`) > `maxDepth` | `LOCATION_TREE_TOO_DEEP` |
 * | otherwise | `'ok'` |
 *
 * The cycle check walks UP from the new parent: if `id` is on that chain, the
 * new parent is inside `id`. For a row not in `rows` yet (a new location),
 * use `canAddInside`.
 */
export function canMoveTo(
  rows: readonly LocationTreeRow[],
  id: string,
  newParentId: string | null,
  maxDepth: number,
): 'ok' | LocationTreeProblem {
  if (newParentId === null) return heightOf(rows, id) <= maxDepth ? 'ok' : 'LOCATION_TREE_TOO_DEEP'
  const map = byId(rows)
  if (chainUp(map, newParentId).includes(id)) return 'LOCATION_CYCLE'
  if (newParentId === id) return 'LOCATION_CYCLE'
  const level = levelOf(rows, newParentId) + 1 + heightOf(rows, id)
  return level <= maxDepth ? 'ok' : 'LOCATION_TREE_TOO_DEEP'
}

/** May a NEW location go inside `parentId`? Its level would be level(parent) + 1. */
export function canAddInside(
  rows: readonly LocationTreeRow[],
  parentId: string,
  maxDepth: number,
): 'ok' | 'LOCATION_TREE_TOO_DEEP' {
  return levelOf(rows, parentId) + 1 <= maxDepth ? 'ok' : 'LOCATION_TREE_TOO_DEEP'
}

/**
 * The deepest tree: its top row and its height (the levels under the top), or
 * null when `rows` is empty. On a tie, the first top in `rows` wins. The depth
 * setting may not go below this height (design 2.3).
 */
export function deepestTree<Row extends LocationTreeRow>(
  rows: readonly Row[],
): { top: Row; depth: number } | null {
  const map = byId(rows)
  let best: { top: Row; depth: number } | null = null
  for (const row of rows) {
    if (parentIn(map, row.id) !== null) continue
    const depth = heightOf(rows, row.id)
    if (best === null || depth > best.depth) best = { top: row, depth }
  }
  return best
}
