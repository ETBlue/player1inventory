// A stateful Prisma double for `LocationNote` (notes plan PR 2, task 2.3;
// design docs/global/notes/2026-12-07-notes-design.md, section 5.2): one
// short message per location × target.
//
// A file of its own, not a key in `shoppingFake`: the note store must roll
// back with the household world's stores and follow the location and
// household deletes modelled in `householdWorld.ts`, like
// `locationPreferenceFake`. `shoppingFake` is a separate client that the
// world does not know.
//
// It follows the same rules as the other fakes (root CLAUDE.md, "Write test
// doubles to model the constraint, not the happy path"). Every rule is
// pinned in `locationNoteFake.test.ts`.
//
// ── WHAT IT MODELS ──
//
//   - The UNIQUE key `(locationId, targetKey)`. A second row with the same
//     pair raises P2002 (`LocationNote_locationId_targetKey_key`).
//     `findUnique` finds a row by the compound key `locationId_targetKey`
//     only.
//   - The foreign key from `locationId` to `Location`, as P2003, when the
//     `locations` option is given. The world passes the CURRENT location rows.
//   - NOT NULL columns with no default: `locationId`, `targetKey`, `text`,
//     `updatedAt`. A create without one throws. `updatedAt` has no
//     `@updatedAt`: the writer sets it, so the fake does not either.
//   - `where` is checked ONCE per call (`checkWhere`, `whereKeys.ts`). Keys:
//     `id`, `locationId`, `targetKey`, `vendorId`, `shelfId`, `recipeId`,
//     `updatedAt` (a `Date`, compared by time; or `{ lt | lte: Date }`), and
//     the relation filter `location: { householdId }`, resolved through the
//     `locations` option. Any other key throws, also on an empty store.
//   - `updateMany` is applied key by key (`undefined` leaves a column alone)
//     and refuses a change of `locationId` or `targetKey`.
//   - Rows are returned as COPIES. `select` is applied on the columns.
//   - `forgetLocations(ids)`: the ON DELETE CASCADE from `Location`
//     (`householdWorld.ts` calls it). `forgetTargets(column, ids)`: the
//     cascade from `Vendor`, `Shelf` or `Recipe`. Those rows live in
//     `ownedRowFake`, which does not know this store, so a test that deletes
//     a vendor calls it, the way Postgres would.
//
// ── WHAT IT DOES NOT MODEL ──
//
//   - `upsert`, `update`, `delete`, `createMany`, `count`, `orderBy`,
//     `include`. `setLocationNote` writes with `create` (P2002 in a race) and
//     a conditional `updateMany` / `deleteMany` on `updatedAt`, so a race
//     loses with `NOTE_CHANGED` instead of overwriting (see the resolver).
//   - The foreign keys of `vendorId`, `shelfId`, `recipeId` (only the
//     cascade, through `forgetTargets`). Real SQL proves them:
//     `assertLocationNotes` in `scripts/verify-migration.ts`.
//   - `$transaction`. Pass `state` to `runInTransaction` (`stockFake.ts`).
//     The world does that. `state` holds plain data and `Date`s only.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface LocationNoteRow {
  id: string
  locationId: string
  targetKey: string
  vendorId: string | null
  shelfId: string | null
  recipeId: string | null
  text: string
  updatedAt: Date
  updatedById: string | null
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>

const COLUMNS = [
  'id',
  'locationId',
  'targetKey',
  'vendorId',
  'shelfId',
  'recipeId',
  'text',
  'updatedAt',
  'updatedById',
] as const
const KEY_COLUMNS = ['locationId', 'targetKey'] as const

const WHERE_SPEC: WhereSpec = {
  id: 'in',
  locationId: 'in',
  targetKey: 'in',
  vendorId: 'nullableIn',
  shelfId: 'nullableIn',
  recipeId: 'nullableIn',
  updatedAt: 'dateCompare',
  location: { nested: { householdId: 'equals' } },
}
const COMPOUND_SPEC: WhereSpec = {
  locationId_targetKey: { nested: { locationId: 'equals', targetKey: 'equals' } },
}

/** P2002: a second note with the same `(locationId, targetKey)`. */
export class LocationNoteUniqueError extends Error {
  code = 'P2002'
  constructor(locationId: string, targetKey: string) {
    super(
      `Unique constraint failed: LocationNote_locationId_targetKey_key — LocationNote (${locationId}, ${targetKey})`,
    )
  }
}

/** P2003: the location the row names does not exist. */
export class LocationNoteForeignKeyError extends Error {
  code = 'P2003'
  constructor(locationId: string) {
    super(`Foreign key constraint failed on the field: \`locationId\` — LocationNote (${locationId})`)
  }
}

/** Raised for an option, a data shape or a call shape the fake does not model. */
export class LocationNoteUnsupportedError extends Error {
  constructor(detail: string) {
    super(`locationNoteFake does not model ${detail}. Add it to locationNoteFake.ts on purpose, with a test.`)
  }
}

export interface LocationNoteFakeOptions {
  /**
   * The location rows, read on every write (the foreign key of `locationId`)
   * and by the `location: { householdId }` filter. Pass a function so the
   * fake sees the CURRENT rows. Without it, the foreign key is not checked
   * and the relation filter throws.
   */
  locations?: () => readonly { id: string; householdId?: string | null }[]
}

function copy<T>(row: T): T {
  return structuredClone(row)
}

function refuseUnknownOptions(method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw new LocationNoteUnsupportedError(`the option '${key}' on ${method}`)
  }
}

function checkData(method: string, data: Data) {
  for (const [key, value] of Object.entries(data)) {
    if (!(COLUMNS as readonly string[]).includes(key)) {
      throw new LocationNoteUnsupportedError(`the column '${key}' in ${method} (it is not a column)`)
    }
    if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      throw new LocationNoteUnsupportedError(`the update operator ${JSON.stringify(value)} on '${key}' in ${method}`)
    }
  }
}

function matchesScalar(value: unknown, filter: unknown): boolean {
  if (filter instanceof Date) return value instanceof Date && value.getTime() === filter.getTime()
  if (typeof filter === 'object' && filter !== null) {
    const f = filter as { in?: unknown[]; lt?: Date; lte?: Date }
    if (f.in) return f.in.includes(value)
    if (!(value instanceof Date)) return false
    if (f.lt) return value.getTime() < f.lt.getTime()
    if (f.lte) return value.getTime() <= f.lte.getTime()
    return false
  }
  return value === filter
}

function applySelect(row: LocationNoteRow, select: Record<string, unknown> | undefined): LocationNoteRow {
  if (select === undefined) return copy(row)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(select)) {
    if (!(COLUMNS as readonly string[]).includes(key)) {
      throw new LocationNoteUnsupportedError(`select.${key} (it is not a column)`)
    }
    if (value === true) out[key] = copy((row as unknown as Record<string, unknown>)[key])
  }
  return out as unknown as LocationNoteRow
}

function compoundKey(method: string, where: Where | undefined): { locationId: string; targetKey: string } {
  const keys = where ? Object.keys(where).filter((k) => where[k] !== undefined) : []
  if (keys.length !== 1 || keys[0] !== 'locationId_targetKey') {
    throw new LocationNoteUnsupportedError(
      `${method} without exactly the compound key locationId_targetKey (got: ${keys.join(', ') || 'none'})`,
    )
  }
  checkWhere('locationNoteFake', where, COMPOUND_SPEC)
  const pair = (where as { locationId_targetKey: { locationId?: unknown; targetKey?: unknown } })
    .locationId_targetKey
  if (typeof pair.locationId !== 'string' || typeof pair.targetKey !== 'string') {
    throw new LocationNoteUnsupportedError(`${method} with a compound key that does not name both fields`)
  }
  return { locationId: pair.locationId, targetKey: pair.targetKey }
}

let nextId = 1

export function createLocationNoteFake(options: LocationNoteFakeOptions = {}) {
  const state: { rows: LocationNoteRow[] } = { rows: [] }

  function matches(row: LocationNoteRow, where: Where | undefined): boolean {
    if (where === undefined) return true
    for (const [key, filter] of Object.entries(where)) {
      if (filter === undefined) continue
      if (key === 'location') {
        const { householdId } = filter as { householdId?: string }
        if (householdId === undefined) continue
        if (!options.locations) {
          throw new LocationNoteUnsupportedError('location: { householdId } without the locations option')
        }
        const location = options.locations().find((l) => l.id === row.locationId)
        if (location?.householdId !== householdId) return false
        continue
      }
      if (!matchesScalar((row as unknown as Where)[key], filter)) return false
    }
    return true
  }

  function select(where: Where | undefined): LocationNoteRow[] {
    checkWhere('locationNoteFake', where, WHERE_SPEC)
    return state.rows.filter((row) => matches(row, where))
  }

  const client = {
    findUnique: async (args: { where: Where; select?: Record<string, unknown> }) => {
      refuseUnknownOptions('findUnique', args, ['where', 'select'])
      const key = compoundKey('findUnique', args.where)
      const row = state.rows.find((r) => r.locationId === key.locationId && r.targetKey === key.targetKey)
      return row ? applySelect(row, args.select) : null
    },

    findMany: async (args: { where?: Where; select?: Record<string, unknown> } = {}) => {
      refuseUnknownOptions('findMany', args, ['where', 'select'])
      return select(args.where).map((row) => applySelect(row, args.select))
    },

    create: async (args: { data: Data; select?: Record<string, unknown> }) => {
      refuseUnknownOptions('create', args, ['data', 'select'])
      const data = args.data
      checkData('create', data)
      for (const column of ['locationId', 'targetKey', 'text'] as const) {
        if (typeof data[column] !== 'string') {
          throw new Error(`locationNoteFake: a create gave no ${column}. The column is NOT NULL.`)
        }
      }
      if (!(data.updatedAt instanceof Date)) {
        throw new Error('locationNoteFake: a create gave no updatedAt. The column is NOT NULL, with no default.')
      }
      const locationId = data.locationId as string
      const targetKey = data.targetKey as string
      if (options.locations && !options.locations().some((l) => l.id === locationId)) {
        throw new LocationNoteForeignKeyError(locationId)
      }
      if (state.rows.some((r) => r.locationId === locationId && r.targetKey === targetKey)) {
        throw new LocationNoteUniqueError(locationId, targetKey)
      }
      const row: LocationNoteRow = {
        id: (data.id as string | undefined) ?? `note_${nextId++}`,
        locationId,
        targetKey,
        vendorId: (data.vendorId as string | null | undefined) ?? null,
        shelfId: (data.shelfId as string | null | undefined) ?? null,
        recipeId: (data.recipeId as string | null | undefined) ?? null,
        text: data.text as string,
        updatedAt: new Date(data.updatedAt),
        updatedById: (data.updatedById as string | null | undefined) ?? null,
      }
      state.rows.push(row)
      return applySelect(row, args.select)
    },

    updateMany: async (args: { where?: Where; data: Data }) => {
      refuseUnknownOptions('updateMany', args, ['where', 'data'])
      checkData('updateMany', args.data)
      for (const column of KEY_COLUMNS) {
        if (args.data[column] !== undefined) {
          throw new LocationNoteUnsupportedError(`an update that changes ${column} (the unique key)`)
        }
      }
      const rows = select(args.where)
      for (const row of rows) {
        for (const [key, value] of Object.entries(args.data)) {
          if (value === undefined) continue
          ;(row as unknown as Record<string, unknown>)[key] = value instanceof Date ? new Date(value) : value
        }
      }
      return { count: rows.length }
    },

    deleteMany: async (args: { where?: Where } = {}) => {
      refuseUnknownOptions('deleteMany', args, ['where'])
      const gone = new Set(select(args.where))
      state.rows = state.rows.filter((row) => !gone.has(row))
      return { count: gone.size }
    },
  }

  /** The ON DELETE CASCADE from `Location`: drop the notes of these locations. */
  function forgetLocations(locationIds: Iterable<string>) {
    const gone = new Set(locationIds)
    state.rows = state.rows.filter((row) => !gone.has(row.locationId))
  }

  /** The ON DELETE CASCADE from `Vendor`, `Shelf` or `Recipe`, at every location. */
  function forgetTargets(column: 'vendorId' | 'shelfId' | 'recipeId', targetIds: Iterable<string>) {
    const gone = new Set(targetIds)
    state.rows = state.rows.filter((row) => row[column] === null || !gone.has(row[column]))
  }

  /** Replace the rows with copies. */
  function reset(rows: LocationNoteRow[] = []) {
    state.rows = rows.map(copy)
  }

  return { state, client, forgetLocations, forgetTargets, reset }
}

export type LocationNoteFake = ReturnType<typeof createLocationNoteFake>
