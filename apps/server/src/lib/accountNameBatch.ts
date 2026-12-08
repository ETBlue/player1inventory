import type { Context } from '../context.js'
import { type AccountName, accountNamesOf } from './household.js'

/**
 * One person's stored name and "deleted" flag, for a field resolver
 * (`CartItem.addedBy`, `LocationNote.updatedBy`: the GraphQL type `PersonRef`).
 * Undefined when the person has no `User` row.
 *
 * ── ONE READ PER LIST, NOT ONE PER ROW ──
 *
 * graphql-js calls a field resolver for every row of a list in one loop,
 * with no `await` between the calls. So the first call opens a batch and
 * sends it one microtask later; every call in the same loop adds its id to
 * that batch. The batch is one `accountNamesOf` read (`User`, names only,
 * never `email`). An id asked for again in the same request reuses its
 * promise, so it is never read twice.
 *
 * A context with no `requestCache` (most unit tests) reads once per call.
 */
export function accountNameOf(ctx: Context, userId: string): Promise<AccountName | undefined> {
  const cache = ctx.requestCache
  if (!cache) return accountNamesOf([userId]).then((names) => names.get(userId))
  if (!cache.accountNames) cache.accountNames = { byId: new Map() }
  const names = cache.accountNames
  const known = names.byId.get(userId)
  if (known) return known

  let batch = names.batch
  if (!batch) {
    const ids = new Set<string>()
    const opened: { ids: Set<string>; read: Promise<Map<string, AccountName>> } = {
      ids,
      read: Promise.resolve().then(() => {
        // Close the batch before reading: a later call opens a new one.
        if (names.batch === opened) names.batch = undefined
        return accountNamesOf([...ids])
      }),
    }
    names.batch = opened
    batch = opened
  }
  batch.ids.add(userId)
  const answer = batch.read.then((map) => map.get(userId))
  names.byId.set(userId, answer)
  return answer
}
