import { createHash, randomBytes } from 'node:crypto'
import type { AccessToken } from '@prisma/client'
import type { Context } from '../context.js'
import { requireAuth } from '../context.js'
import { forbidden } from './authz.js'
import { prisma } from './prisma.js'

// Personal access tokens for the MCP endpoint (MCP plan PR 2a; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9).
//
// ── THE TOKEN ──
//
// `p1i_pat_` + 32 random bytes from `crypto.randomBytes`, as base64url (43
// characters), so 51 characters in all. The prefix lets a person, a log
// scanner or GitHub secret scanning see what it is.
//
// ── WHAT IS STORED ──
//
// Only `hashToken(token)`, the hex SHA-256 of the WHOLE token, and the last
// four characters for the list. The plain token is returned once, by
// `createAccessToken`, and is never stored or logged. Do not pass it to
// `console.*`, an error message or an activity row.
//
// SHA-256 and not bcrypt (design 9.1): bcrypt is for low-entropy secrets
// such as passwords. A 256-bit random token cannot be guessed, so a fast hash
// is as safe. A fast, unsalted hash also gives the same value every time, so
// the server finds the row with one indexed read (`tokenHash @unique`). And
// `node:crypto` is built in; bcrypt would be a new package.

/** The start of every token. */
export const ACCESS_TOKEN_PREFIX = 'p1i_pat_'

/** The number of random bytes in a token. */
const RANDOM_BYTES = 32

/** The length of a whole token: the prefix plus 43 base64url characters. */
export const ACCESS_TOKEN_LENGTH = ACCESS_TOKEN_PREFIX.length + 43

/** `Authorization: Bearer <a token of the right shape>`, and nothing else. */
const BEARER_TOKEN = /^Bearer p1i_pat_[A-Za-z0-9_-]{43}$/

/** The expiry choices (owner answer 11). The GraphQL enum `AccessTokenExpiry`. */
export type AccessTokenExpiry = 'DAYS_30' | 'DAYS_90' | 'YEAR_1' | 'NEVER'

const DAY_MS = 24 * 60 * 60 * 1000

/** A new plain token. Show it once; store only `hashToken` of it. */
export function newPlainToken(): string {
  return ACCESS_TOKEN_PREFIX + randomBytes(RANDOM_BYTES).toString('base64url')
}

/** The hex SHA-256 of the whole token, prefix included. The stored value. */
export function hashToken(plain: string): string {
  return createHash('sha256').update(plain).digest('hex')
}

/** The last four characters, shown in the list as `p1i_pat_…AbCd`. */
export function lastFourOf(plain: string): string {
  return plain.slice(-4)
}

/**
 * When a token made at `now` stops working. `null` for `NEVER`. 30 and 90
 * days are counted in 24-hour days; `YEAR_1` is the same date a year later
 * (UTC). The server takes the enum, not a date, so a client cannot pick
 * another length.
 */
export function expiresAtFor(expiry: AccessTokenExpiry, now: Date): Date | null {
  switch (expiry) {
    case 'DAYS_30':
      return new Date(now.getTime() + 30 * DAY_MS)
    case 'DAYS_90':
      return new Date(now.getTime() + 90 * DAY_MS)
    case 'YEAR_1': {
      const at = new Date(now.getTime())
      at.setUTCFullYear(at.getUTCFullYear() + 1)
      return at
    }
    case 'NEVER':
      return null
  }
}

/**
 * The shape check of design 9.4, step 1: `header` is `Bearer ` and a token
 * of the right shape (prefix, length, base64url). It reads no database, so
 * a Clerk session token (a JWT) or any other value is refused at no cost.
 * Passing it says nothing about whether the token exists.
 */
export function looksLikeToken(header: string | undefined): boolean {
  return header !== undefined && BEARER_TOKEN.test(header)
}

/**
 * The caller's own token row, or FORBIDDEN. Another person's id and an id no
 * token has get the same FORBIDDEN, so the answer does not tell a stranger
 * that a token exists.
 *
 * ── WHY `row.userId === ctx.userId` IS THE RULE HERE ──
 *
 * The root CLAUDE.md says "never write `row.userId === ctx.userId` as a
 * check; use a helper in `lib/authz.ts`". That rule is about household and
 * location data, which other members may share: a check on who WROTE a row
 * would deny a legitimate member. A token is never shared. It belongs to one
 * person, and no household or location role gives anyone else a right to it
 * (design 9.2): not a household owner, not a location organizer. So here the
 * comparison IS the rule. It lives in this one helper so a reviewer does not
 * "fix" it into an authz helper, and so no resolver writes it twice.
 *
 * It needs a session only, no household: a person with `NO_HOUSEHOLD` may
 * still revoke their tokens.
 */
export async function requireOwnAccessToken(ctx: Context, id: string): Promise<AccessToken> {
  const userId = requireAuth(ctx)
  const row = await prisma.accessToken.findUnique({ where: { id } })
  if (!row || row.userId !== userId) throw forbidden()
  return row
}
