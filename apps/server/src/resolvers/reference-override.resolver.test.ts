import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { ReferenceWorld } from '../test/referenceWorld.js'

// Household versions of built-in rows (catalog templates plan PR N1c-1, task
// N1c.1; design 10.2.2 to 10.2.4): `setReferenceOverride`,
// `keepReferenceOverride`, `restoreReference`.
//
// ── THE FIXTURE ──
//
// | Person   | Household role |
// |----------|----------------|
// | OWNER    | hh_1 owner     |
// | MGR      | hh_1 manager   |
// | MEM      | hh_1 member    |
// | STRANGER | hh_2 owner     |
//
// hh_2 holds its own version of `vitamin-c`, so a write in hh_1 that is not
// scoped to hh_1 would change or delete it. Every built-in rev is 1 today, so
// a version seeded with `baseRev: 0` is "older than the built-in row".

vi.mock('../lib/prisma.js', async () => {
  const { createReferenceWorld } = await import('../test/referenceWorld.js')
  const r = createReferenceWorld()
  return { prisma: { ...r.world.client, $r: r } }
})

import { prisma } from '../lib/prisma.js'
import { builtInRowOf } from '../lib/referenceOverride.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const r = (prisma as unknown as { $r: ReferenceWorld }).$r
const { world, reference } = r

const OWNER = 'user_owner'
const MGR = 'user_mgr'
const MEM = 'user_mem'
const STRANGER = 'user_s'

async function seed() {
  world.reset()
  r.resetReference()
  world.seedHouseholds({
    households: [householdRow('hh_1', OWNER), householdRow('hh_2', STRANGER)],
    householdMembers: [
      householdMemberRow('hh_1', OWNER, 'owner'),
      householdMemberRow('hh_1', MGR, 'manager'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', STRANGER, 'owner'),
    ],
    locationMembers: [],
  })
  await reference.client.referenceOverride.create({
    data: {
      id: 'ro_s',
      householdId: 'hh_2',
      kind: 'nutrient',
      key: 'vitamin-c',
      data: { names: { en: 'Theirs' } },
      baseRev: 0,
      updatedById: STRANGER,
    },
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

const SET = `mutation S($input: ReferenceOverrideInput!) {
  setReferenceOverride(input: $input) {
    kind key
    nutrient { ref origin names { lang value } description { lang value } builtInChangedSince builtIn { rev } }
    effect { ref origin }
    nutrientEffect { ref origin direction hidden evidence }
  }
}`
const KEEP = `mutation K($kind: ReferenceKind!, $key: String!) { keepReferenceOverride(kind: $kind, key: $key) }`
const RESTORE = `mutation R($kind: ReferenceKind!, $key: String!) { restoreReference(kind: $kind, key: $key) }`
const NUTRIENTS = `query { nutrients { ref origin names { lang value } builtInChangedSince } }`

const versions = (householdId: string) =>
  reference.state.referenceOverrides.rows.filter((row) => row.householdId === householdId)
const activity = () => world.households.state.householdActivities

function defined<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error('expected a value')
  return value
}

const vitaminC = defined(builtInRowOf('nutrient', 'vitamin-c'))

beforeEach(seed)

describe('setReferenceOverride', () => {
  it('household member cannot make a household version (FORBIDDEN), and nothing is written', async () => {
    const res = await run(SET, { input: { kind: 'nutrient', key: 'vitamin-c', names: [{ lang: 'en', value: 'C' }] } }, MEM)
    expect(errorOf(res).code).toBe('FORBIDDEN')
    expect(versions('hh_1')).toEqual([])
    expect(activity()).toEqual([])
  })

  it('user can make a household version: only the replaced field is stored, against the built-in rev', async () => {
    // Given a manager who replaces only the English name of vitamin C
    const res = await run(SET, {
      input: { kind: 'nutrient', key: 'vitamin-c', names: [{ lang: 'en', value: 'Ascorbic acid' }] },
    })
    expect(res.errors).toBeUndefined()

    // Then one row holds ONLY the names, so a later change of the built-in
    // description, links or limits still reaches this household
    const [row] = versions('hh_1')
    expect(Object.keys(defined(row).data as object)).toEqual(['names'])
    expect(row).toMatchObject({ kind: 'nutrient', key: 'vitamin-c', baseRev: vitaminC.rev, updatedById: MGR })

    // And the answer is the merged row: the household name, the built-in description
    const answer = (res.data as { setReferenceOverride: { nutrient: Record<string, unknown> } }).setReferenceOverride
    expect(answer.nutrient).toMatchObject({
      ref: 'b:vitamin-c',
      origin: 'household',
      names: [{ lang: 'en', value: 'Ascorbic acid' }],
      builtInChangedSince: false,
      builtIn: { rev: vitaminC.rev },
    })
    expect((answer.nutrient.description as unknown[]).length).toBe(2)

    // And one activity row, written in the same transaction
    expect(activity()).toHaveLength(1)
    expect(activity()[0]).toMatchObject({
      householdId: 'hh_1',
      actorId: MGR,
      action: 'REFERENCE_OVERRIDDEN',
      details: { kind: 'nutrient', key: 'vitamin-c' },
    })
    // The other household's version is untouched
    expect(versions('hh_2')).toHaveLength(1)
    expect(defined(versions('hh_2')[0]).data).toEqual({ names: { en: 'Theirs' } })
  })

  it('user can edit a household version: the same row, and its baseRev stays', async () => {
    await reference.client.referenceOverride.create({
      data: { id: 'ro_1', householdId: 'hh_1', kind: 'nutrient', key: 'vitamin-c', data: {}, baseRev: 0, updatedById: OWNER },
    })
    const res = await run(SET, {
      input: { kind: 'nutrient', key: 'vitamin-c', names: [{ lang: 'tw', value: '抗壞血酸' }] },
    })
    expect(res.errors).toBeUndefined()
    expect(versions('hh_1')).toHaveLength(1)
    expect(versions('hh_1')[0]).toMatchObject({ id: 'ro_1', baseRev: 0, data: { names: { tw: '抗壞血酸' } } })
    const answer = (res.data as { setReferenceOverride: { nutrient: { builtInChangedSince: boolean } } })
      .setReferenceOverride.nutrient
    expect(answer.builtInChangedSince).toBe(true)
  })

  it('user can choose a good direction for a built-in effect: it wins over the built-in one, which stays beside it', async () => {
    // Given a manager who turns the good direction of inflammatory markers
    const GD_SET = `mutation S($input: ReferenceOverrideInput!) {
      setReferenceOverride(input: $input) { effect { ref origin goodDirection builtIn { goodDirection } } }
    }`
    const res = await run(GD_SET, { input: { kind: 'effect', key: 'inflammation', goodDirection: 'raises' } })
    expect(res.errors).toBeUndefined()

    // Then the version stores only the good direction
    expect(versions('hh_1')[0]).toMatchObject({ kind: 'effect', key: 'inflammation', data: { goodDirection: 'raises' } })

    // And every read gives the household value, with the built-in value beside it
    const read = await run(`query { effects { ref goodDirection builtIn { goodDirection } } }`)
    const effects = (read.data as { effects: { ref: string; goodDirection: string | null }[] }).effects
    expect(effects.find((e) => e.ref === 'b:inflammation')).toEqual({
      ref: 'b:inflammation',
      goodDirection: 'raises',
      builtIn: { goodDirection: 'lowers' },
    })
    // And an effect with no version gives the built-in value
    expect(effects.find((e) => e.ref === 'b:bowel-regularity')).toEqual({
      ref: 'b:bowel-regularity',
      goodDirection: 'raises',
      builtIn: null,
    })
  })

  it('user can hide a built-in link for the household', async () => {
    const res = await run(SET, { input: { kind: 'nutrientEffect', key: 'caffeine>sleep', hidden: true } })
    expect(res.errors).toBeUndefined()
    expect(versions('hh_1')[0]).toMatchObject({ kind: 'nutrientEffect', hidden: true, data: {} })
    const link = (res.data as { setReferenceOverride: { nutrientEffect: Record<string, unknown> } })
      .setReferenceOverride.nutrientEffect
    expect(link).toMatchObject({ ref: 'b:caffeine>sleep', origin: 'household', hidden: true })
  })

  it('refuses an unknown key, and a field the kind cannot replace', async () => {
    const unknown = await run(SET, { input: { kind: 'nutrient', key: 'unobtainium', names: [{ lang: 'en', value: 'U' }] } })
    expect(errorOf(unknown)).toEqual({ code: 'BAD_USER_INPUT', reason: 'REFERENCE_KEY_UNKNOWN' })
    // An effect key is not a nutrient key
    const otherKind = await run(SET, { input: { kind: 'nutrient', key: 'inflammation' } })
    expect(errorOf(otherKind).reason).toBe('REFERENCE_KEY_UNKNOWN')
    const field = await run(SET, { input: { kind: 'effect', key: 'sleep', direction: 'lowers' } })
    expect(errorOf(field)).toEqual({ code: 'BAD_USER_INPUT', reason: 'REFERENCE_FIELD_INVALID' })
    expect(versions('hh_1')).toEqual([])
    expect(activity()).toEqual([])
  })
})

describe('keepReferenceOverride', () => {
  it('user can keep the household version: baseRev becomes the built-in rev', async () => {
    await reference.client.referenceOverride.create({
      data: { householdId: 'hh_1', kind: 'nutrient', key: 'vitamin-c', data: { names: { en: 'C' } }, baseRev: 0, updatedById: OWNER },
    })
    const res = await run(KEEP, { kind: 'nutrient', key: 'vitamin-c' })
    expect(res.data).toEqual({ keepReferenceOverride: true })
    expect(defined(versions('hh_1')[0]).baseRev).toBe(vitaminC.rev)
    // The other household's old version is not kept for it
    expect(defined(versions('hh_2')[0]).baseRev).toBe(0)
    const read = await run(NUTRIENTS)
    const row = (read.data as { nutrients: { ref: string; builtInChangedSince: boolean }[] }).nutrients.find(
      (n) => n.ref === 'b:vitamin-c',
    )
    expect(row?.builtInChangedSince).toBe(false)
    // Keep records nothing: the value in force did not change
    expect(activity()).toEqual([])
  })

  it('answers false when the household has no version', async () => {
    const res = await run(KEEP, { kind: 'nutrient', key: 'vitamin-c' })
    expect(res.data).toEqual({ keepReferenceOverride: false })
    expect(defined(versions('hh_2')[0]).baseRev).toBe(0)
  })
})

describe('restoreReference', () => {
  it('user can restore the built-in value: the version is deleted and the restore is logged', async () => {
    await reference.client.referenceOverride.create({
      data: { householdId: 'hh_1', kind: 'nutrient', key: 'vitamin-c', data: { names: { en: 'C' } }, baseRev: 1, updatedById: OWNER },
    })
    const res = await run(RESTORE, { kind: 'nutrient', key: 'vitamin-c' })
    expect(res.data).toEqual({ restoreReference: true })
    expect(versions('hh_1')).toEqual([])
    // Only hh_1's version went
    expect(versions('hh_2')).toHaveLength(1)
    expect(activity()).toHaveLength(1)
    expect(activity()[0]).toMatchObject({ action: 'REFERENCE_RESTORED', details: { kind: 'nutrient', key: 'vitamin-c' } })
    // And the read shows the built-in row again
    const read = await run(NUTRIENTS)
    const row = (read.data as { nutrients: { ref: string; origin: string }[] }).nutrients.find((n) => n.ref === 'b:vitamin-c')
    expect(row?.origin).toBe('builtIn')
  })

  it('answers false and logs nothing when there is no version', async () => {
    const res = await run(RESTORE, { kind: 'nutrient', key: 'vitamin-c' })
    expect(res.data).toEqual({ restoreReference: false })
    expect(activity()).toEqual([])
  })

  it('household member cannot restore (FORBIDDEN)', async () => {
    await reference.client.referenceOverride.create({
      data: { householdId: 'hh_1', kind: 'nutrient', key: 'vitamin-c', data: {}, baseRev: 1, updatedById: OWNER },
    })
    const res = await run(RESTORE, { kind: 'nutrient', key: 'vitamin-c' }, MEM)
    expect(errorOf(res).code).toBe('FORBIDDEN')
    expect(versions('hh_1')).toHaveLength(1)
  })
})
