import { afterEach, describe, expect, it, vi } from 'vitest'

// `suggest_vendor_categories` writes ONLY `VendorCategorySuggestion` rows
// (vendor categories plan PR VC1b, task VC1b.5; design 2026-12-19, 6.3; the
// twin of suggestLinks.writeOnly.test.ts). It never writes
// `Vendor.categories`. The tool runs through the SDK handler and the real
// `createVendorCategorySuggestions`, against a Prisma client whose WRITE
// methods throw for every model but `vendorCategorySuggestion`, and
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
  const { createVendorCategorySuggestionWorld } = await import('../../test/vendorCategorySuggestionWorld.js')
  const { householdMemberRow, householdRow } = await import('../../test/householdRows.js')
  const n = createVendorCategorySuggestionWorld()
  n.world.seedHouseholds({
    households: [householdRow('hh_a', 'user_mia')],
    householdMembers: [householdMemberRow('hh_a', 'user_mia', 'member')],
    locationMembers: [],
  })
  n.addVendor({ id: 'px', householdId: 'hh_a', categories: ['supermarket'] })

  const writes: string[] = []
  const allowed: string[] = []
  const guard = (model: string, target: Record<string, unknown>) =>
    new Proxy(target, {
      get(obj, key) {
        if (typeof key === 'string' && WRITE_METHODS.includes(key)) {
          if (model === 'vendorCategorySuggestion') {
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
import type { VendorCategorySuggestionWorld } from '../../test/vendorCategorySuggestionWorld.js'
import { type ChangeEvent, liveEvents } from '../liveEvents.js'
import { prisma } from '../prisma.js'
import { createMcpWebHandler } from './handler.js'

const spy = prisma as unknown as { $writes: string[]; $allowed: string[]; $n: VendorCategorySuggestionWorld }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('suggest_vendor_categories, against a Prisma client that refuses every other write', () => {
  it('adds one suggestion, writes no other model (not Vendor.categories), and publishes CATALOG', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const events: ChangeEvent[] = []
    const unsubscribe = liveEvents.subscribe((event) => {
      events.push(event)
    })
    const auth = { tokenId: 'tok_1', userId: 'user_mia', householdId: 'hh_a' }
    const response = await createMcpWebHandler().fetch(
      rpcRequest(1, 'tools/call', {
        name: 'suggest_vendor_categories',
        arguments: { entries: [{ vendorId: 'px', category: 'online' }] },
      }),
      { authInfo: authInfoOf(auth) },
    )
    const result = (await rpcBody(response)).result
    unsubscribe()
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toEqual({ added: 1, skipped: [] })
    expect(spy.$writes).toEqual([])
    // It did write: one createMany, on vendorCategorySuggestion.
    expect(spy.$allowed).toEqual(['vendorCategorySuggestion.createMany'])
    expect(spy.$n.suggestions.state.rows).toEqual([
      expect.objectContaining({ vendorId: 'px', category: 'online', source: 'agent', state: 'pending', suggestedById: 'user_mia' }),
    ])
    // The vendor itself is unchanged: a suggestion is not a category.
    expect(spy.$n.vendorOf('px')?.categories).toEqual(['supermarket'])
    expect(events).toEqual([expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_a', locationId: null })])
  })
})
