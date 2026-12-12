import { describe, expect, it } from 'vitest'
import {
  parseCommand,
  planUndo,
  planVendorRename,
  renameKey,
  VENDOR_RENAME_MAP,
} from './vendorRename'

// The pure part of rename-template-vendors.ts (catalog templates plan PR T1a,
// owner decision 2026-12-12, option B).

describe('planVendorRename', () => {
  it('renames a v1 template row to the official names, with the mirror', () => {
    const plan = planVendorRename({
      id: 'v1',
      name: 'Poya',
      names: { en: 'Poya', tw: '寶雅' },
    })
    expect(plan).toEqual({
      kind: 'rename',
      id: 'v1',
      store: 'poya',
      old: { name: 'Poya', names: { en: 'Poya', tw: '寶雅' } },
      new: { name: 'POYA', names: { en: 'POYA', tw: '寶雅' } },
    })
  })

  it('matches after trim and lower-case, on the TW name alone, and fills the empty EN', () => {
    const plan = planVendorRename({
      id: 'v2',
      name: ' 全聯 ',
      names: { tw: ' 全聯 ' },
    })
    expect(plan).toMatchObject({
      kind: 'rename',
      store: 'px-mart',
      new: { name: 'PX Mart', names: { en: 'PX Mart', tw: '全聯福利中心' } },
    })
  })

  it('matches on the mirror name when the map is empty', () => {
    const plan = planVendorRename({ id: 'v3', name: 'ikea', names: {} })
    expect(plan).toMatchObject({
      kind: 'rename',
      new: { name: 'IKEA', names: { en: 'IKEA', tw: 'IKEA宜家家居' } },
    })
  })

  it('maps 統一超商 and 小七 to 7-ELEVEN (owner answer)', () => {
    for (const tw of ['統一超商', '小七']) {
      expect(
        planVendorRename({ id: 'v', name: tw, names: { tw } }),
      ).toMatchObject({
        kind: 'rename',
        store: '7-eleven',
        new: { names: { en: '7-ELEVEN', tw: '統一超商 7-ELEVEN' } },
      })
    }
  })

  it('never changes a language whose value is not in the map', () => {
    // Given the EN name is a template spelling, but the TW name is the person's own
    const plan = planVendorRename({
      id: 'v4',
      name: 'Poya',
      names: { en: 'Poya', tw: '寶雅 中和店' },
    })
    // Then only EN changes; the TW name stays as typed
    expect(plan).toMatchObject({
      kind: 'rename',
      new: { name: 'POYA', names: { en: 'POYA', tw: '寶雅 中和店' } },
    })
  })

  it('skips a row whose names match two different stores', () => {
    const plan = planVendorRename({
      id: 'v5',
      name: 'Poya',
      names: { en: 'Poya', tw: '康是美' },
    })
    expect(plan).toEqual({
      kind: 'skip',
      id: 'v5',
      reason: 'two-stores',
      current: { name: 'Poya', names: { en: 'Poya', tw: '康是美' } },
      stores: ['poya', 'cosmed'],
    })
  })

  it('skips a row with no match, and never matches part of a name', () => {
    for (const name of ['My Market', 'Poya Beauty', '全聯 中和店']) {
      expect(
        planVendorRename({ id: 'v6', name, names: { en: name } }),
      ).toMatchObject({ kind: 'skip', reason: 'no-match' })
    }
  })

  it('skips a row that is already official', () => {
    expect(
      planVendorRename({
        id: 'v7',
        name: 'POYA',
        names: { en: 'POYA', tw: '寶雅' },
      }),
    ).toMatchObject({ kind: 'skip', reason: 'already-official' })
  })

  it('renames a row whose names are official but whose mirror is stale', () => {
    expect(
      planVendorRename({
        id: 'v8',
        name: 'Poya',
        names: { en: 'POYA', tw: '寶雅' },
      }),
    ).toMatchObject({ kind: 'rename', new: { name: 'POYA' } })
  })
})

// The combined names the owner's first production run skipped as no-match
// (2026-12-12). The owner writes both names in ONE field: all in names.tw,
// names.en empty, the mirror the same.
const COMBINED: readonly [string, string, { en: string; tw: string }][] = [
  ['PX Mart 全聯', 'px-mart', { en: 'PX Mart', tw: '全聯福利中心' }],
  ['I-Mei Food 義美食品', 'i-mei', { en: 'I-Mei', tw: '義美' }],
  ['Nitori 宜得利家居', 'nitori', { en: 'NITORI', tw: '宜得利家居' }],
  ['Poya 寶雅', 'poya', { en: 'POYA', tw: '寶雅' }],
  ['Costco 好市多', 'costco', { en: 'Costco', tw: '好市多' }],
  ['Cosmed 康是美', 'cosmed', { en: 'COSMED', tw: '康是美' }],
  ['Simple Mart 美廉社', 'simple-mart', { en: 'Simple Mart', tw: '美廉社' }],
  ['Muji 無印良品', 'muji', { en: 'MUJI', tw: '無印良品' }],
  [
    'Uni-Prosperity 樂家康',
    'uni-prosperity',
    { en: 'Uni-PROSPERiTY', tw: '樂家康' },
  ],
  ['Daiso 大創', 'daiso', { en: 'DAISO', tw: '大創百貨' }],
]

describe('planVendorRename with combined names', () => {
  it('renames a combined TW name and fills the empty EN', () => {
    const plan = planVendorRename({
      id: 'c1',
      name: 'Poya 寶雅',
      names: { tw: 'Poya 寶雅' },
    })
    expect(plan).toEqual({
      kind: 'rename',
      id: 'c1',
      store: 'poya',
      old: { name: 'Poya 寶雅', names: { tw: 'Poya 寶雅' } },
      new: { name: 'POYA', names: { en: 'POYA', tw: '寶雅' } },
    })
  })

  it('renames every combined name the first run skipped to its official names', () => {
    for (const [combined, store, official] of COMBINED) {
      expect(
        planVendorRename({ id: 'c', name: combined, names: { tw: combined } }),
      ).toEqual({
        kind: 'rename',
        id: 'c',
        store,
        old: { name: combined, names: { tw: combined } },
        new: { name: official.en, names: official },
      })
    }
  })

  it('keeps an EN name the person wrote, and renames only the combined TW', () => {
    const plan = planVendorRename({
      id: 'c2',
      name: 'My Poya',
      names: { en: 'My Poya', tw: 'Poya 寶雅' },
    })
    expect(plan).toMatchObject({
      kind: 'rename',
      new: { name: 'My Poya', names: { en: 'My Poya', tw: '寶雅' } },
    })
  })

  it('renames 馬可先生烘焙坊 held in names.en to Mr. Mark, and fills the empty TW', () => {
    // The production row shape (owner answer on #623)
    const plan = planVendorRename({
      id: 'c5',
      name: '馬可先生烘焙坊',
      names: { en: '馬可先生烘焙坊' },
    })
    expect(plan).toEqual({
      kind: 'rename',
      id: 'c5',
      store: 'mr-mark',
      old: { name: '馬可先生烘焙坊', names: { en: '馬可先生烘焙坊' } },
      new: { name: 'Mr. Mark', names: { en: 'Mr. Mark', tw: '馬可先生' } },
    })
  })

  it('skips the names that are not template stores, or carry a branch note', () => {
    for (const name of [
      "Brother's Hotel 兄弟飯店",
      'iHerb',
      '黑熊商城',
      '搬家 TEMP',
      'Decathlon 迪卡儂',
      'Caldi 咖樂迪',
      'Family Mart 全家（天和鮮物）',
      '福圓號（大成）',
    ]) {
      expect(
        planVendorRename({ id: 'c3', name, names: { tw: name } }),
      ).toMatchObject({ kind: 'skip', reason: 'no-match' })
    }
    for (const name of ['tka']) {
      expect(
        planVendorRename({ id: 'c4', name, names: { en: name } }),
      ).toMatchObject({ kind: 'skip', reason: 'no-match' })
    }
  })

  it('changes nothing on a second run: every renamed row is already official', () => {
    for (const [combined] of COMBINED) {
      const first = planVendorRename({
        id: 'c',
        name: combined,
        names: { tw: combined },
      })
      if (first.kind !== 'rename') throw new Error(`no rename: ${combined}`)
      expect(planVendorRename({ id: 'c', ...first.new })).toMatchObject({
        kind: 'skip',
        reason: 'already-official',
      })
    }
  })

  it('reports every store that holds its official names as already-official', () => {
    // The 4 stores the first production run renamed now hold official names
    for (const store of VENDOR_RENAME_MAP) {
      const names = { ...store.names }
      expect(
        planVendorRename({ id: store.key, name: names.en, names }),
      ).toMatchObject({ kind: 'skip', reason: 'already-official' })
    }
  })
})

describe('VENDOR_RENAME_MAP', () => {
  it('gives every spelling to one store only', () => {
    const owner = new Map<string, string>()
    const clashes: string[] = []
    for (const store of VENDOR_RENAME_MAP) {
      const keys = new Set(
        [store.names.en, store.names.tw, ...store.spellings].map(renameKey),
      )
      for (const key of keys) {
        const other = owner.get(key)
        if (other) clashes.push(`${key}: ${other} and ${store.key}`)
        owner.set(key, store.key)
      }
    }
    expect(clashes).toEqual([])
  })
})

describe('planUndo', () => {
  const entry = {
    id: 'v1',
    old: { name: 'Poya', names: { en: 'Poya', tw: '寶雅' } },
    new: { name: 'POYA', names: { en: 'POYA', tw: '寶雅' } },
  }

  it('restores a row that still holds what the script wrote', () => {
    expect(
      planUndo(entry, { id: 'v1', name: 'POYA', names: { en: 'POYA', tw: '寶雅' } }),
    ).toBe('restore')
  })

  it('leaves a row someone renamed since', () => {
    expect(
      planUndo(entry, { id: 'v1', name: 'POYA', names: { en: 'POYA', tw: '寶雅美妝' } }),
    ).toBe('changed-since')
  })

  it('reports a row that is gone', () => {
    expect(planUndo(entry, undefined)).toBe('gone')
  })
})

describe('parseCommand', () => {
  it('is a dry run by default', () => {
    expect(parseCommand(['hh1'])).toEqual({ mode: 'dry-run', householdId: 'hh1' })
  })

  it('applies only with --apply, and undoes with --undo <file>', () => {
    expect(parseCommand(['hh1', '--apply'])).toEqual({ mode: 'apply', householdId: 'hh1' })
    expect(parseCommand(['hh1', '--undo', 'f.json'])).toEqual({
      mode: 'undo',
      householdId: 'hh1',
      file: 'f.json',
    })
  })

  it('refuses no household, an unknown flag, or --undo without a file', () => {
    for (const args of [[], ['--apply'], ['hh1', '--force'], ['hh1', '--undo']]) {
      expect(() => parseCommand(args)).toThrow('Usage:')
    }
  })
})
