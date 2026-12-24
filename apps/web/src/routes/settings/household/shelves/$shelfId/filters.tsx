import { createFileRoute } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { ClearRecipeFiltersDialog } from '@/components/shelf/ClearRecipeFiltersDialog'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useFilterConfigDraft } from '@/hooks/useFilterConfigDraft'
import { useItems } from '@/hooks/useItems'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipeItemCounts } from '@/hooks/useRecipeItemCounts'
import { useRecipes } from '@/hooks/useRecipes'
import { useLayoutTabSave } from '@/hooks/useRelationTabSave'
import { useShelfLayout } from '@/hooks/useShelfLayout'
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
import { cn } from '@/lib/utils'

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
  const { data: tagsData } = useTagsWithDepth()
  const { data: vendorsData } = useVendors()
  const { data: recipesData } = useRecipes()
  const tagsWithDepth = tagsData ?? []
  const vendors = vendorsData ?? []
  const recipes = recipesData ?? []
  const layout = useShelfLayout()

  // Global item counts shown on each badge, so the user can see how many items
  // a filter option selects. Tag counts include descendants — see
  // useTagItemCounts.
  const tagCounts = useTagItemCounts()
  const vendorCounts = useVendorItemCounts()
  const recipeCounts = useRecipeItemCounts()

  // ── The draft (design
  // docs/features/shelf/2026-12-19-shelf-filters-save-design.md) ──
  // The Consumable choice and every badge change only the draft. The top bar
  // Save sends ONE `updateShelf` with the config built from the saved config
  // of the latest render plus the draft (`buildFilterConfig`, decision C21).
  const isFilter = shelf?.type === 'filter'
  const canEdit = canEditCatalog && isFilter
  const draft = useFilterConfigDraft(
    shelf?.filterConfig,
    {
      tagIds: tagsData?.map((tag) => tag.id),
      vendorIds: vendorsData?.map((vendor) => vendor.id),
      recipeIds: recipesData?.map((recipe) => recipe.id),
    },
    { canEdit },
  )
  // The form lock (design guide *Patterns › Forms*, *While a save runs*):
  // the controls and Save are off while the Save runs
  const lock = useFormLock()
  const saving = lock.locked || updateShelf.isPending
  const controlsOn = canEdit && !saving

  const write = async (): Promise<boolean> => {
    if (!shelf) return false
    const sent = draft.config
    try {
      await updateShelf.mutateAsync({
        id: shelf.id,
        data: { filterConfig: sent },
      })
    } catch (err) {
      // The draft stays, so the person can press Save again
      showSaveError(err)
      return false
    }
    draft.reset(sent)
    toast.success(t('items.detail.saved'))
    return true
  }
  const save = async (): Promise<boolean> => {
    if (!draft.dirty || !shelf) return false
    return (await lock.run(write)) ?? false
  }
  const { canSave, saveSlot } = useLayoutTabSave(layout, {
    dirty: draft.dirty,
    isPending: saving,
    canEdit,
    save,
  })

  // A badge is in the Tab order for an owner or manager, also while a save
  // runs: taking it out then would drop the focus of the badge just pressed.
  // A member's badges are not in the Tab order, the same as the item page's
  // badges (`routes/items/$id/tags.tsx`). Enter and Space press a badge
  // (docs/features/shelf/2026-12-03-bug-filter-badges-keyboard.md).
  const badgeTabIndex = canEditCatalog ? 0 : undefined
  const badgeKeys = (press: () => void) =>
    canEditCatalog ? pressOnEnterOrSpace(press) : undefined

  const rule = draft.rule
  const selectedRecipeIds = draft.recipes.shown

  // Recipes hold consumable items only (decision C19): with recipes chosen,
  // Not consumable asks first. "All" is no rule.
  const chooseConsumable = (value: ConsumableFilter) => {
    if (!controlsOn) return
    if (value === 'notConsumable' && selectedRecipeIds.length > 0) {
      setAskClearRecipes(true)
      return
    }
    draft.setRule(value)
  }

  // The rule and no recipes, in the draft. Save still sends them in ONE
  // write, so another tab never sees the half state.
  const confirmClearRecipes = () => {
    setAskClearRecipes(false)
    draft.clearRecipes()
    draft.setRule('notConsumable')
  }

  const toggleTag = (tagId: string) => {
    if (controlsOn) draft.tags.press(tagId)
  }

  const toggleVendor = (vendorId: string) => {
    if (controlsOn) draft.vendors.press(vendorId)
  }

  // A Not consumable draft cannot ADD a recipe (decision C18; the draft
  // refuses it too). A recipe still selected from old data can be removed.
  const toggleRecipe = (recipeId: string) => {
    if (!controlsOn) return
    if (!selectedRecipeIds.includes(recipeId) && rule === 'notConsumable')
      return
    draft.recipes.press(recipeId)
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
    // The lock reaches every part inside, also the portalled Save
    <FormLockProvider lock={lock}>
      <div className="p-4 space-y-6 max-w-2xl mx-auto">
        <TopBarSaveButton
          saveSlot={saveSlot}
          onClick={save}
          disabled={!canSave}
          isLoading={saving}
        />
        {showReadOnlyNote && (
          <ReadOnlyNote
            id={readOnlyNoteId}
            className="px-0"
            text={t('settings.catalogReadOnlyItem')}
          />
        )}

        {/* Consumable — first, because it decides whether Recipes can be
          added (decision C17). A draft, like the badges. */}
        <div>
          {/* The first heading: a line above only under the read-only note */}
          <SectionHeading
            as="h2"
            id={consumableHeadingId}
            lineAbove={showReadOnlyNote}
            className="mb-2"
          >
            {t('settings.shelves.filters.consumable.heading')}
          </SectionHeading>
          {/* A member sees the choice turned off: it still shows the rule */}
          <RadioGroup
            value={rule ?? 'all'}
            onValueChange={(value) =>
              chooseConsumable(value as ConsumableFilter)
            }
            disabled={!controlsOn}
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
                  <SectionHeading as="h2" className="mb-2">
                    {/* A tag type name shows in title case */}
                    <span className="capitalize">{displayName(tagType)}</span>
                  </SectionHeading>
                  <div className="space-y-1">
                    {typeTags.map((tag) => {
                      const isSelected = draft.tags.shown.includes(tag.id)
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
                            aria-disabled={!controlsOn || undefined}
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
            <SectionHeading as="h2" className="mb-2">
              {t('settings.vendors.label')}
            </SectionHeading>
            <div className="flex flex-wrap gap-1">
              {vendors.map((vendor) => {
                const isSelected = draft.vendors.shown.includes(vendor.id)
                return (
                  <Badge
                    key={vendor.id}
                    role="button"
                    aria-disabled={!controlsOn || undefined}
                    aria-pressed={isSelected}
                    variant={isSelected ? 'neutral' : 'neutral-outline'}
                    className={cn(
                      canEditCatalog ? 'cursor-pointer' : 'cursor-default',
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
            <SectionHeading as="h2" className="mb-2">
              {t('settings.recipes.label')}
            </SectionHeading>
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
                const isSelected = selectedRecipeIds.includes(recipe.id)
                // A selected recipe stays pressable, so old data can be removed
                const canPress =
                  controlsOn && (isSelected || rule !== 'notConsumable')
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
                      rule === 'notConsumable' &&
                        !isSelected &&
                        'opacity-disabled',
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
    </FormLockProvider>
  )
}
