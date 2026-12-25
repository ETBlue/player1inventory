import type { BuiltInNutrient, BuiltInNutrientEffect } from '@p1i/types'
import { describe, expect, it } from 'vitest'
import { builtInRowOf, REFERENCE_FIELD_INVALID, referenceOverrideForWrite } from './referenceOverride.js'

// `referenceOverrideForWrite` (catalog templates plan PR N1c-1, task N1c.1;
// design 10.2.2): only the replaced fields of the kind, checked.

function defined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value')
  return value
}

const vitaminC = defined(builtInRowOf('nutrient', 'vitamin-c')) as BuiltInNutrient
const inflammation = defined(builtInRowOf('effect', 'inflammation'))
const firstLink = defined(builtInRowOf('nutrientEffect', 'epa-dha>inflammation')) as BuiltInNutrientEffect

function reasonOf(run: () => unknown): unknown {
  try {
    run()
  } catch (err) {
    return (err as { extensions?: { reason?: unknown } }).extensions?.reason
  }
  return 'no error'
}

describe('referenceOverrideForWrite', () => {
  it('stores only the fields that were sent and differ from the built-in row', () => {
    // Given only new names for vitamin C
    const write = referenceOverrideForWrite('nutrient', vitaminC, {
      names: [{ lang: 'en', value: 'Ascorbic acid' }],
    })
    // Then data holds the names only: no description, links or limits copy
    expect(Object.keys(write.data)).toEqual(['names'])
    expect(write.data.names).toEqual({ en: 'Ascorbic acid' })
    expect(write.hidden).toBe(false)
  })

  it('drops a field equal to the built-in value', () => {
    const write = referenceOverrideForWrite('nutrient', vitaminC, {
      names: [
        { lang: 'en', value: vitaminC.names.en },
        { lang: 'tw', value: (vitaminC.names as { tw: string }).tw },
      ],
      links: vitaminC.links.map((l) => ({ url: l.url, kind: l.kind ?? null })),
    })
    expect(write.data).toEqual({})
  })

  it('a title on a built-in link makes the links differ, so they are stored with the title (plan PR L1b)', () => {
    const [first, ...rest] = vitaminC.links
    const links = [{ ...defined(first), title: 'Our copy' }, ...rest]
    const write = referenceOverrideForWrite('nutrient', vitaminC, { links })
    expect(write.data.links?.[0]).toMatchObject({ url: defined(first).url, title: 'Our copy' })
  })

  it('keeps a description and new links, and drops a blank description', () => {
    const write = referenceOverrideForWrite('effect', inflammation, {
      description: '  Our study group  ',
      links: [{ url: 'https://example.org/a' }],
    })
    expect(write.data.description).toBe('Our study group')
    expect(write.data.links).toEqual([{ url: 'https://example.org/a' }])
    expect(referenceOverrideForWrite('effect', inflammation, { description: '   ' }).data).toEqual({})
  })

  it('a link version takes direction and hidden, and refuses names', () => {
    const other = firstLink.direction === 'lowers' ? 'raises' : 'lowers'
    const write = referenceOverrideForWrite('nutrientEffect', firstLink, { direction: other, hidden: true })
    expect(write.data).toEqual({ direction: other })
    expect(write.hidden).toBe(true)
    expect(
      referenceOverrideForWrite('nutrientEffect', firstLink, { direction: firstLink.direction }).data,
    ).toEqual({})
    expect(
      reasonOf(() => referenceOverrideForWrite('nutrientEffect', firstLink, { names: [{ lang: 'en', value: 'x' }] })),
    ).toBe(REFERENCE_FIELD_INVALID)
  })

  it('a nutrient or effect version refuses direction and hidden', () => {
    expect(reasonOf(() => referenceOverrideForWrite('nutrient', vitaminC, { direction: 'lowers' }))).toBe(
      REFERENCE_FIELD_INVALID,
    )
    expect(reasonOf(() => referenceOverrideForWrite('effect', inflammation, { hidden: true }))).toBe(
      REFERENCE_FIELD_INVALID,
    )
  })

  it('an effect version takes a good direction only when it differs from the built-in one', () => {
    // inflammation: the built-in good direction is `lowers`
    expect(referenceOverrideForWrite('effect', inflammation, { goodDirection: 'raises' }).data).toEqual({
      goodDirection: 'raises',
    })
    expect(referenceOverrideForWrite('effect', inflammation, { goodDirection: 'lowers' }).data).toEqual({})
    expect(referenceOverrideForWrite('effect', inflammation, { goodDirection: null }).data).toEqual({})
  })

  it('a nutrient or link version refuses a good direction', () => {
    expect(reasonOf(() => referenceOverrideForWrite('nutrient', vitaminC, { goodDirection: 'lowers' }))).toBe(
      REFERENCE_FIELD_INVALID,
    )
    expect(
      reasonOf(() => referenceOverrideForWrite('nutrientEffect', firstLink, { goodDirection: 'lowers' })),
    ).toBe(REFERENCE_FIELD_INVALID)
  })

  it('refuses an http link, a text over 1000 and an empty name map', () => {
    expect(reasonOf(() => referenceOverrideForWrite('nutrient', vitaminC, { links: [{ url: 'http://x.org' }] }))).toBe(
      'LINK_URL_INVALID',
    )
    expect(reasonOf(() => referenceOverrideForWrite('nutrient', vitaminC, { description: 'a'.repeat(1001) }))).toBe(
      'TEXT_TOO_LONG',
    )
    expect(reasonOf(() => referenceOverrideForWrite('nutrient', vitaminC, { names: [] }))).toBe('NAME_REQUIRED')
  })

  it('for an import, drops a broken link, and keeps the built-in links when every link was dropped (plan PR N1c-2)', () => {
    const some = referenceOverrideForWrite(
      'nutrient',
      vitaminC,
      { links: [{ url: 'https://example.org/c' }, { url: 'http://x.org' }] },
      { forImport: true },
    )
    expect(some.data).toEqual({ links: [{ url: 'https://example.org/c' }] })
    const none = referenceOverrideForWrite('nutrient', vitaminC, { links: [{ url: 'http://x.org' }] }, { forImport: true })
    expect(none.data).toEqual({})
    // An EMPTY list sent on purpose still replaces the built-in links
    const cleared = referenceOverrideForWrite('nutrient', vitaminC, { links: [] }, { forImport: true })
    expect(cleared.data).toEqual({ links: [] })
  })
})
