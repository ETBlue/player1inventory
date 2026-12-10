// A stateful Prisma double for the three reference models that have no
// `ownedRowFake` store: `ReferenceOverride`, `NutrientEffect` and
// `ItemNutrient` (catalog templates plan PR N1b, task N1b.3; design 10.5 and
// 10.6). The own `Nutrient` and `Effect` rows are plain household-scoped rows,
// so they use `ownedRowFake` with `scope: 'householdId'`.
//
// ── WHAT IT MODELS, AND WHY ──
//
// The constraints of migration 20261215000000_add_reference_models. Prisma
// does not read a CHECK, so a fake is the only place a unit test meets one:
//
//   - the CHECKs: an own link has EXACTLY one nutrient end (key or id) and
//     exactly one effect end; an item nutrient has exactly one of a key and an
//     id. A write that breaks one throws `ReferenceCheckError` (Postgres
//     23514; Prisma gives it as an unknown request error, so it has no P code).
//   - the unique keys, with P2002: one household version per household, kind
//     and key; one own link per household, nutrient end and effect end; one
//     item link per item and nutrient. The migration builds them as plain
//     unique indexes, one per end shape (see its header). With the CHECKs that
//     is the same rule as NULLS NOT DISTINCT, so the fake compares the ends as
//     values: two rows with the same key end and the same effect end collide.
//   - the primary key on `id`, with P2002, and `data.id` honoured.
//   - the cascades, as `forget*` methods the world calls: a household takes
//     its versions and links, an own nutrient or effect its links, an item its
//     item links.
//   - `where` key by key; an unknown key throws (`whereKeys.ts`).
//   - `select` IS applied (unlike `ownedRowFake`): a read that forgets a
//     column gets a row without it, as Prisma does.
//   - every read returns a COPY.
//
// ── WHAT IT DOES NOT MODEL ──
//
//   - `update`, `upsert`, `orderBy` and `include`: no code calls them yet
//     (plan PR N1b only reads). Each throws, so the first writer of PR N1c
//     adds it here on purpose, with a test.
//   - the foreign keys of `householdId`, `itemId`, `nutrientId` and
//     `effectId` on a write: tests seed rows that exist.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export type ReferenceKindValue = 'nutrient' | 'effect' | 'nutrientEffect'
export type EffectDirectionValue = 'lowers' | 'raises'
export type NutrientLevelValue = 'contains' | 'high' | 'declined'

export interface ReferenceOverrideRow {
  id: string
  householdId: string
  kind: ReferenceKindValue
  key: string
  data: unknown
  hidden: boolean
  baseRev: number
  updatedById: string
  createdAt: Date
  updatedAt: Date
}

export interface NutrientEffectRow {
  id: string
  householdId: string
  nutrientKey: string | null
  nutrientId: string | null
  effectKey: string | null
  effectId: string | null
  direction: EffectDirectionValue
  links: unknown
  description: string | null
  createdAt: Date
  updatedAt: Date
}

export interface ItemNutrientRow {
  id: string
  itemId: string
  nutrientKey: string | null
  nutrientId: string | null
  level: NutrientLevelValue
  amount: number | null
  unit: string | null
  basis: string | null
  links: unknown
}

/** P2002: a unique key or the primary key is taken. */
export class ReferenceUniqueError extends Error {
  code = 'P2002'
  constructor(model: string, key: string) {
    super(`Unique constraint failed on ${model} (${key})`)
  }
}

/** Postgres 23514: a CHECK constraint of the migration refused the row. */
export class ReferenceCheckError extends Error {
  code = '23514'
  constructor(model: string, constraint: string) {
    super(`new row for relation "${model}" violates check constraint "${constraint}"`)
  }
}

/** Raised for an option, a column or a call the fake does not model. */
export class ReferenceFakeUnsupportedError extends Error {
  constructor(detail: string) {
    super(`referenceFake does not model ${detail}. Add it to referenceFake.ts on purpose, with a test.`)
  }
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>
type Select = Record<string, unknown> | undefined

function copy<T>(row: T): T {
  return structuredClone(row)
}

function refuseUnknownOptions(model: string, method: string, args: object, allowed: readonly string[]) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) {
      throw new ReferenceFakeUnsupportedError(`the option '${key}' on ${model}.${method}`)
    }
  }
}

function matchesValue(value: unknown, filter: unknown): boolean {
  if (filter !== null && typeof filter === 'object') {
    return ((filter as { in: unknown[] }).in ?? []).includes(value)
  }
  return value === filter
}

function exactlyOne(a: string | null, b: string | null): boolean {
  return (a === null) !== (b === null)
}

/** One table: its columns, its `where` keys, its rules. */
interface TableSpec<Row extends { id: string }> {
  model: string
  columns: readonly (keyof Row & string)[]
  where: WhereSpec
  /** A new row from `data`, with the column defaults. Throws on a missing NOT NULL column. */
  build(data: Data, id: string): Row
  /** The CHECKs. Throws `ReferenceCheckError`. */
  check(row: Row): void
  /** The unique keys other than `id`, as text, one per key. */
  uniqueKeys(row: Row): string[]
}

let nextId = 1

function createTable<Row extends { id: string }>(
  spec: TableSpec<Row>,
  // `row` is undefined for the up-front check of an empty store.
  relation?: (row: Row | undefined, key: string, filter: unknown) => boolean | undefined,
) {
  const state: { rows: Row[] } = { rows: [] }

  function matches(row: Row, where: Where | undefined): boolean {
    if (!where) return true
    for (const [key, filter] of Object.entries(where)) {
      if (filter === undefined) continue
      const viaRelation = relation?.(row, key, filter)
      if (viaRelation !== undefined) {
        if (!viaRelation) return false
        continue
      }
      if (!matchesValue((row as unknown as Where)[key], filter)) return false
    }
    return true
  }

  function selectRows(where: Where | undefined): Row[] {
    checkWhere(`referenceFake(${spec.model})`, where, spec.where)
    // Ask the relation about every key now, not only when a row reaches the
    // matcher: an empty store never calls it, and a missing option must
    // still throw.
    if (where && relation) {
      const probe = state.rows[0]
      for (const [key, filter] of Object.entries(where)) {
        if (filter !== undefined && !probe) relation(undefined, key, filter)
      }
    }
    return state.rows.filter((row) => matches(row, where))
  }

  function applySelect(row: Row, select: Select): Row {
    if (select === undefined) return copy(row)
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(select)) {
      if (!(spec.columns as readonly string[]).includes(key)) {
        throw new ReferenceFakeUnsupportedError(`select.${key} on ${spec.model} (it is not a column)`)
      }
      if (value === true) out[key] = copy((row as unknown as Record<string, unknown>)[key])
    }
    return out as unknown as Row
  }

  function insert(data: Data): Row {
    for (const key of Object.keys(data)) {
      if (!(spec.columns as readonly string[]).includes(key)) {
        throw new ReferenceFakeUnsupportedError(`the column '${key}' in ${spec.model}.create (it is not a column)`)
      }
    }
    const id = (data.id as string | undefined) ?? `${spec.model.toLowerCase()}_${nextId++}`
    if (state.rows.some((r) => r.id === id)) throw new ReferenceUniqueError(spec.model, `id ${id}`)
    const row = spec.build(data, id)
    spec.check(row)
    const keys = spec.uniqueKeys(row)
    for (const other of state.rows) {
      const taken = spec.uniqueKeys(other)
      const clash = keys.find((k) => taken.includes(k))
      if (clash) throw new ReferenceUniqueError(spec.model, clash)
    }
    state.rows.push(row)
    return row
  }

  const unsupported = (method: string) => async () => {
    throw new ReferenceFakeUnsupportedError(`${spec.model}.${method}`)
  }

  const client = {
    findMany: async (args: { where?: Where; select?: Select } = {}) => {
      refuseUnknownOptions(spec.model, 'findMany', args, ['where', 'select'])
      return selectRows(args.where).map((row) => applySelect(row, args.select))
    },
    create: async (args: { data: Data; select?: Select }) => {
      refuseUnknownOptions(spec.model, 'create', args, ['data', 'select'])
      return applySelect(insert(args.data), args.select)
    },
    deleteMany: async (args: { where?: Where } = {}) => {
      refuseUnknownOptions(spec.model, 'deleteMany', args, ['where'])
      const gone = new Set(selectRows(args.where))
      state.rows = state.rows.filter((row) => !gone.has(row))
      return { count: gone.size }
    },
    update: unsupported('update'),
    upsert: unsupported('upsert'),
    updateMany: unsupported('updateMany'),
  }

  /** Drop every row the predicate picks: an ON DELETE CASCADE. */
  function forget(pick: (row: Row) => boolean) {
    state.rows = state.rows.filter((row) => !pick(row))
  }

  return { state, client, forget }
}

function str(data: Data, column: string, model: string): string {
  const value = data[column]
  if (typeof value !== 'string') {
    throw new Error(`referenceFake: a ${model} create gave no ${column}. The column is NOT NULL.`)
  }
  return value
}
const orNull = (value: unknown) => (value === undefined ? null : (value as string | null))

export interface ReferenceFakeOptions {
  /**
   * The household of each item, for the `item: { householdId }` filter of
   * `ItemNutrient`. Pass a function so the fake sees the CURRENT rows.
   * Without it that filter throws.
   */
  items?: () => readonly { id: string; householdId: string }[]
}

export function createReferenceFake(options: ReferenceFakeOptions = {}) {
  const referenceOverride = createTable<ReferenceOverrideRow>({
    model: 'ReferenceOverride',
    columns: ['id', 'householdId', 'kind', 'key', 'data', 'hidden', 'baseRev', 'updatedById', 'createdAt', 'updatedAt'],
    where: { id: 'in', householdId: 'in', kind: 'in', key: 'in' },
    build: (data, id) => {
      if (typeof data.baseRev !== 'number') {
        throw new Error('referenceFake: a ReferenceOverride create gave no baseRev. The column is NOT NULL.')
      }
      const now = new Date()
      return {
        id,
        householdId: str(data, 'householdId', 'ReferenceOverride'),
        kind: str(data, 'kind', 'ReferenceOverride') as ReferenceKindValue,
        key: str(data, 'key', 'ReferenceOverride'),
        data: copy(data.data ?? {}),
        hidden: (data.hidden as boolean | undefined) ?? false,
        baseRev: data.baseRev,
        updatedById: str(data, 'updatedById', 'ReferenceOverride'),
        createdAt: (data.createdAt as Date | undefined) ?? now,
        updatedAt: (data.updatedAt as Date | undefined) ?? now,
      }
    },
    check: () => {},
    uniqueKeys: (r) => [`householdId,kind,key=${r.householdId},${r.kind},${r.key}`],
  })

  const nutrientEffect = createTable<NutrientEffectRow>({
    model: 'NutrientEffect',
    columns: [
      'id',
      'householdId',
      'nutrientKey',
      'nutrientId',
      'effectKey',
      'effectId',
      'direction',
      'links',
      'description',
      'createdAt',
      'updatedAt',
    ],
    where: {
      id: 'in',
      householdId: 'in',
      nutrientKey: 'nullableIn',
      nutrientId: 'nullableIn',
      effectKey: 'nullableIn',
      effectId: 'nullableIn',
    },
    build: (data, id) => {
      const now = new Date()
      return {
        id,
        householdId: str(data, 'householdId', 'NutrientEffect'),
        nutrientKey: orNull(data.nutrientKey),
        nutrientId: orNull(data.nutrientId),
        effectKey: orNull(data.effectKey),
        effectId: orNull(data.effectId),
        direction: str(data, 'direction', 'NutrientEffect') as EffectDirectionValue,
        links: copy(data.links ?? []),
        description: orNull(data.description),
        createdAt: (data.createdAt as Date | undefined) ?? now,
        updatedAt: (data.updatedAt as Date | undefined) ?? now,
      }
    },
    check: (r) => {
      if (!exactlyOne(r.nutrientKey, r.nutrientId)) {
        throw new ReferenceCheckError('NutrientEffect', 'NutrientEffect_one_nutrient')
      }
      if (!exactlyOne(r.effectKey, r.effectId)) {
        throw new ReferenceCheckError('NutrientEffect', 'NutrientEffect_one_effect')
      }
    },
    // The four unique indexes of the migration: with the CHECKs, the one
    // whose two end columns are both set is the one that applies.
    uniqueKeys: (r) => [
      `householdId,nutrient,effect=${r.householdId},${r.nutrientKey ?? ''}|${r.nutrientId ?? ''},${r.effectKey ?? ''}|${r.effectId ?? ''}`,
    ],
  })

  const itemNutrient = createTable<ItemNutrientRow>(
    {
      model: 'ItemNutrient',
      columns: ['id', 'itemId', 'nutrientKey', 'nutrientId', 'level', 'amount', 'unit', 'basis', 'links'],
      where: {
        id: 'in',
        itemId: 'in',
        nutrientKey: 'nullableIn',
        nutrientId: 'nullableIn',
        item: { nested: { householdId: 'equals' } },
      },
      build: (data, id) => ({
        id,
        itemId: str(data, 'itemId', 'ItemNutrient'),
        nutrientKey: orNull(data.nutrientKey),
        nutrientId: orNull(data.nutrientId),
        level: (data.level as NutrientLevelValue | undefined) ?? 'contains',
        amount: (data.amount as number | null | undefined) ?? null,
        unit: orNull(data.unit),
        basis: orNull(data.basis),
        links: copy(data.links ?? []),
      }),
      check: (r) => {
        if (!exactlyOne(r.nutrientKey, r.nutrientId)) {
          throw new ReferenceCheckError('ItemNutrient', 'ItemNutrient_one_nutrient')
        }
      },
      uniqueKeys: (r) => [`itemId,nutrient=${r.itemId},${r.nutrientKey ?? ''}|${r.nutrientId ?? ''}`],
    },
    (row, key, filter) => {
      if (key !== 'item') return undefined
      const { householdId } = filter as { householdId: string }
      if (!options.items) {
        throw new ReferenceFakeUnsupportedError('ItemNutrient item: { householdId } without the items option')
      }
      if (!row) return undefined
      return options.items().find((i) => i.id === row.itemId)?.householdId === householdId
    },
  )

  return {
    client: {
      referenceOverride: referenceOverride.client,
      nutrientEffect: nutrientEffect.client,
      itemNutrient: itemNutrient.client,
    },
    state: {
      referenceOverrides: referenceOverride.state,
      nutrientEffects: nutrientEffect.state,
      itemNutrients: itemNutrient.state,
    },
    /** ON DELETE CASCADE from `Household`: its versions and own links. */
    forgetHouseholds(ids: Iterable<string>) {
      const gone = new Set(ids)
      referenceOverride.forget((r) => gone.has(r.householdId))
      nutrientEffect.forget((r) => gone.has(r.householdId))
    },
    /** ON DELETE CASCADE from `Nutrient`: its own links and item links. */
    forgetNutrients(ids: Iterable<string>) {
      const gone = new Set(ids)
      nutrientEffect.forget((r) => r.nutrientId !== null && gone.has(r.nutrientId))
      itemNutrient.forget((r) => r.nutrientId !== null && gone.has(r.nutrientId))
    },
    /** ON DELETE CASCADE from `Effect`: its own links. */
    forgetEffects(ids: Iterable<string>) {
      const gone = new Set(ids)
      nutrientEffect.forget((r) => r.effectId !== null && gone.has(r.effectId))
    },
    /** ON DELETE CASCADE from `Item`: its item links. */
    forgetItems(ids: Iterable<string>) {
      const gone = new Set(ids)
      itemNutrient.forget((r) => gone.has(r.itemId))
    },
  }
}

export type ReferenceFake = ReturnType<typeof createReferenceFake>
