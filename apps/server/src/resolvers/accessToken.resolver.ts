import { GraphQLError } from 'graphql'
import type { AccessToken as AccessTokenRow } from '@prisma/client'
import { ACCESS_TOKEN_NAME_MAX, ACCESS_TOKENS_OPEN_MAX } from '@p1i/types'
import { requireAuth } from '../context.js'
import {
  expiresAtFor,
  hashToken,
  lastFourOf,
  newPlainToken,
  requireOwnAccessToken,
} from '../lib/accessTokens.js'
import { requireHouseholdRole } from '../lib/authz.js'
import { prisma } from '../lib/prisma.js'
import type { AccessToken, Resolvers } from '../generated/graphql.js'

// Personal access tokens (MCP plan PR 2a, task 2a.4; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.2).
//
// | Field               | Check                                                   |
// |---------------------|---------------------------------------------------------|
// | `createAccessToken` | `requireHouseholdRole(ctx, householdId, 'member')`      |
// | `myAccessTokens`    | `requireAuth` only: the caller's own rows               |
// | `revokeAccessToken` | `requireOwnAccessToken` (lib/accessTokens.ts says why)  |
//
// None of them calls `requireHousehold`. The token's household is the
// ARGUMENT, not the household the person acts in, so a token for another
// household needs no switch. And a person with `NO_HOUSEHOLD` may still list
// and revoke their tokens.
//
// THE PLAIN TOKEN is made here, returned once in `CreatedAccessToken`, and
// never stored or logged. Only `hashToken` of it reaches the database.
//
// LIVE UPDATES: none. The fields change only the caller's own tokens, and no
// other tab shows them (`publishesNothing` in live-publish.guard.test.ts).

function badInput(message: string, reason: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', reason } })
}

/** A token row as GraphQL, with its household's name and the access flag. */
function toGraphQL(row: AccessTokenRow, householdName: string, hasAccess: boolean): AccessToken {
  return {
    id: row.id,
    name: row.name,
    lastFour: row.lastFour,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    household: { id: row.householdId, name: householdName },
    hasAccess,
  }
}

/**
 * The GraphQL answers for `rows`, all of ONE person (`userId`): the
 * household names, and whether that person is still a member there. Two
 * reads, whatever the number of rows.
 */
async function answersFor(userId: string, rows: AccessTokenRow[]): Promise<AccessToken[]> {
  const householdIds = [...new Set(rows.map((r) => r.householdId))]
  if (householdIds.length === 0) return []
  const households = await prisma.household.findMany({
    where: { id: { in: householdIds } },
    select: { id: true, name: true },
  })
  const memberships = await prisma.householdMember.findMany({
    where: { userId, householdId: { in: householdIds } },
    select: { householdId: true },
  })
  const names = new Map(households.map((h) => [h.id, h.name]))
  const member = new Set(memberships.map((m) => m.householdId))
  // A token's household always exists: deleting a household deletes its
  // tokens (ON DELETE CASCADE).
  return rows.map((row) => toGraphQL(row, names.get(row.householdId) ?? '', member.has(row.householdId)))
}

export const accessTokenResolvers: Resolvers = {
  Query: {
    myAccessTokens: async (_parent, _args, ctx) => {
      const userId = requireAuth(ctx)
      const rows = await prisma.accessToken.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      })
      return answersFor(userId, rows)
    },
  },

  Mutation: {
    createAccessToken: async (_parent, { name, expiry, householdId }, ctx) => {
      const userId = requireAuth(ctx)
      const trimmed = name.trim()
      // Characters, not UTF-16 units: an emoji counts as one.
      const length = Array.from(trimmed).length
      if (length < 1 || length > ACCESS_TOKEN_NAME_MAX) {
        throw badInput(`A token name is 1 to ${ACCESS_TOKEN_NAME_MAX} characters.`, 'TOKEN_NAME')
      }
      // Any household role. An unknown id and a household the caller is not
      // in both give FORBIDDEN.
      await requireHouseholdRole(ctx, householdId, 'member')

      // Open = not revoked and not expired. Counted here, not in SQL, so the
      // fake and Postgres agree on "expired" with no `OR` filter. Two creates
      // at the same moment could both pass at 20: the limit stops a runaway
      // script, it is not a hard quota.
      const now = new Date()
      const notRevoked = await prisma.accessToken.findMany({
        where: { userId, revokedAt: null },
        select: { expiresAt: true },
      })
      const open = notRevoked.filter((t) => t.expiresAt === null || t.expiresAt > now).length
      if (open >= ACCESS_TOKENS_OPEN_MAX) {
        throw badInput(
          `You have ${ACCESS_TOKENS_OPEN_MAX} open tokens. Revoke one first.`,
          'TOKEN_LIMIT',
        )
      }

      const plainToken = newPlainToken()
      const row = await prisma.accessToken.create({
        data: {
          userId,
          householdId,
          name: trimmed,
          tokenHash: hashToken(plainToken),
          lastFour: lastFourOf(plainToken),
          createdAt: now,
          expiresAt: expiresAtFor(expiry, now),
        },
      })
      const [token] = await answersFor(userId, [row])
      if (!token) throw new Error('createAccessToken: no answer for the new row')
      return { token, plainToken }
    },

    revokeAccessToken: async (_parent, { id }, ctx) => {
      const userId = requireAuth(ctx)
      await requireOwnAccessToken(ctx, id)
      // `revokedAt: null` in the where: a second revoke keeps the first time.
      await prisma.accessToken.updateMany({
        where: { id, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      const row = await requireOwnAccessToken(ctx, id)
      const [token] = await answersFor(userId, [row])
      if (!token) throw new Error('revokeAccessToken: no answer for the row')
      return token
    },
  },
}
