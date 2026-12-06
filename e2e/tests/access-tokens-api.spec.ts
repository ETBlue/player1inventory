import { expect, test } from '@playwright/test'
import { E2E_SECOND_USER_ID } from '../constants'
import { cleanupCloudData } from '../helpers/cloudTeardown'
import { addHouseholdMember, sendFakeUserDeleted } from '../helpers/cloudUsers'
import { makeGql } from '../utils/cloud'

// ── WHAT THIS FILE COVERS ────────────────────────────────────────────────────
//
// The personal access tokens on real Postgres (MCP plan PR 2a,
// docs/global/mcp/2026-12-06-mcp-shopping-plan.md): `createAccessToken`,
// `myAccessTokens`, `revokeAccessToken` and the `user.deleted` revoke. The
// server unit tests run them against the hand-written Prisma fakes
// (apps/server/src/resolvers/accessToken.resolver.test.ts,
// lib/clerkWebhook.test.ts). This file runs their SQL: the unique hash, the
// two foreign keys, the `revokedAt: null` filter of the two `updateMany`.
//
//   | Test | What it proves on real SQL |
//   |------|----------------------------|
//   | 1    | a member makes a token for the household; the answer is the plain token once; the list shows it; the owner of the household cannot see or revoke it; a stranger's household is FORBIDDEN; a revoke keeps its first time |
//   | 2    | after the member is removed, the token shows `hasAccess: false`; `user.deleted` revokes the open token and keeps the time of one revoked before |
//
// | Person   | Household role in OWNER's household |
// |----------|-------------------------------------|
// | owner    | owner                               |
// | member   | member                              |
// | stranger | none (their own household)          |
//
// No browser: the web has no token page yet (MCP plan PR 3b). Cloud only: it
// is in `CLOUD_SPECS` and in the `local` project's `testIgnore`
// (e2e/playwright.config.ts).

const OWNER = `${E2E_SECOND_USER_ID}-token-owner`
const MEMBER = `${E2E_SECOND_USER_ID}-token-member`
const STRANGER = `${E2E_SECOND_USER_ID}-token-stranger`

type Token = {
  id: string
  name: string
  lastFour: string
  expiresAt: string | null
  revokedAt: string | null
  household: { id: string; name: string }
  hasAccess: boolean
}

const FIELDS =
  'id name lastFour expiresAt revokedAt household { id name } hasAccess'
const HOUSEHOLD = `query { household { id name } }`
const CREATE = `mutation ($name: String!, $expiry: AccessTokenExpiry!, $householdId: ID!) {
  createAccessToken(name: $name, expiry: $expiry, householdId: $householdId) {
    plainToken
    token { ${FIELDS} }
  }
}`
const LIST = `query { myAccessTokens { ${FIELDS} } }`
const REVOKE = `mutation ($id: ID!) { revokeAccessToken(id: $id) { ${FIELDS} } }`
const REMOVE_MEMBER = `mutation ($userId: ID!) { removeMember(userId: $userId) }`

/** `makeGql` throws the GraphQL errors as JSON text. These match a refusal. */
const FORBIDDEN = /"code":"FORBIDDEN"/

type Gql = ReturnType<typeof makeGql>

async function householdOf(gql: Gql): Promise<{ id: string; name: string }> {
  return (await gql<{ household: { id: string; name: string } }>(HOUSEHOLD))
    .household
}

async function listOf(gql: Gql): Promise<Token[]> {
  return (await gql<{ myAccessTokens: Token[] }>(LIST)).myAccessTokens
}

async function create(
  gql: Gql,
  householdId: string,
  name: string,
  expiry = 'NEVER',
): Promise<{ plainToken: string; token: Token }> {
  return (
    await gql<{ createAccessToken: { plainToken: string; token: Token } }>(
      CREATE,
      { name, expiry, householdId },
    )
  ).createAccessToken
}

test.beforeEach(async ({ request }) => {
  // The only cleanup of each test: every user at once.
  await cleanupCloudData(request, [MEMBER, STRANGER, OWNER])
})

test('household member can create, list and revoke their own access token', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given the owner's household with a member, and a stranger with their own
  const house = await householdOf(gqlOwner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const gqlMember = makeGql(request, MEMBER)
  const gqlStranger = makeGql(request, STRANGER)
  const strangerHouse = await householdOf(gqlStranger)

  // When the member makes a token for the household, for a year
  const made = await create(gqlMember, house.id, '  Shopping agent  ', 'YEAR_1')

  // Then the answer has the plain token, once, and the row's fields
  expect(made.plainToken).toMatch(/^p1i_pat_[A-Za-z0-9_-]{43}$/)
  expect(made.token).toMatchObject({
    name: 'Shopping agent',
    lastFour: made.plainToken.slice(-4),
    revokedAt: null,
    household: house,
    hasAccess: true,
  })
  expect(made.token.expiresAt).not.toBeNull()
  // And the plain token is never answered again
  const listed = await listOf(gqlMember)
  expect(listed.map((t) => t.id)).toEqual([made.token.id])
  expect(JSON.stringify(listed)).not.toContain(made.plainToken.slice(8))

  // And the household's owner does not see it and cannot revoke it
  expect(await listOf(gqlOwner)).toEqual([])
  await expect(gqlOwner(REVOKE, { id: made.token.id })).rejects.toThrow(
    FORBIDDEN,
  )
  // And a household the member is not in is FORBIDDEN, and stores nothing
  await expect(create(gqlMember, strangerHouse.id, 'Nope')).rejects.toThrow(
    FORBIDDEN,
  )
  expect((await listOf(gqlMember)).map((t) => t.id)).toEqual([made.token.id])

  // When the member revokes it, twice
  const first = (
    await gqlMember<{ revokeAccessToken: Token }>(REVOKE, { id: made.token.id })
  ).revokeAccessToken
  const second = (
    await gqlMember<{ revokeAccessToken: Token }>(REVOKE, { id: made.token.id })
  ).revokeAccessToken

  // Then it is revoked, and the second revoke kept the first time
  expect(first.revokedAt).not.toBeNull()
  expect(second.revokedAt).toBe(first.revokedAt)
  expect((await listOf(gqlMember))[0]?.revokedAt).toBe(first.revokedAt)
})

test('a removed member keeps their token, without access, and a deleted account revokes it', async ({
  request,
}) => {
  const gqlOwner = makeGql(request, OWNER)
  // Given a member with two tokens for the owner's household, one revoked
  const house = await householdOf(gqlOwner)
  await addHouseholdMember(request, {
    ownerUserId: OWNER,
    memberUserId: MEMBER,
    householdRole: 'member',
    locations: [],
  })
  const gqlMember = makeGql(request, MEMBER)
  const open = await create(gqlMember, house.id, 'Open')
  const old = await create(gqlMember, house.id, 'Old')
  const oldRevokedAt = (
    await gqlMember<{ revokeAccessToken: Token }>(REVOKE, { id: old.token.id })
  ).revokeAccessToken.revokedAt
  expect(oldRevokedAt).not.toBeNull()

  // When the owner removes the member
  await gqlOwner(REMOVE_MEMBER, { userId: MEMBER })

  // Then both tokens are still listed, with no access, and the open one is open
  const afterRemove = await listOf(gqlMember)
  expect(
    afterRemove.map((t) => [t.name, t.hasAccess, t.household.id]).sort(),
  ).toEqual([
    ['Old', false, house.id],
    ['Open', false, house.id],
  ])
  expect(afterRemove.find((t) => t.id === open.token.id)?.revokedAt).toBeNull()

  // When the member's account is deleted (the Clerk user.deleted event)
  await sendFakeUserDeleted(request, MEMBER)

  // Then the open token is revoked, and the old one keeps its first time
  const afterDelete = await listOf(gqlMember)
  const byName = Object.fromEntries(
    afterDelete.map((t) => [t.name, t.revokedAt]),
  )
  expect(byName.Open).not.toBeNull()
  expect(byName.Old).toBe(oldRevokedAt)
})
