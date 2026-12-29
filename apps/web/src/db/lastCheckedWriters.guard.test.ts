import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// ── THE LOCAL "LAST CHECKED" WRITERS GUARD (sub-locations plan PR W3, W3.1) ──
//
// The local twin of the server's `resolvers/lastCheckedWriters.guard.test.ts`.
// `ItemStock.lastCheckedAt` says when a person or an event last stated a
// row's on-hand amount (MCP design 2026-12-06, rule M1). The "Not checked"
// warning reads it. `upsertItemStock` does NOT decide: each caller passes
// `checkedAt`, or not. So a new stock writer can forget it and nothing fails.
//
// This test reads the source files as TEXT and finds every stock write:
// every `upsertItemStock(` call and every `db.itemStocks.put(`, `.add(`,
// `.bulkPut(`, `.bulkAdd(`, `.update(`, `.bulkUpdate(` and `.modify(` on
// the store. Each one must be in EXACTLY ONE of the two lists below, with a
// one-line reason. The test fails when a write is in no list, in both, or
// when a listed entry no longer matches a write (a stale entry).
//
// A write is named `<file> › <enclosing function> #<n>`: the n-th such write
// inside that function, counted from the top. The enclosing function is the
// nearest line above the write that starts a `function name(` or a
// `const name = async`.
//
// What this test CANNOT see: whether an entry in `setsTheCheck` really sets
// it. The tests in `operations.test.ts` (*lastCheckedAt, local*) check the
// writers one by one. `db/index.ts` (the Dexie upgrades) is not read: an
// upgrade rewrites stored rows, it never counts stock.

/** Writes that set `lastCheckedAt` (to now, or to the backup's value). */
const setsTheCheck: Record<string, string> = {
  'db/operations.ts › upsertItemStock #1':
    "the one update: writes the CALLER's `checkedAt`, if any",
  'db/operations.ts › upsertItemStock #2':
    "the one create: writes the CALLER's `checkedAt`; without one the row opens with none",
  'db/operations.ts › createItem #1':
    'the item form create is a count (M2), unless `counted: false` (Add from template)',
  'db/operations.ts › writeItemUpdate #1':
    'a save with packedQuantity or unpackedQuantity is a count (M2), as cloud upsertItemStock',
  'db/operations.ts › bulkUpdateItemsBatch #1':
    'the bulk AMOUNT write: now; Target, Refill or Active here only: not a count',
  'db/operations.ts › moveStock #1': 'a move, the source row: now (MQ7)',
  'db/operations.ts › moveStock #2': 'a move, the target row: now (MQ7)',
  'db/operations.ts › markStockCheckedLocal #1':
    'Mark as checked: now, and nothing else (design N10)',
  'db/operations.ts › checkout #1': 'a purchase: now (owner answer 18)',
  'db/operations.ts › consumeRecipesBatch #1': 'a cook, an existing row: now',
  'db/operations.ts › consumeRecipesBatch #2': 'a cook, a new row: now',
  'lib/importData.ts › importItemStocks #1':
    "an import: the backup's value, or none (as cloud's import)",
}

/** Writes that leave `lastCheckedAt` alone, or open a row with none. */
const doesNotSetTheCheck: Record<string, string> = {
  'db/operations.ts › addItemToLocation #1':
    'copy-on-add: the row opens at 0, nobody counted it (`pickStockFields` copies no check time)',
  'db/operations.ts › writeStockConversions #1':
    'a unit switch or a Consumable-off conversion: the numbers are converted, not counted',
  'lib/addFromTemplate.ts › runTemplatePlanLocal #1':
    'Add from template, a second stock row at 0: nobody counted it',
}

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FILES = [
  'db/operations.ts',
  'lib/importData.ts',
  'lib/addFromTemplate.ts',
]

const WRITE =
  /\bupsertItemStock\(|\bitemStocks\.(?:put|add|bulkPut|bulkAdd|update|bulkUpdate)\(|\bitemStocks\b.*\.modify\(/
const FUNCTION_START = [
  /^\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)/,
  /^\s*(?:export\s+)?const\s+(\w+)\s*=\s*async\b/,
]

type Found = { name: string; where: string }

function findWrites(): Found[] {
  const found: Found[] = []
  for (const file of FILES) {
    const lines = readFileSync(resolve(SRC, file), 'utf8').split('\n')
    const countByFunction = new Map<string, number>()
    let current = '(top level)'
    lines.forEach((line, index) => {
      for (const start of FUNCTION_START) {
        const match = start.exec(line)
        if (match?.[1]) {
          current = match[1]
          break
        }
      }
      const trimmed = line.trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
      if (/\bfunction\s+upsertItemStock\(/.test(line)) return
      if (!WRITE.test(line)) return
      const n = (countByFunction.get(current) ?? 0) + 1
      countByFunction.set(current, n)
      found.push({
        name: `${file} › ${current} #${n}`,
        where: `${file}:${index + 1}`,
      })
    })
  }
  return found
}

describe('every local stock write is listed as setting lastCheckedAt or not', () => {
  const found = findWrites()

  it('finds the stock writes at all (control)', () => {
    // A regex that matched nothing would make every other check pass.
    expect(found.length).toBeGreaterThan(8)
  })

  it('every stock write is in one of the two lists', () => {
    const unlisted = found
      .filter(
        (w) => !(w.name in setsTheCheck) && !(w.name in doesNotSetTheCheck),
      )
      .map((w) => `${w.name} (${w.where})`)
    expect(
      unlisted,
      'add each to setsTheCheck or doesNotSetTheCheck, with a reason',
    ).toEqual([])
  })

  it('no entry is in both lists', () => {
    const both = Object.keys(setsTheCheck).filter(
      (name) => name in doesNotSetTheCheck,
    )
    expect(both).toEqual([])
  })

  it('every listed entry still matches a stock write', () => {
    const names = new Set(found.map((w) => w.name))
    const stale = [
      ...Object.keys(setsTheCheck),
      ...Object.keys(doesNotSetTheCheck),
    ].filter((name) => !names.has(name))
    expect(stale).toEqual([])
  })
})
