// Nutrient suggestions from the template (catalog templates design
// 2026-12-10, section 10.3.5, owner answer Q2; plan PR N3b). The template
// never links an item to a nutrient on its own: it SUGGESTS a level, and a
// person accepts or declines it. Used by the item Nutrients tab and by the
// "Nutrients" step of "Add from template".
//
// | Stored row for the nutrient | The suggestion |
// |---|---|
// | none | shown |
// | `contains` or `high` (accepted, or added by hand) | not shown |
// | `declined`, with the amount the template has now | not shown |
// | `declined`, with another amount (the template changed) | shown again |
import type { TemplateItem } from '@/data/template/types'
import {
  type AmountUnit,
  type NutrientLimits,
  nutrientSuggestion,
} from '@/types'
import type { ItemNutrientView } from './referenceView'
import type { ItemNutrientWriteInput } from './referenceWrites'

export interface NutrientSuggestion {
  /** `b:<key>`: the template names built-in nutrients only. */
  nutrientRef: string
  /** The raw amount per 100 g or 100 mL as sold; `null` for a category rule. */
  amount: number | null
  unit: AmountUnit | null
  basis: '100g' | '100mL' | null
  /** A rule that is a food category: the template says the food is in it. */
  inCategory: boolean
  /** The data source (TFDA or FDC page). */
  source: string
  /** The level the limits give, or `null`: under both limits, or a rule a number cannot reach. */
  suggested: 'high' | 'contains' | null
}

/** What a person chose for one suggestion. */
export type SuggestionDecision = 'accept' | 'decline'

interface NutrientRow {
  ref: string
  limits: NutrientLimits
  retired: unknown
}

type StoredRow = Pick<
  ItemNutrientView,
  'nutrientRef' | 'level' | 'amount' | 'unit' | 'basis'
>

function sameAmount(
  stored: StoredRow,
  suggestion: NutrientSuggestion,
): boolean {
  return (
    (stored.amount ?? null) === suggestion.amount &&
    (stored.unit ?? null) === suggestion.unit &&
    (stored.basis ?? null) === suggestion.basis
  )
}

/** Every suggestion the template has for one item, decided or not. */
export function allNutrientSuggestionsOf(
  templateItem: Pick<TemplateItem, 'nutrients'> | undefined,
  nutrients: readonly NutrientRow[],
): NutrientSuggestion[] {
  if (!templateItem?.nutrients) return []
  const byRef = new Map(nutrients.map((n) => [n.ref, n]))
  const out: NutrientSuggestion[] = []
  for (const [key, entry] of Object.entries(templateItem.nutrients)) {
    if (!entry) continue
    const nutrientRef = `b:${key}`
    const nutrient = byRef.get(nutrientRef)
    // A nutrient the household reference does not list (retired) is not suggested
    if (!nutrient || nutrient.retired) continue
    const hasAmount =
      entry.amount !== undefined &&
      entry.unit !== undefined &&
      entry.basis !== undefined
    let suggested: NutrientSuggestion['suggested'] = null
    if (hasAmount) {
      suggested = nutrientSuggestion(
        {
          value: entry.amount as number,
          unit: entry.unit as AmountUnit,
          basis: entry.basis as '100g' | '100mL',
        },
        nutrient.limits,
      )
    } else if (entry.inCategory) {
      suggested = 'contains'
    }
    out.push({
      nutrientRef,
      amount: hasAmount ? (entry.amount as number) : null,
      unit: hasAmount ? (entry.unit as AmountUnit) : null,
      basis: hasAmount ? (entry.basis as '100g' | '100mL') : null,
      inCategory: entry.inCategory === true,
      source: entry.source,
      suggested,
    })
  }
  return out
}

/**
 * The suggestions still to decide: those with no stored row for their
 * nutrient, and those declined at another amount (the table above).
 */
export function openNutrientSuggestions(
  suggestions: readonly NutrientSuggestion[],
  stored: readonly StoredRow[],
): NutrientSuggestion[] {
  const byRef = new Map(stored.map((row) => [row.nutrientRef, row]))
  return suggestions.filter((suggestion) => {
    const row = byRef.get(suggestion.nutrientRef)
    if (!row) return true
    return row.level === 'declined' && !sameAmount(row, suggestion)
  })
}

/**
 * The `ItemNutrient` row a decision writes. Accept takes the suggested
 * level, or `contains` when the amount is under both limits (the person
 * judged it). Decline keeps the amount it was shown, so the same amount
 * never comes back.
 */
export function rowOfDecision(
  suggestion: NutrientSuggestion,
  decision: SuggestionDecision,
): ItemNutrientWriteInput {
  return {
    nutrientRef: suggestion.nutrientRef,
    level:
      decision === 'decline'
        ? 'declined'
        : (suggestion.suggested ?? 'contains'),
    amount: suggestion.amount,
    unit: suggestion.unit,
    basis: suggestion.basis,
    links: [{ url: suggestion.source }],
  }
}

/** A stored row back into the write shape (the item tab sends the whole list). */
export function writeInputOf(row: ItemNutrientView): ItemNutrientWriteInput {
  return {
    nutrientRef: row.nutrientRef,
    level: row.level,
    amount: row.amount,
    unit: row.unit,
    basis: row.basis,
    links: row.links,
  }
}

// ── "Add from template": the Nutrients step (design 10.3.5) ──

/** The suggestions of one item: a picked template item, or an item the household has. */
export interface NutrientSuggestionGroup {
  /** `new:<template key>` or `item:<item id>`. */
  key: string
  /** The item's shown name, already through `displayName`. */
  label: string
  suggestions: NutrientSuggestion[]
}

/** The key of one decision: the group key and the nutrient ref. */
export function decisionKey(groupKey: string, nutrientRef: string): string {
  return `${groupKey}|${nutrientRef}`
}

/**
 * "Accept all suggested": every shown row with a suggested level is
 * accepted. A row the person declined stays declined, and a row under both
 * limits stays open (the person judges it).
 */
export function acceptAllSuggested(
  groups: readonly NutrientSuggestionGroup[],
  decisions: ReadonlyMap<string, SuggestionDecision>,
): Map<string, SuggestionDecision> {
  const next = new Map(decisions)
  for (const group of groups) {
    for (const suggestion of group.suggestions) {
      const key = decisionKey(group.key, suggestion.nutrientRef)
      if (suggestion.suggested !== null && next.get(key) !== 'decline') {
        next.set(key, 'accept')
      }
    }
  }
  return next
}

/**
 * The rows the decisions write, after Add: one per DECIDED row only, so a
 * row the person left alone writes nothing (nothing is accepted by
 * default). `itemIdOf` gives the item of a group (a new item's id comes
 * from the run); a group with no item writes nothing.
 */
export function rowsOfDecisions(
  groups: readonly NutrientSuggestionGroup[],
  decisions: ReadonlyMap<string, SuggestionDecision>,
  itemIdOf: (groupKey: string) => string | undefined,
): (ItemNutrientWriteInput & { itemId: string })[] {
  const rows: (ItemNutrientWriteInput & { itemId: string })[] = []
  for (const group of groups) {
    const itemId = itemIdOf(group.key)
    if (!itemId) continue
    for (const suggestion of group.suggestions) {
      const decision = decisions.get(
        decisionKey(group.key, suggestion.nutrientRef),
      )
      if (!decision) continue
      rows.push({ itemId, ...rowOfDecision(suggestion, decision) })
    }
  }
  return rows
}
