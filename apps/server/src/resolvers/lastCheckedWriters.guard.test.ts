import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// ── THE "LAST CHECKED" WRITERS GUARD (MCP plan PR 1b, task 1b.5) ──
//
// `ItemStock.lastCheckedAt` says when a person or an event last stated a
// row's on-hand amount (MCP design 2026-12-06, rule M1). `writeStock`
// (lib/itemStockWrite.ts) does NOT decide that: each caller passes the key
// itself, or not. So a new stock writer can forget it and nothing fails.
//
// This test reads the source files as TEXT and finds every stock write:
// every `writeStock(` call and every `itemStock.updateMany(`,
// `itemStock.update(`, `itemStock.create(`, `itemStock.createMany(` and
// `itemStock.upsert(`. Each one must be in EXACTLY ONE of the two lists
// below, with a one-line reason. The test fails when:
//
//   - a write is in no list (a new writer: decide whether it is a check);
//   - an entry is in both lists;
//   - a listed entry no longer matches any write (a stale entry).
//
// A write is named `<file> › <enclosing function> #<n>`: the n-th such write
// inside that function, counted from the top. `bulkUpdateItems` has two
// `updateMany` calls, one that sets the check and one that does not, so the
// function name alone could not tell them apart. Adding a write ABOVE an
// existing one in the same function renumbers the ones below it; the test
// then fails and the lists must be checked again, which is the point.
//
// The enclosing function is the nearest line above the write that starts a
// `function name(`, a resolver field `name: async (` or a `const name = async`.
//
// What this test CANNOT see: whether a write in `setsTheCheck` really passes
// `lastCheckedAt`, or whether one in `doesNotSetTheCheck` really leaves it
// out. The per-writer tests check that (task 1b.4): `itemStock.resolver.test.ts`,
// `item-bulk.resolver.test.ts`, `cart-checkout.resolver.test.ts`,
// `recipe-consume.resolver.test.ts`, `applyUnitSwitch.resolver.test.ts`,
// `lib/itemStockWrite.test.ts` and `import-itemStock.resolver.test.ts`, and
// since PR 1c `itemStock-markChecked.resolver.test.ts`.
// It reads only `resolvers/*.resolver.ts`, `lib/stockConversions.ts`,
// `lib/itemStockWrite.ts` and `lib/moveStock.ts` (move stock M1). A stock
// write in another `lib/` file is not seen.

/** Writes that set `lastCheckedAt` (to now, or to the payload's value). */
const setsTheCheck: Record<string, string> = {
  'resolvers/itemStock.resolver.ts › upsertItemStock #1':
    'a manual save: now, when the input carries packedQuantity or unpackedQuantity (M2)',
  'resolvers/itemBulk.resolver.ts › bulkUpdateItems #2':
    'the bulk AMOUNT write: now, on every picked row at the location',
  'resolvers/itemStock.resolver.ts › markStockChecked #1':
    'a check with no number: now, and nothing else (MCP plan PR 1c, design 6.1)',
  'resolvers/cart.resolver.ts › checkout #1': 'a purchase: now (owner answer 18)',
  'resolvers/recipe.resolver.ts › consumeRecipes #1': 'a cook: now',
  'resolvers/import.resolver.ts › bulkCreateItemStocks #1': "an import: the payload's value, or null (design 5.5)",
  'resolvers/import.resolver.ts › bulkUpsertItemStocks #1': "an import: the payload's value, or null (design 5.5)",
  'resolvers/itemGroup.resolver.ts › setItemGroupStock #1':
    'the group quick update saves member amounts: now, when the member input carries an amount (M2), as upsertItemStock',
  'lib/moveStock.ts › moveStock #1':
    'a move, the source row: now (move stock design 2.5, MQ7: checked at both places)',
  'lib/moveStock.ts › moveStock #2':
    'a move, a new target row: now (design 2.5)',
  'lib/moveStock.ts › moveStock #3':
    'a move, an existing target row: now (design 2.5)',
  'lib/itemStockWrite.ts › writeStock #1':
    "the one upsert: writes the CALLER's value; a new row without one opens at null",
}

/** Writes that leave `lastCheckedAt` alone, or open a row at `null`. */
const doesNotSetTheCheck: Record<string, string> = {
  'resolvers/itemBulk.resolver.ts › bulkUpdateItems #1':
    'a bulk write WITHOUT amounts (target, refill, Active here): not a check',
  'lib/stockConversions.ts › writeStockConversions #1':
    'a unit switch or a Consumable-off conversion: the numbers are converted, not counted',
  'lib/itemStockWrite.ts › ensureStockAtLocation #1':
    'copy-on-add: the row opens at 0 with null, nobody counted it',
  'resolvers/itemGroup.resolver.ts › moveTargetsToItemGroup #1':
    '"move the targets to the group": sets target and refill to 0, a target is not a count',
  'resolvers/itemGroup.resolver.ts › giveBackItemGroupTargets #1':
    '"give back" a share of the group target: target and refill only, not a count',
  'lib/itemStockWrite.ts › ensureStockAtLocationMany #1':
    'copy-on-add for many items (setLocationItems): the same as ensureStockAtLocation',
}

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function sourceFiles(): string[] {
  const resolverFiles = readdirSync(resolve(SRC, 'resolvers'))
    .filter((name) => name.endsWith('.resolver.ts'))
    .map((name) => `resolvers/${name}`)
  return [...resolverFiles.sort(), 'lib/stockConversions.ts', 'lib/itemStockWrite.ts', 'lib/moveStock.ts']
}

const WRITE = /\bwriteStock\(|\bitemStock\.(?:updateMany|update|createMany|create|upsert)\(/
const FUNCTION_START = [
  /^\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)/,
  /^\s*(\w+):\s*async\s*\(/,
  /^\s*(?:export\s+)?const\s+(\w+)\s*=\s*async\b/,
]

type Found = { name: string; where: string }

/** Every stock write in the files, named `<file> › <function> #<n>`. */
function findWrites(): Found[] {
  const found: Found[] = []
  for (const file of sourceFiles()) {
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
      // Comments mention `writeStock(` too, and the definition itself.
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
      if (/\bfunction\s+writeStock\(/.test(line)) return
      if (!WRITE.test(line)) return
      const n = (countByFunction.get(current) ?? 0) + 1
      countByFunction.set(current, n)
      found.push({ name: `${file} › ${current} #${n}`, where: `${file}:${index + 1}` })
    })
  }
  return found
}

describe('every stock write is listed as setting lastCheckedAt or not', () => {
  const found = findWrites()

  it('finds the stock writes at all (control)', () => {
    // A regex that matched nothing would make every other check pass.
    expect(found.length).toBeGreaterThan(5)
  })

  it('every stock write is in one of the two lists', () => {
    const unlisted = found
      .filter((w) => !(w.name in setsTheCheck) && !(w.name in doesNotSetTheCheck))
      .map((w) => `${w.name} (${w.where})`)
    expect(unlisted, 'add each to setsTheCheck or doesNotSetTheCheck, with a reason').toEqual([])
  })

  it('no entry is in both lists', () => {
    const both = Object.keys(setsTheCheck).filter((name) => name in doesNotSetTheCheck)
    expect(both).toEqual([])
  })

  it('every listed entry still matches a stock write', () => {
    const names = new Set(found.map((w) => w.name))
    const stale = [...Object.keys(setsTheCheck), ...Object.keys(doesNotSetTheCheck)].filter(
      (name) => !names.has(name),
    )
    expect(stale).toEqual([])
  })
})
