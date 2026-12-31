import { describe, expect, it } from 'vitest'
import type {
  MissingNameTemplate,
  NameSuggestionView,
} from '@/lib/missingNames'
import { proposalsOfLine, rowNameProposals } from '@/lib/nameProposals'

// A small template: one item and one vendor, with both names
const TEMPLATE = {
  templateItems: [{ names: { en: 'Milk', tw: '牛奶' } }],
  templateTags: [],
  templateTagTypes: [],
  templateVendors: [{ names: { en: 'IKEA', tw: 'IKEA' } }],
} as unknown as MissingNameTemplate

function suggestion(
  over: Partial<NameSuggestionView> & Pick<NameSuggestionView, 'targetId'>,
): NameSuggestionView {
  return {
    id: 's1',
    kind: 'item',
    field: 'names',
    lang: 'tw',
    text: '鮮奶',
    by: 'Bea',
    createdAt: '2026-12-13T00:00:00.000Z',
    rejectedAt: null,
    ...over,
  }
}

describe('rowNameProposals', () => {
  it('gives the AI suggestion first, then the template proposal', () => {
    const out = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk' } },
      [suggestion({ targetId: 'i1' })],
      TEMPLATE,
    )
    expect(out.names).toEqual({
      tw: [
        {
          source: 'ai',
          text: '鮮奶',
          by: 'Bea',
          suggestionId: 's1',
          suggestionKey: 's1:鮮奶',
        },
        { source: 'template', text: '牛奶' },
      ],
    })
  })

  it('a filled language gets no proposal', () => {
    // Given an item with both names, and a pending suggestion that was sent
    // before the TW name was filled
    const out = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk', tw: '牛奶' } },
      [suggestion({ targetId: 'i1' })],
      TEMPLATE,
    )
    expect(out.names).toEqual({})
  })

  it('names both sources on one proposal when the texts are the same', () => {
    const out = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk' } },
      [suggestion({ targetId: 'i1', text: ' 牛奶 ' })],
      TEMPLATE,
    )
    expect(out.names.tw).toEqual([
      {
        source: 'both',
        text: ' 牛奶 ',
        by: 'Bea',
        suggestionId: 's1',
        suggestionKey: 's1: 牛奶 ',
      },
    ])
  })

  it('leaves out a suggestion for another row', () => {
    const out = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk' } },
      [suggestion({ targetId: 'other' })],
      TEMPLATE,
    )
    expect(out.names.tw).toEqual([{ source: 'template', text: '牛奶' }])
  })

  it('local mode: the template proposal only', () => {
    const out = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk' } },
      [],
      TEMPLATE,
    )
    expect(out.names.tw).toEqual([{ source: 'template', text: '牛奶' }])
  })

  it('leaves out a rejected template proposal (plan PR M2b), and keeps the AI one', () => {
    const rejected = {
      id: 'npr',
      kind: 'item',
      targetId: 'i1',
      field: 'names' as const,
      lang: 'tw',
      text: '牛奶',
      by: null,
      rejectedAt: '2026-12-13T00:00:00.000Z',
    }
    const out = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk' } },
      [suggestion({ targetId: 'i1' })],
      TEMPLATE,
      [rejected],
    )
    expect(out.names.tw?.map((p) => p.source)).toEqual(['ai'])
    // Local mode, no AI: nothing is left for that language
    const local = rowNameProposals(
      'item',
      { id: 'i1', names: { en: 'Milk' } },
      [],
      TEMPLATE,
      [rejected],
    )
    expect(local.names.tw).toBeUndefined()
  })

  it('a unit field gets its own proposals', () => {
    const out = rowNameProposals(
      'item',
      {
        id: 'i1',
        names: { en: 'Milk', tw: '牛奶' },
        packageUnitNames: { en: 'bottle' },
      },
      [
        suggestion({
          id: 's2',
          targetId: 'i1',
          field: 'packageUnitNames',
          text: '罐',
        }),
      ],
      TEMPLATE,
    )
    expect(out.names).toEqual({})
    // The AI text, then the unit table's proposal (bottle is 瓶)
    expect(out.packageUnitNames.tw).toEqual([
      {
        source: 'ai',
        text: '罐',
        by: 'Bea',
        suggestionId: 's2',
        suggestionKey: 's2:罐',
      },
      { source: 'template', text: '瓶' },
    ])
  })

  it('a recipe or shelf gets the AI suggestion only', () => {
    const out = rowNameProposals(
      'recipe',
      { id: 'r1', names: { tw: '咖哩' } },
      [
        suggestion({
          kind: 'recipe',
          targetId: 'r1',
          lang: 'en',
          text: 'Curry',
        }),
      ],
      TEMPLATE,
    )
    expect(out.names.en).toEqual([
      {
        source: 'ai',
        text: 'Curry',
        by: 'Bea',
        suggestionId: 's1',
        suggestionKey: 's1:Curry',
      },
    ])
  })

  it('the system shelf gets nothing', () => {
    const out = rowNameProposals(
      'shelf',
      { id: 'sys', type: 'system', names: { en: 'Unsorted' } },
      [suggestion({ kind: 'shelf', targetId: 'sys' })],
    )
    expect(out.names).toEqual({})
  })
})

describe('proposalsOfLine', () => {
  // 罐 is the TW name of two units since 2026-12-31: can and jar
  it('gives one template proposal per text of a unit with two', () => {
    expect(
      proposalsOfLine({
        key: 'k',
        kind: 'unit',
        rowId: 'i',
        field: 'packageUnitNames',
        names: { tw: '罐' },
        existing: '罐',
        missing: 'en',
        proposal: 'can',
        moreProposals: ['jar'],
        source: 'template',
      }),
    ).toEqual([
      { source: 'template', text: 'can' },
      { source: 'template', text: 'jar' },
    ])
  })

  it('gives nothing for a line with no proposal', () => {
    expect(
      proposalsOfLine({
        key: 'k',
        kind: 'shelf',
        rowId: 's',
        field: 'names',
        names: { en: 'Top' },
        existing: 'Top',
        missing: 'tw',
      }),
    ).toEqual([])
  })
})
