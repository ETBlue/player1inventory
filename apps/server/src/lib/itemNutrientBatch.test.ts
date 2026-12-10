import { beforeEach, describe, expect, it, vi } from 'vitest'

// `itemNutrientRowsOf` (catalog templates plan PR N1d): the rows of every item
// asked for in one loop come from ONE `findMany`.

const ROWS = [
  { itemId: 'milk', nutrientKey: 'calcium', nutrientId: null, level: 'high' },
  { itemId: 'salmon', nutrientKey: 'epa-dha', nutrientId: null, level: 'contains' },
  { itemId: 'salmon', nutrientKey: null, nutrientId: 'nut_h', level: 'declined' },
]
const findMany = vi.fn(async (args: { where: { itemId: { in: string[] } } }) =>
  ROWS.filter((row) => args.where.itemId.in.includes(row.itemId)),
)
vi.mock('./prisma.js', () => ({ prisma: { itemNutrient: { findMany: (args: never) => findMany(args) } } }))

import type { Context } from '../context.js'
import { itemNutrientRowsOf } from './itemNutrientBatch.js'

beforeEach(() => {
  findMany.mockClear()
})

describe('itemNutrientRowsOf', () => {
  it('calls in one loop share one read, and each item gets its own rows', async () => {
    const ctx: Context = { userId: 'a', requestCache: {} }

    const [milk, salmon, rice] = await Promise.all([
      itemNutrientRowsOf(ctx, 'milk'),
      itemNutrientRowsOf(ctx, 'salmon'),
      itemNutrientRowsOf(ctx, 'rice'),
    ])

    expect(milk.map((r) => r.nutrientKey)).toEqual(['calcium'])
    expect(salmon.map((r) => r.level)).toEqual(['contains', 'declined'])
    expect(rice).toEqual([])
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(findMany.mock.calls[0]?.[0].where.itemId.in).toEqual(['milk', 'salmon', 'rice'])
  })

  it('a call after the batch was sent reads again (no answer is kept)', async () => {
    const ctx: Context = { userId: 'a', requestCache: {} }
    await itemNutrientRowsOf(ctx, 'milk')
    await itemNutrientRowsOf(ctx, 'milk')

    expect(findMany).toHaveBeenCalledTimes(2)
    expect(ctx.requestCache?.itemNutrientBatch).toBeUndefined()
  })

  it('with no request cache, every call reads on its own', async () => {
    const ctx: Context = { userId: 'a' }
    await Promise.all([itemNutrientRowsOf(ctx, 'milk'), itemNutrientRowsOf(ctx, 'salmon')])
    expect(findMany).toHaveBeenCalledTimes(2)
  })
})
