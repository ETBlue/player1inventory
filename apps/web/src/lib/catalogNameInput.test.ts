import { describe, expect, it } from 'vitest'
import { itemNameMapVars, namesVar, withoutNameMaps } from './catalogNameInput'

describe('withoutNameMaps', () => {
  it('drops the three maps and keeps every other key', () => {
    // Given an update spread from a stored row, which carries its maps
    const row = {
      name: '牛奶',
      note: 'x',
      names: { en: 'Milk', tw: '牛奶' },
      packageUnitNames: { en: 'bottle', tw: '瓶' },
      measurementUnitNames: {},
    }

    // Then only the maps are gone
    expect(withoutNameMaps(row)).toStrictEqual({ name: '牛奶', note: 'x' })
  })
})

describe('namesVar', () => {
  it('gives nothing when no map is passed', () => {
    expect(namesVar(undefined)).toStrictEqual({})
  })

  it('gives the pairs in NAME_LANGUAGES order, without blank values', () => {
    expect(namesVar({ tw: '牛奶', en: ' Milk ' })).toStrictEqual({
      names: [
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
      ],
    })
  })
})

describe('itemNameMapVars', () => {
  it('gives nothing when no maps are passed', () => {
    expect(itemNameMapVars(undefined)).toStrictEqual({})
  })

  it('sends only the maps that were passed, and an empty unit map as []', () => {
    expect(
      itemNameMapVars({
        packageUnitNames: { tw: '瓶' },
        measurementUnitNames: {},
      }),
    ).toStrictEqual({
      packageUnitNames: [{ lang: 'tw', value: '瓶' }],
      measurementUnitNames: [],
    })
  })
})
