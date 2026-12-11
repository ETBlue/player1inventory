import { describe, expect, it } from 'vitest'
import { type CatalogNamesData, MAX_MISSING_NAMES, missingNames, pageOf } from './listMissingNames.js'
import { shapeTags } from './listTags.js'

// `list_missing_names` and `list_tags` (catalog templates plan PR M1, task
// M1.6; design 9.5). The documents run through the real resolvers in
// readOnly.test.ts; these tests are about the rules of each answer.

const en = (value: string) => ({ lang: 'en', value })
const tw = (value: string) => ({ lang: 'tw', value })

function data(): CatalogNamesData {
  return {
    items: [
      // EN only, with an EN package unit and no measurement unit
      { id: 'milk', names: [en('Milk')], packageUnitNames: [en('bottle')], measurementUnitNames: [] },
      // TW only
      { id: 'soy', names: [tw('豆漿')], packageUnitNames: [], measurementUnitNames: [] },
      // both: nothing missing
      { id: 'rice', names: [en('Rice'), tw('米')], packageUnitNames: [], measurementUnitNames: [] },
    ],
    tagTypes: [],
    tags: [{ id: 'dairy', names: [en('Dairy')] }],
    vendors: [{ id: 'ikea', names: [en('IKEA')] }],
    recipes: [],
    shelves: [],
    // A built-in nutrient with one name is not listed; an own one is.
    nutrients: [
      { ref: 'b:iron', origin: 'builtIn', names: [en('Iron')] },
      { ref: 'h:nut_1', origin: 'own', names: [en('Mine')] },
    ],
    effects: [],
    nameSuggestions: [{ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw' }],
  }
}

describe('list_missing_names', () => {
  it('lists every empty language, both directions, units included, with the pending mark', () => {
    expect(missingNames(data()).map((m) => [m.kind, m.targetId, m.field, m.lang, m.pending])).toEqual([
      ['item', 'milk', 'names', 'tw', true],
      ['item', 'milk', 'packageUnitNames', 'tw', false],
      ['item', 'soy', 'names', 'en', false],
      ['tag', 'dairy', 'names', 'tw', false],
      ['vendor', 'ikea', 'names', 'tw', false],
      ['nutrient', 'nut_1', 'names', 'tw', false],
    ])
    expect(missingNames(data())[2]?.names).toEqual({ tw: '豆漿' })
  })

  it('filters by kind and by language', () => {
    expect(missingNames(data(), { kind: 'tag' }).map((m) => m.targetId)).toEqual(['dairy'])
    expect(missingNames(data(), { lang: 'en' }).map((m) => m.targetId)).toEqual(['soy'])
  })

  it(`gives at most ${MAX_MISSING_NAMES} per page, and a cursor to the next one`, () => {
    const big = data()
    big.tags = Array.from({ length: 450 }, (_, i) => ({ id: `t${i}`, names: [en(`T${i}`)] }))
    const all = missingNames(big, { kind: 'tag' })
    const first = pageOf(all, { limit: 999 })
    expect(first.missing).toHaveLength(MAX_MISSING_NAMES)
    expect(first.total).toBe(450)
    const second = pageOf(all, { cursor: first.nextCursor ?? '' })
    expect(second.missing[0]?.targetId).toBe('t200')
    const last = pageOf(all, { cursor: second.nextCursor ?? '' })
    expect(last.missing).toHaveLength(50)
    expect(last.nextCursor).toBeNull()
    expect(() => pageOf(all, { cursor: 'x' })).toThrow('This cursor is not valid.')
  })
})

describe('list_tags', () => {
  it('gives each tag its names map, type and parent', () => {
    const answer = shapeTags(
      { id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 },
      [{ id: 'tt1', names: [en('Food')], description: 'What it is' }],
      [{ id: 't1', names: [en('Dairy'), tw('乳製品')], typeId: 'tt1', parentId: null }],
    )
    expect(answer).toEqual({
      household: { id: 'hh_a', name: 'The Lin home', description: null },
      tagTypes: [{ id: 'tt1', names: { en: 'Food' }, description: 'What it is' }],
      tags: [{ id: 't1', names: { en: 'Dairy', tw: '乳製品' }, description: null, typeId: 'tt1', parentId: null }],
    })
  })
})
