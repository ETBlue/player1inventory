// The check every server tree test ends with (sub-locations plan PR S1, task
// S1.2; design 2.3, risk R2). `Location.topLocationId` is a stored copy of the
// top of the `parentId` chain. A writer that skips `lib/locationTree.ts`, or
// that updates only part of a moved subtree, leaves a wrong copy, and a wrong
// copy gives wrong access. This reads every row and throws on the first one
// whose copy is wrong.

import { expect } from 'vitest'

/** What the check reads of a location row. */
export interface TreeConsistencyRow {
  id: string
  parentId?: string | null
  topLocationId?: string
}

/** A top location plus at most 8 levels: no chain is longer than 9 rows. */
const LONGEST_CHAIN = 9

/**
 * Throw unless, on every row, `topLocationId` equals the top of its `parentId`
 * chain, and no chain is longer than 9 rows (or loops). A row with no
 * `topLocationId` key (an old test fixture) is skipped for the copy check but
 * still walked as a parent.
 */
export function assertTreeConsistent(rows: readonly TreeConsistencyRow[]): void {
  const byId = new Map(rows.map((row) => [row.id, row]))
  for (const row of rows) {
    const chain: string[] = [row.id]
    let current = row
    while ((current.parentId ?? null) !== null) {
      const parent = byId.get(current.parentId as string)
      expect(parent, `"${current.id}" names a parent that does not exist`).toBeDefined()
      if (!parent) return
      chain.push(parent.id)
      expect(
        chain.length <= LONGEST_CHAIN,
        `the chain of "${row.id}" is longer than ${LONGEST_CHAIN} rows (or loops): ${chain.join(' > ')}`,
      ).toBe(true)
      current = parent
    }
    if (row.topLocationId === undefined) continue
    expect(row.topLocationId, `topLocationId of "${row.id}" (chain ${chain.join(' > ')})`).toBe(
      current.id,
    )
  }
}
