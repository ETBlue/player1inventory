import { describe, expect, it } from 'vitest'
import { type TemplateUnit, templateUnits } from './units'

// The rows whose EN name another row also uses. The one-time fill (PR 2's
// migration and PR 3's Dexie upgrade) must never fill a TW unit name from
// these EN names, because there is no single right answer (decision D20).
const PIECE_KEYS = [
  'piece-ge',
  'piece-ke',
  'piece-li',
  'piece-gen',
  'piece-zhi-stick',
  'piece-tiao',
  'piece-kuai',
  'piece-zhi-animal',
  'piece-wei',
  'piece-duo',
  'piece-qiu',
  'piece-mei',
  'piece-duan',
  'piece-sou',
  'piece-jian',
  'piece-tai',
  'piece-ding',
  'piece-ben',
  'piece-zhan',
]
// Other EN names that two rows share: one EN word, two TW measure words
const SHARED_PAIRS: Record<string, string[]> = {
  bunch: ['bunch-chuan', 'bunch-ba'],
  pair: ['pair-shuang', 'pair-fu'],
  set: ['set', 'set-tao'],
  roll: ['roll', 'roll-juan'],
}

function enCount(en: string): number {
  return templateUnits.filter(
    (u) => u.names.en.toLowerCase() === en.toLowerCase(),
  ).length
}

describe('templateUnits', () => {
  it('has 58 rows', () => {
    expect(templateUnits).toHaveLength(58)
  })

  it('has the right number of rows in each group', () => {
    const counts: Record<string, number> = {}
    for (const u of templateUnits) counts[u.group] = (counts[u.group] ?? 0) + 1
    expect(counts).toEqual({
      container: 11,
      group: 9,
      weight: 6,
      volume: 4,
      length: 2,
      measure: 7,
      piece: 19,
    })
  })

  it('has unique keys', () => {
    const keys = templateUnits.map((u) => u.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('has a unique TW name on every row', () => {
    const tw = templateUnits.map((u) => u.names.tw)
    expect(new Set(tw).size).toBe(tw.length)
  })

  it('has a non-blank EN and TW name on every row', () => {
    for (const u of templateUnits) {
      expect(u.names.en.trim()).not.toBe('')
      expect(u.names.tw.trim()).not.toBe('')
    }
  })

  it('shares an EN name only on the 19 "piece" rows and the 8 rows of bunch, pair, set and roll', () => {
    const shared = templateUnits
      .filter((u) => enCount(u.names.en) > 1)
      .map((u) => u.key)
    const expected = [...PIECE_KEYS, ...Object.values(SHARED_PAIRS).flat()]
    expect(shared).toHaveLength(27)
    expect([...shared].sort()).toEqual(expected.sort())
    for (const key of PIECE_KEYS) {
      expect(templateUnits.find((u) => u.key === key)?.names.en).toBe('piece')
    }
    for (const [en, keys] of Object.entries(SHARED_PAIRS)) {
      for (const key of keys) {
        expect(templateUnits.find((u) => u.key === key)?.names.en).toBe(en)
      }
    }
  })

  it('gives 31 rows an EN name of their own', () => {
    expect(templateUnits.filter((u) => enCount(u.names.en) === 1)).toHaveLength(
      31,
    )
  })

  it('keeps the size in the EN name of catty and tael', () => {
    expect(templateUnits.find((u) => u.key === 'catty')?.names).toEqual({
      en: 'catty (600 g)',
      tw: '台斤',
    })
    expect(templateUnits.find((u) => u.key === 'tael')?.names).toEqual({
      en: 'tael (37.5 g)',
      tw: '兩',
    })
  })

  // Owner answer on #693 (2026-12-19): "jar" is 罐 too, as a second EN word
  it('knows "jar" as a second EN word of 罐, and of no other row', () => {
    const withJar = templateUnits.filter((u) =>
      ((u as TemplateUnit).aliases?.en ?? []).includes('jar'),
    )
    expect(withJar.map((u) => u.names)).toEqual([{ en: 'can', tw: '罐' }])
    // An alias is never the EN name of another row
    const names = new Set<string>(templateUnits.map((u) => u.names.en))
    const clash = templateUnits.flatMap((u) =>
      ((u as TemplateUnit).aliases?.en ?? []).filter((a) => names.has(a)),
    )
    expect(clash).toEqual([])
  })

  it('has a "pack" row, the unit shown when an item has none', () => {
    expect(templateUnits.find((u) => u.key === 'pack')?.names).toEqual({
      en: 'pack',
      tw: '包',
    })
  })
})
