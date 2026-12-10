import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import type { NameSuggestionWorld } from '../test/nameSuggestionWorld.js'

// The review of name suggestions (catalog templates plan PR M1, task M1.3;
// design 9.3 and 9.4): `nameSuggestions`, `applyNames`,
// `rejectNameSuggestions`, `restoreNameSuggestions`.
//
// ── THE FIXTURE ──
//
// | Person | Household | Role |
// |---|---|---|
// | MGR | hh_1 | manager |
// | MEM | hh_1 | member |
// | OTTO | hh_2 | owner (a stranger) |
//
// hh_1: Milk (EN only), 豆漿 (TW only), the tag Dairy (EN only), the vendor
// Costco (EN only), an own nutrient (EN only). hh_2: Bread (EN only).

vi.mock('../lib/prisma.js', async () => {
  const { createNameSuggestionWorld } = await import('../test/nameSuggestionWorld.js')
  const n = createNameSuggestionWorld()
  return { prisma: { ...n.world.client, $n: n } }
})

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const n = (prisma as unknown as { $n: NameSuggestionWorld }).$n
const { world, suggestions } = n

const MGR = 'user_mgr'
const MEM = 'user_mem'
const OTTO = 'user_otto'
const DAY = 24 * 60 * 60 * 1000

function seed() {
  n.resetAll()
  world.seedHouseholds({
    households: [householdRow('hh_1', MGR), householdRow('hh_2', OTTO)],
    householdMembers: [
      householdMemberRow('hh_1', MGR, 'manager'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', OTTO, 'owner'),
    ],
    locationMembers: [],
  })
  world.setActiveHousehold(MGR, 'hh_1')
  world.setActiveHousehold(MEM, 'hh_1')
  world.setActiveHousehold(OTTO, 'hh_2')
  n.addRow('item', {
    id: 'milk',
    householdId: 'hh_1',
    name: 'Milk',
    names: { en: 'Milk' },
    packageUnit: 'bottle',
    packageUnitNames: { en: 'bottle' },
  })
  n.addRow('item', { id: 'soy', householdId: 'hh_1', name: '豆漿', names: { tw: '豆漿' } })
  n.addRow('tag', { id: 'dairy', householdId: 'hh_1', name: 'Dairy', names: { en: 'Dairy' } })
  n.addRow('vendor', { id: 'costco', householdId: 'hh_1', name: 'Costco', names: { en: 'Costco' } })
  n.addRow('nutrient', { id: 'nut_1', householdId: 'hh_1', names: { en: 'Mine' } })
  n.addRow('item', { id: 'bread', householdId: 'hh_2', name: 'Bread', names: { en: 'Bread' } })
}

async function suggest(row: Record<string, unknown>) {
  return suggestions.client.create({
    data: { householdId: 'hh_1', field: 'names', lang: 'tw', source: 'mcp', suggestedById: 'user_agent', ...row },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const APPLY = `mutation A($fills: [NameFillInput!]!) { applyNames(fills: $fills) { filled skipped } }`
const LIST = `query L($state: NameSuggestionState) {
  nameSuggestions(state: $state) { id kind targetId field lang text source state rejectedAt suggestedBy { userId } }
}`
const REJECT = `mutation R($ids: [ID!]!) { rejectNameSuggestions(ids: $ids) }`
const RESTORE = `mutation S($ids: [ID!]!) { restoreNameSuggestions(ids: $ids) }`

const activity = () => world.households.state.householdActivities

beforeEach(() => {
  seed()
})

describe('applyNames', () => {
  it('user can fill an empty TW name: the EN name stays, the mirror stays EN, and the suggestion goes', async () => {
    // Given a pending TW suggestion for Milk
    const s = await suggest({ itemId: 'milk', text: '牛奶' })
    // When the manager approves it
    const res = await run(APPLY, {
      fills: [{ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶', suggestionId: s.id }],
    })
    // Then the map has both names, the mirror is the EN one, and the row is gone
    expect(res.errors).toBeUndefined()
    expect(res.data?.applyNames).toEqual({ filled: 1, skipped: [] })
    expect(n.rowOf('item', 'milk')).toMatchObject({ names: { en: 'Milk', tw: '牛奶' }, name: 'Milk' })
    expect(suggestions.state.rows).toEqual([])
    // And one NAMES_FILLED row with the count
    expect(activity()).toHaveLength(1)
    expect(activity()[0]).toMatchObject({ householdId: 'hh_1', actorId: MGR, action: 'NAMES_FILLED', details: { count: 1 } })
  })

  it('user can fill an empty EN name of a TW-only row, a unit, a vendor and an own nutrient', async () => {
    const res = await run(APPLY, {
      fills: [
        { kind: 'item', targetId: 'soy', field: 'names', lang: 'en', text: 'Soy milk' },
        { kind: 'item', targetId: 'milk', field: 'packageUnitNames', lang: 'tw', text: '瓶' },
        { kind: 'vendor', targetId: 'costco', field: 'names', lang: 'tw', text: '好市多' },
        { kind: 'nutrient', targetId: 'nut_1', field: 'names', lang: 'tw', text: '我的' },
      ],
    })
    expect(res.errors).toBeUndefined()
    expect(res.data?.applyNames).toEqual({ filled: 4, skipped: [] })
    // The mirror follows mirrorName (EN first): it becomes the new EN name.
    expect(n.rowOf('item', 'soy')).toMatchObject({ names: { en: 'Soy milk', tw: '豆漿' }, name: 'Soy milk' })
    expect(n.rowOf('item', 'milk')).toMatchObject({ packageUnitNames: { en: 'bottle', tw: '瓶' }, packageUnit: 'bottle' })
    expect(n.rowOf('vendor', 'costco')).toMatchObject({ names: { en: 'Costco', tw: '好市多' } })
    // An own nutrient has no mirror column.
    expect(n.rowOf('nutrient', 'nut_1')).toEqual(expect.objectContaining({ names: { en: 'Mine', tw: '我的' } }))
    expect(n.rowOf('nutrient', 'nut_1')).not.toHaveProperty('name')
  })

  it('never changes a filled language: a row filled before the call is skipped, and its suggestion is deleted', async () => {
    // Given someone filled Milk's TW name by hand after the suggestion came
    const s = await suggest({ itemId: 'milk', text: '牛奶' })
    const milk = n.rowOf('item', 'milk')
    if (milk) milk.names = { en: 'Milk', tw: '鮮奶' }
    // When the manager approves the old suggestion
    const res = await run(APPLY, {
      fills: [{ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶', suggestionId: s.id }],
    })
    // Then nothing is written, the id is skipped, and the stale row is gone
    expect(res.data?.applyNames).toEqual({ filled: 0, skipped: [s.id] })
    expect(n.rowOf('item', 'milk')).toMatchObject({ names: { en: 'Milk', tw: '鮮奶' } })
    expect(suggestions.state.rows).toEqual([])
    expect(activity()).toEqual([])
  })

  it('skips a deleted row, and refuses an id of another household', async () => {
    const gone = await run(APPLY, { fills: [{ kind: 'item', targetId: 'nope', field: 'names', lang: 'tw', text: 'x' }] })
    expect(gone.errors).toBeUndefined()
    expect(gone.data?.applyNames).toEqual({ filled: 0, skipped: ['nope'] })
    const foreign = await run(APPLY, {
      fills: [{ kind: 'item', targetId: 'bread', field: 'names', lang: 'tw', text: '麵包' }],
    })
    expect(foreign.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(n.rowOf('item', 'bread')).toMatchObject({ names: { en: 'Bread' } })
  })

  it('refuses a unit field on a tag, an unknown language, a text with a line break, and more than 500 fills', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ kind: 'tag', targetId: 'dairy', field: 'packageUnitNames', lang: 'tw', text: '瓶' }, 'FIELD_NOT_ON_KIND'],
      [{ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'fr', text: 'Laitier' }, 'UNKNOWN_NAME_LANGUAGE'],
      [{ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳\n製品' }, 'NAME_TEXT_INVALID'],
    ]
    for (const [fill, reason] of cases) {
      const res = await run(APPLY, { fills: [fill] })
      expect(res.errors?.[0]?.extensions, reason).toMatchObject({ code: 'BAD_USER_INPUT', reason })
    }
    const many = Array.from({ length: 501 }, () => ({ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳製品' }))
    const res = await run(APPLY, { fills: many })
    expect(res.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TOO_MANY_FILLS' })
    expect(n.rowOf('tag', 'dairy')).toMatchObject({ names: { en: 'Dairy' } })
  })

  it('household member cannot apply names', async () => {
    const res = await run(APPLY, { fills: [{ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳製品' }] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(n.rowOf('tag', 'dairy')).toMatchObject({ names: { en: 'Dairy' } })
  })

  it('two fills of one row in one call build on each other', async () => {
    const res = await run(APPLY, {
      fills: [
        { kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳製品' },
        { kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '奶類' },
      ],
    })
    expect(res.data?.applyNames).toEqual({ filled: 1, skipped: ['dairy'] })
    expect(n.rowOf('tag', 'dairy')).toMatchObject({ names: { en: 'Dairy', tw: '乳製品' } })
  })
})

describe('nameSuggestions', () => {
  it('household member can read the list; a pending row whose language is filled now is hidden', async () => {
    await suggest({ itemId: 'milk', text: '牛奶' })
    await suggest({ tagId: 'dairy', text: '乳製品' })
    const dairy = n.rowOf('tag', 'dairy')
    if (dairy) dairy.names = { en: 'Dairy', tw: '奶類' }
    const res = await run(LIST, {}, MEM)
    expect(res.errors).toBeUndefined()
    expect(res.data?.nameSuggestions).toEqual([
      expect.objectContaining({ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶', state: 'pending' }),
    ])
  })

  it('shows rejected rows of the last 30 days only, and never another household', async () => {
    const now = Date.now()
    await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date(now - 29 * DAY) })
    await suggest({ tagId: 'dairy', text: '乳製品', state: 'rejected', rejectedAt: new Date(now - 31 * DAY) })
    await suggest({ householdId: 'hh_2', itemId: 'bread', text: '麵包' })
    const rejected = await run(LIST, { state: 'rejected' })
    expect((rejected.data?.nameSuggestions as { targetId: string }[]).map((r) => r.targetId)).toEqual(['milk'])
    const pending = await run(LIST, {})
    expect(pending.data?.nameSuggestions).toEqual([])
  })
})

describe('rejectNameSuggestions and restoreNameSuggestions', () => {
  it('user can reject a suggestion and restore it', async () => {
    const s = await suggest({ itemId: 'milk', text: '牛奶' })
    const rejected = await run(REJECT, { ids: [s.id] })
    expect(rejected.data?.rejectNameSuggestions).toBe(1)
    expect(suggestions.state.rows[0]).toMatchObject({ state: 'rejected', rejectedAt: expect.any(Date) })
    const restored = await run(RESTORE, { ids: [s.id] })
    expect(restored.data?.restoreNameSuggestions).toBe(1)
    expect(suggestions.state.rows[0]).toMatchObject({ state: 'pending', rejectedAt: null })
  })

  it('restore deletes a row whose language was filled in the meantime', async () => {
    const s = await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date() })
    const milk = n.rowOf('item', 'milk')
    if (milk) milk.names = { en: 'Milk', tw: '鮮奶' }
    const res = await run(RESTORE, { ids: [s.id] })
    expect(res.data?.restoreNameSuggestions).toBe(0)
    expect(suggestions.state.rows).toEqual([])
  })

  it('every write deletes rejected rows older than 30 days, and keeps a 29-day one', async () => {
    const now = Date.now()
    await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date(now - 29 * DAY) })
    await suggest({ tagId: 'dairy', text: '乳製品', state: 'rejected', rejectedAt: new Date(now - 31 * DAY) })
    // A reject of an id that is not there still runs the delete.
    await run(REJECT, { ids: ['nope'] })
    expect(suggestions.state.rows.map((r) => r.itemId ?? r.tagId)).toEqual(['milk'])
  })

  it('household member cannot reject or restore; another household id is untouched', async () => {
    const s = await suggest({ itemId: 'milk', text: '牛奶' })
    const asMember = await run(REJECT, { ids: [s.id] }, MEM)
    expect(asMember.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    const other = await suggest({ householdId: 'hh_2', itemId: 'bread', text: '麵包' })
    const res = await run(REJECT, { ids: [other.id] })
    expect(res.data?.rejectNameSuggestions).toBe(0)
    expect(suggestions.state.rows.every((r) => r.state === 'pending')).toBe(true)
  })

  it('a catalog row delete takes its suggestions (the cascade)', async () => {
    await suggest({ itemId: 'milk', text: '牛奶' })
    n.deleteTarget('item', ['milk'])
    expect(suggestions.state.rows).toEqual([])
  })
})
