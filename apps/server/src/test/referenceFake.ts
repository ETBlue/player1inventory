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
// ── ADDED FOR THE WRITERS (plan PR N1c-1) ──
//
//   - `upsert` (on `ReferenceOverride` and `NutrientEffect`): its `where` is
//     the `id` or one COMPOUND unique key by its Prisma name (for example
//     `householdId_kind_key`), with every field of that key. A `where` that
//     is not one of those throws, as Prisma refuses a non-unique `where`.
//     `create` and `update` are kept apart: a found row gets `update` only.
//   - `findFirst`, and `findUnique` by `id` only (for `requireOwnRowOrUnclaimed`).
//   - `updateMany` on every table. An update applies a key when its value is
//     not `undefined` (Prisma's rule), runs the CHECKs and the unique keys
//     again (so an update can raise P2002 or 23514), and refuses a change of
//     `id`. `updatedAt` is set to now on a table that has the column
//     (`@updatedAt`).
//
// ── ADDED FOR THE MERGES, THE CONVERSION AND THE IMPORTS (plan PR N1c-2) ──
//
//   - `createMany` on every table: one INSERT, so a taken key throws P2002
//     and none of the batch is kept; with `skipDuplicates` that row is
//     skipped instead.
//   - an `ItemTag` table (`itemTag`): the primary key `(itemId, tagId)`, no
//     `id` column, `findMany`, `createMany` (with `skipDuplicates`) and
//     `deleteMany`. `forgetTags` and `forgetItems` are its cascades.
//
// ── WHAT IT DOES NOT MODEL ──
//
//   - `update`, `orderBy` and `include`: no code calls them. Each throws, so
//     the first writer that needs one adds it here on purpose, with a test.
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
  /** The compound unique keys an `upsert` may name, by their Prisma name. */
  compoundUniques?: Record<string, readonly (keyof Row & string)[]>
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

  /** Apply an update payload to one row, with every constraint checked first. */
  function applyUpdate(row: Row, data: Data): void {
    const next: Record<string, unknown> = { ...(row as unknown as Record<string, unknown>) }
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      if (!(spec.columns as readonly string[]).includes(key)) {
        throw new ReferenceFakeUnsupportedError(`the column '${key}' in ${spec.model} update (it is not a column)`)
      }
      if (key === 'id' && value !== row.id) {
        throw new ReferenceFakeUnsupportedError(`a change of id on ${spec.model}`)
      }
      next[key] = copy(value)
    }
    if ((spec.columns as readonly string[]).includes('updatedAt') && data.updatedAt === undefined) {
      next.updatedAt = new Date()
    }
    const candidate = next as unknown as Row
    spec.check(candidate)
    const keys = spec.uniqueKeys(candidate)
    for (const other of state.rows) {
      if (other === row) continue
      const clash = keys.find((k) => spec.uniqueKeys(other).includes(k))
      if (clash) throw new ReferenceUniqueError(spec.model, clash)
    }
    Object.assign(row as object, next)
  }

  /** The `where` of an `upsert`: `id`, or ONE compound unique key with all its fields. */
  function uniqueWhere(where: Where): Where {
    const keys = Object.keys(where)
    if (keys.length === 1 && keys[0] === 'id' && typeof where.id === 'string') return where
    const name = keys[0]
    const fields = name === undefined ? undefined : spec.compoundUniques?.[name]
    const value = name === undefined ? undefined : (where[name] as Record<string, unknown> | undefined)
    if (keys.length !== 1 || !fields || !value || typeof value !== 'object') {
      throw new ReferenceFakeUnsupportedError(`an upsert where on ${spec.model} that is not id or one compound unique key`)
    }
    for (const field of fields) {
      if (typeof value[field] !== 'string') {
        throw new ReferenceFakeUnsupportedError(`the compound key ${name} on ${spec.model} without ${field}`)
      }
    }
    if (Object.keys(value).length !== fields.length) {
      throw new ReferenceFakeUnsupportedError(`an extra field in the compound key ${name} on ${spec.model}`)
    }
    return value
  }

  const unsupported = (method: string) => async () => {
    throw new ReferenceFakeUnsupportedError(`${spec.model}.${method}`)
  }

  const client = {
    findMany: async (args: { where?: Where; select?: Select } = {}) => {
      refuseUnknownOptions(spec.model, 'findMany', args, ['where', 'select'])
      return selectRows(args.where).map((row) => applySelect(row, args.select))
    },
    // `requireOwnRowOrUnclaimed` (lib/authz.ts) reads an own link by id with
    // these two (plan PR N1c-1).
    findFirst: async (args: { where?: Where; select?: Select } = {}) => {
      refuseUnknownOptions(spec.model, 'findFirst', args, ['where', 'select'])
      const row = selectRows(args.where)[0]
      return row ? applySelect(row, args.select) : null
    },
    findUnique: async (args: { where: Where; select?: Select }) => {
      refuseUnknownOptions(spec.model, 'findUnique', args, ['where', 'select'])
      const keys = Object.keys(args.where)
      if (keys.length !== 1 || keys[0] !== 'id' || typeof args.where.id !== 'string') {
        throw new ReferenceFakeUnsupportedError(`a findUnique on ${spec.model} by anything but id`)
      }
      const row = selectRows(args.where)[0]
      return row ? applySelect(row, args.select) : null
    },
    create: async (args: { data: Data; select?: Select }) => {
      refuseUnknownOptions(spec.model, 'create', args, ['data', 'select'])
      return applySelect(insert(args.data), args.select)
    },
    // Plan PR N1c-2 (the tag conversion and the imports). Without
    // `skipDuplicates` a taken key throws P2002 and NOTHING of the batch is
    // kept, as one INSERT in Postgres. With it, a row that breaks a unique key
    // (or the id) is skipped. A CHECK still throws.
    createMany: async (args: { data: Data[]; skipDuplicates?: boolean }) => {
      refuseUnknownOptions(spec.model, 'createMany', args, ['data', 'skipDuplicates'])
      const before = [...state.rows]
      let count = 0
      try {
        for (const data of args.data) {
          try {
            insert(data)
            count += 1
          } catch (err) {
            if (!(args.skipDuplicates && err instanceof ReferenceUniqueError)) throw err
          }
        }
      } catch (err) {
        state.rows = before
        throw err
      }
      return { count }
    },
    deleteMany: async (args: { where?: Where } = {}) => {
      refuseUnknownOptions(spec.model, 'deleteMany', args, ['where'])
      const gone = new Set(selectRows(args.where))
      state.rows = state.rows.filter((row) => !gone.has(row))
      return { count: gone.size }
    },
    update: unsupported('update'),
    upsert: async (args: { where: Where; create: Data; update: Data; select?: Select }) => {
      refuseUnknownOptions(spec.model, 'upsert', args, ['where', 'create', 'update', 'select'])
      if (!spec.compoundUniques) throw new ReferenceFakeUnsupportedError(`${spec.model}.upsert`)
      const found = selectRows(uniqueWhere(args.where))
      const row = found[0]
      if (row) {
        applyUpdate(row, args.update)
        return applySelect(row, args.select)
      }
      return applySelect(insert(args.create), args.select)
    },
    updateMany: async (args: { where?: Where; data: Data }) => {
      refuseUnknownOptions(spec.model, 'updateMany', args, ['where', 'data'])
      const rows = selectRows(args.where)
      for (const row of rows) applyUpdate(row, args.data)
      return { count: rows.length }
    },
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
    compoundUniques: { householdId_kind_key: ['householdId', 'kind', 'key'] },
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
    // The four unique indexes of the migration, by their Prisma names.
    compoundUniques: {
      householdId_nutrientKey_effectKey: ['householdId', 'nutrientKey', 'effectKey'],
      householdId_nutrientKey_effectId: ['householdId', 'nutrientKey', 'effectId'],
      householdId_nutrientId_effectKey: ['householdId', 'nutrientId', 'effectKey'],
      householdId_nutrientId_effectId: ['householdId', 'nutrientId', 'effectId'],
    },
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

  const itemTag = createItemTagTable()

  return {
    client: {
      referenceOverride: referenceOverride.client,
      nutrientEffect: nutrientEffect.client,
      itemNutrient: itemNutrient.client,
      itemTag: itemTag.client,
    },
    state: {
      referenceOverrides: referenceOverride.state,
      nutrientEffects: nutrientEffect.state,
      itemNutrients: itemNutrient.state,
      itemTags: itemTag.state,
    },
    /** ON DELETE CASCADE from `Tag`: its item links. */
    forgetTags(ids: Iterable<string>) {
      const gone = new Set(ids)
      itemTag.state.rows = itemTag.state.rows.filter((r) => !gone.has(r.tagId))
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
    /** ON DELETE CASCADE from `Item`: its item links and its tag links. */
    forgetItems(ids: Iterable<string>) {
      const gone = new Set(ids)
      itemNutrient.forget((r) => gone.has(r.itemId))
      itemTag.state.rows = itemTag.state.rows.filter((r) => !gone.has(r.itemId))
    },
  }
}

export type ReferenceFake = ReturnType<typeof createReferenceFake>

export interface ItemTagRow {
  itemId: string
  tagId: string
}

/**
 * `ItemTag` (plan PR N1c-2: `mergeTags` and `convertTagsToNutrients` move
 * and delete tag links). Its primary key is `(itemId, tagId)` and it has NO
 * `id` column, so it is not a `createTable` table: a write or a `select`
 * that names `id` throws, as Prisma refuses an unknown field.
 */
function createItemTagTable() {
  return createItemLinkTable<'tagId'>('ItemTag', 'tagId')
}

/** A row of an item link table: `itemId` and the other key. */
export type ItemLinkRow<K extends string> = { itemId: string } & Record<K, string>

/**
 * An item link table with the primary key `(itemId, otherKey)` and no `id`
 * column: `ItemTag` (`tagId`) and `ItemVendor` (`vendorId`). `findMany`,
 * `createMany` (with `skipDuplicates`) and `deleteMany`, with `where` keys
 * `itemId` and `otherKey` only (a string or `{ in: [...] }`). Shared, so the
 * bulk edit tests (issue #715) do not write a second copy.
 */
export function createItemLinkTable<K extends string>(model: string, otherKey: K) {
  type Row = ItemLinkRow<K>
  const state: { rows: Row[] } = { rows: [] }
  const SPEC: WhereSpec = { itemId: 'in', [otherKey]: 'in' }
  const COLUMNS = ['itemId', otherKey]
  const label = `referenceFake(${model})`
  const pick = (where: Where | undefined) => {
    checkWhere(label, where, SPEC)
    return state.rows.filter((row) =>
      Object.entries(where ?? {}).every(
        ([key, filter]) => filter === undefined || matchesValue((row as unknown as Where)[key], filter),
      ),
    )
  }
  const shape = (row: Row, select: Select): Record<string, unknown> => {
    if (select === undefined) return { ...row }
    const out: Record<string, unknown> = {}
    for (const [key, on] of Object.entries(select)) {
      if (!COLUMNS.includes(key)) throw new ReferenceFakeUnsupportedError(`select.${key} on ${model} (it is not a column)`)
      if (on === true) out[key] = (row as unknown as Record<string, unknown>)[key]
    }
    return out
  }
  const client = {
    findMany: async (args: { where?: Where; select?: Select } = {}) => {
      refuseUnknownOptions(model, 'findMany', args, ['where', 'select'])
      return pick(args.where).map((row) => shape(row, args.select))
    },
    createMany: async (args: { data: Data[]; skipDuplicates?: boolean }) => {
      refuseUnknownOptions(model, 'createMany', args, ['data', 'skipDuplicates'])
      const added: Row[] = []
      for (const data of args.data) {
        for (const key of Object.keys(data)) {
          if (!COLUMNS.includes(key)) throw new ReferenceFakeUnsupportedError(`the column '${key}' in ${model}.createMany`)
        }
        const row = { itemId: str(data, 'itemId', model), [otherKey]: str(data, otherKey, model) } as Row
        const taken = [...state.rows, ...added].some((r) => r.itemId === row.itemId && r[otherKey] === row[otherKey])
        if (taken) {
          if (args.skipDuplicates) continue
          throw new ReferenceUniqueError(model, `itemId,${otherKey}=${row.itemId},${row[otherKey]}`)
        }
        added.push(row)
      }
      state.rows.push(...added)
      return { count: added.length }
    },
    deleteMany: async (args: { where?: Where } = {}) => {
      refuseUnknownOptions(model, 'deleteMany', args, ['where'])
      const gone = new Set(pick(args.where))
      state.rows = state.rows.filter((row) => !gone.has(row))
      return { count: gone.size }
    },
  }
  return { state, client }
}
