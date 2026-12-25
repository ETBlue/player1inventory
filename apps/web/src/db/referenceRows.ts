// The five Dexie tables of nutrients and effects (catalog templates design
// 2026-12-10, section 10.13; plan PR N2, task N2.1). The local twins of the
// five household models of design 10.5.
//
// The BUILT-IN rows are never stored here. They are code in `@p1i/types`
// (`packages/types/src/reference/`), the same in both modes.
//
// | Table | One row is | Cloud model |
// |---|---|---|
// | `referenceOverrides` | a household version of one built-in row | `ReferenceOverride` |
// | `nutrients` | an own nutrient | `Nutrient` |
// | `effects` | an own effect | `Effect` |
// | `nutrientEffects` | an own nutrient -> effect link | `NutrientEffect` |
// | `itemNutrients` | one nutrient of one item | `ItemNutrient` |
//
// Optional fields say `| undefined`: Dexie's `update` deletes a key set to
// `undefined`, and the writers use that to clear a field.
//
// One difference from the cloud models: a link and an item nutrient name
// their ends by REF (`b:<key>` or `h:<id>`, `refOf`), not by a key column and
// an id column. Dexie has no CHECK constraint, and a ref cannot hold both.
import type {
  AmountUnit,
  EffectDirection,
  Link,
  NutrientLimits,
  ReferenceKind,
  ReferenceNames,
} from '@/types'

/** What a household version replaces (design 10.2.2). Only the replaced fields. */
export interface ReferenceOverrideData {
  names?: ReferenceNames
  description?: string | undefined
  links?: Link[]
  /** `nutrientEffect` only. */
  direction?: EffectDirection
  /** `effect` only: the household's good direction (server PR #708). */
  goodDirection?: EffectDirection
}

export interface ReferenceOverrideRow {
  id: string
  kind: ReferenceKind
  /** The built-in key. One row per kind and key (`&[kind+key]`). */
  key: string
  data: ReferenceOverrideData
  /** `nutrientEffect` only: the household does not follow this built-in link. */
  hidden: boolean
  /** The built-in `rev` the version was made or last kept against. */
  baseRev: number
  updatedAt: Date
}

export interface OwnNutrientRow {
  id: string
  names: ReferenceNames
  description?: string | undefined
  /** The parent is a built-in nutrient (`parentKey`) OR an own one (`parentId`), or none. */
  parentKey?: string | undefined
  parentId?: string | undefined
  limits: NutrientLimits
  links: Link[]
  createdAt: Date
  updatedAt: Date
}

export interface OwnEffectRow {
  id: string
  names: ReferenceNames
  description?: string | undefined
  /**
   * The direction that is good for health (server PR #708). Not indexed, so
   * no Dexie version: a row stored before it has none, and reads as `null`.
   */
  goodDirection?: EffectDirection | null
  links: Link[]
  createdAt: Date
  updatedAt: Date
}

export interface OwnNutrientEffectRow {
  id: string
  /** `b:<key>` or `h:<id>`. One link per nutrient and effect (`&[nutrientRef+effectRef]`). */
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  description?: string | undefined
  links: Link[]
  updatedAt: Date
}

/** `declined`: a refused template suggestion. It never counts in the effect filter. */
export type NutrientLevel = 'contains' | 'high' | 'declined'
export type AmountBasis = '100g' | '100mL'

export interface ItemNutrientRow {
  id: string
  itemId: string
  /** `b:<key>` or `h:<id>`. One row per item and nutrient (`&[itemId+nutrientRef]`). */
  nutrientRef: string
  level: NutrientLevel
  /** Per 100 g or 100 mL as sold; missing when not known. */
  amount?: number | undefined
  unit?: AmountUnit | undefined
  basis?: AmountBasis | undefined
  links: Link[]
}

export const AMOUNT_UNITS: readonly AmountUnit[] = ['g', 'mg', 'µg']
export const AMOUNT_BASES: readonly AmountBasis[] = ['100g', '100mL']
export const NUTRIENT_LEVELS: readonly NutrientLevel[] = [
  'contains',
  'high',
  'declined',
]
