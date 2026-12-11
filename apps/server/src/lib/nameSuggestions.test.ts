import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NameSuggestionWorld } from '../test/nameSuggestionWorld.js'

// `createNameSuggestions`, the writer of the MCP tool `suggest_names`
// (catalog templates plan PR M1, task M1.5; design 9.5): the role, the ids of
// two households, the skip rules, the limits, and the event after the commit.

const hooks = vi.hoisted(() => ({ depth: 0 }))

vi.mock('./prisma.js', async () => {
  const { createNameSuggestionWorld } = await import('../test/nameSuggestionWorld.js')
  const n = createNameSuggestionWorld()
  const plain = n.world.client.$transaction
  n.world.extend({
    $transaction: async (arg: unknown) => {
      hooks.depth += 1
      try {
        return await plain(arg)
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
const { suggestions } = n
const MEM = 'user_mem'
const OTTO = 'user_otto'
const OUT = 'user_out'
const CALLER = { userId: MEM, householdId: 'hh_1' }
const DAY = 24 * 60 * 60 * 1000

function seed() {
  hooks.depth = 0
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

  it('a new text replaces a pending one; a rejected row with another text becomes pending again', async () => {
    await createNameSuggestions(prisma, CALLER, [entry({}), entry({ targetId: 'tofu', text: '豆腐' })])
    const tofu = suggestions.state.rows.find((r) => r.itemId === 'tofu')
    if (tofu) Object.assign(tofu, { state: 'rejected', rejectedAt: new Date() })
    const answer = await createNameSuggestions(prisma, CALLER, [entry({ text: '鮮奶' }), entry({ targetId: 'tofu', text: '板豆腐' })])
    expect(answer).toEqual({ added: 0, replaced: 2, skipped: [] })
    expect(suggestions.state.rows.map((r) => [r.text, r.state, r.rejectedAt])).toEqual([
      ['鮮奶', 'pending', null],
      ['板豆腐', 'pending', null],
    ])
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

  it('deletes rejected rows older than 30 days, and publishes nothing when nothing was written', async () => {
    await suggestions.client.create({
      data: { householdId: 'hh_1', itemId: 'tofu', field: 'names', lang: 'tw', text: '豆腐', source: 'mcp', suggestedById: 'x', state: 'rejected', rejectedAt: new Date(Date.now() - 31 * DAY) },
    })
    const answer = await createNameSuggestions(prisma, CALLER, [entry({ targetId: 'gone' })])
    expect(answer.added).toBe(0)
    expect(suggestions.state.rows).toEqual([])
    expect(seen).toEqual([])
  })
})
