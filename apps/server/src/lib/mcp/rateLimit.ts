import type { NextFunction, Request, Response } from 'express'

// The rate limits of the `/mcp` endpoint (MCP plan PR 2b, task 2b.7; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.4, "Rate
// limit").
//
// - Per token: `CALLS_PER_TOKEN` requests per minute, then `429` with
//   `Retry-After` until the minute ends.
// - Process-wide: `FAILED_AUTHS` failed token checks per minute, then `429`
//   for every `/mcp` request until the minute ends (`lib/mcpAuth.ts` asks
//   before any database read). It protects the database from a flood of bad
//   tokens. It needs no client IP, so no `trust proxy` change.
//
// Fixed windows of one minute, counted from the first request of the window.
//
// ── ONE PROCESS ONLY ──
//
// The counters live in memory, like the live event bus (`lib/liveEvents.ts`).
// With a second server instance each instance counts on its own, so the real
// limit is N times higher. Move it to a shared store before a second
// instance (root CLAUDE.md, *MCP (cloud)*).
//
// No package: `express-rate-limit` is not needed for this much.

export const WINDOW_MS = 60_000
export const CALLS_PER_TOKEN = 60
export const FAILED_AUTHS = 30

/** One fixed window: how many in it, and when it started. */
interface Window {
  start: number
  count: number
}

/** A counter of fixed one-minute windows, one per key. */
export function createWindowCounter(limit: number, windowMs = WINDOW_MS) {
  const windows = new Map<string, Window>()

  function current(key: string, now: number): Window {
    const found = windows.get(key)
    if (found && now - found.start < windowMs) return found
    const fresh = { start: now, count: 0 }
    windows.set(key, fresh)
    // Forget ended windows now and then, so the map does not grow forever.
    if (windows.size > 10_000) {
      for (const [k, w] of windows) if (now - w.start >= windowMs) windows.delete(k)
    }
    return fresh
  }

  /** Seconds until the window of `key` ends, rounded up. At least 1. */
  function secondsLeft(window: Window, now: number): number {
    return Math.max(1, Math.ceil((window.start + windowMs - now) / 1000))
  }

  return {
    /**
     * Count one more for `key`. Answers 0 when it is within the limit, else
     * the seconds until the window ends (the `Retry-After` value).
     */
    take(key: string, now: Date): number {
      const window = current(key, now.getTime())
      window.count++
      return window.count > limit ? secondsLeft(window, now.getTime()) : 0
    },
    /** Like `take`, but counts nothing: is `key` over its limit now? */
    blockedFor(key: string, now: Date): number {
      const window = windows.get(key)
      if (!window || now.getTime() - window.start >= windowMs) return 0
      return window.count >= limit ? secondsLeft(window, now.getTime()) : 0
    },
    /** Forget every window. Tests only. */
    reset() {
      windows.clear()
    },
  }
}

const perToken = createWindowCounter(CALLS_PER_TOKEN)
const failed = createWindowCounter(FAILED_AUTHS)
const ALL = 'all'

/** The process-wide count of failed token checks. */
export const authFailures = {
  record: (now: Date) => void failed.take(ALL, now),
  blockedFor: (now: Date) => failed.blockedFor(ALL, now),
}

/** Forget every count. Tests only. */
export function resetRateLimits() {
  perToken.reset()
  failed.reset()
}

/**
 * The per-token limit, as Express middleware. Runs after `mcpAuth`, so the
 * token id is on `req.auth`. A request with no caller is refused with
 * `401`: it means the route lost its `mcpAuth`, and a closed door is safer
 * than an open one.
 */
export function rateLimit(req: Request, res: Response, next: NextFunction): void {
  const tokenId = (req as Request & { auth?: { clientId?: string } }).auth?.clientId
  if (tokenId === undefined) {
    res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'invalid_token' })
    return
  }
  const retryAfter = perToken.take(tokenId, new Date())
  if (retryAfter > 0) {
    res.set('Retry-After', String(retryAfter)).status(429).json({ error: 'too_many_requests' })
    return
  }
  next()
}
