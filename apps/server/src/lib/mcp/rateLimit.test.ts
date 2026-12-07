import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  authFailures,
  CALLS_PER_TOKEN,
  FAILED_AUTHS,
  rateLimit,
  resetRateLimits,
} from './rateLimit.js'

// The `/mcp` rate limits (MCP plan PR 2b, task 2b.7; design 9.4, "Rate
// limit"): 60 calls per token per minute; 30 failed checks per minute for
// the whole process.

const T0 = new Date('2026-12-07T10:00:00.000Z')
const at = (ms: number) => new Date(T0.getTime() + ms)

function fakeRes() {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code
      return res
    },
    set(name: string, value: string) {
      res.headers[name] = value
      return res
    },
    json(body: unknown) {
      res.body = body
      return res
    },
  }
  return res
}

function call(tokenId: string | undefined) {
  const req = { auth: tokenId === undefined ? undefined : { clientId: tokenId } }
  const res = fakeRes()
  const next = vi.fn()
  rateLimit(req as never, res as never, next)
  return { res, next }
}

beforeEach(() => {
  resetRateLimits()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('rateLimit (per token)', () => {
  it(`lets ${CALLS_PER_TOKEN} calls in a minute through, answers 429 on the next, and is open again the next minute`, () => {
    expect(CALLS_PER_TOKEN).toBe(60)
    for (let i = 0; i < CALLS_PER_TOKEN; i++) expect(call('tok_a').next).toHaveBeenCalledOnce()

    const refused = call('tok_a')
    expect(refused.next).not.toHaveBeenCalled()
    expect(refused.res.statusCode).toBe(429)
    expect(refused.res.headers['Retry-After']).toBe('60')

    // Another token has its own count.
    expect(call('tok_b').next).toHaveBeenCalledOnce()

    // 30 seconds later the window is still full; Retry-After counts down.
    vi.setSystemTime(at(30_000))
    expect(call('tok_a').res.headers['Retry-After']).toBe('30')

    // The next minute: open again.
    vi.setSystemTime(at(60_000))
    expect(call('tok_a').next).toHaveBeenCalledOnce()
  })

  it('refuses a request with no checked caller, with 401', () => {
    const { res, next } = call(undefined)
    expect(res.statusCode).toBe(401)
    expect(next).not.toHaveBeenCalled()
  })
})

describe('authFailures (process-wide)', () => {
  it(`blocks after ${FAILED_AUTHS} failures in a minute, until the minute ends`, () => {
    expect(FAILED_AUTHS).toBe(30)
    for (let i = 0; i < FAILED_AUTHS - 1; i++) authFailures.record(T0)
    expect(authFailures.blockedFor(T0)).toBe(0)
    authFailures.record(T0)
    expect(authFailures.blockedFor(at(1_000))).toBe(59)
    expect(authFailures.blockedFor(at(60_000))).toBe(0)
  })
})

