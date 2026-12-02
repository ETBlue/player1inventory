import { describe, expect, it } from 'vitest'
import { fieldNames, namesFromField } from './nameField'

// A create field with a template applied (catalog names task P.3): the
// template's other language stays only while the field still holds the
// template's name. Once the person types another name, the other language
// belongs to a different name and is dropped.
const MILK = { en: 'Milk', tw: '牛奶' }

describe('namesFromField', () => {
  it('stores the text under the app language', () => {
    expect(namesFromField(' oat milk ', 'en')).toEqual({ en: 'oat milk' })
  })

  it('keeps the applied other language while the text is the applied name', () => {
    expect(namesFromField('Milk', 'en', MILK)).toEqual(MILK)
    // Case and spaces at the ends do not count as an edit
    expect(namesFromField(' milk ', 'en', MILK)).toEqual({
      en: 'milk',
      tw: '牛奶',
    })
  })

  it('drops the applied other language once the text is edited', () => {
    expect(namesFromField('Oat milk', 'en', MILK)).toEqual({ en: 'Oat milk' })
  })

  it('keeps nothing when the applied map has no app-language name', () => {
    expect(namesFromField('milk', 'en', { tw: '牛奶' })).toEqual({
      en: 'milk',
    })
  })
})

describe('fieldNames', () => {
  it('is the same rule, before trimming (for the field and the dialog)', () => {
    expect(fieldNames('Milk', 'en', MILK)).toEqual(MILK)
    expect(fieldNames('Oat', 'en', MILK)).toEqual({ en: 'Oat' })
    expect(fieldNames('', 'en', MILK)).toEqual({})
  })
})
