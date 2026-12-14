import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  type CatalogNameFill,
  catalogNameFill,
  catalogNameFillSql,
  type FillPair,
  fillMissingName,
} from './catalogNameFill'

// The one-time fill index (plan docs/features/items/2026-11-29-catalog-name-i18n-plan.md,
// *The one-time fill index (task T.5)*; design decisions D9, D14 and D20).

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) repeated.add(value)
    seen.add(value)
  }
  return [...repeated]
}

const fill = catalogNameFill()

// Which column each list is matched on. An `UPDATE … FROM (VALUES …)` with two
// rows that match one stored name picks one of them at random, so the matched
// column must hold each lowercased name once.
// - The four name lists are matched both ways (EN from TW, TW from EN).
// - `unitsTwToEn` is matched on `tw` only. Its `en` repeats on purpose: 14
//   rows are "piece" and 2 are "bunch" (decision D20).
// - `unitsEnToTw` is matched on `en` only.
const matchedColumns: Record<keyof CatalogNameFill, (keyof FillPair)[]> = {
  tagTypes: ['en', 'tw'],
  tags: ['en', 'tw'],
  items: ['en', 'tw'],
  vendors: ['en', 'tw'],
  unitsTwToEn: ['tw'],
  unitsEnToTw: ['en', 'tw'],
}

describe('catalogNameFill', () => {
  it('has 2 tag types, 27 tags, 84 items and 19 vendors', () => {
    expect(fill.tagTypes).toHaveLength(2)
    expect(fill.tags).toHaveLength(27)
    expect(fill.items).toHaveLength(84)
    expect(fill.vendors).toHaveLength(19)
  })

  it('has all 44 units in the TW to EN list', () => {
    expect(fill.unitsTwToEn).toHaveLength(44)
  })

  // Decision D20: an EN unit name shared by several rows has no single TW name.
  it('has only the 28 units with an EN name of their own in the EN to TW list', () => {
    expect(fill.unitsEnToTw).toHaveLength(28)
    const en = fill.unitsEnToTw.map((pair) => pair.en)
    expect(en).not.toContain('piece')
    expect(en).not.toContain('bunch')
  })

  for (const [list, columns] of Object.entries(matchedColumns)) {
    for (const column of columns) {
      it(`has no two ${list} rows with the same ${column} (case-insensitive)`, () => {
        const pairs = fill[list as keyof CatalogNameFill]
        const values = pairs.map((pair) => pair[column].trim().toLowerCase())
        expect(duplicates(values)).toEqual([])
      })
    }
  }

  it('sorts each list by its EN name', () => {
    const lists: FillPair[][] = Object.values(fill)
    for (const pairs of lists) {
      const en = pairs.map((pair) => pair.en)
      expect(en).toEqual([...en].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
    }
  })

  // Decision D9: a name that is the same in both languages is stored in both.
  it('keeps a vendor with the same name in both languages as one pair', () => {
    expect(fill.vendors).toContainEqual({ en: 'IKEA', tw: 'IKEA' })
  })
})

describe('fillMissingName', () => {
  it('fills the TW name of a stored EN name', () => {
    expect(fillMissingName({ en: 'Milk' }, 'Milk', fill.items)).toEqual({
      en: 'Milk',
      tw: '牛奶',
    })
  })

  // The template may change or remove any row since 2026-12-14 (catalog
  // templates design 6.3). The fill must not depend on it: a household that
  // still has a row of the 2026-11-29 template gets its other name, also when
  // the template has dropped that row (甜甜圈 Donut was removed in plan PR T1b).
  it('fills a name of a row that the live template no longer has', async () => {
    const { templateItems } = await import('@/data/template')
    expect(templateItems.map((item) => item.names.tw)).not.toContain('甜甜圈')
    expect(fillMissingName({ tw: '甜甜圈' }, '甜甜圈', fill.items)).toEqual({
      en: 'Donut',
      tw: '甜甜圈',
    })
  })

  it('fills the EN name of a stored TW name', () => {
    expect(fillMissingName({ tw: '牛奶' }, '牛奶', fill.items)).toEqual({
      en: 'Milk',
      tw: '牛奶',
    })
  })

  // Decision D14: trimmed and case-insensitive.
  it('matches a name with spaces around it and another case', () => {
    expect(fillMissingName({ en: 'milk' }, ' milk ', fill.items)).toEqual({
      en: 'milk',
      tw: '牛奶',
    })
  })

  // Decision D14: whole names only.
  it('does not fill a name that only contains a template name', () => {
    const names = { en: 'Organic Milk' }
    expect(fillMissingName(names, 'Organic Milk', fill.items)).toEqual(names)
  })

  it('never overwrites a language that is already set', () => {
    const names = { en: 'Milk', tw: '鮮奶' }
    expect(fillMissingName(names, 'Milk', fill.items)).toEqual(names)
  })

  it('leaves the names alone when the name is blank', () => {
    expect(fillMissingName({}, '  ', fill.items)).toEqual({})
  })

  // Decision D9: IKEA is stored in both languages.
  it('fills the other language of a name that is the same in both', () => {
    expect(fillMissingName({ en: 'IKEA' }, 'IKEA', fill.vendors)).toEqual({
      en: 'IKEA',
      tw: 'IKEA',
    })
  })

  it('fills the EN unit of a TW unit, also a shared one', () => {
    expect(fillMissingName({ tw: '顆' }, '顆', fill.unitsTwToEn)).toEqual({
      en: 'piece',
      tw: '顆',
    })
  })

  it('matches a unit in another case', () => {
    expect(fillMissingName({ en: 'ML' }, 'ML', fill.unitsEnToTw)).toEqual({
      en: 'ML',
      tw: '毫升',
    })
  })

  // Decision D20. "piece" is not in the EN to TW list at all. In the TW to EN
  // list it matches 14 rows, and a name that matches more than one row is
  // never filled, so the list a caller passes cannot give a wrong answer.
  it('gives "piece" no TW name from either unit list', () => {
    expect(fillMissingName({ en: 'piece' }, 'piece', fill.unitsEnToTw)).toEqual(
      { en: 'piece' },
    )
    expect(fillMissingName({ en: 'piece' }, 'piece', fill.unitsTwToEn)).toEqual(
      { en: 'piece' },
    )
  })
})

describe('catalogNameFillSql', () => {
  const sql = catalogNameFillSql()

  it('prints one VALUES list for each of the 6 lists', () => {
    expect(sql.match(/\(VALUES\n/g)).toHaveLength(6)
    for (const list of Object.keys(fill)) {
      expect(sql).toContain(`-- ${list} (`)
    }
  })

  // One block per list: the comment line, then `(VALUES`, then one row per
  // line. A list that loses a row in print (for example its last one) has
  // fewer rows than its header says and than the list holds.
  it('prints every row of every list, as many as the header says', () => {
    const blocks = sql.split('\n\n')
    expect(blocks).toHaveLength(6)
    const row = /^ {2}\('(?:[^']|'')*', '(?:[^']|'')*'\),?$/
    let total = 0
    for (const [list, pairs] of Object.entries(fill)) {
      const block = blocks.find((text) => text.startsWith(`-- ${list} (`))
      expect(block, list).toBeDefined()
      const lines = (block ?? '').split('\n')
      const header = /^-- \w+ \((\d+) rows/.exec(lines[0] ?? '')
      const rows = lines.filter((line) => row.test(line))
      expect(Number(header?.[1]), list).toBe(pairs.length)
      expect(rows, list).toHaveLength(pairs.length)
      total += rows.length
    }
    expect(total).toBe(204)
  })

  it('prints each pair as a quoted (en, tw) row', () => {
    expect(sql).toContain("  ('Milk', '牛奶')")
  })

  it("doubles a ' inside a name", () => {
    expect(sql).toContain("  ('Mia C''bon', 'Mia C''bon')")
  })

  // The migration holds a printed copy of the four name lists and the unit
  // lists. The fill reads a frozen copy (`data/catalogNameFillPairs.ts`),
  // not the live template (catalog templates plan PR T1a). If either side
  // changes, the Dexie v23 upgrade and the migration fill different names.
  it('prints every list exactly as the catalog names migration holds it', () => {
    const migration = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../../../server/prisma/migrations/20261130000000_add_catalog_names/migration.sql',
      ),
      'utf8',
    )
    for (const block of sql.split('\n\n')) {
      expect(migration, block.split('\n')[0]).toContain(block)
    }
  })
})
