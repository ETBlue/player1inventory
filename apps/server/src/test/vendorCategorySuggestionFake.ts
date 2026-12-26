// A stateful Prisma double for `VendorCategorySuggestion` (vendor categories
// plan PR VC1b, task VC1b.1; design 2026-12-19, 5.2 and 5.3). It models the
// constraints of migration 20261228000000_add_vendor_category_suggestions, so
// a unit test meets them here:
//
//   - the unique key (vendorId, category), for EVERY state and source, with
//     P2002;
//   - the primary key on `id`, with P2002, and `data.id` honoured;
//   - `createMany({ data })`, all rows or none, as one SQL statement is; with
//     `skipDuplicates: true` a row whose key is taken is left out instead
//     (Postgres `ON CONFLICT DO NOTHING`), and `count` says how many went in;
//   - `source` is required; `state` defaults to `pending`, `createdAt` to now,
//     `suggestedById`, `rejectedById` and `rejectedAt` to null; `updatedAt` is
//     set on every write (`@updatedAt`);
//   - `where` key by key; an unknown key or filter shape throws
//     (`whereKeys.ts`). `select` IS applied. Every read returns a COPY;
//   - the cascades, as `forget(vendorIds)` (a deleted vendor) and
//     `forgetHouseholds(ids)`.
//
// It does NOT model `orderBy`, `include`, `upsert` or `update` (no code calls
// them; each throws), nor the foreign keys on a write: tests seed rows that
// exist.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface VendorCategorySuggestionRow {
  id: string
  householdId: string
  vendorId: string
  category: string
  source: 'template' | 'agent'
  state: 'pending' | 'rejected'
  suggestedById: string | null
  rejectedById: string | null
  rejectedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const COLUMNS: readonly (keyof VendorCategorySuggestionRow)[] = [
  'id',
  'householdId',
  'vendorId',
  'category',
  'source',
  'state',
  'suggestedById',
  'rejectedById',
  'rejectedAt',
  'createdAt',
  'updatedAt',
]

const WHERE: WhereSpec = {
  id: 'in',
  householdId: 'equals',
  vendorId: 'in',
  category: 'in',
  source: 'equals',
  state: 'equals',
}

/** P2002: the unique key or the primary key is taken. */
export class VendorCategorySuggestionUniqueError extends Error {
  code = 'P2002'
  constructor(key: string) {
    super(`Unique constraint failed on VendorCategorySuggestion (${key})`)
  }
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>
type Select = Record<string, boolean> | undefined

function refuse(detail: string): never {
  throw new Error(`vendorCategorySuggestionFake does not model ${detail}. Add it on purpose, with a test.`)
}

function onlyOptions(method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) if (!allowed.includes(key)) refuse(`the option '${key}' on ${method}`)
}

function matchesValue(value: unknown, filter: unknown): boolean {
  if (filter !== null && typeof filter === 'object') return (filter as { in: unknown[] }).in.includes(value)
  return value === filter
}

let nextId = 1

export function createVendorCategorySuggestionFake(seed: VendorCategorySuggestionRow[] = []) {
  const state: { rows: VendorCategorySuggestionRow[] } = { rows: structuredClone(seed) }

  function select(where: Where | undefined): VendorCategorySuggestionRow[] {
    checkWhere('vendorCategorySuggestionFake', where, WHERE)
    return state.rows.filter((row) =>
      Object.entries(where ?? {}).every(
        ([key, filter]) =>
          filter === undefined || matchesValue(row[key as keyof VendorCategorySuggestionRow], filter),
      ),
    )
  }

  function shape(row: VendorCategorySuggestionRow, sel: Select): VendorCategorySuggestionRow {
    if (!sel) return structuredClone(row)
    const out: Record<string, unknown> = {}
    for (const [key, on] of Object.entries(sel)) {
      if (!COLUMNS.includes(key as keyof VendorCategorySuggestionRow)) refuse(`select.${key}`)
      if (on) out[key] = structuredClone(row[key as keyof VendorCategorySuggestionRow])
    }
    return out as unknown as VendorCategorySuggestionRow
  }

  function clash(row: VendorCategorySuggestionRow, self?: VendorCategorySuggestionRow): string | null {
    for (const other of state.rows) {
      if (other === self) continue
      if (other.id === row.id) return `id ${row.id}`
      if (other.vendorId === row.vendorId && other.category === row.category) {
        return `vendorId, category ${row.vendorId} ${row.category}`
      }
    }
    return null
  }

  function build(data: Data): VendorCategorySuggestionRow {
    for (const key of Object.keys(data)) {
      if (!COLUMNS.includes(key as keyof VendorCategorySuggestionRow)) refuse(`the column '${key}' in create`)
    }
    for (const required of ['householdId', 'vendorId', 'category', 'source']) {
      if (typeof data[required] !== 'string') throw new Error(`VendorCategorySuggestion.create: ${required} is required`)
    }
    const now = new Date()
    return {
      state: 'pending',
      suggestedById: null,
      rejectedById: null,
      rejectedAt: null,
      createdAt: now,
      ...structuredClone(data),
      id: (data.id as string | undefined) ?? `vcs_${nextId++}`,
      updatedAt: now,
    } as VendorCategorySuggestionRow
  }

  function insert(data: Data): VendorCategorySuggestionRow {
    const row = build(data)
    const taken = clash(row)
    if (taken) throw new VendorCategorySuggestionUniqueError(taken)
    state.rows.push(row)
    return row
  }

  function update(row: VendorCategorySuggestionRow, data: Data): void {
    const next = { ...row }
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      if (!COLUMNS.includes(key as keyof VendorCategorySuggestionRow) || key === 'id') {
        refuse(`the column '${key}' in an update`)
      }
      ;(next as Record<string, unknown>)[key] = structuredClone(value)
    }
    next.updatedAt = new Date()
    const taken = clash(next, row)
    if (taken) throw new VendorCategorySuggestionUniqueError(taken)
    Object.assign(row, next)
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
    // ONE statement: all rows or none (a clash with P2002 adds nothing), or,
    // with `skipDuplicates`, every row whose key is free.
    createMany: async (args: { data: Data[]; skipDuplicates?: boolean }) => {
      onlyOptions('createMany', args, ['data', 'skipDuplicates'])
      const before = state.rows.slice()
      let count = 0
      try {
        for (const data of args.data) {
          if (args.skipDuplicates) {
            const row = build(data)
            if (clash(row)) continue
            state.rows.push(row)
          } else {
            insert(data)
          }
          count += 1
        }
      } catch (err) {
        state.rows = before
        throw err
      }
      return { count }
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
    upsert: async () => refuse('VendorCategorySuggestion.upsert'),
    update: async () => refuse('VendorCategorySuggestion.update'),
    findFirst: async () => refuse('VendorCategorySuggestion.findFirst'),
  }

  /** ON DELETE CASCADE from `Vendor`: its rows go. */
  function forget(vendorIds: Iterable<string>) {
    const gone = new Set(vendorIds)
    state.rows = state.rows.filter((row) => !gone.has(row.vendorId))
  }

  /** ON DELETE CASCADE from `Household`. */
  function forgetHouseholds(ids: Iterable<string>) {
    const gone = new Set(ids)
    state.rows = state.rows.filter((row) => !gone.has(row.householdId))
  }

  function reset(rows: VendorCategorySuggestionRow[] = []) {
    state.rows = structuredClone(rows)
  }

  return { state, client, forget, forgetHouseholds, reset }
}

export type VendorCategorySuggestionFake = ReturnType<typeof createVendorCategorySuggestionFake>
