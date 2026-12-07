import { describe, expect, it } from 'vitest'
import {
  AccessTokenForeignKeyError,
  AccessTokenUniqueError,
  AccessTokenUnsupportedError,
  createAccessTokenFake,
} from './accessTokenFake.js'
import { UnknownWhereKeyError, UnsupportedWhereFilterError } from './whereKeys.js'

// The rules of `accessTokenFake` (MCP plan PR 2a, task 2a.3), pinned one by
// one. The resolver tests of tasks 2a.4 and 2a.5 run on top of this fake, so
// a rule that is wrong here makes those tests pass against wrong code.

const T0 = new Date('2026-12-01T00:00:00.000Z')
const T1 = new Date('2026-12-02T00:00:00.000Z')

const HOUSEHOLDS = [{ id: 'hh-a' }, { id: 'hh-b' }]
const USERS = [{ id: 'mia' }, { id: 'bea' }]

function fixture() {
  return createAccessTokenFake({
    households: () => HOUSEHOLDS,
    users: () => USERS,
    now: () => T0,
  })
}

function tokenData(extra: Record<string, unknown> = {}) {
  return {
    userId: 'mia',
    householdId: 'hh-a',
    name: 'Laptop',
    tokenHash: 'hash-1',
    lastFour: 'AbCd',
    expiresAt: null,
    ...extra,
  }
}

describe('accessTokenFake: create', () => {
  it('stores the row with createdAt from the clock and the three times null', async () => {
    const fake = fixture()
    const row = await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    expect(row).toEqual({
      id: 'tok-1',
      userId: 'mia',
      householdId: 'hh-a',
      name: 'Laptop',
      tokenHash: 'hash-1',
      lastFour: 'AbCd',
      createdAt: T0,
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: null,
    })
  })

  it('makes an id when the data has none', async () => {
    const fake = fixture()
    const a = await fake.client.create({ data: tokenData() })
    const b = await fake.client.create({ data: tokenData({ tokenHash: 'hash-2' }) })
    expect(a.id).toEqual(expect.any(String))
    expect(a.id).not.toBe(b.id)
  })

  it('raises P2002 on a taken tokenHash, and stores nothing', async () => {
    const fake = fixture()
    await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    const err = await fake.client
      .create({ data: tokenData({ id: 'tok-2', userId: 'bea' }) })
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(AccessTokenUniqueError)
    expect((err as { code: string }).code).toBe('P2002')
    expect((err as Error).message).toContain('AccessToken_tokenHash_key')
    expect(fake.state.rows.map((r) => r.id)).toEqual(['tok-1'])
  })

  it('raises P2002 on a taken id', async () => {
    const fake = fixture()
    await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    const err = await fake.client
      .create({ data: tokenData({ id: 'tok-1', tokenHash: 'hash-2' }) })
      .catch((e: unknown) => e)
    expect((err as { code: string }).code).toBe('P2002')
  })

  it('raises P2003 for a household or a person that does not exist', async () => {
    const fake = fixture()
    const noHousehold = await fake.client
      .create({ data: tokenData({ householdId: 'hh-zzz' }) })
      .catch((e: unknown) => e)
    expect(noHousehold).toBeInstanceOf(AccessTokenForeignKeyError)
    expect((noHousehold as { code: string }).code).toBe('P2003')
    const noUser = await fake.client
      .create({ data: tokenData({ userId: 'nobody' }) })
      .catch((e: unknown) => e)
    expect((noUser as { code: string }).code).toBe('P2003')
  })

  it('throws on a missing NOT NULL column', async () => {
    const fake = fixture()
    for (const column of ['userId', 'householdId', 'name', 'tokenHash', 'lastFour']) {
      const data: Record<string, unknown> = tokenData({ tokenHash: `hash-${column}` })
      delete data[column]
      await expect(fake.client.create({ data })).rejects.toThrow(/NOT NULL/)
    }
  })

  it('throws on a column the table does not have, such as a plain token', async () => {
    const fake = fixture()
    await expect(
      fake.client.create({ data: tokenData({ token: 'p1i_pat_xxx' }) }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
  })

  it('throws on a time that is not a Date or null', async () => {
    const fake = fixture()
    await expect(
      fake.client.create({ data: tokenData({ expiresAt: '2027-01-01T00:00:00.000Z' }) }),
    ).rejects.toThrow(/expiresAt must be a Date or null/)
  })

  it('applies select, and throws on a relation or a typo', async () => {
    const fake = fixture()
    const row = await fake.client.create({
      data: tokenData({ id: 'tok-1' }),
      select: { id: true, lastFour: true },
    })
    expect(row).toEqual({ id: 'tok-1', lastFour: 'AbCd' })
    await expect(
      fake.client.findMany({ where: { userId: 'mia' }, select: { household: true } }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
  })
})

describe('accessTokenFake: reads', () => {
  async function seeded() {
    const fake = fixture()
    await fake.client.create({ data: tokenData({ id: 'tok-1', createdAt: T0 }) })
    await fake.client.create({
      data: tokenData({ id: 'tok-2', tokenHash: 'hash-2', householdId: 'hh-b', createdAt: T1 }),
    })
    await fake.client.create({
      data: tokenData({ id: 'tok-3', tokenHash: 'hash-3', userId: 'bea', createdAt: T1 }),
    })
    return fake
  }

  it('findUnique finds by id or by tokenHash, and answers null for no row', async () => {
    const fake = await seeded()
    expect((await fake.client.findUnique({ where: { id: 'tok-2' } }))?.tokenHash).toBe('hash-2')
    expect((await fake.client.findUnique({ where: { tokenHash: 'hash-3' } }))?.id).toBe('tok-3')
    expect(await fake.client.findUnique({ where: { id: 'nope' } })).toBeNull()
  })

  it('findUnique includes the person deletedAt, read at call time (MCP plan PR 2b)', async () => {
    const people: { id: string; deletedAt: Date | null }[] = [
      { id: 'mia', deletedAt: null },
      { id: 'bea', deletedAt: null },
    ]
    const fake = createAccessTokenFake({ households: () => HOUSEHOLDS, users: () => people, now: () => T0 })
    await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    const include = { user: { select: { deletedAt: true } } }
    const before = await fake.client.findUnique({ where: { tokenHash: 'hash-1' }, include })
    expect(before).toMatchObject({ id: 'tok-1', user: { deletedAt: null } })
    const deleted = people[0]
    if (deleted) deleted.deletedAt = T1
    const after = await fake.client.findUnique({ where: { tokenHash: 'hash-1' }, include })
    expect(after).toMatchObject({ user: { deletedAt: T1 } })
  })

  it('findUnique refuses any other include, and include with select', async () => {
    const fake = await seeded()
    await expect(
      fake.client.findUnique({ where: { id: 'tok-1' }, include: { user: true } }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
    await expect(
      fake.client.findUnique({ where: { id: 'tok-1' }, include: { household: true } }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
    await expect(
      fake.client.findUnique({
        where: { id: 'tok-1' },
        select: { id: true },
        include: { user: { select: { deletedAt: true } } },
      }),
    ).rejects.toThrow(/select and include/)
  })

  it('findUnique needs exactly one unique key', async () => {
    const fake = await seeded()
    await expect(fake.client.findUnique({ where: { userId: 'mia' } })).rejects.toBeInstanceOf(
      UnknownWhereKeyError,
    )
    await expect(
      fake.client.findUnique({ where: { id: 'tok-1', tokenHash: 'hash-1' } }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
  })

  it('findMany applies where key by key', async () => {
    const fake = await seeded()
    const mia = await fake.client.findMany({ where: { userId: 'mia' } })
    expect(mia.map((r) => r.id).sort()).toEqual(['tok-1', 'tok-2'])
    const miaHome = await fake.client.findMany({ where: { userId: 'mia', householdId: 'hh-a' } })
    expect(miaHome.map((r) => r.id)).toEqual(['tok-1'])
  })

  it('findMany orders by createdAt, then id, as asked', async () => {
    const fake = await seeded()
    const rows = await fake.client.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })
    expect(rows.map((r) => r.id)).toEqual(['tok-3', 'tok-2', 'tok-1'])
    await expect(fake.client.findMany({ orderBy: { name: 'asc' } })).rejects.toBeInstanceOf(
      AccessTokenUnsupportedError,
    )
  })

  it('throws on a where key it does not model, also on an empty store', async () => {
    const fake = fixture()
    await expect(fake.client.findMany({ where: { name: 'Laptop' } })).rejects.toBeInstanceOf(
      UnknownWhereKeyError,
    )
    await expect(
      fake.client.updateMany({ where: { lastFour: 'AbCd' }, data: { revokedAt: T1 } }),
    ).rejects.toBeInstanceOf(UnknownWhereKeyError)
  })

  it('revokedAt in a where takes only null', async () => {
    const fake = await seeded()
    await expect(
      fake.client.findMany({ where: { revokedAt: { not: null } } }),
    ).rejects.toBeInstanceOf(UnsupportedWhereFilterError)
  })

  it('returns copies: changing a returned row does not change the store', async () => {
    const fake = await seeded()
    const row = await fake.client.findUnique({ where: { id: 'tok-1' } })
    if (!row) throw new Error('no row')
    row.name = 'changed'
    ;(row.createdAt as Date).setUTCFullYear(1999)
    const again = await fake.client.findUnique({ where: { id: 'tok-1' } })
    expect(again?.name).toBe('Laptop')
    expect(again?.createdAt).toEqual(T0)
    const listed = await fake.client.findMany({ where: { id: 'tok-1' } })
    const first = listed[0]
    if (!first) throw new Error('no row listed')
    first.name = 'changed too'
    expect(fake.state.rows.find((r) => r.id === 'tok-1')?.name).toBe('Laptop')
  })
})

describe('accessTokenFake: updateMany', () => {
  it('writes only the matched rows, and only open ones with revokedAt: null', async () => {
    const fake = fixture()
    await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    await fake.client.create({ data: tokenData({ id: 'tok-2', tokenHash: 'hash-2' }) })
    await fake.client.create({
      data: tokenData({ id: 'tok-3', tokenHash: 'hash-3', revokedAt: T0 }),
    })
    await fake.client.create({ data: tokenData({ id: 'tok-4', tokenHash: 'hash-4', userId: 'bea' }) })

    const res = await fake.client.updateMany({
      where: { userId: 'mia', revokedAt: null },
      data: { revokedAt: T1 },
    })

    expect(res).toEqual({ count: 2 })
    const byId = Object.fromEntries(fake.state.rows.map((r) => [r.id, r.revokedAt]))
    expect(byId).toEqual({ 'tok-1': T1, 'tok-2': T1, 'tok-3': T0, 'tok-4': null })
  })

  it('refuses a write to a key column, and an update operator', async () => {
    const fake = fixture()
    await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    await expect(
      fake.client.updateMany({ where: { id: 'tok-1' }, data: { tokenHash: 'other' } }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
    await expect(
      fake.client.updateMany({ where: { id: 'tok-1' }, data: { name: { set: 'x' } } }),
    ).rejects.toBeInstanceOf(AccessTokenUnsupportedError)
  })
})

describe('accessTokenFake: the household cascade', () => {
  it('forgetHouseholds drops the tokens of those households only', async () => {
    const fake = fixture()
    await fake.client.create({ data: tokenData({ id: 'tok-1' }) })
    await fake.client.create({ data: tokenData({ id: 'tok-2', tokenHash: 'hash-2', householdId: 'hh-b' }) })
    fake.forgetHouseholds(['hh-a'])
    expect(fake.state.rows.map((r) => r.id)).toEqual(['tok-2'])
  })
})
