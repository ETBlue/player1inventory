import { describe, expect, it } from 'vitest'
import {
  builtInChangedCount,
  descriptionText,
  differingFields,
  effectLinkCounts,
  nutrientTree,
} from '@/lib/referencePages'
import {
  CALCIUM_VERSION,
  nutrientView,
  referenceViews,
} from '@/test/referenceFixtures'

describe('nutrientTree', () => {
  it('puts each child right under its parent, one level deeper', () => {
    const rows = nutrientTree(referenceViews().nutrients)
    const refs = rows.map((r) => r.nutrient.ref)
    const omega3 = refs.indexOf('b:omega-3')
    expect(refs[omega3 - 1]).toBe('b:fatty-acids')
    expect(rows[omega3]?.depth).toBe(1)
    expect(rows[refs.indexOf('b:ala')]?.depth).toBe(2)
    expect(rows[refs.indexOf('b:fatty-acids')]?.depth).toBe(0)
    expect(rows).toHaveLength(referenceViews().nutrients.length)
  })

  it('keeps only the rows whose names match, in either language', () => {
    const all = referenceViews().nutrients
    expect(nutrientTree(all, 'calcium').map((r) => r.nutrient.ref)).toEqual([
      'b:calcium',
    ])
    expect(nutrientTree(all, '鈣').map((r) => r.nutrient.ref)).toEqual([
      'b:calcium',
    ])
  })
})

describe('effectLinkCounts', () => {
  it('counts the nutrients that lower and raise each effect', () => {
    const counts = effectLinkCounts(referenceViews().nutrients)
    const inflammation = counts.get('b:inflammation')
    expect(inflammation?.lowers).toBeGreaterThan(0)
    const intolerance = counts.get('b:food-intolerance')
    expect(intolerance?.raises).toBeGreaterThan(0)
  })

  it('leaves out a link the household hid', () => {
    const before = effectLinkCounts(referenceViews().nutrients)
    const hidden = effectLinkCounts(
      referenceViews([
        {
          kind: 'nutrientEffect',
          key: 'dietary-fibre>blood-lipids',
          data: {},
          hidden: true,
          baseRev: 1,
        },
      ]).nutrients,
    )
    const sum = (m: typeof before) =>
      [...m.values()].reduce((n, c) => n + c.lowers + c.raises, 0)
    expect(sum(hidden)).toBe(sum(before) - 1)
  })
})

describe('the household version helpers', () => {
  it('counts the rows whose built-in value changed', () => {
    const { nutrients } = referenceViews([CALCIUM_VERSION])
    expect(builtInChangedCount(nutrients)).toBe(1)
    expect(builtInChangedCount(referenceViews().nutrients)).toBe(0)
    expect(builtInChangedCount(undefined)).toBe(0)
  })

  it('names the fields that differ from the built-in value', () => {
    const calcium = nutrientView('b:calcium', [CALCIUM_VERSION])
    expect(differingFields(calcium, 'en')).toEqual(['names', 'description'])
    expect(differingFields(nutrientView('b:calcium'), 'en')).toEqual([])
  })

  it('reads a built-in description in the app language and a household text as it is', () => {
    const calcium = nutrientView('b:calcium')
    expect(descriptionText(calcium.description, 'tw')).not.toBe(
      descriptionText(calcium.description, 'en'),
    )
    expect(descriptionText('Our text', 'tw')).toBe('Our text')
    expect(descriptionText(null, 'en')).toBe('')
  })
})
