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
    ).toEqual({ names: { tw: '牛奶' }, name: '牛奶' })
  })

  it('refuses a names map with no name', () => {
    expect(() => namesForWrite({ names: { en: '  ' } })).toThrow(
      NAME_REQUIRED_MESSAGE,
    )
  })

  it('name only sets its language and keeps the other', () => {
    expect(
      namesForWrite({ name: 'Milk' }, { names: { tw: '牛奶' }, name: '牛奶' }),
    ).toEqual({ names: { en: 'Milk', tw: '牛奶' }, name: 'Milk' })
  })

  it('name only reads a stored row with no map from its old name', () => {
    expect(namesForWrite({ name: 'Milk' }, { name: '牛奶' })).toEqual({
      names: { en: 'Milk', tw: '牛奶' },
      name: 'Milk',
    })
  })

  it('a blank name keeps the stored map, the same as the server', () => {
    expect(
      namesForWrite({ name: ' ' }, { names: { tw: '牛奶' }, name: '牛奶' }),
    ).toEqual({ names: { tw: '牛奶' }, name: '牛奶' })
  })

  it('neither field writes nothing', () => {
    expect(namesForWrite({}, { names: { en: 'X' }, name: 'X' })).toBeUndefined()
  })
})

describe('namesForCreate', () => {
  it('builds the map from an old name', () => {
    expect(namesForCreate({ name: '牛奶' })).toEqual({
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
    ).toEqual({ packageUnitNames: {}, packageUnit: undefined })
  })

  it('undefined, null and a blank value all clear the unit', () => {
    for (const value of [undefined, null, ' ']) {
      expect(
        unitForWrite('packageUnit', { packageUnit: value }, stored),
      ).toEqual({ packageUnitNames: {}, packageUnit: undefined })
    }
  })

  it('a value sets its language and keeps the other', () => {
    expect(
      unitForWrite('packageUnit', { packageUnit: 'carton' }, stored),
    ).toEqual({
      packageUnitNames: { en: 'carton', tw: '瓶' },
      packageUnit: 'carton',
    })
  })

  it('a stored item with no unit map is read from its old unit', () => {
    expect(
      unitForWrite(
        'measurementUnit',
        { measurementUnit: 'ml' },
        { measurementUnit: '毫升' },
      ),
    ).toEqual({
      measurementUnitNames: { en: 'ml', tw: '毫升' },
      measurementUnit: 'ml',
    })
  })
})
