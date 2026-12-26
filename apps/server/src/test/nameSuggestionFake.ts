// A stateful Prisma double for `NameSuggestion` (catalog templates plan PR
// M1, task M1.2; design 9.1). It models the constraints of migrations
// 20261217000000_add_name_suggestions and (plan PR M1b)
// 20261219000000_name_suggestion_keep_rejected, because Prisma does not read
// a CHECK or a generated column, and a unit test meets them only here:
//
//   - the CHECK "NameSuggestion_one_target": EXACTLY one of the eight target
//     columns is set. A write that breaks it throws `NameSuggestionCheckError`
//     (Postgres 23514).
//   - the GENERATED column `pendingSlot`: TRUE while `state` is pending, NULL
//     when rejected, set again on every write. A write that names it throws,
//     as Postgres refuses a value for a generated column.
//   - the sixteen unique keys, with P2002: (<target>, field, lang,
//     pendingSlot), so at most ONE pending row per slot and any number of
//     rejected rows (a NULL is distinct); and (<target>, field, lang, text).
//   - the primary key on `id`, with P2002, and `data.id` honoured.
//   - `createMany({ data })`, all rows or none, as one SQL statement is
//     (no `skipDuplicates`). `OR` over the target columns, `field` and
//     `lang` in a `where`.
//   - `upsert` by ONE compound key by its Prisma name
//     (`itemId_field_lang_pendingSlot` with `pendingSlot: true`, ...) with
//     every field of it. Any other `where` throws, as Prisma refuses
//     a `where` that is not unique. `create` and `update` are kept apart.
//   - `updatedAt` set on every write (`@updatedAt`); `state` defaults to
//     `pending`, `createdAt` to now.
//   - `where` key by key; an unknown key or filter shape throws
//     (`whereKeys.ts`). `select` IS applied. Every read returns a COPY.
//   - the cascades, as `forget(column, ids)`: a deleted item, tag, ... takes
//     its suggestions; `forgetHouseholds` for a deleted household.
//
// It does NOT model `orderBy`, `include` or `update` (no code calls them; each
// throws), nor the foreign keys on a write: tests seed rows that exist.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export const TARGET_COLUMNS = [
  'itemId',
  'tagId',
  'tagTypeId',
  'vendorId',
  'recipeId',
  'shelfId',
  'nutrientId',
  'effectId',
] as const
export type TargetColumn = (typeof TARGET_COLUMNS)[number]

export interface NameSuggestionRow {
  id: string
  householdId: string
  itemId: string | null
  tagId: string | null
  tagTypeId: string | null
  vendorId: string | null
  recipeId: string | null
  shelfId: string | null
  nutrientId: string | null
  effectId: string | null
  field: 'names' | 'packageUnitNames' | 'measurementUnitNames'
  lang: string
  text: string
  source: 'mcp' | 'api'
  suggestedById: string
  state: 'pending' | 'rejected'
  rejectedAt: Date | null
  /** Generated: never pass it; seeds get it from `state` too. */
  pendingSlot?: true | null
  createdAt: Date
  updatedAt: Date
}

const COLUMNS: readonly (keyof NameSuggestionRow)[] = [
  'id',
  'householdId',
  ...TARGET_COLUMNS,
  'field',
  'lang',
  'text',
  'source',
  'suggestedById',
  'state',
  'rejectedAt',
  'pendingSlot',
  'createdAt',
  'updatedAt',
]

const WHERE: WhereSpec = {
  id: 'in',
  householdId: 'equals',
  state: 'equals',
  field: 'equals',
  lang: 'equals',
  rejectedAt: 'nullableDateLt',
  ...Object.fromEntries(TARGET_COLUMNS.map((c) => [c, 'nullableIn'])),
  // Prisma's `OR` over the target columns: one read for every kind at once.
  // With `field` and `lang`, one branch is one slot.
  OR: { or: { ...Object.fromEntries(TARGET_COLUMNS.map((c) => [c, 'nullableIn'])), field: 'equals', lang: 'equals' } },
}

/** P2002: a unique key or the primary key is taken. */
export class NameSuggestionUniqueError extends Error {
  code = 'P2002'
  constructor(key: string) {
    super(`Unique constraint failed on NameSuggestion (${key})`)
  }
}

/** Postgres 23514: the CHECK of the migration refused the row. */
export class NameSuggestionCheckError extends Error {
  code = '23514'
  constructor() {
    super('new row for relation "NameSuggestion" violates check constraint "NameSuggestion_one_target"')
  }
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>
type Select = Record<string, boolean> | undefined

function refuse(detail: string): never {
  throw new Error(`nameSuggestionFake does not model ${detail}. Add it on purpose, with a test.`)
}

function onlyOptions(method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) if (!allowed.includes(key)) refuse(`the option '${key}' on ${method}`)
}

function matchesValue(value: unknown, filter: unknown): boolean {
  if (filter !== null && typeof filter === 'object') {
    if ('in' in filter) return (filter as { in: unknown[] }).in.includes(value)
    const lt = (filter as { lt: Date }).lt
    return value instanceof Date && value < lt
  }
  return value === filter
}

/** The slot of a row: its own target, field and language. */
function slotOf(row: NameSuggestionRow): string {
  const column = TARGET_COLUMNS.find((c) => row[c] !== null)
  return `${column}=${column ? row[column] : ''}|${row.field}|${row.lang}`
}

/**
 * The unique keys the row takes part in. A NULL `pendingSlot` is distinct,
 * so a rejected row has no pending key.
 */
function uniqueKeys(row: NameSuggestionRow): string[] {
  const keys = [`text:${slotOf(row)}|${row.text}`]
  if (row.pendingSlot === true) keys.push(`pending:${slotOf(row)}`)
  return keys
}

function check(row: NameSuggestionRow): void {
  if (TARGET_COLUMNS.filter((c) => row[c] !== null).length !== 1) throw new NameSuggestionCheckError()
}

/** GENERATED ALWAYS AS (CASE WHEN "state" = 'pending' THEN TRUE END) STORED. */
function generate(row: NameSuggestionRow): void {
  row.pendingSlot = row.state === 'pending' ? true : null
}

function refuseGenerated(data: Data): void {
  if ('pendingSlot' in data) {
    throw new Error('cannot insert a non-DEFAULT value into column "pendingSlot" (a generated column)')
  }
}

let nextId = 1

export function createNameSuggestionFake(seed: NameSuggestionRow[] = []) {
  const seeded = (rows: NameSuggestionRow[]) =>
    structuredClone(rows).map((row) => {
      generate(row)
      return row
    })
  const state: { rows: NameSuggestionRow[] } = { rows: seeded(seed) }

  function select(where: Where | undefined): NameSuggestionRow[] {
    checkWhere('nameSuggestionFake', where, WHERE)
    return state.rows.filter((row) => matchesWhere(row, where))
  }

  function matchesWhere(row: NameSuggestionRow, where: Where | undefined): boolean {
    return Object.entries(where ?? {}).every(([key, filter]) => {
      if (filter === undefined) return true
      if (key === 'OR') return (filter as Where[]).some((branch) => matchesWhere(row, branch))
      return matchesValue(row[key as keyof NameSuggestionRow], filter)
    })
  }

  function shape(row: NameSuggestionRow, sel: Select): NameSuggestionRow {
    if (!sel) return structuredClone(row)
    const out: Record<string, unknown> = {}
    for (const [key, on] of Object.entries(sel)) {
      if (!COLUMNS.includes(key as keyof NameSuggestionRow)) refuse(`select.${key}`)
      if (on) out[key] = structuredClone(row[key as keyof NameSuggestionRow])
    }
    return out as unknown as NameSuggestionRow
  }

  function assertUnique(row: NameSuggestionRow, self?: NameSuggestionRow) {
    for (const other of state.rows) {
      if (other === self) continue
      if (other.id === row.id) throw new NameSuggestionUniqueError(`id ${row.id}`)
      const mine = uniqueKeys(row)
      const clash = uniqueKeys(other).find((key) => mine.includes(key))
      if (clash) throw new NameSuggestionUniqueError(clash)
    }
  }

  function insert(data: Data): NameSuggestionRow {
    refuseGenerated(data)
    for (const key of Object.keys(data)) {
      if (!COLUMNS.includes(key as keyof NameSuggestionRow)) refuse(`the column '${key}' in create`)
    }
    for (const required of ['householdId', 'field', 'lang', 'text', 'source', 'suggestedById']) {
      if (typeof data[required] !== 'string') throw new Error(`NameSuggestion.create: ${required} is required`)
    }
    const now = new Date()
    const row = {
      ...Object.fromEntries(TARGET_COLUMNS.map((c) => [c, null])),
      state: 'pending',
      rejectedAt: null,
      createdAt: now,
      ...structuredClone(data),
      id: (data.id as string | undefined) ?? `ns_${nextId++}`,
      updatedAt: now,
    } as NameSuggestionRow
    generate(row)
    check(row)
    assertUnique(row)
    state.rows.push(row)
    return row
  }

  function update(row: NameSuggestionRow, data: Data): void {
    refuseGenerated(data)
    const next = { ...row }
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      if (!COLUMNS.includes(key as keyof NameSuggestionRow) || key === 'id') refuse(`the column '${key}' in an update`)
      ;(next as Record<string, unknown>)[key] = structuredClone(value)
    }
    next.updatedAt = new Date()
    generate(next)
    check(next)
    assertUnique(next, row)
    Object.assign(row, next)
  }

  /**
   * The `where` of an upsert: ONE compound key `<target>_field_lang_pendingSlot`,
   * whole, with `pendingSlot: true` (the only value a stored key can have).
   * The (<target>, field, lang) key of M1 is gone since PR M1b.
   */
  function compoundWhere(where: Where): Where {
    const keys = Object.keys(where)
    const name = keys[0] ?? ''
    const column = name.replace(/_field_lang_pendingSlot$/, '') as TargetColumn
    const value = where[name] as Record<string, unknown> | undefined
    const ok =
      keys.length === 1 &&
      TARGET_COLUMNS.includes(column) &&
      name === `${column}_field_lang_pendingSlot` &&
      value !== undefined &&
      Object.keys(value).length === 4 &&
      [column, 'field', 'lang'].every((k) => typeof value[k] === 'string') &&
      value.pendingSlot === true
    if (!ok) refuse(`an upsert where that is not one whole <target>_field_lang_pendingSlot key: ${JSON.stringify(where)}`)
    const { pendingSlot: _slot, ...rest } = value
    return { ...rest, state: 'pending' } as Where
  }

  const client = {
    findMany: async (args: { where?: Where; select?: Select } = {}) => {
      onlyOptions('findMany', args, ['where', 'select'])
      return select(args.where).map((row) => shape(row, args.select))
    },
    count: async (args: { where?: Where } = {}) => {
      onlyOptions('count', args, ['where'])
      return select(args.where).length
    },
    create: async (args: { data: Data; select?: Select }) => {
      onlyOptions('create', args, ['data', 'select'])
      return shape(insert(args.data), args.select)
    },
    // ONE statement: all rows or none (a clash with P2002 adds nothing).
    createMany: async (args: { data: Data[] }) => {
      onlyOptions('createMany', args, ['data'])
      const before = state.rows.slice()
      try {
        for (const data of args.data) insert(data)
      } catch (err) {
        state.rows = before
        throw err
      }
      return { count: args.data.length }
    },
    upsert: async (args: { where: Where; create: Data; update: Data; select?: Select }) => {
      onlyOptions('upsert', args, ['where', 'create', 'update', 'select'])
      const found = select(compoundWhere(args.where))[0]
      if (found) {
        update(found, args.update)
        return shape(found, args.select)
      }
      return shape(insert(args.create), args.select)
    },
    updateMany: async (args: { where?: Where; data: Data }) => {
      onlyOptions('updateMany', args, ['where', 'data'])
      const rows = select(args.where)
      for (const row of rows) update(row, args.data)
      return { count: rows.length }
    },
    deleteMany: async (args: { where?: Where } = {}) => {
      onlyOptions('deleteMany', args, ['where'])
      const gone = new Set(select(args.where))
      state.rows = state.rows.filter((row) => !gone.has(row))
      return { count: gone.size }
    },
    update: async () => refuse('NameSuggestion.update'),
    findFirst: async () => refuse('NameSuggestion.findFirst'),
  }

  /** ON DELETE CASCADE from a target row: its suggestions go. */
  function forget(column: TargetColumn, ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => row[column] === null || !gone.has(row[column]))
  }

  /** ON DELETE CASCADE from `Household`. */
  function forgetHouseholds(ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => !gone.has(row.householdId))
  }

  function reset(rows: NameSuggestionRow[] = []) {
    state.rows = seeded(rows)
  }

  return { state, client, forget, forgetHouseholds, reset }
}

export type NameSuggestionFake = ReturnType<typeof createNameSuggestionFake>
