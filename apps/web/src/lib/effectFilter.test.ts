import { describe, expect, it } from 'vitest'
import type {
  ItemEffectLinkView,
  ItemEffectMatchView,
  ItemsByEffectView,
} from '@/lib/referenceView'
import type { EvidenceLevel } from '@/types'
import {
  effectBadgesOf,
  effectChoicesOf,
  effectPicksParam,
  levelCountsOf,
  nameInSentence,
  nutrientSidesOf,
  parseEffectPicks,
  parseMinEvidence,
  parseStrongest,
  splitByEffect,
} from './effectFilter'

function link(
  nutrientRef: string,
  direction: 'lowers' | 'raises',
  evidence: EvidenceLevel,
  origin: 'builtIn' | 'household' | 'own' = 'builtIn',
): ItemEffectLinkView {
  return {
    linkRef: `${nutrientRef}>inflammation`,
    origin,
    nutrientRef,
    effectRef: 'b:inflammation',
    direction,
    evidence,
    viaRefs: [nutrientRef],
  }
}

function match(
  itemId: string,
  strongestEvidence: EvidenceLevel,
  lowers: ItemEffectLinkView[],
  raises: ItemEffectLinkView[] = [],
): ItemEffectMatchView {
  return {
    itemId,
    strongestEvidence,
    matches: [
      { effectRef: 'b:inflammation', direction: 'lowers', lowers, raises },
    ],
  }
}

const VIEW: ItemsByEffectView = {
  main: [
    match('salmon', 'review', [link('b:epa-dha', 'lowers', 'review')]),
    match('tea', 'mixed', [link('b:catechins', 'lowers', 'mixed')]),
  ],
  bothWays: [
    match(
      'cheese',
      'review',
      [link('b:carotenoids', 'lowers', 'review')],
      [link('b:histamine', 'raises', 'household', 'own')],
    ),
  ],
  mainCounts: { authorised: 0, review: 1, mixed: 1, household: 0 },
  hiddenCount: 1,
}

describe('the URL params of the Effects axis', () => {
  it('reads picks with the direction after the last colon', () => {
    expect(
      parseEffectPicks(
        'b:inflammation:lowers,h:ck1:raises,b:inflammation:lowers',
      ),
    ).toEqual([
      { effectRef: 'b:inflammation', direction: 'lowers' },
      { effectRef: 'h:ck1', direction: 'raises' },
    ])
  })

  it('drops a broken pick', () => {
    expect(
      parseEffectPicks('inflammation:lowers,b:sleep:up,b:sleep,,:lowers'),
    ).toEqual([])
    expect(parseEffectPicks(null)).toEqual([])
  })

  it('writes what it reads', () => {
    const picks = parseEffectPicks('b:sleep:raises,h:x:lowers')
    expect(parseEffectPicks(effectPicksParam(picks))).toEqual(picks)
  })

  it('reads only the two stricter evidence choices', () => {
    expect(parseMinEvidence('review')).toBe('review')
    expect(parseMinEvidence('authorised')).toBe('authorised')
    expect(parseMinEvidence('mixed')).toBeUndefined()
    expect(parseMinEvidence(null)).toBeUndefined()
    expect(parseStrongest('household')).toBe('household')
    expect(parseStrongest('strong')).toBeUndefined()
  })
})

describe('splitByEffect', () => {
  const items = [
    { id: 'rice' },
    { id: 'cheese' },
    { id: 'tea' },
    { id: 'salmon' },
  ]

  it('keeps the list order, puts "both ways" items apart, and hides the rest', () => {
    // Given the answer of the server and a list the other axes filtered
    // When the list is split
    const { main, bothWays } = splitByEffect(items, VIEW)
    // Then the main list keeps the page order, the cheese is apart, and the
    // rice (no link to the effect) is not shown
    expect(main.map((i) => i.id)).toEqual(['tea', 'salmon'])
    expect(bothWays.map((i) => i.id)).toEqual(['cheese'])
  })

  it('never shows an item the other axes removed', () => {
    const { main, bothWays } = splitByEffect([{ id: 'tea' }], VIEW)
    expect(main.map((i) => i.id)).toEqual(['tea'])
    expect(bothWays).toEqual([])
  })

  it('narrows only the main list to one strongest level', () => {
    const { main, bothWays } = splitByEffect(items, VIEW, 'review')
    expect(main.map((i) => i.id)).toEqual(['salmon'])
    expect(bothWays.map((i) => i.id)).toEqual(['cheese'])
  })
})

describe('levelCountsOf', () => {
  it('counts the shown main list per strongest level', () => {
    expect(levelCountsOf([{ id: 'salmon' }, { id: 'cheese' }], VIEW)).toEqual({
      authorised: 0,
      review: 1,
      mixed: 0,
      household: 0,
    })
  })

  it('counts each item at its strongest level, not its weakest', () => {
    // Given an item with a review link and a mixed link
    const view: ItemsByEffectView = {
      ...VIEW,
      main: [
        match('oil', 'review', [
          link('b:olive-oil-polyphenols', 'lowers', 'mixed'),
          link('b:epa-dha', 'lowers', 'review'),
        ]),
      ],
    }
    // Then it counts once, under "systematic review"
    expect(levelCountsOf([{ id: 'oil' }], view).review).toBe(1)
    expect(levelCountsOf([{ id: 'oil' }], view).mixed).toBe(0)
  })
})

describe('the badges of a card', () => {
  it('gives a main item one badge in the picked direction', () => {
    const [main] = VIEW.main
    expect(main && effectBadgesOf(main, 'main')).toEqual([
      expect.objectContaining({
        direction: 'lowers',
        evidence: 'review',
        against: false,
      }),
    ])
  })

  it('gives a "both ways" item both badges, the picked one first', () => {
    const [both] = VIEW.bothWays
    const badges = both ? effectBadgesOf(both, 'bothWays') : []
    expect(badges.map((b) => [b.direction, b.evidence, b.against])).toEqual([
      ['lowers', 'review', false],
      ['raises', 'household', true],
    ])
    expect(badges[1]?.sides[0]).toMatchObject({
      nutrientRef: 'b:histamine',
      origin: 'own',
    })
  })

  it('lists each nutrient once, strongest first', () => {
    const sides = nutrientSidesOf([
      link('b:vitamin-c', 'lowers', 'mixed'),
      link('b:epa-dha', 'lowers', 'review'),
      { ...link('b:vitamin-c', 'lowers', 'review'), linkRef: 'other' },
    ])
    expect(sides.map((s) => [s.nutrientRef, s.evidence])).toEqual([
      ['b:epa-dha', 'review'],
      ['b:vitamin-c', 'review'],
    ])
  })
})

describe('nameInSentence', () => {
  it('lowers the first letter of an EN name only', () => {
    expect(nameInSentence('Inflammatory markers', 'en')).toBe(
      'inflammatory markers',
    )
    expect(nameInSentence('IL-6 levels', 'en')).toBe('IL-6 levels')
    expect(nameInSentence('發炎指標', 'tw')).toBe('發炎指標')
  })
})

describe('effectChoicesOf', () => {
  it('offers only the effect and direction pairs a shown link reaches', () => {
    // Given a lowering link, a hidden raising link and a retired effect
    const nutrients = [
      {
        effects: [
          {
            effectRef: 'b:sleep',
            direction: 'lowers',
            hidden: false,
            retired: false,
          },
          {
            effectRef: 'b:sleep',
            direction: 'raises',
            hidden: true,
            retired: false,
          },
          {
            effectRef: 'b:bones',
            direction: 'raises',
            hidden: false,
            retired: false,
          },
          {
            effectRef: 'b:old',
            direction: 'raises',
            hidden: false,
            retired: false,
          },
        ],
      },
    ] as unknown as Parameters<typeof effectChoicesOf>[0]
    const effects = [
      { ref: 'b:sleep', retired: null },
      { ref: 'b:bones', retired: null },
      { ref: 'b:old', retired: { since: '2026', reason: {}, links: [] } },
    ] as unknown as Parameters<typeof effectChoicesOf>[1]
    const names: Record<string, string> = {
      'b:sleep': 'Sleep',
      'b:bones': 'Bones',
    }
    // When the menu choices are built
    const choices = effectChoicesOf(
      nutrients,
      effects,
      (e) => names[e.ref] ?? '',
    )
    // Then only "Bones raises" and "Sleep lowers" are offered, by name
    expect(choices).toEqual([
      { effectRef: 'b:bones', direction: 'raises', label: 'Bones' },
      { effectRef: 'b:sleep', direction: 'lowers', label: 'Sleep' },
    ])
  })
})
