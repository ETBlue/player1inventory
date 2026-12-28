// A stateful Prisma double for the interchangeable group models (plan PR
// G1a): `ItemGroup`, `ItemGroupMember`, `ItemGroupStock` and
// `RecipeGroupLine`. It models the constraints of migration
// 20261229000000_add_item_groups, so a unit test meets them here:
//
//   - `ItemGroupMember`: the primary key (groupId, itemId) and the unique
//     `itemId` (an item is in at most one group), both with P2002; the CHECK
//     "countsAs" > 0;
//   - `ItemGroupStock`: the unique (groupId, locationId) with P2002; the
//     CHECKs on "targetQuantity" and "refillThreshold" (>= 0); `{ increment }`
//     on both numbers;
//   - `RecipeGroupLine`: the primary key (recipeId, groupId) with P2002; the
//     CHECK "defaultAmount" > 0;
//   - `@updatedAt` on every write, from a clock that always moves forward (so
//     two writes in one millisecond still get different times, and the race
//     guard can be tested);
//   - the cascades: a group delete takes its members, stock rows and recipe
//     lines; `forgetItems(ids)` (an item delete) takes the items' member rows;
//     `forgetLocations(ids)` (a location delete) takes their group stock rows;
//     `forgetRecipes(ids)` their recipe lines;
//   - `where` key by key; an unknown key or filter shape throws
//     (`whereKeys.ts`). Every read returns a COPY. `select` is not applied
//     (every column comes back), `orderBy` is applied for the shapes the code
//     uses.
//
// It does NOT model `upsert` on any of the four (the guarded writes must never
// upsert; each throws), nor the foreign keys on a write: tests seed rows that
// exist.

import { checkWhere, type WhereSpec } from './whereKeys.js'

export interface ItemGroupRow {
  id: string
  name: string
  names: Record<string, string>
  description: string | null
  unit: string | null
  unitNames: Record<string, string>
  householdId: string
  createdAt: Date
  updatedAt: Date
}

export interface ItemGroupMemberRow {
  groupId: string
  itemId: string
  countsAs: number
  order: number
  updatedAt: Date
}

export interface ItemGroupStockRow {
  id: string
  groupId: string
  locationId: string
  isActive: boolean
  targetQuantity: number
  refillThreshold: number
  createdAt: Date
  updatedAt: Date
}

export interface RecipeGroupLineRow {
  recipeId: string
  groupId: string
  defaultAmount: number
  order: number
}

/** P2002: a unique key or a primary key is taken. */
export class ItemGroupUniqueError extends Error {
  code = 'P2002'
  meta: { target: string[] }
  constructor(model: string, key: string[]) {
    super(`Unique constraint failed on ${model} (${key.join(', ')})`)
    this.meta = { target: key }
  }
}

/** A CHECK constraint refused the row (Postgres 23514). */
export class ItemGroupCheckError extends Error {
  code = '23514'
  constructor(constraint: string) {
    super(`new row violates check constraint "${constraint}"`)
  }
}

type Where = Record<string, unknown>
type Data = Record<string, unknown>

const GROUP_WHERE: WhereSpec = { id: 'in', householdId: 'equals', updatedAt: 'dateCompare' }
const MEMBER_KEY: WhereSpec = { groupId: 'equals', itemId: 'in', updatedAt: 'dateCompare' }
const MEMBER_WHERE: WhereSpec = {
  groupId: 'in',
  itemId: 'in',
  updatedAt: 'dateCompare',
  group: { nested: { householdId: 'equals' } },
  groupId_itemId: { nested: { groupId: 'equals', itemId: 'equals' } },
  OR: { or: MEMBER_KEY },
}
const STOCK_WHERE: WhereSpec = {
  id: 'in',
  groupId: 'in',
  locationId: 'in',
  updatedAt: 'dateCompare',
  targetQuantity: 'number',
  group: { nested: { householdId: 'equals' } },
  groupId_locationId: { nested: { groupId: 'equals', locationId: 'equals' } },
}
const LINE_WHERE: WhereSpec = {
  groupId: 'in',
  recipeId: 'in',
  group: { nested: { householdId: 'equals' } },
  recipe: { nested: { householdId: 'equals' } },
}

function refuse(detail: string): never {
  throw new Error(`itemGroupFake does not model ${detail}. Add it on purpose, with a test.`)
}

function idsOf(filter: unknown): string[] {
  if (typeof filter === 'string') return [filter]
  return (filter as { in: string[] }).in
}

function dateMatches(value: Date, filter: unknown): boolean {
  if (filter instanceof Date) return value.getTime() === filter.getTime()
  const f = filter as { lt?: Date; lte?: Date }
  if (f.lt) return value.getTime() < f.lt.getTime()
  if (f.lte) return value.getTime() <= f.lte.getTime()
  return true
}

function numberMatches(value: number, filter: unknown): boolean {
  if (typeof filter === 'number') return value === filter
  const f = filter as { gt?: number; gte?: number; lt?: number; lte?: number }
  if (f.gt !== undefined && !(value > f.gt)) return false
  if (f.gte !== undefined && !(value >= f.gte)) return false
  if (f.lt !== undefined && !(value < f.lt)) return false
  if (f.lte !== undefined && !(value <= f.lte)) return false
  return true
}

export interface ItemGroupFakeOptions {
  /** The household of a recipe, for `recipe: { householdId }`. */
  recipeHousehold?: (recipeId: string) => string | undefined
}

export function createItemGroupFake(options: ItemGroupFakeOptions = {}) {
  const state = {
    groups: [] as ItemGroupRow[],
    members: [] as ItemGroupMemberRow[],
    stocks: [] as ItemGroupStockRow[],
    lines: [] as RecipeGroupLineRow[],
    seq: 0,
    clock: Date.parse('2026-12-28T00:00:00.000Z'),
  }

  /** A time after every time this fake handed out before. */
  function tick(): Date {
    state.clock = Math.max(state.clock + 1, Date.now())
    return new Date(state.clock)
  }

  const householdOfGroup = (groupId: string) => state.groups.find((g) => g.id === groupId)?.householdId

  function groupMatches(row: ItemGroupRow, where: Where): boolean {
    for (const [key, filter] of Object.entries(where)) {
      if (filter === undefined) continue
      if (key === 'id' && !idsOf(filter).includes(row.id)) return false
      if (key === 'householdId' && row.householdId !== filter) return false
      if (key === 'updatedAt' && !dateMatches(row.updatedAt, filter)) return false
    }
    return true
  }

  function memberMatches(row: ItemGroupMemberRow, where: Where): boolean {
    for (const [key, filter] of Object.entries(where)) {
      if (filter === undefined) continue
      if (key === 'groupId' && !idsOf(filter).includes(row.groupId)) return false
      if (key === 'itemId' && !idsOf(filter).includes(row.itemId)) return false
      if (key === 'updatedAt' && !dateMatches(row.updatedAt, filter)) return false
      if (key === 'group' && householdOfGroup(row.groupId) !== (filter as Where).householdId) return false
      if (key === 'groupId_itemId') {
        const k = filter as { groupId: string; itemId: string }
        if (row.groupId !== k.groupId || row.itemId !== k.itemId) return false
      }
      if (key === 'OR' && !(filter as Where[]).some((w) => memberMatches(row, w))) return false
    }
    return true
  }

  function stockMatches(row: ItemGroupStockRow, where: Where): boolean {
    for (const [key, filter] of Object.entries(where)) {
      if (filter === undefined) continue
      if (key === 'id' && !idsOf(filter).includes(row.id)) return false
      if (key === 'groupId' && !idsOf(filter).includes(row.groupId)) return false
      if (key === 'locationId' && !idsOf(filter).includes(row.locationId)) return false
      if (key === 'updatedAt' && !dateMatches(row.updatedAt, filter)) return false
      if (key === 'targetQuantity' && !numberMatches(row.targetQuantity, filter)) return false
      if (key === 'group' && householdOfGroup(row.groupId) !== (filter as Where).householdId) return false
      if (key === 'groupId_locationId') {
        const k = filter as { groupId: string; locationId: string }
        if (row.groupId !== k.groupId || row.locationId !== k.locationId) return false
      }
    }
    return true
  }

  function lineMatches(row: RecipeGroupLineRow, where: Where): boolean {
    for (const [key, filter] of Object.entries(where)) {
      if (filter === undefined) continue
      if (key === 'groupId' && !idsOf(filter).includes(row.groupId)) return false
      if (key === 'recipeId' && !idsOf(filter).includes(row.recipeId)) return false
      if (key === 'group' && householdOfGroup(row.groupId) !== (filter as Where).householdId) return false
      if (key === 'recipe') {
        if (!options.recipeHousehold) refuse("`recipe: { householdId }` without the recipeHousehold option")
        if (options.recipeHousehold(row.recipeId) !== (filter as Where).householdId) return false
      }
    }
    return true
  }

  function checkCountsAs(value: unknown) {
    if (value !== undefined && !((value as number) > 0)) throw new ItemGroupCheckError('ItemGroupMember_countsAs_positive')
  }

  function insertMember(data: Data) {
    checkCountsAs(data.countsAs)
    if (typeof data.countsAs !== 'number') refuse('a member with no countsAs')
    const groupId = data.groupId as string
    const itemId = data.itemId as string
    if (state.members.some((m) => m.groupId === groupId && m.itemId === itemId)) {
      throw new ItemGroupUniqueError('ItemGroupMember', ['groupId', 'itemId'])
    }
    if (state.members.some((m) => m.itemId === itemId)) throw new ItemGroupUniqueError('ItemGroupMember', ['itemId'])
    const row: ItemGroupMemberRow = {
      groupId,
      itemId,
      countsAs: data.countsAs as number,
      order: (data.order as number | undefined) ?? 0,
      updatedAt: (data.updatedAt as Date | undefined) ?? tick(),
    }
    state.members.push(row)
    return row
  }

  function applyNumber(current: number, value: unknown): number {
    if (value === undefined) return current
    if (typeof value === 'number') return value
    return current + (value as { increment: number }).increment
  }

  function checkStock(row: { targetQuantity: number; refillThreshold: number }) {
    if (row.targetQuantity < 0) throw new ItemGroupCheckError('ItemGroupStock_targetQuantity_not_negative')
    if (row.refillThreshold < 0) throw new ItemGroupCheckError('ItemGroupStock_refillThreshold_not_negative')
  }

  function insertStock(data: Data) {
    const groupId = data.groupId as string
    const locationId = data.locationId as string
    if (state.stocks.some((s) => s.groupId === groupId && s.locationId === locationId)) {
      throw new ItemGroupUniqueError('ItemGroupStock', ['groupId', 'locationId'])
    }
    const id = (data.id as string | undefined) ?? `igs_${++state.seq}`
    if (state.stocks.some((s) => s.id === id)) throw new ItemGroupUniqueError('ItemGroupStock', ['id'])
    const now = tick()
    const row: ItemGroupStockRow = {
      id,
      groupId,
      locationId,
      isActive: (data.isActive as boolean | undefined) ?? true,
      targetQuantity: (data.targetQuantity as number | undefined) ?? 0,
      refillThreshold: (data.refillThreshold as number | undefined) ?? 0,
      createdAt: now,
      updatedAt: (data.updatedAt as Date | undefined) ?? now,
    }
    checkStock(row)
    state.stocks.push(row)
    return row
  }

  function updateStock(row: ItemGroupStockRow, data: Data) {
    for (const key of Object.keys(data)) {
      if (!['isActive', 'targetQuantity', 'refillThreshold', 'updatedAt'].includes(key)) refuse(`an ItemGroupStock write to '${key}'`)
    }
    const next = {
      targetQuantity: applyNumber(row.targetQuantity, data.targetQuantity),
      refillThreshold: applyNumber(row.refillThreshold, data.refillThreshold),
    }
    checkStock(next)
    row.targetQuantity = next.targetQuantity
    row.refillThreshold = next.refillThreshold
    if (data.isActive !== undefined) row.isActive = data.isActive as boolean
    row.updatedAt = tick()
  }

  function deleteGroups(ids: Set<string>) {
    state.groups = state.groups.filter((g) => !ids.has(g.id))
    state.members = state.members.filter((m) => !ids.has(m.groupId))
    state.stocks = state.stocks.filter((s) => !ids.has(s.groupId))
    state.lines = state.lines.filter((l) => !ids.has(l.groupId))
  }

  const copy = <T>(row: T): T => structuredClone(row)

  const sortMembers = (rows: ItemGroupMemberRow[], orderBy: unknown) => {
    if (orderBy === undefined) return rows
    return [...rows].sort((a, b) => a.groupId.localeCompare(b.groupId) || a.order - b.order || a.itemId.localeCompare(b.itemId))
  }

  const client = {
    itemGroup: {
      findFirst: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(ItemGroup)', where, GROUP_WHERE)
        const row = state.groups.find((g) => groupMatches(g, where))
        return row ? copy(row) : null
      },
      findMany: async ({ where = {}, orderBy }: { where?: Where; orderBy?: unknown } = {}) => {
        checkWhere('itemGroupFake(ItemGroup)', where, GROUP_WHERE)
        const rows = state.groups.filter((g) => groupMatches(g, where))
        if (orderBy !== undefined) rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
        return rows.map(copy)
      },
      createMany: async ({ data, skipDuplicates }: { data: Data[]; skipDuplicates?: boolean }) => {
        // All rows or none, as one SQL statement is. `skipDuplicates` skips
        // a row whose id is taken.
        const before = structuredClone(state.groups)
        let count = 0
        try {
          for (const row of data) {
            if (skipDuplicates && state.groups.some((g) => g.id === row.id)) continue
            await client.itemGroup.create({ data: row })
            count++
          }
        } catch (err) {
          state.groups = before
          throw err
        }
        return { count }
      },
      create: async ({ data }: { data: Data }) => {
        if (typeof data.householdId !== 'string') refuse('a group with no householdId')
        if (typeof data.name !== 'string') refuse('a group with no name')
        const id = (data.id as string | undefined) ?? `ig_${++state.seq}`
        if (state.groups.some((g) => g.id === id)) throw new ItemGroupUniqueError('ItemGroup', ['id'])
        const now = tick()
        const row: ItemGroupRow = {
          id,
          name: data.name as string,
          names: (data.names as Record<string, string> | undefined) ?? {},
          description: (data.description as string | null | undefined) ?? null,
          unit: (data.unit as string | null | undefined) ?? null,
          unitNames: (data.unitNames as Record<string, string> | undefined) ?? {},
          householdId: data.householdId as string,
          createdAt: now,
          updatedAt: now,
        }
        state.groups.push(row)
        return copy(row)
      },
      updateMany: async ({ where = {}, data }: { where?: Where; data: Data }) => {
        checkWhere('itemGroupFake(ItemGroup)', where, GROUP_WHERE)
        for (const key of Object.keys(data)) {
          if (!['name', 'names', 'description', 'unit', 'unitNames', 'updatedAt'].includes(key)) refuse(`an ItemGroup write to '${key}'`)
        }
        const rows = state.groups.filter((g) => groupMatches(g, where))
        for (const row of rows) {
          Object.assign(row, data)
          row.updatedAt = tick()
        }
        return { count: rows.length }
      },
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(ItemGroup)', where, GROUP_WHERE)
        const ids = new Set(state.groups.filter((g) => groupMatches(g, where)).map((g) => g.id))
        deleteGroups(ids)
        return { count: ids.size }
      },
      update: () => refuse('itemGroup.update (the guarded write is updateMany)'),
      upsert: () => refuse('itemGroup.upsert (a guarded row is never upserted)'),
    },
    itemGroupMember: {
      findUnique: async ({ where }: { where: Where }) => {
        checkWhere('itemGroupFake(ItemGroupMember)', where, MEMBER_WHERE)
        const row = state.members.find((m) => memberMatches(m, where))
        return row ? copy(row) : null
      },
      findMany: async ({ where = {}, orderBy }: { where?: Where; orderBy?: unknown } = {}) => {
        checkWhere('itemGroupFake(ItemGroupMember)', where, MEMBER_WHERE)
        return sortMembers(state.members.filter((m) => memberMatches(m, where)), orderBy).map(copy)
      },
      createMany: async ({ data, skipDuplicates }: { data: Data[]; skipDuplicates?: boolean }) => {
        // All rows or none, as one SQL statement is. `skipDuplicates` skips a
        // row that hits the primary key or the unique `itemId`.
        const before = structuredClone(state.members)
        let count = 0
        try {
          for (const row of data) {
            if (skipDuplicates && state.members.some((m) => m.itemId === row.itemId)) continue
            insertMember(row)
            count++
          }
        } catch (err) {
          state.members = before
          throw err
        }
        return { count }
      },
      create: async ({ data }: { data: Data }) => copy(insertMember(data)),
      updateMany: async ({ where = {}, data }: { where?: Where; data: Data }) => {
        checkWhere('itemGroupFake(ItemGroupMember)', where, MEMBER_WHERE)
        for (const key of Object.keys(data)) {
          if (!['countsAs', 'order', 'updatedAt'].includes(key)) refuse(`an ItemGroupMember write to '${key}'`)
        }
        checkCountsAs(data.countsAs)
        const rows = state.members.filter((m) => memberMatches(m, where))
        for (const row of rows) {
          if (data.countsAs !== undefined) row.countsAs = data.countsAs as number
          if (data.order !== undefined) row.order = data.order as number
          row.updatedAt = tick()
        }
        return { count: rows.length }
      },
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(ItemGroupMember)', where, MEMBER_WHERE)
        const before = state.members.length
        state.members = state.members.filter((m) => !memberMatches(m, where))
        return { count: before - state.members.length }
      },
      update: () => refuse('itemGroupMember.update (the guarded write is updateMany)'),
      upsert: () => refuse('itemGroupMember.upsert (a guarded row is never upserted)'),
    },
    itemGroupStock: {
      findUnique: async ({ where }: { where: Where }) => {
        checkWhere('itemGroupFake(ItemGroupStock)', where, STOCK_WHERE)
        const row = state.stocks.find((s) => stockMatches(s, where))
        return row ? copy(row) : null
      },
      findMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(ItemGroupStock)', where, STOCK_WHERE)
        return state.stocks.filter((s) => stockMatches(s, where)).map(copy)
      },
      create: async ({ data }: { data: Data }) => copy(insertStock(data)),
      createMany: async ({ data, skipDuplicates }: { data: Data[]; skipDuplicates?: boolean }) => {
        // `skipDuplicates` skips a row that hits the id or the unique
        // (groupId, locationId).
        const before = structuredClone(state.stocks)
        let count = 0
        try {
          for (const row of data) {
            if (
              skipDuplicates &&
              state.stocks.some((s) => s.id === row.id || (s.groupId === row.groupId && s.locationId === row.locationId))
            ) {
              continue
            }
            insertStock(row)
            count++
          }
        } catch (err) {
          state.stocks = before
          throw err
        }
        return { count }
      },
      // A plain update by id, for the "move the targets" increments. The
      // guarded save uses `updateMany` with `updatedAt`.
      update: async ({ where, data }: { where: Where; data: Data }) => {
        checkWhere('itemGroupFake(ItemGroupStock)', where, STOCK_WHERE)
        const row = state.stocks.find((s) => stockMatches(s, where))
        if (!row) throw Object.assign(new Error('ItemGroupStock not found'), { code: 'P2025' })
        updateStock(row, data)
        return copy(row)
      },
      updateMany: async ({ where = {}, data }: { where?: Where; data: Data }) => {
        checkWhere('itemGroupFake(ItemGroupStock)', where, STOCK_WHERE)
        const rows = state.stocks.filter((s) => stockMatches(s, where))
        for (const row of rows) updateStock(row, data)
        return { count: rows.length }
      },
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(ItemGroupStock)', where, STOCK_WHERE)
        const before = state.stocks.length
        state.stocks = state.stocks.filter((s) => !stockMatches(s, where))
        return { count: before - state.stocks.length }
      },
      upsert: () => refuse('itemGroupStock.upsert (a guarded row is never upserted)'),
    },
    recipeGroupLine: {
      findMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(RecipeGroupLine)', where, LINE_WHERE)
        return state.lines.filter((l) => lineMatches(l, where)).map(copy)
      },
      createMany: async ({ data, skipDuplicates }: { data: Data[]; skipDuplicates?: boolean }) => {
        // All rows or none, as one SQL statement is. The primary key
        // (recipeId, groupId) throws P2002, or skips the row with
        // `skipDuplicates`.
        const before = structuredClone(state.lines)
        let count = 0
        try {
          for (const row of data) {
            const line = {
              recipeId: row.recipeId as string,
              groupId: row.groupId as string,
              defaultAmount: row.defaultAmount as number,
              order: (row.order as number | undefined) ?? 0,
            }
            if (!(line.defaultAmount > 0)) throw new ItemGroupCheckError('RecipeGroupLine_defaultAmount_positive')
            if (state.lines.some((l) => l.recipeId === line.recipeId && l.groupId === line.groupId)) {
              if (skipDuplicates) continue
              throw new ItemGroupUniqueError('RecipeGroupLine', ['recipeId', 'groupId'])
            }
            state.lines.push(line)
            count++
          }
        } catch (err) {
          state.lines = before
          throw err
        }
        return { count }
      },
      deleteMany: async ({ where = {} }: { where?: Where } = {}) => {
        checkWhere('itemGroupFake(RecipeGroupLine)', where, LINE_WHERE)
        const before = state.lines.length
        state.lines = state.lines.filter((l) => !lineMatches(l, where))
        return { count: before - state.lines.length }
      },
    },
  }

  /** A recipe line, seeded by a test. */
  function addLine(row: Omit<RecipeGroupLineRow, 'order'> & { order?: number }) {
    if (!(row.defaultAmount > 0)) throw new ItemGroupCheckError('RecipeGroupLine_defaultAmount_positive')
    state.lines.push({ order: 0, ...row })
  }

  /** ON DELETE CASCADE from `Item`: the items' member rows go. */
  function forgetItems(itemIds: readonly string[]) {
    state.members = state.members.filter((m) => !itemIds.includes(m.itemId))
  }

  /** ON DELETE CASCADE from `Location`: the locations' group stock rows go. */
  function forgetLocations(locationIds: readonly string[]) {
    state.stocks = state.stocks.filter((s) => !locationIds.includes(s.locationId))
  }

  /** ON DELETE CASCADE from `Recipe`: the recipes' group lines go. */
  function forgetRecipes(recipeIds: readonly string[]) {
    state.lines = state.lines.filter((l) => !recipeIds.includes(l.recipeId))
  }

  /** ON DELETE CASCADE from `Household`: its groups and everything under them. */
  function forgetHouseholds(householdIds: readonly string[]) {
    deleteGroups(new Set(state.groups.filter((g) => householdIds.includes(g.householdId)).map((g) => g.id)))
  }

  function reset() {
    state.groups = []
    state.members = []
    state.stocks = []
    state.lines = []
    state.seq = 0
  }

  return { state, client, tick, addLine, forgetItems, forgetLocations, forgetRecipes, forgetHouseholds, reset }
}

export type ItemGroupFake = ReturnType<typeof createItemGroupFake>
