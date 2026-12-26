import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LinkSuggestionWorld } from '../test/linkSuggestionWorld.js'

// `createLinkSuggestions`, the writer of the MCP tool `suggest_links` (vendor
// links plan PR V1b, task V1b.6; design 2026-12-17, 4.5): the role, the ids
// of two households, the skip rules, the limits, and the event after the
// commit.

const hooks = vi.hoisted(() => ({ depth: 0, options: [] as unknown[], calls: [] as string[] }))

vi.mock('./prisma.js', async () => {
  const { createLinkSuggestionWorld } = await import('../test/linkSuggestionWorld.js')
  const l = createLinkSuggestionWorld()
  const plain = l.world.client.$transaction
  l.world.extend({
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
  return { prisma: { ...l.world.client, $l: l } }
})

import { householdMemberRow, householdRow } from '../test/householdRows.js'
import { type ChangeEvent, liveEvents } from './liveEvents.js'
import {
  createLinkSuggestions,
  type LinkSuggestionEntry,
  MAX_PENDING_LINK_SUGGESTIONS,
  TOO_MANY_PENDING_LINKS,
} from './linkSuggestions.js'
import { prisma } from './prisma.js'

const l = (prisma as unknown as { $l: LinkSuggestionWorld }).$l
const { suggestions } = l
const MEM = 'user_mem'
const OTTO = 'user_otto'
const CALLER = { userId: MEM, householdId: 'hh_1' }

const SITE = { url: 'https://www.pxmart.com.tw/', kind: 'website' }
const MAP = 'https://maps.app.goo.gl/px1'
const linksOf = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => ({ url: `https://${prefix}.example.com/${i}`, kind: 'website' }))

function seed() {
  hooks.depth = 0
  hooks.options = []
  hooks.calls = []
  l.resetAll()
  l.world.seedHouseholds({
    households: [householdRow('hh_1', 'user_owner'), householdRow('hh_2', OTTO)],
    householdMembers: [
      householdMemberRow('hh_1', 'user_owner', 'owner'),
      householdMemberRow('hh_1', MEM, 'member'),
      householdMemberRow('hh_2', OTTO, 'owner'),
    ],
    locationMembers: [],
  })
  l.addVendor({ id: 'px', householdId: 'hh_1', links: [SITE] })
  l.addVendor({ id: 'nine', householdId: 'hh_1', links: linksOf(9, 'nine') })
  l.addVendor({ id: 'costco', householdId: 'hh_2', links: [] })
}

const entry = (e: Partial<LinkSuggestionEntry>): LinkSuggestionEntry => ({
  vendorId: 'px',
  url: MAP,
  kind: 'map',
  ...e,
})

async function seedRow(row: Record<string, unknown> & { url: string }) {
  return suggestions.client.create({
    data: {
      householdId: 'hh_1',
      vendorId: 'px',
      kind: 'website',
      suggestedById: MEM,
      urlKey: new URL(row.url).href,
      ...row,
    },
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

describe('createLinkSuggestions', () => {
  it('a household member adds a suggestion, trimmed, with its key and title, and one CATALOG event after the commit', async () => {
    const answer = await createLinkSuggestions(prisma, CALLER, [
      entry({ url: `  ${MAP}  `, title: '  PX Mart, Main St.  ' }),
    ])

    expect(answer).toEqual({ added: 1, replaced: 0, skipped: [] })
    expect(suggestions.state.rows).toEqual([
      expect.objectContaining({
        householdId: 'hh_1',
        vendorId: 'px',
        url: MAP,
        urlKey: MAP,
        kind: 'map',
        title: 'PX Mart, Main St.',
        suggestedById: MEM,
        state: 'pending',
      }),
    ])
    // The vendor itself is unchanged: a suggestion is not a link
    expect(l.vendorOf('px')?.links).toEqual([SITE])
    expect(events).toEqual([
      { event: expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_1', locationId: null }), inTransaction: false },
    ])
  })

  it('a waiting suggestion sent again is replaced (kind and title), not added', async () => {
    await seedRow({ id: 'w', url: MAP, kind: 'website', title: 'Old' })

    const answer = await createLinkSuggestions(prisma, CALLER, [entry({ url: 'HTTPS://MAPS.APP.GOO.GL/px1' })])

    expect(answer).toEqual({ added: 0, replaced: 1, skipped: [] })
    expect(suggestions.state.rows).toEqual([expect.objectContaining({ id: 'w', kind: 'map', title: null })])
  })

  it('skips each entry with its reason, and writes the rest', async () => {
    // Given a rejected address for PX Mart
    await seedRow({ id: 'r', url: 'https://rejected.example.com/', state: 'rejected', rejectedAt: new Date() })

    const answer = await createLinkSuggestions(prisma, CALLER, [
      entry({ vendorId: 'gone' }), // 0
      entry({ url: 'http://shop.example.com/' }), // 1
      entry({ url: 'not a url' }), // 2
      entry({ kind: 'wikidata' }), // 3
      entry({ kind: '' }), // 4
      entry({ title: 'x'.repeat(101) }), // 5
      entry({ url: 'https://WWW.pxmart.com.tw/' }), // 6
      entry({ url: 'https://rejected.example.com/' }), // 7
      entry({ url: 'https://shop.example.com/', kind: 'online-shop', title: 'y'.repeat(100) }), // 8, written
      entry({ url: 'https://SHOP.example.com/', kind: 'online-shop' }), // 9
    ])

    expect(answer.added).toBe(1)
    expect(answer.skipped).toEqual([
      { index: 0, reason: 'TARGET_NOT_FOUND' },
      { index: 1, reason: 'URL_INVALID' },
      { index: 2, reason: 'URL_INVALID' },
      { index: 3, reason: 'KIND_INVALID' },
      { index: 4, reason: 'KIND_INVALID' },
      { index: 5, reason: 'TITLE_TOO_LONG' },
      { index: 6, reason: 'ALREADY_LINKED' },
      { index: 7, reason: 'REJECTED_BEFORE' },
      { index: 9, reason: 'DUPLICATE_IN_CALL' },
    ])
    // The rejected row is not touched
    expect(suggestions.state.rows.find((r) => r.id === 'r')).toMatchObject({ state: 'rejected', kind: 'website' })
  })

  it('skips VENDOR_FULL when links plus waiting suggestions would pass 10', async () => {
    // Given Nine has 9 links and no suggestion: one place left
    const answer = await createLinkSuggestions(prisma, CALLER, [
      entry({ vendorId: 'nine', url: 'https://a.example.com/' }),
      entry({ vendorId: 'nine', url: 'https://b.example.com/' }),
    ])
    expect(answer).toEqual({ added: 1, replaced: 0, skipped: [{ index: 1, reason: 'VENDOR_FULL' }] })

    // And once the waiting one fills the place, a new address is VENDOR_FULL,
    // but the waiting one can still be replaced
    const again = await createLinkSuggestions(prisma, CALLER, [
      entry({ vendorId: 'nine', url: 'https://c.example.com/' }),
      entry({ vendorId: 'nine', url: 'https://a.example.com/', kind: 'online-shop' }),
    ])
    expect(again).toEqual({ added: 0, replaced: 1, skipped: [{ index: 0, reason: 'VENDOR_FULL' }] })
  })

  it("refuses the whole call for another household's vendor id, and writes nothing", async () => {
    await expect(
      createLinkSuggestions(prisma, CALLER, [entry({}), entry({ vendorId: 'costco', url: 'https://c.example.com/' })]),
    ).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    expect(suggestions.state.rows).toEqual([])
    expect(events).toEqual([])
  })

  it('refuses a person with no role in the household', async () => {
    await expect(createLinkSuggestions(prisma, { userId: OTTO, householdId: 'hh_1' }, [entry({})])).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
    expect(suggestions.state.rows).toEqual([])
  })

  it('refuses more than 50 entries', async () => {
    const many = Array.from({ length: 51 }, (_, i) => entry({ url: `https://m.example.com/${i}` }))
    await expect(createLinkSuggestions(prisma, CALLER, many)).rejects.toThrow('At most 50')
  })

  it('refuses the call when the waiting suggestions would pass 500, and writes nothing', async () => {
    // Given 500 waiting suggestions on other vendors of the household
    for (let i = 0; i < MAX_PENDING_LINK_SUGGESTIONS; i += 1) {
      suggestions.state.rows.push({
        id: `p${i}`,
        householdId: 'hh_1',
        vendorId: `v${i}`,
        url: `https://p.example.com/${i}`,
        urlKey: `https://p.example.com/${i}`,
        kind: 'website',
        title: null,
        suggestedById: MEM,
        state: 'pending',
        rejectedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    }
    await expect(createLinkSuggestions(prisma, CALLER, [entry({})])).rejects.toThrow(TOO_MANY_PENDING_LINKS)
    expect(suggestions.state.rows).toHaveLength(MAX_PENDING_LINK_SUGGESTIONS)
    expect(events).toEqual([])
  })

  it('publishes nothing when every entry was skipped', async () => {
    const answer = await createLinkSuggestions(prisma, CALLER, [entry({ kind: 'nope' })])
    expect(answer.added + answer.replaced).toBe(0)
    expect(events).toEqual([])
  })
  it('uses a fixed, small number of queries in its transaction, however many entries it gets', async () => {
    // Given PX Mart has a waiting suggestion for its map (production: each
    // query is one slow round trip to the database)
    await seedRow({ url: MAP, kind: 'map' })
    l.addVendor({ id: 'empty', householdId: 'hh_1', links: [] })
    hooks.calls = []
    hooks.options = []
    // When the agent sends 9 suggestions for two vendors, one of them the
    // same map with a new title
    const answer = await createLinkSuggestions(prisma, CALLER, [
      entry({ title: 'Main St.' }),
      ...linksOf(8, 'empty').map((link) => ({ ...link, vendorId: 'empty' })),
    ])
    // Then every entry is written
    expect(answer).toEqual({ added: 8, replaced: 1, skipped: [] })
    // And the transaction made a fixed number of queries: none per new entry
    expect([...hooks.calls].sort()).toEqual(
      [
        'householdMember.findUnique',
        'vendor.findMany',
        'linkSuggestion.findMany',
        'linkSuggestion.count',
        'linkSuggestion.updateMany',
        'linkSuggestion.createMany',
      ].sort(),
    )
    // And it asks for a longer time limit than Prisma's 5 seconds
    expect(hooks.options).toEqual([{ timeout: 20_000, maxWait: 10_000 }])
  })

  it('skips a waiting suggestion that a manager rejected while the call ran, and never changes it', async () => {
    // Given a waiting suggestion that is rejected between the read and the write
    await seedRow({ url: MAP, kind: 'map' })
    const plainUpdateMany = suggestions.client.updateMany
    let rejectedOnce = false
    suggestions.client.updateMany = async (args) => {
      if (!rejectedOnce) {
        rejectedOnce = true
        await plainUpdateMany({ where: { vendorId: 'px' }, data: { state: 'rejected', rejectedAt: new Date() } })
      }
      return plainUpdateMany(args)
    }
    try {
      // When the agent sends it again with a title
      const answer = await createLinkSuggestions(prisma, CALLER, [entry({ title: 'Main St.' })])
      // Then it is skipped as rejected, and the row keeps its old title
      expect(answer).toEqual({ added: 0, replaced: 0, skipped: [{ index: 0, reason: 'REJECTED_BEFORE' }] })
      expect(suggestions.state.rows.map((r) => [r.state, r.title])).toEqual([['rejected', null]])
    } finally {
      suggestions.client.updateMany = plainUpdateMany
    }
  })
})
