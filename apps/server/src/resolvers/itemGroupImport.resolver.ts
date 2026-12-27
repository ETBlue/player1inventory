// The imports of interchangeable groups (plan PR G1b, task G1b.4; design
// docs/features/items/2026-12-26-interchangeable-groups-design.md 6.3).
//
// The web imports a backup file in this order: groups, then members, then
// group stock rows (the members need their group, the stock rows their group
// and location). Each pair of mutations follows the import rules of
// `import.resolver.ts`:
//
// - Household role `manager` first (`requireCatalogRole`), like every import.
// - Every id that names a row of ANOTHER household is FORBIDDEN, checked
//   before the first write, so a refused batch writes nothing.
// - A reference that does not resolve (a group or an item the household does
//   not have, a location that does not exist) is SKIPPED, and the rest lands.
//   An import never fails on one row.
// - A value no file this app writes can hold ("counts as" 0, a negative
//   target) refuses the whole batch.
// - A FIXED number of queries for reads and inserts, whatever the number of
//   rows (#728, #742). Production pays 150 to 250 ms per query. An upsert
//   that REPLACES a row writes it with one query each.
// - The live event is published after the writes, in `finally`, so a batch
//   that fails half way still tells other tabs about the rows it wrote.
//
// Each answer lists only the rows written. The web counts the skipped rows
// as "sent minus written" (design 6.3: "skipped with a count").
//
// Imports do not use the `baseUpdatedAt` guard: a backup file has no screen
// state to compare with. A replace import writes the file's values, as every
// other replace import does.

import { GraphQLError } from 'graphql'
import { type Context, requireAuth } from '../context.js'
import type {
  ItemGroup,
  ItemGroupInput,
  ItemGroupMemberImportInput,
  ItemGroupStockImportInput,
  Resolvers,
} from '../generated/graphql.js'
import {
  forbidden,
  locationIdsWithRole,
  requireCatalogIds,
  requireCatalogRole,
  requireOwnRowsOrUnclaimed,
} from '../lib/authz.js'
import { namesForWrite, unitNamesForWrite } from '../lib/catalogNames.js'
import { descriptionForWrite } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { publishChange, publishHouseholdChange } from '../lib/publishChange.js'
import {
  COUNTS_AS_NOT_POSITIVE,
  groupStockToGraphQL,
  groupToGraphQL,
  ITEM_GROUP_AMOUNT_NEGATIVE,
  MEMBER_ORDER,
  memberToGraphQL,
  type GroupRow,
  type GroupStockRow,
  type MemberRow,
} from './itemGroup.resolver.js'

type Strategy = 'skip' | 'replace'

function badInput(message: string, reason: string, extra: Record<string, unknown> = {}): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', reason, ...extra } })
}

/** The first row of each id (a file that repeats an id keeps the first). */
function firstOfEach<T>(rows: readonly T[], key: (row: T) => string): T[] {
  const seen = new Set<string>()
  return rows.filter((row) => {
    const k = key(row)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** The ids among `groupIds` that name a group of `householdId`. One query. */
async function ownGroupIdsOf(householdId: string, groupIds: readonly string[]): Promise<Set<string>> {
  if (groupIds.length === 0) return new Set()
  const rows = await prisma.itemGroup.findMany({
    where: { id: { in: [...groupIds] }, householdId },
    select: { id: true },
  })
  return new Set(rows.map((r) => r.id))
}

// ── Groups ──

async function importItemGroups(ctx: Context, input: readonly ItemGroupInput[], strategy: Strategy): Promise<ItemGroup[]> {
  requireAuth(ctx)
  const householdId = await requireCatalogRole(ctx, 'manager')
  const rows = firstOfEach(input, (r) => r.id)
  if (rows.length === 0) return []
  // Another household's id is FORBIDDEN, before the first write.
  const ownIds = await requireOwnRowsOrUnclaimed(ctx, 'itemGroup', rows.map((r) => r.id), householdId)

  // The stored maps of the household's own rows, for an old-style `name` or
  // `unit` on a replace (lib/catalogNames.ts). One query, only on replace.
  const stored = new Map<string, { names: unknown; unitNames: unknown }>()
  if (strategy === 'replace' && ownIds.size > 0) {
    const found = await prisma.itemGroup.findMany({ where: { id: { in: [...ownIds] }, householdId } })
    for (const row of found as GroupRow[]) stored.set(row.id, { names: row.names, unitNames: row.unitNames })
  }

  // Every row's data BEFORE the first write: a broken name refuses the batch.
  const prepared = rows.map((row) => {
    const before = stored.get(row.id)
    const nameData = namesForWrite({ names: row.names, name: row.name, stored: before?.names })
    if (!nameData) throw badInput('A group needs a name.', 'NAME_REQUIRED', { groupId: row.id })
    return {
      row,
      data: {
        ...nameData,
        ...descriptionForWrite({ description: row.description }),
        ...(unitNamesForWrite('unit', { names: row.unitNames, name: row.unit, stored: before?.unitNames }) ?? {}),
      },
    }
  })

  const toCreate = prepared.filter((p) => !ownIds.has(p.row.id))
  const toReplace = strategy === 'replace' ? prepared.filter((p) => ownIds.has(p.row.id)) : []
  let changed = false
  try {
    if (toCreate.length > 0) {
      // `skipDuplicates`: a row another import wrote in the same moment is
      // skipped, not a failure.
      const { count } = await prisma.itemGroup.createMany({
        data: toCreate.map((p) => ({ id: p.row.id, ...p.data, householdId })),
        skipDuplicates: true,
      })
      if (count > 0) changed = true
    }
    for (const p of toReplace) {
      // `householdId` in the `where`, never in `data`: an import never moves
      // a row to another household.
      const { count } = await prisma.itemGroup.updateMany({ where: { id: p.row.id, householdId }, data: p.data })
      if (count > 0) changed = true
    }
  } finally {
    if (changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
  }

  // The closing read, two queries. Only the rows this call wrote.
  const writtenIds = [...toCreate, ...toReplace].map((p) => p.row.id)
  if (writtenIds.length === 0) return []
  const groups = (await prisma.itemGroup.findMany({ where: { id: { in: writtenIds }, householdId } })) as GroupRow[]
  const members = (await prisma.itemGroupMember.findMany({
    where: { groupId: { in: writtenIds } },
    orderBy: [...MEMBER_ORDER],
  })) as MemberRow[]
  const byId = new Map(groups.map((g) => [g.id, g]))
  return writtenIds.flatMap((id) => {
    const group = byId.get(id)
    return group ? [groupToGraphQL(group, members.filter((m) => m.groupId === id))] : []
  })
}

// ── Members ──

async function importItemGroupMembers(
  ctx: Context,
  input: readonly ItemGroupMemberImportInput[],
  strategy: Strategy,
) {
  requireAuth(ctx)
  const householdId = await requireCatalogRole(ctx, 'manager')
  if (input.length === 0) return []
  const bad = input.filter((r) => !(Number.isFinite(r.countsAs) && r.countsAs > 0)).map((r) => r.itemId)
  if (bad.length > 0) {
    throw badInput('"Counts as" must be a number above 0.', COUNTS_AS_NOT_POSITIVE, { itemIds: bad })
  }
  // An item is in at most one group: the first row of an item wins.
  const rows = firstOfEach(input, (r) => r.itemId)
  const groupIds = [...new Set(rows.map((r) => r.groupId))]
  // Another household's group is FORBIDDEN; a group no row holds is let
  // through here and skipped below.
  await requireCatalogIds(ctx, householdId, 'itemGroup', groupIds, { missing: 'allow' })
  const ownGroups = await ownGroupIdsOf(householdId, groupIds)

  // The household's items, and which are consumable (lib/consumable.ts: a
  // member must be). An item of another household, or of no row, is skipped.
  const itemIds = [...new Set(rows.map((r) => r.itemId))]
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, householdId },
    select: { id: true, consumable: true },
  })
  const usable = new Set(items.filter((i) => i.consumable !== false).map((i) => i.id))

  // Where each item is a member today, in one query.
  const existing = (await prisma.itemGroupMember.findMany({
    where: { itemId: { in: [...usable] }, group: { householdId } },
  })) as MemberRow[]
  const groupOfItem = new Map(existing.map((m) => [m.itemId, m.groupId]))

  const toCreate: ItemGroupMemberImportInput[] = []
  const toReplace: ItemGroupMemberImportInput[] = []
  for (const row of rows) {
    if (!ownGroups.has(row.groupId) || !usable.has(row.itemId)) continue
    const current = groupOfItem.get(row.itemId)
    if (current === undefined) toCreate.push(row)
    else if (current === row.groupId && strategy === 'replace') toReplace.push(row)
    // Else: already in this group (create keeps it), or in ANOTHER group
    // (Q4: skipped, never moved by an import).
  }

  let changed = false
  try {
    if (toCreate.length > 0) {
      // `skipDuplicates`: the unique `itemId` skips an item another write put
      // in a group in the same moment.
      const { count } = await prisma.itemGroupMember.createMany({
        data: toCreate.map((r) => ({ groupId: r.groupId, itemId: r.itemId, countsAs: r.countsAs, order: r.order ?? 0 })),
        skipDuplicates: true,
      })
      if (count > 0) changed = true
    }
    for (const row of toReplace) {
      const { count } = await prisma.itemGroupMember.updateMany({
        where: { groupId: row.groupId, itemId: row.itemId },
        data: { countsAs: row.countsAs, ...(row.order != null ? { order: row.order } : {}) },
      })
      if (count > 0) changed = true
    }
  } finally {
    if (changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
  }

  const written = [...toCreate, ...toReplace]
  if (written.length === 0) return []
  const after = (await prisma.itemGroupMember.findMany({
    where: { itemId: { in: written.map((r) => r.itemId) }, group: { householdId } },
  })) as MemberRow[]
  const byItem = new Map(after.map((m) => [m.itemId, m]))
  return written.flatMap((row) => {
    const member = byItem.get(row.itemId)
    return member && member.groupId === row.groupId ? [memberToGraphQL(member)] : []
  })
}

// ── Group stock rows ──

async function importItemGroupStocks(
  ctx: Context,
  input: readonly ItemGroupStockImportInput[],
  strategy: Strategy,
) {
  requireAuth(ctx)
  const householdId = await requireCatalogRole(ctx, 'manager')
  if (input.length === 0) return []
  for (const row of input) {
    for (const field of ['targetQuantity', 'refillThreshold'] as const) {
      if (!(Number.isFinite(row[field]) && row[field] >= 0)) {
        throw badInput(`${field} must be a number of 0 or more.`, ITEM_GROUP_AMOUNT_NEGATIVE, { field, id: row.id })
      }
    }
  }
  const rows = firstOfEach(input, (r) => r.id)

  // The groups: another household's is FORBIDDEN; a missing one is skipped.
  const groupIds = [...new Set(rows.map((r) => r.groupId))]
  await requireCatalogIds(ctx, householdId, 'itemGroup', groupIds, { missing: 'allow' })
  const ownGroups = await ownGroupIdsOf(householdId, groupIds)

  // The locations: the write role there (`participant`), as for
  // `bulkUpsertItemStocks`. A location of the household where the caller is
  // below `participant`, or of another household, is FORBIDDEN. A location
  // no row holds is skipped (design 6.3).
  const writable = new Set(await locationIdsWithRole(ctx, 'participant', { householdId }))
  const otherLocations = [...new Set(rows.map((r) => r.locationId))].filter((id) => !writable.has(id))
  if (otherLocations.length > 0) {
    // UNSCOPED on purpose, only `id`: "is this id held by any row".
    const taken = await prisma.location.findMany({ where: { id: { in: otherLocations } }, select: { id: true } })
    if (taken.length > 0) throw forbidden()
  }

  // The row ids: a stored row with the id must be one the caller may write
  // (a group of the household, at a writable location). Otherwise an import
  // could take over another household's row.
  const ids = rows.map((r) => r.id)
  const takenRows = await prisma.itemGroupStock.findMany({ where: { id: { in: ids } }, select: { id: true } })
  const ownById = new Map<string, GroupStockRow>()
  if (takenRows.length > 0) {
    const own = (await prisma.itemGroupStock.findMany({
      where: { id: { in: takenRows.map((r) => r.id) }, locationId: { in: [...writable] }, group: { householdId } },
    })) as GroupStockRow[]
    for (const row of own) ownById.set(row.id, row)
    if (takenRows.some((r) => !ownById.has(r.id))) throw forbidden()
  }

  // The rows each (group, location) pair has today, in one query.
  const usable = rows.filter((r) => ownGroups.has(r.groupId) && writable.has(r.locationId))
  const pairs = usable.length
    ? ((await prisma.itemGroupStock.findMany({
        where: {
          groupId: { in: [...new Set(usable.map((r) => r.groupId))] },
          locationId: { in: [...new Set(usable.map((r) => r.locationId))] },
        },
      })) as GroupStockRow[])
    : []
  const pairKey = (groupId: string, locationId: string) => `${groupId}\u0000${locationId}`
  const byPair = new Map(pairs.map((p) => [pairKey(p.groupId, p.locationId), p]))

  const toCreate: ItemGroupStockImportInput[] = []
  const toReplace: { id: string; row: ItemGroupStockImportInput }[] = []
  const seenPairs = new Set<string>()
  for (const row of usable) {
    const key = pairKey(row.groupId, row.locationId)
    if (seenPairs.has(key)) continue
    seenPairs.add(key)
    const stored = byPair.get(key)
    if (stored) {
      if (strategy === 'replace') toReplace.push({ id: stored.id, row })
      continue
    }
    // A stored row with this id but another pair: a broken file. Skipped.
    if (ownById.has(row.id)) continue
    toCreate.push(row)
  }

  const touched = new Set<string>()
  try {
    if (toCreate.length > 0) {
      const { count } = await prisma.itemGroupStock.createMany({
        data: toCreate.map((r) => ({
          id: r.id,
          groupId: r.groupId,
          locationId: r.locationId,
          isActive: r.isActive ?? true,
          targetQuantity: r.targetQuantity,
          refillThreshold: r.refillThreshold,
        })),
        skipDuplicates: true,
      })
      if (count > 0) for (const r of toCreate) touched.add(r.locationId)
    }
    for (const { id, row } of toReplace) {
      await prisma.itemGroupStock.update({
        where: { id },
        data: {
          ...(row.isActive != null ? { isActive: row.isActive } : {}),
          targetQuantity: row.targetQuantity,
          refillThreshold: row.refillThreshold,
        },
      })
      touched.add(row.locationId)
    }
  } finally {
    if (touched.size > 0) {
      await publishChange(
        ctx,
        ['STOCK'],
        [...touched].sort().map((locationId) => ({ locationId, householdId })),
      )
    }
  }

  const writtenIds = [...toCreate.map((r) => r.id), ...toReplace.map((r) => r.id)]
  if (writtenIds.length === 0) return []
  const after = (await prisma.itemGroupStock.findMany({ where: { id: { in: writtenIds } } })) as GroupStockRow[]
  const byId = new Map(after.map((r) => [r.id, r]))
  return writtenIds.flatMap((id) => {
    const row = byId.get(id)
    return row ? [groupStockToGraphQL(row)] : []
  })
}

export const itemGroupImportResolvers: Pick<Resolvers, 'Mutation'> = {
  Mutation: {
    bulkCreateItemGroups: (_, { itemGroups }, ctx) => importItemGroups(ctx, itemGroups, 'skip'),
    bulkUpsertItemGroups: (_, { itemGroups }, ctx) => importItemGroups(ctx, itemGroups, 'replace'),
    bulkCreateItemGroupMembers: (_, { members }, ctx) => importItemGroupMembers(ctx, members, 'skip'),
    bulkUpsertItemGroupMembers: (_, { members }, ctx) => importItemGroupMembers(ctx, members, 'replace'),
    bulkCreateItemGroupStocks: (_, { itemGroupStocks }, ctx) => importItemGroupStocks(ctx, itemGroupStocks, 'skip'),
    bulkUpsertItemGroupStocks: (_, { itemGroupStocks }, ctx) => importItemGroupStocks(ctx, itemGroupStocks, 'replace'),
  },
}
