// A stateful Prisma double for `AccessToken` (MCP plan PR 2a, task 2a.3;
// design docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.1):
// a person's personal access tokens for the MCP endpoint.
//
// It follows the same rules as `ownedRowFake` and `locationPreferenceFake`
// (root CLAUDE.md, "Write test doubles to model the constraint, not the happy
// path"). Every rule below is pinned in `accessTokenFake.test.ts`.
//
// ── WHAT IT MODELS, AND WHY ──
//
//   - `create` honours `data.id` (else it makes one) and raises P2002 on a
//     taken id (`AccessToken_pkey`) and on a taken `tokenHash`
//     (`AccessToken_tokenHash_key`). The unique hash is what lets the MCP
//     endpoint find a token with one read.
//   - NOT NULL columns with no default: `userId`, `householdId`, `name`,
//     `tokenHash`, `lastFour`. A create without one throws. `createdAt` has
//     the column default `now()`, so it comes from the `now` option when the
//     data has none. `expiresAt`, `lastUsedAt` and `revokedAt` start null.
//   - The foreign keys from `householdId` to `Household` and from `userId`
//     to `User`, as P2003, when the `households` / `users` options are given.
//     The world passes the CURRENT rows.
//   - A time column (`createdAt`, `expiresAt`, `lastUsedAt`, `revokedAt`)
//     must be a `Date` or `null`. A string, such as an ISO date a resolver
//     forgot to convert, throws.
//   - A write that names a column the table does not have throws, as Prisma
//     refuses an unknown argument. So a resolver that tried to store the plain
//     token under any name is seen. An update operator (`{ set }`, ...)
//     throws, and so does an update of `id`, `userId`, `householdId` or
//     `tokenHash`: no code path changes them.
//   - `where` is checked ONCE per call by `checkWhere` (`whereKeys.ts`),
//     before the store is searched. It takes `id`, `userId`, `householdId`
//     and `tokenHash` (each a value or `{ in: [...] }`) and `revokedAt: null`.
//     ANY other key throws, also on an empty store.
//   - `findUnique` must name exactly ONE unique key, `id` or `tokenHash`, as
//     a plain string.
//   - `findUnique` takes ONE relation, `include: { user: { select: {
//     deletedAt: true } } }` (MCP plan PR 2b: the `/mcp` token check reads
//     the person's `deletedAt` in the same read). It reads the person from
//     the `users` option, which must then be given. Any other `include`
//     throws.
//   - `orderBy` on `createdAt` and `id`, `asc` or `desc`, one object or a
//     list, applied in order. Any other column throws.
//   - `select` is APPLIED on the columns. A key that is not a column (a
//     relation such as `household`, or a typo) throws.
//   - Rows are returned as COPIES, as with a real database.
//   - `forgetHouseholds(ids)` deletes the tokens of those households. It is
//     the ON DELETE CASCADE from `Household`, which `householdWorld.ts`
//     calls where the household delete is modelled.
//
// ── WHAT IT DOES NOT MODEL ──
//
//   - The ON DELETE CASCADE from `User`. Nothing in the server deletes a
//     `User` row except `/e2e/cleanup`, which is SQL. Real SQL proves the
//     cascade: `assertAccessTokens` in `scripts/verify-migration.ts`.
//   - `findFirst`, `update`, `upsert`, `delete`, `deleteMany`, `count`,
//     `take`, any other `include`, and nested writes. The methods are not on the
//     client, and the options throw. Add one on purpose, with a test.
//   - `$transaction`. Pass `state` to `runInTransaction` from `stockFake.ts`.
//     The world does that. `state` holds plain data and `Date`s only.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface AccessTokenRow {
  id: string
  userId: string
  householdId: string
  name: string
  tokenHash: string
  lastFour: string
  createdAt: Date
  expiresAt: Date | null
  lastUsedAt: Date | null
  revokedAt: Date | null
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>

const COLUMNS = [
  'id',
  'userId',
  'householdId',
  'name',
  'tokenHash',
  'lastFour',
  'createdAt',
  'expiresAt',
  'lastUsedAt',
  'revokedAt',
] as const
const NOT_NULL = ['userId', 'householdId', 'name', 'tokenHash', 'lastFour'] as const
const TIME_COLUMNS = ['createdAt', 'expiresAt', 'lastUsedAt', 'revokedAt'] as const
const FIXED_COLUMNS = ['id', 'userId', 'householdId', 'tokenHash'] as const
const ORDER_COLUMNS = ['createdAt', 'id'] as const

const WHERE_SPEC: WhereSpec = {
  id: 'in',
  userId: 'in',
  householdId: 'in',
  tokenHash: 'in',
  revokedAt: 'null',
}
const UNIQUE_SPEC: WhereSpec = { id: 'equals', tokenHash: 'equals' }

/** P2002: a taken id or a taken `tokenHash`. */
export class AccessTokenUniqueError extends Error {
  code = 'P2002'
  constructor(constraint: string, value: string) {
    super(`Unique constraint failed: ${constraint} — AccessToken (${value})`)
  }
}

/** P2003: the household or the person the row names does not exist. */
export class AccessTokenForeignKeyError extends Error {
  code = 'P2003'
  constructor(field: string, value: string) {
    super(`Foreign key constraint failed on the field: \`${field}\` — AccessToken (${value})`)
  }
}

/** Raised for an option, a data shape or a call shape the fake does not model. */
export class AccessTokenUnsupportedError extends Error {
  constructor(detail: string) {
    super(`accessTokenFake does not model ${detail}. Add it to accessTokenFake.ts on purpose, with a test.`)
  }
}

export interface AccessTokenFakeOptions {
  /** The household rows: the foreign key of `householdId`. Without it, not checked. */
  households?: () => readonly { id: string }[]
  /**
   * The `User` rows: the foreign key of `userId`, and the rows an
   * `include: { user }` reads. Without it, not checked (and `include` throws).
   */
  users?: () => readonly { id: string; deletedAt?: Date | null }[]
  /** The time `createdAt` gets when the data has none. Default: `new Date()`. */
  now?: () => Date
}

function copy<T>(row: T): T {
  return structuredClone(row)
}

function refuseUnknownOptions(method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw new AccessTokenUnsupportedError(`the option '${key}' on ${method}`)
  }
}

/** Every key must be a column, every value plain, and a time a `Date` or `null`. */
function checkData(method: string, data: Data) {
  for (const [key, value] of Object.entries(data)) {
    if (!(COLUMNS as readonly string[]).includes(key)) {
      throw new AccessTokenUnsupportedError(`the column '${key}' in ${method} (it is not a column)`)
    }
    if ((TIME_COLUMNS as readonly string[]).includes(key)) {
      if (value !== undefined && value !== null && !(value instanceof Date)) {
        throw new Error(`accessTokenFake: AccessToken.${key} must be a Date or null; got ${typeof value} ${JSON.stringify(value)}`)
      }
      continue
    }
    if (value !== null && typeof value === 'object') {
      throw new AccessTokenUnsupportedError(`the update operator ${JSON.stringify(value)} on '${key}' in ${method}`)
    }
  }
}

function matchesScalar(value: unknown, filter: unknown): boolean {
  if (filter !== null && typeof filter === 'object') return (filter as { in: unknown[] }).in.includes(value)
  return value === filter
}

function matches(row: AccessTokenRow, where: Where | undefined): boolean {
  if (where === undefined) return true
  for (const [key, filter] of Object.entries(where)) {
    if (filter === undefined) continue
    if (!matchesScalar((row as unknown as Where)[key], filter)) return false
  }
  return true
}

function applySelect(row: AccessTokenRow, select: Record<string, unknown> | undefined): AccessTokenRow {
  if (select === undefined) return copy(row)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(select)) {
    if (!(COLUMNS as readonly string[]).includes(key)) {
      throw new AccessTokenUnsupportedError(`select.${key} (it is not a column)`)
    }
    if (value === true) out[key] = copy((row as unknown as Record<string, unknown>)[key])
  }
  return out as unknown as AccessTokenRow
}

type OrderBy = Record<string, unknown> | Record<string, unknown>[] | undefined

function sortRows(rows: AccessTokenRow[], orderBy: OrderBy): AccessTokenRow[] {
  if (orderBy === undefined) return rows
  const keys = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((o) => Object.entries(o))
  for (const [column, direction] of keys) {
    if (!(ORDER_COLUMNS as readonly string[]).includes(column) || (direction !== 'asc' && direction !== 'desc')) {
      throw new AccessTokenUnsupportedError(`orderBy ${column}: ${JSON.stringify(direction)}`)
    }
  }
  return [...rows].sort((a, b) => {
    for (const [column, direction] of keys) {
      const x = column === 'createdAt' ? a.createdAt.getTime() : a.id
      const y = column === 'createdAt' ? b.createdAt.getTime() : b.id
      if (x === y) continue
      const less = x < y ? -1 : 1
      return direction === 'asc' ? less : -less
    }
    return 0
  })
}

/** The one `include` modelled: `{ user: { select: { deletedAt: true } } }`. */
function checkUserInclude(include: unknown) {
  const shape = JSON.stringify(include)
  if (shape !== JSON.stringify({ user: { select: { deletedAt: true } } })) {
    throw new AccessTokenUnsupportedError(`the include ${shape}`)
  }
}

let nextId = 1

export function createAccessTokenFake(options: AccessTokenFakeOptions = {}) {
  const state: { rows: AccessTokenRow[] } = { rows: [] }
  const now = options.now ?? (() => new Date())

  function insert(data: Data): AccessTokenRow {
    checkData('create', data)
    for (const column of NOT_NULL) {
      if (typeof data[column] !== 'string') {
        throw new Error(`accessTokenFake: a create gave no ${column}. The column is NOT NULL.`)
      }
    }
    const id = typeof data.id === 'string' ? data.id : `tok_fake_${nextId++}`
    const householdId = data.householdId as string
    const userId = data.userId as string
    const tokenHash = data.tokenHash as string
    if (options.households && !options.households().some((h) => h.id === householdId)) {
      throw new AccessTokenForeignKeyError('householdId', householdId)
    }
    if (options.users && !options.users().some((u) => u.id === userId)) {
      throw new AccessTokenForeignKeyError('userId', userId)
    }
    if (state.rows.some((r) => r.id === id)) throw new AccessTokenUniqueError('AccessToken_pkey', id)
    if (state.rows.some((r) => r.tokenHash === tokenHash)) {
      throw new AccessTokenUniqueError('AccessToken_tokenHash_key', 'tokenHash')
    }
    const row: AccessTokenRow = {
      id,
      userId,
      householdId,
      name: data.name as string,
      tokenHash,
      lastFour: data.lastFour as string,
      createdAt: (data.createdAt as Date | undefined) ?? now(),
      expiresAt: (data.expiresAt as Date | null | undefined) ?? null,
      lastUsedAt: (data.lastUsedAt as Date | null | undefined) ?? null,
      revokedAt: (data.revokedAt as Date | null | undefined) ?? null,
    }
    state.rows.push(copy(row))
    return row
  }

  const client = {
    create: async (args: { data: Data; select?: Record<string, unknown> }) => {
      refuseUnknownOptions('create', args, ['data', 'select'])
      return applySelect(insert(args.data), args.select)
    },

    findUnique: async (args: { where: Where; select?: Record<string, unknown>; include?: unknown }) => {
      refuseUnknownOptions('findUnique', args, ['where', 'select', 'include'])
      if (args.include !== undefined && args.select !== undefined) {
        throw new Error('accessTokenFake: Prisma refuses select and include together.')
      }
      const withUser = args.include !== undefined
      if (withUser) checkUserInclude(args.include)
      const keys = Object.keys(args.where ?? {}).filter((k) => args.where[k] !== undefined)
      if (keys.length !== 1) {
        throw new AccessTokenUnsupportedError(
          `findUnique without exactly one unique key, id or tokenHash (got: ${keys.join(', ') || 'none'})`,
        )
      }
      checkWhere('accessTokenFake', args.where, UNIQUE_SPEC)
      const key = keys[0] as 'id' | 'tokenHash'
      const value = args.where[key]
      if (typeof value !== 'string') throw new AccessTokenUnsupportedError(`findUnique with a non-string ${key}`)
      const row = state.rows.find((r) => r[key] === value)
      if (!row) return null
      if (!withUser) return applySelect(row, args.select)
      if (!options.users) throw new AccessTokenUnsupportedError('include without the users option')
      const person = options.users().find((u) => u.id === row.userId)
      // The foreign key makes the person exist in Postgres.
      if (!person) throw new AccessTokenForeignKeyError('userId', row.userId)
      return { ...copy(row), user: { deletedAt: copy(person.deletedAt ?? null) } }
    },

    findMany: async (
      args: { where?: Where; select?: Record<string, unknown>; orderBy?: OrderBy } = {},
    ) => {
      refuseUnknownOptions('findMany', args, ['where', 'select', 'orderBy'])
      checkWhere('accessTokenFake', args.where, WHERE_SPEC)
      const found = state.rows.filter((row) => matches(row, args.where))
      return sortRows(found, args.orderBy).map((row) => applySelect(row, args.select))
    },

    updateMany: async (args: { where?: Where; data: Data }) => {
      refuseUnknownOptions('updateMany', args, ['where', 'data'])
      checkWhere('accessTokenFake', args.where, WHERE_SPEC)
      checkData('updateMany', args.data)
      for (const column of FIXED_COLUMNS) {
        if (args.data[column] !== undefined) {
          throw new AccessTokenUnsupportedError(`an update of ${column}`)
        }
      }
      let count = 0
      for (const row of state.rows) {
        if (!matches(row, args.where)) continue
        for (const [key, value] of Object.entries(args.data)) {
          if (value === undefined) continue
          ;(row as unknown as Record<string, unknown>)[key] = copy(value)
        }
        count++
      }
      return { count }
    },
  }

  /** The ON DELETE CASCADE from `Household`: drop the tokens of these households. */
  function forgetHouseholds(ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => !gone.has(row.householdId))
  }

  /** Replace the rows with copies. */
  function reset(rows: AccessTokenRow[] = []) {
    state.rows = rows.map(copy)
  }

  return { state, client, forgetHouseholds, reset }
}

export type AccessTokenFake = ReturnType<typeof createAccessTokenFake>
