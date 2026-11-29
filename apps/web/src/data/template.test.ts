import { describe, expect, it } from 'vitest'
import { NAME_LANGUAGES } from '@/types'
import {
  templateItems,
  templateTags,
  templateTagTypes,
  templateVendors,
} from './template'
import { templateUnits } from './units'

// The template data (design docs/features/items/2026-11-28-catalog-name-i18n-design.md,
// *The template data*, decisions D19 to D27, appendices B to D).

const kinds = {
  tagTypes: templateTagTypes,
  tags: templateTags,
  items: templateItems,
  vendors: templateVendors,
} as const

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) repeated.add(value)
    seen.add(value)
  }
  return [...repeated]
}

describe('template data', () => {
  it('has 2 tag types, 27 tags, 84 items and 19 vendors (132 rows)', () => {
    expect(templateTagTypes).toHaveLength(2)
    expect(templateTags).toHaveLength(27)
    expect(templateItems).toHaveLength(84)
    expect(templateVendors).toHaveLength(19)
  })

  for (const [kind, rows] of Object.entries(kinds)) {
    it(`has unique keys among the ${kind}`, () => {
      expect(duplicates(rows.map((row) => row.key))).toEqual([])
    })

    // The one-time fill matches whole names. Two rows of one kind with the same
    // name in one language would make that match ambiguous.
    for (const lang of NAME_LANGUAGES) {
      it(`has no two ${kind} with the same ${lang} name (case-insensitive)`, () => {
        const names = rows.map((row) => row.names[lang].trim().toLowerCase())
        expect(duplicates(names)).toEqual([])
      })
    }
  }

  it('names a real tag in every tagKeys entry', () => {
    const tagKeys = new Set(templateTags.map((tag) => tag.key))
    const missing = templateItems.flatMap((item) =>
      item.tagKeys
        .filter((key) => !tagKeys.has(key))
        .map((key) => `${item.key} → ${key}`),
    )
    expect(missing).toEqual([])
  })

  // Types cannot check parentKey: it points into the same array it is typed from.
  it('names a real tag in every parentKey and a real tag type in every typeKey', () => {
    const tagKeys = new Set(templateTags.map((tag) => tag.key))
    const typeKeys = new Set(templateTagTypes.map((type) => type.key))
    const missing = templateTags.flatMap((tag) => [
      ...(typeKeys.has(tag.typeKey)
        ? []
        : [`${tag.key} typeKey ${tag.typeKey}`]),
      ...(tag.parentKey !== undefined && !tagKeys.has(tag.parentKey)
        ? [`${tag.key} parentKey ${tag.parentKey}`]
        : []),
    ])
    expect(missing).toEqual([])
  })

  it('names a unit of the unit table in every unit field', () => {
    const unitKeys = new Set<string>(templateUnits.map((unit) => unit.key))
    const missing = templateItems.flatMap((item) =>
      [item.packageUnit, item.measurementUnit]
        .filter((key): key is NonNullable<typeof key> => key !== undefined)
        .filter((key) => !unitKeys.has(key))
        .map((key) => `${item.key} → ${key}`),
    )
    expect(missing).toEqual([])
  })

  // The rule ItemForm enforces (ItemForm.tsx:422-424): an amount per package and
  // a target in the measurement unit both need a measurement unit.
  it('gives a measurement unit to every item with an amount per package or a measurement target', () => {
    const broken = templateItems
      .filter(
        (item) =>
          (item.amountPerPackage !== undefined ||
            item.targetUnit === 'measurement') &&
          item.measurementUnit === undefined,
      )
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // Onboarding sets a measurement item's target to one package, which is
  // `amountPerPackage` in the measurement unit (decision D25). Without an
  // amount there is no size of one package to use. An amount of 0 is as bad
  // as none: ItemForm treats both as missing (`!amountPerPackage`), and
  // onboarding's `?? 1` does not catch 0, so the target would be 0.
  it('gives an amount per package above 0 to every item counted in the measurement unit', () => {
    const broken = templateItems
      .filter(
        (item) =>
          item.targetUnit === 'measurement' &&
          !((item.amountPerPackage ?? 0) > 0),
      )
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  it('gives a consume amount above 0 to every item', () => {
    const broken = templateItems
      .filter((item) => !(item.consumeAmount > 0))
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // Decision D21: 75% alcohol has 500 mL a bottle and is consumed 0.25 bottle
  // at a time. No other item with a measurement unit is consumed by the package.
  it('consumes alcohol-75 by the package, the only such item with a measurement unit', () => {
    const byPackage = templateItems
      .filter(
        (item) =>
          item.measurementUnit !== undefined && item.targetUnit === 'package',
      )
      .map((item) => item.key)
    expect(byPackage).toEqual(['alcohol-75'])
  })
})
