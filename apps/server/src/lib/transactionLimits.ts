// The time limits of an interactive transaction that makes many queries.
//
// Prisma's defaults are 2 s to get a connection (`maxWait`) and 5 s to run
// (`timeout`). Production pays 150 to 250 ms for each query, because the
// server (Railway, region not chosen) and the database (Neon, Singapore) are
// far apart. A transaction over its limit fails with P2028, and the person
// sees "Internal error".
//
// First make the transaction do fewer queries (read with `in` before a loop,
// write with `createMany`). These limits are the safety net, not the fix.
// Pass them as the second argument: `$transaction(fn, LONG_TRANSACTION)`.
export const LONG_TRANSACTION = { timeout: 20_000, maxWait: 10_000 } as const
