// Item nutrients come from the template, as a whole (owner change of
// 2026-12-17, which replaces design 10.3.5 and 10.10; design guide
// `patterns/nutrients-and-effects.mdx`, *Item nutrients come from the
// template*). Nobody edits them by hand:
//
// | When | What is written |
// |---|---|
// | a template item is picked ("Add from template", onboarding, Add Item) | its template nutrients, with the new item |
// | "Add nutrients" in "Add from template" | the template nutrients of every listed item that has none |
// | a new app version changes the template's nutrients | `templateNutrientUpdates`: each item that follows the template gets the current rows |
//
// A template nutrient whose amount is under both limits gets no row: a row
// needs a level, and every stored level counts for the effects.
import { BUILT_IN_NUTRIENTS } from '@p1i/types'
import type { TemplateItem } from '@/data/template/types'
import {
  type AmountUnit,
  type NutrientLimits,
  nutrientSuggestion,
} from '@/types'
import { templateItemOf } from './addFromTemplate'
import type { NamedRow } from './catalogNameRows'
import type { ItemNutrientView } from './referenceView'
import type { ItemNutrientWriteInput } from './referenceWrites'

/** The part of a nutrient the levels need. */
export interface NutrientLimitsRow {
  ref: string
  limits: NutrientLimits
  retired?: unknown
}

/** The household's nutrients, or the built-in ones while they load. */
export function nutrientLimitsOf(
  views: readonly NutrientLimitsRow[] | undefined,
): readonly NutrientLimitsRow[] {
  return (
    views ??
    BUILT_IN_NUTRIENTS.map((n) => ({
      ref: `b:${n.key}`,
      limits: n.limits,
      retired: n.retired,
    }))
  )
}

/**
 * The rows the template gives one item, sorted by nutrient. A level comes
 * from the limits (`nutrientSuggestion`), or "contains" for a food-category
 * rule. A retired or unknown nutrient, and an amount under both limits,
 * give no row.
 */
export function templateNutrientRows(
  templateItem: Pick<TemplateItem, 'nutrients'> | undefined,
  nutrients: readonly NutrientLimitsRow[],
): ItemNutrientWriteInput[] {
  if (!templateItem?.nutrients) return []
  const byRef = new Map(nutrients.map((n) => [n.ref, n]))
  const rows: ItemNutrientWriteInput[] = []
  for (const [key, entry] of Object.entries(templateItem.nutrients)) {
    if (!entry) continue
    const nutrientRef = `b:${key}`
    const nutrient = byRef.get(nutrientRef)
    if (!nutrient || nutrient.retired) continue
    const hasAmount =
      entry.amount !== undefined &&
      entry.unit !== undefined &&
      entry.basis !== undefined
    const level = hasAmount
      ? nutrientSuggestion(
          {
            value: entry.amount as number,
            unit: entry.unit as AmountUnit,
            basis: entry.basis as '100g' | '100mL',
          },
          nutrient.limits,
        )
      : entry.inCategory
        ? 'contains'
        : null
    if (!level) continue
    rows.push({
      nutrientRef,
      level,
      amount: hasAmount ? (entry.amount as number) : null,
      unit: hasAmount ? (entry.unit as string) : null,
      basis: hasAmount ? (entry.basis as string) : null,
      links: [{ url: entry.source }],
    })
  }
  return rows.sort((a, b) => a.nutrientRef.localeCompare(b.nutrientRef))
}

type StoredRow = Pick<
  ItemNutrientView,
  'nutrientRef' | 'level' | 'amount' | 'unit' | 'basis' | 'links'
>

/**
 * True when an item's stored rows came from the template: at least one row
 * has an amount. Only the template writes amounts now; a row a tag
 * conversion made has none, and is left alone.
 */
export function followsTemplate(stored: readonly StoredRow[]): boolean {
  return stored.some((row) => row.amount !== null && row.amount !== undefined)
}

function rowKey(row: ItemNutrientWriteInput | StoredRow): string {
  return JSON.stringify([
    row.nutrientRef,
    row.level ?? 'contains',
    row.amount ?? null,
    row.unit ?? null,
    row.basis ?? null,
    (row.links ?? []).map((link) => link.url).sort(),
  ])
}

/** True when the stored rows are the template rows, in any order. */
export function sameNutrientRows(
  stored: readonly StoredRow[],
  rows: readonly ItemNutrientWriteInput[],
): boolean {
  if (stored.length !== rows.length) return false
  const keys = new Set(stored.map(rowKey))
  return rows.every((row) => keys.has(rowKey(row)))
}

/** The whole nutrient list one item gets. */
export interface ItemNutrientReplace {
  itemId: string
  rows: ItemNutrientWriteInput[]
  /** True when a stored row is not in `rows`: the write must remove it. */
  dropsRows: boolean
}

interface HouseholdItem extends NamedRow {
  id: string
}

/**
 * The items whose stored template rows differ from the template now (a new
 * app version changed them). An item that no longer matches a template item
 * (renamed) keeps its rows.
 */
export function templateNutrientUpdates(
  items: readonly HouseholdItem[],
  stored: ReadonlyMap<string, readonly StoredRow[]>,
  templateItems: readonly TemplateItem[],
  nutrients: readonly NutrientLimitsRow[],
): ItemNutrientReplace[] {
  const out: ItemNutrientReplace[] = []
  for (const item of items) {
    const rows = stored.get(item.id) ?? []
    if (!followsTemplate(rows)) continue
    const templateItem = templateItemOf(item, templateItems)
    if (!templateItem) continue
    const next = templateNutrientRows(templateItem, nutrients)
    if (sameNutrientRows(rows, next)) continue
    const refs = new Set(next.map((row) => row.nutrientRef))
    out.push({
      itemId: item.id,
      rows: next,
      dropsRows: rows.some((row) => !refs.has(row.nutrientRef)),
    })
  }
  return out
}

/**
 * The household's items with no nutrient row whose template item has
 * nutrients: the list beside "Add nutrients" in "Add from template".
 */
export function itemsThatCanGetNutrients<T extends HouseholdItem>(
  items: readonly T[],
  stored: ReadonlyMap<string, readonly StoredRow[]>,
  templateItems: readonly TemplateItem[],
  nutrients: readonly NutrientLimitsRow[],
): { item: T; rows: ItemNutrientWriteInput[] }[] {
  const out: { item: T; rows: ItemNutrientWriteInput[] }[] = []
  for (const item of items) {
    if ((stored.get(item.id) ?? []).length > 0) continue
    const rows = templateNutrientRows(
      templateItemOf(item, templateItems),
      nutrients,
    )
    if (rows.length > 0) out.push({ item, rows })
  }
  return out
}
