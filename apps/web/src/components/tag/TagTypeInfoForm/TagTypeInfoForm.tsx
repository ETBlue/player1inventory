import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplyTemplateDialog } from '@/components/item/ApplyTemplateDialog'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { useTemplateSuggestions } from '@/components/shared/TemplateSuggestions'
import { ColorSelect } from '@/components/tag/ColorSelect'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { rowNames } from '@/lib/catalogNameRows'
import { hasAnyName, type NameSave, nameSave, sameNames } from '@/lib/nameField'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import type { LocalizedNames, TagType } from '@/types'
import { TagColor } from '@/types'

interface TagTypeInfoFormProps {
  /** undefined = create mode; defined = edit mode */
  tagType?: TagType
  onSave: (data: NameSave & { color: TagColor }) => void
  isPending?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  /**
   * Show the tag type template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * A pick does not change the name.
   */
  templateSuggestions?: boolean
}

export function TagTypeInfoForm({
  tagType,
  onSave,
  isPending,
  onDirtyChange,
  templateSuggestions = false,
}: TagTypeInfoFormProps) {
  const { t } = useTranslation()

  const language = useAppLanguage()
  // The whole name map (catalog names, plan task F.2). In edit mode the
  // app-language field and the "Other languages" fold both edit it. In
  // create mode there is no fold, so the typed name is stored under the
  // app language (owner decision 2026-12-01), not guessed from the text.
  const [stored] = useState<LocalizedNames>(() =>
    tagType ? rowNames(tagType) : {},
  )
  const [names, setNames] = useState<LocalizedNames>(stored)
  // The picked template (catalog names tasks P.2 and P.3). A pick does not
  // change the name: it opens the apply dialog, and Apply writes the chosen
  // names into this form as unsaved changes. Cancel changes nothing.
  const [pickedTemplate, setPickedTemplate] =
    useState<TemplateSuggestion<'tagType'> | null>(null)
  // The name input: the apply dialog puts the focus back here
  const nameInputRef = useRef<HTMLInputElement>(null)
  const nameSuggestions = useTemplateSuggestions({
    kind: 'tagType',
    value: names,
    onChange: setNames,
    onPick: templateSuggestions ? setPickedTemplate : undefined,
  })
  const [color, setColor] = useState<TagColor>(tagType?.color ?? TagColor.blue)

  // Required only when no language has a name (decision D5)
  const nameError = hasAnyName(names) ? undefined : t('validation.required')

  // Dirty tracking:
  // Edit mode: changed from original tagType values
  // Create mode: name filled in or non-default color selected
  const isDirty = tagType
    ? !sameNames(names, stored) || color !== tagType.color
    : hasAnyName(names) || color !== TagColor.blue

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (nameError || !isDirty || isPending) return
    onSave({ ...nameSave(names, language), color })
  }

  return (
    <form className="space-y-4 max-w-2xl" onSubmit={handleSubmit}>
      <LocalizedNameField
        ref={nameInputRef}
        id="tag-type-name"
        label={t('settings.tags.tagType.nameLabel')}
        value={names}
        // `onChange`, the combobox props and the template list
        {...nameSuggestions}
        // Create mode shows the app-language field only (D3)
        fold={tagType !== undefined}
        autoFocus
        // The other name wins over this placeholder (D5)
        placeholder={t('settings.tags.tagType.namePlaceholder')}
        inputClassName="capitalize"
        error={nameError}
      />

      <div className="space-y-2">
        <Label htmlFor="tag-type-color">
          {t('settings.tags.tagType.colorLabel')}
        </Label>
        <ColorSelect id="tag-type-color" value={color} onChange={setColor} />
      </div>

      <Button
        type="submit"
        className="w-full"
        disabled={!!nameError || !isDirty || !!isPending}
        isLoading={!!isPending}
      >
        {t('common.save')}
      </Button>
      <ApplyTemplateDialog
        returnFocusRef={nameInputRef}
        entry={pickedTemplate}
        current={{ names }}
        onApply={(next) => {
          setNames(next.names)
          setPickedTemplate(null)
        }}
        onCancel={() => setPickedTemplate(null)}
      />
    </form>
  )
}
