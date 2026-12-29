// A drill: how fast does Prisma recover when the database connection drops?
//
// Bug doc: docs/global/bugs/2026-12-29-bug-server-db-drop-recovery.md
//
// It uses ONLY the local E2E database (`E2E_LOCAL_DATABASE_URL` in
// apps/server/.env, checked by `assertLocalE2eDatabaseUrl`). It runs only
// `SELECT 1`, so it changes no data. It never stops Postgres: it puts a small
// TCP proxy between Prisma and Postgres, and breaks the proxy instead. Other
// worktrees that use the same Postgres are not touched.
//
// Usage (from apps/server):
//
//   pnpm exec tsx scripts/db-drop-drill.ts <scenario> [--seconds N] [--plain]
//
// | Scenario | What the proxy does | Like in real life |
// |---|---|---|
// | `reset` | closes every open connection | Neon closes the connection (`Server has closed the connection.`) |
// | `refuse` | closes every connection and refuses new ones for N s | the database is down for N s |
// | `blackhole` | stops passing bytes (old and new connections) for N s, then passes them again | the network stalls for N s |
// | `blackhole-reset` | as `blackhole`, then closes every connection | the network stalls, and the far end has dropped the connections meanwhile |
// | `half-open` | the open connections stop passing bytes FOR EVER; new connections work | a router or NAT forgets the old connections and sends nothing back (no reset) |
//
// `--plain` builds the client with the URL as it is (no timeouts added), as
// the server did before the fix. Without it, the URL goes through
// `withConnectionTimeouts` (src/lib/prismaUrl.ts), as the server does now.
//
// It prints no URL and no host.
import { existsSync, readFileSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { parse } from 'dotenv'
import { assertLocalE2eDatabaseUrl } from '../src/lib/databaseUrl.js'
import { withConnectionTimeouts } from '../src/lib/prismaUrl.js'

type Scenario = 'reset' | 'refuse' | 'blackhole' | 'blackhole-reset' | 'half-open'
const SCENARIOS: readonly Scenario[] = ['reset', 'refuse', 'blackhole', 'blackhole-reset', 'half-open']

const WORKERS = 6
const TICK_MS = 250
const WATCH_AFTER_MS = 90_000
/** The drill always ends: a frozen call must never keep it alive. */
const HARD_LIMIT_MS = 5 * 60_000

function readLocalUrl(): string {
  const envPath = join(fileURLToPath(new URL('..', import.meta.url)), '.env')
  if (!existsSync(envPath)) throw new Error('apps/server/.env is missing.')
  const env = parse(readFileSync(envPath))
  const url = env.E2E_LOCAL_DATABASE_URL
  if (!url) throw new Error('E2E_LOCAL_DATABASE_URL is unset in apps/server/.env.')
  assertLocalE2eDatabaseUrl(url, env)
  return url
}

/** A TCP proxy we can break on purpose. */
class Proxy {
  private server: net.Server
  private pairs = new Set<{ a: net.Socket; b: net.Socket }>()
  private frozen: net.Socket[] = []
  private refusing = false
  private stalled = false
  port = 0

  constructor(
    private targetHost: string,
    private targetPort: number,
  ) {
    this.server = net.createServer((client) => this.onClient(client))
  }

  private onClient(client: net.Socket): void {
    if (this.refusing) {
      client.destroy()
      return
    }
    const upstream = net.connect(this.targetPort, this.targetHost)
    const pair = { a: client, b: upstream }
    this.pairs.add(pair)
    const drop = () => {
      client.destroy()
      upstream.destroy()
      this.pairs.delete(pair)
    }
    client.on('error', drop).on('close', drop)
    upstream.on('error', drop).on('close', drop)
    client.pipe(upstream)
    upstream.pipe(client)
    if (this.stalled) {
      client.pause()
      upstream.pause()
    }
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve))
    const address = this.server.address()
    if (address === null || typeof address === 'string') throw new Error('no port')
    this.port = address.port
  }

  closeAll(): void {
    for (const { a, b } of [...this.pairs]) {
      a.destroy()
      b.destroy()
    }
    this.pairs.clear()
  }

  /** Stops the connections open now, for ever. New ones work. */
  freezeOpen(): void {
    for (const { a, b } of this.pairs) {
      a.pause()
      b.pause()
      a.unpipe()
      b.unpipe()
      this.frozen.push(a, b)
    }
    this.pairs.clear()
  }

  refuse(on: boolean): void {
    this.refusing = on
  }

  stall(on: boolean): void {
    this.stalled = on
    for (const { a, b } of this.pairs) {
      if (on) {
        a.pause()
        b.pause()
      } else {
        a.resume()
        b.resume()
      }
    }
  }

  async close(): Promise<void> {
    this.closeAll()
    for (const socket of this.frozen) socket.destroy()
    await new Promise<void>((resolve) => this.server.close(() => resolve()))
  }
}

function shortError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  const known = [
    "Can't reach database server",
    'Timed out fetching a new connection',
    'Server has closed the connection',
    'Timed out during query execution',
    'Connection reset',
    'Error in PostgreSQL connection',
    'connection closed',
  ]
  return known.find((k) => text.includes(k)) ?? text.split('\n').filter(Boolean).pop()?.slice(0, 80) ?? '?'
}

async function main(): Promise<void> {
  setTimeout(() => {
    console.error(`Hard limit of ${HARD_LIMIT_MS / 1000} s reached; exiting.`)
    process.exit(2)
  }, HARD_LIMIT_MS).unref()
  const args = process.argv.slice(2)
  const scenario = args[0] as Scenario
  if (!SCENARIOS.includes(scenario)) {
    throw new Error(`Scenario must be one of: ${SCENARIOS.join(', ')}`)
  }
  const secondsIndex = args.indexOf('--seconds')
  const seconds = secondsIndex >= 0 ? Number(args[secondsIndex + 1]) : 20
  const plain = args.includes('--plain')

  const realUrl = new URL(readLocalUrl())
  const proxy = new Proxy(realUrl.hostname || 'localhost', Number(realUrl.port || 5432))
  await proxy.listen()
  realUrl.hostname = '127.0.0.1'
  realUrl.port = String(proxy.port)
  const url = plain ? realUrl.toString() : withConnectionTimeouts(realUrl.toString())
  const params = [...new URL(url).searchParams.keys()].join(', ') || '(none)'
  console.log(`scenario=${scenario} seconds=${seconds} client=${plain ? 'plain' : 'with timeouts'}`)
  console.log(`URL parameters (names only): ${params}`)

  const prisma = new PrismaClient({ datasources: { db: { url } } })
  const t0 = Date.now()
  const at = () => ((Date.now() - t0) / 1000).toFixed(1)

  let breakAt = 0
  let restoreAt = 0
  let firstOkAfterRestore: number | undefined
  let firstOkAfterBreak: number | undefined
  let longestCall = 0
  let pending = 0
  let stop = false
  const errors = new Map<string, number>()

  const worker = async () => {
    while (!stop) {
      const started = Date.now()
      pending++
      try {
        await prisma.$queryRaw`SELECT 1`
        const now = Date.now()
        if (breakAt && now > breakAt && firstOkAfterBreak === undefined && started >= breakAt) {
          firstOkAfterBreak = now
        }
        if (restoreAt && started >= restoreAt && firstOkAfterRestore === undefined) {
          firstOkAfterRestore = now
        }
      } catch (err) {
        const key = shortError(err)
        errors.set(key, (errors.get(key) ?? 0) + 1)
      } finally {
        pending--
        longestCall = Math.max(longestCall, Date.now() - started)
      }
      await new Promise((r) => setTimeout(r, TICK_MS))
    }
  }

  // Warm up: every worker gets its own connection.
  const workers = Array.from({ length: WORKERS }, () => worker())
  await new Promise((r) => setTimeout(r, 3000))
  console.log(`[${at()}s] warm, longest call so far ${longestCall} ms`)
  longestCall = 0

  breakAt = Date.now()
  if (scenario === 'reset') {
    proxy.closeAll()
    restoreAt = breakAt
  } else if (scenario === 'half-open') {
    proxy.freezeOpen()
    restoreAt = breakAt
  } else if (scenario === 'refuse') {
    proxy.refuse(true)
    proxy.closeAll()
  } else {
    proxy.stall(true)
  }
  console.log(`[${at()}s] broke the connection (${scenario})`)

  if (scenario !== 'reset' && scenario !== 'half-open') {
    await new Promise((r) => setTimeout(r, seconds * 1000))
    if (scenario === 'refuse') proxy.refuse(false)
    if (scenario === 'blackhole') proxy.stall(false)
    if (scenario === 'blackhole-reset') {
      proxy.stall(false)
      proxy.closeAll()
    }
    restoreAt = Date.now()
    console.log(`[${at()}s] database back; calls still waiting: ${pending}`)
  }

  const deadline = Date.now() + WATCH_AFTER_MS
  while (Date.now() < deadline && firstOkAfterRestore === undefined) {
    await new Promise((r) => setTimeout(r, 200))
  }
  // Let late calls end, so `longestCall` sees them.
  await new Promise((r) => setTimeout(r, 2000))
  stop = true

  const recover =
    firstOkAfterRestore === undefined
      ? `NOT within ${WATCH_AFTER_MS / 1000} s`
      : `${((firstOkAfterRestore - restoreAt) / 1000).toFixed(1)} s`
  console.log(`RESULT recovery after the database is back: ${recover}`)
  console.log(`RESULT longest single call after the break: ${(longestCall / 1000).toFixed(1)} s`)
  console.log(`RESULT calls still waiting at the end: ${pending}`)
  console.log(`RESULT errors: ${JSON.stringify(Object.fromEntries(errors))}`)

  // Do not wait for calls that may hang for ever.
  await Promise.race([Promise.all(workers), new Promise((r) => setTimeout(r, 1000))])
  await Promise.race([prisma.$disconnect(), new Promise((r) => setTimeout(r, 2000))])
  await Promise.race([proxy.close(), new Promise((r) => setTimeout(r, 2000))])
  process.exit(0)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
