import { useState } from 'react'
import { RecipeFilterDropdown } from '@/components/recipe/RecipeFilterDropdown'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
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
import {
  nameFieldText,
  namesFromField,
  withNameFieldText,
} from '@/lib/nameField'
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

  const { data: tagTypes = [] } = useTagTypes()
  const language = useAppLanguage()
  const { data: tags = [] } = useTags()
  const { data: tagsWithDepth = [] } = useTagsWithDepth()
  const { data: vendors } = useVendors()
  const { data: recipes } = useRecipes()

  const nameError = !name.trim() ? 'Name is required' : undefined

  const resetForm = () => {
    setName('')
    setType('filter')
    setTagFilterState({})
    setSelectedVendorIds([])
    setSelectedRecipeIds([])
  }

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  const handleSubmit = async () => {
    if (nameError || isPending) return

    const data: CreateShelfInput = {
      name: name.trim(),
      names: namesFromField(name, language),
      type,
    }

    if (type === 'filter') {
      data.filterConfig = {
        ...(Object.values(tagFilterState).flat().length > 0 && {
          tagIds: Object.values(tagFilterState).flat(),
        }),
        ...(selectedVendorIds.length > 0 && { vendorIds: selectedVendorIds }),
        ...(selectedRecipeIds.length > 0 && { recipeIds: selectedRecipeIds }),
      }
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
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Shelf</DialogTitle>
        </DialogHeader>
        <DialogMain className="space-y-4">
          {/* Name */}
          {/* The app-language field only, no fold (decision D3) */}
          <LocalizedNameField
            id="shelfName"
            label="Name"
            value={withNameFieldText({}, language, name)}
            onChange={(next) => setName(nameFieldText(next, language))}
            fold={false}
            autoFocus
            placeholder="Shelf name"
            inputClassName="capitalize"
            onKeyDown={(e) => e.key === 'Enter' && !nameError && handleSubmit()}
            error={nameError}
          />

          {/* Type */}
          <div className="space-y-2">
            <Label>Type</Label>
            <RadioGroup
              value={type}
              onValueChange={(v) => setType(v as 'filter' | 'selection')}
              className="flex gap-4"
            >
              {[
                { value: 'filter', label: 'Filter' },
                { value: 'selection', label: 'Selection' },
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
                />
              )}
            </div>
          )}
        </DialogMain>
        <DialogFooter>
          <Button variant="neutral-outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!!nameError || !!isPending}
            isLoading={!!isPending}
          >
            Create Shelf
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
