// The two nutrient imports, `bulkCreateNutrientData` (strategy `skip`) and
// `bulkUpsertNutrientData` (strategy `replace`) (catalog templates design
// 2026-12-10, 10.14; plan PR N1c-2, task N1c.5). 24 import mutations become 26.
//
// | Step | A row that fails it |
// |---|---|
// | 1. `requireCatalogRole(ctx, 'manager')` (the import role gate) | FORBIDDEN, before any read |
// | 2. names (`namesForWrite`), texts (1000 code points), a field of another kind | the whole call is BAD_USER_INPUT |
// | 2. a broken link | DROPPED, the row is written (`forImport`) |
// | 2. a built-in key this server does not know (a file from a newer app) | SKIPPED, counted in `unknownKeys` |
// | 2. a ref that is not 'b:<key>' or 'h:<id>'; an invalid unit, basis or amount | SKIPPED; the field is dropped (null) |
// | 3. an id another household holds (`requireOwnRowOrUnclaimed`) | the whole call is FORBIDDEN |
// | 4. an own nutrient, effect or item that is not a row of the household | SKIPPED (the import rule for an attached id) |
// | 4. a taken id or key | `skip`: SKIPPED; `replace`: the stored row is replaced |
//
// The five lists are written in the order of `NutrientDataInput`, in ONE
// transaction (design 10.7), so an own effect or nutrient of the same call
// resolves for the links after it. The import writes no activity row: the
// web's `recordImport` writes one for the whole import, as for every import.
// One household-level `CATALOG` event, in `finally`, once the transaction has
// committed and only when a row was written.
import { BUILT_IN_REFERENCE, type ReferenceKind, type ReferenceRef, parseRef } from '@p1i/types'
import type { Prisma } from '@prisma/client'
import { requireAuth, type Context } from '../context.js'
import type { NutrientDataInput, NutrientImportResult, Resolvers } from '../generated/graphql.js'
import { requireCatalogRole, requireOwnRowOrUnclaimed } from '../lib/authz.js'
import { linksForWrite } from '../lib/links.js'
import { descriptionForWrite } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { builtInRowOf, referenceOverrideForWrite } from '../lib/referenceOverride.js'
import { json, type LinkEnds, requiredNames } from './reference.resolver.js'

type Strategy = 'skip' | 'replace'
const IMPORT_TIMEOUT_MS = 20_000
const AMOUNT_UNITS = new Set(['g', 'mg', 'µg'])
const AMOUNT_BASES = new Set(['100g', '100mL'])
const KNOWN: Record<ReferenceKind, ReadonlySet<string>> = {
  nutrient: new Set(BUILT_IN_REFERENCE.nutrients.map((row) => row.key)),
  effect: new Set(BUILT_IN_REFERENCE.effects.map((row) => row.key)),
  nutrientEffect: new Set(BUILT_IN_REFERENCE.nutrientEffects.map((row) => row.key)),
}

type Tx = Prisma.TransactionClient
type Result = NutrientImportResult

/** Which own ids of a model are rows of the household, after the earlier writes. */
async function ownIds(tx: Tx, model: 'nutrient' | 'effect' | 'item', householdId: string, ids: string[]) {
  if (ids.length === 0) return new Set<string>()
  const where = { id: { in: [...new Set(ids)] }, householdId }
  const select = { id: true } as const
  const rows =
    model === 'nutrient'
      ? await tx.nutrient.findMany({ where, select })
      : model === 'effect'
        ? await tx.effect.findMany({ where, select })
        : await tx.item.findMany({ where, select })
  return new Set(rows.map((row) => row.id))
}

/** One end of a link: unknown key, not own, or resolved. */
function endOf(
  ref: ReferenceRef,
  kind: 'nutrient' | 'effect',
  own: ReadonlySet<string>,
): { key: string | null; id: string | null } | 'unknownKey' | 'unresolved' {
  if (ref.origin === 'builtIn') return KNOWN[kind].has(ref.key) ? { key: ref.key, id: null } : 'unknownKey'
  return own.has(ref.id) ? { key: null, id: ref.id } : 'unresolved'
}

async function importNutrientData(ctx: Context, input: NutrientDataInput, strategy: Strategy): Promise<Result> {
  const userId = requireAuth(ctx)
  // 1. The role gate and the target household, before any read.
  const householdId = await requireCatalogRole(ctx, 'manager')
  const result: Result = {
    referenceOverrides: 0,
    effects: 0,
    nutrients: 0,
    nutrientEffects: 0,
    itemNutrients: 0,
    skipped: 0,
    unknownKeys: 0,
  }
  const skipUnknown = () => {
    result.skipped += 1
    result.unknownKeys += 1
  }

  // 2. The checks that read nothing. A refused name or text throws here.
  const overrides = (input.referenceOverrides ?? []).flatMap((row) => {
    const builtIn = builtInRowOf(row.kind, row.key)
    if (!builtIn) {
      skipUnknown()
      return []
    }
    const write = referenceOverrideForWrite(row.kind, builtIn, row, { forImport: true })
    const baseRev =
      row.baseRev != null && Number.isInteger(row.baseRev) && row.baseRev >= 0 && row.baseRev <= builtIn.rev
        ? row.baseRev
        : builtIn.rev
    return [{ id: row.id, kind: row.kind, key: row.key, write, baseRev }]
  })
  const ownFields = (
    row: { names: readonly { lang: string; value: string }[]; description?: string | null; links?: unknown },
    entity: 'nutrient' | 'effect',
  ) => {
    const { links } = linksForWrite({ links: row.links as never }, { entity, forImport: true })
    const { description } = descriptionForWrite({ description: row.description ?? null })
    return { names: json(requiredNames(row.names).names), description: description ?? null, links: json(links ?? []) }
  }
  const effects = (input.effects ?? []).map((row) => ({
    id: row.id,
    data: { ...ownFields(row, 'effect'), goodDirection: row.goodDirection ?? null },
  }))
  const nutrients = (input.nutrients ?? []).map((row) => ({
    id: row.id,
    data: ownFields(row, 'nutrient'),
    parent: row.parentRef == null ? null : parseRef(row.parentRef),
  }))
  const links = (input.nutrientEffects ?? []).flatMap((row) => {
    const nutrient = parseRef(row.nutrientRef)
    const effect = parseRef(row.effectRef)
    if (!nutrient || !effect) {
      result.skipped += 1
      return []
    }
    const { links: checked } = linksForWrite({ links: row.links }, { entity: 'nutrientEffect', forImport: true })
    const { description } = descriptionForWrite({ description: row.description ?? null })
    return [
      {
        id: row.id,
        nutrient,
        effect,
        data: { direction: row.direction, description: description ?? null, links: json(checked ?? []) },
      },
    ]
  })
  const itemRows = (input.itemNutrients ?? []).flatMap((row) => {
    const ref = parseRef(row.nutrientRef)
    if (!ref) {
      result.skipped += 1
      return []
    }
    const { links: checked } = linksForWrite({ links: row.links }, { entity: 'itemNutrient', forImport: true })
    const amount = row.amount != null && Number.isFinite(row.amount) && row.amount >= 0 ? row.amount : null
    return [
      {
        itemId: row.itemId,
        ref,
        data: {
          level: row.level ?? 'contains',
          amount,
          unit: row.unit != null && AMOUNT_UNITS.has(row.unit) ? row.unit : null,
          basis: row.basis != null && AMOUNT_BASES.has(row.basis) ? row.basis : null,
          links: json(checked ?? []),
        },
      },
    ]
  })

  // 3. Every id the file writes by: another household's id refuses the call.
  const verdict = new Map<string, 'own' | 'unclaimed'>()
  const guard = async (model: 'referenceOverride' | 'effect' | 'nutrient' | 'nutrientEffect', id: string) =>
    verdict.set(`${model}:${id}`, await requireOwnRowOrUnclaimed(ctx, model, id, householdId))
  for (const row of overrides) await guard('referenceOverride', row.id)
  for (const row of effects) await guard('effect', row.id)
  for (const row of nutrients) await guard('nutrient', row.id)
  for (const row of links) await guard('nutrientEffect', row.id)
  const isOwn = (model: string, id: string) => verdict.get(`${model}:${id}`) === 'own'

  let committed = false
  try {
    await prisma.$transaction(
      async (tx) => {
        // Production pays one slow round trip per query
        // (`lib/transactionLimits.ts`): each table is read ONCE before its
        // loop, and the loop keeps the map up to date as it writes.
        // ── Household versions: one per kind and key ──
        const overrideOf = new Map<string, string>()
        if (overrides.length > 0) {
          const stored = await tx.referenceOverride.findMany({ where: { householdId }, select: { id: true, kind: true, key: true } })
          for (const row of stored) overrideOf.set(`${row.kind}:${row.key}`, row.id)
        }
        for (const row of overrides) {
          const storedId = overrideOf.get(`${row.kind}:${row.key}`)
          const stored = storedId === undefined ? null : { id: storedId }
          const data = { data: json(row.write.data), hidden: row.write.hidden, baseRev: row.baseRev, updatedById: userId }
          if (stored) {
            if (strategy === 'skip') {
              result.skipped += 1
              continue
            }
            await tx.referenceOverride.updateMany({ where: { id: stored.id, householdId }, data })
          } else if (isOwn('referenceOverride', row.id)) {
            // The id is the household's version of ANOTHER row: not this one.
            result.skipped += 1
            continue
          } else {
            await tx.referenceOverride.create({ data: { id: row.id, householdId, kind: row.kind, key: row.key, ...data } })
            overrideOf.set(`${row.kind}:${row.key}`, row.id)
          }
          result.referenceOverrides += 1
        }

        // ── Own effects and own nutrients, by id ──
        for (const row of effects) {
          if (isOwn('effect', row.id)) {
            if (strategy === 'skip') {
              result.skipped += 1
              continue
            }
            await tx.effect.updateMany({ where: { id: row.id, householdId }, data: row.data })
          } else {
            await tx.effect.create({ data: { id: row.id, householdId, ...row.data } })
          }
          result.effects += 1
        }
        const written: typeof nutrients = []
        for (const row of nutrients) {
          if (isOwn('nutrient', row.id)) {
            if (strategy === 'skip') {
              result.skipped += 1
              continue
            }
            await tx.nutrient.updateMany({ where: { id: row.id, householdId }, data: row.data })
          } else {
            await tx.nutrient.create({ data: { id: row.id, householdId, ...row.data } })
          }
          written.push(row)
          result.nutrients += 1
        }
        // The parents, after every row exists: a parent may be later in the
        // file. One that does not resolve, or would make a loop in the file,
        // leaves the row top-level.
        const ownParents = await ownIds(
          tx,
          'nutrient',
          householdId,
          written.flatMap((row) => (row.parent?.origin === 'own' ? [row.parent.id] : [])),
        )
        const parentInFile = new Map(
          written.flatMap((row) => (row.parent?.origin === 'own' ? [[row.id, row.parent.id] as const] : [])),
        )
        const loops = (id: string) => {
          let current = parentInFile.get(id)
          for (let depth = 0; current !== undefined && depth <= written.length; depth++) {
            if (current === id) return true
            current = parentInFile.get(current)
          }
          return false
        }
        for (const row of written) {
          let parent = { parentKey: null as string | null, parentId: null as string | null }
          if (row.parent?.origin === 'builtIn' && KNOWN.nutrient.has(row.parent.key)) {
            parent = { parentKey: row.parent.key, parentId: null }
          } else if (row.parent?.origin === 'own' && ownParents.has(row.parent.id) && !loops(row.id)) {
            parent = { parentKey: null, parentId: row.parent.id }
          }
          if (parent.parentKey === null && parent.parentId === null && strategy === 'skip' && !row.parent) continue
          await tx.nutrient.updateMany({ where: { id: row.id, householdId }, data: parent })
        }

        // ── Own links: one per nutrient end and effect end ──
        const nutrientOwn = await ownIds(
          tx,
          'nutrient',
          householdId,
          links.flatMap((row) => (row.nutrient.origin === 'own' ? [row.nutrient.id] : [])),
        )
        const effectOwn = await ownIds(
          tx,
          'effect',
          householdId,
          links.flatMap((row) => (row.effect.origin === 'own' ? [row.effect.id] : [])),
        )
        const endsKey = (ends: LinkEnds) => `${ends.nutrientKey}|${ends.nutrientId}|${ends.effectKey}|${ends.effectId}`
        const linkOf = new Map<string, string>()
        if (links.length > 0) {
          const stored = await tx.nutrientEffect.findMany({
            where: { householdId },
            select: { id: true, nutrientKey: true, nutrientId: true, effectKey: true, effectId: true },
          })
          for (const row of stored) linkOf.set(endsKey(row), row.id)
        }
        for (const row of links) {
          const n = endOf(row.nutrient, 'nutrient', nutrientOwn)
          const e = endOf(row.effect, 'effect', effectOwn)
          if (n === 'unknownKey' || e === 'unknownKey') {
            skipUnknown()
            continue
          }
          if (n === 'unresolved' || e === 'unresolved') {
            result.skipped += 1
            continue
          }
          // Two built-in ends the app already links: the household makes a
          // version of that link instead (`BUILT_IN_LINK_EXISTS`).
          if (
            n.key !== null &&
            e.key !== null &&
            BUILT_IN_REFERENCE.nutrientEffects.some((l) => l.nutrientKey === n.key && l.effectKey === e.key)
          ) {
            result.skipped += 1
            continue
          }
          const ends: LinkEnds = { nutrientKey: n.key, nutrientId: n.id, effectKey: e.key, effectId: e.id }
          const storedId = linkOf.get(endsKey(ends))
          const stored = storedId === undefined ? null : { id: storedId }
          if (stored || isOwn('nutrientEffect', row.id)) {
            if (strategy === 'skip') {
              result.skipped += 1
              continue
            }
            await tx.nutrientEffect.updateMany({
              where: { id: stored?.id ?? row.id, householdId },
              data: { ...ends, ...row.data },
            })
          } else {
            await tx.nutrientEffect.create({ data: { id: row.id, householdId, ...ends, ...row.data } })
          }
          // An own row of the file moved to these ends: its old ends are free.
          if (!stored) for (const [k, id] of linkOf) if (id === row.id) linkOf.delete(k)
          linkOf.set(endsKey(ends), stored?.id ?? row.id)
          result.nutrientEffects += 1
        }

        // ── Item nutrients: one per item and nutrient ──
        const items = await ownIds(
          tx,
          'item',
          householdId,
          itemRows.map((row) => row.itemId),
        )
        const itemNutrientOwn = await ownIds(
          tx,
          'nutrient',
          householdId,
          itemRows.flatMap((row) => (row.ref.origin === 'own' ? [row.ref.id] : [])),
        )
        // The stored rows of every item in the file, read once. A new row
        // waits in `creates` and goes in ONE `createMany` after the loop; a
        // second row of the file for the same item and nutrient replaces it
        // there (or is skipped), as it would have updated the row it found.
        const itemNutrientKey = (itemId: string, ends: { nutrientKey: string | null; nutrientId: string | null }) =>
          `${itemId}|${ends.nutrientKey}|${ends.nutrientId}`
        const itemNutrientOf = new Map<string, string>()
        if (items.size > 0) {
          const stored = await tx.itemNutrient.findMany({
            where: { itemId: { in: [...items] } },
            select: { id: true, itemId: true, nutrientKey: true, nutrientId: true },
          })
          for (const row of stored) itemNutrientOf.set(itemNutrientKey(row.itemId, row), row.id)
        }
        const creates = new Map<string, Prisma.ItemNutrientCreateManyInput>()
        for (const row of itemRows) {
          const n = endOf(row.ref, 'nutrient', itemNutrientOwn)
          if (n === 'unknownKey') {
            skipUnknown()
            continue
          }
          if (n === 'unresolved' || !items.has(row.itemId)) {
            result.skipped += 1
            continue
          }
          const ends = { nutrientKey: n.key, nutrientId: n.id }
          const key = itemNutrientKey(row.itemId, ends)
          const storedId = itemNutrientOf.get(key)
          if (storedId !== undefined || creates.has(key)) {
            if (strategy === 'skip') {
              result.skipped += 1
              continue
            }
            if (storedId !== undefined) await tx.itemNutrient.updateMany({ where: { id: storedId }, data: row.data })
            else creates.set(key, { itemId: row.itemId, ...ends, ...row.data })
          } else {
            creates.set(key, { itemId: row.itemId, ...ends, ...row.data })
          }
          result.itemNutrients += 1
        }
        if (creates.size > 0) await tx.itemNutrient.createMany({ data: [...creates.values()] })
      },
      { timeout: IMPORT_TIMEOUT_MS },
    )
    committed = true
  } finally {
    const written =
      result.referenceOverrides + result.effects + result.nutrients + result.nutrientEffects + result.itemNutrients
    // Only after the commit: a rolled-back call changed nothing.
    if (committed && written > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
  }
  return result
}

export const nutrientImportResolvers: Pick<Resolvers, 'Mutation'> = {
  Mutation: {
    bulkCreateNutrientData: (_, { input }, ctx) => importNutrientData(ctx, input, 'skip'),
    bulkUpsertNutrientData: (_, { input }, ctx) => importNutrientData(ctx, input, 'replace'),
  },
}
