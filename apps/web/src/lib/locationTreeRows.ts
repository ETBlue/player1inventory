// The rows of a location tree as the switchers and Settings › Locations show
// them (sub-locations plan PR W1a, tasks W1a.5 and W1a.6; design 4.2 and
// 4.6). Pure functions; the fold state comes from `useLocationTreeRows`.
//
// - The caller passes the rows ALREADY SORTED by the person's **Sort by**
//   (`useLocationSort().sorted`). `buildLocationTree` keeps the list order
//   among the children of each parent, so the sort applies per parent and a
//   child never leaves its parent (design 4.2).
// - A row is shown when every row above it is open. A row is open when the
//   person opened it, or, until they fold it, when it holds the active
//   location (the branch with the active row is open, so the active row is
//   always visible). Everything else is folded by default (Q42).

import {
  buildLocationTree,
  type LocationTreeNode,
  type LocationTreeRow,
  locationPath,
  searchText,
} from '@/types'

/** One row of the tree as a list shows it. */
export interface LocationTreeRowView<Row extends LocationTreeRow> {
  row: Row
  /** 0 for a top row (or a row whose parent is not in the list). */
  depth: number
  /** The parent in THIS list, or null. */
  parentId: string | null
  /** How many rows are right inside this one. */
  childCount: number
  /** The row's children show (only means something with `childCount > 0`). */
  open: boolean
  /** The names of the rows above it, "House › Go bag", or '' for a top row. */
  parentPath: string
}

/** Explicit fold states the person chose, by location id: `true` = open. */
export type LocationFolds = Readonly<Record<string, boolean>>

/** The ids of the rows above `id` in `rows` (not `id` itself). */
function ancestorIds(
  nodes: readonly LocationTreeNode<LocationTreeRow>[],
  id: string,
): string[] {
  const walk = (
    list: readonly LocationTreeNode<LocationTreeRow>[],
    above: string[],
  ): string[] | null => {
    for (const node of list) {
      if (node.row.id === id) return above
      const found = walk(node.children, [...above, node.row.id])
      if (found) return found
    }
    return null
  }
  return walk(nodes, []) ?? []
}

/** Is the row open: the person's choice, else "it holds the active row". */
export function isLocationOpen(
  id: string,
  folds: LocationFolds,
  activeAncestors: ReadonlySet<string>,
): boolean {
  return folds[id] ?? activeAncestors.has(id)
}

/**
 * Every row of the tree, parents before children, each with its depth, its
 * parent path and its fold state. `visible` leaves out the rows under a
 * folded row; `all` is for a search, which shows every match.
 */
export function locationTreeRows<Row extends LocationTreeRow>(
  sortedRows: readonly Row[],
  folds: LocationFolds,
  activeId: string | null | undefined,
): { all: LocationTreeRowView<Row>[]; visible: LocationTreeRowView<Row>[] } {
  const tree = buildLocationTree(sortedRows)
  const activeAncestors = new Set(activeId ? ancestorIds(tree, activeId) : [])
  const all: LocationTreeRowView<Row>[] = []
  const visible: LocationTreeRowView<Row>[] = []
  const walk = (
    nodes: readonly LocationTreeNode<Row>[],
    depth: number,
    parentId: string | null,
    shown: boolean,
  ) => {
    for (const node of nodes) {
      const open = isLocationOpen(node.row.id, folds, activeAncestors)
      const view: LocationTreeRowView<Row> = {
        row: node.row,
        depth,
        parentId,
        childCount: node.children.length,
        open,
        parentPath: parentId === null ? '' : locationPath(sortedRows, parentId),
      }
      all.push(view)
      if (shown) visible.push(view)
      walk(node.children, depth + 1, node.row.id, shown && open)
    }
  }
  walk(tree, 0, null, true)
  return { all, visible }
}

/** Does the list hold any sub-location (a row with a parent in the list)? */
export function hasSubLocations(rows: readonly LocationTreeRow[]): boolean {
  const ids = new Set(rows.map((row) => row.id))
  return rows.some((row) => !!row.parentId && ids.has(row.parentId))
}

/**
 * The full order after a drag among the rows of ONE parent (design 4.6):
 * `activeId` takes the place of `overId` among its siblings, and every row
 * keeps its children right after it (parents before children). `null` when
 * the two rows have different parents: a drag never moves a row into
 * another location.
 */
export function reorderAmongSiblings<Row extends LocationTreeRow>(
  sortedRows: readonly Row[],
  activeId: string,
  overId: string,
): string[] | null {
  const tree = buildLocationTree(sortedRows)
  const { all } = locationTreeRows(sortedRows, {}, null)
  const parentOf = new Map(all.map((view) => [view.row.id, view.parentId]))
  if (!parentOf.has(activeId) || !parentOf.has(overId)) return null
  if (parentOf.get(activeId) !== parentOf.get(overId)) return null
  const move = (nodes: LocationTreeNode<Row>[]): LocationTreeNode<Row>[] => {
    const from = nodes.findIndex((node) => node.row.id === activeId)
    const to = nodes.findIndex((node) => node.row.id === overId)
    if (from !== -1 && to !== -1) {
      const next = [...nodes]
      const [moved] = next.splice(from, 1)
      if (moved) next.splice(to, 0, moved)
      return next
    }
    return nodes.map((node) => ({ ...node, children: move(node.children) }))
  }
  const out: string[] = []
  const flatten = (nodes: readonly LocationTreeNode<Row>[]) => {
    for (const node of nodes) {
      out.push(node.row.id)
      flatten(node.children)
    }
  }
  flatten(move(tree))
  return out
}

/**
 * The rows a search in the location switcher shows (owner request, review of
 * PR #729): every row whose name matches, and every row above a match, so a
 * match is always seen inside its parents. The rows keep the tree order and
 * their depth. A parent that is shown for a match is open (`open: true`),
 * whatever the person's fold state; `matched` tells a match from a parent
 * that is only shown for one. Folds do not hide a match.
 */
export function searchLocationTreeRows<Row extends LocationTreeRow>(
  all: readonly LocationTreeRowView<Row>[],
  query: string,
): (LocationTreeRowView<Row> & { matched: boolean })[] {
  const q = searchText(query.trim())
  const parentOf = new Map(all.map((view) => [view.row.id, view.parentId]))
  const matched = new Set(
    all
      .filter((view) => searchText(view.row.name ?? '').includes(q))
      .map((view) => view.row.id),
  )
  const keep = new Set<string>()
  // Rows with a match below them: shown open
  const openForMatch = new Set<string>()
  for (const id of matched) {
    keep.add(id)
    let parent = parentOf.get(id) ?? null
    while (parent !== null && !openForMatch.has(parent)) {
      openForMatch.add(parent)
      keep.add(parent)
      parent = parentOf.get(parent) ?? null
    }
  }
  return all
    .filter((view) => keep.has(view.row.id))
    .map((view) => ({
      ...view,
      open: openForMatch.has(view.row.id),
      matched: matched.has(view.row.id),
    }))
}
