import { createFileRoute } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/shared/EmptyState'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { ClearRecipeFiltersDialog } from '@/components/shelf/ClearRecipeFiltersDialog'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useItems } from '@/hooks/useItems'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipeItemCounts } from '@/hooks/useRecipeItemCounts'
import { useRecipes } from '@/hooks/useRecipes'
import { useShelfQuery, useUpdateShelfMutation } from '@/hooks/useShelves'
import { useTagItemCounts } from '@/hooks/useTagItemCounts'
import { useTagsWithDepth, useTagTypes } from '@/hooks/useTags'
import { useVendorItemCounts } from '@/hooks/useVendorItemCounts'
import { useVendors } from '@/hooks/useVendors'
import { sortRowsByName } from '@/lib/catalogNameRows'
import {
  type ConsumableFilter,
  filterItemsByConsumable,
} from '@/lib/filterUtils'
import { pressOnEnterOrSpace } from '@/lib/pressKeys'
import { showSaveError } from '@/lib/saveError'
import { buildFilterConfig, type FilterConfigPatch } from '@/lib/shelfUtils'
import { cn } from '@/lib/utils'
import { consumableRuleOf } from '@/types'

// The Consumable section's three choices, in this order (decision C17)
const CONSUMABLE_CHOICES: ConsumableFilter[] = [
  'all',
  'consumable',
  'notConsumable',
]

export const Route = createFileRoute(
  '/settings/household/shelves/$shelfId/filters',
)({
  component: ShelfFiltersTab,
})

function ShelfFiltersTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { shelfId } = Route.useParams()
  const { data: shelf } = useShelfQuery(shelfId)
  const updateShelf = useUpdateShelfMutation()
  // A household member sees which filters are on, and cannot change them
  // (households H5 task F.5). The badges stay, marked `aria-disabled`, and
  // are not in the Tab order.
  const { canEditCatalog, roleKnown } = usePermissions()
  // The note says why, once the role is known (design guide, *Permissions
  // and read-only*)
  const showReadOnlyNote = roleKnown && !canEditCatalog
  const readOnlyNoteId = useId()
  const consumableHeadingId = useId()
  const recipesNoteId = useId()
  // The question of decision C19 is open
  const [askClearRecipes, setAskClearRecipes] = useState(false)
  const { data: items = [] } = useItems()

  const { data: tagTypes = [] } = useTagTypes()
  const { data: tagsWithDepth = [] } = useTagsWithDepth()
  const { data: vendors = [] } = useVendors()
  const { data: recipes = [] } = useRecipes()

  // Global item counts shown on each badge, so the user can see how many items
  // a filter option selects. Tag counts include descendants — see
  // useTagItemCounts.
  const tagCounts = useTagItemCounts()
  const vendorCounts = useVendorItemCounts()
  const recipeCounts = useRecipeItemCounts()

  // The controls are off while a save is in flight. Each save builds from
  // the cached `shelf.filterConfig`, so a second press before the first
  // save is read back would build from the old config and, in cloud, send
  // `consumable: null` and delete a rule just chosen (B.5 review).
  const canEdit = canEditCatalog && !updateShelf.isPending
  // A badge is in the Tab order for an owner or manager, also while a save
  // runs: taking it out then would drop the focus of the badge just pressed.
  // A member's badges are not in the Tab order, the same as the item page's
  // badges (`routes/items/$id/tags.tsx`). Enter and Space press a badge
  // (docs/features/shelf/2026-12-03-bug-filter-badges-keyboard.md).
  const badgeTabIndex = canEditCatalog ? 0 : undefined
  const badgeKeys = (press: () => void) =>
    canEditCatalog ? pressOnEnterOrSpace(press) : undefined

  // Every save goes through `buildFilterConfig` (decision C21), so a key
  // this patch does not name (the Consumable rule too) is kept
  const updateFilterConfig = (patch: FilterConfigPatch) => {
    if (!shelf || !canEdit) return
    const merged = buildFilterConfig(shelf.filterConfig, patch)
    // Before, a failed save showed nothing
    updateShelf.mutate(
      { id: shelf.id, data: { filterConfig: merged } },
      { onError: (err) => showSaveError(err) },
    )
  }

  const rule = consumableRuleOf(shelf?.filterConfig?.consumable)
  const selectedRecipeIds = shelf?.filterConfig?.recipeIds ?? []

  // Recipes hold consumable items only (decision C19): with recipes chosen,
  // Not consumable asks first. "All" is no rule.
  const chooseConsumable = (value: ConsumableFilter) => {
    if (!canEdit) return
    if (value === 'notConsumable' && selectedRecipeIds.length > 0) {
      setAskClearRecipes(true)
      return
    }
    updateFilterConfig({ consumable: value === 'all' ? undefined : value })
  }

  // ONE write with the rule and no recipes, so another tab never sees the
  // half state
  const confirmClearRecipes = () => {
    setAskClearRecipes(false)
    updateFilterConfig({ consumable: 'notConsumable', recipeIds: [] })
  }

  const toggleTag = (tagId: string) => {
    const current = shelf?.filterConfig?.tagIds ?? []
    const next = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId]
    updateFilterConfig({ tagIds: next })
  }

  const toggleVendor = (vendorId: string) => {
    const current = shelf?.filterConfig?.vendorIds ?? []
    const next = current.includes(vendorId)
      ? current.filter((id) => id !== vendorId)
      : [...current, vendorId]
    updateFilterConfig({ vendorIds: next })
  }

  const toggleRecipe = (recipeId: string) => {
    const current = shelf?.filterConfig?.recipeIds ?? []
    const isSelected = current.includes(recipeId)
    // A Not consumable shelf cannot ADD a recipe (decision C18). A recipe
    // still selected from old data can be removed.
    if (!isSelected && rule === 'notConsumable') return
    const next = isSelected
      ? current.filter((id) => id !== recipeId)
      : [...current, recipeId]
    updateFilterConfig({ recipeIds: next })
  }

  if (!shelf) return null

  if (shelf.type !== 'filter') {
    return (
      <div className="p-4 space-y-6 max-w-2xl mx-auto">
        <EmptyState
          title={t('settings.shelves.notApplicable')}
          description={t('settings.shelves.filters.onlyFilterShelves')}
        />
      </div>
    )
  }

  const sortedTagTypes = sortRowsByName(tagTypes, language)
  const consumableLabels: Record<ConsumableFilter, string> = {
    all: t('itemFilters.consumable.all'),
    consumable: t('itemFilters.consumable.consumable'),
    notConsumable: t('itemFilters.consumable.notConsumable'),
  }

  return (
    <div className="p-4 space-y-6 max-w-2xl mx-auto">
      {showReadOnlyNote && (
        <ReadOnlyNote
          id={readOnlyNoteId}
          className="px-0"
          text={t('settings.catalogReadOnlyItem')}
        />
      )}

      {/* Consumable — first, because it decides whether Recipes can be
          added (decision C17). Saved at once, like the badges. */}
      <div>
        <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center my-2">
          <div className="h-px bg-accessory-emphasized" />
          <h2
            id={consumableHeadingId}
            className="text-sm font-medium uppercase"
          >
            {t('settings.shelves.filters.consumable.heading')}
          </h2>
          <div className="h-px bg-accessory-emphasized" />
        </div>
        {/* A member sees the choice turned off: it still shows the rule */}
        <RadioGroup
          value={rule ?? 'all'}
          onValueChange={(value) => chooseConsumable(value as ConsumableFilter)}
          disabled={!canEdit}
          aria-labelledby={consumableHeadingId}
          aria-describedby={showReadOnlyNote ? readOnlyNoteId : undefined}
          className="flex flex-wrap gap-x-4 gap-y-2"
        >
          {CONSUMABLE_CHOICES.map((choice) => {
            const radioId = `${consumableHeadingId}-${choice}`
            return (
              <div key={choice} className="flex items-center gap-2">
                {/* Each radio names the member note too (design guide,
                 *Permissions and read-only*) */}
                <RadioGroupItem
                  value={choice}
                  id={radioId}
                  aria-describedby={
                    showReadOnlyNote ? readOnlyNoteId : undefined
                  }
                />
                <Label
                  htmlFor={radioId}
                  className={cn(
                    'font-normal',
                    canEditCatalog ? 'cursor-pointer' : 'cursor-default',
                  )}
                >
                  {`${consumableLabels[choice]} (${
                    filterItemsByConsumable(items, choice).length
                  })`}
                </Label>
              </div>
            )
          })}
        </RadioGroup>
      </div>

      {/* Tags */}
      {sortedTagTypes.length === 0 ? (
        <EmptyState
          title={t('settings.shelves.filters.noTags.title')}
          description={t('settings.shelves.filters.noTags.description')}
        />
      ) : (
        <div className="space-y-3">
          {sortedTagTypes.map((tagType) => {
            const typeTags = tagsWithDepth.filter(
              (t) => t.typeId === tagType.id,
            )
            return (
              <div key={tagType.id}>
                <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center my-2">
                  <div className="h-px bg-accessory-emphasized" />
                  <h2 className="text-sm font-medium uppercase">
                    {displayName(tagType)}
                  </h2>
                  <div className="h-px bg-accessory-emphasized" />
                </div>
                <div className="space-y-1">
                  {typeTags.map((tag) => {
                    const isSelected =
                      shelf.filterConfig?.tagIds?.includes(tag.id) ?? false
                    const depth = tag.depth ?? 0
                    return (
                      <div
                        key={tag.id}
                        className="relative"
                        style={
                          depth > 0 ? { marginLeft: depth * 16 } : undefined
                        }
                      >
                        {Array.from(
                          { length: depth },
                          (_, i) => i * 16 + 8,
                        ).map((leftPx) => (
                          <div
                            key={`connector-at-${leftPx}px`}
                            className="border-r border-accessory-emphasized absolute"
                            style={{
                              right: 'auto',
                              top: '-14px',
                              bottom: '10px',
                              left: `-${leftPx}px`,
                            }}
                          />
                        ))}
                        {depth > 0 && (
                          <div className="absolute w-2 h-px bg-accessory-emphasized -left-2 top-3" />
                        )}
                        <Badge
                          role="button"
                          aria-disabled={!canEdit || undefined}
                          aria-pressed={isSelected}
                          variant={
                            isSelected
                              ? tagType.color
                              : `${tagType.color}-inverse`
                          }
                          className={cn(
                            canEditCatalog
                              ? 'cursor-pointer'
                              : 'cursor-default',
                            'z-10 relative',
                          )}
                          tabIndex={badgeTabIndex}
                          onClick={() => toggleTag(tag.id)}
                          onKeyDown={badgeKeys(() => toggleTag(tag.id))}
                        >
                          {displayName(tag)}
                          {` (${tagCounts.get(tag.id) ?? 0})`}
                          {isSelected && <X className="ml-1 h-3 w-3" />}
                        </Badge>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Vendors */}
      {vendors.length > 0 && (
        <div>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center my-2">
            <div className="h-px bg-accessory-emphasized" />
            <h2 className="text-sm font-medium uppercase">
              {t('settings.vendors.label')}
            </h2>
            <div className="h-px bg-accessory-emphasized" />
          </div>
          <div className="flex flex-wrap gap-1">
            {vendors.map((vendor) => {
              const isSelected =
                shelf.filterConfig?.vendorIds?.includes(vendor.id) ?? false
              return (
                <Badge
                  key={vendor.id}
                  role="button"
                  aria-disabled={!canEdit || undefined}
                  aria-pressed={isSelected}
                  variant={isSelected ? 'neutral' : 'neutral-outline'}
                  className={cn(
                    canEdit ? 'cursor-pointer' : 'cursor-default',
                    'normal-case',
                  )}
                  tabIndex={badgeTabIndex}
                  onClick={() => toggleVendor(vendor.id)}
                  onKeyDown={badgeKeys(() => toggleVendor(vendor.id))}
                >
                  {displayName(vendor)}
                  {` (${vendorCounts.get(vendor.id) ?? 0})`}
                  {isSelected && <X className="ml-1 h-3 w-3" />}
                </Badge>
              )
            })}
          </div>
        </div>
      )}

      {/* Recipes */}
      {recipes.length > 0 && (
        <div>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center my-2">
            <div className="h-px bg-accessory-emphasized" />
            <h2 className="text-sm font-medium uppercase">
              {t('settings.recipes.label')}
            </h2>
            <div className="h-px bg-accessory-emphasized" />
          </div>
          {/* Recipes hold consumable items only (decision C18) */}
          {rule === 'notConsumable' && (
            <p
              id={recipesNoteId}
              className="mb-2 text-sm text-foreground-muted"
            >
              {t('settings.shelves.filters.recipesNeedConsumable')}
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            {recipes.map((recipe) => {
              const isSelected =
                shelf.filterConfig?.recipeIds?.includes(recipe.id) ?? false
              // A selected recipe stays pressable, so old data can be removed
              const canPress =
                canEdit && (isSelected || rule !== 'notConsumable')
              return (
                <Badge
                  key={recipe.id}
                  role="button"
                  aria-disabled={!canPress || undefined}
                  aria-describedby={
                    rule === 'notConsumable' ? recipesNoteId : undefined
                  }
                  aria-pressed={isSelected}
                  variant={isSelected ? 'neutral' : 'neutral-outline'}
                  className={cn(
                    canPress ? 'cursor-pointer' : 'cursor-default',
                    // Faded only for the Not consumable rule. A member
                    // sees the same badges as the tags and vendors.
                    rule === 'notConsumable' && !isSelected && 'opacity-50',
                    'capitalize',
                  )}
                  tabIndex={badgeTabIndex}
                  onClick={() => toggleRecipe(recipe.id)}
                  onKeyDown={badgeKeys(() => toggleRecipe(recipe.id))}
                >
                  {displayName(recipe)}
                  {` (${recipeCounts.get(recipe.id) ?? 0})`}
                  {isSelected && <X className="ml-1 h-3 w-3" />}
                </Badge>
              )
            })}
          </div>
        </div>
      )}

      <ClearRecipeFiltersDialog
        open={askClearRecipes}
        recipeCount={selectedRecipeIds.length}
        onCancel={() => setAskClearRecipes(false)}
        onConfirm={confirmClearRecipes}
      />
    </div>
  )
}
