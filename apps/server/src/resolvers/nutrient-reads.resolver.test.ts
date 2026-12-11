import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { ReferenceFake } from '../test/referenceFake.js'

// The nutrient and effect reads (catalog templates plan PR N1b, task N1b.5;
// design 10.7 and 10.11): `nutrients`, `effects`, `referenceVersion`,
// `itemsByEffect` and `Item.nutrients`.
//
// ── THE FIXTURE ──
//
// | Person   | Household role | Location roles            |
// |----------|----------------|---------------------------|
// | USER     | hh_1 owner     | LOC_1 organizer           |
// | MEM      | hh_1 member    | LOC_2 organizer           |
// | STRANGER | hh_2 owner     | LOC_S organizer           |
// | PIA      | none (set up, then left)                   |
//
// - LOC_2 is in USER's household, and USER has NO role on it. A stock read
//   scoped only by household would answer for it.
// - hh_1 has a household version of `epa-dha` (baseRev 0, so the built-in
//   rev 1 is newer), an own nutrient "Histamine" and an own link from it that
//   RAISES `inflammation`. No built-in link raises `inflammation`, so the own
//   link is what makes the "both ways" group.
// - hh_2 has its own nutrient, effect and household version too. None of
//   them may reach hh_1's answers.
// - The items of hh_1: Salmon (EPA and DHA) lowers inflammation only; Mix
//   (EPA and DHA + Histamine) goes both ways; Rice has no nutrient; Declined
//   has EPA and DHA at level `declined`. hh_2's Fish has EPA and DHA too.

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const { createOwnedRowFake } = await import('../test/ownedRowFake.js')
  const { createReferenceFake } = await import('../test/referenceFake.js')
  const world = createHouseholdWorld()
  const T = new Date('2026-12-01T00:00:00.000Z')
  const item = (id: string, householdId: string) => ({
    id,
    householdId,
    name: id,
    names: { en: id },
    createdAt: T,
    updatedAt: T,
    expirationMode: 'disabled',
    targetUnit: 'package',
    consumeAmount: 1,
  })
  const items = createOwnedRowFake({
    model: 'Item',
    scope: 'householdId',
    rows: [
      item('item_salmon', 'hh_1'),
      item('item_mix', 'hh_1'),
      item('item_rice', 'hh_1'),
      item('item_declined', 'hh_1'),
      item('item_fish', 'hh_2'),
    ],
    relations: () => ({ tags: [], vendors: [] }),
  })
  const nutrients = createOwnedRowFake({
    model: 'Nutrient',
    scope: 'householdId',
    rows: [
      {
        id: 'nut_h',
        householdId: 'hh_1',
        names: { en: 'Histamine', tw: '組織胺' },
        description: 'Our own note',
        parentKey: null,
        parentId: null,
        limits: {},
        // A link title (catalog templates plan PR L1b)
        links: [{ url: 'https://example.org/histamine', title: 'Our lab sheet' }],
      },
      {
        id: 'nut_x',
        householdId: 'hh_2',
        names: { en: 'Theirs' },
        description: null,
        parentKey: null,
        parentId: null,
        limits: {},
        links: [],
      },
    ],
  })
  const effects = createOwnedRowFake({
    model: 'Effect',
    scope: 'householdId',
    rows: [{ id: 'eff_x', householdId: 'hh_2', names: { en: 'Their effect' }, description: null, links: [] }],
  })
  const reference = createReferenceFake({ items: () => items.state.rows as { id: string; householdId: string }[] })
  world.extend({
    item: items.client,
    nutrient: nutrients.client,
    effect: effects.client,
    ...reference.client,
  })
  return { prisma: { ...world.client, $world: world, $reference: reference } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow, locationMemberRow } from '../test/householdRows.js'
import { makeStock } from '../test/stockFake.js'

const handles = prisma as unknown as { $world: HouseholdWorld; $reference: ReferenceFake }
const world = handles.$world
const reference = handles.$reference

const USER = 'user_u'
const MEM = 'user_mem'
const STRANGER = 'user_s'
const PIA = 'user_pia'
const LOC_1 = 'loc_1'
const LOC_2 = 'loc_2'
const LOC_S = 'loc_s'
const T0 = new Date('2026-01-01T00:00:00.000Z')

async function seed() {
  world.reset()
  world.stock.reset(
    [
      { id: LOC_1, householdId: 'hh_1' },
      { id: LOC_2, householdId: 'hh_1' },
      { id: LOC_S, householdId: 'hh_2' },
    ],
    [
      makeStock({ id: 'st_salmon_1', itemId: 'item_salmon', locationId: LOC_1, packedQuantity: 3 }),
      makeStock({ id: 'st_salmon_2', itemId: 'item_salmon', locationId: LOC_2, packedQuantity: 9 }),
    ],
  )
  world.seedHouseholds({
    households: [householdRow('hh_1', USER), householdRow('hh_2', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_1', USER, 'owner'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', STRANGER, 'owner'),
    ],
    locationMembers: [
      locationMemberRow(LOC_1, USER, 'organizer'),
      locationMemberRow(LOC_2, MEM, 'organizer'),
      locationMemberRow(LOC_S, STRANGER, 'organizer'),
    ],
  })
  world.users.reset([
    {
      id: PIA,
      displayName: 'Pia',
      email: null,
      lastSeenAt: null,
      deletedAt: null,
      householdSetupAt: T0,
      activeHouseholdId: null,
      locationSort: null,
      createdAt: T0,
      updatedAt: T0,
    },
  ])
  for (const store of Object.values(reference.state)) store.rows = []
  const c = reference.client
  await c.referenceOverride.create({
    data: {
      id: 'ro_1',
      householdId: 'hh_1',
      kind: 'nutrient',
      key: 'epa-dha',
      data: { names: { en: 'Fish oil fats' } },
      baseRev: 0,
      updatedById: USER,
    },
  })
  await c.referenceOverride.create({
    data: {
      id: 'ro_x',
      householdId: 'hh_2',
      kind: 'nutrient',
      key: 'vitamin-c',
      data: { names: { en: 'Their C' } },
      baseRev: 1,
      updatedById: STRANGER,
    },
  })
  await c.nutrientEffect.create({
    data: { id: 'ne_h', householdId: 'hh_1', nutrientId: 'nut_h', effectKey: 'inflammation', direction: 'raises' },
  })
  await c.nutrientEffect.create({
    data: { id: 'ne_x', householdId: 'hh_2', nutrientId: 'nut_x', effectKey: 'inflammation', direction: 'lowers' },
  })
  await c.itemNutrient.create({ data: { itemId: 'item_salmon', nutrientKey: 'epa-dha', level: 'high' } })
  await c.itemNutrient.create({ data: { itemId: 'item_mix', nutrientKey: 'epa-dha' } })
  await c.itemNutrient.create({ data: { itemId: 'item_mix', nutrientId: 'nut_h' } })
  await c.itemNutrient.create({ data: { itemId: 'item_declined', nutrientKey: 'epa-dha', level: 'declined' } })
  await c.itemNutrient.create({ data: { itemId: 'item_fish', nutrientKey: 'epa-dha' } })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = USER) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const code = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) =>
  res.errors?.[0]?.extensions?.code

const NUTRIENTS = `query { nutrients {
  ref origin names { lang value } description { lang value } parentRef
  standardIds { infoods fdc } limits { high { type unit per100g proposal source } }
  builtIn { rev names { lang value } } builtInChangedSince
  effects { ref effectRef direction evidence hidden retired }
} }`
const EFFECTS = `query { effects { ref origin names { lang value } } }`
const VERSION = `query { referenceVersion }`
const BY_EFFECT = `query Q($picks: [EffectPick!]!, $locationId: ID) {
  itemsByEffect(picks: $picks, locationId: $locationId) {
    main { item { id } strongestEvidence stock { id packedQuantity }
      matches { effectRef direction lowers { link { ref evidence } viaRefs } raises { link { ref evidence } viaRefs } } }
    bothWays { item { id } strongestEvidence stock { id }
      matches { lowers { link { ref } } raises { link { ref origin evidence } viaRefs } } }
    mainCountsByLevel { level count }
    hiddenCount
  }
}`
const INFLAMMATION_DOWN = [{ effectRef: 'b:inflammation', direction: 'lowers' }]

type NutrientAnswer = {
  ref: string
  origin: string
  names: { lang: string; value: string }[]
  description: { lang: string | null; value: string }[]
  parentRef: string | null
  standardIds: { infoods: string[]; fdc: number[] }
  limits: { high: { type: string; unit: string | null; per100g: number | null } | null }
  builtIn: { rev: number; names: { lang: string; value: string }[] } | null
  builtInChangedSince: boolean
  effects: { ref: string; effectRef: string; direction: string; evidence: string }[]
}

beforeEach(async () => {
  await seed()
})

describe('nutrients and effects (catalog templates PR N1b)', () => {
  it('user sees the built-in nutrients, the household version in force and the own rows of their household only', async () => {
    const res = await run(NUTRIENTS)
    expect(res.errors).toBeUndefined()
    const rows = (res.data?.nutrients ?? []) as NutrientAnswer[]

    // 35 built-in rows (N1a: the design table has 35), then the one own row
    expect(rows.filter((r) => r.ref.startsWith('b:'))).toHaveLength(35)
    expect(rows.filter((r) => r.ref.startsWith('h:')).map((r) => r.ref)).toEqual(['h:nut_h'])

    // The household version is in force, with the built-in value beside it
    const epa = rows.find((r) => r.ref === 'b:epa-dha')
    expect(epa).toMatchObject({
      origin: 'household',
      names: [{ lang: 'en', value: 'Fish oil fats' }],
      parentRef: 'b:omega-3',
      standardIds: { infoods: ['F20D5N3', 'F22D6N3'], fdc: [1278, 1272] },
      builtIn: { rev: 1, names: [{ lang: 'en', value: 'EPA and DHA' }, { lang: 'tw', value: 'EPA 與 DHA' }] },
      builtInChangedSince: true,
    })
    // A built-in description comes in both languages
    expect(epa?.description.map((d) => d.lang)).toEqual(['en', 'tw'])
    // Its built-in link to inflammation, with the built-in evidence
    expect(epa?.effects).toContainEqual({
      ref: 'b:epa-dha>inflammation',
      effectRef: 'b:inflammation',
      direction: 'lowers',
      evidence: 'review',
      hidden: false,
      retired: false,
    })

    // Another household's version does not reach this one
    expect(rows.find((r) => r.ref === 'b:vitamin-c')).toMatchObject({
      origin: 'builtIn',
      builtIn: null,
      builtInChangedSince: false,
    })
    // The own row: its plain text has no language, its link is `household`
    const own = rows.find((r) => r.ref === 'h:nut_h')
    expect(own).toMatchObject({
      origin: 'own',
      description: [{ lang: null, value: 'Our own note' }],
      effects: [{ ref: 'h:ne_h', effectRef: 'b:inflammation', direction: 'raises', evidence: 'household' }],
    })
  })

  it('user sees the title of a link, and null on a link without one (plan PR L1b)', async () => {
    const res = await run('query { nutrients { ref links { url kind title } } }')
    expect(res.errors).toBeUndefined()
    const rows = (res.data?.nutrients ?? []) as { ref: string; links: { url: string; kind: string | null; title: string | null }[] }[]
    expect(rows.find((r) => r.ref === 'h:nut_h')?.links).toEqual([
      { url: 'https://example.org/histamine', kind: null, title: 'Our lab sheet' },
    ])
    // A built-in link has no title
    expect(rows.find((r) => r.ref === 'b:vitamin-c')?.links[0]?.title).toBeNull()
  })

  it('user sees the 10 built-in effects and no effect of another household', async () => {
    const res = await run(EFFECTS)
    expect(res.errors).toBeUndefined()
    const refs = ((res.data?.effects ?? []) as { ref: string }[]).map((e) => e.ref)
    expect(refs).toHaveLength(10)
    expect(refs).toContain('b:inflammation')
    expect(refs).not.toContain('h:eff_x')
  })

  it('a household member may read all four, like every catalog read', async () => {
    for (const query of [NUTRIENTS, EFFECTS, VERSION]) {
      const res = await run(query, {}, MEM)
      expect(res.errors).toBeUndefined()
    }
    const res = await run(BY_EFFECT, { picks: INFLAMMATION_DOWN }, MEM)
    expect(res.errors).toBeUndefined()
    expect((await run(VERSION, {}, MEM)).data?.referenceVersion).toBe(1)
  })

  it('a person in no household gets NO_HOUSEHOLD on every read', async () => {
    for (const [query, variables] of [
      [NUTRIENTS, {}],
      [EFFECTS, {}],
      [VERSION, {}],
      [BY_EFFECT, { picks: INFLAMMATION_DOWN }],
    ] as const) {
      const res = await run(query, variables, PIA)
      expect(code(res), query.slice(0, 30)).toBe('NO_HOUSEHOLD')
      expect(res.data).toBeNull()
    }
  })
})

describe('itemsByEffect (catalog templates PR N1b)', () => {
  type Match = { item: { id: string }; strongestEvidence: string; stock: { id: string; packedQuantity?: number } | null }

  it('user sees the items that lower inflammation, the ones that go both ways apart, and a count of the rest', async () => {
    const res = await run(BY_EFFECT, { picks: INFLAMMATION_DOWN })
    expect(res.errors).toBeUndefined()
    const answer = res.data?.itemsByEffect as {
      main: Match[]
      bothWays: (Match & { matches: { raises: { link: { ref: string; origin: string }; viaRefs: string[] }[] }[] })[]
      mainCountsByLevel: { level: string; count: number }[]
      hiddenCount: number
    }
    // Salmon only lowers it. Mix also has Histamine, whose own link raises it
    expect(answer.main.map((m) => m.item.id)).toEqual(['item_salmon'])
    expect(answer.main[0]?.strongestEvidence).toBe('review')
    expect(answer.bothWays.map((m) => m.item.id)).toEqual(['item_mix'])
    expect(answer.bothWays[0]?.matches[0]?.raises).toEqual([
      { link: { ref: 'h:ne_h', origin: 'own', evidence: 'household' }, viaRefs: ['h:nut_h'] },
    ])
    // Rice (no nutrient) and Declined (a declined link never counts) are hidden.
    // hh_2's Fish is not counted at all
    expect(answer.hiddenCount).toBe(2)
    expect(answer.mainCountsByLevel).toEqual([
      { level: 'authorised', count: 0 },
      { level: 'review', count: 1 },
      { level: 'mixed', count: 0 },
      { level: 'household', count: 0 },
    ])
    // No location asked: no stock
    expect(answer.main[0]?.stock).toBeNull()
  })

  it('with a location the user may read, each item carries its stock row there', async () => {
    const res = await run(BY_EFFECT, { picks: INFLAMMATION_DOWN, locationId: LOC_1 })
    expect(res.errors).toBeUndefined()
    const answer = res.data?.itemsByEffect as { main: Match[]; bothWays: Match[] }
    expect(answer.main[0]?.stock).toEqual({ id: 'st_salmon_1', packedQuantity: 3 })
    // Mix is not stocked at LOC_1
    expect(answer.bothWays[0]?.stock).toBeNull()
  })

  it("a location of the user's household with no role, and another household's location, are FORBIDDEN", async () => {
    // LOC_2 holds Salmon's stock (9), so a read that skipped the role check
    // would answer it
    for (const locationId of [LOC_2, LOC_S]) {
      const res = await run(BY_EFFECT, { picks: INFLAMMATION_DOWN, locationId })
      expect(code(res), locationId).toBe('FORBIDDEN')
      expect(JSON.stringify(res.data)).not.toContain('st_salmon_2')
    }
  })

  it('minEvidence counts only links at that level or stronger, in both directions', async () => {
    // "authorised only": EPA and DHA (review) no longer counts, so Salmon is
    // hidden; Mix keeps only the household link that raises, so it is hidden too
    const res = await run(BY_EFFECT, {
      picks: [{ effectRef: 'b:inflammation', direction: 'lowers', minEvidence: 'authorised' }],
    })
    expect(res.errors).toBeUndefined()
    const answer = res.data?.itemsByEffect as { main: Match[]; bothWays: Match[]; hiddenCount: number }
    expect(answer.main).toEqual([])
    expect(answer.bothWays).toEqual([])
    expect(answer.hiddenCount).toBe(4)
  })
})

describe('Item.nutrients (catalog templates PR N1b)', () => {
  it("user reads an item's nutrients as refs, with their level", async () => {
    const res = await run(`query { item(id: "item_mix") { id nutrients { nutrientRef level amount links { url } } } }`)
    expect(res.errors).toBeUndefined()
    expect(res.data?.item).toEqual({
      id: 'item_mix',
      nutrients: [
        { nutrientRef: 'b:epa-dha', level: 'contains', amount: null, links: [] },
        { nutrientRef: 'h:nut_h', level: 'contains', amount: null, links: [] },
      ],
    })
  })

  it('reads the nutrients of every item of a list in ONE query (catalog templates PR N1d)', async () => {
    // A request cache, as every HTTP request and every MCP tool call has.
    const spy = vi.spyOn(reference.client.itemNutrient, 'findMany')
    const res = await server.executeOperation(
      { query: `query { items { id nutrients { nutrientRef level } } }` },
      { contextValue: { userId: USER, requestCache: {} } },
    )
    if (res.body.kind !== 'single') throw new Error('expected a single result')
    expect(res.body.singleResult.errors).toBeUndefined()
    const items = res.body.singleResult.data?.items as { id: string; nutrients: { nutrientRef: string; level: string }[] }[]
    // Each item still gets its own rows; the declined row is kept (the MCP drops it).
    expect(Object.fromEntries(items.map((i) => [i.id, i.nutrients.map((n) => `${n.nutrientRef} ${n.level}`)]))).toEqual({
      item_salmon: ['b:epa-dha high'],
      item_mix: ['b:epa-dha contains', 'h:nut_h contains'],
      item_rice: [],
      item_declined: ['b:epa-dha declined'],
    })
    const reads = spy.mock.calls.filter(([args]) => (args as { where?: { itemId?: unknown } })?.where?.itemId !== undefined)
    expect(reads).toHaveLength(1)
    spy.mockRestore()
  })
})
