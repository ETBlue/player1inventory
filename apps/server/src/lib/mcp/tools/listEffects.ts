import type { LocalizedNames } from '@p1i/types'
import { EFFECTS, HOUSEHOLD, NUTRIENTS } from '../documents.js'
import {
  type EffectDirection,
  type EffectRow,
  type EffectsQueryResult,
  type LinkAnswerCommon,
  linkCommonOf,
  type NutrientEffectRow,
  type NutrientsQueryResult,
  type ReferenceNames,
  type ReferenceOrigin,
  type RetiredAnswer,
  referenceNamesOf,
  retiredOf,
  type TextAnswer,
  textOf,
} from '../nutrientShapes.js'
import {
  type HouseholdRow,
  type LinkAnswer,
  linkAnswers,
  namesMap,
  type PlaceRef,
  placeRef,
  type QueryRunner,
} from '../shared.js'

// The `list_effects` tool (catalog templates plan PR N1d, task N1d.2; design
// 10.14). Input `{}`. Every effect the household sees (built-in rows,
// household versions, own rows, merged by the server), and the nutrients
// that LOWER it and the nutrients that RAISE it.
//
// The links come from the `nutrients` query (each nutrient lists its links),
// so a household version of a link, an own link and a hidden link show here
// exactly as in `list_nutrients`. A link is listed under its direction in
// force. Hidden and retired links are listed too, marked: they never count in
// `get_items_by_effect`.

export interface EffectLinkAnswer extends LinkAnswerCommon {
  nutrientRef: string
  nutrientNames: LocalizedNames
}

export interface EffectAnswer {
  ref: string
  origin: ReferenceOrigin
  names: LocalizedNames
  description: TextAnswer
  /**
   * The direction that is good for health (owner decision 2026-12-25), in
   * force for the household; `null` when there is none.
   */
  goodDirection: EffectDirection | null
  links: LinkAnswer[]
  retired: RetiredAnswer | null
  /** Set only for a household version: the value the app maker reviewed. */
  builtIn: {
    names: LocalizedNames
    description: TextAnswer
    goodDirection: EffectDirection | null
    links: LinkAnswer[]
  } | null
  builtInChangedSince: boolean
  /** The nutrients that lower this effect. */
  lowers: EffectLinkAnswer[]
  /** The nutrients that raise this effect. */
  raises: EffectLinkAnswer[]
}

export interface ListEffectsAnswer {
  household: PlaceRef
  referenceVersion: number
  effects: EffectAnswer[]
}

function effectAnswerOf(row: EffectRow, links: readonly NutrientEffectRow[], names: ReferenceNames): EffectAnswer {
  const mine = links.filter((link) => link.effectRef === row.ref)
  const side = (direction: 'lowers' | 'raises'): EffectLinkAnswer[] =>
    mine
      .filter((link) => link.direction === direction)
      .map((link) => ({
        ...linkCommonOf(link),
        nutrientRef: link.nutrientRef,
        nutrientNames: names.nutrient(link.nutrientRef),
      }))
  return {
    ref: row.ref,
    origin: row.origin,
    names: namesMap(row.names),
    description: textOf(row.description),
    goodDirection: row.goodDirection,
    links: linkAnswers(row.links),
    retired: retiredOf(row.retired),
    builtIn: row.builtIn
      ? {
          names: namesMap(row.builtIn.names),
          description: textOf(row.builtIn.description),
          goodDirection: row.builtIn.goodDirection,
          links: linkAnswers(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
    lowers: side('lowers'),
    raises: side('raises'),
  }
}

/** The answer from the query results. Pure. */
export function shapeEffects(
  household: HouseholdRow,
  nutrients: NutrientsQueryResult,
  effects: EffectsQueryResult,
): ListEffectsAnswer {
  const names = referenceNamesOf(nutrients.nutrients, effects.effects)
  const links = nutrients.nutrients.flatMap((row) => row.effects)
  return {
    household: placeRef(household),
    referenceVersion: nutrients.referenceVersion,
    effects: effects.effects.map((row) => effectAnswerOf(row, links, names)),
  }
}

export async function listEffects(query: QueryRunner): Promise<ListEffectsAnswer> {
  const [{ household }, nutrients, effects] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<NutrientsQueryResult>(NUTRIENTS),
    query<EffectsQueryResult>(EFFECTS),
  ])
  return shapeEffects(household, nutrients, effects)
}
