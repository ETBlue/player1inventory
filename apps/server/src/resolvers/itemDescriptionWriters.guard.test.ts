import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// ── THE ITEM DESCRIPTION WRITERS GUARD (notes plan PR 1, task 1.4) ──
//
// Until notes PR 8, `Item.note` is the MIRROR of `Item.description` for old
// web bundles (design docs/global/notes/2026-12-07-notes-design.md, D4 and
// section 5.1a). Every write of the text must write BOTH columns with the same
// cleaned text, through `itemDescriptionForWrite` (lib/longText.ts). A writer
// that wrote `note` alone would leave `description` stale, and the GraphQL
// `note` field (which reads `description`) would hide the new text.
//
// This test reads the source files as TEXT and finds every item write:
// `item.create(`, `item.createMany(`, `item.update(`, `item.updateMany(` and
// `item.upsert(` (with `prisma.` or `tx.` in front). Each one must be in
// EXACTLY ONE of the two lists below, with a one-line reason. It fails when:
//
//   - a write is in no list (a new writer: decide which list it belongs to);
//   - an entry is in both lists, or no longer matches a write (stale);
//   - a write in `writesTheText` is in a function that does not call
//     `itemDescriptionForWrite` (or `buildItemUpdateData`, which does);
//   - the text of a write in `neverWritesTheText` names `note` or
//     `description`.
//
// A write is named `<file> › <enclosing function> #<n>`, like
// `lastCheckedWriters.guard.test.ts`.
//
// What this test CANNOT see: whether the helper's answer really reaches the
// write's `data`. The per-writer tests check that:
// `item-description.resolver.test.ts` (createItem, updateItem) and
// `import.resolver.test.ts` (bulkCreateItems, bulkUpsertItems).

/** Writes that may carry the text: they go through the helper. */
const writesTheText: Record<string, string> = {
  'resolvers/item.resolver.ts › createItem #1': 'itemDescriptionForWrite({ description, note })',
  'resolvers/item.resolver.ts › updateItem #1':
    'buildItemUpdateData, which calls itemDescriptionForWrite with the stored description (D5)',
  'resolvers/import.resolver.ts › bulkCreateItems #1':
    'itemDescriptionForWrite({ note, checkLength: false }); notes PR 3 adds description',
  'resolvers/import.resolver.ts › bulkUpsertItems #1': 'the same, in the data both halves share',
  'resolvers/itemStock.resolver.ts › applyUnitSwitch #1':
    'buildItemUpdateData; the web saves the whole Info tab here when the unit changes, note included',
}

/** Writes that never carry the text. */
const neverWritesTheText: Record<string, string> = {
  'resolvers/itemBulk.resolver.ts › bulkUpdateItems #1':
    'the six bulk settings only (bulkItemData); BulkItemSettingsInput has no text field',
  'resolvers/itemBulk.resolver.ts › bulkUpdateItems #2': 'targetUnit and consumeAmount of one row only',
  'resolvers/shelf.resolver.ts › applyShelfFilterPicks #1': 'the consumable flag only',
}

/** Functions that count as "the helper" for a write in `writesTheText`. */
const HELPER = /\bitemDescriptionForWrite\(|\bbuildItemUpdateData\(/

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function sourceFiles(): string[] {
  const resolverFiles = readdirSync(resolve(SRC, 'resolvers'))
    .filter((name) => name.endsWith('.resolver.ts'))
    .map((name) => `resolvers/${name}`)
  const libFiles = readdirSync(resolve(SRC, 'lib'))
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => `lib/${name}`)
  return [...resolverFiles.sort(), ...libFiles.sort()]
}

const WRITE = /\bitem\.(?:updateMany|update|createMany|create|upsert)\(/
const FUNCTION_START = [
  /^\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)/,
  /^\s*(\w+):\s*async\s*\(/,
  /^\s*(?:export\s+)?const\s+(\w+)\s*=\s*async\b/,
]

type Found = { name: string; where: string; call: string; body: string }

/** The text from `start` until the parentheses of the call close. */
function callText(lines: string[], start: number): string {
  let depth = 0
  let seenOpen = false
  const out: string[] = []
  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? ''
    out.push(line)
    for (const ch of line) {
      if (ch === '(') {
        depth++
        seenOpen = true
      } else if (ch === ')') depth--
    }
    if (seenOpen && depth <= 0) break
  }
  return out.join('\n')
}

/** Every item write in the files, named `<file> › <function> #<n>`. */
function findWrites(): Found[] {
  const found: Found[] = []
  for (const file of sourceFiles()) {
    const lines = readFileSync(resolve(SRC, file), 'utf8').split('\n')
    const countByFunction = new Map<string, number>()
    const bodyByFunction = new Map<string, string[]>()
    let current = '(top level)'
    const pending: { name: string; where: string; call: string; fn: string }[] = []
    lines.forEach((line, index) => {
      for (const start of FUNCTION_START) {
        const match = start.exec(line)
        if (match?.[1]) {
          current = match[1]
          break
        }
      }
      bodyByFunction.set(current, [...(bodyByFunction.get(current) ?? []), line])
      const trimmed = line.trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
      if (!WRITE.test(line)) return
      const n = (countByFunction.get(current) ?? 0) + 1
      countByFunction.set(current, n)
      pending.push({
        name: `${file} › ${current} #${n}`,
        where: `${file}:${index + 1}`,
        call: callText(lines, index),
        fn: current,
      })
    })
    for (const p of pending) {
      found.push({ name: p.name, where: p.where, call: p.call, body: (bodyByFunction.get(p.fn) ?? []).join('\n') })
    }
  }
  return found
}

describe('every item write goes through the item description helper, or writes no text', () => {
  const found = findWrites()

  it('finds the item writes at all (control)', () => {
    // A regex that matched nothing would make every other check pass. These
    // five are the writers the plan names; each must be found.
    const names = found.map((w) => w.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'resolvers/item.resolver.ts › createItem #1',
        'resolvers/item.resolver.ts › updateItem #1',
        'resolvers/import.resolver.ts › bulkCreateItems #1',
        'resolvers/import.resolver.ts › bulkUpsertItems #1',
        'resolvers/itemBulk.resolver.ts › bulkUpdateItems #1',
      ]),
    )
  })

  it('every item write is in one of the two lists', () => {
    const unlisted = found
      .filter((w) => !(w.name in writesTheText) && !(w.name in neverWritesTheText))
      .map((w) => `${w.name} (${w.where})`)
    expect(unlisted, 'add each to writesTheText or neverWritesTheText, with a reason').toEqual([])
  })

  it('no entry is in both lists, and every entry still matches a write', () => {
    const both = Object.keys(writesTheText).filter((name) => name in neverWritesTheText)
    expect(both).toEqual([])
    const names = new Set(found.map((w) => w.name))
    const stale = [...Object.keys(writesTheText), ...Object.keys(neverWritesTheText)].filter(
      (name) => !names.has(name),
    )
    expect(stale).toEqual([])
  })

  it('a write that carries the text is in a function that calls the helper', () => {
    const missing = found
      .filter((w) => w.name in writesTheText && !HELPER.test(w.body))
      .map((w) => `${w.name} (${w.where})`)
    expect(missing).toEqual([])
  })

  it('a write that never carries the text does not name note or description', () => {
    const naming = found
      .filter((w) => w.name in neverWritesTheText && /\b(?:note|description)\b/.test(w.call))
      .map((w) => `${w.name} (${w.where})`)
    expect(naming).toEqual([])
  })

  it('buildItemUpdateData writes the text only through the helper', () => {
    const source = readFileSync(resolve(SRC, 'resolvers/item.resolver.ts'), 'utf8')
    const start = source.indexOf('export function buildItemUpdateData(')
    const end = source.indexOf('\nexport ', start + 1)
    const body = source.slice(start, end)
    expect(body).toMatch(/itemDescriptionForWrite\(/)
    // No `note:` or `description:` key of its own, outside the helper call.
    const withoutHelper = body.replace(/itemDescriptionForWrite\(\{[\s\S]*?\}\)/, '')
    expect(withoutHelper).not.toMatch(/^\s*(?:note|description)\s*:/m)
    expect(withoutHelper).not.toMatch(/\{\s*(?:note|description)\s*:/)
  })
})
