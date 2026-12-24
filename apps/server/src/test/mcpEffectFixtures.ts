import type { EffectsQueryResult, NutrientEffectRow, NutrientRow, NutrientsQueryResult } from '../lib/mcp/nutrientShapes.js'
import type { ItemQueryRow } from '../lib/mcp/shared.js'
import type { EffectMatchRow, ItemsByEffectRow } from '../lib/mcp/tools/getItemsByEffect.js'

// Test fixtures of the nutrient and effect tools (catalog templates plan PR
// N1d). Plain data in the shape `documents.ts` selects. Used by the tool tests
// only; the real resolvers run in readOnly.test.ts.
//
// | Row | What it is |
// |---|---|
// | `b:omega-3` | a built-in group |
// | `b:epa-dha` | a built-in child of it, with a HOUSEHOLD VERSION in force (names replaced) |
// | `h:nut_h` | the household's own nutrient "Histamine" |
// | `b:epa-dha>inflammation` | built-in link, lowers, `review` |
// | `b:omega-3>blood-lipids` | built-in link on the GROUP, lowers, `authorised`, with a household version (evidence `household`) |
// | `h:ne_h` | own link, Histamine RAISES inflammation, `household` |
// | `b:ala>inflammation` | a HIDDEN built-in link |

export const en = (value: string) => ({ lang: 'en', value })
export const tw = (value: string) => ({ lang: 'tw', value })

export function link(extra: Partial<NutrientEffectRow> & Pick<NutrientEffectRow, 'ref' | 'nutrientRef' | 'effectRef'>): NutrientEffectRow {
  return {
    origin: 'builtIn',
    direction: 'lowers',
    evidence: 'review',
    hidden: false,
    retired: false,
    links: [{ url: 'https://pubmed.ncbi.nlm.nih.gov/1/', kind: null }],
    description: [],
    builtIn: null,
    builtInChangedSince: false,
    ...extra,
  }
}

export const EPA_INFLAMMATION = link({ ref: 'b:epa-dha>inflammation', nutrientRef: 'b:epa-dha', effectRef: 'b:inflammation' })
export const OMEGA3_LIPIDS = link({
  ref: 'b:omega-3>blood-lipids',
  origin: 'household',
  nutrientRef: 'b:omega-3',
  effectRef: 'b:blood-lipids',
  evidence: 'household',
  // A link title (catalog templates plan PR L1b): text a person wrote.
  links: [{ url: 'https://example.com/our-source', kind: null, title: 'Our study notes' }],
  builtIn: {
    rev: 1,
    direction: 'lowers',
    evidence: 'authorised',
    description: [en('EU authorised claim'), tw('歐盟核准')],
    links: [{ url: 'https://eur-lex.europa.eu/eli/reg/2012/432/oj', kind: null }],
  },
})
export const HISTAMINE_INFLAMMATION = link({
  ref: 'h:ne_h',
  origin: 'own',
  nutrientRef: 'h:nut_h',
  effectRef: 'b:inflammation',
  direction: 'raises',
  evidence: 'household',
  links: [],
  description: [{ lang: null, value: 'Our own reading' }],
})
export const ALA_HIDDEN = link({
  ref: 'b:ala>inflammation',
  origin: 'household',
  nutrientRef: 'b:ala',
  effectRef: 'b:inflammation',
  hidden: true,
})

function nutrient(ref: string, extra: Partial<NutrientRow>): NutrientRow {
  return {
    ref,
    origin: 'builtIn',
    names: [],
    description: [],
    parentRef: null,
    standardIds: { infoods: [], fdc: [] },
    limits: { contains: null, high: null },
    links: [],
    retired: null,
    builtIn: null,
    builtInChangedSince: false,
    effects: [],
    ...extra,
  }
}

export function nutrientsResult(): NutrientsQueryResult {
  return {
    referenceVersion: 1,
    nutrients: [
      nutrient('b:omega-3', {
        names: [en('Omega-3 fatty acids'), tw('Omega-3 脂肪酸')],
        description: [en('A group.'), tw('一個類別。')],
        effects: [OMEGA3_LIPIDS],
      }),
      nutrient('b:epa-dha', {
        origin: 'household',
        names: [en('Fish oil'), tw('魚油')],
        parentRef: 'b:omega-3',
        standardIds: { infoods: ['F20D5N3', 'F22D6N3'], fdc: [1278, 1272] },
        limits: {
          contains: null,
          high: {
            type: 'amount',
            unit: 'mg',
            measure: null,
            per100g: 80,
            per100mL: null,
            per100kcal: null,
            kcalRule: null,
            text: [],
            source: 'EU 1924/2006',
            proposal: false,
          },
        },
        links: [{ url: 'https://www.wikidata.org/wiki/Q423185', kind: null }],
        builtIn: {
          rev: 2,
          names: [en('EPA and DHA'), tw('EPA 與 DHA')],
          description: [],
          limits: { contains: null, high: null },
          links: [{ url: 'https://www.wikidata.org/wiki/Q423185', kind: 'wikidata' }],
        },
        builtInChangedSince: true,
        effects: [EPA_INFLAMMATION],
      }),
      nutrient('b:ala', { names: [en('ALA')], parentRef: 'b:omega-3', effects: [ALA_HIDDEN] }),
      nutrient('h:nut_h', {
        origin: 'own',
        names: [en('Histamine'), tw('組織胺')],
        description: [{ lang: null, value: 'We avoid it' }],
        effects: [HISTAMINE_INFLAMMATION],
      }),
    ],
  }
}

export function effectsResult(): EffectsQueryResult {
  const effect = (
    ref: string,
    names: { lang: string; value: string }[],
    goodDirection: 'lowers' | 'raises' | null = null,
  ) => ({
    ref,
    origin: 'builtIn' as const,
    names,
    description: [],
    goodDirection,
    links: [],
    retired: null,
    builtIn: null,
    builtInChangedSince: false,
  })
  return {
    effects: [
      effect('b:inflammation', [en('Inflammatory markers'), tw('發炎指標')], 'lowers'),
      effect('b:blood-lipids', [en('Blood lipids'), tw('血脂')]),
    ],
  }
}

export function effectItem(id: string, extra: Partial<ItemQueryRow> = {}): ItemQueryRow {
  return {
    id,
    names: [en(id[0]?.toUpperCase() + id.slice(1))],
    vendorIds: [],
    packageUnitNames: [en('pack')],
    measurementUnitNames: [],
    measurementUnit: null,
    amountPerPackage: null,
    targetUnit: 'package',
    consumeAmount: 1,
    ...extra,
  }
}

/** Salmon (EPA and DHA) lowers inflammation; Mix (EPA and DHA + Histamine) goes both ways. */
export function byEffectResult(): ItemsByEffectRow {
  const salmon: EffectMatchRow = {
    item: effectItem('salmon', {
      nutrients: [{ nutrientRef: 'b:epa-dha', level: 'high', amount: 1.2, unit: 'g', basis: '100g', links: [] }],
    }),
    strongestEvidence: 'review',
    matches: [
      {
        effectRef: 'b:inflammation',
        direction: 'lowers',
        lowers: [{ viaRefs: ['b:epa-dha'], link: EPA_INFLAMMATION }],
        raises: [],
      },
    ],
    stock: {
      id: 'st_salmon',
      itemId: 'salmon',
      targetQuantity: 3,
      refillThreshold: 1,
      packedQuantity: 0,
      unpackedQuantity: 0,
      isActive: true,
      lastCheckedAt: null,
    },
  }
  const mix: EffectMatchRow = {
    item: effectItem('mix'),
    strongestEvidence: 'review',
    matches: [
      {
        effectRef: 'b:inflammation',
        direction: 'lowers',
        lowers: [{ viaRefs: ['b:epa-dha'], link: EPA_INFLAMMATION }],
        raises: [{ viaRefs: ['h:nut_h'], link: HISTAMINE_INFLAMMATION }],
      },
    ],
    stock: {
      id: 'st_mix',
      itemId: 'mix',
      targetQuantity: 3,
      refillThreshold: 1,
      packedQuantity: 2,
      unpackedQuantity: 0,
      isActive: true,
      lastCheckedAt: null,
    },
  }
  return {
    main: [salmon],
    bothWays: [mix],
    mainCountsByLevel: [
      { level: 'authorised', count: 0 },
      { level: 'review', count: 1 },
      { level: 'mixed', count: 0 },
      { level: 'household', count: 0 },
    ],
    hiddenCount: 2,
  }
}
