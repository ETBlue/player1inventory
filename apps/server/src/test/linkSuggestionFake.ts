// A stateful Prisma double for `LinkSuggestion` (vendor links plan PR V1b,
// task V1b.2; design 2026-12-17, 4.2). It models the constraints of migration
// 20261221000000_add_link_suggestions, so a unit test meets them here:
//
//   - the unique key (vendorId, urlKey), for EVERY state, with P2002;
//   - the primary key on `id`, with P2002, and `data.id` honoured;
//   - `createMany({ data })`, all rows or none, as one SQL statement is
//     (no `skipDuplicates`);
//   - `upsert` by the whole compound key `vendorId_urlKey` only. Any other
//     `where` throws, as Prisma refuses a `where` that is not unique.
//     `create` and `update` are kept apart;
//   - `updatedAt` set on every write (`@updatedAt`); `state` defaults to
//     `pending`, `createdAt` to now, `title` and `rejectedAt` to null;
//   - `where` key by key; an unknown key or filter shape throws
//     (`whereKeys.ts`). `select` IS applied. Every read returns a COPY;
//   - the cascades, as `forget(vendorIds)` (a deleted vendor) and
//     `forgetHouseholds(ids)`.
//
// It does NOT model `orderBy`, `include` or `update` (no code calls them; each
// throws), nor the foreign keys on a write: tests seed rows that exist.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface LinkSuggestionRow {
  id: string
  householdId: string
  vendorId: string
  url: string
  urlKey: string
  kind: string
  title: string | null
  suggestedById: string
  state: 'pending' | 'rejected'
  rejectedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const COLUMNS: readonly (keyof LinkSuggestionRow)[] = [
  'id',
  'householdId',
  'vendorId',
  'url',
  'urlKey',
  'kind',
  'title',
  'suggestedById',
  'state',
  'rejectedAt',
  'createdAt',
  'updatedAt',
]

const WHERE: WhereSpec = {
  id: 'in',
  householdId: 'equals',
  vendorId: 'in',
  state: 'equals',
  urlKey: 'in',
}

/** P2002: the unique key or the primary key is taken. */
export class LinkSuggestionUniqueError extends Error {
  code = 'P2002'
  constructor(key: string) {
    super(`Unique constraint failed on LinkSuggestion (${key})`)
  }
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>
type Select = Record<string, boolean> | undefined

function refuse(detail: string): never {
  throw new Error(`linkSuggestionFake does not model ${detail}. Add it on purpose, with a test.`)
}

function onlyOptions(method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) if (!allowed.includes(key)) refuse(`the option '${key}' on ${method}`)
}

function matchesValue(value: unknown, filter: unknown): boolean {
  if (filter !== null && typeof filter === 'object') return (filter as { in: unknown[] }).in.includes(value)
  return value === filter
}

let nextId = 1

export function createLinkSuggestionFake(seed: LinkSuggestionRow[] = []) {
  const state: { rows: LinkSuggestionRow[] } = { rows: structuredClone(seed) }

  function select(where: Where | undefined): LinkSuggestionRow[] {
    checkWhere('linkSuggestionFake', where, WHERE)
    return state.rows.filter((row) =>
      Object.entries(where ?? {}).every(
        ([key, filter]) => filter === undefined || matchesValue(row[key as keyof LinkSuggestionRow], filter),
      ),
    )
  }

  function shape(row: LinkSuggestionRow, sel: Select): LinkSuggestionRow {
    if (!sel) return structuredClone(row)
    const out: Record<string, unknown> = {}
    for (const [key, on] of Object.entries(sel)) {
      if (!COLUMNS.includes(key as keyof LinkSuggestionRow)) refuse(`select.${key}`)
      if (on) out[key] = structuredClone(row[key as keyof LinkSuggestionRow])
    }
    return out as unknown as LinkSuggestionRow
  }

  function assertUnique(row: LinkSuggestionRow, self?: LinkSuggestionRow) {
    for (const other of state.rows) {
      if (other === self) continue
      if (other.id === row.id) throw new LinkSuggestionUniqueError(`id ${row.id}`)
      if (other.vendorId === row.vendorId && other.urlKey === row.urlKey) {
        throw new LinkSuggestionUniqueError(`vendorId, urlKey ${row.vendorId} ${row.urlKey}`)
      }
    }
  }

  function insert(data: Data): LinkSuggestionRow {
    for (const key of Object.keys(data)) {
      if (!COLUMNS.includes(key as keyof LinkSuggestionRow)) refuse(`the column '${key}' in create`)
    }
    for (const required of ['householdId', 'vendorId', 'url', 'urlKey', 'kind', 'suggestedById']) {
      if (typeof data[required] !== 'string') throw new Error(`LinkSuggestion.create: ${required} is required`)
    }
    const now = new Date()
    const row = {
      title: null,
      state: 'pending',
      rejectedAt: null,
      createdAt: now,
      ...structuredClone(data),
      id: (data.id as string | undefined) ?? `ls_${nextId++}`,
      updatedAt: now,
    } as LinkSuggestionRow
    assertUnique(row)
    state.rows.push(row)
    return row
  }

  function update(row: LinkSuggestionRow, data: Data): void {
    const next = { ...row }
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      if (!COLUMNS.includes(key as keyof LinkSuggestionRow) || key === 'id') refuse(`the column '${key}' in an update`)
      ;(next as Record<string, unknown>)[key] = structuredClone(value)
    }
    next.updatedAt = new Date()
    assertUnique(next, row)
    Object.assign(row, next)
  }

  /** The `where` of an upsert: the whole compound key `vendorId_urlKey`. */
  function compoundWhere(where: Where): Where {
    const keys = Object.keys(where)
    const value = where.vendorId_urlKey as Record<string, unknown> | undefined
    const ok =
      keys.length === 1 &&
      value !== undefined &&
      Object.keys(value).length === 2 &&
      typeof value.vendorId === 'string' &&
      typeof value.urlKey === 'string'
    if (!ok) refuse(`an upsert where that is not one whole vendorId_urlKey key: ${JSON.stringify(where)}`)
    return { vendorId: value.vendorId, urlKey: value.urlKey }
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
    update: async () => refuse('LinkSuggestion.update'),
    findFirst: async () => refuse('LinkSuggestion.findFirst'),
  }

  /** ON DELETE CASCADE from `Vendor`: its suggestions go. */
  function forget(vendorIds: Iterable<string>) {
    const gone = new Set(vendorIds)
    state.rows = state.rows.filter((row) => !gone.has(row.vendorId))
  }

  /** ON DELETE CASCADE from `Household`. */
  function forgetHouseholds(ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => !gone.has(row.householdId))
  }

  function reset(rows: LinkSuggestionRow[] = []) {
    state.rows = structuredClone(rows)
  }

  return { state, client, forget, forgetHouseholds, reset }
}

export type LinkSuggestionFake = ReturnType<typeof createLinkSuggestionFake>
