import type { LocalizedNames } from '@p1i/types'
import { EFFECTS, HOUSEHOLD, NUTRIENTS } from '../documents.js'
import {
  type EffectDirection,
  type EffectsQueryResult,
  type LimitsAnswer,
  type LinkAnswerCommon,
  limitsOf,
  linkCommonOf,
  type NutrientRow,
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

// The `list_nutrients` tool (catalog templates plan PR N1d, task N1d.2;
// design 10.2.5 and 10.14). Input `{}`. Every nutrient the household sees:
// the built-in rows, the household versions in force and the own rows, as
// the server merged them (`nutrients` query). Read through `runQuery`, like
// every read tool.
//
// Per nutrient: ref, origin, names, description, parent, standard ids,
// limits, links (sources), retired, and for a household version the built-in
// value and `builtInChangedSince`. Its effect links name the effect, the
// direction, the evidence level, `hidden` and `retired` (such a link never
// counts), the sources, and the same built-in value for a household version.

export interface NutrientLinkAnswer extends LinkAnswerCommon {
  effectRef: string
  effectNames: LocalizedNames
  direction: EffectDirection
}

export interface NutrientAnswer {
  ref: string
  origin: ReferenceOrigin
  names: LocalizedNames
  description: TextAnswer
  parentRef: string | null
  standardIds: { infoods: string[]; fdc: number[] }
  limits: LimitsAnswer
  links: LinkAnswer[]
  retired: RetiredAnswer | null
  /** Set only for a household version: the value the app maker reviewed. */
  builtIn: {
    names: LocalizedNames
    description: TextAnswer
    limits: LimitsAnswer
    links: LinkAnswer[]
  } | null
  builtInChangedSince: boolean
  effects: NutrientLinkAnswer[]
}

export interface ListNutrientsAnswer {
  household: PlaceRef
  /** The version of the app's built-in data. */
  referenceVersion: number
  nutrients: NutrientAnswer[]
}

export function nutrientAnswerOf(row: NutrientRow, names: ReferenceNames): NutrientAnswer {
  return {
    ref: row.ref,
    origin: row.origin,
    names: namesMap(row.names),
    description: textOf(row.description),
    parentRef: row.parentRef,
    standardIds: { infoods: row.standardIds.infoods, fdc: row.standardIds.fdc },
    limits: limitsOf(row.limits),
    links: linkAnswers(row.links),
    retired: retiredOf(row.retired),
    builtIn: row.builtIn
      ? {
          names: namesMap(row.builtIn.names),
          description: textOf(row.builtIn.description),
          limits: limitsOf(row.builtIn.limits),
          links: linkAnswers(row.builtIn.links),
        }
      : null,
    builtInChangedSince: row.builtInChangedSince,
    effects: row.effects.map((link) => ({
      ...linkCommonOf(link),
      effectRef: link.effectRef,
      effectNames: names.effect(link.effectRef),
      direction: link.direction,
    })),
  }
}

/** The answer from the query results. Pure. */
export function shapeNutrients(
  household: HouseholdRow,
  nutrients: NutrientsQueryResult,
  effects: EffectsQueryResult,
): ListNutrientsAnswer {
  const names = referenceNamesOf(nutrients.nutrients, effects.effects)
  return {
    household: placeRef(household),
    referenceVersion: nutrients.referenceVersion,
    nutrients: nutrients.nutrients.map((row) => nutrientAnswerOf(row, names)),
  }
}

export async function listNutrients(query: QueryRunner): Promise<ListNutrientsAnswer> {
  const [{ household }, nutrients, effects] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<NutrientsQueryResult>(NUTRIENTS),
    query<EffectsQueryResult>(EFFECTS),
  ])
  return shapeNutrients(household, nutrients, effects)
}
