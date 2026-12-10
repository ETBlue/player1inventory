import type { LocalizedNames } from '@p1i/types'
import { EFFECTS, HOUSEHOLD, ITEMS_BY_EFFECT, LOCATIONS, NUTRIENTS } from '../documents.js'
import {
  type EffectDirection,
  type EffectsQueryResult,
  type EvidenceLevel,
  type LinkBuiltInAnswer,
  linkCommonOf,
  type NutrientEffectRow,
  type NutrientsQueryResult,
  type ReferenceNames,
  type ReferenceOrigin,
  referenceNamesOf,
} from '../nutrientShapes.js'
import {
  allowedLocations,
  type HouseholdRow,
  type ItemQueryRow,
  type ItemTagsAndLinks,
  type LinkAnswer,
  type LocationRow,
  type NeedStatus,
  namesMap,
  type PlaceRef,
  pickLocation,
  placeRef,
  type QueryRunner,
  type StockQueryRow,
  stockNeedOf,
  ToolError,
  tagsAndLinks,
  unitNames,
} from '../shared.js'

// The `get_items_by_effect` tool (catalog templates plan PR N1d, task N1d.2;
// design 10.11 and 10.14). Input `{ picks, locationId?, lowStockOnly? }`.
//
// ── WHO SORTS ──
//
// The server's `itemsByEffect` query sorts the items with `effectGroupsOf`
// (`@p1i/types`), the same pure function the web lists use. This tool runs it
// through `runQuery` and only RESHAPES the answer: it never moves an item
// from one group to another, so the rule lives in one place.
//
// | Group | Per pick "E ↓" (mirrored for "E ↑") |
// |---|---|
// | `main` | the item has a link that lowers E, and none that raises E |
// | `bothWays` | the item has links both ways: it is listed apart, with both sides named |
// | hidden (only counted) | no link the picked way |
//
// Several picks are OR: an item is in `main` when it is main for one pick.
// `minEvidence` drops the weaker links on BOTH sides (design 10.11.1).
//
// ── WHAT EACH ITEM SAYS ──
//
// Per pick that placed it: the effect, the direction, and the links on each
// side. Each link names its nutrient (the link's end: a group such as
// "Omega-3 fatty acids" can carry a link its children get) and `via`: the
// item's own nutrients that reach it. Each link has its evidence level, its
// origin (`household` = a household version is in force; then `builtIn` is
// the value the app maker reviewed) and its sources.
//
// ── LOCATION ──
//
// With `locationId`, or with `lowStockOnly` (then the default location), each
// item has its stock state there, or `stock: null` when it is not stocked
// there. `lowStockOnly` keeps only the items that are low or empty there, in
// BOTH groups, and counts again what it kept. Without either, no location is
// read and every `stock` is null.

export const MAX_EFFECT_PICKS = 10

export interface EffectPickInput {
  effectRef: string
  direction: EffectDirection
  minEvidence?: EvidenceLevel
}

export interface GetItemsByEffectInput {
  picks: EffectPickInput[]
  locationId?: string
  lowStockOnly?: boolean
}

/** One end of a counted link, with its names. */
export interface NutrientRefAnswer {
  ref: string
  names: LocalizedNames
}

/** A link that counts for an item. */
export interface CountedLinkAnswer {
  ref: string
  origin: ReferenceOrigin
  /** True when a household version of this built-in link is in force. Nobody reviewed it. */
  householdVersion: boolean
  /** The link's nutrient. */
  nutrient: NutrientRefAnswer
  /** The item's own nutrients that reach the link (the nutrient itself, or a child of it). */
  via: NutrientRefAnswer[]
  evidence: EvidenceLevel
  /** The sources. */
  links: LinkAnswer[]
  /** For a household version: the built-in value and its sources. */
  builtIn: LinkBuiltInAnswer | null
}

/** How one pick placed an item: the links on each side for the picked effect. */
export interface PickAnswer {
  effectRef: string
  effectNames: LocalizedNames
  direction: EffectDirection
  lowers: CountedLinkAnswer[]
  raises: CountedLinkAnswer[]
}

export interface StockStateAnswer {
  status: NeedStatus
  onHand: number
  refillThreshold: number
  target: number
  unit: LocalizedNames
  isActive: boolean
  lastCheckedAt: string | null
}

export interface ItemByEffectAnswer extends ItemTagsAndLinks {
  itemId: string
  names: LocalizedNames
  description: string | null
  /** The strongest evidence level among the links in the picked direction. */
  strongestEvidence: EvidenceLevel
  effects: PickAnswer[]
  /** The stock at the location read; null when no location was read or the item is not stocked there. */
  stock: StockStateAnswer | null
}

export type CountsByLevel = Record<EvidenceLevel, number>

export interface GetItemsByEffectAnswer {
  household: PlaceRef
  location: PlaceRef | null
  picks: { effectRef: string; effectNames: LocalizedNames; direction: EffectDirection; minEvidence: EvidenceLevel | null }[]
  main: ItemByEffectAnswer[]
  bothWays: ItemByEffectAnswer[]
  counts: {
    /** `main` counted per strongest level. */
    mainByLevel: CountsByLevel
    bothWays: number
    /** The items with no link the picked way. */
    hidden: number
    /** With `lowStockOnly`: the matched items left out because they are not low there. */
    notLow?: number
  }
}

/** An `ItemEffectMatch` as `documents.ts` selects it. */
export interface EffectMatchRow {
  item: ItemQueryRow
  strongestEvidence: EvidenceLevel
  matches: {
    effectRef: string
    direction: EffectDirection
    lowers: { viaRefs: string[]; link: NutrientEffectRow }[]
    raises: { viaRefs: string[]; link: NutrientEffectRow }[]
  }[]
  stock: StockQueryRow | null
}

export interface ItemsByEffectRow {
  main: EffectMatchRow[]
  bothWays: EffectMatchRow[]
  mainCountsByLevel: { level: EvidenceLevel; count: number }[]
  hiddenCount: number
}

const LEVELS: readonly EvidenceLevel[] = ['authorised', 'review', 'mixed', 'household']

function countedLinkOf(row: { viaRefs: string[]; link: NutrientEffectRow }, names: ReferenceNames): CountedLinkAnswer {
  const common = linkCommonOf(row.link)
  return {
    ref: common.ref,
    origin: common.origin,
    householdVersion: common.origin === 'household',
    nutrient: { ref: row.link.nutrientRef, names: names.nutrient(row.link.nutrientRef) },
    via: row.viaRefs.map((ref) => ({ ref, names: names.nutrient(ref) })),
    evidence: common.evidence,
    links: common.links,
    builtIn: common.builtIn,
  }
}

/** The picks of one matched item, with both sides named. Shared with `get_shopping_needs`. */
export function pickAnswersOf(row: EffectMatchRow, names: ReferenceNames): PickAnswer[] {
  return row.matches.map((m) => ({
    effectRef: m.effectRef,
    effectNames: names.effect(m.effectRef),
    direction: m.direction,
    lowers: m.lowers.map((c) => countedLinkOf(c, names)),
    raises: m.raises.map((c) => countedLinkOf(c, names)),
  }))
}

function stockStateOf(row: EffectMatchRow): StockStateAnswer | null {
  if (!row.stock) return null
  const { status, onHand } = stockNeedOf(row.stock, row.item)
  return {
    status,
    onHand,
    refillThreshold: row.stock.refillThreshold,
    target: row.stock.targetQuantity,
    unit: unitNames(row.item),
    isActive: row.stock.isActive,
    lastCheckedAt: row.stock.lastCheckedAt,
  }
}

function itemAnswerOf(row: EffectMatchRow, names: ReferenceNames): ItemByEffectAnswer {
  return {
    itemId: row.item.id,
    names: namesMap(row.item.names),
    description: row.item.description ?? null,
    ...tagsAndLinks(row.item),
    strongestEvidence: row.strongestEvidence,
    effects: pickAnswersOf(row, names),
    stock: stockStateOf(row),
  }
}

/** Refuses a pick whose effect the household does not have. */
export function checkPicks(picks: readonly EffectPickInput[], effects: EffectsQueryResult): void {
  const known = new Set(effects.effects.map((e) => e.ref))
  for (const pick of picks) {
    if (!known.has(pick.effectRef)) {
      throw new ToolError(`No effect has the ref "${pick.effectRef}". Use a "ref" from list_effects.`)
    }
  }
}

export interface ItemsByEffectData {
  household: HouseholdRow
  location: LocationRow | null
  byEffect: ItemsByEffectRow
  nutrients: NutrientsQueryResult
  effects: EffectsQueryResult
}

/** The answer from the query results. Pure. */
export function shapeItemsByEffect(data: ItemsByEffectData, input: GetItemsByEffectInput): GetItemsByEffectAnswer {
  const names = referenceNamesOf(data.nutrients.nutrients, data.effects.effects)
  let main = data.byEffect.main.map((row) => itemAnswerOf(row, names))
  let bothWays = data.byEffect.bothWays.map((row) => itemAnswerOf(row, names))

  const mainByLevel = Object.fromEntries(LEVELS.map((level) => [level, 0])) as CountsByLevel
  for (const { level, count } of data.byEffect.mainCountsByLevel) mainByLevel[level] = count
  const counts: GetItemsByEffectAnswer['counts'] = {
    mainByLevel,
    bothWays: bothWays.length,
    hidden: data.byEffect.hiddenCount,
  }

  if (input.lowStockOnly) {
    const low = (item: ItemByEffectAnswer) => item.stock !== null && item.stock.status !== 'ok'
    const before = main.length + bothWays.length
    main = main.filter(low)
    bothWays = bothWays.filter(low)
    // Counted again from what is kept: the server counted every match.
    for (const level of LEVELS) mainByLevel[level] = 0
    for (const item of main) mainByLevel[item.strongestEvidence] += 1
    counts.bothWays = bothWays.length
    counts.notLow = before - main.length - bothWays.length
  }

  return {
    household: placeRef(data.household),
    location: data.location ? placeRef(data.location) : null,
    picks: input.picks.map((pick) => ({
      effectRef: pick.effectRef,
      effectNames: names.effect(pick.effectRef),
      direction: pick.direction,
      minEvidence: pick.minEvidence ?? null,
    })),
    main,
    bothWays,
    counts,
  }
}

/** The picks as the `itemsByEffect` query takes them. */
export function picksVariable(picks: readonly EffectPickInput[]) {
  return picks.map((p) => ({
    effectRef: p.effectRef,
    direction: p.direction,
    ...(p.minEvidence ? { minEvidence: p.minEvidence } : {}),
  }))
}

export async function getItemsByEffect(
  query: QueryRunner,
  input: GetItemsByEffectInput,
): Promise<GetItemsByEffectAnswer> {
  const [{ household }, nutrients, effects] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<NutrientsQueryResult>(NUTRIENTS),
    query<EffectsQueryResult>(EFFECTS),
  ])
  checkPicks(input.picks, effects)
  let location: LocationRow | null = null
  if (input.locationId !== undefined || input.lowStockOnly) {
    const { locations } = await query<{ locations: LocationRow[] }>(LOCATIONS)
    location = pickLocation(allowedLocations(locations), input.locationId, household)
  }
  const { itemsByEffect } = await query<{ itemsByEffect: ItemsByEffectRow }>(ITEMS_BY_EFFECT, {
    picks: picksVariable(input.picks),
    locationId: location?.id ?? null,
  })
  return shapeItemsByEffect({ household, location, byEffect: itemsByEffect, nutrients, effects }, input)
}
