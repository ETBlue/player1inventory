import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GraphQLError } from 'graphql'
import type { Prisma } from '@prisma/client'
import type { Context } from '../context.js'

// ─── What this file covers ───────────────────────────────────────────────────
//
// The shared stock conversion helpers (shelf PR A, tasks A.3 and A.4b). The
// resolver tests of `applyUnitSwitch` and `applyShelfFilterPicks` cover the
// rest. This file covers what they cannot see:
//
// - `writeStockConversions` writes through the `tx` it is given, never the
//   global `prisma`. The resolver tests cannot tell the two apart: their
//   Prisma fake's rollback restores every store, whichever client wrote it.
//   Measured in task A.3: `writeStock` called without `tx` left all 113
//   `applyUnitSwitch` / stock tests green.
// - `requireStockConversions` checks every location, in order, and stops at
//   the first refusal.

const calls: string[] = []

vi.mock('./prisma.js', () => ({
  prisma: {
    itemStock: {
      upsert: async () => {
        throw new Error('the global prisma was used, not tx')
      },
    },
  },
}))

vi.mock('./authz.js', () => ({
  requireLocationRole: async (_ctx: Context, locationId: string, role: string) => {
    calls.push(`role ${locationId} ${role}`)
    if (locationId === 'loc-viewer') {
      throw new GraphQLError('Forbidden', { extensions: { code: 'FORBIDDEN' } })
    }
  },
  requireLocationItems: async (_ctx: Context, locationId: string, itemIds: string[]) => {
    calls.push(`items ${locationId} ${itemIds.join(',')}`)
  },
}))

import {
  checkStockConversions,
  requireStockConversions,
  toStockData,
  writeStockConversions,
} from './stockConversions.js'

const ctx = { userId: 'caller' } as Context

beforeEach(() => {
  calls.length = 0
})

describe('writeStockConversions', () => {
  it('writes every location through tx, with its own numbers', async () => {
    const upsert = vi.fn(async (args: unknown) => args)
    const tx = { itemStock: { upsert } } as unknown as Prisma.TransactionClient

    await writeStockConversions(tx, 'item-1', [
      { locationId: 'home', quantities: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 1 } },
      { locationId: 'office', quantities: { unpackedQuantity: 0, targetQuantity: 2, refillThreshold: 0 } },
    ])

    expect(upsert).toHaveBeenCalledTimes(2)
    expect(upsert.mock.calls.map((c) => (c[0] as { update: unknown }).update)).toEqual([
      { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 1 },
      { unpackedQuantity: 0, targetQuantity: 2, refillThreshold: 0 },
    ])
  })

  it('writes nothing for an empty list', async () => {
    const upsert = vi.fn()
    const tx = { itemStock: { upsert } } as unknown as Prisma.TransactionClient
    await writeStockConversions(tx, 'item-1', [])
    expect(upsert).not.toHaveBeenCalled()
  })
})

describe('requireStockConversions', () => {
  it('asks participant on every location and the item there, in order', async () => {
    await requireStockConversions(ctx, 'item-1', [
      { locationId: 'home', quantities: {} },
      { locationId: 'office', quantities: {} },
    ])
    expect(calls).toEqual([
      'role home participant',
      'items home item-1',
      'role office participant',
      'items office item-1',
    ])
  })

  it('one viewer location among three refuses, and the checks stop there', async () => {
    const result = requireStockConversions(ctx, 'item-1', [
      { locationId: 'home', quantities: {} },
      { locationId: 'loc-viewer', quantities: {} },
      { locationId: 'office', quantities: {} },
    ])
    await expect(result).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } })
    expect(calls).toEqual(['role home participant', 'items home item-1', 'role loc-viewer participant'])
  })
})

describe('toStockData', () => {
  it('copies the given numbers, and leaves out null', () => {
    expect(
      toStockData({ targetQuantity: 2, refillThreshold: null, unpackedQuantity: 0, isActive: null }),
    ).toEqual({ targetQuantity: 2, unpackedQuantity: 0 })
  })
})

describe('checkStockConversions (design decision C32)', () => {
  const one = (quantities: Record<string, number>) => [{ locationId: 'home', quantities }]
  const refusal = (fn: () => void) => {
    try {
      fn()
    } catch (err) {
      return (err as GraphQLError).extensions
    }
    return undefined
  }

  it('refuses a negative number in any field, with or without leavesNonConsumable', () => {
    for (const field of ['targetQuantity', 'refillThreshold', 'packedQuantity', 'unpackedQuantity']) {
      for (const leavesNonConsumable of [false, true]) {
        expect(refusal(() => checkStockConversions(one({ [field]: -1 }), { leavesNonConsumable }))).toMatchObject({
          code: 'BAD_USER_INPUT',
          reason: 'INVALID_STOCK_CONVERSION',
          locationId: 'home',
          field,
        })
      }
    }
  })

  it.each([NaN, Infinity, -Infinity])('refuses %s', (value) => {
    expect(refusal(() => checkStockConversions(one({ targetQuantity: value }), { leavesNonConsumable: false })))
      .toMatchObject({ reason: 'INVALID_STOCK_CONVERSION' })
  })

  it('refuses a fractional target or refill only when the item is left not consumable', () => {
    expect(refusal(() => checkStockConversions(one({ targetQuantity: 2.5 }), { leavesNonConsumable: true })))
      .toMatchObject({ reason: 'INVALID_STOCK_CONVERSION', field: 'targetQuantity' })
    expect(refusal(() => checkStockConversions(one({ refillThreshold: 0.5 }), { leavesNonConsumable: true })))
      .toMatchObject({ reason: 'INVALID_STOCK_CONVERSION', field: 'refillThreshold' })
    expect(
      refusal(() =>
        checkStockConversions(one({ targetQuantity: 2.5, refillThreshold: 0.5, unpackedQuantity: 0.5 }), {
          leavesNonConsumable: false,
        }),
      ),
    ).toBeUndefined()
  })

  it('refuses opened stock when the item is left not consumable', () => {
    expect(refusal(() => checkStockConversions(one({ unpackedQuantity: 0.5 }), { leavesNonConsumable: true })))
      .toMatchObject({ reason: 'INVALID_STOCK_CONVERSION', field: 'unpackedQuantity' })
  })

  it('accepts zero, whole numbers, and absent fields', () => {
    expect(
      refusal(() =>
        checkStockConversions(
          [
            { locationId: 'home', quantities: { unpackedQuantity: 0, targetQuantity: 0, refillThreshold: 0 } },
            { locationId: 'office', quantities: { targetQuantity: 3, packedQuantity: 1.5 } },
            { locationId: 'garage', quantities: { targetQuantity: null as unknown as number } },
          ],
          { leavesNonConsumable: true },
        ),
      ),
    ).toBeUndefined()
  })

  it('names the first bad location', () => {
    expect(
      refusal(() =>
        checkStockConversions(
          [
            { locationId: 'home', quantities: { targetQuantity: 3 } },
            { locationId: 'office', quantities: { targetQuantity: 2.5 } },
          ],
          { leavesNonConsumable: true },
        ),
      ),
    ).toMatchObject({ locationId: 'office' })
  })
})
