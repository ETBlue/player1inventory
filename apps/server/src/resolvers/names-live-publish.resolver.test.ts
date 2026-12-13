import { ApolloServer } from '@apollo/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '../context.js'
import { type ChangeEvent, liveEvents } from '../lib/liveEvents.js'
import { resolvers } from '../resolvers/index.js'
import { typeDefs } from '../schema/index.js'
import type { NameSuggestionWorld } from '../test/nameSuggestionWorld.js'

// The live events of the six name suggestion writes (catalog templates plan
// PR M1, task M1.4; plan PR M1b added `deleteNameSuggestions`,
// `rejectNameProposals` and `restoreNameProposals`). `live-publish.guard.test.ts` lists them in `publishes`;
// this file checks each one really publishes:
//
// | Check | Why |
// |---|---|
// | ONE household-level `CATALOG` event for hh_1 | the web refetches `NameSuggestions` and the catalog |
// | sent when no `$transaction` callback is running | an event inside it can reach a tab before the commit |
// | nothing for a household member (refused) | nothing changed |
// | nothing for a call that changed nothing | "A write that changes nothing publishes nothing" |

const hooks = vi.hoisted(() => ({ depth: 0 }))

vi.mock('../lib/prisma.js', async () => {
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

import { prisma } from '../lib/prisma.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const n = (prisma as unknown as { $n: NameSuggestionWorld }).$n
const MGR = 'user_mgr'
const MEM = 'user_mem'

async function seed() {
  hooks.depth = 0
  n.resetAll()
  n.world.seedHouseholds({
    households: [householdRow('hh_1', MGR)],
    householdMembers: [householdMemberRow('hh_1', MGR, 'manager'), householdMemberRow('hh_1', MEM, 'member')],
    locationMembers: [],
  })
  n.addRow('tag', { id: 'dairy', householdId: 'hh_1', name: 'Dairy', names: { en: 'Dairy' } })
  const base = { householdId: 'hh_1', field: 'names', lang: 'tw', source: 'mcp', suggestedById: 'u_agent' }
  await n.suggestions.client.create({ data: { ...base, id: 'ns_pending', tagId: 'dairy', text: '乳製品' } })
  n.addRow('vendor', { id: 'costco', householdId: 'hh_1', name: 'Costco', names: { en: 'Costco' } })
  await n.suggestions.client.create({
    data: { ...base, id: 'ns_rejected', vendorId: 'costco', text: '好市多', state: 'rejected', rejectedAt: new Date() },
  })
  await n.rejections.client.create({
    data: { id: 'npr_seed', householdId: 'hh_1', tagId: 'dairy', field: 'names', lang: 'tw', text: '奶類', rejectedById: MGR },
  })
}

const server = new ApolloServer<Context>({ typeDefs, resolvers })

async function run(query: string, variables: Record<string, unknown>, userId = MGR) {
  const res = await server.executeOperation({ query, variables }, { contextValue: { userId } })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult
}

type Seen = { event: ChangeEvent; inTransaction: boolean }
let seen: Seen[] = []
let unsubscribe: () => void = () => undefined

beforeEach(async () => {
  await seed()
  seen = []
  unsubscribe = liveEvents.subscribe((event) => {
    seen.push({ event, inTransaction: hooks.depth > 0 })
  })
})

afterEach(() => unsubscribe())

const APPLY = `mutation A($fills: [NameFillInput!]!) { applyNames(fills: $fills) { filled } }`
const CASES: { field: string; query: string; vars: Record<string, unknown>; noChange: Record<string, unknown> }[] = [
  {
    field: 'applyNames',
    query: APPLY,
    vars: { fills: [{ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '乳製品' }] },
    noChange: { fills: [{ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'en', text: 'Milk things' }] },
  },
  {
    field: 'rejectNameSuggestions',
    query: `mutation R($ids: [ID!]!) { rejectNameSuggestions(ids: $ids) }`,
    vars: { ids: ['ns_pending'] },
    noChange: { ids: ['nope'] },
  },
  {
    field: 'restoreNameSuggestions',
    query: `mutation S($ids: [ID!]!) { restoreNameSuggestions(ids: $ids) }`,
    vars: { ids: ['ns_rejected'] },
    noChange: { ids: ['nope'] },
  },
  {
    field: 'deleteNameSuggestions',
    query: `mutation D($ids: [ID!]!) { deleteNameSuggestions(ids: $ids) }`,
    vars: { ids: ['ns_rejected'] },
    // A pending row is skipped: nothing deleted, nothing published.
    noChange: { ids: ['ns_pending'] },
  },
  {
    field: 'rejectNameProposals',
    query: `mutation RP($p: [NameProposalInput!]!) { rejectNameProposals(proposals: $p) }`,
    vars: { p: [{ kind: 'vendor', targetId: 'costco', field: 'names', lang: 'tw', text: '好市多' }] },
    // Already rejected with the same text: nothing new is stored.
    noChange: { p: [{ kind: 'tag', targetId: 'dairy', field: 'names', lang: 'tw', text: '奶類' }] },
  },
  {
    field: 'restoreNameProposals',
    query: `mutation SP($ids: [ID!]!) { restoreNameProposals(ids: $ids) }`,
    vars: { ids: ['npr_seed'] },
    noChange: { ids: ['nope'] },
  },
]

describe('name suggestion writes publish CATALOG after the commit', () => {
  for (const c of CASES) {
    it(`${c.field}: one CATALOG event after the commit`, async () => {
      const res = await run(c.query, c.vars)
      expect(res.errors).toBeUndefined()
      expect(seen).toEqual([
        {
          event: expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_1', locationId: null }),
          inTransaction: false,
        },
      ])
    })

    it(`${c.field}: nothing for a household member (refused)`, async () => {
      const res = await run(c.query, c.vars, MEM)
      expect(res.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
      expect(seen).toEqual([])
    })

    it(`${c.field}: nothing when it changed nothing`, async () => {
      const res = await run(c.query, c.noChange)
      expect(res.errors).toBeUndefined()
      expect(seen).toEqual([])
    })
  }
})
