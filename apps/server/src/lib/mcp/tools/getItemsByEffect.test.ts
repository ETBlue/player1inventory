import { describe, expect, it } from 'vitest'
import { byEffectResult, effectsResult, nutrientsResult } from '../../../test/mcpEffectFixtures.js'
import type { QueryRunner } from '../shared.js'
import { getItemsByEffect, shapeItemsByEffect } from './getItemsByEffect.js'

// `get_items_by_effect` (catalog templates plan PR N1d, task N1d.2; design
// 10.11 and 10.14). The server sorts the items (`effectGroupsOf` through
// `itemsByEffect`); the tool must keep its groups as they are. The fixture
// (src/test/mcpEffectFixtures.ts): Salmon is `main`, Mix is `bothWays`.

const HOUSEHOLD = { id: 'hh_a', name: 'The Lin home', stockFreshDays: 1 }
const HOME = { id: 'loc_home', name: 'Home', myRole: 'organizer', lastVisitedAt: null }
const PICKS = [{ effectRef: 'b:inflammation', direction: 'lowers' as const }]

function data(location: typeof HOME | null = null) {
  const byEffect = byEffectResult()
  // The server gives no stock when no location was asked.
  if (!location) for (const row of [...byEffect.main, ...byEffect.bothWays]) row.stock = null
  return { household: HOUSEHOLD, location, byEffect, nutrients: nutrientsResult(), effects: effectsResult() }
}

describe('get_items_by_effect', () => {
  it('keeps the server groups: main and bothWays apart, with the counts', () => {
    const answer = shapeItemsByEffect(data(), { picks: PICKS })
    expect(answer.main.map((i) => i.itemId)).toEqual(['salmon'])
    expect(answer.bothWays.map((i) => i.itemId)).toEqual(['mix'])
    expect(answer.counts).toEqual({
      mainByLevel: { authorised: 0, review: 1, mixed: 0, household: 0 },
      bothWays: 1,
      hidden: 2,
    })
    expect(answer.picks).toEqual([
      { effectRef: 'b:inflammation', effectNames: { en: 'Inflammatory markers', tw: '發炎指標' }, direction: 'lowers', minEvidence: null },
    ])
    expect(answer.location).toBeNull()
    expect(answer.main[0]?.stock).toBeNull()
  })

  it('names both sides of a "both ways" item: the nutrient, via, evidence, origin and sources', () => {
    const answer = shapeItemsByEffect(data(), { picks: PICKS })
    expect(answer.bothWays[0]?.effects).toEqual([
      {
        effectRef: 'b:inflammation',
        effectNames: { en: 'Inflammatory markers', tw: '發炎指標' },
        direction: 'lowers',
        lowers: [
          {
            ref: 'b:epa-dha>inflammation',
            origin: 'builtIn',
            householdVersion: false,
            nutrient: { ref: 'b:epa-dha', names: { en: 'Fish oil', tw: '魚油' } },
            via: [{ ref: 'b:epa-dha', names: { en: 'Fish oil', tw: '魚油' } }],
            evidence: 'review',
            links: [{ url: 'https://pubmed.ncbi.nlm.nih.gov/1/', kind: 'pubmed' }],
            builtIn: null,
          },
        ],
        raises: [
          {
            ref: 'h:ne_h',
            origin: 'own',
            householdVersion: false,
            nutrient: { ref: 'h:nut_h', names: { en: 'Histamine', tw: '組織胺' } },
            via: [{ ref: 'h:nut_h', names: { en: 'Histamine', tw: '組織胺' } }],
            evidence: 'household',
            links: [],
            builtIn: null,
          },
        ],
      },
    ])
  })

  it("gives the item's nutrients, and its stock state when a location was read", () => {
    const answer = shapeItemsByEffect(data(HOME), { picks: PICKS })
    expect(answer.location).toEqual({ id: 'loc_home', name: 'Home', description: null })
    expect(answer.main[0]).toMatchObject({
      itemId: 'salmon',
      strongestEvidence: 'review',
      nutrients: [{ nutrientRef: 'b:epa-dha', level: 'high', amount: 1.2, unit: 'g', basis: '100g', links: [] }],
      stock: { status: 'below_refill', onHand: 0, refillThreshold: 1, target: 3, unit: { en: 'pack' }, isActive: true },
    })
    expect(answer.bothWays[0]?.stock).toMatchObject({ status: 'ok', onHand: 2 })
  })

  it('with lowStockOnly keeps only the low items in both groups, and counts again', () => {
    const answer = shapeItemsByEffect(data(HOME), { picks: PICKS, lowStockOnly: true })
    expect(answer.main.map((i) => i.itemId)).toEqual(['salmon'])
    expect(answer.bothWays).toEqual([])
    expect(answer.counts).toEqual({
      mainByLevel: { authorised: 0, review: 1, mixed: 0, household: 0 },
      bothWays: 0,
      hidden: 2,
      notLow: 1,
    })
  })

  it('refuses an effect the household does not have, with a message', async () => {
    const query = (async <T>(doc: { definitions: readonly unknown[] }) => {
      const name = (doc.definitions[0] as { name?: { value: string } }).name?.value
      if (name === 'McpHousehold') return { household: HOUSEHOLD } as T
      if (name === 'McpNutrients') return nutrientsResult() as T
      if (name === 'McpEffects') return effectsResult() as T
      throw new Error(`unexpected query ${name}`)
    }) as QueryRunner
    await expect(getItemsByEffect(query, { picks: [{ effectRef: 'b:nope', direction: 'lowers' }] })).rejects.toThrow(
      'No effect has the ref "b:nope". Use a "ref" from list_effects.',
    )
  })

  it('sends the picks and the location to the itemsByEffect query', async () => {
    const calls: { name: string | undefined; variables: unknown }[] = []
    const query = (async <T>(doc: { definitions: readonly unknown[] }, variables?: unknown) => {
      const name = (doc.definitions[0] as { name?: { value: string } }).name?.value
      calls.push({ name, variables })
      if (name === 'McpHousehold') return { household: HOUSEHOLD } as T
      if (name === 'McpLocations') return { locations: [HOME] } as T
      if (name === 'McpNutrients') return nutrientsResult() as T
      if (name === 'McpEffects') return effectsResult() as T
      if (name === 'McpItemsByEffect') return { itemsByEffect: byEffectResult() } as T
      throw new Error(`unexpected query ${name}`)
    }) as QueryRunner
    await getItemsByEffect(query, { picks: [{ ...PICKS[0], minEvidence: 'review' } as never], lowStockOnly: true })
    expect(calls.find((c) => c.name === 'McpItemsByEffect')?.variables).toEqual({
      picks: [{ effectRef: 'b:inflammation', direction: 'lowers', minEvidence: 'review' }],
      locationId: 'loc_home',
    })
  })
})
