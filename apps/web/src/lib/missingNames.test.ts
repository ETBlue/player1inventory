import { describe, expect, it } from 'vitest'
import * as template from '@/data/template'
import {
  catalogKindOfLine,
  type MissingNameCatalog,
  missingNameKey,
  missingNames,
  type NameProposalRejectionView,
  type NameSuggestionView,
  rejectedProposals,
  rejectedSuggestions,
  templateProposals,
  withoutRejectedProposals,
  withSuggestions,
} from './missingNames'

// The "Missing names" list (catalog templates design 8; plan PR T3, task
// T3.1). Every test builds its own small catalog, so a test fails on the
// rule it names and not on the size of the template.

const EMPTY: MissingNameCatalog = {
  items: [],
  tags: [],
  tagTypes: [],
  vendors: [],
  recipes: [],
  shelves: [],
}

function catalog(rows: Partial<MissingNameCatalog>): MissingNameCatalog {
  return { ...EMPTY, ...rows }
}

describe('missingNames', () => {
  it('lists a row with only an EN name, and a row with only a TW name', () => {
    // Given one item with only EN, one with only TW, and one with both
    const rows = catalog({
      items: [
        { id: 'a', names: { en: 'Milk' } },
        { id: 'b', names: { tw: '豆漿' } },
        { id: 'c', names: { en: 'Eggs', tw: '雞蛋' } },
      ],
    })

    // When the list is built with no template
    const list = missingNames(rows)

    // Then both directions are listed, and the full row is not
    expect(
      list.map((line) => [line.rowId, line.missing, line.existing]),
    ).toEqual([
      ['a', 'tw', 'Milk'],
      ['b', 'en', '豆漿'],
    ])
    expect(list.every((line) => line.proposal === undefined)).toBe(true)
  })

  it('proposes the other name of the matching template row', () => {
    // Given Milk (EN only) and 豆漿 (TW only), both template items
    const rows = catalog({
      items: [
        { id: 'a', names: { en: 'milk' } },
        { id: 'b', names: { tw: '豆漿' } },
      ],
    })

    const list = missingNames(rows, template)

    // Then each gets the other language of its template row
    expect(list.map((line) => [line.rowId, line.proposal])).toEqual([
      ['a', '牛奶'],
      ['b', 'Soy Milk'],
    ])
    expect(list.every((line) => line.source === 'template')).toBe(true)
  })

  it('matches by the template match key: a leading emoji and case do not count', () => {
    const rows = catalog({
      tagTypes: [{ id: 't', names: { en: '‼️ STORE TYPE ' } }],
      tags: [],
    })
    const someType = template.templateTagTypes[0]
    if (!someType) throw new Error('the template has no tag type')
    const withKnown = catalog({
      tagTypes: [
        { id: 't', names: { en: `⭐ ${someType.names.en.toUpperCase()}` } },
      ],
    })

    expect(missingNames(rows, template)[0]?.proposal).toBeUndefined()
    expect(missingNames(withKnown, template)[0]?.proposal).toBe(
      someType.names.tw,
    )
  })

  it('never proposes for a language that is already set', () => {
    // Given Milk with both names, though its TW name is not the template one
    const rows = catalog({
      items: [{ id: 'a', names: { en: 'Milk', tw: '鮮奶' } }],
    })

    // Then nothing is listed: the TW name is set
    expect(missingNames(rows, template)).toEqual([])
  })

  it('drops a proposal that copies the existing name, except for vendors', () => {
    // Given the template knows "IKEA宜家家居" as a store
    const ikea = template.templateVendors.find((v) => v.key === 'ikea')
    if (!ikea) throw new Error('no IKEA in the template')
    // An item whose EN name equals its proposed TW name, from a fake template
    const fakeTemplate = {
      ...template,
      templateItems: [
        {
          ...template.templateItems[0],
          names: { en: 'Cola', tw: 'cola' },
        },
      ] as typeof template.templateItems,
      templateVendors: [
        { ...ikea, names: { en: 'IKEA', tw: 'IKEA' } },
      ] as typeof template.templateVendors,
    }
    const rows = catalog({
      items: [{ id: 'i', names: { en: 'Cola' } }],
      vendors: [{ id: 'v', names: { en: 'IKEA' } }],
    })

    const list = missingNames(rows, fakeTemplate)

    // Then the item keeps the line but has no proposal; the vendor keeps it
    expect(list.find((line) => line.kind === 'item')?.proposal).toBeUndefined()
    expect(list.find((line) => line.kind === 'vendor')?.proposal).toBe('IKEA')
  })

  it('proposes no name when two template rows match with different names', () => {
    const base = template.templateItems[0]
    if (!base) throw new Error('no template item')
    const fakeTemplate = {
      ...template,
      templateItems: [
        { ...base, key: 'one', names: { en: 'Pepper', tw: '胡椒' } },
        { ...base, key: 'two', names: { en: 'Pepper', tw: '甜椒' } },
      ] as typeof template.templateItems,
    }
    const rows = catalog({ items: [{ id: 'a', names: { en: 'pepper' } }] })

    expect(missingNames(rows, fakeTemplate)[0]?.proposal).toBeUndefined()
  })

  it('lists each unit of an item with the unit rule of the one-time fill', () => {
    // Given an item with an EN package unit "bottle" and an EN measurement
    // unit "piece" (14 TW units), and one with a TW package unit 毫升
    const rows = catalog({
      items: [
        {
          id: 'a',
          names: { en: 'Juice', tw: '果汁' },
          packageUnitNames: { en: 'bottle' },
          measurementUnitNames: { en: 'piece' },
        },
        {
          id: 'b',
          names: { en: 'Oil', tw: '油' },
          packageUnitNames: { tw: '毫升' },
          measurementUnitNames: {},
        },
      ],
    })

    const list = missingNames(rows, template)

    // Then "bottle" gets 瓶, "piece" gets no proposal, 毫升 gets "mL", and
    // the empty measurement unit (no unit) is not listed
    expect(
      list.map((line) => [
        line.rowId,
        line.field,
        line.existing,
        line.proposal,
      ]),
    ).toEqual([
      ['a', 'packageUnitNames', 'bottle', '瓶'],
      ['a', 'measurementUnitNames', 'piece', undefined],
      ['b', 'packageUnitNames', '毫升', 'mL'],
    ])
    expect(list.every((line) => line.kind === 'unit')).toBe(true)
    // A unit line names its item, in both languages
    expect(list[0]?.ownerNames).toEqual({ en: 'Juice', tw: '果汁' })
  })

  // The unit table grew on 2026-12-19. The proposals read the live table,
  // not the frozen copy of the one-time fill (`FILL_UNITS`, 44 rows).
  it('proposes names for a unit added to the table after the one-time fill', () => {
    // Given an item with a TW package unit 雙 and an EN measurement unit "cm"
    const rows = catalog({
      items: [
        {
          id: 'a',
          names: { en: 'Socks', tw: '襪子' },
          packageUnitNames: { tw: '雙' },
          measurementUnitNames: { en: 'cm' },
        },
      ],
    })

    const list = missingNames(rows, template)

    // Then 雙 gets "pair" and "cm" gets 公分
    expect(list.map((line) => [line.field, line.proposal])).toEqual([
      ['packageUnitNames', 'pair'],
      ['measurementUnitNames', '公分'],
    ])
  })

  // "jar" is a unit of its own since 2026-12-31 (owner request). 罐 is the
  // TW name of two rows, can and jar, so a TW 罐 gets both EN names and the
  // person picks one. Each EN name proposes 罐.
  it('proposes both "can" and "jar" for the TW unit 罐, and 罐 for each EN name', () => {
    // Given one item with the TW unit 罐, one with "jar" and one with "can"
    const rows = catalog({
      items: [
        {
          id: 'a',
          names: { en: 'Jam', tw: '果醬' },
          packageUnitNames: { tw: '罐' },
          measurementUnitNames: {},
        },
        {
          id: 'b',
          names: { en: 'Pesto', tw: '青醬' },
          packageUnitNames: { en: 'jar' },
          measurementUnitNames: {},
        },
        {
          id: 'c',
          names: { en: 'Tuna', tw: '鮪魚' },
          packageUnitNames: { en: 'Can' },
          measurementUnitNames: {},
        },
      ],
    })

    const list = missingNames(rows, template)

    // Then 罐 gets "can" and "jar", in table order; "jar" and "can" get 罐
    expect(
      list.map((line) => [line.existing, templateProposals(line)]),
    ).toEqual([
      ['罐', ['can', 'jar']],
      ['jar', ['罐']],
      ['Can', ['罐']],
    ])
    expect(list[0]?.source).toBe('template')
  })

  // 把 is the TW name of two rows too (bunch-ba and piece-ba), so it gets the
  // same rule as 罐: both EN names. An EN name of many rows ("piece", 20
  // rows) still proposes no TW name.
  it('proposes both "bunch" and "piece" for the TW unit 把, and nothing for EN "piece"', () => {
    const rows = catalog({
      items: [
        {
          id: 'a',
          names: { en: 'Spinach', tw: '菠菜' },
          packageUnitNames: { tw: '把' },
          measurementUnitNames: { en: 'piece' },
        },
      ],
    })

    const list = missingNames(rows, template)

    expect(
      list.map((line) => [line.existing, templateProposals(line)]),
    ).toEqual([
      ['把', ['bunch', 'piece']],
      ['piece', []],
    ])
  })

  it('reads an old row with only the mirror name', () => {
    const rows = catalog({ vendors: [{ id: 'v', name: 'Costco' }] })

    const list = missingNames(rows, template)

    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      kind: 'vendor',
      existing: 'Costco',
      missing: 'tw',
      proposal: '好市多',
    })
  })

  it('lists every kind, in the page order, and leaves out system shelves', () => {
    const rows = catalog({
      shelves: [
        { id: 's1', names: { en: 'Fridge' }, type: 'selection' },
        { id: 's0', names: { en: 'Unsorted' }, type: 'system' },
      ],
      recipes: [{ id: 'r', names: { tw: '咖哩' } }],
      vendors: [{ id: 'v', names: { en: 'Corner shop' } }],
      tags: [{ id: 'g', names: { en: 'Snacks' } }],
      tagTypes: [{ id: 'y', names: { tw: '類別' } }],
      items: [
        { id: 'i', names: { en: 'Tofu' }, packageUnitNames: { en: 'box' } },
      ],
    })

    expect(missingNames(rows).map((line) => line.key)).toEqual([
      missingNameKey('item', 'i', 'names'),
      missingNameKey('unit', 'i', 'packageUnitNames'),
      missingNameKey('tag', 'g', 'names'),
      missingNameKey('tagType', 'y', 'names'),
      missingNameKey('vendor', 'v', 'names'),
      missingNameKey('recipe', 'r', 'names'),
      missingNameKey('shelf', 's1', 'names'),
    ])
  })

  it('lists nothing for a row with no name at all', () => {
    const rows = catalog({ items: [{ id: 'a', names: {}, name: '' }] })
    expect(missingNames(rows)).toEqual([])
  })
})

// Phase 2 (design 9.6, plan PR M2): stored AI suggestions on the lines.
function suggestion(over: Partial<NameSuggestionView>): NameSuggestionView {
  return {
    id: 's1',
    kind: 'item',
    targetId: 'milk',
    field: 'names',
    lang: 'tw',
    text: '鮮奶',
    by: 'Bea',
    createdAt: '2026-12-12T00:00:00.000Z',
    rejectedAt: null,
    ...over,
  }
}

describe('withSuggestions', () => {
  // Milk misses TW (its name); Juice misses TW in its package unit only
  const rows = catalog({
    items: [
      { id: 'milk', names: { en: 'Milk' } },
      {
        id: 'juice',
        names: { en: 'Juice', tw: '果汁' },
        packageUnitNames: { en: 'bottle' },
      },
    ],
  })

  it('puts a pending suggestion on the line of its row, field and language', () => {
    // Given a template proposal for Milk and an AI suggestion for it
    const lines = missingNames(rows, template)
    const list = withSuggestions(lines, [suggestion({})])

    // Then Milk's line holds both, and Juice's unit line holds neither
    const milk = list.find((line) => line.rowId === 'milk')
    expect(milk?.suggestion).toEqual({ id: 's1', text: '鮮奶', by: 'Bea' })
    expect(milk?.proposal).toBe('牛奶')
    const unit = list.find((line) => line.kind === 'unit')
    expect(unit?.suggestion).toBeUndefined()
  })

  it('puts an item unit suggestion on the unit line, never on the item line', () => {
    const list = withSuggestions(missingNames(rows), [
      suggestion({
        id: 's2',
        targetId: 'juice',
        field: 'packageUnitNames',
        text: '瓶',
      }),
    ])

    const unit = list.find((line) => line.kind === 'unit')
    expect(unit?.suggestion?.id).toBe('s2')
    expect(list.filter((line) => line.suggestion !== undefined)).toHaveLength(1)
  })

  it('leaves out a suggestion for the other language, or for a nutrient', () => {
    const list = withSuggestions(missingNames(rows), [
      // Milk's EN is filled: no line misses it
      suggestion({ id: 'en', lang: 'en', text: 'Whole milk' }),
      suggestion({ id: 'n', kind: 'nutrient', targetId: 'milk' }),
    ])
    expect(list.some((line) => line.suggestion !== undefined)).toBe(false)
  })
})

describe('rejectedSuggestions', () => {
  it('pairs a rejected suggestion with its line, and drops one whose language is filled', () => {
    // Given Milk misses TW, Eggs has both names
    const lines = missingNames(
      catalog({
        items: [
          { id: 'milk', names: { en: 'Milk' } },
          { id: 'eggs', names: { en: 'Eggs', tw: '雞蛋' } },
        ],
      }),
    )
    const rejected = [
      suggestion({ id: 'r1', rejectedAt: '2026-12-12T10:00:00.000Z' }),
      suggestion({ id: 'r2', targetId: 'eggs' }),
    ]

    // Then only Milk's suggestion is listed, with Milk's line
    const list = rejectedSuggestions(lines, rejected)
    expect(list.map((row) => row.suggestion.id)).toEqual(['r1'])
    expect(list[0]?.line.existing).toBe('Milk')
  })
})

function rejection(
  over: Partial<NameProposalRejectionView>,
): NameProposalRejectionView {
  return {
    id: 'npr',
    kind: 'item',
    targetId: 'milk',
    field: 'names',
    lang: 'tw',
    text: '牛奶',
    by: null,
    rejectedAt: '2026-12-13T10:00:00.000Z',
    ...over,
  }
}

describe('withoutRejectedProposals (plan PR M2b)', () => {
  const templateRows = {
    templateItems: template.templateItems,
    templateTags: [],
    templateTagTypes: [],
    templateVendors: [],
  }
  const lines = () =>
    missingNames(
      catalog({
        items: [
          { id: 'milk', names: { en: 'Milk' } },
          { id: 'eggs', names: { en: 'Eggs' } },
        ],
      }),
      templateRows,
    )

  it('hides a rejected template proposal of the same row, field and language', () => {
    // Given both items have a template proposal
    const before = lines()
    expect(before.map((line) => line.proposal)).toEqual(['牛奶', '雞蛋'])

    // When Milk's 牛奶 is rejected (stored trimmed, matched trimmed)
    const after = withoutRejectedProposals(before, [
      rejection({ text: ' 牛奶 ' }),
    ])

    // Then only Milk loses its proposal and its source
    expect(after.map((line) => line.proposal)).toEqual([undefined, '雞蛋'])
    expect(after[0]?.source).toBeUndefined()
    expect(after[1]?.source).toBe('template')
  })

  it('keeps the proposal when the rejection is for another text, row, field or language', () => {
    const after = withoutRejectedProposals(lines(), [
      rejection({ text: '鮮奶' }),
      rejection({ targetId: 'other' }),
      rejection({ field: 'packageUnitNames' }),
      rejection({ lang: 'en' }),
      rejection({ kind: 'tag' }),
    ])
    expect(after.map((line) => line.proposal)).toEqual(['牛奶', '雞蛋'])
  })

  it('hides only the rejected one of two template proposals (罐: can, jar)', () => {
    // Given an item with the TW unit 罐: proposals "can" and "jar"
    const before = missingNames(
      catalog({
        items: [
          {
            id: 'jam',
            names: { en: 'Jam', tw: '果醬' },
            packageUnitNames: { tw: '罐' },
          },
        ],
      }),
      templateRows,
    )
    expect(before.map(templateProposals)).toEqual([['can', 'jar']])
    const unit = {
      targetId: 'jam',
      field: 'packageUnitNames' as const,
      lang: 'en',
    }

    // When "can" is rejected, "jar" stays
    const one = withoutRejectedProposals(before, [
      rejection({ ...unit, text: 'can' }),
    ])
    expect(one.map(templateProposals)).toEqual([['jar']])
    expect(one[0]?.source).toBe('template')

    // When both are rejected, the line has no proposal and no source
    const both = withoutRejectedProposals(before, [
      rejection({ ...unit, text: 'can' }),
      rejection({ ...unit, text: 'jar' }),
    ])
    expect(both.map(templateProposals)).toEqual([[]])
    expect(both[0]?.source).toBeUndefined()
  })

  it('keeps the AI suggestion of a line whose template proposal is rejected', () => {
    const after = withSuggestions(
      withoutRejectedProposals(lines(), [rejection({})]),
      [suggestion({ id: 's1', text: '鮮奶' })],
    )
    expect(after[0]?.proposal).toBeUndefined()
    expect(after[0]?.suggestion?.text).toBe('鮮奶')
  })
})

describe('rejectedProposals', () => {
  it('pairs a rejection with its line, and drops one whose language is filled', () => {
    const lines = missingNames(
      catalog({
        items: [
          { id: 'milk', names: { en: 'Milk' } },
          { id: 'eggs', names: { en: 'Eggs', tw: '雞蛋' } },
        ],
      }),
    )
    const list = rejectedProposals(lines, [
      rejection({ id: 'a' }),
      rejection({ id: 'b', targetId: 'eggs', text: '雞蛋' }),
    ])
    expect(list.map((row) => row.rejection.id)).toEqual(['a'])
    expect(list[0]?.line.existing).toBe('Milk')
  })
})

describe('catalogKindOfLine', () => {
  it('sends a unit as a field of its item', () => {
    expect(catalogKindOfLine({ kind: 'unit' })).toBe('item')
    expect(catalogKindOfLine({ kind: 'vendor' })).toBe('vendor')
  })
})
