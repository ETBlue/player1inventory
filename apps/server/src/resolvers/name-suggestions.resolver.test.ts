import { ApolloServer } from '@apollo/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import type { NameSuggestionWorld } from '../test/nameSuggestionWorld.js'

// The review of name suggestions (catalog templates plan PR M1, task M1.3;
// design 9.3 and 9.4): `nameSuggestions`, `applyNames`,
// `rejectNameSuggestions`, `restoreNameSuggestions`; and since plan PR M1b
// `deleteNameSuggestions`, `rejectedNameProposals`, `rejectNameProposals`,
// `restoreNameProposals`.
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

const hooks = vi.hoisted(() => ({ log: { calls: [] as string[], options: [] as unknown[] } }))

vi.mock('../lib/prisma.js', async () => {
  const { createNameSuggestionWorld } = await import('../test/nameSuggestionWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const n = createNameSuggestionWorld()
  n.world.extend({ $transaction: countingTransaction(n.world.client.$transaction, hooks.log) })
  return { prisma: { ...n.world.client, $n: n } }
})

import { prisma } from '../lib/prisma.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { clearQueryLog } from '../test/countQueries.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const n = (prisma as unknown as { $n: NameSuggestionWorld }).$n
const { world, suggestions, rejections } = n

const MGR = 'user_mgr'
const MEM = 'user_mem'
const OTTO = 'user_otto'
const DAY = 24 * 60 * 60 * 1000

function seed() {
  clearQueryLog(hooks.log)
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
const DELETE = `mutation D($ids: [ID!]!) { deleteNameSuggestions(ids: $ids) }`
const PROPOSALS = `query P { rejectedNameProposals { id kind targetId field lang text rejectedAt rejectedBy { userId isMe } } }`
const REJECT_PROPOSALS = `mutation RP($proposals: [NameProposalInput!]!) { rejectNameProposals(proposals: $proposals) }`
const RESTORE_PROPOSALS = `mutation SP($ids: [ID!]!) { restoreNameProposals(ids: $ids) }`

async function rejectProposal(row: Record<string, unknown>) {
  return rejections.client.create({
    data: { householdId: 'hh_1', field: 'names', lang: 'tw', rejectedById: MGR, ...row },
  })
}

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

  it('filling a slot deletes its pending row and keeps its rejected rows (option A)', async () => {
    // Given Milk TW: two rejected rows and a pending one; Costco TW: one pending
    const no1 = await suggest({ itemId: 'milk', text: '奶', state: 'rejected', rejectedAt: new Date() })
    const no2 = await suggest({ itemId: 'milk', text: '乳', state: 'rejected', rejectedAt: new Date() })
    const yes = await suggest({ itemId: 'milk', text: '牛奶' })
    await suggest({ vendorId: 'costco', text: '好市多' })
    // When the manager approves the pending one, and fills Costco by hand
    // text (no suggestionId)
    const res = await run(APPLY, {
      fills: [
        { kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶', suggestionId: yes.id },
        { kind: 'vendor', targetId: 'costco', field: 'names', lang: 'tw', text: 'Costco 好市多' },
      ],
    })
    // Then both are filled, both pending rows are gone, and the two "no"s stay
    expect(res.data?.applyNames).toEqual({ filled: 2, skipped: [] })
    expect(suggestions.state.rows.map((r) => r.id).sort()).toEqual([no1.id, no2.id].sort())
  })

  it('approving a REJECTED row from the Rejected list deletes that row and keeps the other rejected ones', async () => {
    const no1 = await suggest({ itemId: 'milk', text: '奶', state: 'rejected', rejectedAt: new Date() })
    const no2 = await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date() })
    const res = await run(APPLY, {
      fills: [{ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶', suggestionId: no2.id }],
    })
    expect(res.data?.applyNames).toEqual({ filled: 1, skipped: [] })
    expect(suggestions.state.rows.map((r) => r.id)).toEqual([no1.id])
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

  it('uses a fixed number of queries in its transaction, however many fills it gets', async () => {
    // Given 20 items with a pending TW suggestion each, and a tag
    // (production: each query is one slow round trip to the database)
    const items = Array.from({ length: 20 }, (_, i) => `item${i}`)
    const fills = []
    for (const id of items) {
      n.addRow('item', { id, householdId: 'hh_1', name: id, names: { en: id } })
      const s = await suggest({ itemId: id, text: `${id} 中` })
      fills.push({ kind: 'item', targetId: id, field: 'names', lang: 'tw', text: `${id} 中`, suggestionId: s.id })
    }
    clearQueryLog(hooks.log)
    // When the manager approves them all, and fills the tag and Milk's unit
    const res = await run(APPLY, {
      fills: [
        ...fills,
        { kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳製品' },
        { kind: 'item', targetId: 'milk', field: 'packageUnitNames', lang: 'tw', text: '瓶' },
      ],
    })
    // Then every fill is written and every suggestion is gone
    expect(res.errors).toBeUndefined()
    expect(res.data?.applyNames).toEqual({ filled: 22, skipped: [] })
    expect(suggestions.state.rows).toEqual([])
    expect(n.rowOf('item', 'item7')).toMatchObject({ names: { en: 'item7', tw: 'item7 中' } })
    // And the transaction made one write per row and field, and a fixed
    // number of other queries: no delete per fill
    const count = (call: string) => hooks.log.calls.filter((c) => c === call).length
    expect(count('item.updateMany')).toBe(21)
    expect(count('tag.updateMany')).toBe(1)
    expect(count('nameSuggestion.deleteMany')).toBe(2)
    expect(hooks.log.calls).toHaveLength(2 + 22 + 2 + 1)
    // And it asks for a longer time limit than Prisma's 5 seconds
    expect(hooks.log.options).toEqual([LONG_TRANSACTION])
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

  it('shows every rejected row, also one rejected long ago, and never another household', async () => {
    // A rejected row stays until a manager deletes it (owner decision
    // 2026-12-13). Until plan PR M1b a row of 31 days was hidden.
    const now = Date.now()
    await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date(now - 29 * DAY) })
    await suggest({ tagId: 'dairy', text: '乳製品', state: 'rejected', rejectedAt: new Date(now - 400 * DAY) })
    await suggest({ householdId: 'hh_2', itemId: 'bread', text: '麵包', state: 'rejected', rejectedAt: new Date() })
    const rejected = await run(LIST, { state: 'rejected' })
    expect((rejected.data?.nameSuggestions as { targetId: string }[]).map((r) => r.targetId).sort()).toEqual([
      'dairy',
      'milk',
    ])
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

  it('restore reads the waiting rows of every kind at once', async () => {
    // Given rejected rows on two items, a tag and a vendor
    const ids = []
    for (const row of [{ itemId: 'milk' }, { itemId: 'soy', lang: 'en' }, { tagId: 'dairy' }, { vendorId: 'costco' }]) {
      ids.push((await suggest({ ...row, text: 'x', state: 'rejected', rejectedAt: new Date() })).id)
    }
    clearQueryLog(hooks.log)
    // When the manager restores them all
    const res = await run(RESTORE, { ids })
    // Then all four wait again, after one read per kind and two other reads
    expect(res.data?.restoreNameSuggestions).toBe(4)
    expect(hooks.log.calls.filter((c) => c === 'nameSuggestion.findMany')).toHaveLength(2)
    expect(hooks.log.options).toEqual([LONG_TRANSACTION])
  })

  it('restore skips a row whose language was filled in the meantime, and keeps it rejected', async () => {
    const s = await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date() })
    const milk = n.rowOf('item', 'milk')
    if (milk) milk.names = { en: 'Milk', tw: '鮮奶' }
    const res = await run(RESTORE, { ids: [s.id] })
    expect(res.data?.restoreNameSuggestions).toBe(0)
    // Only a person deletes a rejected row (owner decision 2026-12-13).
    expect(suggestions.state.rows.map((r) => [r.id, r.state])).toEqual([[s.id, 'rejected']])
  })

  it('restore skips a row whose slot already has a pending suggestion; one per slot in one call', async () => {
    // Given Milk TW: two rejected rows and a pending one; the tag: two rejected rows
    const old1 = await suggest({ itemId: 'milk', text: '奶', state: 'rejected', rejectedAt: new Date() })
    const waiting = await suggest({ itemId: 'milk', text: '牛奶' })
    const tag1 = await suggest({ tagId: 'dairy', text: '乳製品', state: 'rejected', rejectedAt: new Date() })
    const tag2 = await suggest({ tagId: 'dairy', text: '奶類', state: 'rejected', rejectedAt: new Date() })
    // When the manager restores all three rejected rows
    const res = await run(RESTORE, { ids: [old1.id, tag1.id, tag2.id] })
    // Then Milk's stays rejected (a suggestion already waits), and only the
    // first of the tag's two is restored
    expect(res.errors).toBeUndefined()
    expect(res.data?.restoreNameSuggestions).toBe(1)
    const stateOf = (id: string) => suggestions.state.rows.find((r) => r.id === id)?.state
    expect([stateOf(old1.id), stateOf(waiting.id), stateOf(tag1.id), stateOf(tag2.id)]).toEqual([
      'rejected',
      'pending',
      'pending',
      'rejected',
    ])
  })

  it('no write deletes an old rejected row any more (the 30-day delete is gone)', async () => {
    const now = Date.now()
    await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date(now - 29 * DAY) })
    await suggest({ tagId: 'dairy', text: '乳製品', state: 'rejected', rejectedAt: new Date(now - 31 * DAY) })
    // Every write of M1 ran the delete first: a reject, a restore, an apply.
    await run(REJECT, { ids: ['nope'] })
    await run(RESTORE, { ids: ['nope'] })
    await run(APPLY, { fills: [{ kind: 'vendor', targetId: 'costco', field: 'names', lang: 'tw', text: '好市多' }] })
    expect(suggestions.state.rows.map((r) => r.itemId ?? r.tagId).sort()).toEqual(['dairy', 'milk'])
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

describe('deleteNameSuggestions', () => {
  it('user can delete a rejected suggestion forever; a pending one is skipped', async () => {
    // Given one rejected and one pending suggestion
    const rejected = await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date() })
    const pending = await suggest({ tagId: 'dairy', text: '乳製品' })
    // When the manager deletes both ids
    const res = await run(DELETE, { ids: [rejected.id, pending.id, 'nope'] })
    // Then only the rejected one is gone, and the answer says one
    expect(res.errors).toBeUndefined()
    expect(res.data?.deleteNameSuggestions).toBe(1)
    expect(suggestions.state.rows.map((r) => r.id)).toEqual([pending.id])
    // And the text may be suggested again later (nothing remembers it)
    const list = await run(LIST, { state: 'rejected' })
    expect(list.data?.nameSuggestions).toEqual([])
  })

  it('household member cannot delete; another household id is skipped', async () => {
    const mine = await suggest({ itemId: 'milk', text: '牛奶', state: 'rejected', rejectedAt: new Date() })
    const other = await suggest({ householdId: 'hh_2', itemId: 'bread', text: '麵包', state: 'rejected', rejectedAt: new Date() })
    const asMember = await run(DELETE, { ids: [mine.id] }, MEM)
    expect(asMember.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    const res = await run(DELETE, { ids: [other.id] })
    expect(res.data?.deleteNameSuggestions).toBe(0)
    expect(suggestions.state.rows).toHaveLength(2)
  })

  it('refuses more than 500 ids', async () => {
    const res = await run(DELETE, { ids: Array.from({ length: 501 }, (_, i) => `id_${i}`) })
    expect(res.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TOO_MANY_IDS' })
  })
})

describe('rejected template proposals', () => {
  it('user can reject a template proposal, see it in the list, and restore it', async () => {
    // When the manager rejects the template's TW name for Milk
    const res = await run(REJECT_PROPOSALS, {
      proposals: [{ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: ' 牛奶 ' }],
    })
    // Then one row is stored, with the trimmed text and the manager
    expect(res.errors).toBeUndefined()
    expect(res.data?.rejectNameProposals).toBe(1)
    expect(rejections.state.rows).toEqual([
      expect.objectContaining({ householdId: 'hh_1', itemId: 'milk', field: 'names', lang: 'tw', text: '牛奶', rejectedById: MGR }),
    ])
    // And a member sees it in the list
    const list = await run(PROPOSALS, {}, MEM)
    expect(list.errors).toBeUndefined()
    expect(list.data?.rejectedNameProposals).toEqual([
      expect.objectContaining({ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶' }),
    ])
    // And it names the manager who rejected it (the type resolver is wired)
    expect((list.data?.rejectedNameProposals as { rejectedBy: unknown }[])[0]?.rejectedBy).toMatchObject({
      userId: MGR,
      isMe: false,
    })
    // When the manager restores it, the memory is gone
    const id = (list.data?.rejectedNameProposals as { id: string }[])[0]?.id
    const restored = await run(RESTORE_PROPOSALS, { ids: [id] })
    expect(restored.data?.restoreNameProposals).toBe(1)
    expect(rejections.state.rows).toEqual([])
  })

  it('stores many rejected proposals with a fixed number of queries', async () => {
    // Given 20 items and a tag, and one TW text of Milk rejected before
    const items = Array.from({ length: 20 }, (_, i) => `item${i}`)
    for (const id of items) n.addRow('item', { id, householdId: 'hh_1', name: id, names: { en: id } })
    await rejectProposal({ itemId: 'milk', text: '牛奶' })
    clearQueryLog(hooks.log)
    // When the manager rejects a template text for each, Milk's again
    const res = await run(REJECT_PROPOSALS, {
      proposals: [
        ...items.map((id) => ({ kind: 'item', targetId: id, field: 'names', lang: 'tw', text: `${id} 中` })),
        { kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳製品' },
        { kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶' },
      ],
    })
    // Then 21 new rows are stored, and Milk keeps its one row
    expect(res.errors).toBeUndefined()
    expect(res.data?.rejectNameProposals).toBe(21)
    expect(rejections.state.rows).toHaveLength(22)
    // And the transaction read each kind once, read the stored rows once
    // and wrote once
    expect([...hooks.log.calls].sort()).toEqual(
      ['item.findMany', 'tag.findMany', 'nameProposalRejection.findMany', 'nameProposalRejection.createMany'].sort(),
    )
    expect(hooks.log.options).toEqual([LONG_TRANSACTION])
  })

  it('a second reject of the same text stores nothing new; another text is its own row', async () => {
    await rejectProposal({ itemId: 'milk', text: '牛奶' })
    const res = await run(REJECT_PROPOSALS, {
      proposals: [
        { kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶' },
        { kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '鮮奶' },
        { kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '鮮奶' },
        { kind: 'item', targetId: 'milk', field: 'packageUnitNames', lang: 'tw', text: '瓶' },
      ],
    })
    expect(res.data?.rejectNameProposals).toBe(2)
    expect(rejections.state.rows.map((r) => `${r.field}:${r.text}`).sort()).toEqual([
      'names:牛奶',
      'names:鮮奶',
      'packageUnitNames:瓶',
    ])
  })

  it('skips a row that is gone, and refuses an id of another household', async () => {
    const gone = await run(REJECT_PROPOSALS, {
      proposals: [{ kind: 'item', targetId: 'gone', field: 'names', lang: 'tw', text: '牛奶' }],
    })
    expect(gone.errors).toBeUndefined()
    expect(gone.data?.rejectNameProposals).toBe(0)
    const other = await run(REJECT_PROPOSALS, {
      proposals: [{ kind: 'item', targetId: 'bread', field: 'names', lang: 'tw', text: '麵包' }],
    })
    expect(other.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(rejections.state.rows).toEqual([])
  })

  it('refuses a bad text, a unit field on a tag, an unknown language and more than 500', async () => {
    const bad = async (proposal: Record<string, unknown>) =>
      (await run(REJECT_PROPOSALS, { proposals: [{ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: '牛奶', ...proposal }] }))
        .errors?.[0]?.extensions?.reason
    expect(await bad({ text: '   ' })).toBe('NAME_TEXT_INVALID')
    expect(await bad({ text: 'a'.repeat(101) })).toBe('NAME_TEXT_INVALID')
    expect(await bad({ text: 'two\nlines' })).toBe('NAME_TEXT_INVALID')
    expect(await bad({ kind: 'tag', targetId: 'dairy', field: 'packageUnitNames' })).toBe('FIELD_NOT_ON_KIND')
    expect(await bad({ lang: 'fr' })).toBe('UNKNOWN_NAME_LANGUAGE')
    const many = await run(REJECT_PROPOSALS, {
      proposals: Array.from({ length: 501 }, () => ({ kind: 'item', targetId: 'milk', field: 'names', lang: 'tw', text: 'x' })),
    })
    expect(many.errors?.[0]?.extensions?.reason).toBe('TOO_MANY_PROPOSALS')
    expect(rejections.state.rows).toEqual([])
  })

  it('household member cannot reject or restore a proposal; the list never shows another household', async () => {
    const mine = await rejectProposal({ itemId: 'milk', text: '牛奶' })
    await rejectProposal({ householdId: 'hh_2', itemId: 'bread', text: '麵包', rejectedById: OTTO })
    const asMember = await run(
      REJECT_PROPOSALS,
      { proposals: [{ kind: 'item', targetId: 'soy', field: 'names', lang: 'en', text: 'Soy milk' }] },
      MEM,
    )
    expect(asMember.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    const restoreAsMember = await run(RESTORE_PROPOSALS, { ids: [mine.id] }, MEM)
    expect(restoreAsMember.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    const list = await run(PROPOSALS)
    expect((list.data?.rejectedNameProposals as { targetId: string }[]).map((r) => r.targetId)).toEqual(['milk'])
    // A restore by a manager of hh_1 never touches hh_2's row.
    const otherId = rejections.state.rows.find((r) => r.householdId === 'hh_2')?.id
    const res = await run(RESTORE_PROPOSALS, { ids: [otherId] })
    expect(res.data?.restoreNameProposals).toBe(0)
    expect(rejections.state.rows).toHaveLength(2)
  })

  it('a catalog row delete takes its rejected proposals (the cascade)', async () => {
    await rejectProposal({ itemId: 'milk', text: '牛奶' })
    n.deleteTarget('item', ['milk'])
    expect(rejections.state.rows).toEqual([])
  })
})
