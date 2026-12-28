// A stateful Prisma double for `location` + `itemStock`, shared by the resolver
// specs that write per-location stock (cart, recipe, item, itemStock). It was
// written for PR 2's dual-write bridge, which cloud locations PR 5 deleted;
// `ItemStock` is now the only place a cloud quantity lives, so these stores
// are the real subject rather than one half of a mirror.
//
// It exists to model CONSTRAINTS, not the happy path (root CLAUDE.md → "Write
// test doubles to model the constraint, not the happy path"):
//
//   - `@@unique([itemId, locationId])` is enforced. A duplicate `create` throws
//     the way real Postgres raises P2002. NOTE, because it would be easy to
//     over-claim: no resolver reaches this today — every stock VALUE write
//     goes through `writeStock` (lib/itemStockWrite.ts), which upserts — so
//     making this dedupe instead of throw leaves every resolver spec green
//     (verified 2026-08-31, still true after PR 5 task 3).
//     It guards a FUTURE writer that creates unconditionally, and because an
//     unreachable guard invites deletion as dead code it is pinned directly by
//     `stockFake.test.ts` rather than left resting on a claim.
//   - `location.create` requires a `householdId`, which is NOT NULL since
//     households H3a task 3.14 (the drop_user_scope migration). A `Location`
//     has no `userId` and no `isDefault` column since then, so a `where`, a
//     `create` or an `update` that names either one THROWS, the way Prisma
//     refuses an unknown argument. Until task 3.14 this fake enforced the
//     partial unique index on ("userId") WHERE "isDefault"; that index went
//     with the column.
//   - `itemStock.create` HONOURS `data.id`, `data.createdAt` and
//     `data.updatedAt`, and enforces `ItemStock.id`'s PRIMARY KEY with P2002.
//     The import mutations (PR 4a task 6) write all three from the payload
//     verbatim, so a fake that generated its own would make "the payload's ids
//     and timestamps are preserved" impossible to assert, and one that
//     accepted a duplicate id would hide a missing existence check. Before
//     task 6 it threw all three away.
//   - `itemStock.update` applies `itemId` and `locationId` only when the
//     writer names them. Carrying either into an upsert's `update` payload
//     would MOVE an existing row to another item or another location, which is
//     this model's version of the row steal task 5 found — `ItemStock` has no
//     `userId` column to reassign, so its two parents are what an attacker can
//     redirect.
//   - `itemStock.delete` throws when no row matches, like Prisma's P2025.
//   - `location.create` HONOURS `data.id` and enforces the primary key.
//     The import mutations (PR 4a task 5) write the payload's own id verbatim,
//     so a fake that generated its own would make "the payload's ids are
//     preserved" impossible to assert, and one that accepted a duplicate id
//     would hide a missing existence check.
//   - `findFirst` / `findUnique` model Prisma's own `where` semantics
//     (`where.x === undefined || row.x === where.x`), never a hardcoded
//     ownership match. A fake that hardcoded
//     `l.householdId === where.householdId` would keep a scoping test green
//     after the resolver dropped the scope.
//   - `itemStock`'s `where: { location: { householdId } }` is RESOLVED, by
//     following `ItemStock.locationId` to its Location row — not ignored.
//     ItemStock has no scope column of its own, so that relation filter is the
//     only household scope a whole-household stock read has. A fake that
//     dropped the key it did not recognise would pass against a resolver with
//     no scope at all, which is what happened to the cartItem fake in PR 3c.
//     (It was `location: { userId }` until households H3a.)
//   - `{ increment: n }` is applied as an increment. A resolver that assigned
//     the value instead is therefore distinguishable, which is the point of
//     checkout using the atomic form.
//   - every read and write returns a COPY of the stored row (`structuredClone`,
//     so the `Date` fields are copied too), never the stored object itself.
//     Prisma returns a new object for every call. Until 2026-11-15 this fake
//     returned the LIVE row, so "the row read before a write" and "the row
//     after it" could be one object, and a value computed from the wrong one
//     still came out right (found in households H3b task B.6). Changing a
//     returned row changes nothing in the store. Pinned in `stockFake.test.ts`.
//
// TRANSACTIONS, added in PR 3c. `$transaction` used to be absent on purpose,
// so no test here could make an atomicity claim it had not earned. PR 3c's
// `applyUnitSwitch` earns it: that resolver writes an Item, N ItemStock rows
// and M recipes, and a half-applied switch leaves the item in mixed units with
// no error anywhere. See `$transaction` below for what is and is not modelled.
//
// `writeStock` (lib/itemStockWrite.ts) takes the client to write through, so a
// caller inside a `$transaction` callback passes `tx` and its stock write is
// covered by the same rollback. `applyUnitSwitch` is the only such caller.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface FakeLocation {
  id: string
  // NOT NULL since households H3a task 3.14, as in the schema. `householdFake`
  // reads it to resolve the household of a location. There is no `userId`
  // and no `isDefault` any more.
  householdId: string
  // Only the rows the fake CREATES carry these. Fixtures may leave them out.
  name?: string
  order?: number
  // A real Prisma `Location` row always has these, and `location.resolver.ts`'s
  // `toGraphQL` calls `.toISOString()` on both. A fake row without them makes
  // the `locations` query throw `Cannot read properties of undefined`, which
  // looks like a resolver bug and is not one. Created rows carry them; fixture
  // rows may still leave them out, since no assertion reads them.
  createdAt?: Date
  updatedAt?: Date
  // Nullable (households H7b, decision T79). `publishChange` sets it when a
  // location's stock, carts or logs change. A created row starts with null.
  dataUpdatedAt?: Date | null
  // Nullable (descriptions and notes PR 1, design D1). A created row with no
  // description starts with null, as in Postgres.
  description?: string | null
  // The location tree (sub-locations plan PR S1). OPTIONAL in a fixture: a
  // fixture row with no `parentId` is a top location, and one with no
  // `topLocationId` reads as its own top (`topOf` below). A row the fake
  // CREATES always has both, because `create` refuses a row with no
  // `topLocationId` (NOT NULL) and checks both self foreign keys.
  parentId?: string | null
  topLocationId?: string
  warnExpiring?: boolean
  warnNotChecked?: boolean
  notCheckedDays?: number
  warnLowStock?: boolean
}

/** The top of a fake location row: its `topLocationId`, or its own id in a fixture. */
export function topLocationIdOf(row: Pick<FakeLocation, 'id' | 'topLocationId'>): string {
  return row.topLocationId ?? row.id
}

export interface FakeStock {
  id: string
  itemId: string
  locationId: string
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number
  dueDate: Date | null
  // The "Active here" switch (2026-11-26 design). OPTIONAL in the fake on
  // purpose. The real column is `NOT NULL DEFAULT true`, but this fake does
  // NOT apply that default: a row created with no `isActive` has no key at
  // all. So a writer that forgets to send `isActive: true` is visible in a
  // test (the row reads `undefined`, not `true`). `null` is refused, the way
  // Postgres refuses `NULL` on a `NOT NULL` column.
  isActive?: boolean
  // When the amount was last stated (MCP design 2026-12-06, M1). Nullable,
  // and OPTIONAL in the fake for the same reason as `isActive`: the fake
  // applies no default, so a writer that forgets the key leaves it ABSENT
  // (`undefined`), and a test can tell that from a written `null`. A value
  // that is not a `Date` or `null` (an ISO string, say) is refused, the way
  // Prisma refuses a string it cannot read as a date in a typed write.
  lastCheckedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface StockFakeState {
  locations: FakeLocation[]
  itemStocks: FakeStock[]
}

// An in-memory store `$transaction` snapshots and restores. The fake's own
// `state` is always one. A test file that mocks `prisma` with MORE models than
// this fake covers (item, recipe, ...) registers its own store through
// `configureTransaction`, so one rollback covers every model the resolver
// touched rather than only the two this file owns.
//
// Every own enumerable property is deep-copied, so a store must hold plain
// data only — arrays, objects, numbers, strings, `Date`, `null`. A function or
// a class instance in a store makes `structuredClone` throw.
export type RollbackStore = Record<string, unknown>

type Where = Record<string, unknown>

// Every key each store models, and how. A key outside these specs, or a value
// shape its kind does not allow, THROWS. `checkWhere` runs ONCE per client
// call, before the store is searched — never inside the per-row matcher, which
// an empty store never calls. See `whereKeys.ts`.
const LOCATION_WHERE: WhereSpec = {
  id: 'in',
  householdId: 'equals',
  // The location tree (sub-locations plan PR S1): the children of a row, and
  // every row of one tree.
  parentId: 'nullableIn',
  topLocationId: 'in',
  // Every row of the tree that holds one location, in one read
  // (`subtreeOf`, bug doc 2026-12-28 item stocks tree round trips): the rows
  // whose top has, among its tree rows, that location.
  top: { nested: { treeLocations: { nested: { some: { nested: { id: 'equals' } } } } } },
}
const STOCK_WHERE: WhereSpec = {
  // A string, or `{ in: [...] }` since households H4 task E.2: `importCheck`
  // reads the stored location of many stock ids in one call.
  id: 'in',
  // A string, or `{ in: [...] }` since bulk edit (plan 2026-12-05, task
  // A.3): `bulkUpdateItems` reads and writes the rows of many items at one
  // location.
  itemId: 'in',
  // A string, or `{ in: [...] }`. The whole-account stock reads
  // (`itemStocksForItem`, `allItemStocks`, `ensureStockAtLocation`'s source
  // search) read the locations the caller holds a role on (households H3a,
  // task 3.8).
  locationId: 'in',
  // `householdId` since task 3.10: `clearAllData` deletes a household's
  // stock rows through their location.
  location: { nested: { householdId: 'equals' } },
  itemId_locationId: { nested: { itemId: 'equals', locationId: 'equals' } },
  // A guarded write (move stock M1): `update` where the unique key AND
  // `updatedAt` match, so a row changed since the screen read it matches no
  // row (Prisma 5+ accepts a non-unique filter beside the unique key).
  updatedAt: 'dateCompare',
}

function checkLocationWhere(where: Where | undefined): void {
  checkWhere('stockFake(location)', where, LOCATION_WHERE)
}

function checkStockWhere(where: Where | undefined): void {
  checkWhere('stockFake(itemStock)', where, STOCK_WHERE)
}

// Prisma's P2002. The message shape matters only so a surprised reader can see
// what blew up; tests match on the `code`.
export class UniqueConstraintError extends Error {
  code = 'P2002'
  constructor(itemId: string, locationId: string) {
    super(
      `Unique constraint failed on the fields: (\`itemId\`,\`locationId\`) — (${itemId}, ${locationId})`,
    )
  }
}

// Prisma's P2025: an `update` whose `where` matched no row. The message is
// the one this fake threw before it had a `code`.
export class RecordNotFoundError extends Error {
  code = 'P2025'
  constructor() {
    super('ItemStock not found')
  }
}

// A `Location` write that names a column the table does not have. Prisma
// refuses an unknown argument before it reaches the database. Since households
// H3a task 3.14 that is `userId` and `isDefault`, so a writer that still sends
// either one fails here instead of passing against a column that is gone.
export class UnknownLocationColumnError extends Error {
  constructor(column: string) {
    super(
      `stockFake(location): "${column}" is not a column of Location. ` +
        'Location has no userId and no isDefault since households H3a task 3.14.',
    )
  }
}

// The columns a `Location` write may name. Any other key throws.
// `dataUpdatedAt` since households H7b task M.2: `publishChange` writes it
// with `location.updateMany`.
const LOCATION_COLUMNS = new Set([
  'id',
  'name',
  // Descriptions and notes PR 1 (design D1): createLocation and
  // updateLocation write it.
  'description',
  'order',
  'householdId',
  'createdAt',
  'updatedAt',
  'dataUpdatedAt',
  // The location tree (sub-locations plan PR S1).
  'parentId',
  'topLocationId',
  'warnExpiring',
  'warnNotChecked',
  'notCheckedDays',
  'warnLowStock',
])

function checkLocationData(data: Record<string, unknown>): void {
  for (const key of Object.keys(data)) {
    if (!LOCATION_COLUMNS.has(key)) throw new UnknownLocationColumnError(key)
  }
}

// `Location.householdId` is NOT NULL. Prisma refuses a create with no value
// for a required field before it reaches the database; this fake refuses it
// here.
export class MissingHouseholdError extends Error {
  constructor() {
    super('stockFake(location): `householdId` is required (NOT NULL since households H3a task 3.14).')
  }
}

// P2002 from `Location.id`'s PRIMARY KEY. The import mutations write the
// payload's own id verbatim, so two payload rows with one id — or a payload id
// already held by ANOTHER user — reach `create` as a duplicate key. Without
// this the fake would accept the duplicate, and a test of a resolver that
// relies on its id check running first would pass against a resolver with no
// id check at all.
export class LocationIdConstraintError extends Error {
  code = 'P2002'
  constructor(id: string) {
    super(`Unique constraint failed on the fields: (\`id\`) — (${id})`)
  }
}

// P2002 from `ItemStock.id`'s PRIMARY KEY. `bulkCreateItemStocks` /
// `bulkUpsertItemStocks` write the payload's own id verbatim, so two payload
// rows with one id — or a payload id already held by ANOTHER account's row —
// reach `create` as a duplicate key. Without this the fake would accept the
// duplicate, and a test of a resolver that relies on its id check running
// first would pass against a resolver with no id check at all. The `Location`
// twin above was added by PR 4a task 5 for the same reason.
export class StockIdConstraintError extends Error {
  code = 'P2002'
  constructor(id: string) {
    super(`Unique constraint failed on the fields: (\`id\`) — (${id})`)
  }
}

// P2003: a foreign key failed. The two self foreign keys of `Location`
// (`parentId`, `topLocationId`, sub-locations plan PR S1) are `NO ACTION`:
// Postgres checks them at the END of each statement. So a `delete` of a parent
// that still has a child fails, but ONE `deleteMany` that removes the whole
// tree passes. A write that points to a row that does not exist fails too.
export class LocationForeignKeyError extends Error {
  code = 'P2003'
  constructor(detail: string) {
    super(`Foreign key constraint failed on Location: ${detail}`)
  }
}

// `Location.topLocationId` is NOT NULL (sub-locations plan PR S1). Prisma
// refuses a create with no value for it; the fake refuses it here, so a
// writer that skips `newLocationData` (lib/locationTree.ts) fails a test.
export class MissingTopLocationError extends Error {
  constructor() {
    super('stockFake(location): `topLocationId` is required (NOT NULL since the add_location_tree migration).')
  }
}

// P2025: `location.update` or `location.delete` matched no row. Real Prisma
// raises this, so a resolver cannot read "nothing happened" as success.
export class LocationNotFoundError extends Error {
  code = 'P2025'
  constructor(where: Where) {
    super(`No Location matches ${JSON.stringify(where)}`)
  }
}

// `orderBy` on `location.findMany`, as `location.resolver.ts` uses it (task
// 3.6). Only `order` and `id` are modelled, each `asc` or `desc`, as one object
// or a list of one-key objects. Any other shape THROWS: before task 3.6 this
// fake ignored `orderBy` altogether, so a resolver that sorted with it got the
// rows in store order and no test could see that.
type LocationOrderBy = Partial<Record<'order' | 'id', 'asc' | 'desc'>>

function sortLocations(
  rows: FakeLocation[],
  orderBy: LocationOrderBy | LocationOrderBy[] | undefined,
): FakeLocation[] {
  if (orderBy === undefined) return rows
  const keys = (Array.isArray(orderBy) ? orderBy : [orderBy]).map((entry) => {
    const pairs = Object.entries(entry)
    const [pair] = pairs
    if (
      pairs.length !== 1 ||
      !pair ||
      (pair[0] !== 'order' && pair[0] !== 'id') ||
      (pair[1] !== 'asc' && pair[1] !== 'desc')
    ) {
      throw new Error(
        `stockFake(location) does not model the orderBy ${JSON.stringify(entry)}. ` +
          'Only { order } and { id }, each asc or desc, are modelled.',
      )
    }
    return { key: pair[0] as 'order' | 'id', sign: pair[1] === 'asc' ? 1 : -1 }
  })
  return [...rows].sort((a, b) => {
    for (const { key, sign } of keys) {
      const left = key === 'order' ? (a.order ?? 0) : a.id
      const right = key === 'order' ? (b.order ?? 0) : b.id
      if (left < right) return -sign
      if (left > right) return sign
    }
    return 0
  })
}

function matchesLocation(row: FakeLocation, where: Where, rows: readonly FakeLocation[]): boolean {
  // `undefined ||` on every key, deliberately: this is Prisma's semantics, and
  // it is what makes dropping a key from a resolver's where clause visible.
  if (where.id !== undefined) {
    // A string, or `{ in: [...] }`. `checkWhere` refused every other shape.
    const ids = typeof where.id === 'string' ? [where.id] : (where.id as { in: string[] }).in
    if (!ids.includes(row.id)) return false
  }
  if (where.householdId !== undefined && row.householdId !== where.householdId) return false
  if (where.parentId !== undefined) {
    const parentId = row.parentId ?? null
    const filter = where.parentId
    if (filter === null || typeof filter === 'string') {
      if (parentId !== filter) return false
    } else if (parentId === null || !(filter as { in: string[] }).in.includes(parentId)) {
      return false
    }
  }
  if (where.topLocationId !== undefined) {
    const tops =
      typeof where.topLocationId === 'string'
        ? [where.topLocationId]
        : (where.topLocationId as { in: string[] }).in
    if (!tops.includes(topLocationIdOf(row))) return false
  }
  if (where.top !== undefined) {
    // `{ treeLocations: { some: { id } } }`: `checkWhere` refused every other shape.
    const id = (where.top as { treeLocations: { some: { id: string } } }).treeLocations.some.id
    const top = topLocationIdOf(row)
    if (!rows.some((other) => other.id === id && topLocationIdOf(other) === top)) return false
  }
  return true
}

/**
 * A location row as a read returns it: a copy, with the two tree columns
 * always there. A fixture row written before the tree has neither, and
 * Postgres would answer `parentId: null` and `topLocationId: id` for it (the
 * add_location_tree backfill), so the read fills them in the same way.
 */
function readLocation(row: FakeLocation): FakeLocation {
  return { ...copy(row), parentId: row.parentId ?? null, topLocationId: topLocationIdOf(row) }
}

/**
 * The two self foreign keys of `Location`, checked at the end of a statement
 * (`NO ACTION`, sub-locations plan PR S1). Every `parentId` and
 * `topLocationId` must name a row that still exists. A fixture row with no
 * `topLocationId` names itself.
 */
function checkLocationForeignKeys(rows: readonly FakeLocation[]): void {
  const ids = new Set(rows.map((row) => row.id))
  for (const row of rows) {
    const parentId = row.parentId ?? null
    if (parentId !== null && !ids.has(parentId)) {
      throw new LocationForeignKeyError(`"${row.id}".parentId names "${parentId}", which does not exist`)
    }
    const top = topLocationIdOf(row)
    if (!ids.has(top)) {
      throw new LocationForeignKeyError(`"${row.id}".topLocationId names "${top}", which does not exist`)
    }
  }
}

// `updatedAt`: a `Date` (equal to the ms, as a `timestamp(3)` column), or
// `{ lt }` / `{ lte }`.
function stockTimeMatches(value: Date, filter: unknown): boolean {
  if (filter instanceof Date) return value.getTime() === filter.getTime()
  const f = filter as { lt?: Date; lte?: Date }
  if (f.lt) return value.getTime() < f.lt.getTime()
  if (f.lte) return value.getTime() <= f.lte.getTime()
  return true
}

function matchesStock(row: FakeStock, where: Where, locations: FakeLocation[]): boolean {
  if (where.id !== undefined) {
    const ids = typeof where.id === 'string' ? [where.id] : (where.id as { in: string[] }).in
    if (!ids.includes(row.id)) return false
  }
  if (where.itemId !== undefined) {
    // A string, or `{ in: [...] }`. `checkStockWhere` refused every other shape.
    const ids =
      typeof where.itemId === 'string' ? [where.itemId] : (where.itemId as { in: string[] }).in
    if (!ids.includes(row.itemId)) return false
  }
  if (where.locationId !== undefined) {
    // A string, or `{ in: [...] }`. `checkStockWhere` refused every other shape.
    const ids =
      typeof where.locationId === 'string'
        ? [where.locationId]
        : (where.locationId as { in: string[] }).in
    if (!ids.includes(row.locationId)) return false
  }
  // `location: { householdId }` — the relation filter `clearAllData` uses
  // (task 3.10), because ItemStock has no scope column of its own (root
  // CLAUDE.md, Authorization). Resolved by following `ItemStock.locationId` to
  // its Location row and reading that row's `householdId`, the same way
  // `cartItemFake.ts` resolves `cart: { locationId }`. It was
  // `location: { userId }` until households H3a; that column is gone.
  //
  // Without this the fake would IGNORE a key it does not know, and every test
  // of such a resolver would pass against a resolver with no scope at all.
  // That is the exact failure root CLAUDE.md records for the cartItem fake in
  // PR 3c.
  if (where.updatedAt !== undefined && !stockTimeMatches(row.updatedAt, where.updatedAt)) return false
  const location = where.location as { householdId?: string } | undefined
  if (location?.householdId !== undefined) {
    const parent = locations.find((l) => l.id === row.locationId)
    if (!parent || parent.householdId !== location.householdId) return false
  }
  const compound = where.itemId_locationId as
    | { itemId: string; locationId: string }
    | undefined
  if (
    compound &&
    (row.itemId !== compound.itemId || row.locationId !== compound.locationId)
  ) {
    return false
  }
  return true
}

/** One `orderBy` clause on `ItemStock`: the two id columns the resolvers sort by. */
type StockOrderBy = Partial<Record<'locationId' | 'itemId', 'asc' | 'desc'>>

/**
 * `itemStock.findMany`'s `orderBy`. One clause or an array of them, applied in
 * order as a tie-break chain, as Prisma does. With no `orderBy` the rows come
 * back in store order, and Postgres gives no order guarantee then, so a
 * resolver that drops its `orderBy` gets an order that only looks right when
 * the fixture was written sorted. A key other than `locationId` or `itemId`
 * throws rather than sorting by nothing.
 */
function sortStocks(rows: FakeStock[], orderBy?: StockOrderBy | StockOrderBy[]): FakeStock[] {
  if (orderBy === undefined) return rows
  const keys = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((clause) =>
    Object.entries(clause).map(([field, dir]) => {
      if (field !== 'locationId' && field !== 'itemId') {
        throw new Error(`stockFake(itemStock) does not model orderBy '${field}'`)
      }
      return { field, sign: dir === 'desc' ? -1 : 1 }
    }),
  )
  return [...rows].sort((a, b) => {
    for (const { field, sign } of keys) {
      const left = a[field as 'locationId' | 'itemId']
      const right = b[field as 'locationId' | 'itemId']
      if (left < right) return -sign
      if (left > right) return sign
    }
    return 0
  })
}

type NumberWrite = number | { increment: number }

// A deep copy of a stored row, so the caller never holds the stored object.
function copy<T>(row: T): T {
  return structuredClone(row)
}

// `ItemStock.isActive` is `NOT NULL`. Prisma refuses `null` for it, in a
// `create` and in an `update`. `undefined` means "not mentioned".
function checkIsActive(data: Record<string, unknown>): void {
  if (data.isActive === null) {
    throw new Error('ItemStock.isActive is NOT NULL: null is refused')
  }
}

// `ItemStock.lastCheckedAt` is a `DateTime?`. The fake stores only a real
// `Date` or `null`. A string is refused: a resolver that spread a raw ISO
// string from its input into Prisma `data` must fail here, not pass with a
// string in the store (task 1b.6, the import's `...quantities` trap).
// `undefined` means "not mentioned".
function checkLastCheckedAt(data: Record<string, unknown>): void {
  const value = data.lastCheckedAt
  if (value === undefined || value === null || value instanceof Date) return
  throw new Error(
    `ItemStock.lastCheckedAt must be a Date or null; got ${typeof value} ${JSON.stringify(value)}`,
  )
}

function applyNumber(current: number, next: NumberWrite | undefined): number {
  if (next === undefined) return current
  return typeof next === 'number' ? next : current + next.increment
}

export function makeStock(
  over: Partial<FakeStock> & Pick<FakeStock, 'id' | 'itemId' | 'locationId'>,
): FakeStock {
  return {
    targetQuantity: 0,
    refillThreshold: 0,
    packedQuantity: 0,
    unpackedQuantity: 0,
    dueDate: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...over,
  }
}

/**
 * The interactive (callback) form of `prisma.$transaction`, WITH rollback.
 *
 * Runs the callback, keeps every write if it returns, and restores the state
 * each store held when the transaction opened if it throws. That is what
 * Postgres does, and — the reason this exists — it is what a resolver
 * rewritten as a sequence of plain `prisma.X` calls would NOT do. So a test
 * that writes, throws, and asserts nothing changed can only pass when the
 * resolver really opened a transaction.
 *
 * ONLY the callback form is modelled. The array form,
 * `prisma.$transaction([p1, p2])`, throws here on purpose: by the time
 * `$transaction` is called, JavaScript has already evaluated the array, so a
 * fake's writes have ALREADY landed. A snapshot taken at that moment is the
 * state AFTER those writes, and restoring it would report a rollback that
 * did not happen — worse than not modelling the form at all.
 * `import.resolver.test.ts` and `lib/e2eCleanup.test.ts` record the same
 * evaluation-order fact for their own mocks. Code that still uses the array
 * form (`lib/e2eCleanup.ts` among it) is not tested through this fake.
 * (`purge.resolver.ts` used it too, until households H3a task 3.10 removed
 * that file, and `clearAllData` moved to the callback form in the same task.)
 *
 * The snapshot is a DEEP copy (`structuredClone`). A shallow copy would
 * restore each array but share the row objects inside it, so
 * `row.packedQuantity = 8` inside a failed transaction would survive the
 * rollback and the fake would report an atomicity it never had.
 *
 * After a rollback, read rows back out of the store. The restored rows are
 * fresh copies, so a row reference captured BEFORE the transaction still holds
 * the rolled-back values.
 *
 * Exported on its own so a test file with its OWN hand-written prisma mock —
 * `itemStock.resolver.test.ts` is one — gets the same rollback without a
 * second copy of it. A second copy could silently do nothing, and then every
 * atomicity test resting on it would report as covered.
 *
 * @param stores every in-memory store the callback may write into
 * @param txClient what the callback receives as `tx`
 */
export async function runInTransaction(
  stores: RollbackStore[],
  txClient: unknown,
  arg: unknown,
): Promise<unknown> {
  if (typeof arg !== 'function') {
    throw new Error(
      'stockFake models only the interactive callback form of $transaction. ' +
        'The array form cannot be rolled back here: the promises in the array ' +
        'have already run by the time $transaction is called, so a snapshot ' +
        'taken now would report a rollback that did not happen.',
    )
  }
  const before = stores.map((store) => structuredClone(store))
  try {
    return await (arg as (tx: unknown) => Promise<unknown>)(txClient)
  } catch (err) {
    stores.forEach((store, index) => {
      // Delete first, then reassign: a key ADDED during the transaction has
      // no entry in the snapshot, so a plain `Object.assign` would leave it
      // behind.
      for (const key of Object.keys(store)) delete store[key]
      Object.assign(store, before[index])
    })
    throw err
  }
}

export function createStockFake() {
  const state: StockFakeState = { locations: [], itemStocks: [] }
  let seq = 0

  // What `$transaction` hands the callback as `tx`, and which stores it rolls
  // back. Both are set by `configureTransaction`; the defaults are this fake's
  // own client and its own `state`.
  let txClient: unknown = null
  const extraStores: RollbackStore[] = []

  function applyUpdate(row: FakeStock, data: Record<string, unknown>): FakeStock {
    row.packedQuantity = applyNumber(row.packedQuantity, data.packedQuantity as NumberWrite)
    row.unpackedQuantity = applyNumber(
      row.unpackedQuantity,
      data.unpackedQuantity as NumberWrite,
    )
    row.targetQuantity = applyNumber(row.targetQuantity, data.targetQuantity as NumberWrite)
    row.refillThreshold = applyNumber(
      row.refillThreshold,
      data.refillThreshold as NumberWrite,
    )
    if ('dueDate' in data) row.dueDate = (data.dueDate as Date | null) ?? null
    checkIsActive(data)
    if (data.isActive !== undefined) row.isActive = data.isActive as boolean
    checkLastCheckedAt(data)
    if (data.lastCheckedAt !== undefined) row.lastCheckedAt = data.lastCheckedAt as Date | null
    // `'key' in data` per field, not `data.key !== undefined`: the difference
    // between "the writer did not mention this column" and "the writer set it"
    // is the whole question for `itemId` and `locationId`. A resolver that
    // carried either into an upsert's `update` payload would MOVE an existing
    // row to a different item or a different location — the `ItemStock`
    // equivalent of the row steal task 5 found, since this model has no
    // `userId` column to reassign. A fake that silently dropped the key would
    // hide it.
    if ('itemId' in data) row.itemId = data.itemId as string
    if ('locationId' in data) row.locationId = data.locationId as string
    if ('createdAt' in data) row.createdAt = data.createdAt as Date
    // An explicit `updatedAt` wins; otherwise the fake stamps now, the way
    // Prisma's `@updatedAt` does for a writer that names no value.
    row.updatedAt = 'updatedAt' in data ? (data.updatedAt as Date) : new Date()
    return row
  }

  // `data.id` is HONOURED when present and generated only when absent, and
  // `data.createdAt` / `data.updatedAt` likewise. `addItemToLocation` and
  // `writeStock` (lib/itemStockWrite.ts, which `upsertItemStock`, `checkout`,
  // `consumeRecipes` and `applyUnitSwitch` all write through) send none of the
  // three and still get one each; `bulkCreateItemStocks` sends the payload's own id and timestamps
  // and must get those exact values back, which is what its "ids and
  // timestamps are preserved" assertions read. Before PR 4a task 6 this
  // function threw all three away — the same hole task 3 found in
  // `inventoryLogFake` and task 5 in `location.create`.
  function insert(data: Record<string, unknown>): FakeStock {
    const itemId = data.itemId as string
    const locationId = data.locationId as string
    const id = (data.id as string | undefined) ?? `stock-${++seq}`
    if (state.itemStocks.some((s) => s.id === id)) {
      throw new StockIdConstraintError(id)
    }
    if (state.itemStocks.some((s) => s.itemId === itemId && s.locationId === locationId)) {
      throw new UniqueConstraintError(itemId, locationId)
    }
    checkIsActive(data)
    checkLastCheckedAt(data)
    const now = new Date()
    const row = makeStock({
      id,
      itemId,
      locationId,
      // No default here: see `FakeStock.isActive`.
      ...(data.isActive !== undefined ? { isActive: data.isActive as boolean } : {}),
      // No default either: see `FakeStock.lastCheckedAt`.
      ...(data.lastCheckedAt !== undefined
        ? { lastCheckedAt: data.lastCheckedAt as Date | null }
        : {}),
      targetQuantity: (data.targetQuantity as number) ?? 0,
      refillThreshold: (data.refillThreshold as number) ?? 0,
      packedQuantity: (data.packedQuantity as number) ?? 0,
      unpackedQuantity: (data.unpackedQuantity as number) ?? 0,
      dueDate: (data.dueDate as Date | null) ?? null,
      createdAt: (data.createdAt as Date | undefined) ?? now,
      updatedAt: (data.updatedAt as Date | undefined) ?? now,
    })
    state.itemStocks.push(row)
    return row
  }

  // What Postgres would do on `create`:
  //   - the PRIMARY KEY on `id`, because the import mutations write the
  //     payload's own id verbatim rather than letting the database make one
  //   - `householdId` is NOT NULL
  //   - a column the table does not have (`userId`, `isDefault`) is refused
  //
  // `data.id` is HONOURED when present and generated only when absent.
  // First sign-in (lib/household.ts) and `createLocation` send no id and still get one;
  // `bulkCreateLocations` sends the payload's id and must get that exact id
  // back, which is the single thing its "ids are preserved verbatim" test
  // asserts. `inventoryLogFake` threw `data.id` away before PR 4a task 3 and
  // made the same assertion impossible to write.
  function insertLocation(data: Record<string, unknown>): FakeLocation {
    checkLocationData(data)
    const householdId = data.householdId
    if (typeof householdId !== 'string') throw new MissingHouseholdError()
    const id = (data.id as string | undefined) ?? `loc-${++seq}`
    if (state.locations.some((l) => l.id === id)) {
      throw new LocationIdConstraintError(id)
    }
    if (typeof data.topLocationId !== 'string') throw new MissingTopLocationError()
    const now = new Date()
    const row: FakeLocation = {
      id,
      householdId,
      parentId: (data.parentId as string | null | undefined) ?? null,
      topLocationId: data.topLocationId,
      // The column defaults, as Postgres applies them.
      warnExpiring: (data.warnExpiring as boolean | undefined) ?? false,
      warnNotChecked: (data.warnNotChecked as boolean | undefined) ?? false,
      notCheckedDays: (data.notCheckedDays as number | undefined) ?? 180,
      warnLowStock: (data.warnLowStock as boolean | undefined) ?? false,
      name: data.name as string,
      order: data.order as number,
      createdAt: (data.createdAt as Date | undefined) ?? now,
      updatedAt: (data.updatedAt as Date | undefined) ?? now,
      dataUpdatedAt: (data.dataUpdatedAt as Date | null | undefined) ?? null,
      description: (data.description as string | null | undefined) ?? null,
    }
    checkLocationForeignKeys([...state.locations, row])
    state.locations.push(row)
    return row
  }

  // `'key' in data` per field, not `data.key !== undefined`: the difference
  // between "the writer did not mention this column" and "the writer set it"
  // is the whole question for `householdId`, and a key the writer omitted
  // must leave the stored value alone.
  function applyLocationUpdate(
    row: FakeLocation,
    data: Record<string, unknown>,
  ): FakeLocation {
    checkLocationData(data)
    if ('name' in data) row.name = data.name as string
    if ('order' in data) row.order = data.order as number
    if ('householdId' in data) {
      if (typeof data.householdId !== 'string') throw new MissingHouseholdError()
      row.householdId = data.householdId
    }
    if ('createdAt' in data) row.createdAt = data.createdAt as Date
    if ('updatedAt' in data) row.updatedAt = data.updatedAt as Date
    if ('dataUpdatedAt' in data) row.dataUpdatedAt = data.dataUpdatedAt as Date | null
    if ('description' in data) row.description = data.description as string | null
    if ('parentId' in data) row.parentId = data.parentId as string | null
    if ('topLocationId' in data) {
      if (typeof data.topLocationId !== 'string') throw new MissingTopLocationError()
      row.topLocationId = data.topLocationId
    }
    for (const key of ['warnExpiring', 'warnNotChecked', 'warnLowStock'] as const) {
      if (key in data) row[key] = data[key] as boolean
    }
    if ('notCheckedDays' in data) row.notCheckedDays = data.notCheckedDays as number
    return row
  }

  const client = {
    // Hoisted function declaration — defined below, next to the stores it
    // snapshots.
    $transaction,
    location: {
      findFirst: async ({ where = {} }: { where?: Where } = {}) => {
        checkLocationWhere(where)
        const row = state.locations.find((l) => matchesLocation(l, where, state.locations))
        return row ? readLocation(row) : null
      },
      // Prisma's `findUnique` takes a WhereUniqueInput, which since Prisma 5
      // may carry extra non-unique filters alongside the unique key — so
      // `{ id, householdId }` is a legal argument and MUST be applied, not
      // reduced to `{ id }`. Same `matchesLocation` as `findFirst` for exactly
      // that reason: a fake that answered on `id` alone would keep a scoped
      // lookup green after the resolver dropped its `householdId`.
      findUnique: async ({ where }: { where: Where }) => {
        checkLocationWhere(where)
        const row = state.locations.find((l) => matchesLocation(l, where, state.locations))
        return row ? readLocation(row) : null
      },
      findMany: async ({
        where = {},
        orderBy,
      }: { where?: Where; orderBy?: LocationOrderBy | LocationOrderBy[]; select?: unknown } = {}) => {
        checkLocationWhere(where)
        return sortLocations(
          state.locations.filter((l) => matchesLocation(l, where, state.locations)),
          orderBy,
        ).map(readLocation)
      },
      count: async ({ where = {} }: { where?: Where } = {}) => {
        checkLocationWhere(where)
        return state.locations.filter((l) => matchesLocation(l, where, state.locations)).length
      },
      create: async ({ data }: { data: Record<string, unknown> }) =>
        copy(insertLocation(data)),
      // One row, found by its `where`. P2025 when none matches, as in Prisma.
      // `updatedAt` moves unless the writer names it (`@updatedAt`).
      update: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
        checkLocationWhere(where)
        const row = state.locations.find((l) => matchesLocation(l, where, state.locations))
        if (!row) throw new LocationNotFoundError(where)
        applyLocationUpdate(row, data)
        if (!('updatedAt' in data)) row.updatedAt = new Date()
        checkLocationForeignKeys(state.locations)
        return copy(row)
      },
      // Every matching row (households H7b task M.2: `publishChange` sets
      // `dataUpdatedAt` this way). Matching nothing is not an error: the
      // count is 0, as in Prisma. `updatedAt` moves unless the writer names
      // it, because Prisma's `updateMany` also sets an `@updatedAt` column.
      updateMany: async ({ where = {}, data }: { where?: Where; data: Record<string, unknown> }) => {
        checkLocationWhere(where)
        checkLocationData(data)
        const rows = state.locations.filter((l) => matchesLocation(l, where, state.locations))
        for (const row of rows) {
          applyLocationUpdate(row, data)
          if (!('updatedAt' in data)) row.updatedAt = new Date()
        }
        checkLocationForeignKeys(state.locations)
        return { count: rows.length }
      },
      // One row, and its stock rows with it: `ItemStock.locationId` is
      // `onDelete: Cascade`. The `LocationMember` cascade is in
      // `householdWorld.ts`, where that store lives. `Cart` and `InventoryLog`
      // also cascade in Postgres; this fake does not hold them.
      delete: async ({ where }: { where: Where }) => {
        checkLocationWhere(where)
        const index = state.locations.findIndex((l) => matchesLocation(l, where, state.locations))
        if (index === -1) throw new LocationNotFoundError(where)
        const target = state.locations[index]
        if (!target) throw new LocationNotFoundError(where)
        // The self foreign keys, before anything is removed: a child or a
        // tree row that still names this row makes the delete fail (P2003).
        checkLocationForeignKeys(state.locations.filter((l) => l !== target))
        const [row] = state.locations.splice(index, 1)
        if (!row) throw new LocationNotFoundError(where)
        state.itemStocks = state.itemStocks.filter((s) => s.locationId !== row.id)
        return copy(row)
      },
      // Every matching row, and their stock rows with them (the same cascade
      // as `delete`). `clearAllData` deletes a household's locations this way
      // (households H3a, task 3.10). The `LocationMember` cascade is in
      // `householdWorld.ts`, as for `delete`. Matching nothing is not an
      // error: the count is 0, as in Prisma.
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkLocationWhere(where)
        const gone = state.locations.filter((l) => matchesLocation(l, where, state.locations)).map((l) => l.id)
        // NO ACTION: checked once, on what is left after the whole statement.
        checkLocationForeignKeys(state.locations.filter((l) => !gone.includes(l.id)))
        state.locations = state.locations.filter((l) => !gone.includes(l.id))
        state.itemStocks = state.itemStocks.filter((s) => !gone.includes(s.locationId))
        return { count: gone.length }
      },
      // `create` and `update` are kept APART, and `update` is applied key by
      // key. The import upserts deliberately pass a NARROWER `update` than
      // their `create` — no `householdId` — so a fake that reused `create` for
      // both, or ignored `update` altogether, would hide a row moved to
      // another household. That second failure
      // is exactly what `shoppingFake.cart.upsert` did until PR 4a task 4.
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: Where
        update: Record<string, unknown>
        create: Record<string, unknown>
      }) => {
        checkLocationWhere(where)
        const row = state.locations.find((l) => matchesLocation(l, where, state.locations))
        return copy(row ? applyLocationUpdate(row, update) : insertLocation(create))
      },
    },
    itemStock: {
      findUnique: async ({ where }: { where: Where }) => {
        checkStockWhere(where)
        const row = state.itemStocks.find((s) => matchesStock(s, where, state.locations))
        return row ? copy(row) : null
      },
      findFirst: async ({ where = {} }: { where?: Where } = {}) => {
        checkStockWhere(where)
        const row = state.itemStocks.find((s) => matchesStock(s, where, state.locations))
        return row ? copy(row) : null
      },
      findMany: async ({
        where = {},
        orderBy,
      }: { where?: Where; orderBy?: StockOrderBy | StockOrderBy[] } = {}) => {
        checkStockWhere(where)
        return sortStocks(
          state.itemStocks.filter((s) => matchesStock(s, where, state.locations)),
          orderBy,
        ).map(copy)
      },
      create: async ({ data }: { data: Record<string, unknown> }) => copy(insert(data)),
      // `setLocationItems` (location Items tab plan PR L1). Like Postgres:
      // a row whose (itemId, locationId) pair is taken throws P2002, unless
      // `skipDuplicates`, which skips it and leaves it out of `count`.
      createMany: async ({
        data,
        skipDuplicates,
      }: { data: Record<string, unknown>[]; skipDuplicates?: boolean }) => {
        let count = 0
        for (const row of data) {
          const taken = state.itemStocks.some(
            (s) => s.itemId === row.itemId && s.locationId === row.locationId,
          )
          if (taken && skipDuplicates) continue
          insert(row)
          count++
        }
        return { count }
      },
      update: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
        checkStockWhere(where)
        const row = state.itemStocks.find((s) => matchesStock(s, where, state.locations))
        // Prisma's P2025, with its `code`: a guarded `update` (move stock
        // M1) that matched no row tells a lost race this way.
        if (!row) throw new RecordNotFoundError()
        return copy(applyUpdate(row, data))
      },
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: Where
        update: Record<string, unknown>
        create: Record<string, unknown>
      }) => {
        checkStockWhere(where)
        const row = state.itemStocks.find((s) => matchesStock(s, where, state.locations))
        return copy(row ? applyUpdate(row, update) : insert(create))
      },
      // `delete` throws when no row matches, the way Prisma raises P2025.
      // `bulkUpsertItemStocks` drops a STALE row holding the payload's
      // (itemId, locationId) pair under a different id, so it must be able to
      // tell "I removed one" from "there was nothing there".
      delete: async ({ where }: { where: Where }) => {
        checkStockWhere(where)
        const index = state.itemStocks.findIndex((s) =>
          matchesStock(s, where, state.locations),
        )
        if (index === -1) throw new Error('ItemStock not found')
        const [row] = state.itemStocks.splice(index, 1)
        return row ? copy(row) : row
      },
      // Every matching row (bulk edit, plan 2026-12-05 task A.3:
      // `bulkUpdateItems` writes the "At {location}" fields of many items at
      // one location in ONE call). Matching nothing is a count of 0, as in
      // Prisma. `updatedAt` moves on each changed row (`applyUpdate`), as
      // Prisma's `@updatedAt` does.
      //
      // It REFUSES `id`, `itemId` and `locationId` in `data`. Moving many
      // rows onto one (item, location) pair would break the unique key, and
      // no bulk write means to move a row. `applyUpdate` would apply them
      // silently, so a resolver that sent one would pass here and fail, or do
      // harm, in Postgres.
      updateMany: async ({ where = {}, data }: { where?: Where; data: Record<string, unknown> }) => {
        checkStockWhere(where)
        for (const key of ['id', 'itemId', 'locationId']) {
          if (key in data) {
            throw new Error(
              `stockFake(itemStock) updateMany does not model a write to '${key}': ` +
                'it would move rows, and many rows on one (itemId, locationId) pair break the unique key.',
            )
          }
        }
        // `applyUpdate` checks `isActive` per row; check it once here too, so
        // a bad value is refused even when no row matches. The same for
        // `lastCheckedAt`.
        checkIsActive(data)
        checkLastCheckedAt(data)
        const rows = state.itemStocks.filter((s) => matchesStock(s, where, state.locations))
        for (const row of rows) applyUpdate(row, data)
        return { count: rows.length }
      },
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkStockWhere(where)
        const before = state.itemStocks.length
        state.itemStocks = state.itemStocks.filter((s) => !matchesStock(s, where, state.locations))
        return { count: before - state.itemStocks.length }
      },
    },
  }

  /**
   * Point `$transaction` at a wider mocked prisma, and at the stores that
   * client writes into.
   *
   * A test file that needs models this fake does not own (`item`, `recipe`,
   * ...) builds one merged client — `{ ...stockFake.client, item: ..., recipe:
   * ... }` — and registers it here. Without that, the callback would receive
   * only this fake's two models and every `tx.item.*` call would throw
   * `Cannot read properties of undefined`.
   *
   * `stores` are the extra in-memory stores that merged client writes into.
   * They are snapshotted and restored alongside this fake's own `state`, so
   * one rollback covers every model the resolver touched.
   *
   * Call it once, inside the same `vi.hoisted()` block that builds the merged
   * client.
   */
  function configureTransaction(options: {
    txClient?: unknown
    stores?: RollbackStore[]
  }) {
    if (options.txClient !== undefined) txClient = options.txClient
    if (options.stores) extraStores.push(...options.stores)
  }

  async function $transaction(arg: unknown): Promise<unknown> {
    return runInTransaction(
      [state as unknown as RollbackStore, ...extraStores],
      txClient ?? client,
      arg,
    )
  }

  function reset(locations: FakeLocation[] = [], itemStocks: FakeStock[] = []) {
    state.locations = locations
    state.itemStocks = itemStocks
    seq = 0
  }

  return { state, client, reset, configureTransaction }
}

export type StockFake = ReturnType<typeof createStockFake>
