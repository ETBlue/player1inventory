import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NameSuggestionWorld } from '../test/nameSuggestionWorld.js'

// `createNameSuggestions`, the writer of the MCP tool `suggest_names`
// (catalog templates plan PR M1, task M1.5; design 9.5): the role, the ids of
// two households, the skip rules, the limits, and the event after the commit.

const hooks = vi.hoisted(() => ({ depth: 0, options: [] as unknown[], calls: [] as string[] }))

vi.mock('./prisma.js', async () => {
  const { createNameSuggestionWorld } = await import('../test/nameSuggestionWorld.js')
  const n = createNameSuggestionWorld()
  const plain = n.world.client.$transaction
  n.world.extend({
    $transaction: async (arg: unknown, options?: unknown) => {
      hooks.depth += 1
      hooks.options.push(options)
      // Every query inside the callback is one database round trip: count them.
      const counted = (tx: Record<string, unknown>) =>
        new Proxy(tx, {
          get(obj, model) {
            const value = Reflect.get(obj, model)
            if (typeof model !== 'string' || !value || typeof value !== 'object') return value
            return new Proxy(value as Record<string, unknown>, {
              get(m, method) {
                const fn = Reflect.get(m, method)
                if (typeof method !== 'string' || typeof fn !== 'function') return fn
                return (...args: unknown[]) => {
                  hooks.calls.push(`${model}.${method}`)
                  return fn.apply(m, args)
                }
              },
            })
          },
        })
      try {
        return await plain(async (tx: Record<string, unknown>) => (arg as (t: unknown) => Promise<unknown>)(counted(tx)))
      } finally {
        hooks.depth -= 1
      }
    },
  })
  return { prisma: { ...n.world.client, $n: n } }
})

import { householdMemberRow, householdRow } from '../test/householdRows.js'
import { type ChangeEvent, liveEvents } from './liveEvents.js'
import { createNameSuggestions, MAX_PENDING_SUGGESTIONS, type SuggestionEntry, TOO_MANY_PENDING } from './nameSuggestions.js'
import { prisma } from './prisma.js'

const n = (prisma as unknown as { $n: NameSuggestionWorld }).$n
const { suggestions, rejections } = n
const MEM = 'user_mem'
const OTTO = 'user_otto'
const OUT = 'user_out'
const CALLER = { userId: MEM, householdId: 'hh_1' }
const DAY = 24 * 60 * 60 * 1000

function seed() {
  hooks.depth = 0
  hooks.options = []
  hooks.calls = []
  n.resetAll()
  n.world.seedHouseholds({
    households: [householdRow('hh_1', 'user_owner'), householdRow('hh_2', OTTO)],
    householdMembers: [
      householdMemberRow('hh_1', 'user_owner', 'owner'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', OTTO, 'owner'),
      householdMemberRow('hh_2', OUT, 'owner'),
    ],
    locationMembers: [],
  })
  n.addRow('item', { id: 'milk', householdId: 'hh_1', name: 'Milk', names: { en: 'Milk' }, packageUnitNames: { en: 'bottle' } })
  n.addRow('item', { id: 'tofu', householdId: 'hh_1', name: 'Tofu', names: { en: 'Tofu' } })
  n.addRow('tag', { id: 'dairy', householdId: 'hh_1', name: 'Dairy', names: { en: 'Dairy', tw: '乳製品' } })
  n.addRow('vendor', { id: 'ikea', householdId: 'hh_1', name: 'IKEA', names: { en: 'IKEA' } })
  n.addRow('item', { id: 'bread', householdId: 'hh_2', name: 'Bread', names: { en: 'Bread' } })
}

const entry = (e: Partial<SuggestionEntry>): SuggestionEntry => ({
  kind: 'item',
  targetId: 'milk',
  field: 'names',
  lang: 'tw',
  text: '牛奶',
  ...e,
})

let seen: { event: ChangeEvent; inTransaction: boolean }[] = []
let unsubscribe: () => void = () => undefined

beforeEach(() => {
  seed()
  seen = []
  unsubscribe = liveEvents.subscribe((event) => {
    seen.push({ event, inTransaction: hooks.depth > 0 })
  })
})
afterEach(() => unsubscribe())

describe('createNameSuggestions', () => {
  it('user can send a suggestion with a household member token: one pending row, one CATALOG event after the commit', async () => {
    const answer = await createNameSuggestions(prisma, CALLER, [entry({})])
    expect(answer).toEqual({ added: 1, replaced: 0, skipped: [] })
    expect(suggestions.state.rows).toEqual([
      expect.objectContaining({
        householdId: 'hh_1',
        itemId: 'milk',
        field: 'names',
        lang: 'tw',
        text: '牛奶',
        source: 'mcp',
        suggestedById: MEM,
        state: 'pending',
      }),
    ])
    expect(seen).toEqual([
      { event: expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_1', locationId: null }), inTransaction: false },
    ])
  })

  it('refuses the whole call when one id belongs to another household, and writes nothing', async () => {
    await expect(
      createNameSuggestions(prisma, CALLER, [entry({}), entry({ targetId: 'bread', text: '麵包' })]),
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    expect(suggestions.state.rows).toEqual([])
    expect(seen).toEqual([])
  })

  it('refuses a person who is not a member of the household', async () => {
    await expect(createNameSuggestions(prisma, { userId: OUT, householdId: 'hh_1' }, [entry({})])).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
    expect(suggestions.state.rows).toEqual([])
  })

  it('skips each entry for its reason, and writes the others', async () => {
    await suggestions.client.create({
      data: { householdId: 'hh_1', itemId: 'tofu', field: 'names', lang: 'tw', text: '豆腐', source: 'mcp', suggestedById: 'x', state: 'rejected', rejectedAt: new Date() },
    })
    const answer = await createNameSuggestions(prisma, CALLER, [
      entry({ targetId: 'gone' }), // 0: no such row
      entry({ kind: 'tag', targetId: 'dairy', field: 'packageUnitNames' }), // 1: no unit on a tag
      entry({ kind: 'tag', targetId: 'dairy', text: '奶' }), // 2: TW is filled
      entry({ targetId: 'tofu', text: ' 豆腐 ' }), // 3: rejected before, same text
      entry({ text: 'milk' }), // 4: a copy of the EN name
      entry({ kind: 'vendor', targetId: 'ikea', text: 'IKEA' }), // 5: a vendor copy is allowed
      entry({ text: '牛奶' }), // 6: written
      entry({ text: '鮮奶' }), // 7: the same target twice in one call
      entry({ text: '牛\n奶', field: 'packageUnitNames' }), // 8: a line break
    ])
    expect(answer.skipped).toEqual([
      { index: 0, reason: 'TARGET_NOT_FOUND' },
      { index: 1, reason: 'FIELD_NOT_ON_KIND' },
      { index: 2, reason: 'ALREADY_FILLED' },
      { index: 3, reason: 'REJECTED_BEFORE' },
      { index: 4, reason: 'COPY_OF_OTHER_LANGUAGE' },
      { index: 7, reason: 'DUPLICATE_IN_CALL' },
      { index: 8, reason: 'TEXT_INVALID' },
    ])
    expect(answer.added).toBe(2)
    expect(suggestions.state.rows.filter((r) => r.state === 'pending').map((r) => r.text).sort()).toEqual(['IKEA', '牛奶'])
  })

  it('a new text replaces the pending one; beside a rejected row it adds a pending row and keeps the rejected one (option A)', async () => {
    // Given Milk has a pending TW suggestion, and Tofu a REJECTED one
    await createNameSuggestions(prisma, CALLER, [entry({}), entry({ targetId: 'tofu', text: '豆腐' })])
    await suggestions.client.updateMany({ where: { itemId: { in: ['tofu'] } }, data: { state: 'rejected', rejectedAt: new Date() } })
    // When the agent sends a new text for each
    const answer = await createNameSuggestions(prisma, CALLER, [entry({ text: '鮮奶' }), entry({ targetId: 'tofu', text: '板豆腐' })])
    // Then Milk's pending row is replaced, and Tofu gets a NEW pending row
    expect(answer).toEqual({ added: 1, replaced: 1, skipped: [] })
    expect(suggestions.state.rows.map((r) => [r.itemId, r.text, r.state])).toEqual([
      ['milk', '鮮奶', 'pending'],
      ['tofu', '豆腐', 'rejected'],
      ['tofu', '板豆腐', 'pending'],
    ])
    // And a third text for Tofu replaces only the pending row; both "no"s
    // and the old text stay out of reach
    const again = await createNameSuggestions(prisma, CALLER, [
      entry({ targetId: 'tofu', text: '嫩豆腐' }),
      entry({ text: '鮮奶' }),
    ])
    expect(again).toEqual({ added: 0, replaced: 1, skipped: [{ index: 1, reason: 'ALREADY_PENDING' }] })
    expect(suggestions.state.rows.filter((r) => r.itemId === 'tofu').map((r) => [r.text, r.state])).toEqual([
      ['豆腐', 'rejected'],
      ['嫩豆腐', 'pending'],
    ])
  })

  it('skips a text equal to ANY rejected row of the slot, not only the newest one', async () => {
    // Given two rejected TW texts for Tofu and a pending third one
    for (const text of ['豆腐', '板豆腐']) {
      await suggestions.client.create({
        data: { householdId: 'hh_1', itemId: 'tofu', field: 'names', lang: 'tw', text, source: 'mcp', suggestedById: 'x', state: 'rejected', rejectedAt: new Date() },
      })
    }
    await createNameSuggestions(prisma, CALLER, [entry({ targetId: 'tofu', text: '嫩豆腐' })])
    // When the agent sends both rejected texts again
    const answer = await createNameSuggestions(prisma, CALLER, [entry({ targetId: 'tofu', text: '板豆腐' })])
    const answer2 = await createNameSuggestions(prisma, CALLER, [entry({ targetId: 'tofu', text: ' 豆腐 ' })])
    // Then each is skipped, and the pending row is unchanged
    expect(answer.skipped).toEqual([{ index: 0, reason: 'REJECTED_BEFORE' }])
    expect(answer2.skipped).toEqual([{ index: 0, reason: 'REJECTED_BEFORE' }])
    expect(suggestions.state.rows.filter((r) => r.state === 'pending').map((r) => r.text)).toEqual(['嫩豆腐'])
  })

  it('refuses a call that would pass the pending limit, and writes nothing', async () => {
    suggestions.reset(
      Array.from({ length: MAX_PENDING_SUGGESTIONS }, (_, i) => ({
        id: `p${i}`,
        householdId: 'hh_1',
        itemId: null,
        tagId: null,
        tagTypeId: null,
        vendorId: null,
        recipeId: null,
        shelfId: `s${i}`,
        nutrientId: null,
        effectId: null,
        field: 'names' as const,
        lang: 'tw',
        text: 'x',
        source: 'mcp' as const,
        suggestedById: MEM,
        state: 'pending' as const,
        rejectedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    )
    await expect(createNameSuggestions(prisma, CALLER, [entry({})])).rejects.toThrow(TOO_MANY_PENDING)
    expect(suggestions.state.rows).toHaveLength(MAX_PENDING_SUGGESTIONS)
  })

  it('keeps a rejected row of any age (no 30-day delete), and publishes nothing when nothing was written', async () => {
    await suggestions.client.create({
      data: { householdId: 'hh_1', itemId: 'tofu', field: 'names', lang: 'tw', text: '豆腐', source: 'mcp', suggestedById: 'x', state: 'rejected', rejectedAt: new Date(Date.now() - 400 * DAY) },
    })
    const answer = await createNameSuggestions(prisma, CALLER, [entry({ targetId: 'gone' }), entry({ targetId: 'tofu', text: '豆腐' })])
    expect(answer.added).toBe(0)
    expect(answer.skipped).toEqual([
      { index: 0, reason: 'TARGET_NOT_FOUND' },
      { index: 1, reason: 'REJECTED_BEFORE' },
    ])
    expect(suggestions.state.rows).toHaveLength(1)
    expect(seen).toEqual([])
  })

  it('skips a text a manager rejected as a TEMPLATE proposal, for the same row, field and language only', async () => {
    // Given the template's TW name 牛奶 for Milk was rejected (plan PR M1b),
    // and hh_2 rejected the same text for its own Bread
    await rejections.client.create({
      data: { householdId: 'hh_1', itemId: 'milk', field: 'names', lang: 'tw', text: '牛奶', rejectedById: 'user_owner' },
    })
    await rejections.client.create({
      data: { householdId: 'hh_1', itemId: 'milk', field: 'packageUnitNames', lang: 'tw', text: '瓶', rejectedById: 'user_owner' },
    })
    // When the agent sends the same text (other case and spaces), and other
    // texts or other slots
    const answer = await createNameSuggestions(prisma, CALLER, [
      entry({ text: ' 牛奶 ' }), // 0: the rejected template text
      entry({ field: 'packageUnitNames', text: '瓶' }), // 1: the rejected unit text
      entry({ targetId: 'tofu', text: '牛奶' }), // 2: the same text for another row
      entry({ kind: 'vendor', targetId: 'ikea', text: '牛奶' }), // 3: another kind
    ])
    // Then only the rejected slot and text are skipped
    expect(answer.skipped).toEqual([
      { index: 0, reason: 'REJECTED_BEFORE' },
      { index: 1, reason: 'REJECTED_BEFORE' },
    ])
    expect(answer.added).toBe(2)
    expect(suggestions.state.rows.map((r) => r.itemId ?? r.vendorId).sort()).toEqual(['ikea', 'tofu'])
    // And a new text for the rejected slot is still sent
    const again = await createNameSuggestions(prisma, CALLER, [entry({ text: '鮮奶' })])
    expect(again).toEqual({ added: 1, replaced: 0, skipped: [] })
    // And the rejections are untouched (suggest_names never writes them)
    expect(rejections.state.rows).toHaveLength(2)
  })
  it('uses a fixed, small number of queries in its transaction, however many entries it gets', async () => {
    // Given 30 items, 2 tags and 2 vendors with no TW name, and Milk with a
    // pending TW suggestion (production: each query is one slow round trip
    // to the database, and the transaction must end within its time limit)
    await createNameSuggestions(prisma, CALLER, [entry({})])
    const items = Array.from({ length: 30 }, (_, i) => `item${i}`)
    for (const id of items) n.addRow('item', { id, householdId: 'hh_1', name: id, names: { en: id } })
    n.addRow('tag', { id: 'fruit', householdId: 'hh_1', name: 'Fruit', names: { en: 'Fruit' } })
    n.addRow('vendor', { id: 'costco', householdId: 'hh_1', name: 'Costco', names: { en: 'Costco' } })
    hooks.calls = []
    hooks.options = []

    // When the agent sends 35 suggestions of three kinds, one of them a new
    // text for Milk
    const answer = await createNameSuggestions(prisma, CALLER, [
      entry({ text: '鮮奶' }),
      ...items.map((id) => entry({ targetId: id, text: `${id} 中` })),
      entry({ kind: 'tag', targetId: 'fruit', text: '水果' }),
      entry({ kind: 'tag', targetId: 'dairy', lang: 'en', text: 'Milk things' }),
      entry({ kind: 'vendor', targetId: 'ikea', text: '宜家' }),
      entry({ kind: 'vendor', targetId: 'costco', text: '好市多' }),
    ])

    // Then every entry is written
    expect(answer).toEqual({ added: 33, replaced: 1, skipped: [{ index: 32, reason: 'ALREADY_FILLED' }] })
    expect(suggestions.state.rows.filter((r) => r.state === 'pending')).toHaveLength(34)
    // And the transaction made one query per kind of target, plus six: no
    // query per entry
    expect([...hooks.calls].sort()).toEqual(
      [
        'householdMember.findUnique',
        'item.findMany',
        'tag.findMany',
        'vendor.findMany',
        'nameSuggestion.findMany',
        'nameProposalRejection.findMany',
        'nameSuggestion.count',
        'nameSuggestion.updateMany',
        'nameSuggestion.createMany',
      ].sort(),
    )
    // And it asks for a longer time limit than Prisma's 5 seconds
    expect(hooks.options).toEqual([{ timeout: 20_000, maxWait: 10_000 }])
  })

  it('adds a pending row when the one it would replace was rejected meanwhile', async () => {
    // Given Milk has a pending TW suggestion that a manager rejects while
    // the agent's call runs (between its read and its write)
    await createNameSuggestions(prisma, CALLER, [entry({})])
    const plainUpdateMany = suggestions.client.updateMany
    let rejectedOnce = false
    suggestions.client.updateMany = async (args) => {
      if (!rejectedOnce) {
        rejectedOnce = true
        await plainUpdateMany({ where: { itemId: 'milk' }, data: { state: 'rejected', rejectedAt: new Date() } })
      }
      return plainUpdateMany(args)
    }
    try {
      // When the agent sends a new text
      const answer = await createNameSuggestions(prisma, CALLER, [entry({ text: '鮮奶' })])
      // Then the rejected row stays, and the new text is a new pending row
      expect(answer).toEqual({ added: 1, replaced: 0, skipped: [] })
      expect(suggestions.state.rows.map((r) => [r.text, r.state])).toEqual([
        ['牛奶', 'rejected'],
        ['鮮奶', 'pending'],
      ])
    } finally {
      suggestions.client.updateMany = plainUpdateMany
    }
  })
})
