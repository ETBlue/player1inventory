import type { Context, ItemNutrientRow } from '../context.js'
import { prisma } from './prisma.js'

// The `ItemNutrient` rows of one item, for the field resolver `Item.nutrients`
// (catalog templates plan PR N1d). The MCP item answers select `nutrients` on
// EVERY item of the household (`ITEMS` in lib/mcp/documents.ts), so one read
// per item would be one database query per item.
//
// ── ONE READ PER LIST, NOT ONE PER ITEM ──
//
// graphql-js calls a field resolver for every row of a list in one loop, with
// no `await` between the calls (the same rule as `accountNameOf`,
// lib/accountNameBatch.ts). The first call opens a batch and sends it one
// microtask later; every call in the same loop adds its item id. The batch is
// ONE `findMany` with `itemId: { in: [...] }`.
//
// Unlike `accountNameOf`, an answer is NOT kept by item id after its batch:
// `setItemNutrients` answers an `Item`, and a later field of the same
// mutation document must read the rows it wrote, not an older answer.
//
// A context with no `requestCache` (most unit tests) reads once per call.

const SELECT = {
  itemId: true,
  nutrientKey: true,
  nutrientId: true,
  level: true,
  amount: true,
  unit: true,
  basis: true,
  links: true,
} as const

async function readRows(itemIds: readonly string[]): Promise<Map<string, ItemNutrientRow[]>> {
  const rows = await prisma.itemNutrient.findMany({ where: { itemId: { in: [...itemIds] } }, select: SELECT })
  const byItem = new Map<string, ItemNutrientRow[]>()
  for (const row of rows) {
    const list = byItem.get(row.itemId) ?? []
    list.push(row)
    byItem.set(row.itemId, list)
  }
  return byItem
}

export function itemNutrientRowsOf(ctx: Context, itemId: string): Promise<ItemNutrientRow[]> {
  const cache = ctx.requestCache
  if (!cache) return readRows([itemId]).then((map) => map.get(itemId) ?? [])

  let batch = cache.itemNutrientBatch
  if (!batch) {
    const ids = new Set<string>()
    const opened: NonNullable<typeof cache.itemNutrientBatch> = {
      ids,
      read: Promise.resolve().then(() => {
        // Close the batch before reading: a later call opens a new one.
        if (cache.itemNutrientBatch === opened) cache.itemNutrientBatch = undefined
        return readRows([...ids])
      }),
    }
    cache.itemNutrientBatch = opened
    batch = opened
  }
  batch.ids.add(itemId)
  return batch.read.then((map) => map.get(itemId) ?? [])
}
