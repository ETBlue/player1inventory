import { describe, expect, it } from 'vitest'
import { effectsResult, nutrientsResult } from '../../../test/mcpEffectFixtures.js'
import { textOf } from '../nutrientShapes.js'
import { shapeEffects } from './listEffects.js'
import { shapeNutrients } from './listNutrients.js'

// `list_nutrients` and `list_effects` (catalog templates plan PR N1d, task
// N1d.2; design 10.2.5 and 10.14). The documents run through the real
// resolvers in readOnly.test.ts; these tests are about the answer shapes. The
// fixture is described in src/test/mcpEffectFixtures.ts.

const HOUSEHOLD = { id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 }

describe('textOf', () => {
  it('gives { en, tw } for a built-in text, one string for a household text, null for none', () => {
    expect(textOf([{ lang: 'en', value: 'A' }, { lang: 'tw', value: '甲' }])).toEqual({ en: 'A', tw: '甲' })
    expect(textOf([{ lang: null, value: 'Ours' }])).toBe('Ours')
    expect(textOf([])).toBeNull()
  })
})

describe('list_nutrients', () => {
  it('gives a household version with the value in force AND the built-in value', () => {
    const answer = shapeNutrients(HOUSEHOLD, nutrientsResult(), effectsResult())
    expect(answer.referenceVersion).toBe(1)
    const epa = answer.nutrients.find((n) => n.ref === 'b:epa-dha')
    expect(epa).toMatchObject({
      origin: 'household',
      names: { en: 'Fish oil', tw: '魚油' },
      parentRef: 'b:omega-3',
      standardIds: { infoods: ['F20D5N3', 'F22D6N3'], fdc: [1278, 1272] },
      // A link with no stored kind gets one from its host.
      links: [{ url: 'https://www.wikidata.org/wiki/Q423185', kind: 'wikidata' }],
      builtIn: { names: { en: 'EPA and DHA', tw: 'EPA 與 DHA' } },
      builtInChangedSince: true,
    })
    expect(epa?.limits.high).toMatchObject({ type: 'amount', unit: 'mg', per100g: 80, text: null, proposal: false })
  })

  it("names the effect of each link, with its direction, evidence, hidden mark and the link's built-in value", () => {
    const answer = shapeNutrients(HOUSEHOLD, nutrientsResult(), effectsResult())
    const omega3 = answer.nutrients.find((n) => n.ref === 'b:omega-3')
    expect(omega3?.description).toEqual({ en: 'A group.', tw: '一個類別。' })
    expect(omega3?.effects).toEqual([
      {
        ref: 'b:omega-3>blood-lipids',
        origin: 'household',
        effectRef: 'b:blood-lipids',
        effectNames: { en: 'Blood lipids', tw: '血脂' },
        direction: 'lowers',
        evidence: 'household',
        hidden: false,
        retired: false,
        links: [{ url: 'https://example.com/our-source', kind: 'other', title: 'Our study notes' }],
        description: null,
        builtIn: {
          direction: 'lowers',
          evidence: 'authorised',
          description: { en: 'EU authorised claim', tw: '歐盟核准' },
          links: [{ url: 'https://eur-lex.europa.eu/eli/reg/2012/432/oj', kind: 'eu' }],
        },
        builtInChangedSince: false,
      },
    ])
    const ala = answer.nutrients.find((n) => n.ref === 'b:ala')
    expect(ala?.effects[0]).toMatchObject({ ref: 'b:ala>inflammation', hidden: true })
    const own = answer.nutrients.find((n) => n.ref === 'h:nut_h')
    expect(own).toMatchObject({ origin: 'own', description: 'We avoid it', builtIn: null })
  })
})

describe('list_effects', () => {
  it('lists the nutrients that lower and raise each effect, hidden links marked', () => {
    const answer = shapeEffects(HOUSEHOLD, nutrientsResult(), effectsResult())
    const inflammation = answer.effects.find((e) => e.ref === 'b:inflammation')
    expect(inflammation?.names).toEqual({ en: 'Inflammatory markers', tw: '發炎指標' })
    expect(inflammation?.lowers.map((l) => [l.nutrientRef, l.nutrientNames.en, l.evidence, l.hidden])).toEqual([
      ['b:epa-dha', 'Fish oil', 'review', false],
      ['b:ala', 'ALA', 'review', true],
    ])
    expect(inflammation?.raises.map((l) => [l.nutrientRef, l.nutrientNames.en, l.origin, l.description])).toEqual([
      ['h:nut_h', 'Histamine', 'own', 'Our own reading'],
    ])
    const lipids = answer.effects.find((e) => e.ref === 'b:blood-lipids')
    expect(lipids?.lowers.map((l) => l.nutrientRef)).toEqual(['b:omega-3'])
    expect(lipids?.raises).toEqual([])
  })

  it('gives the good direction of each effect, or null when it has none', () => {
    const answer = shapeEffects(HOUSEHOLD, nutrientsResult(), effectsResult())
    expect(answer.effects.map((e) => [e.ref, e.goodDirection])).toEqual([
      ['b:inflammation', 'lowers'],
      ['b:blood-lipids', null],
    ])
  })
})
