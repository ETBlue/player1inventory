import { describe, expect, it } from 'vitest'
import {
  NAME_REQUIRED_MESSAGE,
  namesForCreate,
  namesForWrite,
  unitForWrite,
} from './catalogNameWrites'

describe('namesForWrite', () => {
  it('a names map wins over name and the stored map', () => {
    expect(
      namesForWrite(
        { names: { tw: ' 牛奶 ' }, name: 'Milk' },
        { names: { en: 'Old' }, name: 'Old' },
      ),
    ).toStrictEqual({ names: { tw: '牛奶' }, name: '牛奶' })
  })

  it('refuses a names map with no name', () => {
    expect(() => namesForWrite({ names: { en: '  ' } })).toThrow(
      NAME_REQUIRED_MESSAGE,
    )
  })

  it('name only sets its language and keeps the other', () => {
    expect(
      namesForWrite({ name: 'Milk' }, { names: { tw: '牛奶' }, name: '牛奶' }),
    ).toStrictEqual({ names: { en: 'Milk', tw: '牛奶' }, name: 'Milk' })
  })

  it('name only reads a stored row with no map from its old name', () => {
    expect(namesForWrite({ name: 'Milk' }, { name: '牛奶' })).toStrictEqual({
      names: { en: 'Milk', tw: '牛奶' },
      name: 'Milk',
    })
  })

  it('name only mirrors the trimmed value that was sent, not the EN name', () => {
    expect(
      namesForWrite(
        { name: ' 牛奶 ' },
        { names: { en: 'Milk', tw: '牛奶' }, name: 'Milk' },
      ),
    ).toStrictEqual({ names: { en: 'Milk', tw: '牛奶' }, name: '牛奶' })
  })

  it('a blank name keeps the stored map, the same as the server', () => {
    expect(
      namesForWrite({ name: ' ' }, { names: { tw: '牛奶' }, name: '牛奶' }),
    ).toStrictEqual({ names: { tw: '牛奶' }, name: '牛奶' })
  })

  it('neither field writes nothing', () => {
    expect(namesForWrite({}, { names: { en: 'X' }, name: 'X' })).toBeUndefined()
  })
})

describe('namesForCreate', () => {
  it('builds the map from an old name', () => {
    expect(namesForCreate({ name: '牛奶' })).toStrictEqual({
      names: { tw: '牛奶' },
      name: '牛奶',
    })
  })
})

describe('unitForWrite', () => {
  const stored = { packageUnitNames: { en: 'bottle', tw: '瓶' } }

  it('a missing key writes nothing', () => {
    expect(unitForWrite('packageUnit', {}, stored)).toBeUndefined()
  })

  it('an empty unit map is allowed and means no unit', () => {
    expect(
      unitForWrite('packageUnit', { packageUnitNames: {} }, stored),
    ).toStrictEqual({ packageUnitNames: {}, packageUnit: undefined })
  })

  it('undefined, null and a blank value all clear the unit', () => {
    for (const value of [undefined, null, ' ']) {
      expect(
        unitForWrite('packageUnit', { packageUnit: value }, stored),
      ).toStrictEqual({ packageUnitNames: {}, packageUnit: undefined })
    }
  })

  it('a value sets its language and keeps the other', () => {
    expect(
      unitForWrite('packageUnit', { packageUnit: 'carton' }, stored),
    ).toStrictEqual({
      packageUnitNames: { en: 'carton', tw: '瓶' },
      packageUnit: 'carton',
    })
  })

  it('a TW unit mirrors the TW value that was sent, not the EN unit', () => {
    expect(
      unitForWrite('packageUnit', { packageUnit: ' 瓶 ' }, stored),
    ).toStrictEqual({
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      packageUnit: '瓶',
    })
  })

  it('a cleared unit has its mirror key, set to undefined, so Dexie deletes it', () => {
    const unit = unitForWrite('packageUnit', { packageUnit: undefined }, stored)
    expect(Object.keys(unit ?? {})).toContain('packageUnit')
  })

  it('a stored item with no unit map is read from its old unit', () => {
    expect(
      unitForWrite(
        'measurementUnit',
        { measurementUnit: 'ml' },
        { measurementUnit: '毫升' },
      ),
    ).toStrictEqual({
      measurementUnitNames: { en: 'ml', tw: '毫升' },
      measurementUnit: 'ml',
    })
  })
})

// Catalog names plan, task W.5: onboarding sends both names AND the name in
// the onboarding language. The mirror is then that name, so the TW user sees
// 牛奶 while every screen still shows the mirror.
describe('a write with a map and the old field', () => {
  it('mirrors the sent name when it is one of the map names', () => {
    expect(
      namesForCreate({ names: { en: 'Milk', tw: '牛奶' }, name: ' 牛奶 ' }),
    ).toStrictEqual({ names: { en: 'Milk', tw: '牛奶' }, name: '牛奶' })
  })

  it('mirrors the map when the sent name is not one of its names', () => {
    expect(
      namesForCreate({ names: { en: 'Milk', tw: '牛奶' }, name: 'Soy Milk' }),
    ).toStrictEqual({ names: { en: 'Milk', tw: '牛奶' }, name: 'Milk' })
  })

  it('mirrors the sent unit when it is one of the unit map names', () => {
    expect(
      unitForWrite('packageUnit', {
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        packageUnit: '瓶',
      }),
    ).toStrictEqual({
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      packageUnit: '瓶',
    })
    expect(
      unitForWrite('packageUnit', {
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        packageUnit: 'can',
      }),
    ).toStrictEqual({
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      packageUnit: 'bottle',
    })
  })
})
