import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloServer } from '@apollo/server'
import { typeDefs } from '../schema/index.js'
import { resolvers } from '../resolvers/index.js'
import type { Context } from '../context.js'
import type { HouseholdWorld } from '../test/householdWorld.js'
import type { AccessTokenRow } from '../test/accessTokenFake.js'
import type { UserRow } from '../test/userFake.js'

// Personal access tokens: `createAccessToken`, `myAccessTokens` and
// `revokeAccessToken` (MCP plan PR 2a, task 2a.4; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.2).
//
// ── THE FIXTURE ──
//
// | Person | Households                 | Active | Notes                          |
// |--------|----------------------------|--------|--------------------------------|
// | MIA    | hh_a owner, hh_b member    | hh_a   | makes tokens                   |
// | BEA    | hh_b owner                 | hh_b   | a second person in hh_b        |
// | CY     | hh_c owner                 | hh_c   | a stranger to hh_a and hh_b    |
// | DEE    | none, never set up         | —      | holds a token of an old household |
//
// MIA acts in hh_a, so a token for hh_b proves the household comes from the
// ARGUMENT, not from the household she acts in.

vi.mock('../lib/household.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/household.js')>()
  return { ...real, ensureHousehold: vi.fn(real.ensureHousehold) }
})

vi.mock('../lib/prisma.js', async () => {
  const { createHouseholdWorld } = await import('../test/householdWorld.js')
  const world = createHouseholdWorld()
  return { prisma: { ...world.client, $world: world } }
})

import { prisma } from '../lib/prisma.js'
import { ensureHousehold } from '../lib/household.js'
import { householdMemberRow, householdRow } from '../test/householdRows.js'

const world = (prisma as unknown as { $world: HouseholdWorld }).$world

const MIA = 'user_mia'
const BEA = 'user_bea'
const CY = 'user_cy'
const DEE = 'user_dee'
const HH_A = 'hh_a'
const HH_B = 'hh_b'
const HH_C = 'hh_c'

const T0 = new Date('2026-01-01T00:00:00.000Z')
const NOW = new Date('2026-12-06T10:00:00.000Z')
const OLD = new Date('2026-11-01T00:00:00.000Z')

function user(id: string, activeHouseholdId: string | null): UserRow {
  return {
    id,
    displayName: id,
    email: null,
    lastSeenAt: null,
    deletedAt: null,
    householdSetupAt: activeHouseholdId ? T0 : null,
    activeHouseholdId,
    locationSort: null,
    createdAt: T0,
    updatedAt: T0,
  }
}

function seed() {
  world.reset()
  world.seedHouseholds({
    households: [
      { ...householdRow(HH_A, MIA), name: 'Mia home' },
      { ...householdRow(HH_B, BEA), name: 'Bea home' },
      { ...householdRow(HH_C, CY), name: 'Cy home' },
      // DEE's old household: DEE is no longer a member.
      { ...householdRow('hh_old', CY), name: 'Old home' },
    ],
    householdMembers: [
      householdMemberRow(HH_A, MIA, 'owner'),
      householdMemberRow(HH_B, BEA, 'owner'),
      householdMemberRow(HH_B, MIA, 'member'),
      householdMemberRow(HH_C, CY, 'owner'),
      householdMemberRow('hh_old', CY, 'owner'),
    ],
  })
  world.users.reset([user(MIA, HH_A), user(BEA, HH_B), user(CY, HH_C), user(DEE, null)])
}

/** A stored token row, for fixtures. */
function tokenRow(id: string, userId: string, householdId: string, extra: Partial<AccessTokenRow> = {}): AccessTokenRow {
  return {
    id,
    userId,
    householdId,
    name: id,
    tokenHash: `hash-${id}`,
    lastFour: 'WXYZ',
    createdAt: OLD,
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    ...extra,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  seed()
  vi.mocked(ensureHousehold).mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

// ─── running an operation ────────────────────────────────────────────────────

const server = new ApolloServer<Context>({ typeDefs, resolvers })

type Result = {
  data?: Record<string, unknown> | null
  errors?: ReadonlyArray<{ message: string; extensions?: Record<string, unknown> }>
}

async function run(query: string, variables: Record<string, unknown>, userId: string | null): Promise<Result> {
  const contextValue: Context = { userId, clientId: 'tab-1', language: 'en', requestCache: {} }
  const res = await server.executeOperation({ query, variables }, { contextValue })
  if (res.body.kind !== 'single') throw new Error('expected a single result')
  return res.body.singleResult as Result
}

const TOKEN_FIELDS = 'id name lastFour createdAt expiresAt lastUsedAt revokedAt household { id name } hasAccess'
const CREATE = `mutation C($name: String!, $expiry: AccessTokenExpiry!, $householdId: ID!) {
  createAccessToken(name: $name, expiry: $expiry, householdId: $householdId) {
    plainToken
    token { ${TOKEN_FIELDS} }
  }
}`
const LIST = `query { myAccessTokens { ${TOKEN_FIELDS} } }`
const REVOKE = `mutation R($id: ID!) { revokeAccessToken(id: $id) { ${TOKEN_FIELDS} } }`

type TokenAnswer = {
  id: string
  name: string
  lastFour: string
  createdAt: string
  expiresAt: string | null
  lastUsedAt: string | null
  revokedAt: string | null
  household: { id: string; name: string }
  hasAccess: boolean
}

function create(userId: string | null, vars: { name?: string; expiry?: string; householdId: string }) {
  return run(CREATE, { name: vars.name ?? 'Laptop', expiry: vars.expiry ?? 'NEVER', householdId: vars.householdId }, userId)
}

function created(res: Result): { plainToken: string; token: TokenAnswer } {
  if (res.errors) throw new Error(`expected no errors, got ${JSON.stringify(res.errors)}`)
  return (res.data as { createAccessToken: { plainToken: string; token: TokenAnswer } }).createAccessToken
}

function code(res: Result) {
  return res.errors?.[0]?.extensions?.code
}

function reason(res: Result) {
  return res.errors?.[0]?.extensions?.reason
}

function rows() {
  return world.accessTokens.state.rows
}

// ─── createAccessToken ───────────────────────────────────────────────────────

describe('createAccessToken', () => {
  it("user can create a token for their OTHER household, not the one they act in", async () => {
    // Given MIA acts in hh_a and is a member of hh_b
    // When she makes a token for hh_b
    const res = created(await create(MIA, { name: 'Shopping agent', householdId: HH_B }))

    // Then the row reads hh_b, and the answer names hh_b
    expect(rows()).toHaveLength(1)
    expect(rows()[0]?.householdId).toBe(HH_B)
    expect(rows()[0]?.userId).toBe(MIA)
    expect(res.token.household).toEqual({ id: HH_B, name: 'Bea home' })
    expect(res.token.hasAccess).toBe(true)
    expect(res.token.name).toBe('Shopping agent')
    expect(res.token.createdAt).toBe(NOW.toISOString())
  })

  it('answers the plain token once, and stores only its SHA-256 and last four', async () => {
    const res = created(await create(MIA, { householdId: HH_A }))

    // The plain token has the shape of design 9.1
    expect(res.plainToken).toMatch(/^p1i_pat_[A-Za-z0-9_-]{43}$/)
    // The row holds the hash of the WHOLE token, and its last four
    const row = rows()[0]
    expect(row?.tokenHash).toBe(createHash('sha256').update(res.plainToken).digest('hex'))
    expect(row?.lastFour).toBe(res.plainToken.slice(-4))
    expect(res.token.lastFour).toBe(res.plainToken.slice(-4))
    // And no stored field holds the token, or its random part
    const stored = JSON.stringify(rows())
    expect(stored).not.toContain('p1i_pat_')
    expect(stored).not.toContain(res.plainToken.slice(8))
    // The list never answers it again
    const listed = JSON.stringify((await run(LIST, {}, MIA)).data)
    expect(listed).not.toContain(res.plainToken.slice(8))
  })

  it('never writes the plain token to the log', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    )
    const res = created(await create(MIA, { householdId: HH_A }))
    for (const spy of spies) {
      for (const call of spy.mock.calls) {
        expect(JSON.stringify(call)).not.toContain(res.plainToken.slice(8))
      }
    }
  })

  it('a household the person is not in, and an unknown id, are FORBIDDEN and store nothing', async () => {
    const stranger = await create(MIA, { householdId: HH_C })
    expect(code(stranger)).toBe('FORBIDDEN')
    const unknown = await create(MIA, { householdId: 'hh_nope' })
    expect(code(unknown)).toBe('FORBIDDEN')
    expect(rows()).toEqual([])
  })

  it('any household role is enough: a member may make one', async () => {
    // MIA is only a member of hh_b; the first test already makes one there.
    // BEA, the owner, may too.
    created(await create(BEA, { householdId: HH_B }))
    expect(rows().map((r) => r.userId)).toEqual([BEA])
  })

  it('trims the name, and refuses an empty one or one over 60 characters', async () => {
    created(await create(MIA, { name: '  Laptop  ', householdId: HH_A }))
    expect(rows()[0]?.name).toBe('Laptop')

    const blank = await create(MIA, { name: '   ', householdId: HH_A })
    expect(code(blank)).toBe('BAD_USER_INPUT')
    expect(reason(blank)).toBe('TOKEN_NAME')
    const long = await create(MIA, { name: 'x'.repeat(61), householdId: HH_A })
    expect(code(long)).toBe('BAD_USER_INPUT')
    expect(reason(long)).toBe('TOKEN_NAME')
    created(await create(MIA, { name: 'y'.repeat(60), householdId: HH_A }))
    expect(rows()).toHaveLength(2)
  })

  it('counts the name in characters, not UTF-16 units', async () => {
    // 60 emoji are 120 UTF-16 units, but 60 characters
    created(await create(MIA, { name: '🥛'.repeat(60), householdId: HH_A }))
    expect(rows()).toHaveLength(1)
  })

  it('sets expiresAt from the expiry choice, and null for NEVER', async () => {
    const year = created(await create(MIA, { expiry: 'YEAR_1', householdId: HH_A }))
    expect(year.token.expiresAt).toBe('2027-12-06T10:00:00.000Z')
    const days30 = created(await create(MIA, { expiry: 'DAYS_30', householdId: HH_A }))
    expect(days30.token.expiresAt).toBe('2027-01-05T10:00:00.000Z')
    const never = created(await create(MIA, { expiry: 'NEVER', householdId: HH_A }))
    expect(never.token.expiresAt).toBeNull()
    expect(rows().map((r) => r.expiresAt?.toISOString() ?? null)).toEqual([
      '2027-12-06T10:00:00.000Z',
      '2027-01-05T10:00:00.000Z',
      null,
    ])
  })

  it('refuses the 21st open token; revoked and expired ones do not count', async () => {
    // Given 19 open tokens, one revoked and one expired
    world.accessTokens.reset([
      ...Array.from({ length: 19 }, (_, i) => tokenRow(`tok-${i}`, MIA, HH_A)),
      tokenRow('tok-revoked', MIA, HH_A, { revokedAt: OLD }),
      tokenRow('tok-expired', MIA, HH_A, { expiresAt: NOW }),
      // Another person's open tokens do not count either
      tokenRow('tok-bea', BEA, HH_B),
    ])

    // When MIA makes the 20th open one, it works
    created(await create(MIA, { householdId: HH_A }))

    // And the 21st is refused, and stores nothing
    const before = rows().length
    const res = await create(MIA, { householdId: HH_B })
    expect(code(res)).toBe('BAD_USER_INPUT')
    expect(reason(res)).toBe('TOKEN_LIMIT')
    expect(rows()).toHaveLength(before)
  })

  it('a token that expires one millisecond from now still counts as open', async () => {
    world.accessTokens.reset([
      ...Array.from({ length: 19 }, (_, i) => tokenRow(`tok-${i}`, MIA, HH_A)),
      tokenRow('tok-soon', MIA, HH_A, { expiresAt: new Date(NOW.getTime() + 1) }),
    ])
    expect(reason(await create(MIA, { householdId: HH_A }))).toBe('TOKEN_LIMIT')
  })

  it('needs a session', async () => {
    const res = await create(null, { householdId: HH_A })
    expect(code(res)).toBe('UNAUTHENTICATED')
    expect(rows()).toEqual([])
  })
})

// ─── myAccessTokens ──────────────────────────────────────────────────────────

describe('myAccessTokens', () => {
  it("user sees their own tokens, newest first, revoked ones too, and nobody else's", async () => {
    world.accessTokens.reset([
      tokenRow('tok-1', MIA, HH_A, { createdAt: new Date('2026-11-01T00:00:00.000Z') }),
      tokenRow('tok-2', MIA, HH_B, { createdAt: new Date('2026-11-03T00:00:00.000Z'), revokedAt: OLD }),
      tokenRow('tok-3', MIA, HH_A, { createdAt: new Date('2026-11-02T00:00:00.000Z'), expiresAt: OLD }),
      tokenRow('tok-bea', BEA, HH_B),
    ])

    const res = await run(LIST, {}, MIA)

    expect(res.errors).toBeUndefined()
    const list = (res.data as { myAccessTokens: TokenAnswer[] }).myAccessTokens
    expect(list.map((t) => t.id)).toEqual(['tok-2', 'tok-3', 'tok-1'])
    expect(list[0]).toMatchObject({
      household: { id: HH_B, name: 'Bea home' },
      hasAccess: true,
      revokedAt: OLD.toISOString(),
      lastFour: 'WXYZ',
    })
    expect(list[1]?.expiresAt).toBe(OLD.toISOString())
  })

  it('after leaving the household, the token shows hasAccess: false', async () => {
    // Given MIA has a token for hh_b, and then leaves hh_b
    world.accessTokens.reset([tokenRow('tok-1', MIA, HH_B), tokenRow('tok-2', MIA, HH_A)])
    world.households.state.householdMembers = world.households.state.householdMembers.filter(
      (m) => !(m.householdId === HH_B && m.userId === MIA),
    )

    const list = ((await run(LIST, {}, MIA)).data as { myAccessTokens: TokenAnswer[] }).myAccessTokens

    // Then the hh_b token is still listed, with no access, and the other keeps
    // it. Both have the same createdAt, so the id breaks the tie, newest first.
    expect(list.map((t) => [t.id, t.household.name, t.hasAccess])).toEqual([
      ['tok-2', 'Mia home', true],
      ['tok-1', 'Bea home', false],
    ])
  })

  it('needs no household: a person in none still lists their tokens, and no household is made', async () => {
    world.accessTokens.reset([tokenRow('tok-dee', DEE, 'hh_old')])

    const res = await run(LIST, {}, DEE)

    expect(res.errors).toBeUndefined()
    const list = (res.data as { myAccessTokens: TokenAnswer[] }).myAccessTokens
    expect(list.map((t) => [t.id, t.hasAccess])).toEqual([['tok-dee', false]])
    expect(ensureHousehold).not.toHaveBeenCalled()
  })

  it('needs a session', async () => {
    expect(code(await run(LIST, {}, null))).toBe('UNAUTHENTICATED')
  })
})

// ─── revokeAccessToken ───────────────────────────────────────────────────────

describe('revokeAccessToken', () => {
  it('user can revoke their own token; revoking again keeps the first revokedAt', async () => {
    world.accessTokens.reset([tokenRow('tok-1', MIA, HH_A), tokenRow('tok-2', MIA, HH_A)])

    const first = await run(REVOKE, { id: 'tok-1' }, MIA)
    expect(first.errors).toBeUndefined()
    expect((first.data as { revokeAccessToken: TokenAnswer }).revokeAccessToken.revokedAt).toBe(NOW.toISOString())

    // An hour later, again
    vi.setSystemTime(new Date(NOW.getTime() + 3600_000))
    const second = await run(REVOKE, { id: 'tok-1' }, MIA)
    expect((second.data as { revokeAccessToken: TokenAnswer }).revokeAccessToken.revokedAt).toBe(NOW.toISOString())

    // Only tok-1 changed
    expect(rows().map((r) => [r.id, r.revokedAt?.toISOString() ?? null])).toEqual([
      ['tok-1', NOW.toISOString()],
      ['tok-2', null],
    ])
  })

  it("another person's token, and an unknown id, are FORBIDDEN and change nothing", async () => {
    world.accessTokens.reset([tokenRow('tok-1', MIA, HH_B)])

    // BEA is the OWNER of hh_b, the token's household: still not hers
    const other = await run(REVOKE, { id: 'tok-1' }, BEA)
    expect(code(other)).toBe('FORBIDDEN')
    const unknown = await run(REVOKE, { id: 'tok-nope' }, MIA)
    expect(code(unknown)).toBe('FORBIDDEN')
    expect(unknown.errors?.[0]?.message).toBe(other.errors?.[0]?.message)
    expect(rows()[0]?.revokedAt).toBeNull()
  })

  it('needs no household: a person in none may revoke their token', async () => {
    world.accessTokens.reset([tokenRow('tok-dee', DEE, 'hh_old')])
    const res = await run(REVOKE, { id: 'tok-dee' }, DEE)
    expect(res.errors).toBeUndefined()
    expect(rows()[0]?.revokedAt).toEqual(NOW)
    expect(ensureHousehold).not.toHaveBeenCalled()
  })

  it('needs a session', async () => {
    world.accessTokens.reset([tokenRow('tok-1', MIA, HH_A)])
    expect(code(await run(REVOKE, { id: 'tok-1' }, null))).toBe('UNAUTHENTICATED')
    expect(rows()[0]?.revokedAt).toBeNull()
  })
})
