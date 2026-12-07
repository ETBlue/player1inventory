import type { NextFunction, Request, Response } from 'express'
import { GraphQLError } from 'graphql'
import { hashToken, looksLikeToken } from './accessTokens.js'
import { requireHouseholdRole } from './authz.js'
import { authFailures } from './mcp/rateLimit.js'
import { prisma } from './prisma.js'

// The token check of the `/mcp` endpoint (MCP plan PR 2b, task 2b.3; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.4,
// "Authentication").
//
// ── WHY OUR OWN MIDDLEWARE, NOT THE SDK'S `requireBearerAuth` ──
//
// `requireBearerAuth` from `@modelcontextprotocol/server` answers
// `401 invalid_token` when the verified token has no `expiresAt`. A "never"
// token has none, so every such token would be refused. It is also built for
// OAuth (scopes, resource metadata), which this endpoint does not use.
//
// ── THE STEPS ──
//
// 1. The `Authorization` header must be `Bearer p1i_pat_` + 43 base64url
//    characters (`looksLikeToken`). Anything else, a Clerk session token
//    included, is refused with no database read.
// 2. ONE read by the SHA-256 of the token, with the person's `deletedAt`.
// 3. Refused when: no row; revoked; `expiresAt <= now`; the person's account
//    is deleted; the person is no longer a member of the token's household
//    (`requireHouseholdRole`, the one membership check of lib/authz.ts).
// 4. `lastUsedAt` is written at most once per `LAST_USED_INTERVAL_MS`, so a
//    burst of calls does not write a row per call. It is the only write on
//    the MCP path, and it is outside the tools.
// 5. The handler gets `{ tokenId, userId, householdId }`.
//
// Every refusal is the SAME answer (`401`, `WWW-Authenticate: Bearer`, the
// same body), so a caller cannot tell "unknown" from "revoked" from "not a
// member any more", and cannot probe for tokens.
//
// ── LOGGING ──
//
// Never the plain token, never the `Authorization` header. A refusal logs
// "mcp auth refused" and the reason code only.

/** At most one `lastUsedAt` write per token in this time. */
export const LAST_USED_INTERVAL_MS = 10 * 60_000

/** Why a token was refused. Logged; never sent to the caller. */
export type McpAuthRefusal =
  | 'NO_HEADER'
  | 'BAD_SHAPE'
  | 'UNKNOWN'
  | 'REVOKED'
  | 'EXPIRED'
  | 'USER_DELETED'
  | 'NOT_MEMBER'

/** Who a valid token acts for. */
export interface McpAuth {
  tokenId: string
  userId: string
  householdId: string
}

export type McpAuthResult = { ok: true; auth: McpAuth } | { ok: false; reason: McpAuthRefusal }

const BEARER = 'Bearer '

/**
 * Check the `Authorization` header (steps 1 to 4). Never throws for a bad
 * token; a database failure is thrown as it is.
 */
export async function verifyAccessToken(
  header: string | undefined,
  now: Date = new Date(),
): Promise<McpAuthResult> {
  if (header === undefined || header === '') return { ok: false, reason: 'NO_HEADER' }
  if (!looksLikeToken(header)) return { ok: false, reason: 'BAD_SHAPE' }
  const token = await prisma.accessToken.findUnique({
    where: { tokenHash: hashToken(header.slice(BEARER.length)) },
    include: { user: { select: { deletedAt: true } } },
  })
  if (!token) return { ok: false, reason: 'UNKNOWN' }
  if (token.revokedAt !== null) return { ok: false, reason: 'REVOKED' }
  if (token.expiresAt !== null && token.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: 'EXPIRED' }
  }
  if (token.user.deletedAt !== null) return { ok: false, reason: 'USER_DELETED' }
  try {
    await requireHouseholdRole({ userId: token.userId }, token.householdId, 'member')
  } catch (err) {
    if (err instanceof GraphQLError && err.extensions.code === 'FORBIDDEN') {
      return { ok: false, reason: 'NOT_MEMBER' }
    }
    throw err
  }
  if (token.lastUsedAt === null || now.getTime() - token.lastUsedAt.getTime() >= LAST_USED_INTERVAL_MS) {
    await prisma.accessToken.updateMany({ where: { id: token.id }, data: { lastUsedAt: now } })
  }
  return { ok: true, auth: { tokenId: token.id, userId: token.userId, householdId: token.householdId } }
}

/** The one answer for every refusal. */
export const REFUSED_BODY = {
  error: 'invalid_token',
  error_description: 'The access token is missing, malformed, unknown, revoked or expired.',
} as const

/** The answer for too many failed checks in this minute. */
export const TOO_MANY_BODY = { error: 'too_many_requests' } as const

/** Where the middleware puts a valid token's caller, for the handler. */
export interface McpRequest extends Request {
  auth?: {
    // The SDK's `AuthInfo` shape. `token` is NOT the plain token: the secret
    // is never kept after the hash. It holds the token id.
    token: string
    clientId: string
    scopes: string[]
    extra: { mcp: McpAuth }
  }
}

/** The caller a request was authenticated as, or `undefined`. */
export function mcpAuthOf(req: { auth?: { extra?: Record<string, unknown> } }): McpAuth | undefined {
  return req.auth?.extra?.mcp as McpAuth | undefined
}

/**
 * The Express middleware. Puts the caller on `req.auth` (forwarded by
 * `toNodeHandler` to the MCP handler as `authInfo`) or answers `401`.
 * While `authFailures` is over its limit, every request answers `429` before
 * any database read.
 */
export async function mcpAuth(req: McpRequest, res: Response, next: NextFunction): Promise<void> {
  const now = new Date()
  const blockedFor = authFailures.blockedFor(now)
  if (blockedFor > 0) {
    res.set('Retry-After', String(blockedFor)).status(429).json(TOO_MANY_BODY)
    return
  }
  let result: McpAuthResult
  try {
    result = await verifyAccessToken(req.headers.authorization, now)
  } catch (err) {
    // A database failure. Its message can hold the host, so log the code.
    console.error(`mcp auth failed: ${errorCode(err)}`)
    res.status(500).json({ error: 'server_error' })
    return
  }
  if (!result.ok) {
    authFailures.record(now)
    console.warn(`mcp auth refused: ${result.reason}`)
    res.set('WWW-Authenticate', 'Bearer').status(401).json(REFUSED_BODY)
    return
  }
  const { auth } = result
  req.auth = { token: auth.tokenId, clientId: auth.tokenId, scopes: [], extra: { mcp: auth } }
  next()
}

/** An error's name and code, never its message. */
export function errorCode(err: unknown): string {
  if (err && typeof err === 'object') {
    const { name, code } = err as { name?: unknown; code?: unknown }
    return [typeof name === 'string' ? name : 'Error', typeof code === 'string' ? code : ''].filter(Boolean).join(' ')
  }
  return 'unknown'
}
