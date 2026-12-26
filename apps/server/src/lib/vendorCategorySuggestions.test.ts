import { VENDOR_CATEGORIES } from '@p1i/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VendorCategorySuggestionWorld } from '../test/vendorCategorySuggestionWorld.js'

// `createVendorCategorySuggestions`, the writer of the MCP tool
// `suggest_vendor_categories` (vendor categories plan PR VC1b, task VC1b.5;
// design 2026-12-19, 6.3): the role, the ids of two households, the skip
// rules, the limits, the event after the commit, and the hint per key in the
// tool description.

const hooks = vi.hoisted(() => ({ depth: 0, log: { calls: [] as string[], options: [] as unknown[] } }))

vi.mock('./prisma.js', async () => {
  const { createVendorCategorySuggestionWorld } = await import('../test/vendorCategorySuggestionWorld.js')
  const v = createVendorCategorySuggestionWorld()
  const { countingTransaction } = await import('../test/countQueries.js')
  const counting = countingTransaction(v.world.client.$transaction, hooks.log)
  v.world.extend({
    $transaction: async (arg: unknown, options?: unknown) => {
      hooks.depth += 1
      try {
        return await counting(arg, options)
      } finally {
        hooks.depth -= 1
      }
    },
  })
  return { prisma: { ...v.world.client, $v: v } }
})

import { clearQueryLog } from '../test/countQueries.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'
import { type ChangeEvent, liveEvents } from './liveEvents.js'
import { SUGGEST_VENDOR_CATEGORIES_DESCRIPTION, VENDOR_CATEGORY_HINTS } from './mcp/tools/suggestVendorCategories.js'
import { prisma } from './prisma.js'
import { LONG_TRANSACTION } from './transactionLimits.js'
import {
  createVendorCategorySuggestions,
  MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS,
  TOO_MANY_PENDING_CATEGORIES,
} from './vendorCategorySuggestions.js'

const v = (prisma as unknown as { $v: VendorCategorySuggestionWorld }).$v
const { suggestions } = v
const MEM = 'user_mem'
const OTTO = 'user_otto'
const CALLER = { userId: MEM, householdId: 'hh_1' }

function seed() {
  hooks.depth = 0
  clearQueryLog(hooks.log)
  v.resetAll()
  v.world.seedHouseholds({
    households: [householdRow('hh_1', 'user_owner'), householdRow('hh_2', OTTO)],
    householdMembers: [
      householdMemberRow('hh_1', 'user_owner', 'owner'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', OTTO, 'owner'),
    ],
    locationMembers: [],
  })
  v.addVendor({ id: 'px', householdId: 'hh_1', categories: ['supermarket'] })
  v.addVendor({ id: 'ws', householdId: 'hh_1' })
  v.addVendor({ id: 'costco', householdId: 'hh_2' })
}

async function seedRow(row: Record<string, unknown> & { category: string }) {
  return suggestions.client.create({
    data: { householdId: 'hh_1', vendorId: 'px', source: 'agent', suggestedById: MEM, ...row },
  })
}

let events: { event: ChangeEvent; inTransaction: boolean }[] = []
let unsubscribe: () => void = () => undefined
beforeEach(() => {
  seed()
  events = []
  unsubscribe = liveEvents.subscribe((event) => {
    events.push({ event, inTransaction: hooks.depth > 0 })
  })
})
afterEach(() => unsubscribe())

describe('createVendorCategorySuggestions', () => {
  it('a household member adds suggestions, and one CATALOG event comes after the commit', async () => {
    const answer = await createVendorCategorySuggestions(prisma, CALLER, [
      { vendorId: 'px', category: 'online' },
      { vendorId: 'ws', category: 'drugstore' },
    ])

    expect(answer).toEqual({ added: 2, skipped: [] })
    expect(suggestions.state.rows).toEqual([
      expect.objectContaining({ householdId: 'hh_1', vendorId: 'px', category: 'online', source: 'agent', state: 'pending', suggestedById: MEM }),
      expect.objectContaining({ householdId: 'hh_1', vendorId: 'ws', category: 'drugstore', source: 'agent', state: 'pending', suggestedById: MEM }),
    ])
    // The vendors are unchanged: a suggestion is not a category
    expect(v.vendorOf('px')?.categories).toEqual(['supermarket'])
    expect(v.vendorOf('ws')?.categories).toEqual([])
    expect(events).toEqual([
      { event: expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_1', locationId: null }), inTransaction: false },
    ])
  })

  it('skips each entry with its reason, and writes the rest', async () => {
    // Given a waiting agent row, a rejected agent row and a rejected template row
    await seedRow({ category: 'online' })
    await seedRow({ category: 'warehouse', state: 'rejected' })
    await seedRow({ vendorId: 'ws', category: 'pharmacy', source: 'template', suggestedById: null, state: 'rejected' })

    const answer = await createVendorCategorySuggestions(prisma, CALLER, [
      { vendorId: 'gone', category: 'online' },
      { vendorId: 'px', category: 'grocery' },
      { vendorId: 'px', category: 'supermarket' },
      { vendorId: 'px', category: 'online' },
      { vendorId: 'px', category: 'warehouse' },
      { vendorId: 'ws', category: 'pharmacy' },
      { vendorId: 'ws', category: 'drugstore' },
      { vendorId: 'ws', category: 'drugstore' },
    ])

    expect(answer).toEqual({
      added: 1,
      skipped: [
        { index: 0, reason: 'TARGET_NOT_FOUND' },
        { index: 1, reason: 'CATEGORY_INVALID' },
        { index: 2, reason: 'ALREADY_SET' },
        { index: 3, reason: 'ALREADY_SUGGESTED' },
        { index: 4, reason: 'REJECTED_BEFORE' },
        // A rejected TEMPLATE proposal blocks an agent too (design 6.3)
        { index: 5, reason: 'REJECTED_BEFORE' },
        { index: 7, reason: 'DUPLICATE_IN_CALL' },
      ],
    })
    expect(suggestions.state.rows.map((r) => `${r.vendorId} ${r.category} ${r.state}`).sort()).toEqual([
      'px online pending',
      'px warehouse rejected',
      'ws drugstore pending',
      'ws pharmacy rejected',
    ])
  })

  it("refuses the whole call for another household's vendor id, and writes nothing", async () => {
    await expect(
      createVendorCategorySuggestions(prisma, CALLER, [
        { vendorId: 'px', category: 'online' },
        { vendorId: 'costco', category: 'online' },
      ]),
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    expect(suggestions.state.rows).toEqual([])
    expect(events).toEqual([])
  })

  it('refuses a person with no role in the household', async () => {
    await expect(createVendorCategorySuggestions(prisma, { userId: OTTO, householdId: 'hh_1' }, [{ vendorId: 'px', category: 'online' }])).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
    expect(suggestions.state.rows).toEqual([])
  })

  it('refuses more than 50 entries', async () => {
    const entries = Array.from({ length: 51 }, () => ({ vendorId: 'px', category: 'online' }))
    await expect(createVendorCategorySuggestions(prisma, CALLER, entries)).rejects.toThrow(/At most 50/)
    expect(suggestions.state.rows).toEqual([])
  })

  it('refuses the call when the waiting suggestions would pass 500, and writes nothing', async () => {
    // Given 499 waiting rows (on vendors made for the count)
    for (let i = 0; i < MAX_PENDING_VENDOR_CATEGORY_SUGGESTIONS - 1; i += 1) {
      v.addVendor({ id: `v${i}`, householdId: 'hh_1' })
      await seedRow({ vendorId: `v${i}`, category: 'online' })
    }
    // One more fits
    expect(await createVendorCategorySuggestions(prisma, CALLER, [{ vendorId: 'px', category: 'online' }])).toEqual({ added: 1, skipped: [] })
    // The next does not
    await expect(createVendorCategorySuggestions(prisma, CALLER, [{ vendorId: 'ws', category: 'online' }])).rejects.toThrow(
      TOO_MANY_PENDING_CATEGORIES,
    )
    expect(suggestions.state.rows.filter((r) => r.vendorId === 'ws')).toEqual([])
  })

  it('publishes nothing when every entry was skipped', async () => {
    expect(await createVendorCategorySuggestions(prisma, CALLER, [{ vendorId: 'px', category: 'supermarket' }])).toEqual({
      added: 0,
      skipped: [{ index: 0, reason: 'ALREADY_SET' }],
    })
    expect(events).toEqual([])
  })

  it('uses a fixed, small number of queries in its transaction, however many entries it gets', async () => {
    const run = async (entries: { vendorId: string; category: string }[]) => {
      clearQueryLog(hooks.log)
      await createVendorCategorySuggestions(prisma, CALLER, entries)
      return hooks.log.calls.length
    }
    const one = await run([{ vendorId: 'px', category: 'online' }])
    const many = await run(
      VENDOR_CATEGORIES.filter((k) => k !== 'supermarket' && k !== 'online').map((category) => ({ vendorId: 'ws', category })),
    )
    expect(many).toBe(one)
    expect(hooks.log.options).toEqual([LONG_TRANSACTION])
  })
})

describe('the suggest_vendor_categories description', () => {
  it('gives every category key a short English hint, and names each key', () => {
    for (const key of VENDOR_CATEGORIES) {
      expect(VENDOR_CATEGORY_HINTS[key], key).toMatch(/\S/)
      expect(SUGGEST_VENDOR_CATEGORIES_DESCRIPTION).toContain(`${key} (${VENDOR_CATEGORY_HINTS[key]})`)
    }
    expect(Object.keys(VENDOR_CATEGORY_HINTS).sort()).toEqual([...VENDOR_CATEGORIES].sort())
    expect(SUGGEST_VENDOR_CATEGORIES_DESCRIPTION).toContain('A vendor may have several categories')
  })
})
