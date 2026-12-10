import type { Prisma } from '@prisma/client'
import { GraphQLError } from 'graphql'
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  NAME_REQUIRED,
  namesForWrite,
  storedNames,
  UNKNOWN_NAME_LANGUAGE,
  unitNamesForWrite,
} from './catalogNames.js'

/** Runs `fn`, and returns the GraphQLError it throws. Fails when it does not throw one. */
function errorOf(fn: () => unknown): GraphQLError {
  try {
    fn()
  } catch (err) {
    expect(err).toBeInstanceOf(GraphQLError)
    return err as GraphQLError
  }
  throw new Error('expected a GraphQLError, but nothing was thrown')
}

describe('namesForWrite', () => {
  describe('names given', () => {
    it('writes the clean map and its mirror', () => {
      expect(
        namesForWrite({
          names: [
            { lang: 'tw', value: '牛奶' },
            { lang: 'en', value: 'Milk' },
          ],
        }),
      ).toEqual({ names: { en: 'Milk', tw: '牛奶' }, name: 'Milk' })
    })

    it('ignores the name it was sent: the mirror comes from the map', () => {
      // Given a write that sends both names and a different name
      const out = namesForWrite({ names: [{ lang: 'en', value: 'Milk' }], name: 'x' })

      // Then the name column gets the mirror, not 'x'
      expect(out).toEqual({ names: { en: 'Milk' }, name: 'Milk' })
    })

    it('ignores the stored map', () => {
      expect(
        namesForWrite({
          names: [{ lang: 'tw', value: '鮮奶' }],
          stored: { en: 'Milk', tw: '牛奶' },
        }),
      ).toEqual({ names: { tw: '鮮奶' }, name: '鮮奶' })
    })

    it('mirrors tw when there is no en', () => {
      expect(namesForWrite({ names: [{ lang: 'tw', value: '牛奶' }] })).toEqual({
        names: { tw: '牛奶' },
        name: '牛奶',
      })
    })

    it('trims each value', () => {
      expect(namesForWrite({ names: [{ lang: 'en', value: '  Milk ' }] })).toEqual({
        names: { en: 'Milk' },
        name: 'Milk',
      })
    })

    it('drops a pair with an empty or whitespace-only value', () => {
      expect(
        namesForWrite({
          names: [
            { lang: 'en', value: '   ' },
            { lang: 'tw', value: '牛奶' },
          ],
        }),
      ).toEqual({ names: { tw: '牛奶' }, name: '牛奶' })
    })

    it('keeps the last value of a repeated lang', () => {
      expect(
        namesForWrite({
          names: [
            { lang: 'en', value: 'Milk' },
            { lang: 'en', value: 'Whole milk' },
          ],
        }),
      ).toEqual({ names: { en: 'Whole milk' }, name: 'Whole milk' })
    })

    it('keeps the last value of a repeated lang also when it is blank, so the map can be empty', () => {
      // The last value wins BEFORE blank values are dropped. So this is an
      // empty map, and it is refused like any other empty map.
      const err = errorOf(() =>
        namesForWrite({
          names: [
            { lang: 'en', value: 'Milk' },
            { lang: 'en', value: '' },
          ],
        }),
      )
      expect(err.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: NAME_REQUIRED })
    })

    it('refuses an unknown lang with BAD_USER_INPUT and reason UNKNOWN_NAME_LANGUAGE', () => {
      const err = errorOf(() =>
        namesForWrite({
          names: [
            { lang: 'en', value: 'Milk' },
            { lang: 'fr', value: 'Lait' },
          ],
        }),
      )
      expect(err.extensions).toEqual({
        code: 'BAD_USER_INPUT',
        reason: UNKNOWN_NAME_LANGUAGE,
        field: 'names',
        langs: ['fr'],
      })
    })

    it('refuses an unknown lang even when its value is blank', () => {
      const err = errorOf(() =>
        namesForWrite({
          names: [
            { lang: 'en', value: 'Milk' },
            { lang: 'zh-TW', value: '' },
          ],
        }),
      )
      expect(err.extensions?.reason).toBe(UNKNOWN_NAME_LANGUAGE)
    })

    it('refuses an empty list with BAD_USER_INPUT and reason NAME_REQUIRED', () => {
      const err = errorOf(() => namesForWrite({ names: [], name: 'Milk' }))
      expect(err.extensions).toEqual({
        code: 'BAD_USER_INPUT',
        reason: NAME_REQUIRED,
        field: 'names',
      })
    })

    it('refuses a list whose values are all blank', () => {
      const err = errorOf(() =>
        namesForWrite({
          names: [
            { lang: 'en', value: ' ' },
            { lang: 'tw', value: '' },
          ],
        }),
      )
      expect(err.extensions?.reason).toBe(NAME_REQUIRED)
    })
  })

  describe('only name given', () => {
    it('sets the language of the name and keeps the stored other language', () => {
      expect(
        namesForWrite({ name: '鮮奶', stored: { en: 'Milk', tw: '牛奶' } }),
      ).toEqual({ names: { en: 'Milk', tw: '鮮奶' }, name: '鮮奶' })
    })

    it('mirrors the trimmed name that was sent, not the first name of the map', () => {
      // A TW save of an unchanged name on a row with both languages
      expect(
        namesForWrite({ name: ' 牛奶 ', stored: { en: 'Milk', tw: '牛奶' } }),
      ).toEqual({ names: { en: 'Milk', tw: '牛奶' }, name: '牛奶' })
    })

    it('keeps the stored map for a blank name, with the mirror of the map', () => {
      expect(namesForWrite({ name: '  ', stored: { en: 'Milk', tw: '牛奶' } })).toEqual({
        names: { en: 'Milk', tw: '牛奶' },
        name: 'Milk',
      })
    })

    it('builds a map from the name alone when nothing is stored (a create)', () => {
      expect(namesForWrite({ name: 'Milk' })).toEqual({ names: { en: 'Milk' }, name: 'Milk' })
      expect(namesForWrite({ name: '牛奶', stored: null })).toEqual({
        names: { tw: '牛奶' },
        name: '牛奶',
      })
    })

    it('treats names: null as "not sent"', () => {
      expect(namesForWrite({ names: null, name: 'Milk', stored: { tw: '牛奶' } })).toEqual({
        names: { en: 'Milk', tw: '牛奶' },
        name: 'Milk',
      })
    })

    it('keeps the stored map for a blank name', () => {
      expect(namesForWrite({ name: '  ', stored: { en: 'Milk', tw: '牛奶' } })).toEqual({
        names: { en: 'Milk', tw: '牛奶' },
        name: 'Milk',
      })
    })

    it('reads a stored JSON value that is not a map as no map', () => {
      // A Prisma Json column can hold any JSON value. Only an object is a map.
      expect(namesForWrite({ name: 'Milk', stored: ['x'] })).toEqual({
        names: { en: 'Milk' },
        name: 'Milk',
      })
      expect(namesForWrite({ name: 'Milk', stored: 'x' })).toEqual({
        names: { en: 'Milk' },
        name: 'Milk',
      })
    })
  })

  describe('neither given', () => {
    it('returns undefined, so a spread writes nothing about names', () => {
      expect(namesForWrite({})).toBeUndefined()
      expect(namesForWrite({ names: null, name: null, stored: { en: 'Milk' } })).toBeUndefined()
      expect({ note: 'n', ...namesForWrite({}) }).toEqual({ note: 'n' })
    })
  })
})

describe('unitNamesForWrite', () => {
  describe('names given', () => {
    it('writes the map and the mirror under the field names of the unit', () => {
      expect(
        unitNamesForWrite('packageUnit', {
          names: [
            { lang: 'tw', value: '瓶' },
            { lang: 'en', value: 'bottle' },
          ],
          name: 'x',
          stored: { en: 'can' },
        }),
      ).toEqual({ packageUnitNames: { en: 'bottle', tw: '瓶' }, packageUnit: 'bottle' })
    })

    it('uses the measurement unit field names for measurementUnit', () => {
      expect(
        unitNamesForWrite('measurementUnit', { names: [{ lang: 'tw', value: '毫升' }] }),
      ).toEqual({ measurementUnitNames: { tw: '毫升' }, measurementUnit: '毫升' })
    })

    it('allows an empty map, and writes null to the unit column', () => {
      expect(unitNamesForWrite('packageUnit', { names: [] })).toEqual({
        packageUnitNames: {},
        packageUnit: null,
      })
      expect(
        unitNamesForWrite('measurementUnit', { names: [{ lang: 'en', value: '  ' }] }),
      ).toEqual({ measurementUnitNames: {}, measurementUnit: null })
    })

    it('keeps the last value of a repeated lang', () => {
      expect(
        unitNamesForWrite('packageUnit', {
          names: [
            { lang: 'en', value: 'can' },
            { lang: 'en', value: 'bottle' },
          ],
        }),
      ).toEqual({ packageUnitNames: { en: 'bottle' }, packageUnit: 'bottle' })
    })

    it('refuses an unknown lang and names the field', () => {
      const err = errorOf(() =>
        unitNamesForWrite('measurementUnit', { names: [{ lang: 'fr', value: 'ml' }] }),
      )
      expect(err.extensions).toEqual({
        code: 'BAD_USER_INPUT',
        reason: UNKNOWN_NAME_LANGUAGE,
        field: 'measurementUnitNames',
        langs: ['fr'],
      })
    })
  })

  describe('only the unit value given', () => {
    it('sets the language of the value and keeps the stored other language', () => {
      expect(
        unitNamesForWrite('packageUnit', { name: '罐', stored: { en: 'bottle', tw: '瓶' } }),
      ).toEqual({ packageUnitNames: { en: 'bottle', tw: '罐' }, packageUnit: '罐' })
    })

    it('mirrors the trimmed unit that was sent, not the first unit of the map', () => {
      expect(
        unitNamesForWrite('packageUnit', { name: ' 瓶 ', stored: { en: 'bottle', tw: '瓶' } }),
      ).toEqual({ packageUnitNames: { en: 'bottle', tw: '瓶' }, packageUnit: '瓶' })
    })

    it('builds a map from the value alone when nothing is stored', () => {
      expect(unitNamesForWrite('measurementUnit', { name: 'mL' })).toEqual({
        measurementUnitNames: { en: 'mL' },
        measurementUnit: 'mL',
      })
    })

    it('clears the unit for a blank value, because a unit is optional', () => {
      // Keeping the stored map here would make a blank value impossible to
      // tell from a real change of one language.
      expect(
        unitNamesForWrite('packageUnit', { name: '', stored: { en: 'bottle', tw: '瓶' } }),
      ).toEqual({ packageUnitNames: {}, packageUnit: null })
    })
  })

  describe('the unit value sent as null', () => {
    it('clears the unit, because today\'s web clears a unit by sending null', () => {
      expect(
        unitNamesForWrite('packageUnit', { name: null, stored: { en: 'bottle', tw: '瓶' } }),
      ).toEqual({ packageUnitNames: {}, packageUnit: null })
      expect(unitNamesForWrite('measurementUnit', { names: null, name: null })).toEqual({
        measurementUnitNames: {},
        measurementUnit: null,
      })
    })
  })

  describe('neither given', () => {
    it('returns undefined', () => {
      expect(unitNamesForWrite('packageUnit', {})).toBeUndefined()
      expect(
        unitNamesForWrite('measurementUnit', { names: null, stored: { en: 'mL' } }),
      ).toBeUndefined()
    })
  })
})

describe('storedNames', () => {
  it('reads an object as a clean map', () => {
    expect(storedNames({ tw: ' 牛奶 ', en: 'Milk', fr: 'Lait' })).toEqual({
      en: 'Milk',
      tw: '牛奶',
    })
  })

  it('reads anything else as an empty map', () => {
    expect(storedNames(null)).toEqual({})
    expect(storedNames(undefined)).toEqual({})
    expect(storedNames(['Milk'])).toEqual({})
    expect(storedNames('Milk')).toEqual({})
    expect(storedNames(3)).toEqual({})
  })
})

describe('the answer spreads into a Prisma data object', () => {
  // These are checked by tsc (the server build type-checks its test files).
  // They fail the build when the answer no longer fits Prisma's input types.
  it('a create with a required name gets a defined answer', () => {
    const data: Prisma.TagUncheckedCreateInput = {
      ...namesForWrite({ names: null, name: 'Milk' }),
      typeId: 't1',
      householdId: 'h1',
    }
    expect(data).toEqual({ names: { en: 'Milk' }, name: 'Milk', typeId: 't1', householdId: 'h1' })
    expectTypeOf(namesForWrite({ name: 'Milk' })).not.toBeUndefined()
  })

  it('an update gets an answer that may be undefined', () => {
    const data: Prisma.ItemUpdateInput = {
      description: 'n',
      ...namesForWrite({ name: undefined }),
      ...unitNamesForWrite('packageUnit', { names: [] }),
      ...unitNamesForWrite('measurementUnit', { name: 'mL' }),
    }
    expect(data).toEqual({
      description: 'n',
      packageUnitNames: {},
      packageUnit: null,
      measurementUnitNames: { en: 'mL' },
      measurementUnit: 'mL',
    })
  })
})
