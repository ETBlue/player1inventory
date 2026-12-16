import { describe, expect, it } from 'vitest'
import { referenceViews } from '@/test/referenceFixtures'
import {
  acceptAllSuggested,
  allNutrientSuggestionsOf,
  decisionKey,
  type NutrientSuggestionGroup,
  openNutrientSuggestions,
  rowOfDecision,
  rowsOfDecisions,
} from './nutrientSuggestions'

const { nutrients } = referenceViews()

const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'

// Like the template's brown rice: 3.6 g fibre per 100 g (TW "contains" is
// 3 g, "high in" 6 g)
const BROWN_RICE = {
  nutrients: {
    'dietary-fibre': {
      amount: 3.6,
      unit: 'g' as const,
      basis: '100g' as const,
      source: FDC,
    },
    'not-a-nutrient': {
      amount: 1,
      unit: 'g' as const,
      basis: '100g' as const,
      source: FDC,
    },
  },
}

describe('nutrient suggestions', () => {
  it('suggests the level the limits give, and skips a key the reference does not list', () => {
    const suggestions = allNutrientSuggestionsOf(BROWN_RICE, nutrients)
    expect(suggestions).toEqual([
      {
        nutrientRef: 'b:dietary-fibre',
        amount: 3.6,
        unit: 'g',
        basis: '100g',
        inCategory: false,
        source: FDC,
        suggested: 'contains',
      },
    ])
  })

  it('suggests "high in" when the amount reaches that limit', () => {
    const [suggestion] = allNutrientSuggestionsOf(
      {
        nutrients: {
          'dietary-fibre': { amount: 7, unit: 'g', basis: '100g', source: FDC },
        },
      },
      nutrients,
    )
    expect(suggestion?.suggested).toBe('high')
  })

  it('a template item with no nutrients has no suggestion', () => {
    expect(allNutrientSuggestionsOf({}, nutrients)).toEqual([])
    expect(allNutrientSuggestionsOf(undefined, nutrients)).toEqual([])
  })

  it('an accepted nutrient is not suggested again', () => {
    const suggestions = allNutrientSuggestionsOf(BROWN_RICE, nutrients)
    const open = openNutrientSuggestions(suggestions, [
      {
        nutrientRef: 'b:dietary-fibre',
        level: 'contains',
        amount: null,
        unit: null,
        basis: null,
      },
    ])
    expect(open).toEqual([])
  })

  it('a declined suggestion stays hidden while the template amount is the same', () => {
    const suggestions = allNutrientSuggestionsOf(BROWN_RICE, nutrients)
    const declined = { ...rowOfDecision(suggestions[0] as never, 'decline') }
    const open = openNutrientSuggestions(suggestions, [
      {
        nutrientRef: declined.nutrientRef,
        level: 'declined',
        amount: declined.amount ?? null,
        unit: declined.unit ?? null,
        basis: declined.basis ?? null,
      },
    ])
    expect(open).toEqual([])
  })

  it('a declined suggestion comes back when the template amount changes', () => {
    const suggestions = allNutrientSuggestionsOf(BROWN_RICE, nutrients)
    const open = openNutrientSuggestions(suggestions, [
      {
        nutrientRef: 'b:dietary-fibre',
        level: 'declined',
        amount: 2.9,
        unit: 'g',
        basis: '100g',
      },
    ])
    expect(open.map((s) => s.nutrientRef)).toEqual(['b:dietary-fibre'])
  })

  it('accept writes the suggested level with the amount and the source; decline writes "declined"', () => {
    const [suggestion] = allNutrientSuggestionsOf(BROWN_RICE, nutrients)
    if (!suggestion) throw new Error('no suggestion')
    expect(rowOfDecision(suggestion, 'accept')).toEqual({
      nutrientRef: 'b:dietary-fibre',
      level: 'contains',
      amount: 3.6,
      unit: 'g',
      basis: '100g',
      links: [{ url: FDC }],
    })
    expect(rowOfDecision(suggestion, 'decline').level).toBe('declined')
    // Under both limits, Accept is the person's own call: "contains"
    expect(
      rowOfDecision({ ...suggestion, suggested: null }, 'accept').level,
    ).toBe('contains')
  })
})

describe('the template Nutrients step', () => {
  const [fibre] = allNutrientSuggestionsOf(BROWN_RICE, nutrients)
  if (!fibre) throw new Error('no suggestion')
  const under = { ...fibre, nutrientRef: 'b:protein', suggested: null }
  const groups: NutrientSuggestionGroup[] = [
    { key: 'new:brown-rice', label: 'Brown Rice', suggestions: [fibre, under] },
    { key: 'item:oats', label: 'Oats', suggestions: [fibre] },
  ]

  it('"Accept all suggested" accepts the rows with a level, keeps a decline, and leaves a row under the limits open', () => {
    const declined = new Map([
      [decisionKey('item:oats', 'b:dietary-fibre'), 'decline' as const],
    ])
    const next = acceptAllSuggested(groups, declined)
    expect(Object.fromEntries(next)).toEqual({
      'new:brown-rice|b:dietary-fibre': 'accept',
      'item:oats|b:dietary-fibre': 'decline',
    })
  })

  it('writes one row per decided suggestion, for the item of its group, and nothing for an open one', () => {
    const decisions = new Map([
      [decisionKey('new:brown-rice', 'b:dietary-fibre'), 'accept' as const],
      [decisionKey('item:oats', 'b:dietary-fibre'), 'decline' as const],
    ])
    const rows = rowsOfDecisions(groups, decisions, (key) =>
      key === 'new:brown-rice'
        ? 'rice-id'
        : key === 'item:oats'
          ? 'oats-id'
          : undefined,
    )
    expect(rows.map((r) => [r.itemId, r.nutrientRef, r.level])).toEqual([
      ['rice-id', 'b:dietary-fibre', 'contains'],
      ['oats-id', 'b:dietary-fibre', 'declined'],
    ])
    // A group whose item is not known writes nothing
    expect(rowsOfDecisions(groups, decisions, () => undefined)).toEqual([])
  })
})
