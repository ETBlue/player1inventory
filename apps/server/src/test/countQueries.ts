// Count the queries a transaction makes. In production each query is one
// round trip to the database (150 to 250 ms; `lib/transactionLimits.ts`), so
// a transaction must make a FIXED number of them, not one per input row.
//
// Wrap a fake client's `$transaction` (from a world or a fake). The callback
// gets a client whose model methods log `model.method` before they run. The
// options the code passed (`LONG_TRANSACTION`) are logged too.
//
// ```ts
// const log = queryLog()
// world.extend({ $transaction: countingTransaction(world.client.$transaction, log) })
// // … run the code …
// expect(log.calls).toEqual([...])
// expect(log.options).toEqual([LONG_TRANSACTION])
// ```

export interface QueryLog {
  calls: string[]
  options: unknown[]
}

export function queryLog(): QueryLog {
  return { calls: [], options: [] }
}

/** Empty the log, for the start of the part a test measures. */
export function clearQueryLog(log: QueryLog): void {
  log.calls = []
  log.options = []
}

function counted(tx: Record<string, unknown>, log: QueryLog): Record<string, unknown> {
  return new Proxy(tx, {
    get(obj, model) {
      const value = Reflect.get(obj, model)
      if (typeof model !== 'string' || !value || typeof value !== 'object') return value
      return new Proxy(value as Record<string, unknown>, {
        get(m, method) {
          const fn = Reflect.get(m, method)
          if (typeof method !== 'string' || typeof fn !== 'function') return fn
          return (...args: unknown[]) => {
            log.calls.push(`${model}.${method}`)
            return fn.apply(m, args)
          }
        },
      })
    },
  })
}

/** A `$transaction` that runs `plain` with a counting client. Callback form only. */
export function countingTransaction(
  plain: (arg: unknown) => Promise<unknown>,
  log: QueryLog,
): (arg: unknown, options?: unknown) => Promise<unknown> {
  return async (arg, options) => {
    log.options.push(options)
    if (typeof arg !== 'function') return plain(arg)
    return plain(async (tx: Record<string, unknown>) =>
      (arg as (t: unknown) => Promise<unknown>)(counted(tx, log)),
    )
  }
}

/**
 * A client whose model methods log `model.method`, for code that runs
 * OUTSIDE a transaction (the bulk imports). Every call is one round trip.
 * Wrap the whole mocked `prisma` in the `vi.mock` factory:
 *
 * ```ts
 * const log = queryLog()
 * return { prisma: countingClient(client, log) }
 * ```
 */
export function countingClient<T extends Record<string, unknown>>(client: T, log: QueryLog): T {
  return counted(client, log) as T
}
