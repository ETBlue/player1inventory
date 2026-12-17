import { describe, expect, it } from 'vitest'
import { templateItems } from '@/data/template'
import type { TemplateItem } from '@/data/template/types'
import type { ItemNutrientView } from './referenceView'
import {
  followsTemplate,
  itemsThatCanGetNutrients,
  nutrientLimitsOf,
  sameNutrientRows,
  templateNutrientRows,
  templateNutrientUpdates,
} from './templateNutrients'

const LIMITS = nutrientLimitsOf(undefined)
const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'
const RICE = templateItems.find(
  (item) => item.key === 'brown-rice',
) as TemplateItem

function stored(
  nutrientRef: string,
  amount: number | null,
  level: ItemNutrientView['level'] = 'contains',
): ItemNutrientView {
  return {
    nutrientRef,
    level,
    amount,
    unit: amount === null ? null : 'g',
    basis: amount === null ? null : '100g',
    links: amount === null ? [] : [{ url: FDC }],
  }
}

const RICE_NOW = [stored('b:dietary-fibre', 3.6), stored('b:protein', 7.54)]

describe('templateNutrientRows', () => {
  it('gives each template nutrient that reaches a level, with its source', () => {
    expect(templateNutrientRows(RICE, LIMITS)).toEqual([
      {
        nutrientRef: 'b:dietary-fibre',
        level: 'contains',
        amount: 3.6,
        unit: 'g',
        basis: '100g',
        links: [{ url: FDC }],
      },
      {
        nutrientRef: 'b:protein',
        level: 'contains',
        amount: 7.54,
        unit: 'g',
        basis: '100g',
        links: [{ url: FDC }],
      },
    ])
  })

  it('gives no row for an amount under both limits, or an unknown nutrient', () => {
    const item = {
      nutrients: {
        protein: { amount: 1, unit: 'g', basis: '100g', source: FDC },
        'not-a-nutrient': { amount: 50, unit: 'g', basis: '100g', source: FDC },
      },
    } as unknown as TemplateItem
    expect(templateNutrientRows(item, LIMITS)).toEqual([])
  })

  it('gives "high in" over the high limit', () => {
    const item = {
      nutrients: {
        protein: { amount: 20, unit: 'g', basis: '100g', source: FDC },
      },
    } as unknown as TemplateItem
    expect(templateNutrientRows(item, LIMITS)[0]?.level).toBe('high')
  })
})

describe('followsTemplate and sameNutrientRows', () => {
  it('an item follows the template when a row has an amount', () => {
    expect(followsTemplate(RICE_NOW)).toBe(true)
    expect(followsTemplate([stored('b:protein', null)])).toBe(false)
    expect(followsTemplate([])).toBe(false)
  })

  it('compares rows in any order', () => {
    const rows = templateNutrientRows(RICE, LIMITS)
    expect(sameNutrientRows([...RICE_NOW].reverse(), rows)).toBe(true)
    expect(sameNutrientRows([stored('b:dietary-fibre', 3)], rows)).toBe(false)
  })
})

describe('templateNutrientUpdates', () => {
  const rice = { id: 'rice', names: { en: 'Brown Rice' } }

  it('gives the current template rows to an item whose template rows are old', () => {
    const updates = templateNutrientUpdates(
      [rice],
      new Map([['rice', [stored('b:dietary-fibre', 3.1)]]]),
      templateItems,
      LIMITS,
    )
    expect(updates).toEqual([
      {
        itemId: 'rice',
        rows: templateNutrientRows(RICE, LIMITS),
        dropsRows: false,
      },
    ])
  })

  it('removes a row the template no longer has', () => {
    const [update] = templateNutrientUpdates(
      [rice],
      new Map([['rice', [...RICE_NOW, stored('b:calcium', 900)]]]),
      templateItems,
      LIMITS,
    )
    expect(update?.dropsRows).toBe(true)
    expect(update?.rows.map((row) => row.nutrientRef)).toEqual([
      'b:dietary-fibre',
      'b:protein',
    ])
  })

  it('leaves alone an item that is current, renamed, or has no template rows', () => {
    expect(
      templateNutrientUpdates(
        [
          rice,
          { id: 'renamed', names: { en: 'Our Rice' } },
          { id: 'tagged', names: { en: 'Brown Rice' } },
        ],
        new Map([
          ['rice', RICE_NOW],
          ['renamed', [stored('b:dietary-fibre', 3.1)]],
          ['tagged', [stored('b:protein', null)]],
        ]),
        templateItems,
        LIMITS,
      ),
    ).toEqual([])
  })
})

describe('itemsThatCanGetNutrients', () => {
  it('lists only items with no rows whose template item has nutrients', () => {
    const items = [
      { id: 'rice', names: { en: 'Brown Rice' } },
      { id: 'rice-2', names: { tw: '糙米' } },
      { id: 'has', names: { en: 'Brown Rice' } },
      { id: 'soap', names: { en: 'Hand Soap' } },
    ]
    const listed = itemsThatCanGetNutrients(
      items,
      new Map([['has', RICE_NOW]]),
      templateItems,
      LIMITS,
    )
    expect(listed.map(({ item }) => item.id)).toEqual(['rice', 'rice-2'])
    expect(listed[0]?.rows).toEqual(templateNutrientRows(RICE, LIMITS))
  })
})
