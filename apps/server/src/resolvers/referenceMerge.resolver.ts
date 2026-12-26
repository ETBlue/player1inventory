// The merges and the tag conversion (catalog templates design 2026-12-10,
// 10.7 and 10.8; plan PR N1c-2, task N1c.4).
//
// | Field | In ONE transaction | Activity |
// |---|---|---|
// | `mergeTags` | add `into` to every item of a `from` tag; move the `from` children under `into`; delete the `from` tags | none |
// | `mergeNutrients` | move item links and own effect links to `into` (a link `into` already has wins); move own children; delete the `from` rows | none |
// | `convertTagsToNutrients` | per row: own nutrient, household version ("Keep my name"), item links, then delete the tag | NUTRIENTS_CONVERTED, last |
//
// Every field asks household role `manager` FIRST. Every id a field names
// goes through `requireCatalogIds` (another household's id is FORBIDDEN)
// BEFORE the transaction, so a refused call writes nothing. A built-in key
// goes through `requireReferenceKeys`. At most 200 ids (`TOO_MANY_IDS`).
// One household-level `CATALOG` event AFTER the commit, only when something
// changed.
import { BUILT_IN_REFERENCE, type ReferenceRef, refOf } from '@p1i/types'
import type { Prisma } from '@prisma/client'
import { requireAuth } from '../context.js'
import type { NutrientEffect, Resolvers, Tag } from '../generated/graphql.js'
import { recordActivity } from '../lib/activity.js'
import { requireCatalogIds, requireCatalogRole, requireReferenceKeys } from '../lib/authz.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { builtInRowOf, referenceOverrideForWrite } from '../lib/referenceOverride.js'
import { storedLinksOf } from '../lib/links.js'
import {
  badInput,
  checkRefs,
  json,
  type LinkEnds,
  linkAnswer,
  notFound,
  nutrientAnswer,
  refOrRefuse,
  requiredNames,
} from './reference.resolver.js'

/** At most this many ids in one merge or conversion (design 10.7). */
export const MAX_MERGE_IDS = 200
/** A merge or conversion of many rows may take longer than Prisma's 5 s default. */
const MERGE_TIMEOUT_MS = 20_000
/** A walk up the parents stops here: a longer chain is refused as a cycle. */
const MAX_PARENT_DEPTH = 50

function refuseTooMany(count: number): void {
  if (count > MAX_MERGE_IDS) {
    throw badInput(`At most ${MAX_MERGE_IDS} ids in one call.`, 'TOO_MANY_IDS')
  }
}

const unique = (ids: readonly string[]) => [...new Set(ids)]

function cycle(): Error {
  return badInput('A row cannot be merged into one of its own children.', 'PARENT_CYCLE')
}

/** Refuse when `startId` or one of its parents is in `from`. */
async function refuseUnder(
  readParent: (id: string) => Promise<string | null>,
  startId: string,
  from: ReadonlySet<string>,
): Promise<void> {
  let current: string | null = await readParent(startId)
  for (let depth = 0; current !== null; depth++) {
    if (from.has(current) || depth > MAX_PARENT_DEPTH) throw cycle()
    current = await readParent(current)
  }
}

async function tagAnswer(householdId: string, id: string): Promise<Tag> {
  const row = await prisma.tag.findFirst({ where: { id, householdId } })
  if (!row) throw notFound('Tag')
  return row as unknown as Tag
}

/** The nutrient end of a link or an item link, for a ref. */
function nutrientEnds(ref: ReferenceRef): Pick<LinkEnds, 'nutrientKey' | 'nutrientId'> {
  return ref.origin === 'builtIn'
    ? { nutrientKey: ref.key, nutrientId: null }
    : { nutrientKey: null, nutrientId: ref.id }
}

type ConversionRow = {
  tagId: string
  action: 'convert' | 'own' | 'keep' | 'delete'
  nutrientRef?: string | null
  names?: readonly { lang: string; value: string }[] | null
}

function invalidRow(message: string): Error {
  return badInput(message, 'CONVERSION_ROW_INVALID', 'rows')
}

export const referenceMergeResolvers: Pick<Resolvers, 'Mutation'> = {
  Mutation: {
    mergeTags: async (_, { fromIds, intoId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      refuseTooMany(fromIds.length)
      const from = unique(fromIds).filter((id) => id !== intoId)
      await requireCatalogIds(ctx, householdId, 'tag', [intoId, ...from])
      if (from.length === 0) return tagAnswer(householdId, intoId)
      await refuseUnder(
        async (id) =>
          (await prisma.tag.findFirst({ where: { id, householdId }, select: { parentId: true } }))?.parentId ?? null,
        intoId,
        new Set(from),
      )
      // `intoId` is not under a `from` tag, so moving the `from` children
      // under it cannot make a loop.

      await prisma.$transaction(
        async (tx) => {
          // Every `from` id is the household's (checked above), so its tag
          // links are the household's items.
          const links = await tx.itemTag.findMany({ where: { tagId: { in: from } }, select: { itemId: true } })
          const itemIds = unique(links.map((link) => link.itemId))
          if (itemIds.length > 0) {
            await tx.itemTag.createMany({
              data: itemIds.map((itemId) => ({ itemId, tagId: intoId })),
              skipDuplicates: true,
            })
          }
          await tx.tag.updateMany({ where: { parentId: { in: from }, householdId }, data: { parentId: intoId } })
          // Their tag links go by ON DELETE CASCADE.
          await tx.tag.deleteMany({ where: { id: { in: from }, householdId } })
        },
        { timeout: MERGE_TIMEOUT_MS },
      )
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return tagAnswer(householdId, intoId)
    },

    mergeNutrients: async (_, { fromIds, intoRef }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      refuseTooMany(fromIds.length)
      const into = refOrRefuse(intoRef, 'intoRef')
      const from = unique(fromIds).filter((id) => !(into.origin === 'own' && into.id === id))
      await checkRefs(ctx, householdId, 'nutrient', [into])
      await requireCatalogIds(ctx, householdId, 'nutrient', from)
      const intoText = refOf(into)
      if (from.length === 0) return { nutrient: await nutrientAnswer(householdId, intoText), keptLinks: [] }
      if (into.origin === 'own') {
        await refuseUnder(
          async (id) =>
            (await prisma.nutrient.findFirst({ where: { id, householdId }, select: { parentId: true } }))?.parentId ??
            null,
          into.id,
          new Set(from),
        )
      }
      const ends = nutrientEnds(into)
      const order = new Map(from.map((id, i) => [id, i]))
      const byFromOrder = <T extends { nutrientId: string | null }>(rows: T[]) =>
        [...rows].sort((a, b) => (order.get(a.nutrientId ?? '') ?? 0) - (order.get(b.nutrientId ?? '') ?? 0))

      const kept = await prisma.$transaction(
        async (tx) => {
          // ── Item links: the union. An item that has `into` keeps its row;
          // of several `from` rows on one item, the first in `fromIds` moves.
          const fromItemRows = byFromOrder(
            await tx.itemNutrient.findMany({
              where: { nutrientId: { in: from } },
              select: { id: true, itemId: true, nutrientId: true },
            }),
          )
          const itemIds = unique(fromItemRows.map((row) => row.itemId))
          const hasInto = new Set(
            itemIds.length === 0
              ? []
              : (
                  await tx.itemNutrient.findMany({
                    where: { itemId: { in: itemIds }, ...ends },
                    select: { itemId: true },
                  })
                ).map((row) => row.itemId),
          )
          // The winners are picked in memory, then ONE write moves them all
          // (one slow round trip per query in production). One row per item
          // moves, so the unique key (item, nutrient) is never hit.
          const movedItemRows: string[] = []
          for (const row of fromItemRows) {
            if (hasInto.has(row.itemId)) continue
            hasInto.add(row.itemId)
            movedItemRows.push(row.id)
          }
          if (movedItemRows.length > 0) {
            await tx.itemNutrient.updateMany({ where: { id: { in: movedItemRows } }, data: ends })
          }

          // ── Own effect links: a link `into` already has to the effect wins.
          const effectOf = (link: { effectKey: string | null; effectId: string | null }) =>
            link.effectKey !== null ? `b:${link.effectKey}` : `h:${link.effectId}`
          const taken = new Map<string, string>()
          if (into.origin === 'builtIn') {
            for (const link of BUILT_IN_REFERENCE.nutrientEffects) {
              if (link.nutrientKey === into.key) taken.set(`b:${link.effectKey}`, `b:${link.key}`)
            }
          }
          const intoLinks = await tx.nutrientEffect.findMany({
            where: { householdId, ...ends },
            select: { id: true, effectKey: true, effectId: true },
          })
          for (const link of intoLinks) taken.set(effectOf(link), `h:${link.id}`)
          const fromLinks = byFromOrder(
            await tx.nutrientEffect.findMany({
              where: { householdId, nutrientId: { in: from } },
              select: { id: true, nutrientId: true, effectKey: true, effectId: true },
            }),
          )
          const keptRefs = new Set<string>()
          const movedLinks: string[] = []
          for (const link of fromLinks) {
            const effect = effectOf(link)
            const winner = taken.get(effect)
            if (winner !== undefined) {
              keptRefs.add(winner)
              continue
            }
            movedLinks.push(link.id)
            taken.set(effect, `h:${link.id}`)
          }
          if (movedLinks.length > 0) {
            await tx.nutrientEffect.updateMany({ where: { id: { in: movedLinks }, householdId }, data: ends })
          }

          // ── Own children move under `into`; then the `from` rows go (the
          // links left on them go by ON DELETE CASCADE).
          await tx.nutrient.updateMany({
            where: { parentId: { in: from }, householdId },
            data: { parentKey: ends.nutrientKey, parentId: ends.nutrientId },
          })
          await tx.nutrient.deleteMany({ where: { id: { in: from }, householdId } })
          return [...keptRefs]
        },
        { timeout: MERGE_TIMEOUT_MS },
      )
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      const keptLinks: NutrientEffect[] = []
      for (const ref of kept) {
        try {
          keptLinks.push(await linkAnswer(householdId, ref))
        } catch {
          // A built-in link the household hides is not in the merged list.
        }
      }
      return { nutrient: await nutrientAnswer(householdId, intoText), keptLinks }
    },

    convertTagsToNutrients: async (_, { input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      const rows = input.rows as readonly ConversionRow[]
      refuseTooMany(rows.length)
      if (new Set(rows.map((row) => row.tagId)).size !== rows.length) {
        throw badInput('A tag is in the list twice.', 'DUPLICATE_TAG', 'rows')
      }

      // 1. Every row, checked before any read.
      const plans = rows.map((row) => {
        const hasRef = row.nutrientRef != null
        const hasNames = row.names != null
        if (row.action === 'convert') {
          if (!hasRef) throw invalidRow('A converted tag needs a nutrientRef.')
          const ref = refOrRefuse(row.nutrientRef as string, 'nutrientRef')
          if (hasNames && ref.origin !== 'builtIn') {
            throw invalidRow('"Keep my name" is only for a built-in nutrient. Rename the own nutrient instead.')
          }
          return { row, ref, names: hasNames ? requiredNames(row.names).names : null }
        }
        if (row.action === 'own') {
          if (hasRef) throw invalidRow('An own nutrient takes names, not a nutrientRef.')
          return { row, ref: null, names: requiredNames(row.names).names }
        }
        if (hasRef || hasNames) throw invalidRow(`A tag to ${row.action} takes no nutrientRef and no names.`)
        return { row, ref: null, names: null }
      })
      const work = plans.filter((plan) => plan.row.action !== 'keep')

      // 2. The ids: a tag of another household is FORBIDDEN; a tag no row
      // holds any more is skipped. A nutrient must resolve.
      await requireCatalogIds(
        ctx,
        householdId,
        'tag',
        work.map((plan) => plan.row.tagId),
        { missing: 'allow' },
      )
      const refs = work.flatMap((plan) => (plan.ref ? [plan.ref] : []))
      await checkRefs(ctx, householdId, 'nutrient', refs)

      const answer = await prisma.$transaction(
        async (tx) => {
          const result = { converted: 0, created: 0, deleted: 0, skipped: [] as string[] }
          const present = new Set(
            (
              await tx.tag.findMany({
                where: { id: { in: work.map((plan) => plan.row.tagId) }, householdId },
                select: { id: true },
              })
            ).map((tag) => tag.id),
          )
          for (const plan of work) {
            const { tagId } = plan.row
            if (!present.has(tagId)) {
              result.skipped.push(tagId)
              continue
            }
            // Read BEFORE the tag is deleted: the delete takes its links.
            const itemIds = (
              await tx.itemTag.findMany({ where: { tagId }, select: { itemId: true } })
            ).map((link) => link.itemId)

            if (plan.row.action === 'delete') {
              if (itemIds.length > 0) {
                result.skipped.push(tagId)
                continue
              }
              await tx.tag.deleteMany({ where: { id: tagId, householdId } })
              result.deleted += 1
              continue
            }

            let ends: Pick<LinkEnds, 'nutrientKey' | 'nutrientId'>
            if (plan.row.action === 'own') {
              const made = await tx.nutrient.create({
                data: { householdId, names: json(plan.names) },
                select: { id: true },
              })
              result.created += 1
              ends = { nutrientKey: null, nutrientId: made.id }
            } else {
              const ref = plan.ref as ReferenceRef
              ends = nutrientEnds(ref)
              if (plan.names && ref.origin === 'builtIn') {
                await keepTagNames(tx, householdId, userId, ref.key, plan.names)
              }
            }
            if (itemIds.length > 0) {
              // No source link: the household never gave one (design 10.8).
              await tx.itemNutrient.createMany({
                data: itemIds.map((itemId) => ({ itemId, ...ends, level: 'contains' as const, links: json([]) })),
                skipDuplicates: true,
              })
            }
            // Its tag links go by ON DELETE CASCADE; its children become
            // top-level (ON DELETE SET NULL).
            await tx.tag.deleteMany({ where: { id: tagId, householdId } })
            result.converted += 1
            result.deleted += 1
          }
          const changed = result.converted + result.created + result.deleted > 0
          if (changed) {
            await recordActivity(tx, {
              householdId,
              actorId: userId,
              action: 'NUTRIENTS_CONVERTED',
              details: { converted: result.converted, created: result.created, deleted: result.deleted },
            })
          }
          return { result, changed }
        },
        { timeout: MERGE_TIMEOUT_MS },
      )
      if (answer.changed) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return answer.result
    },
  },
}

/**
 * "Keep my name" (design 10.8 step 3): a household version of the built-in
 * nutrient with the tag's names. An existing version keeps its other fields
 * and its `baseRev`.
 */
async function keepTagNames(
  tx: Prisma.TransactionClient,
  householdId: string,
  userId: string,
  key: string,
  names: Record<string, string>,
): Promise<void> {
  requireReferenceKeys('nutrient', [key])
  const builtIn = builtInRowOf('nutrient', key)
  if (!builtIn) throw badInput(`No built-in nutrient has this key.`, 'REFERENCE_KEY_UNKNOWN')
  const stored = await tx.referenceOverride.findFirst({
    where: { householdId, kind: 'nutrient', key },
    select: { data: true },
  })
  const data = (stored?.data ?? {}) as { description?: unknown; links?: unknown }
  const write = referenceOverrideForWrite('nutrient', builtIn, {
    names: Object.entries(names).map(([lang, value]) => ({ lang, value })),
    description: typeof data.description === 'string' ? data.description : null,
    links: data.links === undefined ? null : storedLinksOf(data.links),
  })
  await tx.referenceOverride.upsert({
    where: { householdId_kind_key: { householdId, kind: 'nutrient', key } },
    create: {
      householdId,
      kind: 'nutrient',
      key,
      data: json(write.data),
      hidden: false,
      baseRev: builtIn.rev,
      updatedById: userId,
    },
    update: { data: json(write.data), updatedById: userId },
  })
}
