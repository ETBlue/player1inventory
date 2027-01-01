// src/components/ItemFilters.tsx

import { Link } from '@tanstack/react-router'
import { Pencil } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ConsumableFilterDropdown } from '@/components/item/ConsumableFilterDropdown'
import { TrackingUnitFilterDropdown } from '@/components/item/TrackingUnitFilterDropdown'
import { RecipeFilterDropdown } from '@/components/recipe/RecipeFilterDropdown'
import { EffectFilterDropdown } from '@/components/reference/EffectFilterDropdown'
import { TagTypeDropdown } from '@/components/tag/TagTypeDropdown'
import { Button } from '@/components/ui/button'
import { VendorFilterDropdown } from '@/components/vendor/VendorFilterDropdown'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import {
  useAllItemNutrients,
  useEffects,
  useNutrients,
} from '@/hooks/useNutrients'
import { useTags, useTagsWithDepth, useTagTypes } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import { sortRowsByName } from '@/lib/catalogNameRows'
import {
  type EffectAxisPick,
  type EffectChoice,
  effectChoiceCounts,
  effectChoicesOf,
  type MinEvidenceChoice,
} from '@/lib/effectFilter'
import {
  type ConsumableFilter,
  calculateTagCount,
  filterItems,
} from '@/lib/filterUtils'
import type { TrackingUnitFilter } from '@/lib/trackingUnitFilter'
import { cn } from '@/lib/utils'
import type { Item, Recipe, Tag, TagType, Vendor } from '@/types'

// ---------------------------------------------------------------------------
// Shared prop types
// ---------------------------------------------------------------------------

interface ItemFiltersBaseProps {
  items: Item[] // search-scoped items for available tag option computation
  disabled?: boolean
  vendors?: Vendor[]
  recipes?: Recipe[]
  hideVendorFilter?: boolean
  hideRecipeFilter?: boolean
  /** When true, hides the Consumable filter (a list of consumable items only). DB variant only. */
  hideConsumableFilter?: boolean
  /** When true, hides the "Edit Tags" link. Use in contexts without router navigation (e.g. onboarding). */
  hideEditTagsLink?: boolean
}

// Props for the DB-driven (default) variant — no overrides needed
interface ItemFiltersDbProps extends ItemFiltersBaseProps {
  tagTypes?: undefined
  tags?: undefined
  tagsWithDepth?: undefined
  filterState?: undefined
  onFilterStateChange?: undefined
}

// Props for the controlled (props-driven) variant — all data comes from outside
interface ItemFiltersControlledProps extends ItemFiltersBaseProps {
  /** Tag types to display. When provided, skips the DB hook. */
  tagTypes: TagType[]
  /** Flat list of all tags. When provided, skips the DB hook. */
  tags: Tag[]
  /** Depth-first ordered tags (same shape as useTagsWithDepth). When provided, skips the DB hook. */
  tagsWithDepth: Array<Tag & { depth: number }>
  /** Controlled filter state (tag type id → selected tag ids). When provided with onFilterStateChange, skips URL params. */
  filterState: Record<string, string[]>
  /** Called when the controlled filter state changes. */
  onFilterStateChange: (state: Record<string, string[]>) => void
}

export type ItemFiltersProps = ItemFiltersDbProps | ItemFiltersControlledProps

// ---------------------------------------------------------------------------
// Shared render logic
// ---------------------------------------------------------------------------

interface ItemFiltersRenderProps {
  items: Item[]
  disabled?: boolean
  vendors: Vendor[]
  recipes: Recipe[]
  hideVendorFilter?: boolean
  hideRecipeFilter?: boolean
  hideEditTagsLink?: boolean
  tagTypes: TagType[]
  tags: Tag[]
  tagsWithDepth: Array<Tag & { depth: number }>
  filterState: Record<string, string[]>
  setFilterState: (state: Record<string, string[]>) => void
  selectedVendorIds: string[]
  selectedRecipeIds: string[]
  toggleVendorId: (id: string) => void
  toggleRecipeId: (id: string) => void
  clearVendorIds: () => void
  clearRecipeIds: () => void
  // The Consumable filter. Left out (the controlled variant, used by
  // onboarding's template list): no Consumable dropdown.
  consumable?: {
    value: ConsumableFilter
    onChange: (value: ConsumableFilter) => void
  }
  // The Unit filter (Packages, or one measurement unit). Left out with the
  // Consumable filter, for the same reason.
  trackingUnit?: {
    value: TrackingUnitFilter
    onChange: (value: TrackingUnitFilter) => void
  }
  // The Effects axis (catalog templates plan PR N5), after Recipes. Left out
  // with the Consumable filter, for the same reason; not shown when no link
  // reaches any effect.
  effects?: {
    choices: EffectChoice[]
    selected: EffectAxisPick[]
    /** Items per choice, keyed `<effect ref>:<direction>`. */
    counts?: ReadonlyMap<string, number>
    minEvidence: MinEvidenceChoice | undefined
    onToggle: (pick: EffectAxisPick) => void
    onEvidenceChange: (level: MinEvidenceChoice | undefined) => void
    onClear: () => void
  }
}

function ItemFiltersRenderer({
  items,
  disabled,
  vendors,
  recipes,
  hideVendorFilter,
  hideRecipeFilter,
  hideEditTagsLink,
  tagTypes,
  tags,
  tagsWithDepth,
  filterState,
  setFilterState,
  selectedVendorIds,
  selectedRecipeIds,
  toggleVendorId,
  toggleRecipeId,
  clearVendorIds,
  clearRecipeIds,
  consumable,
  trackingUnit,
  effects,
}: ItemFiltersRenderProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()

  // Filter to only tag types that have tags, then sort by shown name
  const tagTypesWithTags = sortRowsByName(
    tagTypes.filter((tagType) => tags.some((tag) => tag.typeId === tagType.id)),
    language,
  )

  const showVendors = !hideVendorFilter && vendors.length > 0
  const showRecipes = !hideRecipeFilter && recipes.length > 0
  // A pick stays removable even when its last link went away
  const showEffects =
    !!effects && (effects.choices.length > 0 || effects.selected.length > 0)

  // Don't render if nothing to show
  if (
    tagTypesWithTags.length === 0 &&
    !showVendors &&
    !showRecipes &&
    !showEffects &&
    !consumable &&
    !trackingUnit
  )
    return null

  const handleToggleTag = (tagTypeId: string, tagId: string) => {
    const currentTags = filterState[tagTypeId] ?? []
    const newTags = currentTags.includes(tagId)
      ? currentTags.filter((id) => id !== tagId)
      : [...currentTags, tagId]

    setFilterState({
      ...filterState,
      [tagTypeId]: newTags,
    })
  }

  const handleClearTagType = (tagTypeId: string) => {
    const newState = { ...filterState }
    delete newState[tagTypeId]
    setFilterState(newState)
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1 mx-1 py-1',
        disabled ? 'opacity-disabled pointer-events-none' : '',
      )}
    >
      {consumable && (
        <ConsumableFilterDropdown
          value={consumable.value}
          onChange={consumable.onChange}
          items={items}
        />
      )}

      {trackingUnit && (
        <TrackingUnitFilterDropdown
          value={trackingUnit.value}
          onChange={trackingUnit.onChange}
          items={items}
        />
      )}

      {showVendors && (
        <VendorFilterDropdown
          vendors={vendors}
          selectedIds={selectedVendorIds}
          onToggle={toggleVendorId}
          onClear={clearVendorIds}
          items={items}
          showManageLink
        />
      )}

      {showRecipes && (
        <RecipeFilterDropdown
          recipes={recipes}
          selectedIds={selectedRecipeIds}
          onToggle={toggleRecipeId}
          onClear={clearRecipeIds}
          items={items}
          showManageLink
        />
      )}

      {showEffects && effects && (
        <EffectFilterDropdown
          choices={effects.choices}
          selected={effects.selected}
          {...(effects.counts && { counts: effects.counts })}
          minEvidence={effects.minEvidence}
          onToggle={effects.onToggle}
          onEvidenceChange={effects.onEvidenceChange}
          onClear={effects.onClear}
        />
      )}

      {tagTypesWithTags.map((tagType) => {
        const tagTypeId = tagType.id
        // Use depth-first ordered tags for hierarchical display
        const orderedTypeTags = tagsWithDepth.filter(
          (tag) => tag.typeId === tagTypeId,
        )
        const selectedTagIds = filterState[tagTypeId] ?? []

        // Calculate dynamic counts for each tag, with descendant expansion
        const tagCounts = orderedTypeTags.map((tag) =>
          calculateTagCount(tag.id, tagTypeId, items, filterState, tags),
        )

        return (
          <TagTypeDropdown
            key={tagTypeId}
            tagType={tagType}
            tags={orderedTypeTags}
            selectedTagIds={selectedTagIds}
            tagCounts={tagCounts}
            onToggleTag={(tagId) => handleToggleTag(tagTypeId, tagId)}
            onClear={() => handleClearTagType(tagTypeId)}
          />
        )
      })}

      {!hideEditTagsLink && (
        <Link to="/settings/household/tags">
          <Button size="xs" variant="neutral-ghost">
            <Pencil />
            {t('itemFilters.editTags')}
          </Button>
        </Link>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// DB-driven variant (default): reads tag data and filter state from hooks
// ---------------------------------------------------------------------------

function ItemFiltersDb({
  items,
  disabled,
  vendors = [],
  recipes = [],
  hideVendorFilter,
  hideRecipeFilter,
  hideConsumableFilter,
  hideEditTagsLink,
}: ItemFiltersDbProps) {
  const { data: tagTypes = [] } = useTagTypes()
  const { data: tags = [] } = useTags()
  const { data: tagsWithDepth = [] } = useTagsWithDepth()
  const {
    filterState,
    setFilterState,
    selectedVendorIds,
    selectedRecipeIds,
    toggleVendorId,
    toggleRecipeId,
    clearVendorIds,
    clearRecipeIds,
    consumableFilter,
    setConsumableFilter,
    trackingUnitFilter,
    setTrackingUnitFilter,
    effectPicks,
    minEvidence,
    toggleEffectPick,
    setMinEvidence,
    clearEffectPicks,
  } = useUrlSearchAndFilters()
  const displayName = useDisplayName()
  const { data: nutrients } = useNutrients()
  const { data: effectRows } = useEffects()
  const effectChoices = useMemo(
    () => effectChoicesOf(nutrients ?? [], effectRows ?? [], displayName),
    [nutrients, effectRows, displayName],
  )
  // The count per choice, like the tag counts: the items in the list with
  // the tag filters applied. One read of every item's nutrients, no request
  // per choice (owner review of PR #707).
  const { data: nutrientsByItem } = useAllItemNutrients()
  const effectCounts = useMemo(
    () =>
      nutrientsByItem && nutrients
        ? effectChoiceCounts(
            filterItems(items, filterState, tags),
            nutrientsByItem,
            nutrients,
            minEvidence,
          )
        : undefined,
    [nutrientsByItem, nutrients, items, filterState, tags, minEvidence],
  )

  return (
    <ItemFiltersRenderer
      items={items}
      {...(disabled !== undefined && { disabled })}
      vendors={vendors}
      recipes={recipes}
      {...(hideVendorFilter !== undefined && { hideVendorFilter })}
      {...(hideRecipeFilter !== undefined && { hideRecipeFilter })}
      {...(hideEditTagsLink !== undefined && { hideEditTagsLink })}
      tagTypes={tagTypes}
      tags={tags}
      tagsWithDepth={tagsWithDepth}
      filterState={filterState}
      setFilterState={setFilterState}
      selectedVendorIds={selectedVendorIds}
      selectedRecipeIds={selectedRecipeIds}
      toggleVendorId={toggleVendorId}
      toggleRecipeId={toggleRecipeId}
      clearVendorIds={clearVendorIds}
      clearRecipeIds={clearRecipeIds}
      {...(!hideConsumableFilter && {
        consumable: { value: consumableFilter, onChange: setConsumableFilter },
      })}
      trackingUnit={{
        value: trackingUnitFilter,
        onChange: setTrackingUnitFilter,
      }}
      effects={{
        choices: effectChoices,
        selected: effectPicks,
        ...(effectCounts && { counts: effectCounts }),
        minEvidence,
        onToggle: toggleEffectPick,
        onEvidenceChange: setMinEvidence,
        onClear: clearEffectPicks,
      }}
    />
  )
}

// ---------------------------------------------------------------------------
// Controlled variant: all data and filter state come from props
// ---------------------------------------------------------------------------

function ItemFiltersControlled({
  items,
  disabled,
  vendors = [],
  recipes = [],
  hideVendorFilter,
  hideRecipeFilter,
  hideEditTagsLink,
  tagTypes,
  tags,
  tagsWithDepth,
  filterState,
  onFilterStateChange,
}: ItemFiltersControlledProps) {
  // Vendor/recipe filters are URL-based and not applicable in controlled mode.
  // Callers using controlled mode should pass hideVendorFilter/hideRecipeFilter.
  const noopToggle = (_id: string) => {}
  const noopClear = () => {}

  return (
    <ItemFiltersRenderer
      items={items}
      {...(disabled !== undefined && { disabled })}
      vendors={vendors}
      recipes={recipes}
      {...(hideVendorFilter !== undefined && { hideVendorFilter })}
      {...(hideRecipeFilter !== undefined && { hideRecipeFilter })}
      {...(hideEditTagsLink !== undefined && { hideEditTagsLink })}
      tagTypes={tagTypes}
      tags={tags}
      tagsWithDepth={tagsWithDepth}
      filterState={filterState}
      setFilterState={onFilterStateChange}
      selectedVendorIds={[]}
      selectedRecipeIds={[]}
      toggleVendorId={noopToggle}
      toggleRecipeId={noopToggle}
      clearVendorIds={noopClear}
      clearRecipeIds={noopClear}
    />
  )
}

// ---------------------------------------------------------------------------
// Public entry point: selects variant based on whether props are provided
// ---------------------------------------------------------------------------

export function ItemFilters(props: ItemFiltersProps) {
  if (
    props.tagTypes !== undefined &&
    props.tags !== undefined &&
    props.tagsWithDepth !== undefined &&
    props.filterState !== undefined &&
    props.onFilterStateChange !== undefined
  ) {
    return <ItemFiltersControlled {...(props as ItemFiltersControlledProps)} />
  }
  return <ItemFiltersDb {...(props as ItemFiltersDbProps)} />
}
