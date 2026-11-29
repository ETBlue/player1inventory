import { describe, expect, it } from 'vitest'
import { templateUnits } from './units'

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
]
const BUNCH_KEYS = ['bunch-chuan', 'bunch-ba']

function enCount(en: string): number {
  return templateUnits.filter(
    (u) => u.names.en.toLowerCase() === en.toLowerCase(),
  ).length
}

describe('templateUnits', () => {
  it('has 44 rows', () => {
    expect(templateUnits).toHaveLength(44)
  })

  it('has the right number of rows in each group', () => {
    const counts: Record<string, number> = {}
    for (const u of templateUnits) counts[u.group] = (counts[u.group] ?? 0) + 1
    expect(counts).toEqual({
      container: 11,
      group: 5,
      weight: 4,
      volume: 4,
      measure: 6,
      piece: 14,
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

  it('shares an EN name only on the 14 "piece" rows and the 2 "bunch" rows', () => {
    const shared = templateUnits
      .filter((u) => enCount(u.names.en) > 1)
      .map((u) => u.key)
    expect(shared).toHaveLength(16)
    expect([...shared].sort()).toEqual([...PIECE_KEYS, ...BUNCH_KEYS].sort())
    for (const key of PIECE_KEYS) {
      expect(templateUnits.find((u) => u.key === key)?.names.en).toBe('piece')
    }
    for (const key of BUNCH_KEYS) {
      expect(templateUnits.find((u) => u.key === key)?.names.en).toBe('bunch')
    }
  })

  it('gives 28 rows an EN name of their own', () => {
    expect(templateUnits.filter((u) => enCount(u.names.en) === 1)).toHaveLength(
      28,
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

  it('has a "pack" row, the unit shown when an item has none', () => {
    expect(templateUnits.find((u) => u.key === 'pack')?.names).toEqual({
      en: 'pack',
      tw: '包',
    })
  })
})
