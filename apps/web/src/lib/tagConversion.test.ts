import { describe, expect, it } from 'vitest'
import { nutrientViewsOf } from '@/lib/referenceView'
import {
  BUILT_IN_REFERENCE,
  effectiveReference,
  type Tag,
  TagColor,
  type TagType,
} from '@/types'
import {
  conversionMatchKey,
  conversionPreview,
  conversionRows,
  countMatchingTags,
  defaultConversionDrafts,
  findCompositionTypeId,
  nutrientMatchIndex,
} from './tagConversion'

const NUTRIENTS = nutrientViewsOf(
  effectiveReference(BUILT_IN_REFERENCE, [], {
    nutrients: [
      {
        id: 'own-1',
        names: { en: 'Refined carbs' },
        description: null,
        parentKey: null,
        parentId: null,
        limits: {},
        links: [],
      },
    ],
    effects: [],
    nutrientEffects: [],
  }),
)
const INDEX = nutrientMatchIndex(NUTRIENTS)

const type = (id: string, name: string, tw?: string): TagType => ({
  id,
  name,
  names: tw ? { en: name, tw } : { en: name },
  color: TagColor.blue,
})
const tag = (id: string, name: string, typeId = 'comp'): Tag => ({
  id,
  name,
  names: { en: name },
  typeId,
})

const TAGS = [
  tag('t-e', 'Tocopherols (Vitamin E)'),
  tag('t-poly', 'polyphenols & Flavonoids'),
  tag('t-amines', '‼️biogenic amines'),
  tag('t-judge', 'Whole-Food Plant Carbohydrates'),
  tag('t-other', 'Vitamin E', 'other-type'),
]

describe('conversionMatchKey', () => {
  it('drops a leading mark, folds spaces and lower-cases', () => {
    expect(conversionMatchKey('‼️Biogenic   Amines ')).toBe('biogenic amines')
    expect(conversionMatchKey('維生素E')).toBe('維生素e')
  })
})

describe('findCompositionTypeId', () => {
  it('finds the type named composition or 成分', () => {
    expect(
      findCompositionTypeId([
        type('a', 'Category'),
        type('comp', 'Composition'),
      ]),
    ).toBe('comp')
    expect(findCompositionTypeId([type('tw', '營養', '成分')])).toBe('tw')
  })

  it('finds nothing when no type matches', () => {
    expect(findCompositionTypeId([type('a', 'Category')])).toBeUndefined()
  })
})

describe('defaultConversionDrafts', () => {
  it('converts a tag that matches an alias or a name, and keeps the rest', () => {
    const drafts = defaultConversionDrafts(TAGS, 'comp', INDEX)
    expect(drafts.map((d) => [d.tagId, d.action, d.nutrientRef])).toEqual([
      ['t-e', 'convert', 'b:vitamin-e'],
      ['t-poly', 'convert', 'b:polyphenols'],
      ['t-amines', 'convert', 'b:biogenic-amines'],
      ['t-judge', 'keep', null],
    ])
    expect(drafts.every((d) => !d.keepName)).toBe(true)
    expect(countMatchingTags(TAGS, 'comp', INDEX)).toBe(3)
  })

  it('matches an own nutrient by its name', () => {
    const drafts = defaultConversionDrafts(
      [tag('t-refined', '‼️Refined Carbs')],
      'comp',
      INDEX,
    )
    expect(drafts[0]?.nutrientRef).toBe('h:own-1')
  })
})

describe('conversionRows', () => {
  it('sends only the work, with the names only where "Keep my name" is on', () => {
    // The tag has only an EN name: the built-in TW name fills the gap
    // (owner answer on PR #706)
    const rows = conversionRows(
      [
        {
          tagId: 't-e',
          action: 'convert',
          nutrientRef: 'b:vitamin-e',
          keepName: true,
        },
        {
          tagId: 't-poly',
          action: 'convert',
          nutrientRef: 'b:polyphenols',
          keepName: false,
        },
        {
          tagId: 't-amines',
          action: 'own',
          nutrientRef: null,
          keepName: false,
        },
        {
          tagId: 't-judge',
          action: 'keep',
          nutrientRef: null,
          keepName: false,
        },
      ],
      TAGS,
      NUTRIENTS,
    )
    expect(rows).toEqual([
      {
        tagId: 't-e',
        action: 'convert',
        nutrientRef: 'b:vitamin-e',
        names: { en: 'Tocopherols (Vitamin E)', tw: '維生素E' },
      },
      { tagId: 't-poly', action: 'convert', nutrientRef: 'b:polyphenols' },
      { tagId: 't-amines', action: 'own', names: { en: '‼️biogenic amines' } },
    ])
  })

  it('ignores "Keep my name" for an own nutrient', () => {
    expect(
      conversionRows(
        [
          {
            tagId: 't-e',
            action: 'convert',
            nutrientRef: 'h:own-1',
            keepName: true,
          },
        ],
        TAGS,
        NUTRIENTS,
      ),
    ).toEqual([{ tagId: 't-e', action: 'convert', nutrientRef: 'h:own-1' }])
  })

  it('keeps every name the tag has, and fills only the missing languages', () => {
    const tagged: Tag = {
      id: 't-both',
      name: 'Tocopherols',
      names: { en: 'Tocopherols', tw: '生育醇' },
      typeId: 'comp',
    }
    const twOnly: Tag = {
      id: 't-tw',
      name: '維他命C',
      names: { tw: '維他命C' },
      typeId: 'comp',
    }
    expect(
      conversionRows(
        [
          {
            tagId: 't-both',
            action: 'convert',
            nutrientRef: 'b:vitamin-e',
            keepName: true,
          },
          {
            tagId: 't-tw',
            action: 'convert',
            nutrientRef: 'b:vitamin-c',
            keepName: true,
          },
        ],
        [tagged, twOnly],
        NUTRIENTS,
      ).map((row) => row.names),
    ).toEqual([
      { en: 'Tocopherols', tw: '生育醇' },
      { en: 'Vitamin C', tw: '維他命C' },
    ])
  })
})

describe('conversionPreview', () => {
  it('shows the names and parent each tag gets, and marks a merge', () => {
    const preview = conversionPreview(
      [
        {
          tagId: 't-e',
          action: 'convert',
          nutrientRef: 'b:vitamin-e',
          keepName: true,
        },
        {
          tagId: 't-poly',
          action: 'convert',
          nutrientRef: 'b:omega-3',
          keepName: false,
        },
        {
          tagId: 't-amines',
          action: 'convert',
          nutrientRef: 'b:omega-3',
          keepName: false,
        },
        {
          tagId: 't-judge',
          action: 'keep',
          nutrientRef: null,
          keepName: false,
        },
      ],
      TAGS,
      new Map([['t-e', 2]]),
      NUTRIENTS,
    )
    expect(preview[0]).toMatchObject({
      action: 'convert',
      itemCount: 2,
      shownNames: { en: 'Tocopherols (Vitamin E)', tw: '維生素E' },
    })
    expect(preview[1]?.action).toBe('merge')
    expect(preview[1]?.shownNames?.en).toBe('Omega-3 fatty acids')
    expect(preview[1]?.parentRef).toBe('b:fatty-acids')
    expect(preview[3]).toMatchObject({
      action: 'keep',
      shownNames: null,
      itemCount: 0,
    })
  })
})
