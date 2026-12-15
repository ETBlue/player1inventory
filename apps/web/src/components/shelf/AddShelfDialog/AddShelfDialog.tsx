import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConsumableFilterDropdown } from '@/components/item/ConsumableFilterDropdown'
import { RecipeFilterDropdown } from '@/components/recipe/RecipeFilterDropdown'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { ClearRecipeFiltersDialog } from '@/components/shelf/ClearRecipeFiltersDialog'
import { TagTypeDropdown } from '@/components/tag/TagTypeDropdown'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { VendorFilterDropdown } from '@/components/vendor/VendorFilterDropdown'
import { useVendors } from '@/hooks'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { useRecipes } from '@/hooks/useRecipes'
import { useTags, useTagsWithDepth, useTagTypes } from '@/hooks/useTags'
import { sortRowsByName } from '@/lib/catalogNameRows'
import type { ConsumableFilter } from '@/lib/filterUtils'
import {
  nameFieldText,
  namesFromField,
  withNameFieldText,
} from '@/lib/nameField'
import { buildFilterConfig } from '@/lib/shelfUtils'
import type { FilterConfig, LocalizedNames } from '@/types'

export interface CreateShelfInput {
  name: string
  /**
   * The typed name under the app language (catalog names, plan task F.2):
   * a create shows one field, in the app language, so its text is stored
   * there, not guessed from the text
   */
  names: LocalizedNames
  type: 'filter' | 'selection'
  filterConfig?: FilterConfig
}

interface AddShelfDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * May return a promise. The dialog closes and clears its fields only when
   * it resolves. When it rejects, the dialog stays open with what the user
   * typed, so they can try again. The dialog swallows the rejection; the
   * caller shows the message (see
   * docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
   */
  onSubmit: (data: CreateShelfInput) => void | Promise<void>
  isPending?: boolean
}

export function AddShelfDialog({
  open,
  onOpenChange,
  onSubmit,
  isPending,
}: AddShelfDialogProps) {
  const [name, setName] = useState('')
  const [type, setType] = useState<'filter' | 'selection'>('filter')
  const [tagFilterState, setTagFilterState] = useState<
    Record<string, string[]>
  >({})
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([])
  const [selectedRecipeIds, setSelectedRecipeIds] = useState<string[]>([])
  // The Consumable rule; 'all' is no rule (shelf consumable decision C20)
  const [consumable, setConsumable] = useState<ConsumableFilter>('all')
  // The question of decision C19 is open
  const [askClearRecipes, setAskClearRecipes] = useState(false)
  const recipesNoteId = useId()
  // Focus goes back here after the question (the menu item is gone)
  const consumableTriggerRef = useRef<HTMLButtonElement>(null)
  const { t } = useTranslation()
  // The form lock: from the press of Add until the create settles, every
  // field and button of the dialog is locked (design guide, *Patterns ›
  // Forms*, *While a save runs*)
  const lock = useFormLock()

  const { data: tagTypes = [] } = useTagTypes()
  const language = useAppLanguage()
  const { data: tags = [] } = useTags()
  const { data: tagsWithDepth = [] } = useTagsWithDepth()
  const { data: vendors } = useVendors()
  const { data: recipes } = useRecipes()

  const nameError = !name.trim() ? t('items.form.name.error') : undefined

  const resetForm = () => {
    setName('')
    setType('filter')
    setTagFilterState({})
    setSelectedVendorIds([])
    setSelectedRecipeIds([])
    setConsumable('all')
    setAskClearRecipes(false)
  }

  // Recipes hold consumable items only: with recipes chosen, Not consumable
  // asks first (decision C19)
  const chooseConsumable = (value: ConsumableFilter) => {
    if (value === 'notConsumable' && selectedRecipeIds.length > 0) {
      setAskClearRecipes(true)
      return
    }
    setConsumable(value)
  }

  const confirmClearRecipes = () => {
    setAskClearRecipes(false)
    setSelectedRecipeIds([])
    setConsumable('notConsumable')
  }

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  // A second press or Enter while the lock runs is refused. The body
  // catches a refusal itself, so `run` never rejects.
  const handleSubmit = () => lock.run(submit)

  const submit = async () => {
    if (nameError || isPending) return

    const data: CreateShelfInput = {
      name: name.trim(),
      names: namesFromField(name, language),
      type,
    }

    if (type === 'filter') {
      // The one builder (decision C21): empty lists are left out, and the
      // Consumable rule is written
      data.filterConfig = buildFilterConfig(undefined, {
        tagIds: Object.values(tagFilterState).flat(),
        vendorIds: selectedVendorIds,
        recipeIds: selectedRecipeIds,
        consumable: consumable === 'all' ? undefined : consumable,
      })
    }

    try {
      await onSubmit(data)
    } catch {
      // Kept open with the fields as typed; the caller showed the message
      return
    }
    handleClose()
  }

  return (
    <FormLockProvider lock={lock}>
      <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.shelves.add.title')}</DialogTitle>
          </DialogHeader>
          <DialogMain className="space-y-4">
            {/* Name */}
            {/* The app-language field only, no fold (decision D3) */}
            <LocalizedNameField
              id="shelfName"
              label={t('common.nameLabel')}
              value={withNameFieldText({}, language, name)}
              onChange={(next) => setName(nameFieldText(next, language))}
              fold={false}
              autoFocus
              placeholder={t('settings.shelves.namePlaceholder')}
              inputClassName="capitalize"
              onKeyDown={(e) =>
                e.key === 'Enter' && !nameError && handleSubmit()
              }
              error={nameError}
            />

            {/* Type */}
            <div className="space-y-2">
              <Label>{t('settings.shelves.typeLabel')}</Label>
              <RadioGroup
                value={type}
                onValueChange={(v) => setType(v as 'filter' | 'selection')}
                className="flex gap-4"
              >
                {[
                  { value: 'filter', label: t('settings.shelves.type.filter') },
                  {
                    value: 'selection',
                    label: t('settings.shelves.type.selection'),
                  },
                ].map(({ value, label }) => (
                  <div key={value} className="flex items-center gap-2">
                    <RadioGroupItem value={value} id={`shelf-type-${value}`} />
                    <Label
                      htmlFor={`shelf-type-${value}`}
                      className="font-normal cursor-pointer"
                    >
                      {label}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            {/* Filter config — only shown for filter type */}
            {type === 'filter' && (
              <div className="flex flex-wrap items-center gap-1">
                {sortRowsByName(
                  tagTypes.filter((tagType) =>
                    tags.some((tag) => tag.typeId === tagType.id),
                  ),
                  language,
                ).map((tagType) => {
                  const orderedTypeTags = tagsWithDepth.filter(
                    (tag) => tag.typeId === tagType.id,
                  )
                  const selectedTagIds = tagFilterState[tagType.id] ?? []
                  return (
                    <TagTypeDropdown
                      key={tagType.id}
                      tagType={tagType}
                      tags={orderedTypeTags}
                      selectedTagIds={selectedTagIds}
                      onToggleTag={(tagId) => {
                        const current = tagFilterState[tagType.id] ?? []
                        const next = current.includes(tagId)
                          ? current.filter((id) => id !== tagId)
                          : [...current, tagId]
                        setTagFilterState({
                          ...tagFilterState,
                          [tagType.id]: next,
                        })
                      }}
                      onClear={() => {
                        const next = { ...tagFilterState }
                        delete next[tagType.id]
                        setTagFilterState(next)
                      }}
                    />
                  )
                })}

                {vendors && vendors.length > 0 && (
                  <VendorFilterDropdown
                    vendors={vendors}
                    selectedIds={selectedVendorIds}
                    onToggle={(id) =>
                      setSelectedVendorIds(
                        selectedVendorIds.includes(id)
                          ? selectedVendorIds.filter((v) => v !== id)
                          : [...selectedVendorIds, id],
                      )
                    }
                    onClear={() => setSelectedVendorIds([])}
                    showManageLink={false}
                  />
                )}

                {recipes && recipes.length > 0 && (
                  <RecipeFilterDropdown
                    recipes={recipes}
                    selectedIds={selectedRecipeIds}
                    onToggle={(id) =>
                      setSelectedRecipeIds(
                        selectedRecipeIds.includes(id)
                          ? selectedRecipeIds.filter((v) => v !== id)
                          : [...selectedRecipeIds, id],
                      )
                    }
                    onClear={() => setSelectedRecipeIds([])}
                    showManageLink={false}
                    disabled={consumable === 'notConsumable'}
                    describedBy={
                      consumable === 'notConsumable' ? recipesNoteId : undefined
                    }
                  />
                )}

                <ConsumableFilterDropdown
                  value={consumable}
                  onChange={chooseConsumable}
                  triggerRef={consumableTriggerRef}
                />

                {/* Why the recipe dropdown is off (decision C20) */}
                {consumable === 'notConsumable' &&
                  recipes &&
                  recipes.length > 0 && (
                    <p
                      id={recipesNoteId}
                      className="basis-full text-sm text-foreground-muted"
                    >
                      {t('settings.shelves.filters.recipesNeedConsumable')}
                    </p>
                  )}
              </div>
            )}
          </DialogMain>
          <DialogFooter>
            <Button variant="neutral-outline" onClick={handleClose}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={!!nameError || !!isPending || lock.locked}
              isLoading={!!isPending || lock.locked}
            >
              {t('settings.shelves.add.title')}
            </Button>
          </DialogFooter>
        </DialogContent>
        {/* Opened on top of this dialog; Cancel keeps the old choice */}
        <ClearRecipeFiltersDialog
          open={askClearRecipes}
          recipeCount={selectedRecipeIds.length}
          onCancel={() => setAskClearRecipes(false)}
          onConfirm={confirmClearRecipes}
          returnFocusTo={consumableTriggerRef}
        />
      </Dialog>
    </FormLockProvider>
  )
}
