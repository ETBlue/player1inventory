// Pure helpers for Settings › Nutrients and Settings › Effects (catalog
// templates design 10.9; plan PR N3, task N3.1). The pages read the views
// of `lib/referenceView.ts` (both modes) and never the built-in data itself.

import { sameLinks } from '@/lib/linkField'
import type {
  EffectView,
  NutrientEffectView,
  NutrientView,
} from '@/lib/referenceView'
import {
  type LocalizedText,
  namesInclude,
  type ReferenceDescription,
  type ReferenceNames,
} from '@/types'

/** A description in the app language: a household text as it is, a built-in text in `language`. */
export function descriptionText(
  description: ReferenceDescription,
  language: keyof LocalizedText,
): string {
  if (description === null) return ''
  if (typeof description === 'string') return description
  return description[language]
}

export interface NutrientTreeRow {
  nutrient: NutrientView
  /** 0 for a top-level nutrient. */
  depth: number
}

/**
 * The nutrients as a tree: each parent, then its children, in the order of
 * the list (built-in rows first, then own rows). A row whose parent is not
 * in the list is top level. With a search text, only the rows whose names
 * match (in any language) stay, each at its own depth.
 */
export function nutrientTree(
  nutrients: readonly NutrientView[],
  query = '',
): NutrientTreeRow[] {
  const refs = new Set(nutrients.map((n) => n.ref))
  const children = new Map<string | null, NutrientView[]>()
  for (const nutrient of nutrients) {
    const parent =
      nutrient.parentRef !== null && refs.has(nutrient.parentRef)
        ? nutrient.parentRef
        : null
    const list = children.get(parent) ?? []
    list.push(nutrient)
    children.set(parent, list)
  }
  const rows: NutrientTreeRow[] = []
  const seen = new Set<string>()
  const visit = (parent: string | null, depth: number) => {
    for (const nutrient of children.get(parent) ?? []) {
      // A parent loop in hand-edited data must not loop forever
      if (seen.has(nutrient.ref)) continue
      seen.add(nutrient.ref)
      rows.push({ nutrient, depth })
      visit(nutrient.ref, depth + 1)
    }
  }
  visit(null, 0)
  const q = query.trim()
  if (q === '') return rows
  return rows.filter((row) => namesInclude(row.nutrient.names, q))
}

/** The links that count: not hidden by a household version, not retired. */
export function shownLinks(
  links: readonly NutrientEffectView[],
): NutrientEffectView[] {
  return links.filter((link) => !link.hidden && !link.retired)
}

/** Every nutrient → effect link of every nutrient, in list order. */
export function allLinks(
  nutrients: readonly NutrientView[],
): NutrientEffectView[] {
  return nutrients.flatMap((n) => n.effects)
}

/** Per effect ref: how many shown links lower it and how many raise it. */
export function effectLinkCounts(
  nutrients: readonly NutrientView[],
): Map<string, { lowers: number; raises: number }> {
  const counts = new Map<string, { lowers: number; raises: number }>()
  for (const link of shownLinks(allLinks(nutrients))) {
    const count = counts.get(link.effectRef) ?? { lowers: 0, raises: 0 }
    count[link.direction] += 1
    counts.set(link.effectRef, count)
  }
  return counts
}

/** The number of rows whose built-in value changed since the household version (design 10.2.4). */
export function builtInChangedCount(
  rows: readonly { builtInChangedSince: boolean }[] | undefined,
): number {
  return rows?.filter((row) => row.builtInChangedSince).length ?? 0
}

function sameNames(a: ReferenceNames, b: ReferenceNames): boolean {
  return (a.en ?? '') === (b.en ?? '') && (a.tw ?? '') === (b.tw ?? '')
}

export type ComparedField = 'names' | 'description' | 'links' | 'limits'

/**
 * The fields where the household version differs from the built-in value
 * now (design 10.2.4, "the fields that differ"). Empty for a row with no
 * household version.
 */
export function differingFields(
  row: NutrientView | EffectView,
  language: keyof LocalizedText,
): ComparedField[] {
  const builtIn = row.builtIn
  if (builtIn === null) return []
  const fields: ComparedField[] = []
  if (!sameNames(row.names, builtIn.names)) fields.push('names')
  if (
    descriptionText(row.description, language) !==
    descriptionText(builtIn.description, language)
  ) {
    fields.push('description')
  }
  if (!sameLinks(row.links, builtIn.links)) fields.push('links')
  if (
    'limits' in row &&
    'limits' in builtIn &&
    JSON.stringify(row.limits) !== JSON.stringify(builtIn.limits)
  ) {
    fields.push('limits')
  }
  return fields
}
