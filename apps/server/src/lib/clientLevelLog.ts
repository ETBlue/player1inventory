// ── The client level log (design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D6) ──
//
// Counts the requests and sockets per client level, so a maintainer can see
// that an old level is gone before raising `MIN_CLIENT_API_LEVEL`. Once an
// hour it prints one line per `via` and level:
//
//   client-api-level via=http level=1 requests=42 refused=0
//   client-api-level via=ws level=0 requests=3 refused=0
//
// No user, no id, no address: only counts. The lines of an hour are printed by
// the first request after that hour ends, so no timer keeps the process busy.
// The counts live in this process only, and a restart (a deploy) loses them.
//
// Silent under Vitest (`process.env.VITEST`), like the old `item-note-use`
// log. A test of the log itself uses `createClientLevelLog` with its own
// `print` and `now`.

export type ClientLevelVia = 'http' | 'ws'

export const CLIENT_LEVEL_LOG_WINDOW_MS = 60 * 60 * 1000

interface Count {
  via: ClientLevelVia
  level: number
  requests: number
  refused: number
}

export interface ClientLevelLog {
  /** Count one request or socket. `refused` when it was too old. */
  note(via: ClientLevelVia, level: number, refused: boolean): void
}

export function createClientLevelLog(
  options: { print?: (line: string) => void; now?: () => number; windowMs?: number } = {},
): ClientLevelLog {
  const print = options.print ?? ((line: string) => console.log(line))
  const now = options.now ?? Date.now
  const windowMs = options.windowMs ?? CLIENT_LEVEL_LOG_WINDOW_MS
  let windowStart: number | null = null
  let counts = new Map<string, Count>()

  function flush() {
    const rows = [...counts.values()].sort((a, b) =>
      a.via === b.via ? a.level - b.level : a.via < b.via ? -1 : 1,
    )
    for (const row of rows) {
      print(
        `client-api-level via=${row.via} level=${row.level} requests=${row.requests} refused=${row.refused}`,
      )
    }
    counts = new Map()
  }

  return {
    note(via, level, refused) {
      const time = now()
      if (windowStart === null) windowStart = time
      else if (time - windowStart >= windowMs) {
        flush()
        windowStart = time
      }
      const key = `${via}:${level}`
      const row = counts.get(key) ?? { via, level, requests: 0, refused: 0 }
      row.requests += 1
      if (refused) row.refused += 1
      counts.set(key, row)
    },
  }
}

/** The log of this process. Prints nothing under Vitest. */
export const clientLevelLog: ClientLevelLog = createClientLevelLog({
  print: (line) => {
    if (process.env.VITEST) return
    console.log(line)
  },
})
