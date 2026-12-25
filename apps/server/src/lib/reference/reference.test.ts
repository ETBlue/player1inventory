import { createHash } from 'node:crypto'
import {
  type AmountLimit,
  BUILT_IN_EFFECTS,
  BUILT_IN_NUTRIENT_EFFECTS,
  BUILT_IN_NUTRIENTS,
  type NutrientLimit,
  NUTRIENT_ALIASES,
  nutrientEffectKey,
  REFERENCE_VERSION,
  type ReferenceLink,
  SHIPPED_EFFECT_KEYS,
  SHIPPED_NUTRIENT_EFFECT_KEYS,
  SHIPPED_NUTRIENT_KEYS,
} from '@p1i/types'
import { describe, expect, it } from 'vitest'
import { REFERENCE_PINS } from './referencePins'

// The content test of the built-in nutrient and effect data
// (`packages/types/src/reference/`, catalog templates design 2026-12-10,
// sections 10.2 and 10.5; plan task N1a.3). The package has no test runner,
// so its tests run here, from the server.

type Row = { key: string; rev: number; links: ReferenceLink[] }

const TABLES: { name: string; rows: readonly Row[]; shipped: readonly string[] }[] =
  [
    {
      name: 'nutrients',
      rows: BUILT_IN_NUTRIENTS,
      shipped: SHIPPED_NUTRIENT_KEYS,
    },
    { name: 'effects', rows: BUILT_IN_EFFECTS, shipped: SHIPPED_EFFECT_KEYS },
    {
      name: 'nutrientEffects',
      rows: BUILT_IN_NUTRIENT_EFFECTS,
      shipped: SHIPPED_NUTRIENT_EFFECT_KEYS,
    },
  ]

/** JSON with sorted object keys, so the hash does not depend on key order. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.keys(value)
      .sort()
      .map(
        (k) =>
          `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`,
      )
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

/** The hash of a row's content: everything but `rev`. */
function rowHash(row: Row): string {
  const { rev: _rev, ...content } = row
  return createHash('sha256').update(stableJson(content)).digest('hex').slice(0, 16)
}

describe('the built-in reference data', () => {
  it('has the counts of the design (35 nutrients, 10 effects, 25 links) and version 1', () => {
    // The design says 34 nutrients; its table has 35 rows (PR N1a notes).
    expect(BUILT_IN_NUTRIENTS).toHaveLength(35)
    expect(BUILT_IN_EFFECTS).toHaveLength(10)
    expect(BUILT_IN_NUTRIENT_EFFECTS).toHaveLength(25)
    expect(REFERENCE_VERSION).toBe(1)
  })

  it.each(TABLES)('$name: every key is unique', ({ rows }) => {
    const keys = rows.map((r) => r.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it.each(TABLES)(
    '$name: every key ever shipped is still in the data (retire a key, never remove it)',
    ({ rows, shipped }) => {
      const keys = rows.map((r) => r.key)
      const missing = shipped.filter((k) => !keys.includes(k))
      expect(missing).toEqual([])
    },
  )

  it.each(TABLES)(
    '$name: every key in the data is in the shipped list',
    ({ rows, shipped }) => {
      const unlisted = rows.map((r) => r.key).filter((k) => !shipped.includes(k))
      expect(unlisted).toEqual([])
    },
  )

  it.each(TABLES)('$name: every row has at least one link', ({ rows }) => {
    const bare = rows.filter((r) => r.links.length === 0).map((r) => r.key)
    expect(bare).toEqual([])
  })

  it.each(TABLES)(
    '$name: every link is https:// and appears once per row (design 5.2)',
    ({ rows }) => {
      for (const row of rows) {
        const urls = row.links.map((l) => l.url)
        for (const url of urls) {
          expect(url, `${row.key}: ${url}`).toMatch(/^https:\/\/[^\s]+$/)
        }
        expect(new Set(urls).size, row.key).toBe(urls.length)
      }
    },
  )

  it('every row has names and a description in both languages', () => {
    const rows = [
      ...BUILT_IN_NUTRIENTS,
      ...BUILT_IN_EFFECTS,
      ...BUILT_IN_NUTRIENT_EFFECTS,
    ]
    for (const row of rows) {
      if ('names' in row) {
        expect(row.names.en.trim(), row.key).not.toBe('')
        expect(row.names.tw.trim(), row.key).not.toBe('')
      }
      expect(row.description.en.trim(), row.key).not.toBe('')
      expect(row.description.tw.trim(), row.key).not.toBe('')
    }
  })

  it('every parentKey names a nutrient, and the parents form no cycle', () => {
    const byKey = new Map(BUILT_IN_NUTRIENTS.map((n) => [n.key, n]))
    for (const n of BUILT_IN_NUTRIENTS) {
      const seen = new Set<string>([n.key])
      let parent = n.parentKey
      while (parent !== undefined) {
        expect(byKey.has(parent), `${n.key} → ${parent}`).toBe(true)
        expect(seen.has(parent), `cycle at ${n.key}`).toBe(false)
        seen.add(parent)
        parent = byKey.get(parent)?.parentKey
      }
    }
  })

  it('every nutrient effect link names a nutrient and an effect, and its key is built from them', () => {
    const nutrientKeys = new Set(BUILT_IN_NUTRIENTS.map((n) => n.key))
    const effectKeys = new Set(BUILT_IN_EFFECTS.map((e) => e.key))
    for (const link of BUILT_IN_NUTRIENT_EFFECTS) {
      expect(nutrientKeys.has(link.nutrientKey), link.key).toBe(true)
      expect(effectKeys.has(link.effectKey), link.key).toBe(true)
      expect(link.key).toBe(nutrientEffectKey(link.nutrientKey, link.effectKey))
    }
  })

  it('no link to inflammation is authorised (design 10.4.1)', () => {
    const authorised = BUILT_IN_NUTRIENT_EFFECTS.filter(
      (l) => l.effectKey === 'inflammation' && l.evidence === 'authorised',
    ).map((l) => l.key)
    expect(authorised).toEqual([])
  })

  it('names the inflammation effect "Inflammatory markers" / 「發炎指標」 (owner decision Q18)', () => {
    const inflammation = BUILT_IN_EFFECTS.find((e) => e.key === 'inflammation')
    expect(inflammation?.names).toEqual({
      en: 'Inflammatory markers',
      tw: '發炎指標',
    })
  })

  it('every alias names a nutrient, is lower case, and points to one nutrient only', () => {
    const nutrientKeys = new Set(BUILT_IN_NUTRIENTS.map((n) => n.key))
    const owner = new Map<string, string>()
    for (const key of Object.keys(NUTRIENT_ALIASES)) {
      expect(nutrientKeys.has(key), key).toBe(true)
      for (const alias of NUTRIENT_ALIASES[key] ?? []) {
        expect(alias, key).toBe(alias.toLowerCase().trim())
        expect(owner.get(alias), `"${alias}" in ${key}`).toBeUndefined()
        owner.set(alias, key)
      }
    }
  })

  describe('limits', () => {
    const amountLimits: { key: string; limit: AmountLimit }[] = []
    for (const n of BUILT_IN_NUTRIENTS) {
      for (const limit of [n.limits.contains, n.limits.high]) {
        if (limit?.type === 'amount') amountLimits.push({ key: n.key, limit })
      }
    }

    it('every amount limit has a number for 100 g or 100 mL, and an https source', () => {
      expect(amountLimits.length).toBeGreaterThan(0)
      for (const { key, limit } of amountLimits) {
        expect(
          limit.per100g !== undefined || limit.per100mL !== undefined,
          key,
        ).toBe(true)
        expect(limit.source, key).toMatch(/^https:\/\//)
        if (limit.kcalRule !== undefined) {
          expect(limit.per100kcal, key).toBeDefined()
        }
      }
    })

    it('every "high in" limit of the TW rule is twice the "contains" limit, per 100 g and per 100 kcal (tables 3 and 4)', () => {
      // Per 100 mL is NOT exactly twice in the final text: iron 1.13 against
      // 2.25, vitamin E 0.98 against 1.95 (table 4 rounds the half).
      const tw = BUILT_IN_NUTRIENTS.filter(
        (n) =>
          n.limits.contains?.type === 'amount' &&
          n.limits.contains.kcalRule === 'liquidOr',
      )
      expect(tw.map((n) => n.key).sort()).toEqual(
        [
          'calcium',
          'dietary-fibre',
          'iron',
          'protein',
          'vitamin-a',
          'vitamin-c',
          'vitamin-e',
        ].sort(),
      )
      for (const n of tw) {
        const contains = n.limits.contains as AmountLimit
        const high = n.limits.high as AmountLimit
        expect(high.per100g, n.key).toBeCloseTo((contains.per100g ?? 0) * 2, 6)
        expect(high.per100kcal, n.key).toBeCloseTo(
          (contains.per100kcal ?? 0) * 2,
          6,
        )
      }
    })

    it('a group with no rule has no limits, and every other nutrient has a "contains" limit', () => {
      const pureGroups = ['fatty-acids', 'carbohydrates', 'vitamins', 'minerals', 'carotenoids']
      for (const n of BUILT_IN_NUTRIENTS) {
        const contains: NutrientLimit | undefined = n.limits.contains
        if (pureGroups.includes(n.key)) expect(contains, n.key).toBeUndefined()
        else expect(contains, n.key).toBeDefined()
      }
    })
  })

  it('every built-in effect has the good direction its description and sources give (owner decision 2026-12-25)', () => {
    const goodDirections = Object.fromEntries(BUILT_IN_EFFECTS.map((e) => [e.key, e.goodDirection ?? null]))
    expect(goodDirections).toEqual({
      inflammation: 'lowers',
      'bowel-regularity': 'raises',
      'blood-lipids': 'lowers',
      'oxidative-stress': 'lowers',
      bones: 'raises',
      tiredness: 'lowers',
      alertness: 'raises',
      sleep: 'raises',
      'food-intolerance': 'lowers',
      'lactose-digestion': 'raises',
    })
  })

  describe('rev', () => {
    const rows: { table: string; row: Row }[] = TABLES.flatMap(({ name, rows }) =>
      rows.map((row) => ({ table: name, row })),
    )

    // To print every pin in the form of `referencePins.ts` (for a new row, or
    // after a rev bump), run this file with P1I_PRINT_REFERENCE_PINS=1.
    if (process.env.P1I_PRINT_REFERENCE_PINS) {
      const lines = rows.map(
        ({ table, row }) =>
          `  '${table}:${row.key}': { rev: ${row.rev}, hash: '${rowHash(row)}' },`,
      )
      console.log(`{\n${lines.join('\n')}\n}`)
    }

    it('every row has a pin, and every pin has a row', () => {
      const pinned = Object.keys(REFERENCE_PINS).sort()
      const actual = rows.map(({ table, row }) => `${table}:${row.key}`).sort()
      expect(pinned).toEqual(actual)
    })

    it.each(rows)(
      '$table $row.key: content changed only with a rev bump',
      ({ table, row }) => {
        const pin = REFERENCE_PINS[`${table}:${row.key}`]
        const hash = rowHash(row)
        if (pin === undefined) return // the test above names it
        if (hash !== pin.hash && row.rev === pin.rev) {
          throw new Error(
            `${table}:${row.key} changed but its rev is still ${row.rev}. Bump rev, then pin { rev: ${row.rev + 1}, hash: '${hash}' }`,
          )
        }
        // A bumped rev with a new hash: update the pin in the same PR.
        expect({ rev: row.rev, hash }).toEqual(pin)
      },
    )
  })
})
