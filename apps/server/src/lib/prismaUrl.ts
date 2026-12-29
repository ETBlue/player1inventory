// Time limits added to the database URL, so a dead connection fails and gets
// replaced instead of hanging for ever.
//
// Bug doc: docs/global/bugs/2026-12-29-bug-server-db-drop-recovery.md
//
// Prisma 6 (the Rust query engine) reads its pool settings from URL
// parameters. Its defaults:
//
// | Parameter | Default | What it limits |
// |---|---|---|
// | `connect_timeout` | 5 s | opening a new connection |
// | `pool_timeout` | 10 s | waiting for a free connection in the pool |
// | `socket_timeout` | NONE | waiting for the answer to one query |
//
// With no `socket_timeout`, a query sent on a connection that has gone silent
// (the far end dropped it, and no reset came back) waits for ever. The
// connection never goes back to the pool. When every pool connection is
// stuck like this, each new request fails with "Timed out fetching a new
// connection", and the server stays broken until it restarts.
// `scripts/db-drop-drill.ts half-open` shows it on the local E2E database.
//
// A value already in the URL wins, so the owner can change a limit with an
// environment variable alone. This function never logs or returns the URL in
// an error.

/** Seconds to wait for the answer to one query. Longer than the longest
 * interactive transaction the server allows (`LONG_TRANSACTION`, 20 s,
 * lib/transactionLimits.ts), so no query that could succeed is cut off. */
export const SOCKET_TIMEOUT_SECONDS = 30

const DEFAULTS: Record<string, string> = {
  socket_timeout: String(SOCKET_TIMEOUT_SECONDS),
}

/**
 * Returns `url` with the time limits above added, unless the URL already sets
 * them. A string that is not a `postgres:` or `postgresql:` URL comes back
 * unchanged, so Prisma gives its own error for it.
 */
export function withConnectionTimeouts(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') return url
  for (const [name, value] of Object.entries(DEFAULTS)) {
    if (!parsed.searchParams.has(name)) parsed.searchParams.set(name, value)
  }
  return parsed.toString()
}
