import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// The two nutrient imports, `bulkCreateNutrientData` (skip) and
// `bulkUpsertNutrientData` (replace) (catalog templates plan PR N1c-2, task
// N1c.5; design 10.14).
//
// ── THE FIXTURE ──
//
// MGR is hh_1 manager, MEM hh_1 member, STRANGER hh_2 owner.
//
// hh_1 already holds: item `i1` with a `b:iron` row; own nutrient `n_old`;
// a household version of the effect `sleep` (id `ov_old`).
// hh_2 holds: item `i_s`, own nutrient `n_s`.
//
// THE FILE (`FILE`) mixes rows that are written with rows that must be
// skipped, one of each reason:
//
// | Row | Create (skip) | Upsert (replace) |
// |---|---|---|
// | version `ov_new` nutrient iron | written | written |
// | version `ov_x` key `future-key` | skipped, unknown key | the same |
// | version `ov_file` effect sleep (stored as `ov_old`) | skipped | replaces `ov_old` |
// | effect `e_new` | written | written |
// | nutrients `n_child` (parent h:n_new, LATER in the file), `n_new` (parent b:polyphenols) | written | written |
// | nutrient `n_old` | skipped | replaced |
// | nutrient `n_orphan` (parent h:n_s of hh_2) | written, top-level | the same |
// | link `ne_new` h:n_new -> h:e_new | written | written |
// | link with `b:future` | skipped, unknown key | the same |
// | link from `h:n_s` (hh_2) | skipped | the same |
// | link `b:epa-dha` -> `b:inflammation` (a built-in link) | skipped | the same |
// | i1 -> h:n_new, unit `kg` (not valid) | written, unit null | the same |
// | i1 -> b:iron | skipped | replaced (high) |
// | i_s (hh_2) -> b:iron | skipped | the same |
// | i1 -> b:future | skipped, unknown key | the same |

const txLog = vi.hoisted(() => ({ calls: [] as string[], options: [] as unknown[] }))

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const r = createReferenceWorld()
  r.world.extend({ $transaction: countingTransaction(r.world.client.$transaction, txLog) })
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
import { clearQueryLog } from '../test/countQueries.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const r = (prisma as unknown as { $r: ReferenceWorld }).$r
const { world, reference } = r

const MGR = 'user_mgr'
const MEM = 'user_mem'
const STRANGER = 'user_s'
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
const nutrient = (id: string, householdId: string) => ({
  id,
  householdId,
  names: { en: id },
  description: null,
  parentKey: null,
  parentId: null,
  standardIds: {},
  limits: {},
  links: [],
})

async function seed() {
  world.reset()
  r.resetReference()
  world.seedHouseholds({
    households: [householdRow('hh_1', MGR), householdRow('hh_2', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_1', MGR, 'manager'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', STRANGER, 'owner'),
    ],
    locationMembers: [],
  })
  r.items.state.rows = [item('i1', 'hh_1'), item('i_s', 'hh_2')] as never
  r.nutrients.state.rows = [nutrient('n_old', 'hh_1'), nutrient('n_s', 'hh_2')] as never
  await reference.client.itemNutrient.create({ data: { itemId: 'i1', nutrientKey: 'iron' } })
  await reference.client.referenceOverride.create({
    data: { id: 'ov_old', householdId: 'hh_1', kind: 'effect', key: 'sleep', data: {}, baseRev: 1, updatedById: MGR },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const errorOf = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => ({
  code: res.errors?.[0]?.extensions?.code,
  reason: res.errors?.[0]?.extensions?.reason,
})

const COUNTS = 'referenceOverrides effects nutrients nutrientEffects itemNutrients skipped unknownKeys'
const CREATE = `mutation C($input: NutrientDataInput!) { bulkCreateNutrientData(input: $input) { ${COUNTS} } }`
const UPSERT = `mutation U($input: NutrientDataInput!) { bulkUpsertNutrientData(input: $input) { ${COUNTS} } }`

const en = (value: string) => [{ lang: 'en', value }]
const FILE = {
  referenceOverrides: [
    {
      id: 'ov_new',
      kind: 'nutrient',
      key: 'iron',
      names: en('My iron'),
      links: [{ url: 'https://example.org/iron' }, { url: 'http://insecure.example.org' }],
    },
    { id: 'ov_x', kind: 'nutrient', key: 'future-key', names: en('Future') },
    { id: 'ov_file', kind: 'effect', key: 'sleep', description: 'From the file' },
  ],
  effects: [{ id: 'e_new', names: en('Calm') }],
  nutrients: [
    { id: 'n_child', names: en('Child'), parentRef: 'h:n_new' },
    { id: 'n_new', names: en('New'), parentRef: 'b:polyphenols' },
    { id: 'n_old', names: en('Old from the file') },
    { id: 'n_orphan', names: en('Orphan'), parentRef: 'h:n_s' },
  ],
  nutrientEffects: [
    { id: 'ne_new', nutrientRef: 'h:n_new', effectRef: 'h:e_new', direction: 'lowers' },
    { id: 'ne_future', nutrientRef: 'b:future', effectRef: 'b:sleep', direction: 'lowers' },
    { id: 'ne_theirs', nutrientRef: 'h:n_s', effectRef: 'b:sleep', direction: 'lowers' },
    { id: 'ne_builtin', nutrientRef: 'b:epa-dha', effectRef: 'b:inflammation', direction: 'raises' },
  ],
  itemNutrients: [
    { itemId: 'i1', nutrientRef: 'h:n_new', amount: 3, unit: 'kg' },
    { itemId: 'i1', nutrientRef: 'b:iron', level: 'high' },
    { itemId: 'i_s', nutrientRef: 'b:iron' },
    { itemId: 'i1', nutrientRef: 'b:future' },
  ],
}

type NRow = { id: string; householdId: string; names: unknown; parentKey: string | null; parentId: string | null }
const nutrientRow = (id: string) => (r.nutrients.state.rows as unknown as NRow[]).find((n) => n.id === id)
const itemRows = () =>
  reference.state.itemNutrients.rows
    .filter((row) => row.itemId === 'i1')
    .map((row) => ({ n: row.nutrientKey ?? row.nutrientId, level: row.level, amount: row.amount, unit: row.unit }))
const snapshot = () =>
  JSON.stringify([
    r.nutrients.state.rows,
    r.effects.state.rows,
    reference.state.referenceOverrides.rows,
    reference.state.nutrientEffects.rows,
    reference.state.itemNutrients.rows,
  ])

beforeEach(seed)

describe('bulkCreateNutrientData (strategy skip)', () => {
  it('user can restore nutrient data from a backup; taken rows and unknown keys are skipped', async () => {
    const res = await run(CREATE, { input: FILE })

    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({
      bulkCreateNutrientData: {
        referenceOverrides: 1,
        effects: 1,
        nutrients: 3,
        nutrientEffects: 1,
        itemNutrients: 1,
        skipped: 9,
        unknownKeys: 3,
      },
    })
    // The version: only the replaced fields; the insecure link was dropped
    const iron = reference.state.referenceOverrides.rows.find((o) => o.key === 'iron')
    expect(iron).toMatchObject({ id: 'ov_new', householdId: 'hh_1', updatedById: MGR })
    expect(iron?.data).toEqual({ names: { en: 'My iron' }, links: [{ url: 'https://example.org/iron' }] })
    // The stored version of sleep is kept
    expect(reference.state.referenceOverrides.rows.find((o) => o.key === 'sleep')).toMatchObject({ id: 'ov_old', data: {} })
    // Parents: a later row of the file, a built-in key; another household's id is dropped
    expect(nutrientRow('n_child')).toMatchObject({ householdId: 'hh_1', parentId: 'n_new', parentKey: null })
    expect(nutrientRow('n_new')).toMatchObject({ parentId: null, parentKey: 'polyphenols' })
    expect(nutrientRow('n_orphan')).toMatchObject({ parentId: null, parentKey: null })
    expect(nutrientRow('n_old')?.names).toEqual({ en: 'n_old' })
    // One own link, and one new item row with the invalid unit dropped
    expect(reference.state.nutrientEffects.rows.map((l) => l.id)).toEqual(['ne_new'])
    expect(itemRows()).toEqual([
      { n: 'iron', level: 'contains', amount: null, unit: null },
      { n: 'n_new', level: 'contains', amount: 3, unit: null },
    ])
    // hh_2 is untouched
    expect(reference.state.itemNutrients.rows.filter((row) => row.itemId === 'i_s')).toEqual([])
  })
})

describe('bulkUpsertNutrientData (strategy replace)', () => {
  it('user can replace nutrient data from a backup', async () => {
    const res = await run(UPSERT, { input: FILE })

    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({
      bulkUpsertNutrientData: {
        referenceOverrides: 2,
        effects: 1,
        nutrients: 4,
        nutrientEffects: 1,
        itemNutrients: 2,
        skipped: 6,
        unknownKeys: 3,
      },
    })
    // The stored version of sleep is replaced, under its stored id
    const sleep = reference.state.referenceOverrides.rows.filter((o) => o.key === 'sleep')
    expect(sleep).toHaveLength(1)
    expect(sleep[0]).toMatchObject({ id: 'ov_old', data: { description: 'From the file' } })
    expect(nutrientRow('n_old')?.names).toEqual({ en: 'Old from the file' })
    expect(itemRows()).toEqual([
      { n: 'iron', level: 'high', amount: null, unit: null },
      { n: 'n_new', level: 'contains', amount: 3, unit: null },
    ])
  })

  it('a second upsert of the same file changes nothing more', async () => {
    await run(UPSERT, { input: FILE })
    const after = snapshot().replace(/"updatedAt":"[^"]*"/g, '')
    await run(UPSERT, { input: FILE })
    expect(snapshot().replace(/"updatedAt":"[^"]*"/g, '')).toBe(after)
  })
})

describe('the number of queries (the template path sends many item nutrients)', () => {
  it('reads each table once and writes the new item nutrients in one statement, whatever their number', async () => {
    // Given 10 more items, and a file with 3 built-in nutrients on each of
    // the 11 items (i1 already has iron), an own link and a household version
    const ids = Array.from({ length: 10 }, (_, i) => `x${i}`)
    r.items.state.rows.push(...(ids.map((id) => item(id, 'hh_1')) as never[]))
    const itemNutrients = ['i1', ...ids].flatMap((itemId) =>
      ['iron', 'protein', 'vitamin-c'].map((key) => ({ itemId, nutrientRef: `b:${key}`, level: 'high' })),
    )
    clearQueryLog(txLog)
    // When the template path upserts them
    const res = await run(UPSERT, {
      input: {
        referenceOverrides: [{ id: 'ov_new', kind: 'nutrient', key: 'protein', names: en('My protein') }],
        nutrientEffects: [{ id: 'ne_new', nutrientRef: 'h:n_old', effectRef: 'b:sleep', direction: 'lowers' }],
        itemNutrients,
      },
    })
    // Then all 33 rows are written: i1's iron is updated, 32 rows are new
    expect(res.errors).toBeUndefined()
    expect(res.data).toMatchObject({ bulkUpsertNutrientData: { itemNutrients: 33, nutrientEffects: 1, referenceOverrides: 1 } })
    expect(reference.state.itemNutrients.rows).toHaveLength(33)
    expect(itemRows()).toContainEqual({ n: 'iron', level: 'high', amount: null, unit: null })
    // And no query ran once per row: one read per table, one createMany
    const count = (call: string) => txLog.calls.filter((c) => c === call).length
    expect(count('itemNutrient.findFirst')).toBe(0)
    expect(count('nutrientEffect.findFirst')).toBe(0)
    expect(count('referenceOverride.findFirst')).toBe(0)
    expect(count('itemNutrient.create')).toBe(0)
    expect(count('itemNutrient.createMany')).toBe(1)
    expect(count('itemNutrient.updateMany')).toBe(1)
    expect(txLog.calls.length).toBeLessThanOrEqual(12)
  })

  it.each([
    ['bulkUpsertNutrientData', UPSERT, { itemNutrients: 2, skipped: 0 }, 'high'],
    ['bulkCreateNutrientData', CREATE, { itemNutrients: 1, skipped: 1 }, 'contains'],
  ])('a file with the same new item nutrient twice: %s keeps the right one', async (name, mutation, counts, level) => {
    // Given a file that names protein on i1 twice (i1 has no protein yet)
    const res = await run(mutation, {
      input: {
        itemNutrients: [
          { itemId: 'i1', nutrientRef: 'b:protein' },
          { itemId: 'i1', nutrientRef: 'b:protein', level: 'high' },
        ],
      },
    })
    // Then one protein row is stored: the upsert keeps the second, the create the first
    expect(res.errors).toBeUndefined()
    expect(res.data).toMatchObject({ [name]: counts })
    expect(itemRows().filter((row) => row.n === 'protein')).toEqual([{ n: 'protein', level, amount: null, unit: null }])
  })
})

describe('the good direction of an effect in a backup', () => {
  it.each([
    ['bulkCreateNutrientData', CREATE],
    ['bulkUpsertNutrientData', UPSERT],
  ])('user can restore the good direction of an own effect and of a household version (%s)', async (_, mutation) => {
    // Given a backup with an own effect that has a good direction, one that
    // has none, and a household version that turns a built-in good direction
    const res = await run(mutation, {
      input: {
        referenceOverrides: [{ id: 'ov_gd', kind: 'effect', key: 'tiredness', goodDirection: 'raises' }],
        effects: [
          { id: 'e_gd', names: en('Mood'), goodDirection: 'raises' },
          { id: 'e_none', names: en('Thirst') },
        ],
      },
    })
    expect(res.errors).toBeUndefined()

    // Then the read gives each one back
    const read = await run(`query { effects { ref goodDirection builtIn { goodDirection } } }`)
    const effects = (read.data as { effects: { ref: string; goodDirection: string | null }[] }).effects
    const byRef = (ref: string) => effects.find((e) => e.ref === ref)
    expect(byRef('h:e_gd')).toMatchObject({ goodDirection: 'raises' })
    expect(byRef('h:e_none')).toMatchObject({ goodDirection: null })
    expect(byRef('b:tiredness')).toEqual({
      ref: 'b:tiredness',
      goodDirection: 'raises',
      builtIn: { goodDirection: 'lowers' },
    })
  })

  it('a good direction on a nutrient version refuses the whole call', async () => {
    const before = snapshot()
    const res = await run(CREATE, {
      input: { referenceOverrides: [{ id: 'ov_bad', kind: 'nutrient', key: 'iron', goodDirection: 'lowers' }] },
    })
    expect(errorOf(res)).toEqual({ code: 'BAD_USER_INPUT', reason: 'REFERENCE_FIELD_INVALID' })
    expect(snapshot()).toBe(before)
  })
})

describe('the nutrient imports refuse a whole call', () => {
  for (const [name, query] of [
    ['bulkCreateNutrientData', CREATE],
    ['bulkUpsertNutrientData', UPSERT],
  ] as const) {
    it(`${name}: a household member is refused`, async () => {
      const before = snapshot()
      expect(errorOf(await run(query, { input: FILE }, MEM)).code).toBe('FORBIDDEN')
      expect(snapshot()).toBe(before)
    })

    it(`${name}: an id another household holds refuses the call, and nothing is written`, async () => {
      const before = snapshot()
      const res = await run(query, { input: { ...FILE, nutrients: [...FILE.nutrients, { id: 'n_s', names: en('Mine') }] } })
      expect(errorOf(res).code).toBe('FORBIDDEN')
      expect(snapshot()).toBe(before)
      expect(nutrientRow('n_s')?.householdId).toBe('hh_2')
    })

    it(`${name}: a row with no name, or a text over 1000 characters, refuses the call`, async () => {
      const before = snapshot()
      const noName = await run(query, { input: { effects: [{ id: 'e_x', names: [] }] } })
      expect(errorOf(noName).code).toBe('BAD_USER_INPUT')
      const long = await run(query, {
        input: { ...FILE, effects: [{ id: 'e_x', names: en('X'), description: 'x'.repeat(1001) }] },
      })
      expect(errorOf(long)).toEqual({ code: 'BAD_USER_INPUT', reason: 'TEXT_TOO_LONG' })
      expect(snapshot()).toBe(before)
    })
  }
})
