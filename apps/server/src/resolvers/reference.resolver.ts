// The nutrient and effect WRITES (catalog templates design 2026-12-10, 10.2.3
// and 10.7; plan PR N1c-1, tasks N1c.1 to N1c.3). The reads are in
// nutrient.resolver.ts.
//
// | Field | What it writes | Activity |
// |---|---|---|
// | `setReferenceOverride` | one `ReferenceOverride` (upsert on household, kind, key) | REFERENCE_OVERRIDDEN |
// | `keepReferenceOverride` | its `baseRev` | none |
// | `restoreReference` | deletes the `ReferenceOverride` | REFERENCE_RESTORED |
// | `createNutrient`, `updateNutrient`, `deleteNutrient` | own `Nutrient` rows | none |
// | `createEffect`, `updateEffect`, `deleteEffect` | own `Effect` rows | none |
// | `setNutrientEffect`, `removeNutrientEffect` | own `NutrientEffect` rows | none |
// | `setItemNutrients` | the item's `ItemNutrient` rows, replaced | none |
//
// Every field asks household role `manager` FIRST (`requireCatalogRole`).
// A built-in key goes through `requireReferenceKeys`, an own id a write
// attaches through `requireCatalogIds`, and an own row a write changes or
// deletes through `requireOwnRowOrUnclaimed` (lib/authz.ts). No call site
// compares a `householdId`.
//
// Live events: one household-level `CATALOG` event AFTER the write has
// committed, never inside a `$transaction` callback. A refused call, or one
// that changed nothing, sends nothing.
import {
  BUILT_IN_REFERENCE,
  parseRef,
  type ReferenceKind,
  type ReferenceRef,
  refOf,
} from '@p1i/types'
import type { Prisma } from '@prisma/client'
import { GraphQLError } from 'graphql'
import { requireAuth } from '../context.js'
import type {
  Effect,
  Item,
  Nutrient,
  NutrientEffect,
  ReferenceOverrideResult,
  Resolvers,
} from '../generated/graphql.js'
import { recordActivity } from '../lib/activity.js'
import {
  requireCatalogIds,
  requireCatalogRole,
  requireOwnRowOrUnclaimed,
  requireReferenceKeys,
} from '../lib/authz.js'
import { NAME_REQUIRED, namesForWrite } from '../lib/catalogNames.js'
import { linksForWrite } from '../lib/links.js'
import { descriptionForWrite } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { LONG_TRANSACTION } from '../lib/transactionLimits.js'
import { householdReference } from '../lib/reference.js'
import { builtInRowOf, referenceOverrideForWrite } from '../lib/referenceOverride.js'
import { toGraphQL as itemToGraphQL } from './item.resolver.js'
import { effectToGraphQL, linkToGraphQL, nutrientToGraphQL } from './nutrient.resolver.js'

/** At most this many nutrients per item in one `setItemNutrients`. */
export const MAX_ITEM_NUTRIENTS = 100
const AMOUNT_UNITS = new Set(['g', 'mg', 'µg'])
const AMOUNT_BASES = new Set(['100g', '100mL'])
/** A walk up the own parents stops here: a longer chain is refused as a cycle. */
const MAX_PARENT_DEPTH = 50

export function badInput(message: string, reason: string, field?: string): GraphQLError {
  return new GraphQLError(message, {
    extensions: { code: 'BAD_USER_INPUT', reason, ...(field ? { field } : {}) },
  })
}

export function notFound(what: string): GraphQLError {
  return new GraphQLError(`${what} not found`, { extensions: { code: 'NOT_FOUND' } })
}

export function refOrRefuse(text: string, field: string): ReferenceRef {
  const ref = parseRef(text)
  if (!ref) throw badInput(`${field} must be 'b:<key>' or 'h:<id>'.`, 'REFERENCE_REF_INVALID', field)
  return ref
}

/** Check refs of one kind: built-in keys against the data, own ids against the household. */
export async function checkRefs(
  ctx: Parameters<typeof requireCatalogIds>[0],
  householdId: string,
  kind: 'nutrient' | 'effect',
  refs: readonly ReferenceRef[],
): Promise<void> {
  const keys: string[] = []
  const ids: string[] = []
  for (const ref of refs) {
    if (ref.origin === 'builtIn') keys.push(ref.key)
    else ids.push(ref.id)
  }
  requireReferenceKeys(kind, keys)
  await requireCatalogIds(ctx, householdId, kind, ids)
}

export function requiredNames(names: Parameters<typeof namesForWrite>[0]['names']) {
  const write = namesForWrite({ names })
  if (!write) throw badInput('A name is required.', NAME_REQUIRED, 'names')
  return { names: write.names }
}

/** `names` for an update: absent keeps. */
function namesIfSent(names: Parameters<typeof namesForWrite>[0]["names"]): { names?: ReturnType<typeof requiredNames>["names"] } {
  return names == null ? {} : requiredNames(names)
}

export const json = (value: unknown) => value as Prisma.InputJsonValue

// ── Answers: read back through the one merge, so a write answers what a read would ──

export async function nutrientAnswer(householdId: string, ref: string): Promise<Nutrient> {
  const reference = await householdReference(householdId)
  const row = reference.nutrients.find((n) => n.ref === ref)
  if (!row) throw notFound('Nutrient')
  return nutrientToGraphQL(row, reference.nutrientEffects)
}

async function effectAnswer(householdId: string, ref: string): Promise<Effect> {
  const reference = await householdReference(householdId)
  const row = reference.effects.find((e) => e.ref === ref)
  if (!row) throw notFound('Effect')
  return effectToGraphQL(row)
}

export async function linkAnswer(householdId: string, ref: string): Promise<NutrientEffect> {
  const reference = await householdReference(householdId)
  const row = reference.nutrientEffects.find((l) => l.ref === ref)
  if (!row) throw notFound('Nutrient effect')
  return linkToGraphQL(row)
}

async function overrideAnswer(householdId: string, kind: ReferenceKind, key: string): Promise<ReferenceOverrideResult> {
  const ref = refOf({ origin: 'builtIn', key })
  const base = { kind, key, nutrient: null, effect: null, nutrientEffect: null }
  if (kind === 'nutrient') return { ...base, nutrient: await nutrientAnswer(householdId, ref) }
  if (kind === 'effect') return { ...base, effect: await effectAnswer(householdId, ref) }
  return { ...base, nutrientEffect: await linkAnswer(householdId, ref) }
}

/** The built-in row of a key `requireReferenceKeys` has passed. */
function shippedRow(kind: ReferenceKind, key: string) {
  requireReferenceKeys(kind, [key])
  const row = builtInRowOf(kind, key)
  if (!row) throw badInput(`No built-in ${kind} has this key.`, 'REFERENCE_KEY_UNKNOWN')
  return row
}

// ── The parent of an own nutrient ──

type ParentColumns = { parentKey?: string | null; parentId?: string | null }

async function parentColumns(
  ctx: Parameters<typeof requireCatalogIds>[0],
  householdId: string,
  parentRef: string | null | undefined,
  selfId?: string,
): Promise<ParentColumns> {
  if (parentRef === undefined) return {}
  if (parentRef === null) return { parentKey: null, parentId: null }
  const ref = refOrRefuse(parentRef, 'parentRef')
  await checkRefs(ctx, householdId, 'nutrient', [ref])
  if (ref.origin === 'builtIn') return { parentKey: ref.key, parentId: null }
  if (selfId !== undefined) await refuseParentCycle(householdId, selfId, ref.id)
  return { parentKey: null, parentId: ref.id }
}

/** Refuse a parent that is the row itself or one of its own descendants. */
async function refuseParentCycle(householdId: string, selfId: string, parentId: string): Promise<void> {
  let current: string | null = parentId
  for (let depth = 0; current !== null; depth++) {
    if (current === selfId || depth > MAX_PARENT_DEPTH) {
      throw badInput('A nutrient cannot be its own parent or the parent of its parent.', 'PARENT_CYCLE', 'parentRef')
    }
    const row: { parentId: string | null } | null = await prisma.nutrient.findFirst({
      where: { id: current, householdId },
      select: { parentId: true },
    })
    current = row?.parentId ?? null
  }
}

// ── The ends of an own link ──

export type LinkEnds = {
  nutrientKey: string | null
  nutrientId: string | null
  effectKey: string | null
  effectId: string | null
}

function endsOf(nutrient: ReferenceRef, effect: ReferenceRef): LinkEnds {
  return {
    nutrientKey: nutrient.origin === 'builtIn' ? nutrient.key : null,
    nutrientId: nutrient.origin === 'own' ? nutrient.id : null,
    effectKey: effect.origin === 'builtIn' ? effect.key : null,
    effectId: effect.origin === 'own' ? effect.id : null,
  }
}

/** The one unique key of the link's end shape (migration 20261215000000_add_reference_models). */
function linkUniqueWhere(householdId: string, ends: LinkEnds): Prisma.NutrientEffectWhereUniqueInput {
  const { nutrientKey, nutrientId, effectKey, effectId } = ends
  if (nutrientKey !== null && effectKey !== null) {
    return { householdId_nutrientKey_effectKey: { householdId, nutrientKey, effectKey } }
  }
  if (nutrientKey !== null && effectId !== null) {
    return { householdId_nutrientKey_effectId: { householdId, nutrientKey, effectId } }
  }
  if (nutrientId !== null && effectKey !== null) {
    return { householdId_nutrientId_effectKey: { householdId, nutrientId, effectKey } }
  }
  if (nutrientId !== null && effectId !== null) {
    return { householdId_nutrientId_effectId: { householdId, nutrientId, effectId } }
  }
  throw new Error('linkUniqueWhere: a link needs one nutrient end and one effect end')
}

/** Every own nutrient under `id` (children, their children, ...), in the household. */
async function ownDescendants(tx: Prisma.TransactionClient, householdId: string, id: string): Promise<string[]> {
  const out: string[] = []
  let level = [id]
  while (level.length > 0) {
    const children = await tx.nutrient.findMany({
      where: { parentId: { in: level }, householdId },
      select: { id: true },
    })
    level = children.map((c) => c.id).filter((c) => !out.includes(c) && c !== id)
    out.push(...level)
  }
  return out
}

export const referenceResolvers: Pick<Resolvers, 'Mutation'> = {
  Mutation: {
    // ── Household versions of built-in rows (task N1c.1) ──

    setReferenceOverride: async (_, { input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      const { kind, key } = input
      const builtIn = shippedRow(kind, key)
      const write = referenceOverrideForWrite(kind, builtIn, input)
      await prisma.$transaction(async (tx) => {
        await tx.referenceOverride.upsert({
          where: { householdId_kind_key: { householdId, kind, key } },
          create: {
            householdId,
            kind,
            key,
            data: json(write.data),
            hidden: write.hidden,
            baseRev: builtIn.rev,
            updatedById: userId,
          },
          // `baseRev` is NOT here: an edit keeps it (design 10.2.3).
          update: { data: json(write.data), hidden: write.hidden, updatedById: userId },
        })
        await recordActivity(tx, {
          householdId,
          actorId: userId,
          action: 'REFERENCE_OVERRIDDEN',
          details: { kind, key },
        })
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return overrideAnswer(householdId, kind, key)
    },

    keepReferenceOverride: async (_, { kind, key }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      const builtIn = shippedRow(kind, key)
      const { count } = await prisma.referenceOverride.updateMany({
        where: { householdId, kind, key },
        data: { baseRev: builtIn.rev, updatedById: userId },
      })
      if (count === 0) return false
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },

    restoreReference: async (_, { kind, key }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const userId = requireAuth(ctx)
      shippedRow(kind, key)
      const removed = await prisma.$transaction(async (tx) => {
        const { count } = await tx.referenceOverride.deleteMany({ where: { householdId, kind, key } })
        if (count > 0) {
          await recordActivity(tx, {
            householdId,
            actorId: userId,
            action: 'REFERENCE_RESTORED',
            details: { kind, key },
          })
        }
        return count
      })
      if (removed === 0) return false
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },

    // ── Own nutrients and effects (task N1c.2) ──

    createNutrient: async (_, { input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const data = {
        ...requiredNames(input.names),
        ...descriptionForWrite({ description: input.description }),
        ...linksForWrite({ links: input.links }, { entity: 'nutrient' }),
      }
      const parent = await parentColumns(ctx, householdId, input.parentRef)
      const created = await prisma.nutrient.create({
        data: { householdId, ...data, names: json(data.names), links: json(data.links), ...parent },
        select: { id: true },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return nutrientAnswer(householdId, refOf({ origin: 'own', id: created.id }))
    },

    updateNutrient: async (_, { id, input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      if ((await requireOwnRowOrUnclaimed(ctx, 'nutrient', id, householdId)) === 'unclaimed') {
        throw notFound('Nutrient')
      }
      const data = {
        ...namesIfSent(input.names),
        ...descriptionForWrite({ description: input.description }),
        ...linksForWrite({ links: input.links }, { entity: 'nutrient' }),
      }
      const parent = await parentColumns(ctx, householdId, input.parentRef, id)
      await prisma.nutrient.update({
        where: { id },
        data: {
          ...data,
          ...(data.names ? { names: json(data.names) } : {}),
          ...(data.links ? { links: json(data.links) } : {}),
          ...parent,
        },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return nutrientAnswer(householdId, refOf({ origin: 'own', id }))
    },

    deleteNutrient: async (_, { id, deleteChildren }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // The ROOT is checked first, so a refused call changes nothing.
      if ((await requireOwnRowOrUnclaimed(ctx, 'nutrient', id, householdId)) === 'unclaimed') return false
      await prisma.$transaction(async (tx) => {
        if (deleteChildren) {
          const ids = [id, ...(await ownDescendants(tx, householdId, id))]
          // Item links and own links of these rows go by ON DELETE CASCADE.
          await tx.nutrient.deleteMany({ where: { id: { in: ids }, householdId } })
          return
        }
        // Orphan the children first: they become top-level nutrients.
        await tx.nutrient.updateMany({ where: { parentId: id, householdId }, data: { parentId: null } })
        await tx.nutrient.deleteMany({ where: { id, householdId } })
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },

    createEffect: async (_, { input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const data = {
        ...requiredNames(input.names),
        ...descriptionForWrite({ description: input.description }),
        ...linksForWrite({ links: input.links }, { entity: 'effect' }),
      }
      const created = await prisma.effect.create({
        data: {
          householdId,
          ...data,
          names: json(data.names),
          links: json(data.links),
          goodDirection: input.goodDirection ?? null,
        },
        select: { id: true },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return effectAnswer(householdId, refOf({ origin: 'own', id: created.id }))
    },

    updateEffect: async (_, { id, input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      if ((await requireOwnRowOrUnclaimed(ctx, 'effect', id, householdId)) === 'unclaimed') {
        throw notFound('Effect')
      }
      const data = {
        ...namesIfSent(input.names),
        ...descriptionForWrite({ description: input.description }),
        ...linksForWrite({ links: input.links }, { entity: 'effect' }),
      }
      await prisma.effect.update({
        where: { id },
        data: {
          ...data,
          ...(data.names ? { names: json(data.names) } : {}),
          ...(data.links ? { links: json(data.links) } : {}),
          // Left out: kept. `null`: removed.
          ...(input.goodDirection !== undefined ? { goodDirection: input.goodDirection } : {}),
        },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return effectAnswer(householdId, refOf({ origin: 'own', id }))
    },

    deleteEffect: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      if ((await requireOwnRowOrUnclaimed(ctx, 'effect', id, householdId)) === 'unclaimed') return false
      // Its own links go by ON DELETE CASCADE.
      const { count } = await prisma.effect.deleteMany({ where: { id, householdId } })
      if (count === 0) return false
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },

    setNutrientEffect: async (_, { input }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      const nutrient = refOrRefuse(input.nutrientRef, 'nutrientRef')
      const effect = refOrRefuse(input.effectRef, 'effectRef')
      const fields = {
        direction: input.direction,
        ...descriptionForWrite({ description: input.description }),
        ...linksForWrite({ links: input.links }, { entity: 'nutrientEffect' }),
      }
      await checkRefs(ctx, householdId, 'nutrient', [nutrient])
      await checkRefs(ctx, householdId, 'effect', [effect])
      if (
        nutrient.origin === 'builtIn' &&
        effect.origin === 'builtIn' &&
        BUILT_IN_REFERENCE.nutrientEffects.some((l) => l.nutrientKey === nutrient.key && l.effectKey === effect.key)
      ) {
        throw badInput(
          'The app already links this nutrient and effect. Make a household version of that link instead.',
          'BUILT_IN_LINK_EXISTS',
        )
      }
      const ends = endsOf(nutrient, effect)
      const write = { ...fields, ...(fields.links ? { links: json(fields.links) } : {}) }
      // One statement: Postgres runs it as INSERT ... ON CONFLICT, so two
      // calls at once cannot make two links.
      const saved = await prisma.nutrientEffect.upsert({
        where: linkUniqueWhere(householdId, ends),
        create: { householdId, ...ends, ...write },
        update: write,
        select: { id: true },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return linkAnswer(householdId, refOf({ origin: 'own', id: saved.id }))
    },

    removeNutrientEffect: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      if ((await requireOwnRowOrUnclaimed(ctx, 'nutrientEffect', id, householdId)) === 'unclaimed') return false
      const { count } = await prisma.nutrientEffect.deleteMany({ where: { id, householdId } })
      if (count === 0) return false
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },

    // ── The nutrients of an item (task N1c.3) ──

    setItemNutrients: async (_, { itemId, nutrients }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      await requireCatalogIds(ctx, householdId, 'item', [itemId])
      if (nutrients.length > MAX_ITEM_NUTRIENTS) {
        throw badInput(`At most ${MAX_ITEM_NUTRIENTS} nutrients per item.`, 'TOO_MANY_NUTRIENTS', 'nutrients')
      }
      const refs = nutrients.map((n) => refOrRefuse(n.nutrientRef, 'nutrientRef'))
      const seen = new Set<string>()
      for (const ref of refs) {
        const text = refOf(ref)
        if (seen.has(text)) throw badInput('A nutrient is in the list twice.', 'DUPLICATE_NUTRIENT', 'nutrients')
        seen.add(text)
      }
      const rows = nutrients.map((n, i) => {
        if (n.unit != null && !AMOUNT_UNITS.has(n.unit)) {
          throw badInput('The unit must be g, mg or µg.', 'NUTRIENT_AMOUNT_INVALID', 'unit')
        }
        if (n.basis != null && !AMOUNT_BASES.has(n.basis)) {
          throw badInput('The basis must be 100g or 100mL.', 'NUTRIENT_AMOUNT_INVALID', 'basis')
        }
        if (n.amount != null && !(Number.isFinite(n.amount) && n.amount >= 0)) {
          throw badInput('The amount must be 0 or more.', 'NUTRIENT_AMOUNT_INVALID', 'amount')
        }
        const ref = refs[i] as ReferenceRef
        const { links } = linksForWrite({ links: n.links }, { entity: 'itemNutrient' })
        return {
          itemId,
          nutrientKey: ref.origin === 'builtIn' ? ref.key : null,
          nutrientId: ref.origin === 'own' ? ref.id : null,
          level: n.level ?? 'contains',
          amount: n.amount ?? null,
          unit: n.unit ?? null,
          basis: n.basis ?? null,
          links: json(links ?? []),
        }
      })
      await checkRefs(ctx, householdId, 'nutrient', refs)
      await prisma.$transaction(async (tx) => {
        // The whole list is replaced: a row not in the new list goes. The new
        // rows go in ONE statement (one slow round trip per query in
        // production, `lib/transactionLimits.ts`).
        await tx.itemNutrient.deleteMany({ where: { itemId } })
        if (rows.length > 0) await tx.itemNutrient.createMany({ data: rows })
      }, LONG_TRANSACTION)
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      const item = await prisma.item.findFirst({
        where: { id: itemId, householdId },
        include: { tags: true, vendors: true },
      })
      if (!item) throw notFound('Item')
      return itemToGraphQL(item) as Item
    },
  },
}
