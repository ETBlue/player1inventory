import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import type { LinkSuggestionWorld } from '../test/linkSuggestionWorld.js'

// The review of link suggestions (vendor links plan PR V1b, tasks V1b.3 and
// V1b.5; design 2026-12-17, 4.4): `linkSuggestions`, `acceptLinkSuggestions`,
// `rejectLinkSuggestions`, `restoreLinkSuggestions`, `deleteLinkSuggestions`,
// and the `CATALOG` event of each.
//
// ── THE FIXTURE ──
//
// | Person | Household | Role |
// |---|---|---|
// | MGR | hh_1 | manager |
// | MEM | hh_1 | member |
// | OTTO | hh_2 | owner (a stranger) |
//
// hh_1: the vendor PX Mart (one website link), the vendor Full (10 links),
// the vendor Nine (9 links). hh_2: the vendor Costco.

const txLog = vi.hoisted(() => ({ calls: [] as string[], options: [] as unknown[] }))

vi.mock('../lib/prisma.js', async () => {
  const { createLinkSuggestionWorld } = await import('../test/linkSuggestionWorld.js')
  const { countingTransaction } = await import('../test/countQueries.js')
  const l = createLinkSuggestionWorld()
  l.world.extend({ $transaction: countingTransaction(l.world.client.$transaction, txLog) })
  return { prisma: { ...l.world.client, $l: l } }
})

import { prisma } from '../lib/prisma.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { clearQueryLog } from '../test/countQueries.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const l = (prisma as unknown as { $l: LinkSuggestionWorld }).$l
const { world, suggestions } = l

const MGR = 'user_mgr'
const MEM = 'user_mem'
const OTTO = 'user_otto'

const SITE = { url: 'https://www.pxmart.com.tw/', kind: 'website' }
const MAP = 'https://maps.app.goo.gl/px1'
const SHOP = 'https://shop.pxmart.com.tw/'
const linksOf = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => ({ url: `https://${prefix}.example.com/${i}`, kind: 'website' }))

function seed() {
  l.resetAll()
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
  l.addVendor({ id: 'px', householdId: 'hh_1', links: [SITE] })
  l.addVendor({ id: 'full', householdId: 'hh_1', links: linksOf(10, 'full') })
  l.addVendor({ id: 'nine', householdId: 'hh_1', links: linksOf(9, 'nine') })
  l.addVendor({ id: 'costco', householdId: 'hh_2', links: [] })
}

let at = Date.parse('2026-12-17T00:00:00.000Z')
async function suggest(row: { id: string; vendorId: string; url: string } & Record<string, unknown>) {
  at += 1000
  return suggestions.client.create({
    data: {
      householdId: 'hh_1',
      kind: 'website',
      // The member whose token sent it (any household role may send).
      suggestedById: MEM,
      urlKey: new URL(row.url).href,
      createdAt: new Date(at),
      ...row,
    },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown> = {}, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

const LIST = `query L($state: LinkSuggestionState!) {
  linkSuggestions(state: $state) { id vendorId url kind title state rejectedAt suggestedBy { userId } }
}`
const ACCEPT = `mutation A($ids: [ID!]!) { acceptLinkSuggestions(ids: $ids) { added skipped { id reason } } }`
const REJECT = `mutation R($ids: [ID!]!) { rejectLinkSuggestions(ids: $ids) }`
const RESTORE = `mutation S($ids: [ID!]!) { restoreLinkSuggestions(ids: $ids) }`
const DELETE = `mutation D($ids: [ID!]!) { deleteLinkSuggestions(ids: $ids) }`

const activity = () => world.households.state.householdActivities
const rowIds = () => suggestions.state.rows.map((r) => r.id).sort()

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

describe('linkSuggestions', () => {
  it('user who is a household member can read the waiting and the rejected suggestions, oldest first', async () => {
    // Given two pending and one rejected suggestion, and one of another household
    await suggest({ id: 'b', vendorId: 'px', url: SHOP, kind: 'online-shop', title: 'Online shop' })
    await suggest({ id: 'a', vendorId: 'px', url: MAP, kind: 'map' })
    await suggest({ id: 'r', vendorId: 'nine', url: 'https://x.example.com/', state: 'rejected', rejectedAt: new Date() })
    await suggest({ id: 'o', vendorId: 'costco', householdId: 'hh_2', url: 'https://costco.example.com/' })

    // When a member reads each list
    const pending = await run(LIST, { state: 'pending' }, MEM)
    const rejected = await run(LIST, { state: 'rejected' }, MEM)

    // Then each holds only this household's rows of that state
    expect(pending.errors).toBeUndefined()
    expect(pending.data?.linkSuggestions).toEqual([
      { id: 'b', vendorId: 'px', url: SHOP, kind: 'online-shop', title: 'Online shop', state: 'pending', rejectedAt: null, suggestedBy: { userId: MEM } },
      { id: 'a', vendorId: 'px', url: MAP, kind: 'map', title: null, state: 'pending', rejectedAt: null, suggestedBy: { userId: MEM } },
    ])
    expect((rejected.data?.linkSuggestions as { id: string }[]).map((r) => r.id)).toEqual(['r'])
  })
})

describe('acceptLinkSuggestions', () => {
  it('user who is a household manager can add suggested links: they go to the END of the vendor links, and the suggestions go', async () => {
    // Given two pending suggestions for PX Mart, the second with a title
    await suggest({ id: 's1', vendorId: 'px', url: MAP, kind: 'map' })
    await suggest({ id: 's2', vendorId: 'px', url: SHOP, kind: 'online-shop', title: 'Online shop' })

    // When the manager accepts both
    const res = await run(ACCEPT, { ids: ['s2', 's1'] })

    // Then both links are appended after the stored one, oldest suggestion first
    expect(res.errors).toBeUndefined()
    expect(res.data?.acceptLinkSuggestions).toEqual({ added: 2, skipped: [] })
    expect(l.vendorOf('px')?.links).toEqual([
      SITE,
      { url: MAP, kind: 'map' },
      { url: SHOP, kind: 'online-shop', title: 'Online shop' },
    ])
    // And the suggestions are gone
    expect(rowIds()).toEqual([])
    // And the vendor row was locked first
    expect(l.rawSql).toEqual([expect.stringMatching(/FROM "Vendor" WHERE id IN \(.*\) AND "householdId" = \? ORDER BY id COLLATE "C" FOR UPDATE/)])
    // And one LINKS_ADDED row with the count, and one CATALOG event
    expect(activity()).toEqual([expect.objectContaining({ householdId: 'hh_1', actorId: MGR, action: 'LINKS_ADDED', details: { count: 2 } })])
    expect(events).toEqual(CATALOG)
  })

  it('asks for a longer time limit than Prisma\'s 5 seconds: one write per vendor', async () => {
    await suggest({ id: 's1', vendorId: 'px', url: MAP, kind: 'map' })
    clearQueryLog(txLog)
    expect((await run(ACCEPT, { ids: ['s1'] })).data?.acceptLinkSuggestions).toEqual({ added: 1, skipped: [] })
    expect(txLog.options).toEqual([LONG_TRANSACTION])
  })

  it('skips an address the vendor already has (ALREADY_LINKED) and deletes that suggestion', async () => {
    // Given a suggestion for the address PX Mart already has, in another case
    await suggest({ id: 'dup', vendorId: 'px', url: 'HTTPS://WWW.PXMART.COM.TW/' })

    const res = await run(ACCEPT, { ids: ['dup'] })

    expect(res.data?.acceptLinkSuggestions).toEqual({ added: 0, skipped: [{ id: 'dup', reason: 'ALREADY_LINKED' }] })
    expect(l.vendorOf('px')?.links).toEqual([SITE])
    expect(rowIds()).toEqual([])
    // No link was added, so no activity row; a row was deleted, so an event
    expect(activity()).toEqual([])
    expect(events).toEqual(CATALOG)
  })

  it('skips a suggestion for a vendor with 10 links (LINKS_TOO_MANY): it stays pending; a vendor with 9 takes one', async () => {
    // Given one suggestion for Full (10 links) and two for Nine (9 links)
    await suggest({ id: 'f', vendorId: 'full', url: 'https://more.example.com/' })
    await suggest({ id: 'n1', vendorId: 'nine', url: 'https://one.example.com/' })
    await suggest({ id: 'n2', vendorId: 'nine', url: 'https://two.example.com/' })

    const res = await run(ACCEPT, { ids: ['f', 'n1', 'n2'] })

    expect(res.data?.acceptLinkSuggestions).toEqual({
      added: 1,
      skipped: [
        { id: 'f', reason: 'LINKS_TOO_MANY' },
        { id: 'n2', reason: 'LINKS_TOO_MANY' },
      ],
    })
    expect(l.vendorOf('full')?.links).toHaveLength(10)
    expect(l.vendorOf('nine')?.links).toHaveLength(10)
    expect((l.vendorOf('nine')?.links as { url: string }[])[9]?.url).toBe('https://one.example.com/')
    // The skipped ones still wait
    expect(rowIds()).toEqual(['f', 'n2'])
    expect(suggestions.state.rows.every((r) => r.state === 'pending')).toBe(true)
  })

  it("skips another household's id, a rejected row and a missing id (NOT_FOUND), and changes nothing", async () => {
    await suggest({ id: 'o', vendorId: 'costco', householdId: 'hh_2', url: 'https://costco.example.com/' })
    await suggest({ id: 'r', vendorId: 'px', url: MAP, state: 'rejected', rejectedAt: new Date() })

    const res = await run(ACCEPT, { ids: ['o', 'r', 'gone'] })

    expect(res.errors).toBeUndefined()
    expect(res.data?.acceptLinkSuggestions).toEqual({
      added: 0,
      skipped: [
        { id: 'o', reason: 'NOT_FOUND' },
        { id: 'r', reason: 'NOT_FOUND' },
        { id: 'gone', reason: 'NOT_FOUND' },
      ],
    })
    expect(l.vendorOf('costco')?.links).toEqual([])
    expect(l.vendorOf('px')?.links).toEqual([SITE])
    expect(rowIds()).toEqual(['o', 'r'])
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN) and nothing changes', async () => {
    await suggest({ id: 's1', vendorId: 'px', url: MAP, kind: 'map' })
    const res = await run(ACCEPT, { ids: ['s1'] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(l.vendorOf('px')?.links).toEqual([SITE])
    expect(rowIds()).toEqual(['s1'])
    expect(events).toEqual([])
  })

  it('refuses more than 500 ids (TOO_MANY_IDS)', async () => {
    const res = await run(ACCEPT, { ids: Array.from({ length: 501 }, (_, i) => `id${i}`) })
    expect(res.errors?.[0]?.extensions).toMatchObject({ code: 'BAD_USER_INPUT', reason: 'TOO_MANY_IDS' })
  })
})

describe('rejectLinkSuggestions', () => {
  it('user who is a household manager can reject a waiting suggestion', async () => {
    await suggest({ id: 's1', vendorId: 'px', url: MAP, kind: 'map' })
    await suggest({ id: 'o', vendorId: 'costco', householdId: 'hh_2', url: 'https://costco.example.com/' })

    const res = await run(REJECT, { ids: ['s1', 'o'] })

    expect(res.data?.rejectLinkSuggestions).toBe(1)
    expect(suggestions.state.rows.find((r) => r.id === 's1')).toMatchObject({ state: 'rejected', rejectedAt: expect.any(Date) })
    // Another household's row is not touched
    expect(suggestions.state.rows.find((r) => r.id === 'o')).toMatchObject({ state: 'pending' })
    expect(events).toEqual(CATALOG)
  })

  it('publishes nothing when nothing changed', async () => {
    const res = await run(REJECT, { ids: ['gone'] })
    expect(res.data?.rejectLinkSuggestions).toBe(0)
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN)', async () => {
    await suggest({ id: 's1', vendorId: 'px', url: MAP, kind: 'map' })
    const res = await run(REJECT, { ids: ['s1'] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(suggestions.state.rows[0]?.state).toBe('pending')
  })
})

describe('restoreLinkSuggestions', () => {
  it('user who is a household manager can restore a rejected suggestion', async () => {
    await suggest({ id: 'r', vendorId: 'px', url: MAP, kind: 'map', state: 'rejected', rejectedAt: new Date() })

    const res = await run(RESTORE, { ids: ['r'] })

    expect(res.data?.restoreLinkSuggestions).toBe(1)
    expect(suggestions.state.rows[0]).toMatchObject({ state: 'pending', rejectedAt: null })
    expect(events).toEqual(CATALOG)
  })

  it('skips a rejected row whose address is a link of the vendor now: it stays rejected', async () => {
    // Given a rejected suggestion for an address a person then added by hand
    await suggest({ id: 'r', vendorId: 'px', url: 'https://WWW.pxmart.com.tw/', state: 'rejected', rejectedAt: new Date() })

    const res = await run(RESTORE, { ids: ['r'] })

    expect(res.data?.restoreLinkSuggestions).toBe(0)
    expect(suggestions.state.rows[0]?.state).toBe('rejected')
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN)', async () => {
    await suggest({ id: 'r', vendorId: 'px', url: MAP, state: 'rejected', rejectedAt: new Date() })
    const res = await run(RESTORE, { ids: ['r'] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(suggestions.state.rows[0]?.state).toBe('rejected')
  })
})

describe('deleteLinkSuggestions', () => {
  it('user who is a household manager can delete a rejected suggestion forever; a waiting one is skipped', async () => {
    await suggest({ id: 'r', vendorId: 'px', url: MAP, state: 'rejected', rejectedAt: new Date() })
    await suggest({ id: 'p', vendorId: 'px', url: SHOP })

    const res = await run(DELETE, { ids: ['r', 'p'] })

    expect(res.data?.deleteLinkSuggestions).toBe(1)
    expect(rowIds()).toEqual(['p'])
    expect(events).toEqual(CATALOG)
  })

  it('publishes nothing when only a waiting one was named', async () => {
    await suggest({ id: 'p', vendorId: 'px', url: SHOP })
    const res = await run(DELETE, { ids: ['p'] })
    expect(res.data?.deleteLinkSuggestions).toBe(0)
    expect(rowIds()).toEqual(['p'])
    expect(events).toEqual([])
  })

  it('a household member is refused (FORBIDDEN)', async () => {
    await suggest({ id: 'r', vendorId: 'px', url: MAP, state: 'rejected', rejectedAt: new Date() })
    const res = await run(DELETE, { ids: ['r'] }, MEM)
    expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
    expect(rowIds()).toEqual(['r'])
  })
})
