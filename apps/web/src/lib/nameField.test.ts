import { describe, expect, it } from 'vitest'
import { fieldNames, namesForCreate, namesFromField } from './nameField'

describe('namesFromField', () => {
  it('stores the text under the app language', () => {
    expect(namesFromField(' oat milk ', 'en')).toEqual({ en: 'oat milk' })
  })
})

describe('fieldNames', () => {
  it('is the same rule, before trimming (for the field and the dialog)', () => {
    expect(fieldNames(' Oat ', 'en')).toEqual({ en: ' Oat ' })
    expect(fieldNames('', 'en')).toEqual({})
  })
})

// Template fill form task F.7: a create dialog creates with the picked map
describe('namesForCreate', () => {
  it('uses the typed text under the app language before a pick', () => {
    expect(namesForCreate(' Ice ', 'en', {})).toEqual({ en: 'Ice' })
  })

  it('uses the whole picked map, trimmed, after a pick', () => {
    expect(
      namesForCreate('Deep frozen', 'en', { en: 'Deep frozen ', tw: '冷凍' }),
    ).toEqual({ en: 'Deep frozen', tw: '冷凍' })
  })
})
