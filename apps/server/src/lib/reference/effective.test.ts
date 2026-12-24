import {
  type BuiltInReference,
  BUILT_IN_REFERENCE,
  effectiveReference,
  type ReferenceOverrideInput,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'

// `effectiveReference` in `packages/types/src/reference/effective.ts`
// (catalog templates design 2026-12-10, sections 10.2.1 to 10.2.4): built-in
// rows + household versions + own rows → the value in force. The package has
// no test runner, so its tests run here, from the server.

// A small built-in set, so a test can give a row rev 2.
const BUILT_IN: BuiltInReference = {
  nutrients: [
    {
      key: 'fish',
      rev: 1,
      names: { en: 'Fish fat', tw: '魚油' },
      description: { en: 'Built-in text', tw: '內建文字' },
      standardIds: { infoods: ['FAPUN3'] },
      limits: {
        contains: {
          type: 'amount',
          unit: 'mg',
          per100g: 40,
          source: 'https://example.org/rule',
        },
      },
      links: [{ url: 'https://example.org/fish' }],
    },
    {
      key: 'epa',
      rev: 2,
      names: { en: 'EPA', tw: 'EPA' },
      description: { en: 'EPA', tw: 'EPA' },
      parentKey: 'fish',
      standardIds: {},
      limits: {},
      links: [{ url: 'https://example.org/epa' }],
    },
    {
      key: 'old',
      rev: 1,
      names: { en: 'Old', tw: '舊' },
      description: { en: 'Old', tw: '舊' },
      standardIds: {},
      limits: {},
      links: [{ url: 'https://example.org/old' }],
      retired: {
        since: '2027-01-01',
        reason: { en: 'A new review', tw: '新的回顧' },
        links: [{ url: 'https://example.org/why' }],
      },
    },
  ],
  effects: [
    {
      key: 'inflammation',
      rev: 1,
      names: { en: 'Inflammatory markers', tw: '發炎指標' },
      description: { en: 'Markers', tw: '指標' },
      goodDirection: 'lowers',
      links: [{ url: 'https://example.org/markers' }],
    },
    {
      key: 'alertness',
      rev: 1,
      names: { en: 'Alertness', tw: '警覺' },
      description: { en: 'Awake', tw: '清醒' },
      links: [{ url: 'https://example.org/alert' }],
    },
  ],
  nutrientEffects: [
    {
      key: 'fish>inflammation',
      rev: 1,
      nutrientKey: 'fish',
      effectKey: 'inflammation',
      direction: 'lowers',
      evidence: 'review',
      links: [{ url: 'https://example.org/review' }],
      description: { en: 'Reviews report lower CRP', tw: '回顧指出 CRP 較低' },
    },
    {
      key: 'old>inflammation',
      rev: 1,
      nutrientKey: 'old',
      effectKey: 'inflammation',
      direction: 'raises',
      evidence: 'mixed',
      links: [{ url: 'https://example.org/old-review' }],
      description: { en: 'Old', tw: '舊' },
    },
  ],
}

const NO_OWN = { nutrients: [], effects: [], nutrientEffects: [] }

function nutrient(result: ReturnType<typeof effectiveReference>, ref: string) {
  const row = result.nutrients.find((n) => n.ref === ref)
  if (!row) throw new Error(`no nutrient ${ref}`)
  return row
}

function link(result: ReturnType<typeof effectiveReference>, ref: string) {
  const row = result.nutrientEffects.find((l) => l.ref === ref)
  if (!row) throw new Error(`no link ${ref}`)
  return row
}

describe('effectiveReference', () => {
  it('answers the built-in rows when the household has no versions', () => {
    const result = effectiveReference(BUILT_IN, [], NO_OWN)

    const fish = nutrient(result, 'b:fish')
    expect(fish.origin).toBe('builtIn')
    expect(fish.description).toEqual({ en: 'Built-in text', tw: '內建文字' })
    expect(fish.builtIn).toBeUndefined()
    expect(fish.builtInChangedSince).toBe(false)
    expect(nutrient(result, 'b:epa').parentRef).toBe('b:fish')

    const review = link(result, 'b:fish>inflammation')
    expect(review).toMatchObject({
      origin: 'builtIn',
      nutrientRef: 'b:fish',
      effectRef: 'b:inflammation',
      direction: 'lowers',
      evidence: 'review',
      hidden: false,
      retired: false,
    })
    expect(result.effects.map((e) => e.ref)).toEqual(['b:inflammation', 'b:alertness'])
  })

  it('a household version replaces only the fields it holds, and keeps the built-in value beside it', () => {
    const overrides: ReferenceOverrideInput[] = [
      {
        kind: 'nutrient',
        key: 'fish',
        data: { description: 'Our own text', names: { en: 'Fish oil' } },
        baseRev: 1,
      },
    ]
    const fish = nutrient(effectiveReference(BUILT_IN, overrides, NO_OWN), 'b:fish')

    expect(fish.origin).toBe('household')
    expect(fish.description).toBe('Our own text')
    expect(fish.names).toEqual({ en: 'Fish oil' })
    // Not replaced: still the built-in value.
    expect(fish.links).toEqual([{ url: 'https://example.org/fish' }])
    expect(fish.limits.contains).toMatchObject({ per100g: 40 })
    // Both values (design 10.2.4, 10.2.5).
    expect(fish.builtIn?.description).toEqual({
      en: 'Built-in text',
      tw: '內建文字',
    })
  })

  it('a household version never replaces the key, the parent or the standard ids (design 10.2.2)', () => {
    const overrides = [
      {
        kind: 'nutrient',
        key: 'epa',
        data: {
          key: 'other',
          parentKey: 'old',
          standardIds: { infoods: ['XX'] },
          description: 'Ours',
        },
        baseRev: 2,
      },
    ] as unknown as ReferenceOverrideInput[]
    const epa = nutrient(effectiveReference(BUILT_IN, overrides, NO_OWN), 'b:epa')

    expect(epa.ref).toBe('b:epa')
    expect(epa.parentRef).toBe('b:fish')
    expect(epa.standardIds).toEqual({})
    expect(epa.description).toBe('Ours')
  })

  it('builtInChangedSince is true only when the built-in rev is newer than baseRev', () => {
    const at = (baseRev: number) =>
      nutrient(
        effectiveReference(
          BUILT_IN,
          [{ kind: 'nutrient', key: 'epa', data: { description: 'x' }, baseRev }],
          NO_OWN,
        ),
        'b:epa',
      ).builtInChangedSince

    // The built-in `epa` is at rev 2.
    expect(at(1)).toBe(true)
    expect(at(2)).toBe(false)
  })

  it('a household version of a link shows the evidence level "household", whatever the built-in level was', () => {
    const result = effectiveReference(
      BUILT_IN,
      [
        {
          kind: 'nutrientEffect',
          key: 'fish>inflammation',
          data: { links: [{ url: 'https://example.org/newer-study' }] },
          baseRev: 1,
        },
      ],
      NO_OWN,
    )
    const review = link(result, 'b:fish>inflammation')

    expect(review.origin).toBe('household')
    expect(review.evidence).toBe('household')
    expect(review.links).toEqual([{ url: 'https://example.org/newer-study' }])
    expect(review.direction).toBe('lowers')
    expect(review.builtIn?.evidence).toBe('review')
  })

  it('a household version can turn the direction and can hide a link', () => {
    const result = effectiveReference(
      BUILT_IN,
      [
        {
          kind: 'nutrientEffect',
          key: 'fish>inflammation',
          data: { direction: 'raises' },
          hidden: true,
          baseRev: 1,
        },
      ],
      NO_OWN,
    )
    const review = link(result, 'b:fish>inflammation')
    expect(review.direction).toBe('raises')
    expect(review.hidden).toBe(true)
  })

  it('a household version of an effect replaces its names', () => {
    const result = effectiveReference(
      BUILT_IN,
      [
        {
          kind: 'effect',
          key: 'inflammation',
          data: { names: { tw: '發炎' } },
          baseRev: 1,
        },
      ],
      NO_OWN,
    )
    expect(result.effects[0]).toMatchObject({
      origin: 'household',
      names: { tw: '發炎' },
    })
  })

  describe('the good direction of an effect', () => {
    function effect(result: ReturnType<typeof effectiveReference>, ref: string) {
      const row = result.effects.find((e) => e.ref === ref)
      if (!row) throw new Error(`no effect ${ref}`)
      return row
    }

    it('a built-in effect shows its built-in good direction, or null when it has none', () => {
      const result = effectiveReference(BUILT_IN, [], NO_OWN)
      expect(effect(result, 'b:inflammation').goodDirection).toBe('lowers')
      expect(effect(result, 'b:alertness').goodDirection).toBeNull()
    })

    it('a household version with a good direction wins over the built-in one', () => {
      const result = effectiveReference(
        BUILT_IN,
        [
          { kind: 'effect', key: 'inflammation', data: { goodDirection: 'raises' }, baseRev: 1 },
          { kind: 'effect', key: 'alertness', data: { goodDirection: 'raises' }, baseRev: 1 },
        ],
        NO_OWN,
      )
      expect(effect(result, 'b:inflammation').goodDirection).toBe('raises')
      expect(effect(result, 'b:alertness').goodDirection).toBe('raises')
    })

    it('a household version without a good direction keeps the built-in one, and the built-in row beside it', () => {
      const result = effectiveReference(
        BUILT_IN,
        [{ kind: 'effect', key: 'inflammation', data: { names: { tw: '發炎' } }, baseRev: 1 }],
        NO_OWN,
      )
      const row = effect(result, 'b:inflammation')
      expect(row.goodDirection).toBe('lowers')
      expect(row.builtIn?.goodDirection).toBe('lowers')
    })

    it('an own effect shows its own good direction, or null when it has none', () => {
      const result = effectiveReference(BUILT_IN, [], {
        ...NO_OWN,
        effects: [
          { id: 'e1', names: { en: 'Mood' }, description: null, links: [], goodDirection: 'raises' },
          { id: 'e2', names: { en: 'Thirst' }, description: null, links: [], goodDirection: null },
        ],
      })
      expect(effect(result, 'h:e1').goodDirection).toBe('raises')
      expect(effect(result, 'h:e2').goodDirection).toBeNull()
    })
  })

  it('ignores a household version of a key the built-in data does not have, or of the wrong kind', () => {
    const result = effectiveReference(
      BUILT_IN,
      [
        { kind: 'nutrient', key: 'nope', data: { description: 'x' }, baseRev: 1 },
        { kind: 'effect', key: 'fish', data: { description: 'x' }, baseRev: 1 },
      ],
      NO_OWN,
    )
    expect(result.nutrients.map((n) => n.ref)).toEqual(['b:fish', 'b:epa', 'b:old'])
    expect(nutrient(result, 'b:fish').origin).toBe('builtIn')
  })

  it('a retired built-in row is marked, with its reason, and so is every link to it', () => {
    const result = effectiveReference(BUILT_IN, [], {
      ...NO_OWN,
      nutrientEffects: [
        {
          id: 'l9',
          nutrientKey: 'old',
          nutrientId: null,
          effectKey: 'inflammation',
          effectId: null,
          direction: 'lowers',
          links: [],
          description: null,
        },
      ],
    })
    expect(nutrient(result, 'b:old').retired).toMatchObject({
      reason: { en: 'A new review' },
    })
    expect(nutrient(result, 'b:fish').retired).toBeNull()
    // The link row itself is not retired; its nutrient is.
    expect(link(result, 'b:old>inflammation').retired).toBe(true)
    expect(link(result, 'h:l9').retired).toBe(true)
    expect(link(result, 'b:fish>inflammation').retired).toBe(false)
  })

  it('adds own rows and own links, always with the evidence level "household"', () => {
    const result = effectiveReference(BUILT_IN, [], {
      nutrients: [
        {
          id: 'n1',
          names: { en: 'Low FODMAP' },
          description: null,
          parentKey: 'fish',
          parentId: null,
          limits: {},
          links: [],
        },
        {
          id: 'n2',
          names: { en: 'Child of own' },
          description: 'mine',
          parentKey: null,
          parentId: 'n1',
          limits: {},
          links: [],
        },
      ],
      effects: [{ id: 'e1', names: { en: 'Bloating' }, description: null, links: [] }],
      nutrientEffects: [
        {
          id: 'l1',
          nutrientKey: null,
          nutrientId: 'n1',
          effectKey: null,
          effectId: 'e1',
          direction: 'lowers',
          links: [],
          description: null,
        },
        {
          id: 'l2',
          nutrientKey: 'fish',
          nutrientId: null,
          effectKey: 'inflammation',
          effectId: null,
          direction: 'raises',
          links: [],
          description: 'We read a newer study',
        },
      ],
    })

    expect(nutrient(result, 'h:n1')).toMatchObject({
      origin: 'own',
      parentRef: 'b:fish',
      names: { en: 'Low FODMAP' },
    })
    expect(nutrient(result, 'h:n2').parentRef).toBe('h:n1')
    expect(result.effects.find((e) => e.ref === 'h:e1')?.origin).toBe('own')
    expect(link(result, 'h:l1')).toMatchObject({
      origin: 'own',
      nutrientRef: 'h:n1',
      effectRef: 'h:e1',
      evidence: 'household',
      hidden: false,
      retired: false,
    })
    expect(link(result, 'h:l2')).toMatchObject({
      nutrientRef: 'b:fish',
      effectRef: 'b:inflammation',
      evidence: 'household',
    })
  })

  it('runs on the real built-in data', () => {
    const result = effectiveReference(BUILT_IN_REFERENCE, [], NO_OWN)
    expect(result.nutrients).toHaveLength(35)
    expect(result.effects).toHaveLength(10)
    expect(result.nutrientEffects).toHaveLength(25)
  })
})
