// The tag conversion step of "Add from template" (catalog templates design
// 2026-12-10, section 10.8; plan PR N4). Pure functions: the page reads the
// household's tags, tag types, item counts and nutrients, and these build
// the default choices, the preview and the rows of the ONE write
// (`useConvertTags`). Nothing here writes.

import type { NutrientView } from '@/lib/referenceView'
import type {
  TagConversionAction,
  TagConversionRowInput,
} from '@/lib/referenceWrites'
import {
  type LocalizedNames,
  NUTRIENT_ALIASES,
  normaliseNames,
  parseRef,
  type Tag,
  type TagType,
} from '@/types'
import { rowNames } from './catalogNameRows'

/** The names of a tag type that mark the composition type (design 10.8 step 1). */
const COMPOSITION_TYPE_KEYS = ['composition', '成分'] as const

/**
 * The match key of a name: lower case, without a leading mark like "‼️" or
 * "★", spaces folded. "‼️Biogenic amines" and "biogenic amines" give the
 * same key. Only for the conversion match, not for a search.
 */
export function conversionMatchKey(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('en')
}

function namesOfRow(row: { name?: string; names?: LocalizedNames }) {
  return rowNames(row)
}

function keysOf(names: LocalizedNames | null | undefined): string[] {
  return Object.values(normaliseNames(names))
    .map(conversionMatchKey)
    .filter((key) => key !== '')
}

/** The id of the household's composition tag type, or `undefined` when none matches. */
export function findCompositionTypeId(
  tagTypes: readonly TagType[],
): string | undefined {
  const wanted = new Set<string>(COMPOSITION_TYPE_KEYS)
  return tagTypes.find((type) =>
    keysOf(namesOfRow(type)).some((key) => wanted.has(key)),
  )?.id
}

/**
 * Match key → nutrient ref. First the alias table (`NUTRIENT_ALIASES`), then
 * the built-in nutrients' names (the built-in ones and the household's
 * version), then the own nutrients' names. An earlier entry wins. A retired
 * nutrient is never a target.
 */
export function nutrientMatchIndex(
  nutrients: readonly NutrientView[],
): Map<string, string> {
  const index = new Map<string, string>()
  const add = (key: string, ref: string) => {
    if (key !== '' && !index.has(key)) index.set(key, ref)
  }
  const usable = nutrients.filter((n) => !n.retired)
  const builtInRefs = new Set(
    usable.filter((n) => n.origin !== 'own').map((n) => n.ref),
  )
  for (const [key, aliases] of Object.entries(NUTRIENT_ALIASES)) {
    const ref = `b:${key}`
    if (!builtInRefs.has(ref)) continue
    for (const alias of aliases) add(conversionMatchKey(alias), ref)
  }
  for (const n of usable) {
    if (n.origin === 'own') continue
    for (const key of [...keysOf(n.builtIn?.names), ...keysOf(n.names)]) {
      add(key, n.ref)
    }
  }
  for (const n of usable) {
    if (n.origin !== 'own') continue
    for (const key of keysOf(n.names)) add(key, n.ref)
  }
  return index
}

/** The nutrient a tag matches, by any of its names, or `null`. */
export function matchTag(
  tag: Tag,
  index: ReadonlyMap<string, string>,
): string | null {
  for (const key of keysOf(namesOfRow(tag))) {
    const ref = index.get(key)
    if (ref) return ref
  }
  return null
}

/** One row of the conversion step, as the person sets it. */
export interface ConversionDraft {
  tagId: string
  action: TagConversionAction
  /** The nutrient of a `convert` row; `null` for the other actions. */
  nutrientRef: string | null
  /** "Keep my name" (design 10.8 step 3); only read for a built-in nutrient. */
  keepName: boolean
}

/** Is the ref a built-in nutrient? "Keep my name" is only for those. */
export function isBuiltInRef(ref: string | null): boolean {
  return ref !== null && parseRef(ref)?.origin === 'builtIn'
}

/**
 * The default choice for every tag of the type (design 10.8 step 2): a
 * tag that matches a nutrient is converted with the built-in names; any
 * other tag is kept. In the tags' own order.
 */
export function defaultConversionDrafts(
  tags: readonly Tag[],
  typeId: string,
  index: ReadonlyMap<string, string>,
): ConversionDraft[] {
  return tags
    .filter((tag) => tag.typeId === typeId)
    .map((tag): ConversionDraft => {
      const ref = matchTag(tag, index)
      return ref
        ? {
            tagId: tag.id,
            action: 'convert',
            nutrientRef: ref,
            keepName: false,
          }
        : { tagId: tag.id, action: 'keep', nutrientRef: null, keepName: false }
    })
}

/** How many tags of the type match a nutrient: the work the step finds. */
export function countMatchingTags(
  tags: readonly Tag[],
  typeId: string,
  index: ReadonlyMap<string, string>,
): number {
  return defaultConversionDrafts(tags, typeId, index).filter(
    (d) => d.action === 'convert',
  ).length
}

/**
 * The names "Keep my name" writes: the tag's names, plus the built-in name
 * for each language the tag does not have (owner answer on PR #706). A tag
 * with only an EN name keeps the built-in TW name. The household version
 * replaces the whole names map, so a language left out would show the
 * other language's name instead.
 */
export function keptNames(
  tagNames: LocalizedNames,
  nutrient: NutrientView | undefined,
): LocalizedNames {
  // `builtIn` is set only on a household version; a plain built-in row's
  // own names are the built-in names
  const builtInNames = nutrient?.builtIn?.names ?? nutrient?.names
  return { ...normaliseNames(builtInNames), ...tagNames }
}

/**
 * The rows of the ONE write. `keep` rows are left out: they change
 * nothing. A built-in `convert` row with "Keep my name" carries
 * `keptNames`; an `own` row carries them as the new nutrient's names. "Keep my
 * name" on an own nutrient is ignored (an own nutrient is renamed on its
 * own page).
 */
export function conversionRows(
  drafts: readonly ConversionDraft[],
  tags: readonly Tag[],
  nutrients: readonly NutrientView[],
): TagConversionRowInput[] {
  const byId = new Map(tags.map((tag) => [tag.id, tag]))
  const byRef = new Map(nutrients.map((n) => [n.ref, n]))
  const rows: TagConversionRowInput[] = []
  for (const draft of drafts) {
    const tag = byId.get(draft.tagId)
    if (!tag || draft.action === 'keep') continue
    if (draft.action === 'convert') {
      if (!draft.nutrientRef) continue
      rows.push(
        draft.keepName && isBuiltInRef(draft.nutrientRef)
          ? {
              tagId: tag.id,
              action: 'convert',
              nutrientRef: draft.nutrientRef,
              names: keptNames(namesOfRow(tag), byRef.get(draft.nutrientRef)),
            }
          : {
              tagId: tag.id,
              action: 'convert',
              nutrientRef: draft.nutrientRef,
            },
      )
    } else if (draft.action === 'own') {
      rows.push({ tagId: tag.id, action: 'own', names: namesOfRow(tag) })
    } else {
      rows.push({ tagId: tag.id, action: 'delete' })
    }
  }
  return rows
}

/** What one tag becomes, as the preview shows it (design 10.8 step 4). */
export interface ConversionPreviewRow {
  tagId: string
  tagNames: LocalizedNames
  itemCount: number
  /** `merge`: a `convert` row whose nutrient another row also gets. */
  action: TagConversionAction | 'merge'
  /** The nutrient it becomes; `null` for an own nutrient not made yet, keep and delete. */
  nutrientRef: string | null
  /** The names the nutrient will show; `null` for keep and delete. */
  shownNames: LocalizedNames | null
  /** The nutrient's parent; `null` when it has none. */
  parentRef: string | null
}

/** The preview rows, one per tag, in the order of the drafts. */
export function conversionPreview(
  drafts: readonly ConversionDraft[],
  tags: readonly Tag[],
  itemCounts: ReadonlyMap<string, number>,
  nutrients: readonly NutrientView[],
): ConversionPreviewRow[] {
  const byId = new Map(tags.map((tag) => [tag.id, tag]))
  const byRef = new Map(nutrients.map((n) => [n.ref, n]))
  const refUses = new Map<string, number>()
  for (const d of drafts) {
    if (d.action === 'convert' && d.nutrientRef) {
      refUses.set(d.nutrientRef, (refUses.get(d.nutrientRef) ?? 0) + 1)
    }
  }
  return drafts.flatMap((d): ConversionPreviewRow[] => {
    const tag = byId.get(d.tagId)
    if (!tag) return []
    const tagNames = namesOfRow(tag)
    const base = {
      tagId: d.tagId,
      tagNames,
      itemCount: itemCounts.get(d.tagId) ?? 0,
    }
    if (d.action === 'convert' && d.nutrientRef) {
      const nutrient = byRef.get(d.nutrientRef)
      const keep = d.keepName && isBuiltInRef(d.nutrientRef)
      return [
        {
          ...base,
          action:
            (refUses.get(d.nutrientRef) ?? 0) > 1
              ? ('merge' as const)
              : ('convert' as const),
          nutrientRef: d.nutrientRef,
          shownNames: keep
            ? keptNames(tagNames, nutrient)
            : (nutrient?.names ?? {}),
          parentRef: nutrient?.parentRef ?? null,
        },
      ]
    }
    if (d.action === 'own') {
      return [
        {
          ...base,
          action: 'own' as const,
          nutrientRef: null,
          shownNames: tagNames,
          parentRef: null,
        },
      ]
    }
    return [
      {
        ...base,
        action: d.action,
        nutrientRef: null,
        shownNames: null,
        parentRef: null,
      },
    ]
  })
}
