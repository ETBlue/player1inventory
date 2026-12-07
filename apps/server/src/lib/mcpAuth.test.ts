import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { AccessTokenRow } from '../test/accessTokenFake.js'
import type { UserRow } from '../test/userFake.js'

// The token check of `/mcp` (MCP plan PR 2b, task 2b.3; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.4,
// "Authentication").
//
// ── THE FIXTURE ──
//
// | Person | Household | Notes                                   |
// |--------|-----------|-----------------------------------------|
// | MIA    | hh_a      | owns every token below                  |
// | LEO    | none now  | was in hh_a; his token must be refused  |
// | DOT    | hh_a      | her account is deleted (`deletedAt`)    |
//
// Each refused case changes ONE thing on an otherwise valid token, so a
// check that is skipped lets exactly its own case through.

vi.mock('./prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const world = createHouseholdWorld()
  return { prisma: { ...world.client, $world: world } }
})

import { hashToken, newPlainToken } from './accessTokens.js'
import {
  LAST_USED_INTERVAL_MS,
  mcpAuth,
  mcpAuthOf,
  REFUSED_BODY,
  type McpRequest,
  verifyAccessToken,
} from './mcpAuth.js'
import { FAILED_AUTHS, resetRateLimits } from './mcp/rateLimit.js'
import { prisma } from './prisma.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world

const MIA = 'user_mia'
const LEO = 'user_leo'
const DOT = 'user_dot'
const HH_A = 'hh_a'
const T0 = new Date('2026-01-01T00:00:00.000Z')
const NOW = new Date('2026-12-07T10:00:00.000Z')

function user(id: string, deletedAt: Date | null = null): UserRow {
  return {
    id,
    displayName: id,
    email: null,
    lastSeenAt: null,
    deletedAt,
    householdSetupAt: T0,
    activeHouseholdId: HH_A,
    locationSort: null,
    createdAt: T0,
    updatedAt: T0,
  }
}

/** A valid token row for MIA in hh_a, with `plain` as its token. */
function tokenRow(id: string, plain: string, extra: Partial<AccessTokenRow> = {}): AccessTokenRow {
  return {
    id,
    userId: MIA,
    householdId: HH_A,
    name: id,
    tokenHash: hashToken(plain),
    lastFour: plain.slice(-4),
    createdAt: T0,
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    ...extra,
  }
}

const PLAIN = {
  valid: newPlainToken(),
  never: newPlainToken(),
  revoked: newPlainToken(),
  expired: newPlainToken(),
  laterExpiry: newPlainToken(),
  deletedUser: newPlainToken(),
  notMember: newPlainToken(),
  unknown: newPlainToken(),
}

function seed() {
  world.reset()
  world.seedHouseholds({
    households: [householdRow(HH_A, MIA)],
    householdMembers: [householdMemberRow(HH_A, MIA, 'owner'), householdMemberRow(HH_A, DOT, 'member')],
  })
  world.users.reset([user(MIA), user(LEO), user(DOT, new Date('2026-12-01T00:00:00.000Z'))])
  world.accessTokens.reset([
    tokenRow('tok_valid', PLAIN.valid, { expiresAt: new Date('2027-01-01T00:00:00.000Z') }),
    tokenRow('tok_never', PLAIN.never, { expiresAt: null }),
    tokenRow('tok_revoked', PLAIN.revoked, { revokedAt: new Date('2026-12-01T00:00:00.000Z') }),
    // Expires at exactly NOW: `expiresAt <= now` refuses it.
    tokenRow('tok_expired', PLAIN.expired, { expiresAt: NOW }),
    // One millisecond later: still valid at NOW.
    tokenRow('tok_later', PLAIN.laterExpiry, { expiresAt: new Date(NOW.getTime() + 1) }),
    tokenRow('tok_deleted', PLAIN.deletedUser, { userId: DOT }),
    tokenRow('tok_not_member', PLAIN.notMember, { userId: LEO }),
  ])
}

function bearer(plain: string): string {
  return `Bearer ${plain}`
}

beforeEach(() => {
  seed()
  resetRateLimits()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('verifyAccessToken', () => {
  it.each([
    ['a missing header', undefined, 'NO_HEADER'],
    ['an empty header', '', 'NO_HEADER'],
    ['a token without Bearer', PLAIN.valid, 'BAD_SHAPE'],
    ['Bearer abc', 'Bearer abc', 'BAD_SHAPE'],
    ['a Clerk session token (a JWT)', 'Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1In0.c2ln', 'BAD_SHAPE'],
    ['a token one character short', bearer(PLAIN.valid.slice(0, -1)), 'BAD_SHAPE'],
  ])('refuses %s with no database read', async (_, header, reason) => {
    const read = vi.spyOn(prisma.accessToken, 'findUnique')
    expect(await verifyAccessToken(header, NOW)).toEqual({ ok: false, reason })
    expect(read).not.toHaveBeenCalled()
  })

  it.each([
    ['an unknown token', PLAIN.unknown, 'UNKNOWN'],
    ['a revoked token', PLAIN.revoked, 'REVOKED'],
    ['a token that expires at exactly now', PLAIN.expired, 'EXPIRED'],
    ['the token of a deleted account', PLAIN.deletedUser, 'USER_DELETED'],
    ['the token of a person who left the household', PLAIN.notMember, 'NOT_MEMBER'],
  ])('refuses %s', async (_, plain, reason) => {
    expect(await verifyAccessToken(bearer(plain), NOW)).toEqual({ ok: false, reason })
  })

  it('accepts a valid token, and answers its id, person and household', async () => {
    expect(await verifyAccessToken(bearer(PLAIN.valid), NOW)).toEqual({
      ok: true,
      auth: { tokenId: 'tok_valid', userId: MIA, householdId: HH_A },
    })
  })

  it('accepts a token that never expires (expiresAt null)', async () => {
    const result = await verifyAccessToken(bearer(PLAIN.never), NOW)
    expect(result).toMatchObject({ ok: true, auth: { tokenId: 'tok_never' } })
  })

  it('accepts a token that expires one millisecond after now', async () => {
    const result = await verifyAccessToken(bearer(PLAIN.laterExpiry), NOW)
    expect(result).toMatchObject({ ok: true, auth: { tokenId: 'tok_later' } })
  })

  it('refuses a token at once after the person leaves the household', async () => {
    // Given MIA's valid token works
    expect((await verifyAccessToken(bearer(PLAIN.valid), NOW)).ok).toBe(true)
    // When she is no longer a member of hh_a
    world.households.state.householdMembers = world.households.state.householdMembers.filter(
      (m) => m.userId !== MIA,
    )
    // Then the same token is refused
    expect(await verifyAccessToken(bearer(PLAIN.valid), NOW)).toEqual({ ok: false, reason: 'NOT_MEMBER' })
  })

  it('writes lastUsedAt on the first call, not 1 minute later, again after 11 minutes', async () => {
    const lastUsed = () => world.accessTokens.state.rows.find((r) => r.id === 'tok_valid')?.lastUsedAt
    await verifyAccessToken(bearer(PLAIN.valid), NOW)
    expect(lastUsed()).toEqual(NOW)

    const oneMinute = new Date(NOW.getTime() + 60_000)
    await verifyAccessToken(bearer(PLAIN.valid), oneMinute)
    expect(lastUsed()).toEqual(NOW)

    const elevenMinutes = new Date(NOW.getTime() + 11 * 60_000)
    await verifyAccessToken(bearer(PLAIN.valid), elevenMinutes)
    expect(lastUsed()).toEqual(elevenMinutes)
    expect(LAST_USED_INTERVAL_MS).toBe(10 * 60_000)
  })

  it('writes nothing for a refused token', async () => {
    const write = vi.spyOn(prisma.accessToken, 'updateMany')
    await verifyAccessToken(bearer(PLAIN.revoked), NOW)
    await verifyAccessToken(bearer(PLAIN.notMember), NOW)
    expect(write).not.toHaveBeenCalled()
  })
})

// ── The Express middleware ──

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

async function callMiddleware(authorization: string | undefined) {
  const req = { headers: authorization === undefined ? {} : { authorization } } as unknown as McpRequest
  const res = fakeRes()
  const next = vi.fn()
  await mcpAuth(req, res as never, next)
  return { req, res, next }
}

describe('mcpAuth middleware', () => {
  // The middleware reads the clock. Pin it to NOW, so `tok_expired`
  // (expiresAt = NOW) is expired and `tok_valid` is not.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['missing', undefined],
    ['wrong shape', 'Bearer abc'],
    ['unknown', bearer(PLAIN.unknown)],
    ['revoked', bearer(PLAIN.revoked)],
    ['expired', bearer(PLAIN.expired)],
    ['deleted user', bearer(PLAIN.deletedUser)],
    ['not a member', bearer(PLAIN.notMember)],
  ])('answers 401 with WWW-Authenticate: Bearer and the same body: %s', async (_, header) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { res, next, req } = await callMiddleware(header)
    expect(res.statusCode).toBe(401)
    expect(res.headers['WWW-Authenticate']).toBe('Bearer')
    expect(res.body).toEqual(REFUSED_BODY)
    expect(next).not.toHaveBeenCalled()
    expect(mcpAuthOf(req)).toBeUndefined()
  })

  it('passes a valid token on, with the caller on req.auth and no plain token', async () => {
    const { req, res, next } = await callMiddleware(bearer(PLAIN.valid))
    expect(next).toHaveBeenCalledOnce()
    expect(res.statusCode).toBe(200)
    expect(mcpAuthOf(req)).toEqual({ tokenId: 'tok_valid', userId: MIA, householdId: HH_A })
    expect(JSON.stringify(req.auth)).not.toContain(PLAIN.valid.slice(8))
  })

  it(`answers 429 with Retry-After after ${FAILED_AUTHS} failed checks in a minute, before any read`, async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (let i = 0; i < FAILED_AUTHS; i++) {
      expect((await callMiddleware(bearer(PLAIN.unknown))).res.statusCode).toBe(401)
    }
    const read = vi.spyOn(prisma.accessToken, 'findUnique')
    const { res, next } = await callMiddleware(bearer(PLAIN.valid))
    expect(res.statusCode).toBe(429)
    expect(Number(res.headers['Retry-After'])).toBeGreaterThan(0)
    expect(next).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
  })

  it('never logs the plain token or the header, on a refusal or an acceptance', async () => {
    const lines: string[] = []
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(' '))
      })
    }
    await callMiddleware(bearer(PLAIN.revoked))
    await callMiddleware(bearer(PLAIN.unknown))
    await callMiddleware(bearer(PLAIN.valid))
    // A refusal logs a line, so the check below reads real output.
    expect(lines.some((l) => l.includes('mcp auth refused'))).toBe(true)
    expect(lines.join('\n')).not.toContain('p1i_pat_')
    expect(lines.join('\n')).not.toContain('Bearer')
  })
})
