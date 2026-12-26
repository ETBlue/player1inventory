// A stateful Prisma double for `NameProposalRejection` (catalog templates plan
// PR M1b; design 9.6). It models the constraints of migration
// 20261218000000_add_name_proposal_rejections, because Prisma does not read a
// CHECK and a unit test meets one only here:
//
//   - the CHECK "NameProposalRejection_one_target": EXACTLY one of the eight
//     target columns is set. A write that breaks it throws
//     `NameProposalRejectionCheckError` (Postgres 23514).
//   - the eight unique keys (<target>, field, lang, text), with P2002.
//   - the primary key on `id`, with P2002, and `data.id` honoured.
//   - `upsert` by ONE compound key by its Prisma name
//     (`itemId_field_lang_text`, ...) with every field of it. Any other
//     `where` throws, as Prisma refuses a `where` that is not unique.
//     `create` and `update` are kept apart.
//   - `rejectedAt` defaults to now.
//   - `where` key by key; an unknown key or filter shape throws
//     (`whereKeys.ts`). `select` IS applied. Every read returns a COPY.
//   - the cascades, as `forget(column, ids)` and `forgetHouseholds(ids)`.
//
// It models `createMany({ data, skipDuplicates })` as one statement, and
// `OR` over the target columns in a `where`.
//
// It does NOT model `orderBy`, `include`, `update` or `findFirst` (no code
// calls them; each throws), nor the foreign keys on a write.

import { TARGET_COLUMNS, type TargetColumn } from './nameSuggestionFake.js'
import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface NameProposalRejectionRow {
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
  rejectedById: string
  rejectedAt: Date
}

const COLUMNS: readonly (keyof NameProposalRejectionRow)[] = [
  'id',
  'householdId',
  ...TARGET_COLUMNS,
  'field',
  'lang',
  'text',
  'rejectedById',
  'rejectedAt',
]

const WHERE: WhereSpec = {
  id: 'in',
  householdId: 'equals',
  field: 'equals',
  lang: 'equals',
  text: 'equals',
  ...Object.fromEntries(TARGET_COLUMNS.map((c) => [c, 'nullableIn'])),
  // Prisma's `OR` over the target columns: one read for every kind at once.
  OR: { or: Object.fromEntries(TARGET_COLUMNS.map((c) => [c, 'nullableIn'])) },
}

/** P2002: a unique key or the primary key is taken. */
export class NameProposalRejectionUniqueError extends Error {
  code = 'P2002'
  constructor(key: string) {
    super(`Unique constraint failed on NameProposalRejection (${key})`)
  }
}

/** Postgres 23514: the CHECK of the migration refused the row. */
export class NameProposalRejectionCheckError extends Error {
  code = '23514'
  constructor() {
    super('new row for relation "NameProposalRejection" violates check constraint "NameProposalRejection_one_target"')
  }
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>
type Select = Record<string, boolean> | undefined

function refuse(detail: string): never {
  throw new Error(`nameProposalRejectionFake does not model ${detail}. Add it on purpose, with a test.`)
}

function onlyOptions(method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) if (!allowed.includes(key)) refuse(`the option '${key}' on ${method}`)
}

function matchesValue(value: unknown, filter: unknown): boolean {
  if (filter !== null && typeof filter === 'object') return (filter as { in: unknown[] }).in.includes(value)
  return value === filter
}

/** The text of the one unique key the row's own target makes. */
function uniqueKey(row: NameProposalRejectionRow): string {
  const column = TARGET_COLUMNS.find((c) => row[c] !== null)
  return `${column}=${column ? row[column] : ''}|${row.field}|${row.lang}|${row.text}`
}

function check(row: NameProposalRejectionRow): void {
  if (TARGET_COLUMNS.filter((c) => row[c] !== null).length !== 1) throw new NameProposalRejectionCheckError()
}

let nextId = 1

export function createNameProposalRejectionFake(seed: NameProposalRejectionRow[] = []) {
  const state: { rows: NameProposalRejectionRow[] } = { rows: structuredClone(seed) }

  function select(where: Where | undefined): NameProposalRejectionRow[] {
    checkWhere('nameProposalRejectionFake', where, WHERE)
    return state.rows.filter((row) => matchesWhere(row, where))
  }

  function matchesWhere(row: NameProposalRejectionRow, where: Where | undefined): boolean {
    return Object.entries(where ?? {}).every(([key, filter]) => {
      if (filter === undefined) return true
      if (key === 'OR') return (filter as Where[]).some((branch) => matchesWhere(row, branch))
      return matchesValue(row[key as keyof NameProposalRejectionRow], filter)
    })
  }

  function shape(row: NameProposalRejectionRow, sel: Select): NameProposalRejectionRow {
    if (!sel) return structuredClone(row)
    const out: Record<string, unknown> = {}
    for (const [key, on] of Object.entries(sel)) {
      if (!COLUMNS.includes(key as keyof NameProposalRejectionRow)) refuse(`select.${key}`)
      if (on) out[key] = structuredClone(row[key as keyof NameProposalRejectionRow])
    }
    return out as unknown as NameProposalRejectionRow
  }

  function assertUnique(row: NameProposalRejectionRow, self?: NameProposalRejectionRow) {
    for (const other of state.rows) {
      if (other === self) continue
      if (other.id === row.id) throw new NameProposalRejectionUniqueError(`id ${row.id}`)
      if (uniqueKey(other) === uniqueKey(row)) throw new NameProposalRejectionUniqueError(uniqueKey(row))
    }
  }

  function insert(data: Data): NameProposalRejectionRow {
    for (const key of Object.keys(data)) {
      if (!COLUMNS.includes(key as keyof NameProposalRejectionRow)) refuse(`the column '${key}' in create`)
    }
    for (const required of ['householdId', 'field', 'lang', 'text', 'rejectedById']) {
      if (typeof data[required] !== 'string') throw new Error(`NameProposalRejection.create: ${required} is required`)
    }
    const row = {
      ...Object.fromEntries(TARGET_COLUMNS.map((c) => [c, null])),
      rejectedAt: new Date(),
      ...structuredClone(data),
      id: (data.id as string | undefined) ?? `npr_${nextId++}`,
    } as NameProposalRejectionRow
    check(row)
    assertUnique(row)
    state.rows.push(row)
    return row
  }

  function update(row: NameProposalRejectionRow, data: Data): void {
    const next = { ...row }
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      if (!COLUMNS.includes(key as keyof NameProposalRejectionRow) || key === 'id') {
        refuse(`the column '${key}' in an update`)
      }
      ;(next as Record<string, unknown>)[key] = structuredClone(value)
    }
    check(next)
    assertUnique(next, row)
    Object.assign(row, next)
  }

  /** The `where` of an upsert: ONE compound key `<target>_field_lang_text`, whole. */
  function compoundWhere(where: Where): Where {
    const keys = Object.keys(where)
    const name = keys[0] ?? ''
    const column = name.replace(/_field_lang_text$/, '') as TargetColumn
    const value = where[name] as Record<string, unknown> | undefined
    const ok =
      keys.length === 1 &&
      TARGET_COLUMNS.includes(column) &&
      name === `${column}_field_lang_text` &&
      value !== undefined &&
      Object.keys(value).length === 4 &&
      [column, 'field', 'lang', 'text'].every((k) => typeof value[k] === 'string')
    if (!ok) refuse(`an upsert where that is not one whole <target>_field_lang_text key: ${JSON.stringify(where)}`)
    return value as Where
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
    // ONE statement. With `skipDuplicates` a row whose unique key is taken
    // is left out (ON CONFLICT DO NOTHING) and not counted; without it, a
    // clash adds nothing and throws P2002.
    createMany: async (args: { data: Data[]; skipDuplicates?: boolean }) => {
      onlyOptions('createMany', args, ['data', 'skipDuplicates'])
      const before = state.rows.slice()
      let count = 0
      try {
        for (const data of args.data) {
          try {
            insert(data)
            count += 1
          } catch (err) {
            if (!(args.skipDuplicates && err instanceof NameProposalRejectionUniqueError)) throw err
          }
        }
      } catch (err) {
        state.rows = before
        throw err
      }
      return { count }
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
    deleteMany: async (args: { where?: Where } = {}) => {
      onlyOptions('deleteMany', args, ['where'])
      const gone = new Set(select(args.where))
      state.rows = state.rows.filter((row) => !gone.has(row))
      return { count: gone.size }
    },
    updateMany: async () => refuse('NameProposalRejection.updateMany'),
    update: async () => refuse('NameProposalRejection.update'),
    findFirst: async () => refuse('NameProposalRejection.findFirst'),
  }

  /** ON DELETE CASCADE from a target row: its rejections go. */
  function forget(column: TargetColumn, ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => row[column] === null || !gone.has(row[column]))
  }

  /** ON DELETE CASCADE from `Household`. */
  function forgetHouseholds(ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => !gone.has(row.householdId))
  }

  function reset(rows: NameProposalRejectionRow[] = []) {
    state.rows = structuredClone(rows)
  }

  return { state, client, forget, forgetHouseholds, reset }
}

export type NameProposalRejectionFake = ReturnType<typeof createNameProposalRejectionFake>
