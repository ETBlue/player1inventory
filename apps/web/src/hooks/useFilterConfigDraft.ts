import { useCallback, useState } from 'react'
import type { ConsumableFilter } from '@/lib/filterUtils'
import { buildFilterConfig } from '@/lib/shelfUtils'
import {
  type ConsumableRule,
  consumableRuleOf,
  type FilterConfig,
} from '@/types'
import { type RelationDraft, useRelationDraft } from './useRelationDraft'

// The draft of the shelf Filters tab (design
// docs/features/shelf/2026-12-19-shelf-filters-save-design.md). A press
// changes only the draft; the tab's top bar Save sends `config` in ONE
// write.
//
// It reuses `useRelationDraft` for the three badge lists, so they follow the
// same rules as the item tabs and the Settings Items tabs: the draft holds
// only the person's OWN presses, and the saved lists come from the server
// (or Dexie) on every render. The Consumable rule is one more value: `null`
// means "not changed".

export interface FilterConfigDraftOptions {
  /** `false`: nothing may change (read only). The draft is emptied. */
  canEdit?: boolean
}

/** Every tag, vendor and recipe id, or `undefined` while a list loads. */
export interface FilterConfigExistingIds {
  tagIds: readonly string[] | undefined
  vendorIds: readonly string[] | undefined
  recipeIds: readonly string[] | undefined
}

export interface FilterConfigDraft {
  tags: RelationDraft
  vendors: RelationDraft
  /** A Not consumable rule (shown) cannot ADD a recipe; it can remove one. */
  recipes: RelationDraft
  /** The rule shown: the draft's, else the saved one. `undefined` is All. */
  rule: ConsumableRule | undefined
  /** Choose a rule, in the draft only. */
  setRule: (value: ConsumableFilter) => void
  /** Takes every shown recipe out, in the draft only. */
  clearRecipes: () => void
  /** The draft differs from the saved config. */
  dirty: boolean
  /**
   * What a Save sends: the LATEST saved config plus the person's own
   * changes, built with `buildFilterConfig` (shelf consumable decision C21).
   */
  config: FilterConfig
  /** After a Save that worked: takes out of the draft what `sent` holds. */
  reset: (sent: FilterConfig) => void
}

const NO_IDS: readonly string[] = []

const ruleOf = (value: ConsumableFilter): ConsumableRule | undefined =>
  value === 'all' ? undefined : value

export function useFilterConfigDraft(
  saved: FilterConfig | undefined,
  existing: FilterConfigExistingIds,
  { canEdit = true }: FilterConfigDraftOptions = {},
): FilterConfigDraft {
  const savedRule = consumableRuleOf(saved?.consumable)

  // ── The rule ──
  const [ruleState, setRuleState] = useState<ConsumableFilter | null>(null)
  // The clean-up: read only, or a draft equal to the saved rule, is no
  // change. It is stored, as in `useRelationDraft`, so a rule that matched
  // once does not come back when the saved rule moves again.
  const ruleDraft =
    !canEdit || (ruleState !== null && ruleOf(ruleState) === savedRule)
      ? null
      : ruleState
  if (ruleDraft !== ruleState) {
    // Setting state during render: React renders again at once
    setRuleState(ruleDraft)
  }
  const rule = ruleDraft === null ? savedRule : ruleOf(ruleDraft)

  // ── The three badge lists ──
  const tags = useRelationDraft(saved?.tagIds ?? NO_IDS, existing.tagIds, {
    canEdit,
  })
  const vendors = useRelationDraft(
    saved?.vendorIds ?? NO_IDS,
    existing.vendorIds,
    { canEdit },
  )
  const recipes = useRelationDraft(
    saved?.recipeIds ?? NO_IDS,
    existing.recipeIds,
    { canEdit, canAdd: rule !== 'notConsumable' },
  )

  const setRule = useCallback(
    (value: ConsumableFilter) => {
      if (canEdit) setRuleState(value)
    },
    [canEdit],
  )

  const { press: pressRecipe, shown: shownRecipes } = recipes
  const clearRecipes = useCallback(() => {
    for (const id of shownRecipes) pressRecipe(id)
  }, [shownRecipes, pressRecipe])

  const { reset: resetTags } = tags
  const { reset: resetVendors } = vendors
  const { reset: resetRecipes } = recipes
  const reset = useCallback(
    (sent: FilterConfig) => {
      resetTags(sent.tagIds ?? NO_IDS)
      resetVendors(sent.vendorIds ?? NO_IDS)
      resetRecipes(sent.recipeIds ?? NO_IDS)
      const sentRule = consumableRuleOf(sent.consumable)
      setRuleState((s) => (s !== null && ruleOf(s) === sentRule ? null : s))
    },
    [resetTags, resetVendors, resetRecipes],
  )

  const config = buildFilterConfig(saved, {
    tagIds: tags.shown,
    vendorIds: vendors.shown,
    recipeIds: recipes.shown,
    consumable: rule,
  })

  return {
    tags,
    vendors,
    recipes,
    rule,
    setRule,
    clearRecipes,
    dirty: ruleDraft !== null || tags.dirty || vendors.dirty || recipes.dirty,
    config,
    reset,
  }
}
