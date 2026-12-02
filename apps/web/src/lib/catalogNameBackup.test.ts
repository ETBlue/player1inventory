import { describe, expect, it } from 'vitest'
import {
  backupNamesOf,
  backupUnitNamesOf,
  nameImportFields,
  unitImportFields,
} from './catalogNameBackup'

describe('backupNamesOf', () => {
  it('reads a map, a list of pairs, or the old name', () => {
    expect(
      backupNamesOf({ name: 'Milk', names: { en: 'Milk', tw: '牛奶' } }),
    ).toEqual({ en: 'Milk', tw: '牛奶' })
    expect(
      backupNamesOf({ name: 'Milk', names: [{ lang: 'tw', value: '牛奶' }] }),
    ).toEqual({ tw: '牛奶' })
    // An old file: no map
    expect(backupNamesOf({ name: '牛奶' })).toEqual({ tw: '牛奶' })
    // A map with no name counts as missing
    expect(backupNamesOf({ name: 'Milk', names: {} })).toEqual({ en: 'Milk' })
  })

  it('reads a unit map, or the old unit; an empty unit map stays empty', () => {
    expect(
      backupUnitNamesOf(
        { packageUnit: '瓶', packageUnitNames: {} },
        'packageUnit',
      ),
    ).toEqual({})
    expect(backupUnitNamesOf({ packageUnit: 'bottle' }, 'packageUnit')).toEqual(
      { en: 'bottle' },
    )
    expect(backupUnitNamesOf({}, 'measurementUnit')).toEqual({})
  })
})

describe('nameImportFields', () => {
  it('sends only the name for a row with no map', () => {
    expect(nameImportFields({ name: 'Milk' })).toStrictEqual({ name: 'Milk' })
  })

  it('sends the map as pairs with the row name', () => {
    expect(
      nameImportFields({ name: 'Milk', names: { en: 'Milk', tw: '牛奶' } }),
    ).toStrictEqual({
      name: 'Milk',
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    })
  })

  it('user keeps both names after a cloud restore of a row with a TW mirror', () => {
    // Given a TW user's row: both names, the mirror in TW
    const row = { name: '牛奶', names: { en: 'Milk', tw: '牛奶' } }

    // When the import input is built
    const fields = nameImportFields(row)

    // Then the whole map is sent (catalog names task D.5). Until D.5 only
    // `name` was sent, so the EN name of the file was lost
    expect(fields).toStrictEqual({
      name: '牛奶',
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    })
  })

  it('uses the mirror of the map when the row has no name', () => {
    expect(nameImportFields({ name: '', names: { tw: '牛奶' } })).toStrictEqual(
      {
        name: '牛奶',
        names: [{ lang: 'tw', value: '牛奶' }],
      },
    )
  })
})

describe('unitImportFields', () => {
  it('sends every unit map the row holds, whatever its mirror', () => {
    const row = {
      packageUnit: 'bottle',
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnit: '毫升',
      measurementUnitNames: { en: 'mL', tw: '毫升' },
    }
    // The package unit mirror is EN, the measurement unit mirror is TW:
    // both maps are sent (catalog names task D.5)
    expect(unitImportFields(row)).toStrictEqual({
      packageUnitNames: [
        { lang: 'en', value: 'bottle' },
        { lang: 'tw', value: '瓶' },
      ],
      measurementUnitNames: [
        { lang: 'en', value: 'mL' },
        { lang: 'tw', value: '毫升' },
      ],
    })
  })

  it('sends no unit map for an empty map or an old file', () => {
    expect(
      unitImportFields({ packageUnitNames: {}, packageUnit: undefined }),
    ).toStrictEqual({})
    expect(unitImportFields({ packageUnit: 'bottle' })).toStrictEqual({})
  })
})
