// The write rules of nutrients and effects in local mode (catalog templates
// plan task N2.2; design docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// 10.2.2 and 10.7). The local twin of the server's rules in
// `apps/server/src/lib/referenceOverride.ts` and
// `apps/server/src/resolvers/reference.resolver.ts`.
//
// | Server | Local twin |
// |---|---|
// | `referenceOverrideForWrite` | `referenceOverrideForLocalWrite` |
// | `namesForWrite` (no mirror), `NAME_REQUIRED` | `requiredReferenceNames` |
// | `descriptionForWrite` | `cleanText` (`@p1i/types`), throws `TextTooLongError` |
// | `linksForWrite` | `linksForLocalWrite` (`lib/linkWrites.ts`), throws `LinksInvalidError` |
// | `BAD_USER_INPUT` with `extensions.reason` | `ReferenceWriteError` with the same `reason` |
//
// The cloud hooks turn a server refusal with one of these reasons into the
// same `ReferenceWriteError` (`referenceWriteError`), so a screen catches one
// class in both modes, like `NoteChangedError` for notes.
//
// The local writers keep a link kind this bundle does not know, like every
// other local link write (`lib/linkWrites.ts`, design 5.1.2 rule 4).
import { CombinedGraphQLErrors } from '@apollo/client/errors'
import type { ReferenceOverrideData } from '@/db/referenceRows'
import {
  BUILT_IN_REFERENCE,
  type BuiltInEffect,
  type BuiltInNutrient,
  type BuiltInNutrientEffect,
  checkLinks,
  cleanText,
  type EffectDirection,
  type Link,
  type LinkInputLike,
  normaliseNames,
  parseRef,
  type ReferenceKind,
  type ReferenceNames,
  type ReferenceRef,
} from '@/types'
import { linksForLocalWrite } from './linkWrites'

/** The reasons both modes share (the server's `extensions.reason`). */
export const REFERENCE_WRITE_REASONS = [
  'NAME_REQUIRED',
  'REFERENCE_KEY_UNKNOWN',
  'REFERENCE_FIELD_INVALID',
  'REFERENCE_REF_INVALID',
  'PARENT_CYCLE',
  'BUILT_IN_LINK_EXISTS',
  'TOO_MANY_NUTRIENTS',
  'DUPLICATE_NUTRIENT',
  'NUTRIENT_AMOUNT_INVALID',
  'CONVERSION_ROW_INVALID',
  'DUPLICATE_TAG',
  'TOO_MANY_IDS',
] as const
export type ReferenceWriteReason = (typeof REFERENCE_WRITE_REASONS)[number]

/**
 * A refused nutrient or effect write, in both modes. Local: thrown by the
 * writers in `db/referenceOperations.ts`. Cloud: a `BAD_USER_INPUT` with one
 * of `REFERENCE_WRITE_REASONS`, turned into this class by the hooks.
 */
export class ReferenceWriteError extends Error {
  readonly reason: ReferenceWriteReason
  readonly field?: string
  constructor(reason: ReferenceWriteReason, message: string, field?: string) {
    super(message)
    this.name = 'ReferenceWriteError'
    this.reason = reason
    if (field !== undefined) this.field = field
  }
}

/**
 * The error a cloud write rejects with: a refusal with one of the shared
 * reasons becomes `ReferenceWriteError`; anything else passes as it is.
 */
export function referenceWriteError(err: unknown): unknown {
  if (!CombinedGraphQLErrors.is(err)) return err
  for (const e of err.errors) {
    const reason = e.extensions?.reason
    if (
      typeof reason === 'string' &&
      (REFERENCE_WRITE_REASONS as readonly string[]).includes(reason)
    ) {
      const field = e.extensions?.field
      return new ReferenceWriteError(
        reason as ReferenceWriteReason,
        e.message,
        typeof field === 'string' ? field : undefined,
      )
    }
  }
  return err
}

/** At most this many nutrients per item (server `MAX_ITEM_NUTRIENTS`). */
export const MAX_ITEM_NUTRIENTS = 100
/** At most this many rows in one conversion (server `MAX_MERGE_IDS`). */
export const MAX_CONVERSION_ROWS = 200

/** A ref of a write, or `REFERENCE_REF_INVALID`. */
export function refOrThrow(text: string, field: string): ReferenceRef {
  const ref = parseRef(text)
  if (!ref) {
    throw new ReferenceWriteError(
      'REFERENCE_REF_INVALID',
      `${field} must be 'b:<key>' or 'h:<id>'.`,
      field,
    )
  }
  return ref
}

type BuiltInRow = BuiltInNutrient | BuiltInEffect | BuiltInNutrientEffect

/** The built-in row of `kind` and `key`, retired rows included; `undefined` when none. */
export function builtInRowOf(
  kind: ReferenceKind,
  key: string,
): BuiltInRow | undefined {
  const rows: readonly BuiltInRow[] =
    kind === 'nutrient'
      ? BUILT_IN_REFERENCE.nutrients
      : kind === 'effect'
        ? BUILT_IN_REFERENCE.effects
        : BUILT_IN_REFERENCE.nutrientEffects
  return rows.find((row) => row.key === key)
}

/** The built-in row, or `REFERENCE_KEY_UNKNOWN`. */
export function builtInRowOrThrow(
  kind: ReferenceKind,
  key: string,
): BuiltInRow {
  const row = builtInRowOf(kind, key)
  if (!row) {
    throw new ReferenceWriteError(
      'REFERENCE_KEY_UNKNOWN',
      `No built-in ${kind} has this key.`,
    )
  }
  return row
}

/** A clean names map with at least one name, or `NAME_REQUIRED`. */
export function requiredReferenceNames(
  names: ReferenceNames | null | undefined,
): ReferenceNames {
  const clean = normaliseNames(names)
  if (Object.keys(clean).length === 0) {
    throw new ReferenceWriteError(
      'NAME_REQUIRED',
      'A name is required.',
      'names',
    )
  }
  return clean
}

/** The fields of a household version, as a web write sends them (both modes). */
export interface ReferenceOverrideFields {
  names?: ReferenceNames | null
  description?: string | null
  links?: readonly LinkInputLike[] | null
  direction?: EffectDirection | null
  /** `effect` only. */
  goodDirection?: EffectDirection | null
  hidden?: boolean | null
}

export interface ReferenceOverrideWrite {
  data: ReferenceOverrideData
  hidden: boolean
}

// A title counts (plan PR L1b): a built-in link with a title added differs.
function sameLinks(a: readonly Link[], b: readonly Link[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (link, i) =>
        link.url === b[i]?.url &&
        (link.kind ?? null) === (b[i]?.kind ?? null) &&
        (link.title ?? null) === (b[i]?.title ?? null),
    )
  )
}

function refuseField(kind: ReferenceKind, field: string): ReferenceWriteError {
  return new ReferenceWriteError(
    'REFERENCE_FIELD_INVALID',
    `A household version of a ${kind} cannot replace ${field}.`,
    field,
  )
}

/**
 * The `data` and `hidden` of a household version of `builtIn` (the twin of
 * the server's `referenceOverrideForWrite`). Only the REPLACED fields are
 * stored: a field left out, or equal to the built-in value, is not, so a
 * later fix of the built-in value still reaches the household.
 *
 * Throws `ReferenceWriteError` (a field of another kind), `TextTooLongError`
 * and, unless `forImport`, `LinksInvalidError`. An import DROPS a broken
 * link instead; an import that dropped EVERY link keeps the built-in links.
 */
export function referenceOverrideForLocalWrite(
  kind: ReferenceKind,
  builtIn: BuiltInRow,
  input: ReferenceOverrideFields,
  { forImport = false }: { forImport?: boolean } = {},
): ReferenceOverrideWrite {
  const isLink = kind === 'nutrientEffect'
  if (isLink && input.names != null) throw refuseField(kind, 'names')
  if (!isLink && input.direction != null) throw refuseField(kind, 'direction')
  if (!isLink && input.hidden != null) throw refuseField(kind, 'hidden')
  if (kind !== 'effect' && input.goodDirection != null) {
    throw refuseField(kind, 'goodDirection')
  }

  const data: ReferenceOverrideData = {}

  if (input.names != null && !isLink) {
    const names = normaliseNames(input.names)
    const shipped = (builtIn as BuiltInNutrient | BuiltInEffect).names
    if (names.en !== shipped.en || names.tw !== shipped.tw) {
      data.names = { ...names }
    }
  }

  const description = cleanText(input.description)
  if (description !== null) data.description = description

  if (input.links != null) {
    const links = forImport
      ? checkLinks(input.links, { entity: kind, keepUnknownKinds: true }).links
      : linksForLocalWrite(input.links, kind)
    const allDropped = forImport && links.length === 0 && input.links.length > 0
    if (!allDropped && !sameLinks(links, builtIn.links)) data.links = links
  }

  if (
    isLink &&
    input.direction != null &&
    input.direction !== (builtIn as BuiltInNutrientEffect).direction
  ) {
    data.direction = input.direction
  }

  if (
    input.goodDirection != null &&
    input.goodDirection !== (builtIn as BuiltInEffect).goodDirection
  ) {
    data.goodDirection = input.goodDirection
  }

  return { data, hidden: isLink ? input.hidden === true : false }
}

// ── The write inputs of the hooks and the local writers (both modes) ──
//
// Names are a map (`{ en?, tw? }`); the cloud hooks send them as pairs
// (`toNamePairs`). On an update a field left out (`undefined`) keeps the
// stored value; `description: null` or `''` clears it; `parentRef: null`
// makes a nutrient top-level.

export interface NutrientWriteInput {
  names?: ReferenceNames | null
  description?: string | null
  /** 'b:<key>' (a built-in nutrient) or 'h:<id>' (an own one). */
  parentRef?: string | null
  links?: readonly LinkInputLike[] | null
}

export interface EffectWriteInput {
  names?: ReferenceNames | null
  description?: string | null
  /** Left out: keep the stored value. `null`: no good direction. */
  goodDirection?: EffectDirection | null
  links?: readonly LinkInputLike[] | null
}

export interface NutrientEffectWriteInput {
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  description?: string | null
  links?: readonly LinkInputLike[] | null
}

export interface ItemNutrientWriteInput {
  nutrientRef: string
  /** Absent: `contains`. */
  level?: 'contains' | 'high' | 'declined' | null
  amount?: number | null
  /** g, mg or µg. */
  unit?: string | null
  /** 100g or 100mL. */
  basis?: string | null
  links?: readonly LinkInputLike[] | null
}

export type TagConversionAction = 'convert' | 'own' | 'keep' | 'delete'

/** One tag of the tag conversion (design 10.8). */
export interface TagConversionRowInput {
  tagId: string
  action: TagConversionAction
  /** `convert`: 'b:<key>' or an own 'h:<id>'. Other actions: absent. */
  nutrientRef?: string | null
  /** `convert` to a built-in nutrient with "Keep my name"; `own`: the new row's names. */
  names?: ReferenceNames | null
}

export interface TagConversionResult {
  converted: number
  created: number
  deleted: number
  /** Tags deleted in the meantime, or `delete` for a tag that has items. */
  skipped: string[]
}
