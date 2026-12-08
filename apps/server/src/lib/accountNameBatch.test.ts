import { beforeEach, describe, expect, it, vi } from 'vitest'

const accountNamesOf = vi.fn(async (ids: string[]) => {
  return new Map(ids.filter((id) => id !== 'ghost').map((id) => [id, { displayName: id.toUpperCase(), deleted: false }]))
})
vi.mock('./household.js', () => ({ accountNamesOf: (ids: string[]) => accountNamesOf(ids) }))

import type { Context } from '../context.js'
import { accountNameOf } from './accountNameBatch.js'

beforeEach(() => {
  accountNamesOf.mockClear()
})

describe('accountNameOf', () => {
  it('calls in one loop share one read; a repeated id is not read again', async () => {
    const ctx: Context = { userId: 'a', requestCache: {} }

    const answers = await Promise.all([
      accountNameOf(ctx, 'a'),
      accountNameOf(ctx, 'b'),
      accountNameOf(ctx, 'a'),
      accountNameOf(ctx, 'ghost'),
    ])

    expect(answers).toEqual([
      { displayName: 'A', deleted: false },
      { displayName: 'B', deleted: false },
      { displayName: 'A', deleted: false },
      undefined,
    ])
    expect(accountNamesOf).toHaveBeenCalledTimes(1)
    expect(accountNamesOf.mock.calls[0]?.[0]).toEqual(['a', 'b', 'ghost'])
  })

  it('a call after the batch was sent opens a new batch, and known ids stay cached', async () => {
    const ctx: Context = { userId: 'a', requestCache: {} }
    await accountNameOf(ctx, 'a')

    const [a, c] = await Promise.all([accountNameOf(ctx, 'a'), accountNameOf(ctx, 'c')])

    expect(a).toEqual({ displayName: 'A', deleted: false })
    expect(c).toEqual({ displayName: 'C', deleted: false })
    expect(accountNamesOf.mock.calls.map(([ids]) => ids)).toEqual([['a'], ['c']])
  })

  it('with no request cache, every call reads on its own', async () => {
    const ctx: Context = { userId: 'a' }

    await Promise.all([accountNameOf(ctx, 'a'), accountNameOf(ctx, 'b')])

    expect(accountNamesOf).toHaveBeenCalledTimes(2)
  })
})
