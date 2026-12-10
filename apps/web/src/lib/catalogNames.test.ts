// Tests for the shared catalog name helpers in packages/types/src/catalogNames.ts.
// `packages/types` has no test script, so `pnpm test` would never run a test
// file there. They live here and import through `@/types`, the same way
// `quantityUtils.test.ts` tests the shared quantity code.
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { Language } from '@/lib/language'
import {
  displayName,
  fromNamePairs,
  isNameLanguage,
  type LocalizedNames,
  mirrorName,
  NAME_LANGUAGES,
  type NameLanguage,
  nameLanguageOf,
  namesEqual,
  namesFromLegacyName,
  namesInclude,
  namesWithLegacyName,
  normaliseNames,
  searchText,
  toNamePairs,
} from '@/types'

describe('NAME_LANGUAGES', () => {
  it('lists en first, then tw', () => {
    expect([...NAME_LANGUAGES]).toEqual(['en', 'tw'])
  })

  it('is the same list as the app languages, in both directions', () => {
    // This is checked by tsc (tsconfig.test.json), not at run time. If a
    // language is added to one list only, `pnpm build` fails here.
    expectTypeOf<Language>().toEqualTypeOf<NameLanguage>()
  })

  it('isNameLanguage accepts only the listed codes', () => {
    expect(isNameLanguage('en')).toBe(true)
    expect(isNameLanguage('tw')).toBe(true)
    expect(isNameLanguage('fr')).toBe(false)
    expect(isNameLanguage('zh-TW')).toBe(false)
    expect(isNameLanguage('')).toBe(false)
  })
})

describe('nameLanguageOf', () => {
  it.each([
    ['Milk', 'en'],
    ['牛奶', 'tw'],
    ['Kirkland 牛奶', 'tw'],
    ['7-ELEVEN', 'en'],
    ['', 'en'],
    // U+3400, the first character of CJK Unified Ideographs Extension A.
    // It is outside the basic block 一 to 鿿.
    ['㐀', 'tw'],
  ])('%j is %s', (text, lang) => {
    expect(nameLanguageOf(text)).toBe(lang)
  })
})

describe('normaliseNames', () => {
  it('trims each value', () => {
    expect(normaliseNames({ en: '  Milk ', tw: ' 牛奶' })).toEqual({
      en: 'Milk',
      tw: '牛奶',
    })
  })

  it('drops empty and blank values', () => {
    expect(normaliseNames({ en: '', tw: '  ' })).toEqual({})
    expect(normaliseNames({ en: 'Milk', tw: '  ' })).toEqual({ en: 'Milk' })
  })

  it('drops unknown codes and values that are not strings', () => {
    expect(normaliseNames({ en: 'Milk', fr: 'Lait', tw: 3 })).toEqual({
      en: 'Milk',
    })
  })

  it('gives the same map, in NAME_LANGUAGES order, whatever the input order', () => {
    const a = normaliseNames({ tw: '牛奶', en: 'Milk' })
    const b = normaliseNames({ en: 'Milk', tw: '牛奶' })
    expect(a).toEqual(b)
    expect(Object.keys(a)).toEqual(['en', 'tw'])
  })

  it('accepts null and undefined', () => {
    expect(normaliseNames(null)).toEqual({})
    expect(normaliseNames(undefined)).toEqual({})
  })
})

describe('displayName', () => {
  const both: LocalizedNames = { en: 'Milk', tw: '牛奶' }

  it('gives the name in the asked language', () => {
    expect(displayName(both, 'en')).toBe('Milk')
    expect(displayName(both, 'tw')).toBe('牛奶')
  })

  it('falls back to the other language when the asked one is missing', () => {
    expect(displayName({ en: 'Milk' }, 'tw')).toBe('Milk')
    expect(displayName({ tw: '牛奶' }, 'en')).toBe('牛奶')
  })

  it('treats a blank value as missing', () => {
    expect(displayName({ en: 'Milk', tw: '  ' }, 'tw')).toBe('Milk')
  })

  it('gives an empty string when there is no name at all', () => {
    expect(displayName({}, 'en')).toBe('')
    expect(displayName(undefined, 'tw')).toBe('')
    expect(displayName(null, 'en')).toBe('')
  })
})

describe('mirrorName', () => {
  it('gives the first name in NAME_LANGUAGES order', () => {
    expect(mirrorName({ tw: '牛奶', en: 'Milk' })).toBe('Milk')
    expect(mirrorName({ tw: '牛奶' })).toBe('牛奶')
  })

  it('gives an empty string when there is no name', () => {
    expect(mirrorName({})).toBe('')
    expect(mirrorName(undefined)).toBe('')
  })
})

describe('namesFromLegacyName', () => {
  it('puts the name under the language of its script', () => {
    expect(namesFromLegacyName('Milk')).toEqual({ en: 'Milk' })
    expect(namesFromLegacyName('牛奶')).toEqual({ tw: '牛奶' })
  })

  it('trims the name', () => {
    expect(namesFromLegacyName('  Milk ')).toEqual({ en: 'Milk' })
  })

  it('gives an empty map for a blank, null or missing name', () => {
    expect(namesFromLegacyName('')).toEqual({})
    expect(namesFromLegacyName('  ')).toEqual({})
    expect(namesFromLegacyName(null)).toEqual({})
    expect(namesFromLegacyName(undefined)).toEqual({})
  })
})

describe('namesWithLegacyName', () => {
  it('sets the language of the name and keeps the other languages', () => {
    expect(namesWithLegacyName({ en: 'Milk', tw: '牛奶' }, '鮮奶')).toEqual({
      en: 'Milk',
      tw: '鮮奶',
    })
    expect(
      namesWithLegacyName({ en: 'Milk', tw: '牛奶' }, 'Fresh milk'),
    ).toEqual({ en: 'Fresh milk', tw: '牛奶' })
  })

  it('returns the stored map unchanged for a blank name', () => {
    expect(namesWithLegacyName({ en: 'Milk', tw: '牛奶' }, '')).toEqual({
      en: 'Milk',
      tw: '牛奶',
    })
    expect(namesWithLegacyName({ en: 'Milk' }, '  ')).toEqual({ en: 'Milk' })
  })

  it('starts from an empty map when nothing is stored', () => {
    expect(namesWithLegacyName(undefined, 'Milk')).toEqual({ en: 'Milk' })
    expect(namesWithLegacyName(null, ' 牛奶 ')).toEqual({ tw: '牛奶' })
  })
})

describe('namesInclude', () => {
  const both: LocalizedNames = { en: 'Whole Milk', tw: '全脂牛奶' }

  it('matches part of a name in any language, ignoring case', () => {
    expect(namesInclude(both, 'milk')).toBe(true)
    expect(namesInclude(both, 'WHOLE')).toBe(true)
    expect(namesInclude(both, '牛奶')).toBe(true)
  })

  it('does not match text that is in no name', () => {
    expect(namesInclude(both, 'bread')).toBe(false)
    expect(namesInclude({}, 'milk')).toBe(false)
    expect(namesInclude(undefined, 'milk')).toBe(false)
  })

  it('matches every row for an empty query, the same as String.includes', () => {
    // Some list pages call it without checking for an empty query first.
    expect(namesInclude(both, '')).toBe(true)
    expect(namesInclude({}, '')).toBe(true)
    expect(namesInclude(undefined, '')).toBe(true)
  })

  it('ignores spaces at the ends of the query, so "milk " still finds Milk', () => {
    expect(namesInclude(both, 'milk ')).toBe(true)
    expect(namesInclude(both, '  牛奶　')).toBe(true)
    // A blank query is an empty one
    expect(namesInclude(both, '   ')).toBe(true)
    // Spaces inside the query still count
    expect(namesInclude(both, 'whole  milk')).toBe(false)
  })

  it('treats full-width and half-width letters and digits as the same', () => {
    // A Zhuyin keyboard in full-width mode types ｍｉｌｋ and ２
    expect(namesInclude(both, 'ｍｉｌｋ')).toBe(true)
    expect(namesInclude(both, 'ＷＨＯＬＥ')).toBe(true)
    expect(namesInclude({ en: 'Item 2' }, 'item ２')).toBe(true)
    // And the other way round: a stored full-width name
    expect(namesInclude({ en: 'ＯＫ Mart' }, 'ok')).toBe(true)
  })
})

describe('searchText', () => {
  it('folds width and case, and trims', () => {
    expect(searchText(' ＭＩＬＫ ')).toBe('milk')
    expect(searchText('牛奶')).toBe('牛奶')
  })
})

describe('namesEqual', () => {
  const both: LocalizedNames = { en: 'Milk', tw: '牛奶' }

  it('matches a whole name in any language, ignoring case and spaces at the ends', () => {
    expect(namesEqual(both, 'milk')).toBe(true)
    expect(namesEqual(both, '  MILK ')).toBe(true)
    expect(namesEqual(both, '牛奶')).toBe(true)
  })

  it('folds width the same way as the search (searchText)', () => {
    // A full-width query, with a trailing space, equals the half-width name
    expect(namesEqual(both, 'ｍｉｌｋ ')).toBe(true)
    expect(namesEqual({ en: 'Ｍｉｌｋ ２' }, 'milk 2')).toBe(true)
    // A stored name with spaces at its ends still equals the trimmed text
    expect(namesEqual({ en: ' Milk ' }, 'milk')).toBe(true)
  })

  it('does not match part of a name', () => {
    expect(namesEqual(both, 'mil')).toBe(false)
    expect(namesEqual({ en: 'Whole Milk' }, 'milk')).toBe(false)
  })

  it('does not match a blank text or an empty map', () => {
    expect(namesEqual(both, '')).toBe(false)
    expect(namesEqual({}, 'milk')).toBe(false)
    expect(namesEqual(undefined, 'milk')).toBe(false)
  })
})

describe('toNamePairs and fromNamePairs', () => {
  it('toNamePairs gives the pairs in NAME_LANGUAGES order and skips blank values', () => {
    expect(toNamePairs({ tw: '牛奶', en: 'Milk' })).toEqual([
      { lang: 'en', value: 'Milk' },
      { lang: 'tw', value: '牛奶' },
    ])
    expect(toNamePairs({ en: ' ', tw: '牛奶' })).toEqual([
      { lang: 'tw', value: '牛奶' },
    ])
    expect(toNamePairs(undefined)).toEqual([])
  })

  it('fromNamePairs drops unknown codes', () => {
    expect(
      fromNamePairs([
        { lang: 'en', value: 'Milk' },
        { lang: 'fr', value: 'Lait' },
      ]),
    ).toEqual({ en: 'Milk' })
  })

  it('fromNamePairs keeps the last value of a repeated code', () => {
    expect(
      fromNamePairs([
        { lang: 'en', value: 'Milk' },
        { lang: 'tw', value: '牛奶' },
        { lang: 'en', value: 'Fresh milk' },
      ]),
    ).toEqual({ en: 'Fresh milk', tw: '牛奶' })
  })

  it('fromNamePairs accepts null and undefined', () => {
    expect(fromNamePairs(null)).toEqual({})
    expect(fromNamePairs(undefined)).toEqual({})
  })

  it('a map survives a round trip', () => {
    const names: LocalizedNames = { en: 'Milk', tw: '牛奶' }
    expect(fromNamePairs(toNamePairs(names))).toEqual(names)
  })
})
