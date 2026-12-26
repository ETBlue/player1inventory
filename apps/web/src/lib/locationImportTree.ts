// The location tree of a LOCAL backup import (sub-locations plan PR W1a,
// task W1a.7; design 5.2, owner answer N12). The local twin of the server's
// `planImportedTree` (`apps/server/src/lib/locationTree.ts`), with the same
// rules:
//
// | Case | What happens |
// |---|---|
// | a file with no `parentId` (made before sub-locations) | every location is a top location |
// | a location that is already stored | keeps its stored parent: an import never moves a stored location |
// | a parent that is neither in the file nor stored | the row becomes a top location (a broken file) |
// | "My Home" (`isDefault`, or the id `'local'`) | always a top location (N11) |
// | a loop in the parents | the whole import is refused (`LOCATION_CYCLE`) |
// | a tree deeper than the depth setting | the whole import is refused, naming the tree (`LOCATION_TREE_TOO_DEEP`, N12) |
//
// The check runs BEFORE the import writes anything (the `clear` strategy
// deletes the database first), and the rows it returns are in the order to
// write them: parents before children.

import {
  DEFAULT_LOCATION_ID,
  heightOf,
  type Location,
  type LocationTreeProblem,
  levelOf,
  topOf,
} from '@/types'

/** A refused local import tree. `locationName` and `depth` name the deep tree. */
export class LocationImportTreeError extends Error {
  readonly reason: LocationTreeProblem
  readonly locationName: string
  readonly depth: number
  constructor(reason: LocationTreeProblem, locationName = '', depth = 0) {
    super(
      reason === 'LOCATION_CYCLE'
        ? 'The backup has locations inside each other in a loop.'
        : `${locationName} is ${depth} levels deep.`,
    )
    this.name = 'LocationImportTreeError'
    this.reason = reason
    this.locationName = locationName
    this.depth = depth
  }
}

type TreeLocation = Pick<Location, 'id' | 'name'> & {
  parentId?: string | null
  isDefault?: boolean
}

function isDefaultRow(row: TreeLocation): boolean {
  return row.isDefault === true || row.id === DEFAULT_LOCATION_ID
}

/**
 * The file's location rows to write, each with its final `parentId` (absent
 * for a top location), parents first. Throws `LocationImportTreeError`.
 *
 * - `stored`: the locations in the database now (none after a `clear`).
 * - `fileRows`: the file's rows the import writes (`skip` leaves out the
 *   stored ids before calling).
 * - `maxDepth`: the depth setting (`readLocalLocationDepth`).
 */
export function planLocalLocationImport<Row extends TreeLocation>(
  stored: readonly TreeLocation[],
  fileRows: readonly Row[],
  maxDepth: number,
): Row[] {
  const storedById = new Map(stored.map((row) => [row.id, row]))
  const ids = new Set([
    ...stored.map((r) => r.id),
    ...fileRows.map((r) => r.id),
  ])

  // The final parent of each written row.
  const written = fileRows.map((row) => {
    const keep = storedById.get(row.id)
    const wanted = keep ? keep.parentId : row.parentId
    const parentId =
      !isDefaultRow(row) && wanted && ids.has(wanted) ? wanted : undefined
    const { parentId: _drop, ...rest } = row
    return (parentId ? { ...rest, parentId } : rest) as Row
  })

  // The combined tree: stored rows, with the written rows over them.
  const combined = new Map<string, TreeLocation>(
    stored.map((row) => [row.id, row]),
  )
  for (const row of written) combined.set(row.id, row)

  // A loop: walking up from a written row comes back to a row already seen.
  for (const row of written) {
    const seen = new Set<string>()
    let current: string | undefined = row.id
    while (current !== undefined) {
      if (seen.has(current)) throw new LocationImportTreeError('LOCATION_CYCLE')
      seen.add(current)
      current = combined.get(current)?.parentId ?? undefined
    }
  }

  const rows = [...combined.values()]
  for (const row of written) {
    if (levelOf(rows, row.id) > maxDepth) {
      const top = topOf(rows, row.id)
      throw new LocationImportTreeError(
        'LOCATION_TREE_TOO_DEEP',
        combined.get(top)?.name ?? '',
        heightOf(rows, top),
      )
    }
  }

  return written
    .map((row, index) => ({ row, index, level: levelOf(rows, row.id) }))
    .sort((a, b) => a.level - b.level || a.index - b.index)
    .map((entry) => entry.row)
}
