import {
  type BuiltInNutrientEffect,
  type BuiltInReference,
  type EffectPick,
  effectGroupsOf,
  effectiveReference,
  effectsOfItem,
  type ItemNutrientInput,
  type ReferenceOverrideInput,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'

// `effectsOfItem` and `effectGroupsOf` in `packages/types/src/effects.ts`
// (catalog templates design 2026-12-10, sections 10.11.1 and 10.11.2). The
// package has no test runner, so its tests run here, from the server.

const URL = 'https://example.org/source'

function nutrientRow(key: string, parentKey?: string) {
  return {
    key,
    rev: 1,
    names: { en: key, tw: key },
    description: { en: key, tw: key },
    ...(parentKey ? { parentKey } : {}),
    standardIds: {},
    limits: {},
    links: [{ url: URL }],
  }
}

function linkRow(
  nutrientKey: string,
  effectKey: string,
  direction: 'lowers' | 'raises',
  evidence: 'authorised' | 'review' | 'mixed',
  retired = false,
): BuiltInNutrientEffect {
  return {
    key: `${nutrientKey}>${effectKey}`,
    rev: 1,
    nutrientKey,
    effectKey,
    direction,
    evidence,
    links: [{ url: URL }],
    description: { en: 'x', tw: 'x' },
    ...(retired
      ? {
          retired: {
            since: '2027-01-01',
            reason: { en: 'withdrawn', tw: '撤回' },
            links: [{ url: URL }],
          },
        }
      : {}),
  }
}

// Omega-3 (group) › EPA; Polyphenols › Catechins; Histamine; Fibre; Iron.
const BUILT_IN: BuiltInReference = {
  nutrients: [
    nutrientRow('omega-3'),
    nutrientRow('epa', 'omega-3'),
    nutrientRow('polyphenols'),
    nutrientRow('catechins', 'polyphenols'),
    nutrientRow('histamine'),
    nutrientRow('fibre'),
    nutrientRow('iron'),
    nutrientRow('vitamin-c'),
  ],
  effects: [
    {
      key: 'inflammation',
      rev: 1,
      names: { en: 'Inflammatory markers', tw: '發炎指標' },
      description: { en: 'x', tw: 'x' },
      links: [{ url: URL }],
    },
    {
      key: 'bowel',
      rev: 1,
      names: { en: 'Bowel regularity', tw: '排便順暢' },
      description: { en: 'x', tw: 'x' },
      links: [{ url: URL }],
    },
  ],
  nutrientEffects: [
    linkRow('omega-3', 'inflammation', 'lowers', 'review'),
    linkRow('catechins', 'inflammation', 'lowers', 'mixed'),
    linkRow('histamine', 'inflammation', 'raises', 'mixed'),
    linkRow('fibre', 'inflammation', 'lowers', 'mixed'),
    linkRow('fibre', 'bowel', 'raises', 'authorised'),
    linkRow('iron', 'inflammation', 'lowers', 'authorised', true),
    linkRow('vitamin-c', 'inflammation', 'lowers', 'mixed'),
  ],
}

const NO_OWN = { nutrients: [], effects: [], nutrientEffects: [] }
const REF = effectiveReference(BUILT_IN, [], NO_OWN)

const has = (...keys: string[]): ItemNutrientInput[] =>
  keys.map((k) => ({ nutrientRef: `b:${k}`, level: 'contains' as const }))

const DOWN: EffectPick = { effectRef: 'b:inflammation', direction: 'lowers' }
const UP: EffectPick = { effectRef: 'b:inflammation', direction: 'raises' }
const BOWEL_UP: EffectPick = { effectRef: 'b:bowel', direction: 'raises' }

function linkRefs(list: { link: { ref: string } }[]) {
  return list.map((c) => c.link.ref)
}

describe('effectsOfItem', () => {
  it('the group rule goes down: an item with EPA gets the links of Omega-3', () => {
    const effects = effectsOfItem(has('epa'), REF)
    expect(linkRefs(effects['b:inflammation']?.lowers ?? [])).toEqual([
      'b:omega-3>inflammation',
    ])
  })

  it('the group rule never goes up: an item with Polyphenols does NOT get the links of Catechins', () => {
    const effects = effectsOfItem(has('polyphenols'), REF)
    expect(effects['b:inflammation']).toBeUndefined()
    // Control: Catechins itself has the link.
    expect(
      linkRefs(effectsOfItem(has('catechins'), REF)['b:inflammation']?.lowers ?? []),
    ).toEqual(['b:catechins>inflammation'])
  })

  it('a declined nutrient never counts', () => {
    const declined: ItemNutrientInput[] = [
      { nutrientRef: 'b:fibre', level: 'declined' },
      { nutrientRef: 'b:histamine', level: 'high' },
    ]
    const effects = effectsOfItem(declined, REF)
    expect(effects['b:bowel']).toBeUndefined()
    expect(linkRefs(effects['b:inflammation']?.raises ?? [])).toEqual([
      'b:histamine>inflammation',
    ])
    expect(effects['b:inflammation']?.lowers).toEqual([])
  })

  it('a link hidden by a household version never counts', () => {
    const overrides: ReferenceOverrideInput[] = [
      {
        kind: 'nutrientEffect',
        key: 'histamine>inflammation',
        data: {},
        hidden: true,
        baseRev: 1,
      },
    ]
    const ref = effectiveReference(BUILT_IN, overrides, NO_OWN)
    expect(effectsOfItem(has('histamine'), ref)['b:inflammation']).toBeUndefined()
  })

  it('a retired link never counts', () => {
    expect(effectsOfItem(has('iron'), REF)['b:inflammation']).toBeUndefined()
  })

  it('counts a link once when two of the item nutrients reach it', () => {
    const effects = effectsOfItem(has('epa', 'omega-3'), REF)
    expect(effects['b:inflammation']?.lowers).toHaveLength(1)
    expect(effects['b:inflammation']?.lowers[0]?.via.sort()).toEqual([
      'b:epa',
      'b:omega-3',
    ])
  })
})

describe('effectGroupsOf', () => {
  const ids = (list: { item: { id: string } }[]) => list.map((e) => e.item.id)

  it('"E ↓": lowers only → main; lowers and raises → "Both ways"; raises only or nothing → hidden', () => {
    const items = [
      { id: 'salmon', nutrients: has('epa') },
      { id: 'cheese', nutrients: has('epa', 'histamine') },
      { id: 'sauce', nutrients: has('histamine') },
      { id: 'water', nutrients: [] },
      { id: 'bran', nutrients: has('polyphenols') },
    ]
    const groups = effectGroupsOf(items, [DOWN], REF)
    expect(ids(groups.main)).toEqual(['salmon'])
    expect(ids(groups.bothWays)).toEqual(['cheese'])
    expect(groups.hiddenCount).toBe(3)
  })

  it('"E ↑": raises only → main; both → "Both ways"; lowers only → hidden', () => {
    const items = [
      { id: 'salmon', nutrients: has('epa') },
      { id: 'cheese', nutrients: has('epa', 'histamine') },
      { id: 'sauce', nutrients: has('histamine') },
    ]
    const groups = effectGroupsOf(items, [UP], REF)
    expect(ids(groups.main)).toEqual(['sauce'])
    expect(ids(groups.bothWays)).toEqual(['cheese'])
    expect(groups.hiddenCount).toBe(1)
  })

  it('a "Both ways" item carries its lowering and its raising links', () => {
    const groups = effectGroupsOf(
      [{ id: 'cheese', nutrients: has('epa', 'histamine') }],
      [DOWN],
      REF,
    )
    const [entry] = groups.bothWays
    expect(linkRefs(entry?.matches[0]?.lowers ?? [])).toEqual([
      'b:omega-3>inflammation',
    ])
    expect(linkRefs(entry?.matches[0]?.raises ?? [])).toEqual([
      'b:histamine>inflammation',
    ])
  })

  it('"E ↓" and "E ↑" together: an item with both directions is in "Both ways" once', () => {
    const groups = effectGroupsOf(
      [{ id: 'cheese', nutrients: has('epa', 'histamine') }],
      [DOWN, UP],
      REF,
    )
    expect(ids(groups.bothWays)).toEqual(['cheese'])
    expect(groups.main).toEqual([])
  })

  it('several effects (OR): an item that is "Both ways" for E and clean for F is in main, once', () => {
    const groups = effectGroupsOf(
      [{ id: 'mix', nutrients: has('fibre', 'histamine') }],
      [DOWN, BOWEL_UP],
      REF,
    )
    expect(ids(groups.main)).toEqual(['mix'])
    expect(groups.bothWays).toEqual([])
  })

  it('an item in the main list of two picks is listed once', () => {
    const groups = effectGroupsOf(
      [{ id: 'oats', nutrients: has('fibre') }],
      [DOWN, BOWEL_UP],
      REF,
    )
    expect(ids(groups.main)).toEqual(['oats'])
  })

  it('minEvidence applies to BOTH directions', () => {
    // EPA lowers with `review`; histamine raises with `mixed`.
    const items = [
      { id: 'cheese', nutrients: has('epa', 'histamine') },
      { id: 'tea', nutrients: has('catechins') },
    ]
    const groups = effectGroupsOf(
      items,
      [{ ...DOWN, minEvidence: 'review' }],
      REF,
    )
    // The `mixed` raising link no longer counts: main, not "Both ways".
    expect(ids(groups.main)).toEqual(['cheese'])
    expect(groups.bothWays).toEqual([])
    // Tea's only lowering link is `mixed`: hidden.
    expect(groups.hiddenCount).toBe(1)
  })

  it('"authorised only" keeps only the item with an authorised link', () => {
    const items = [
      { id: 'oats', nutrients: has('fibre') },
      { id: 'tea', nutrients: has('catechins') },
    ]
    const groups = effectGroupsOf(
      items,
      [{ ...BOWEL_UP, minEvidence: 'authorised' }, { ...DOWN, minEvidence: 'authorised' }],
      REF,
    )
    expect(ids(groups.main)).toEqual(['oats'])
  })

  it('counts the main list per STRONGEST level: an item with a review and a mixed link counts under review', () => {
    const items = [
      { id: 'salmon-tea', nutrients: has('epa', 'catechins') },
      { id: 'tea', nutrients: has('catechins') },
    ]
    const groups = effectGroupsOf(items, [DOWN], REF)
    expect(groups.main.map((e) => [e.item.id, e.strongest])).toEqual([
      ['salmon-tea', 'review'],
      ['tea', 'mixed'],
    ])
    expect(groups.mainCounts).toEqual({
      authorised: 0,
      review: 1,
      mixed: 1,
      household: 0,
    })
  })

  it('counts an own link as "household"', () => {
    const ref = effectiveReference(BUILT_IN, [], {
      ...NO_OWN,
      nutrientEffects: [
        {
          id: 'l1',
          nutrientKey: 'iron',
          nutrientId: null,
          effectKey: 'bowel',
          effectId: null,
          direction: 'raises',
          links: [],
          description: null,
        },
      ],
    })
    const groups = effectGroupsOf(
      [{ id: 'liver', nutrients: has('iron') }],
      [BOWEL_UP],
      ref,
    )
    expect(groups.main.map((e) => e.strongest)).toEqual(['household'])
    expect(groups.mainCounts.household).toBe(1)
  })
})
