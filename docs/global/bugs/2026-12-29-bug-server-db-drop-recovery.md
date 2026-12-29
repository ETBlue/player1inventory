# Bug: the server may stay stuck after the database drops its connection

Status: fixed (hardening). Branch `fix/server-db-drop-recovery`.

## Short answer

- **The 1 h 40 min outage of 2026-12-28 was not caused by our server.** For the whole
  window the server kept trying to open new connections, and each try failed with
  `Can't reach database server` (97 times). It recovered on its own, with no restart, as
  soon as the database answered again. On the local E2E database the same server code
  recovers in under 1 s after a drop or after the database is down for 20 s.
- **But the drill found a real gap.** When a connection goes silent (no answer and no
  reset), a query on it waits **for ever**, and its pool slot never comes back. If every
  slot gets stuck like this, the server stays broken until it restarts. The fix adds a
  30 s limit per query (`socket_timeout`).

## Symptom

On 2026-12-28, in the full Neon E2E run on `develop` 55a48b77d (one server process, the
Playwright web server, talking to the Neon test branch):

| Time (UTC) | What the server log showed |
|---|---|
| about 09:50 | `Server has closed the connection.` (from `/e2e/cleanup`), then `Timed out fetching a new connection from the connection pool` |
| 09:50 to about 11:30 | `Can't reach database server at <host>` on almost every request (97 times). Tests 349 to 450 of 569 failed, about 1 minute each |
| about 11:30 | 92 fast failures: `Timed out fetching a new connection ... (Current connection pool timeout: 10, connection limit: 21)` |
| 11:40 to 11:52 | every test passed again, with no restart |

Neon's public status page showed no incident in that window.

## How the server connects (2026-12-29)

| Setting | Value |
|---|---|
| Client | Prisma 6.19.3, `prisma-client-js`, the Rust query engine. No driver adapter |
| URL in production | `DATABASE_URL`, the Neon **pooler** host (PgBouncer). Parameters: `sslmode`, `channel_binding` only |
| `DIRECT_URL` | used by `prisma migrate` only |
| `connection_limit` | not set: Prisma's default, CPUs × 2 + 1 (21 on the test machine) |
| `connect_timeout` | not set: 5 s |
| `pool_timeout` | not set: 10 s |
| `socket_timeout` | **not set: no limit** (before this fix) |
| Transaction limits | `LONG_TRANSACTION` 20 s (`lib/transactionLimits.ts`) |
| Railway | `railway.toml` has only `releaseCommand`. No health check. The GraphQL `health` field does not touch the database |

## The drill

`apps/server/scripts/db-drop-drill.ts` (run from `apps/server`:
`pnpm exec tsx scripts/db-drop-drill.ts <scenario> [--seconds N] [--plain]`).

It uses only the local E2E database and runs only `SELECT 1`. It puts a TCP proxy between
Prisma and Postgres and breaks the proxy, so Postgres and other worktrees are not touched.
Six workers each run a query every 250 ms. `--plain` uses the URL as it was before the fix.
The drill always ends (hard limit 5 min).

Measured on 2026-12-29 (local Postgres 17, macOS):

| Scenario | Like in real life | Before (`--plain`) | After (`socket_timeout=30`) |
|---|---|---|---|
| `reset` | Neon closes the connection | recovers in 0.3 s | recovers in 0.4 s |
| `refuse`, 20 s | database down for 20 s | recovers 0.1 s after it is back (`Can't reach database server` meanwhile) | recovers 0.1 s after it is back |
| `blackhole`, 20 s | network stalls for 20 s | calls wait the full 20 s, then work; recovers in 0.3 s | same: calls wait 20 s, then work; recovers in 0.3 s |
| `blackhole-reset`, 20 s | stall, then the far end drops the connections | calls wait 20 s; recovers in 0.3 s | same: calls wait 19.8 s; recovers in 0.3 s |
| `blackhole`, 45 s | network stalls for 45 s | (not run; same as 20 s: calls wait the whole stall) | calls fail after 30 s (`Timed out during query execution`) instead of waiting; recovers 0.3 s after the network is back |
| `half-open` | a router forgets the old connections and sends nothing back, but new connections work | **never recovers**: 6 calls still waiting after 90 s | recovers in 40.7 s (calls fail after 30.1 s with `Timed out during query execution`) |

## Root cause

1. **The outage of 2026-12-28 was outside the server.** The log shows the server opening
   new connections all the time and each one failing at connect
   (`Can't reach database server`, Prisma's 5 s `connect_timeout`). A server stuck on dead
   connections would show only `Timed out fetching a new connection`. When the database
   answered again, the same process worked at once. So the Neon test endpoint (or the
   network between this computer and it) was not reachable for about 1 h 40 min. This
   cannot be proved from our side: Neon's status page shows only incidents that hit many
   customers.
2. **The gap the drill found:** Prisma has no default `socket_timeout`. A query sent on a
   silent connection waits for ever. That slot never goes back to the pool. This is the
   one case where the server cannot recover by itself.

## Fix

- `apps/server/src/lib/prismaUrl.ts`, `withConnectionTimeouts(url)`: adds
  `socket_timeout=30` to the database URL, unless the URL already sets it. 30 s is longer
  than the longest interactive transaction the server allows (20 s), so no query that
  could succeed is cut off.
- `apps/server/src/lib/prisma.ts`, `clientDatasourceUrl(env)`: the server's client now
  always gets a URL (the E2E one, or `DATABASE_URL`) through `withConnectionTimeouts`.
  Before, production built the client with no URL and Prisma read `DATABASE_URL` itself.
- Scripts (`verify-migration.ts`, `rename-template-vendors.ts`) are not changed.

## What the owner may change (optional, not needed for the fix)

- **No production env var change is needed.** The limit is added in code. To change it,
  add `socket_timeout=<seconds>` to `DATABASE_URL` on Railway; a value in the URL wins.
- **A health check would not restart a stuck server.** Railway's health check
  (`healthcheckPath`) runs only during a deploy, not while the server runs. So this PR adds
  none.

## Tests

- `apps/server/src/lib/prismaUrl.test.ts` and new cases in `prisma.test.ts`.
- Mutations, each went red: remove the `socket_timeout` default (4 tests failed); let the
  default replace a value already in the URL (2 failed); `clientDatasourceUrl` skips
  `withConnectionTimeouts` (2 failed); `clientDatasourceUrl` ignores `DATABASE_URL`, as
  before the fix (2 failed); `SOCKET_TIMEOUT_SECONDS = 15`, below the transaction limit
  (3 failed). Restored: 44 passed.
