import { afterEach, describe, expect, it, vi } from 'vitest'

// `suggest_names` writes ONLY `NameSuggestion` rows (catalog templates plan PR
// M1, task M1.5; design 9.5, "The read-only tests"). The tool runs through
// the SDK handler and the real `createNameSuggestions`, against a Prisma
// client whose WRITE methods throw for every model but `nameSuggestion`, and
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
  const { createNameSuggestionWorld } = await import('../../test/nameSuggestionWorld.js')
  const { householdMemberRow, householdRow } = await import('../../test/householdRows.js')
  const n = createNameSuggestionWorld()
  n.world.seedHouseholds({
    households: [householdRow('hh_a', 'user_mia')],
    householdMembers: [householdMemberRow('hh_a', 'user_mia', 'member')],
    locationMembers: [],
  })
  n.addRow('item', { id: 'milk', householdId: 'hh_a', name: 'Milk', names: { en: 'Milk' } })

  const writes: string[] = []
  const allowed: string[] = []
  const guard = (model: string, target: Record<string, unknown>) =>
    new Proxy(target, {
      get(obj, key) {
        if (typeof key === 'string' && WRITE_METHODS.includes(key)) {
          if (model === 'nameSuggestion') {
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
import type { NameSuggestionWorld } from '../../test/nameSuggestionWorld.js'
import { type ChangeEvent, liveEvents } from '../liveEvents.js'
import { prisma } from '../prisma.js'
import { createMcpWebHandler } from './handler.js'

const spy = prisma as unknown as { $writes: string[]; $allowed: string[]; $n: NameSuggestionWorld }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('suggest_names, against a Prisma client that refuses every other write', () => {
  it('adds one suggestion, writes no other model, and publishes CATALOG', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const events: ChangeEvent[] = []
    const unsubscribe = liveEvents.subscribe((event) => {
      events.push(event)
    })
    const auth = { tokenId: 'tok_1', userId: 'user_mia', householdId: 'hh_a' }
    const response = await createMcpWebHandler().fetch(
      rpcRequest(1, 'tools/call', {
        name: 'suggest_names',
        arguments: { suggestions: [{ kind: 'item', targetId: 'milk', lang: 'tw', text: '牛奶' }] },
      }),
      { authInfo: authInfoOf(auth) },
    )
    const result = (await rpcBody(response)).result
    unsubscribe()
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toEqual({ added: 1, replaced: 0, skipped: [] })
    expect(spy.$writes).toEqual([])
    // It did write: one createMany, on nameSuggestion (an upsert per entry
    // until 2026-12-26; until plan PR M1b a 30-day delete of rejected rows
    // ran first). It READS the rejected
    // template proposals (nameProposalRejection) but never writes them.
    expect(spy.$allowed).toEqual(['nameSuggestion.createMany'])
    expect(spy.$n.suggestions.state.rows).toEqual([expect.objectContaining({ itemId: 'milk', text: '牛奶', field: 'names' })])
    // The catalog row itself is unchanged: a suggestion is not a name.
    expect(spy.$n.rowOf('item', 'milk')).toMatchObject({ names: { en: 'Milk' } })
    expect(events).toEqual([expect.objectContaining({ kind: 'CATALOG', householdId: 'hh_a', locationId: null })])
  })
})
