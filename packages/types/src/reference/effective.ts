// The value in force of every nutrient, effect and nutrient → effect link of
// one household (catalog templates design 2026-12-10, sections 10.2.1 to
// 10.2.4). One pure function, used by the web, the server (`itemsByEffect`,
// the MCP) and the tests:
//
//   built-in rows + household versions (overrides) + own rows → the value in force
//
// | Row | `origin` | Value in force | Evidence of a link |
// |---|---|---|---|
// | built-in, no household version | `builtIn` | the built-in row | the built-in level |
// | built-in, with a household version | `household` | the version's fields over the built-in row | always `household` (10.2.2) |
// | own (household tables) | `own` | the own row | always `household` |
//
// A household version never replaces a key, a parent, standard ids, or the
// two ends of a link (10.2.2): those fields are not read from its data.
import { BUILT_IN_EFFECTS } from './effects'
import { BUILT_IN_NUTRIENT_EFFECTS } from './nutrientEffects'
import { BUILT_IN_NUTRIENTS } from './nutrients'
import type {
  BuiltInEffect,
  BuiltInNutrient,
  BuiltInNutrientEffect,
  EffectDirection,
  EvidenceLevel,
  LocalizedText,
  NutrientLimits,
  ReferenceKind,
  ReferenceLink,
  Retired,
  StandardIds,
} from './types'

export interface BuiltInReference {
  nutrients: readonly BuiltInNutrient[]
  effects: readonly BuiltInEffect[]
  nutrientEffects: readonly BuiltInNutrientEffect[]
}

/** The built-in data of this release. */
export const BUILT_IN_REFERENCE: BuiltInReference = {
  nutrients: BUILT_IN_NUTRIENTS,
  effects: BUILT_IN_EFFECTS,
  nutrientEffects: BUILT_IN_NUTRIENT_EFFECTS,
}

/** Display names: one or both languages. */
export type ReferenceNames = Partial<LocalizedText>

/**
 * A description: the built-in text in both languages, or a household's own
 * text, which has no language (one `String` column, design 10.5).
 */
export type ReferenceDescription = LocalizedText | string | null

/** The fields a household version may replace, per kind (design 10.2.2). */
export interface NutrientOverrideData {
  names?: ReferenceNames
  description?: LocalizedText | string
  limits?: NutrientLimits
  links?: ReferenceLink[]
}
export interface EffectOverrideData {
  names?: ReferenceNames
  description?: LocalizedText | string
  goodDirection?: EffectDirection
  links?: ReferenceLink[]
}
export interface NutrientEffectOverrideData {
  direction?: EffectDirection
  description?: LocalizedText | string
  links?: ReferenceLink[]
}

/** One `ReferenceOverride` row (design 10.5), as the function reads it. */
export type ReferenceOverrideInput =
  | { kind: 'nutrient'; key: string; data: NutrientOverrideData; hidden?: boolean; baseRev: number }
  | { kind: 'effect'; key: string; data: EffectOverrideData; hidden?: boolean; baseRev: number }
  | {
      kind: 'nutrientEffect'
      key: string
      data: NutrientEffectOverrideData
      hidden?: boolean
      baseRev: number
    }

/** An own `Nutrient` row (design 10.5). Its parent is a built-in key OR an own id. */
export interface OwnNutrientInput {
  id: string
  names: ReferenceNames
  description: string | null
  parentKey: string | null
  parentId: string | null
  limits: NutrientLimits
  links: ReferenceLink[]
}
export interface OwnEffectInput {
  id: string
  names: ReferenceNames
  description: string | null
  /** Optional: a local-mode row made before the field existed has none. */
  goodDirection?: EffectDirection | null
  links: ReferenceLink[]
}
/** An own `NutrientEffect` row. Each end is a built-in key OR an own id. */
export interface OwnNutrientEffectInput {
  id: string
  nutrientKey: string | null
  nutrientId: string | null
  effectKey: string | null
  effectId: string | null
  direction: EffectDirection
  links: ReferenceLink[]
  description: string | null
}
export interface OwnReferenceInput {
  nutrients: readonly OwnNutrientInput[]
  effects: readonly OwnEffectInput[]
  nutrientEffects: readonly OwnNutrientEffectInput[]
}

export type ReferenceOrigin = 'builtIn' | 'household' | 'own'

interface EffectiveRowBase<B> {
  /** `b:<key>` or `h:<id>` (`refOf`). */
  ref: string
  origin: ReferenceOrigin
  links: ReferenceLink[]
  description: ReferenceDescription
  /** The retire note of a built-in row; `null` when it is in use. */
  retired: Retired | null
  /** For a household version only: the built-in row it replaces (design 10.2.5). */
  builtIn?: B
  /** For a household version only: the built-in rev is newer than its `baseRev`. */
  builtInChangedSince: boolean
}

export interface EffectiveNutrient extends EffectiveRowBase<BuiltInNutrient> {
  names: ReferenceNames
  /** The parent's ref, or `null` for a top-level nutrient. */
  parentRef: string | null
  standardIds: StandardIds
  limits: NutrientLimits
}

export interface EffectiveEffect extends EffectiveRowBase<BuiltInEffect> {
  names: ReferenceNames
  /** The direction that is good for health; `null` when it has none. */
  goodDirection: EffectDirection | null
}

export interface EffectiveNutrientEffect
  extends Omit<EffectiveRowBase<BuiltInNutrientEffect>, 'retired'> {
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  evidence: EvidenceLevel
  /** A household version hides this built-in link (the household does not follow it). */
  hidden: boolean
  retired: boolean
}

export interface EffectiveReference {
  nutrients: EffectiveNutrient[]
  effects: EffectiveEffect[]
  nutrientEffects: EffectiveNutrientEffect[]
}

const builtInRef = (key: string) => `b:${key}`
const ownRef = (id: string) => `h:${id}`

/** The ref of one end of an own row: the built-in key, else the own id. */
function endRef(key: string | null, id: string | null): string | null {
  if (key) return builtInRef(key)
  if (id) return ownRef(id)
  return null
}

/**
 * "The built-in value changed" (design 10.2.4): the built-in rev is newer
 * than the rev the household version was made or last kept against.
 */
function changedSince(
  row: { rev: number },
  override: { baseRev: number } | undefined,
): boolean {
  return override ? row.rev > override.baseRev : false
}

function overridesOf<K extends ReferenceKind>(
  overrides: readonly ReferenceOverrideInput[],
  kind: K,
): Map<string, Extract<ReferenceOverrideInput, { kind: K }>> {
  const map = new Map<string, Extract<ReferenceOverrideInput, { kind: K }>>()
  for (const o of overrides) {
    // One row per household, kind and key (a unique key in the database);
    // the first one wins if a caller passes two.
    if (o.kind === kind && !map.has(o.key)) {
      map.set(o.key, o as Extract<ReferenceOverrideInput, { kind: K }>)
    }
  }
  return map
}

/**
 * The value in force of every reference row for one household. Rows keep the
 * order of their input: built-in rows first, then own rows.
 */
export function effectiveReference(
  builtIn: BuiltInReference,
  overrides: readonly ReferenceOverrideInput[],
  own: OwnReferenceInput,
): EffectiveReference {
  const nutrientOverrides = overridesOf(overrides, 'nutrient')
  const effectOverrides = overridesOf(overrides, 'effect')
  const linkOverrides = overridesOf(overrides, 'nutrientEffect')

  const nutrients: EffectiveNutrient[] = builtIn.nutrients.map((row) => {
    const o = nutrientOverrides.get(row.key)
    const d = o?.data ?? {}
    return {
      ref: builtInRef(row.key),
      origin: o ? 'household' : 'builtIn',
      names: d.names ?? row.names,
      description: d.description ?? row.description,
      parentRef: row.parentKey ? builtInRef(row.parentKey) : null,
      standardIds: row.standardIds,
      limits: d.limits ?? row.limits,
      links: d.links ?? row.links,
      retired: row.retired ?? null,
      ...(o ? { builtIn: row } : {}),
      builtInChangedSince: changedSince(row, o),
    }
  })
  for (const row of own.nutrients) {
    nutrients.push({
      ref: ownRef(row.id),
      origin: 'own',
      names: row.names,
      description: row.description,
      parentRef: endRef(row.parentKey, row.parentId),
      standardIds: {},
      limits: row.limits,
      links: row.links,
      retired: null,
      builtInChangedSince: false,
    })
  }

  const effects: EffectiveEffect[] = builtIn.effects.map((row) => {
    const o = effectOverrides.get(row.key)
    const d = o?.data ?? {}
    return {
      ref: builtInRef(row.key),
      origin: o ? 'household' : 'builtIn',
      names: d.names ?? row.names,
      description: d.description ?? row.description,
      goodDirection: d.goodDirection ?? row.goodDirection ?? null,
      links: d.links ?? row.links,
      retired: row.retired ?? null,
      ...(o ? { builtIn: row } : {}),
      builtInChangedSince: changedSince(row, o),
    }
  })
  for (const row of own.effects) {
    effects.push({
      ref: ownRef(row.id),
      origin: 'own',
      names: row.names,
      description: row.description,
      goodDirection: row.goodDirection ?? null,
      links: row.links,
      retired: null,
      builtInChangedSince: false,
    })
  }

  // A retired row is left out of the derived effects (design 10.2.1). So a
  // link counts as retired when it is retired itself, or when the built-in
  // nutrient or effect at one of its ends is.
  const retiredRefs = new Set<string>()
  for (const row of [...builtIn.nutrients, ...builtIn.effects]) {
    if (row.retired) retiredRefs.add(builtInRef(row.key))
  }

  const nutrientEffects: EffectiveNutrientEffect[] = builtIn.nutrientEffects.map(
    (row) => {
      const o = linkOverrides.get(row.key)
      const d = o?.data ?? {}
      return {
        ref: builtInRef(row.key),
        origin: o ? 'household' : 'builtIn',
        nutrientRef: builtInRef(row.nutrientKey),
        effectRef: builtInRef(row.effectKey),
        direction: d.direction ?? row.direction,
        // The app has not reviewed a household's source (design 10.2.2).
        evidence: o ? 'household' : row.evidence,
        links: d.links ?? row.links,
        description: d.description ?? row.description,
        hidden: o?.hidden === true,
        retired:
          row.retired !== undefined ||
          retiredRefs.has(builtInRef(row.nutrientKey)) ||
          retiredRefs.has(builtInRef(row.effectKey)),
        ...(o ? { builtIn: row } : {}),
        builtInChangedSince: changedSince(row, o),
      }
    },
  )
  for (const row of own.nutrientEffects) {
    const nutrientRef = endRef(row.nutrientKey, row.nutrientId)
    const effectRef = endRef(row.effectKey, row.effectId)
    // A row with a missing end breaks the CHECK of design 10.5; skip it.
    if (!nutrientRef || !effectRef) continue
    nutrientEffects.push({
      ref: ownRef(row.id),
      origin: 'own',
      nutrientRef,
      effectRef,
      direction: row.direction,
      evidence: 'household',
      links: row.links,
      description: row.description,
      hidden: false,
      retired: retiredRefs.has(nutrientRef) || retiredRefs.has(effectRef),
      builtInChangedSince: false,
    })
  }

  return { nutrients, effects, nutrientEffects }
}
