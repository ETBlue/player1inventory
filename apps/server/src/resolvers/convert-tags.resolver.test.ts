import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// `convertTagsToNutrients` (catalog templates plan PR N1c-2, task N1c.4;
// design 10.8).
//
// ── THE FIXTURE ──
//
// | Person   | Household role |
// |----------|----------------|
// | MGR      | hh_1 manager   |
// | MEM      | hh_1 member    |
// | STRANGER | hh_2 owner     |
//
// hh_1 tags and their items:
//
// | Tag | Items | Used for |
// |---|---|---|
// | `t_e` "Tocopherols (Vitamin E)" | i1, i2 | convert to b:vitamin-e |
// | `t_c` "Ascorbic Acid" | i1 | convert to b:vitamin-c with "Keep my name" |
// | `t_poly` "polyphenols & Flavonoids" | i2 | own nutrient |
// | `t_keep` "Refined Carbs" | i3 | keep |
// | `t_empty` | none | delete |
// | `t_busy` | i3 | delete: skipped (it has items) |
//
// `i2` already has a `declined` row for b:vitamin-e, so the conversion must
// not make a second row for it. hh_2: tag `t_s` on item `i_s`.

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const r = createReferenceWorld()
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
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
const tag = (id: string, householdId: string, en: string, parentId: string | null = null) => ({
  id,
  householdId,
  name: en,
  names: { en },
  description: null,
  typeId: householdId === 'hh_1' ? 'tt_comp' : 'tt_s',
  parentId,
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
  r.items.state.rows = [item('i1', 'hh_1'), item('i2', 'hh_1'), item('i3', 'hh_1'), item('i_s', 'hh_2')] as never
  r.tags.state.rows = [
    tag('t_e', 'hh_1', 'Tocopherols (Vitamin E)'),
    tag('t_c', 'hh_1', 'Ascorbic Acid'),
    tag('t_poly', 'hh_1', 'polyphenols & Flavonoids'),
    tag('t_keep', 'hh_1', 'Refined Carbs'),
    tag('t_empty', 'hh_1', 'TEST'),
    tag('t_busy', 'hh_1', 'Busy'),
    tag('t_s', 'hh_2', 'Theirs'),
  ] as never
  await reference.client.itemTag.createMany({
    data: [
      { itemId: 'i1', tagId: 't_e' },
      { itemId: 'i2', tagId: 't_e' },
      { itemId: 'i1', tagId: 't_c' },
      { itemId: 'i2', tagId: 't_poly' },
      { itemId: 'i3', tagId: 't_keep' },
      { itemId: 'i3', tagId: 't_busy' },
      { itemId: 'i_s', tagId: 't_s' },
    ],
  })
  await reference.client.itemNutrient.create({ data: { itemId: 'i2', nutrientKey: 'vitamin-e', level: 'declined' } })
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

const CONVERT = `mutation C($input: TagConversionInput!) {
  convertTagsToNutrients(input: $input) { converted created deleted skipped }
}`

const ROWS = [
  { tagId: 't_e', action: 'convert', nutrientRef: 'b:vitamin-e' },
  { tagId: 't_c', action: 'convert', nutrientRef: 'b:vitamin-c', names: [{ lang: 'en', value: 'Ascorbic Acid' }] },
  { tagId: 't_poly', action: 'own', names: [{ lang: 'en', value: 'polyphenols & Flavonoids' }] },
  { tagId: 't_keep', action: 'keep' },
  { tagId: 't_empty', action: 'delete' },
  { tagId: 't_busy', action: 'delete' },
]

const tagIds = () => (r.tags.state.rows as unknown as { id: string }[]).map((t) => t.id).sort()
const nutrientsOf = (itemId: string) =>
  reference.state.itemNutrients.rows
    .filter((row) => row.itemId === itemId)
    .map((row) => `${row.nutrientKey ?? `h:${row.nutrientId}`}=${row.level}`)
    .sort()
const ownNutrients = () => r.nutrients.state.rows as unknown as { id: string; householdId: string; names: unknown }[]
const activity = () => world.households.state.householdActivities as unknown as { action: string; details: unknown }[]

beforeEach(seed)

describe('convertTagsToNutrients', () => {
  it('user can turn composition tags into nutrients', async () => {
    // When the manager confirms the conversion
    const res = await run(CONVERT, { input: { rows: ROWS } })

    // Then the converted and own tags became item nutrient links, the empty
    // tag is gone, the kept tag and the busy tag stay
    expect(res.errors).toBeUndefined()
    expect(res.data).toEqual({ convertTagsToNutrients: { converted: 3, created: 1, deleted: 4, skipped: ['t_busy'] } })
    const own = ownNutrients()
    expect(own).toHaveLength(1)
    expect(own[0]).toMatchObject({ householdId: 'hh_1', names: { en: 'polyphenols & Flavonoids' } })
    expect(nutrientsOf('i1')).toEqual(['vitamin-c=contains', 'vitamin-e=contains'])
    // i2's declined row is kept, not doubled
    expect(nutrientsOf('i2')).toEqual([`h:${own[0]?.id}=contains`, 'vitamin-e=declined'])
    expect(nutrientsOf('i3')).toEqual([])
    expect(tagIds()).toEqual(['t_busy', 't_keep', 't_s'])
    // The tag links of the converted tags went with them
    expect(reference.state.itemTags.rows.filter((link) => link.itemId === 'i1')).toEqual([])
  })

  it('"Keep my name" writes a household version with only the names', async () => {
    await run(CONVERT, { input: { rows: ROWS } })

    const versions = reference.state.referenceOverrides.rows
    expect(versions).toHaveLength(1)
    expect(versions[0]).toMatchObject({ householdId: 'hh_1', kind: 'nutrient', key: 'vitamin-c', hidden: false })
    expect(versions[0]?.data).toEqual({ names: { en: 'Ascorbic Acid' } })
  })

  it('"Keep my name" keeps the other fields of an existing household version', async () => {
    // Given a household version of vitamin C with a description
    await reference.client.referenceOverride.create({
      data: {
        id: 'ov_1',
        householdId: 'hh_1',
        kind: 'nutrient',
        key: 'vitamin-c',
        data: { description: 'Our note' },
        baseRev: 1,
        updatedById: MGR,
      },
    })

    await run(CONVERT, { input: { rows: ROWS } })

    const versions = reference.state.referenceOverrides.rows
    expect(versions).toHaveLength(1)
    expect(versions[0]?.data).toEqual({ names: { en: 'Ascorbic Acid' }, description: 'Our note' })
  })

  it('records one NUTRIENTS_CONVERTED row, and a second run finds only the work that is left', async () => {
    await run(CONVERT, { input: { rows: ROWS } })
    expect(activity().map((a) => a.action)).toEqual(['NUTRIENTS_CONVERTED'])
    expect(activity()[0]?.details).toEqual({ converted: 3, created: 1, deleted: 4 })

    // When the same rows are sent again
    const again = await run(CONVERT, { input: { rows: ROWS } })

    // Then the gone tags are skipped, nothing more is written, and no
    // second activity row is recorded
    expect(again.data).toEqual({
      convertTagsToNutrients: { converted: 0, created: 0, deleted: 0, skipped: ['t_e', 't_c', 't_poly', 't_empty', 't_busy'] },
    })
    expect(ownNutrients()).toHaveLength(1)
    expect(activity()).toHaveLength(1)
  })

  it('runs in one transaction: a failing item link write keeps every tag', async () => {
    // Given the SECOND item link write fails (t_c), after t_e was converted
    // and deleted. A first-write failure could not tell a transaction from
    // none: nothing would be written yet either way.
    const real = prisma.itemNutrient.createMany
    vi.spyOn(prisma.itemNutrient, 'createMany')
      .mockImplementationOnce(real)
      .mockRejectedValueOnce(new Error('boom'))

    const res = await run(CONVERT, { input: { rows: ROWS } })

    // Then nothing changed: the tags, their links, no own nutrient, no activity
    expect(res.errors).toBeDefined()
    expect(tagIds()).toEqual(['t_busy', 't_c', 't_e', 't_empty', 't_keep', 't_poly', 't_s'])
    expect(reference.state.itemTags.rows).toHaveLength(7)
    expect(ownNutrients()).toEqual([])
    expect(activity()).toEqual([])
  })

  it("refuses another household's tag, a member, and broken rows, and writes nothing", async () => {
    const theirs = await run(CONVERT, { input: { rows: [{ tagId: 't_s', action: 'convert', nutrientRef: 'b:iron' }] } })
    expect(errorOf(theirs).code).toBe('FORBIDDEN')
    expect(errorOf(await run(CONVERT, { input: { rows: ROWS } }, MEM)).code).toBe('FORBIDDEN')
    const bad: Record<string, unknown>[] = [
      { tagId: 't_e', action: 'convert' },
      { tagId: 't_e', action: 'own' },
      { tagId: 't_e', action: 'keep', nutrientRef: 'b:iron' },
      { tagId: 't_e', action: 'convert', nutrientRef: 'h:nut_x', names: [{ lang: 'en', value: 'X' }] },
    ]
    for (const row of bad) {
      expect(errorOf(await run(CONVERT, { input: { rows: [row] } })).code).toBe('BAD_USER_INPUT')
    }
    expect(errorOf(await run(CONVERT, { input: { rows: [{ tagId: 't_e', action: 'convert', nutrientRef: 'b:no-such' }] } }))).toEqual({
      code: 'BAD_USER_INPUT',
      reason: 'REFERENCE_KEY_UNKNOWN',
    })
    expect(
      errorOf(await run(CONVERT, { input: { rows: [{ tagId: 't_e', action: 'keep' }, { tagId: 't_e', action: 'keep' }] } })),
    ).toEqual({ code: 'BAD_USER_INPUT', reason: 'DUPLICATE_TAG' })
    const many = Array.from({ length: 201 }, (_, i) => ({ tagId: `t_${i}`, action: 'keep' }))
    expect(errorOf(await run(CONVERT, { input: { rows: many } }))).toEqual({ code: 'BAD_USER_INPUT', reason: 'TOO_MANY_IDS' })
    expect(tagIds()).toEqual(['t_busy', 't_c', 't_e', 't_empty', 't_keep', 't_poly', 't_s'])
    expect(reference.state.itemNutrients.rows).toHaveLength(1)
  })
})
