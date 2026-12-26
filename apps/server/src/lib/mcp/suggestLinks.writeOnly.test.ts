import { afterEach, describe, expect, it, vi } from 'vitest'

// `suggest_links` writes ONLY `LinkSuggestion` rows (vendor links plan PR V1b,
// task V1b.6; design 2026-12-17, 4.5, "The write-only test"; the twin of
// suggestNames.writeOnly.test.ts). The tool runs through the SDK handler and
// the real `createLinkSuggestions`, against a Prisma client whose WRITE
// methods throw for every model but `linkSuggestion`, and
// whose root write methods throw too. `$transaction` runs its callback with
// the same guarded client, so a write inside the transaction is caught as
// well. A tool that wrote anything else would answer "Internal error".

const WRITE_METHODS = [
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]
const WRITE_ROOT = ['$executeRaw', '$executeRawUnsafe']

vi.mock('../prisma.js', async () => {
  const { createLinkSuggestionWorld } = await import('../../test/linkSuggestionWorld.js')
  const { householdMemberRow, householdRow } = await import('../../test/householdRows.js')
  const n = createLinkSuggestionWorld()
  n.world.seedHouseholds({
    households: [householdRow('hh_a', 'user_mia')],
    householdMembers: [householdMemberRow('hh_a', 'user_mia', 'member')],
    locationMembers: [],
  })
  n.addVendor({ id: 'px', householdId: 'hh_a', links: [{ url: 'https://www.pxmart.com.tw/', kind: 'website' }] })

  const writes: string[] = []
  const allowed: string[] = []
  const guard = (model: string, target: Record<string, unknown>) =>
    new Proxy(target, {
      get(obj, key) {
        if (typeof key === 'string' && WRITE_METHODS.includes(key)) {
          if (model === 'linkSuggestion') {
            allowed.push(`${model}.${key}`)
            return Reflect.get(obj, key)
          }
          return () => {
            writes.push(`${model}.${key}`)
            throw new Error(`writeOnly.test: ${model}.${key} is a write`)
          }
        }
        return Reflect.get(obj, key)
      },
    })
  const client = n.world.client as unknown as Record<string, unknown>
  const prisma: Record<string, unknown> = new Proxy(client, {
    get(obj, key) {
      if (key === '$writes') return writes
      if (key === '$allowed') return allowed
      if (key === '$n') return n
      if (key === '$transaction') return async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)
      if (typeof key === 'string' && WRITE_ROOT.includes(key)) {
        return () => {
          writes.push(key)
          throw new Error(`writeOnly.test: ${key} is a write`)
        }
      }
      const value = Reflect.get(obj, key)
      return value && typeof value === 'object' && typeof key === 'string' ? guard(key, value as Record<string, unknown>) : value
    },
  })
  return { prisma }
})

import { authInfoOf, rpcBody, rpcRequest } from '../../test/mcpRpc.js'
import type { LinkSuggestionWorld } from '../../test/linkSuggestionWorld.js'
import { type ChangeEvent, liveEvents } from '../liveEvents.js'
import { prisma } from '../prisma.js'
import { createMcpWebHandler } from './handler.js'

const spy = prisma as unknown as { $writes: string[]; $allowed: string[]; $n: LinkSuggestionWorld }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('suggest_links, against a Prisma client that refuses every other write', () => {
  it('adds one suggestion, writes no other model, and publishes CATALOG', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const events: ChangeEvent[] = []
    const unsubscribe = liveEvents.subscribe((event) => {
      events.push(event)
    })
    const auth = { tokenId: 'tok_1', userId: 'user_mia', householdId: 'hh_a' }
    const response = await createMcpWebHandler().fetch(
      rpcRequest(1, 'tools/call', {
        name: 'suggest_links',
        arguments: { entries: [{ vendorId: 'px', url: 'https://maps.app.goo.gl/px1', kind: 'map', title: 'Main St.' }] },
      }),
      { authInfo: authInfoOf(auth) },
    )
    const result = (await rpcBody(response)).result
    unsubscribe()
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toEqual({ added: 1, replaced: 0, skipped: [] })
    expect(spy.$writes).toEqual([])
    // It did write: one createMany, on linkSuggestion (an upsert until 2026-12-26).
    expect(spy.$allowed).toEqual(['linkSuggestion.createMany'])
    expect(spy.$n.suggestions.state.rows).toEqual([
      expect.objectContaining({ vendorId: 'px', url: 'https://maps.app.goo.gl/px1', kind: 'map', title: 'Main St.' }),
    ])
    // The vendor itself is unchanged: a suggestion is not a link.
    expect(spy.$n.vendorOf('px')?.links).toEqual([{ url: 'https://www.pxmart.com.tw/', kind: 'website' }])
    expect(events).toEqual([expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_a', locationId: null })])
  })
})
