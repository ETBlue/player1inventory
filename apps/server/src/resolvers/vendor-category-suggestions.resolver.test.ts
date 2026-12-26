import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import type { VendorCategorySuggestionWorld } from '../test/vendorCategorySuggestionWorld.js'

// The review of vendor category suggestions and rejections (vendor categories
// plan PR VC1b, tasks VC1b.2 and VC1b.4; design 2026-12-19, 5.2, 5.3 and 7):
// `vendorCategorySuggestions`, `addVendorCategories`,
// `rejectVendorCategories`, `restoreVendorCategorySuggestions`,
// `deleteVendorCategorySuggestions`, and the `CATALOG` event of each (the
// live updates of task VC1b.4 are checked here, next to each write).
//
// ── THE FIXTURE ──
//
// | Person | Household | Role |
// |---|---|---|
// | MGR | hh_1 | manager |
// | MEM | hh_1 | member |
// | OTTO | hh_2 | owner (a stranger) |
//
// hh_1: the vendor PX Mart (`px`, categories ['supermarket']) and the vendor
// Watsons (`ws`, no categories). hh_2: the vendor Costco (`costco`).

const txLog = vi.hoisted(() => ({ calls: [] as string[], options: [] as unknown[] }))

vi.mock('../lib/prisma.js', async () => {
  const { createVendorCategorySuggestionWorld } = await import('../test/vendorCategorySuggestionWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const v = createVendorCategorySuggestionWorld()
  v.world.extend({ $transaction: countingTransaction(v.world.client.$transaction, txLog) })
  return { prisma: { ...v.world.client, $v: v } }
})

import { prisma } from '../lib/prisma.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { clearQueryLog } from '../test/countQueries.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const v = (prisma as unknown as { $v: VendorCategorySuggestionWorld }).$v
const { world, suggestions } = v

const MGR = 'user_mgr'
const MEM = 'user_mem'
const OTTO = 'user_otto'

function seed() {
  v.resetAll()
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
  v.addVendor({ id: 'px', householdId: 'hh_1', categories: ['supermarket'] })
  v.addVendor({ id: 'ws', householdId: 'hh_1' })
  v.addVendor({ id: 'costco', householdId: 'hh_2' })
}

let at = Date.parse('2026-12-27T00:00:00.000Z')
async function row(data: { id: string; vendorId: string; category: string } & Record<string, unknown>) {
  at += 1000
  return suggestions.client.create({
    data: { householdId: 'hh_1', source: 'agent', suggestedById: MEM, createdAt: new Date(at), ...data },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const LIST = `query L($state: VendorCategorySuggestionState!) {
  vendorCategorySuggestions(state: $state) { id vendorId category source state rejectedAt suggestedBy { userId } }
}`
const ADD = `mutation A($entries: [VendorCategoryEntry!]!) { addVendorCategories(entries: $entries) { added skipped { index reason } } }`
const REJECT = `mutation R($entries: [VendorCategoryEntry!]!) { rejectVendorCategories(entries: $entries) }`
const RESTORE = `mutation S($ids: [ID!]!) { restoreVendorCategorySuggestions(ids: $ids) }`
const DELETE = `mutation D($ids: [ID!]!) { deleteVendorCategorySuggestions(ids: $ids) }`

const activity = () => world.households.state.householdActivities
const rows = () =>
  suggestions.state.rows
    .map((r) => ({ id: r.id, vendorId: r.vendorId, category: r.category, source: r.source, state: r.state }))
    .sort((a, b) => (a.vendorId + a.category < b.vendorId + b.category ? -1 : 1))
const reasonOf = (res: { errors?: readonly { extensions?: Record<string, unknown> }[] }) => ({
  code: res.errors?.[0]?.extensions?.code,
  reason: res.errors?.[0]?.extensions?.reason,
})

let events: ChangeEvent[] = []
let unsubscribe: () => void = () => undefined

beforeEach(() => {
  seed()
  events = []
  unsubscribe = liveEvents.subscribe((event) => {
    events.push(event)
  })
})
afterEach(() => unsubscribe())

const CATALOG = [expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_1', locationId: null })]

describe('vendorCategorySuggestions', () => {
  it('user who is a household member can read the waiting and the rejected rows of both sources, oldest first', async () => {
    // Given two pending agent rows, a rejected template row, and a row of another household
    await row({ id: 'b', vendorId: 'ws', category: 'pharmacy' })
    await row({ id: 'a', vendorId: 'px', category: 'online' })
    await row({ id: 't', vendorId: 'ws', category: 'organic', source: 'template', suggestedById: null, state: 'rejected', rejectedAt: new Date() })
    await row({ id: 'o', vendorId: 'costco', householdId: 'hh_2', category: 'warehouse' })

    // When a member reads each list
    const pending = await run(LIST, { state: 'pending' }, MEM)
    const rejected = await run(LIST, { state: 'rejected' }, MEM)

    // Then each holds only this household's rows of that state
    expect(pending.errors).toBeUndefined()
    expect(pending.data?.vendorCategorySuggestions).toEqual([
      { id: 'b', vendorId: 'ws', category: 'pharmacy', source: 'agent', state: 'pending', rejectedAt: null, suggestedBy: { userId: MEM } },
      { id: 'a', vendorId: 'px', category: 'online', source: 'agent', state: 'pending', rejectedAt: null, suggestedBy: { userId: MEM } },
    ])
    expect(rejected.data?.vendorCategorySuggestions).toEqual([
      expect.objectContaining({ id: 't', source: 'template', state: 'rejected', suggestedBy: null }),
    ])
  })

  it('a stranger with no household row is refused', async () => {
    const res = await run(LIST, { state: 'pending' }, 'user_nobody')
    expect(res.errors?.length).toBeGreaterThan(0)
    expect(res.data?.vendorCategorySuggestions ?? null).toBeNull()
  })
})

describe('addVendorCategories', () => {
  it('user who is a household manager can add categories: appended in the built-in order, the waiting rows go, the activity is last', async () => {
    // Given a waiting agent suggestion for Watsons, and a rejected template row for PX Mart
    await row({ id: 's1', vendorId: 'ws', category: 'pharmacy' })
    await row({ id: 'r1', vendorId: 'px', category: 'warehouse', source: 'template', suggestedById: null, state: 'rejected' })
    clearQueryLog(txLog)

    // When the manager adds two keys to Watsons (out of order) and one to PX Mart
    const res = await run(ADD, {
      entries: [
        { vendorId: 'ws', category: 'online' },
        { vendorId: 'ws', category: 'pharmacy' },
        { vendorId: 'px', category: 'convenience' },
      ],
    })

    // Then each vendor keeps its stored keys and gets the new ones, in the built-in order
    expect(res.errors).toBeUndefined()
    expect(res.data?.addVendorCategories).toEqual({ added: 3, skipped: [] })
    expect(v.vendorOf('ws')?.categories).toEqual(['pharmacy', 'online'])
    expect(v.vendorOf('px')?.categories).toEqual(['supermarket', 'convenience'])
    // And the waiting row of an added key is gone; the rejected row stays
    expect(rows().map((r) => r.id)).toEqual(['r1'])
    // And the vendor rows were locked first, in one statement
    expect(v.rawSql).toEqual([expect.stringMatching(/FROM "Vendor" WHERE id IN \(.*\) AND "householdId" = \? ORDER BY id COLLATE "C" FOR UPDATE/)])
    // And one VENDOR_CATEGORIES_ADDED row with the count, written LAST, and one CATALOG event
    expect(activity()).toEqual([
      expect.objectContaining({ householdId: 'hh_1', actorId: MGR, action: 'VENDOR_CATEGORIES_ADDED', details: { count: 3 } }),
    ])
    expect(txLog.calls.slice(-1)).toEqual(['householdActivity.create'])
    expect(txLog.options).toEqual([LONG_TRANSACTION])
    expect(events).toEqual(CATALOG)
  })

  it('skips a missing vendor (NOT_FOUND), an unknown key (CATEGORY_INVALID) and a key the vendor has (ALREADY_SET)', async () => {
    // Given a waiting row for the key PX Mart already has
    await row({ id: 'dup', vendorId: 'px', category: 'supermarket' })

    const res = await run(ADD, {
      entries: [
        { vendorId: 'gone', category: 'online' },
        { vendorId: 'px', category: 'grocery' },
        { vendorId: 'px', category: 'supermarket' },
        { vendorId: 'ws', category: 'online' },
        { vendorId: 'ws', category: 'online' },
      ],
    })

    expect(res.errors).toBeUndefined()
    expect(res.data?.addVendorCategories).toEqual({
      added: 1,
      skipped: [
        { index: 0, reason: 'NOT_FOUND' },
        { index: 1, reason: 'CATEGORY_INVALID' },
        { index: 2, reason: 'ALREADY_SET' },
        { index: 4, reason: 'ALREADY_SET' },
      ],
    })
    expect(v.vendorOf('px')?.categories).toEqual(['supermarket'])
    expect(v.vendorOf('ws')?.categories).toEqual(['online'])
    // The waiting row of a key the vendor has is gone too: nothing is left to propose
    expect(rows()).toEqual([])
  })

  it('records nothing and publishes nothing when nothing changed', async () => {
    const res = await run(ADD, { entries: [{ vendorId: 'px', category: 'supermarket' }] })
    expect(res.data?.addVendorCategories).toEqual({ added: 0, skipped: [{ index: 0, reason: 'ALREADY_SET' }] })
    expect(activity()).toEqual([])
    expect(events).toEqual([])
  })

  it("refuses the call for another household's vendor (FORBIDDEN) and changes nothing", async () => {
    const res = await run(ADD, {
      entries: [
        { vendorId: 'ws', category: 'online' },
        { vendorId: 'costco', category: 'online' },
      ],
    })
    expect(reasonOf(res).code).toBe('FORBIDDEN')
    expect(v.vendorOf('ws')?.categories).toEqual([])
    expect(v.vendorOf('costco')?.categories).toEqual([])
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN) and nothing changes', async () => {
    const res = await run(ADD, { entries: [{ vendorId: 'ws', category: 'online' }] }, MEM)
    expect(reasonOf(res).code).toBe('FORBIDDEN')
    expect(v.vendorOf('ws')?.categories).toEqual([])
    expect(events).toEqual([])
  })

  it('refuses more than 500 entries (TOO_MANY_IDS)', async () => {
    const entries = Array.from({ length: 501 }, () => ({ vendorId: 'ws', category: 'online' }))
    expect(reasonOf(await run(ADD, { entries }))).toEqual({ code: 'BAD_USER_INPUT', reason: 'TOO_MANY_IDS' })
  })
})

describe('rejectVendorCategories', () => {
  it('user who is a household manager can reject an AI suggestion and a template proposal', async () => {
    // Given a waiting agent row for Watsons
    await row({ id: 's1', vendorId: 'ws', category: 'pharmacy' })

    // When the manager rejects it, and a template proposal that has no row
    const res = await run(REJECT, {
      entries: [
        { vendorId: 'ws', category: 'pharmacy' },
        { vendorId: 'px', category: 'warehouse' },
      ],
    })

    // Then the agent row is rejected, and a new template row is stored as rejected
    expect(res.errors).toBeUndefined()
    expect(res.data?.rejectVendorCategories).toBe(2)
    expect(rows()).toEqual([
      { id: expect.any(String), vendorId: 'px', category: 'warehouse', source: 'template', state: 'rejected' },
      { id: 's1', vendorId: 'ws', category: 'pharmacy', source: 'agent', state: 'rejected' },
    ])
    for (const r of suggestions.state.rows) {
      expect(r.rejectedById).toBe(MGR)
      expect(r.rejectedAt).toBeInstanceOf(Date)
    }
    expect(events).toEqual(CATALOG)
  })

  it('leaves a rejected row as it is, skips a missing vendor and an unknown key, and publishes nothing then', async () => {
    const when = new Date('2026-12-20T00:00:00.000Z')
    await row({ id: 'r1', vendorId: 'ws', category: 'pharmacy', state: 'rejected', rejectedAt: when, rejectedById: 'user_old' })

    const res = await run(REJECT, {
      entries: [
        { vendorId: 'ws', category: 'pharmacy' },
        { vendorId: 'gone', category: 'online' },
        { vendorId: 'ws', category: 'grocery' },
      ],
    })

    expect(res.data?.rejectVendorCategories).toBe(0)
    expect(suggestions.state.rows).toEqual([expect.objectContaining({ id: 'r1', rejectedAt: when, rejectedById: 'user_old', source: 'agent' })])
    expect(events).toEqual([])
  })

  it("refuses the call for another household's vendor (FORBIDDEN)", async () => {
    const res = await run(REJECT, { entries: [{ vendorId: 'costco', category: 'online' }] })
    expect(reasonOf(res).code).toBe('FORBIDDEN')
    expect(suggestions.state.rows).toEqual([])
  })

  it('a household member is refused (FORBIDDEN)', async () => {
    const res = await run(REJECT, { entries: [{ vendorId: 'ws', category: 'online' }] }, MEM)
    expect(reasonOf(res).code).toBe('FORBIDDEN')
    expect(suggestions.state.rows).toEqual([])
  })
})

describe('restoreVendorCategorySuggestions', () => {
  it('user who is a household manager can restore: an AI row waits again, a template row is deleted', async () => {
    await row({ id: 'a1', vendorId: 'ws', category: 'pharmacy', state: 'rejected', rejectedAt: new Date(), rejectedById: MGR })
    await row({ id: 't1', vendorId: 'ws', category: 'online', source: 'template', suggestedById: null, state: 'rejected', rejectedAt: new Date() })

    const res = await run(RESTORE, { ids: ['a1', 't1'] })

    expect(res.errors).toBeUndefined()
    expect(res.data?.restoreVendorCategorySuggestions).toBe(2)
    expect(suggestions.state.rows).toEqual([
      expect.objectContaining({ id: 'a1', state: 'pending', rejectedAt: null, rejectedById: null }),
    ])
    expect(events).toEqual(CATALOG)
  })

  it('deletes a rejected AI row whose category the vendor has now; skips a waiting row and another household', async () => {
    await row({ id: 'a1', vendorId: 'px', category: 'supermarket', state: 'rejected', rejectedAt: new Date() })
    await row({ id: 'p1', vendorId: 'ws', category: 'online' })
    await row({ id: 'o1', vendorId: 'costco', householdId: 'hh_2', category: 'online', state: 'rejected' })

    const res = await run(RESTORE, { ids: ['a1', 'p1', 'o1'] })

    expect(res.data?.restoreVendorCategorySuggestions).toBe(1)
    expect(suggestions.state.rows.map((r) => [r.id, r.state])).toEqual([
      ['p1', 'pending'],
      ['o1', 'rejected'],
    ])
  })

  it('publishes nothing when nothing changed', async () => {
    await row({ id: 'p1', vendorId: 'ws', category: 'online' })
    expect((await run(RESTORE, { ids: ['p1', 'gone'] })).data?.restoreVendorCategorySuggestions).toBe(0)
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN)', async () => {
    await row({ id: 't1', vendorId: 'ws', category: 'online', source: 'template', state: 'rejected' })
    expect(reasonOf(await run(RESTORE, { ids: ['t1'] }, MEM)).code).toBe('FORBIDDEN')
    expect(suggestions.state.rows).toHaveLength(1)
  })
})

describe('deleteVendorCategorySuggestions', () => {
  it('user who is a household manager can delete a rejected row forever; a waiting one and another household are skipped', async () => {
    await row({ id: 'r1', vendorId: 'ws', category: 'pharmacy', state: 'rejected' })
    await row({ id: 'p1', vendorId: 'ws', category: 'online' })
    await row({ id: 'o1', vendorId: 'costco', householdId: 'hh_2', category: 'online', state: 'rejected' })

    const res = await run(DELETE, { ids: ['r1', 'p1', 'o1'] })

    expect(res.data?.deleteVendorCategorySuggestions).toBe(1)
    expect(suggestions.state.rows.map((r) => r.id)).toEqual(['p1', 'o1'])
    expect(events).toEqual(CATALOG)
  })

  it('publishes nothing when only a waiting one was named', async () => {
    await row({ id: 'p1', vendorId: 'ws', category: 'online' })
    expect((await run(DELETE, { ids: ['p1'] })).data?.deleteVendorCategorySuggestions).toBe(0)
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN)', async () => {
    await row({ id: 'r1', vendorId: 'ws', category: 'pharmacy', state: 'rejected' })
    expect(reasonOf(await run(DELETE, { ids: ['r1'] }, MEM)).code).toBe('FORBIDDEN')
    expect(suggestions.state.rows).toHaveLength(1)
  })

  it('refuses more than 500 ids (TOO_MANY_IDS)', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `id${i}`)
    expect(reasonOf(await run(DELETE, { ids }))).toEqual({ code: 'BAD_USER_INPUT', reason: 'TOO_MANY_IDS' })
  })
})
