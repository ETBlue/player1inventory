// The nutrient and effect READS (catalog templates design 2026-12-10, 10.7
// and 10.11; plan PR N1b, task N1b.5). The writes come in plan PR N1c.
//
// | Field | Role | Reads |
// |---|---|---|
// | `nutrients`, `effects` | household `member` | the four household tables, merged with the built-in data (`householdReference`) |
// | `referenceVersion` | household `member` | nothing: the code's `REFERENCE_VERSION` |
// | `itemsByEffect` | household `member`; with `locationId`, also location `viewer` there | the household's items and item nutrients, and the stock rows at `locationId` |
// | `Item.nutrients` | the role of the read that gave the item | the item's `ItemNutrient` rows |
//
// Every answer comes from `effectiveReference` and `effectGroupsOf` in
// `@p1i/types`, the same pure functions the web uses in local mode.
import {
  effectGroupsOf,
  EVIDENCE_LEVELS,
  type EffectiveEffect,
  type EffectiveNutrient,
  type EffectiveNutrientEffect,
  type EffectGroupEntry,
  type ItemNutrientInput,
  type LocalizedText,
  type NutrientLimit as NutrientLimitData,
  type NutrientLimits as NutrientLimitsData,
  type ReferenceDescription,
  REFERENCE_VERSION,
  type ReferenceLink,
  type Retired as RetiredData,
  refOf,
} from '@p1i/types'
import { forbidden, locationIdsWithRole, requireCatalogRole } from '../lib/authz.js'
import { namePairsOf } from '../lib/catalogNames.js'
import { storedLinksOf } from '../lib/links.js'
import { prisma } from '../lib/prisma.js'
import { itemNutrientRowsOf } from '../lib/itemNutrientBatch.js'
import { householdReference } from '../lib/reference.js'
import type {
  Effect,
  ItemEffectMatch,
  ItemNutrient,
  Link,
  Nutrient,
  NutrientEffect,
  NutrientLimit,
  NutrientLimits,
  ReferenceText,
  Resolvers,
  Retired,
} from '../generated/graphql.js'
import { toGraphQL as itemToGraphQL } from './item.resolver.js'
import { toGraphQL as stockToGraphQL } from './itemStock.resolver.js'

// ── From the pure answer to the GraphQL shape ──

function textsOf(value: LocalizedText | string | null | undefined): ReferenceText[] {
  if (value === null || value === undefined || value === '') return []
  if (typeof value === 'string') return [{ lang: null, value }]
  return [
    { lang: 'en', value: value.en },
    { lang: 'tw', value: value.tw },
  ]
}

const descriptionOf = (value: ReferenceDescription): ReferenceText[] => textsOf(value)

function linksOf(links: readonly ReferenceLink[]): Link[] {
  return storedLinksOf(links).map((l) => ({ url: l.url, kind: l.kind ?? null, title: l.title ?? null }))
}

function limitOf(limit: NutrientLimitData | undefined): NutrientLimit | null {
  if (!limit) return null
  if (limit.type === 'text') {
    return {
      type: 'text',
      text: textsOf(limit.text),
      source: limit.source ?? null,
      proposal: limit.proposal === true,
    }
  }
  return {
    type: 'amount',
    unit: limit.unit,
    measure: limit.measure ?? null,
    per100g: limit.per100g ?? null,
    per100mL: limit.per100mL ?? null,
    per100kcal: limit.per100kcal ?? null,
    kcalRule: limit.kcalRule ?? null,
    text: [],
    source: limit.source,
    proposal: limit.proposal === true,
  }
}

function limitsOf(limits: NutrientLimitsData): NutrientLimits {
  return { contains: limitOf(limits.contains), high: limitOf(limits.high) }
}

function retiredOf(retired: RetiredData | null | undefined): Retired | null {
  if (!retired) return null
  return { since: retired.since, reason: textsOf(retired.reason), links: linksOf(retired.links) }
}

export function linkToGraphQL(link: EffectiveNutrientEffect): NutrientEffect {
  return {
    ref: link.ref,
    origin: link.origin,
    nutrientRef: link.nutrientRef,
    effectRef: link.effectRef,
    direction: link.direction,
    evidence: link.evidence,
    hidden: link.hidden,
    retired: link.retired,
    links: linksOf(link.links),
    description: descriptionOf(link.description),
    builtIn: link.builtIn
      ? {
          rev: link.builtIn.rev,
          direction: link.builtIn.direction,
          evidence: link.builtIn.evidence,
          description: textsOf(link.builtIn.description),
          links: linksOf(link.builtIn.links),
        }
      : null,
    builtInChangedSince: link.builtInChangedSince,
  }
}

export function nutrientToGraphQL(row: EffectiveNutrient, links: readonly EffectiveNutrientEffect[]): Nutrient {
  return {
    ref: row.ref,
    origin: row.origin,
    names: namePairsOf(row.names),
    description: descriptionOf(row.description),
    parentRef: row.parentRef,
    standardIds: { infoods: row.standardIds.infoods ?? [], fdc: row.standardIds.fdc ?? [] },
    limits: limitsOf(row.limits),
    links: linksOf(row.links),
    retired: retiredOf(row.retired),
    builtIn: row.builtIn
      ? {
          rev: row.builtIn.rev,
          names: namePairsOf(row.builtIn.names),
          description: textsOf(row.builtIn.description),
          limits: limitsOf(row.builtIn.limits),
          links: linksOf(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
    effects: links.filter((l) => l.nutrientRef === row.ref).map(linkToGraphQL),
  }
}

export function effectToGraphQL(row: EffectiveEffect): Effect {
  return {
    ref: row.ref,
    origin: row.origin,
    names: namePairsOf(row.names),
    description: descriptionOf(row.description),
    goodDirection: row.goodDirection,
    links: linksOf(row.links),
    retired: retiredOf(row.retired),
    builtIn: row.builtIn
      ? {
          rev: row.builtIn.rev,
          names: namePairsOf(row.builtIn.names),
          description: textsOf(row.builtIn.description),
          goodDirection: row.builtIn.goodDirection ?? null,
          links: linksOf(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
  }
}

/** The ref of an `ItemNutrient` row: its built-in key, else its own id. */
function itemNutrientRef(row: { nutrientKey: string | null; nutrientId: string | null }): string | null {
  if (row.nutrientKey) return refOf({ origin: 'builtIn', key: row.nutrientKey })
  if (row.nutrientId) return refOf({ origin: 'own', id: row.nutrientId })
  return null
}

export const nutrientResolvers: Resolvers = {
  Query: {
    nutrients: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const reference = await householdReference(householdId)
      return reference.nutrients.map((row) => nutrientToGraphQL(row, reference.nutrientEffects))
    },

    effects: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      const reference = await householdReference(householdId)
      return reference.effects.map(effectToGraphQL)
    },

    referenceVersion: async (_, __, ctx) => {
      await requireCatalogRole(ctx, 'member')
      return REFERENCE_VERSION
    },

    itemsByEffect: async (_, { picks, locationId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      // Stock only where the caller may read it (design 10.7). A location of
      // another household, or one with no role, is refused like every other
      // location read.
      if (locationId) {
        const readable = await locationIdsWithRole(ctx, 'viewer', { householdId })
        if (!readable.includes(locationId)) throw forbidden()
      }

      const [reference, items, itemNutrients] = await Promise.all([
        householdReference(householdId),
        prisma.item.findMany({ where: { householdId }, include: { tags: true, vendors: true } }),
        prisma.itemNutrient.findMany({
          where: { item: { householdId } },
          select: { itemId: true, nutrientKey: true, nutrientId: true, level: true },
        }),
      ])

      const byItem = new Map<string, ItemNutrientInput[]>()
      for (const row of itemNutrients) {
        const nutrientRef = itemNutrientRef(row)
        if (!nutrientRef) continue
        const list = byItem.get(row.itemId) ?? []
        list.push({ nutrientRef, level: row.level })
        byItem.set(row.itemId, list)
      }
      const groups = effectGroupsOf(
        items.map((item) => ({ item, nutrients: byItem.get(item.id) ?? [] })),
        picks.map((p) => ({
          effectRef: p.effectRef,
          direction: p.direction,
          ...(p.minEvidence ? { minEvidence: p.minEvidence } : {}),
        })),
        reference,
      )

      const matched = [...groups.main, ...groups.bothWays].map((entry) => entry.item.item.id)
      const stocks =
        locationId && matched.length > 0
          ? await prisma.itemStock.findMany({ where: { locationId, itemId: { in: matched } } })
          : []
      const stockOf = new Map(stocks.map((s) => [s.itemId, s]))

      const toMatch = (
        entry: EffectGroupEntry<{ item: (typeof items)[number] }>,
      ): ItemEffectMatch => {
        const stock = stockOf.get(entry.item.item.id)
        return {
          item: itemToGraphQL(entry.item.item),
          strongestEvidence: entry.strongest,
          matches: entry.matches.map((m) => ({
            effectRef: m.pick.effectRef,
            direction: m.pick.direction,
            lowers: m.lowers.map((c) => ({ link: linkToGraphQL(c.link), viaRefs: c.via })),
            raises: m.raises.map((c) => ({ link: linkToGraphQL(c.link), viaRefs: c.via })),
          })),
          stock: stock ? stockToGraphQL(stock) : null,
        }
      }

      return {
        main: groups.main.map(toMatch),
        bothWays: groups.bothWays.map(toMatch),
        mainCountsByLevel: EVIDENCE_LEVELS.map((level) => ({ level, count: groups.mainCounts[level] })),
        hiddenCount: groups.hiddenCount,
      }
    },
  },

  Item: {
    // The item was read by a query that checked the role and the household,
    // so its own rows are read by its id. The rows of every item in one list
    // are read in ONE query (`itemNutrientRowsOf`, plan PR N1d): the MCP
    // item answers select this field on every item of the household.
    nutrients: async (item, _, ctx): Promise<ItemNutrient[]> => {
      const rows = await itemNutrientRowsOf(ctx, item.id)
      return rows.flatMap((row) => {
        const nutrientRef = itemNutrientRef(row)
        if (!nutrientRef) return []
        return [
          {
            nutrientRef,
            level: row.level,
            amount: row.amount,
            unit: row.unit,
            basis: row.basis,
            links: linksOf(storedLinksOf(row.links)),
          },
        ]
      })
    },
  },
}
