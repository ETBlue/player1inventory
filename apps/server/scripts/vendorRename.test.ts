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
