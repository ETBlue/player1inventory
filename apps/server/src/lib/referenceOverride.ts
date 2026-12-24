// What a household version of a built-in row stores (catalog templates design
// 2026-12-10, 10.2.2; plan PR N1c-1, task N1c.1).
//
// `referenceOverrideForWrite` is the ONLY code that builds the `data` and
// `hidden` columns of a `ReferenceOverride` row. `householdReference`
// (lib/reference.ts) reads them back defensively; this file keeps the shapes
// it reads.
//
// | Field | Kinds | Checked by | Stored when |
// |---|---|---|---|
// | `names` | nutrient, effect | `namesForWrite` (no mirror: no old bundle reads it) | it differs from the built-in names |
// | `description` | all three | `descriptionForWrite` (1000 code points) | it is not blank |
// | `links` | all three | `linksForWrite`, the kind's own link rule | it differs from the built-in links |
// | `direction` | nutrientEffect | the GraphQL enum | it differs from the built-in direction |
// | `goodDirection` | effect | the GraphQL enum | it differs from the built-in good direction |
// | `hidden` | nutrientEffect | the GraphQL type | a column, not `data` |
//
// Only the REPLACED fields go into `data` (design 10.5, "data holds only the
// replaced fields"): a field left out, or equal to the built-in value, is not
// stored, so a later fix of the built-in value still reaches it.
import {
  BUILT_IN_REFERENCE,
  type BuiltInEffect,
  type BuiltInNutrient,
  type BuiltInNutrientEffect,
  type EffectDirection,
  type Link,
  type ReferenceKind,
  type ReferenceNames,
} from '@p1i/types'
import { GraphQLError } from 'graphql'
import { namesForWrite } from './catalogNames.js'
import { linksForWrite } from './links.js'
import { descriptionForWrite } from './longText.js'

/** `extensions.reason` for a field this kind of version cannot replace. */
export const REFERENCE_FIELD_INVALID = 'REFERENCE_FIELD_INVALID'

export interface ReferenceOverrideFields {
  names?: readonly { lang: string; value: string }[] | null
  description?: string | null
  links?: readonly { url: string; kind?: string | null; title?: string | null }[] | null
  direction?: EffectDirection | null
  goodDirection?: EffectDirection | null
  hidden?: boolean | null
}

export interface ReferenceOverrideWrite {
  data: {
    names?: ReferenceNames
    description?: string
    links?: Link[]
    direction?: EffectDirection
    goodDirection?: EffectDirection
  }
  hidden: boolean
}

type BuiltInRow = BuiltInNutrient | BuiltInEffect | BuiltInNutrientEffect

/** The built-in row of `kind` and `key`, retired rows included; `undefined` when none. */
export function builtInRowOf(kind: ReferenceKind, key: string): BuiltInRow | undefined {
  const rows: readonly BuiltInRow[] =
    kind === 'nutrient'
      ? BUILT_IN_REFERENCE.nutrients
      : kind === 'effect'
        ? BUILT_IN_REFERENCE.effects
        : BUILT_IN_REFERENCE.nutrientEffects
  return rows.find((row) => row.key === key)
}

function refuseField(kind: ReferenceKind, field: string): GraphQLError {
  return new GraphQLError(`A household version of a ${kind} cannot replace ${field}.`, {
    extensions: { code: 'BAD_USER_INPUT', reason: REFERENCE_FIELD_INVALID, field },
  })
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

/**
 * The `data` and `hidden` of a household version of `builtIn`, from the
 * input. Throws `BAD_USER_INPUT` for a field of another kind, a refused name,
 * a text over 1000 code points or a broken link.
 */
export function referenceOverrideForWrite(
  kind: ReferenceKind,
  builtIn: BuiltInRow,
  input: ReferenceOverrideFields,
  // An import DROPS a broken link instead of refusing (plan PR N1c-2), like
  // every other import (`linksForWrite`, `forImport`).
  { forImport = false }: { forImport?: boolean } = {},
): ReferenceOverrideWrite {
  const isLink = kind === 'nutrientEffect'
  if (isLink && input.names != null) throw refuseField(kind, 'names')
  if (!isLink && input.direction != null) throw refuseField(kind, 'direction')
  if (!isLink && input.hidden != null) throw refuseField(kind, 'hidden')
  if (kind !== 'effect' && input.goodDirection != null) throw refuseField(kind, 'goodDirection')

  const data: ReferenceOverrideWrite['data'] = {}

  if (input.names != null && !isLink) {
    const names = namesForWrite({ names: input.names })?.names ?? {}
    const shipped = (builtIn as BuiltInNutrient | BuiltInEffect).names
    if (names.en !== shipped.en || names.tw !== shipped.tw) data.names = { ...names }
  }

  const { description } = descriptionForWrite({ description: input.description ?? undefined })
  if (typeof description === 'string' && description !== '') data.description = description

  const { links } = linksForWrite({ links: input.links }, { entity: kind, forImport })
  // An import that dropped EVERY link of the file keeps the built-in links:
  // an empty list would read as "this household has no sources".
  const allDropped = forImport && links !== undefined && links.length === 0 && (input.links?.length ?? 0) > 0
  if (links !== undefined && !allDropped && !sameLinks(links, builtIn.links)) data.links = links

  if (isLink && input.direction != null && input.direction !== (builtIn as BuiltInNutrientEffect).direction) {
    data.direction = input.direction
  }

  if (
    kind === 'effect' &&
    input.goodDirection != null &&
    input.goodDirection !== (builtIn as BuiltInEffect).goodDirection
  ) {
    data.goodDirection = input.goodDirection
  }

  return { data, hidden: isLink ? input.hidden === true : false }
}
