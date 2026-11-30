import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ColorSelect } from '@/components/tag/ColorSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { rowNames } from '@/lib/catalogNameRows'
import {
  hasAnyName,
  type NameSave,
  nameFieldPlaceholder,
  nameFieldText,
  nameSave,
  withNameFieldText,
} from '@/lib/nameField'
import type { TagType } from '@/types'
import { TagColor } from '@/types'

interface TagTypeInfoFormProps {
  /** undefined = create mode; defined = edit mode */
  tagType?: TagType
  onSave: (data: NameSave & { color: TagColor }) => void
  isPending?: boolean
  onDirtyChange?: (isDirty: boolean) => void
}

export function TagTypeInfoForm({
  tagType,
  onSave,
  isPending,
  onDirtyChange,
}: TagTypeInfoFormProps) {
  const { t } = useTranslation()

  const language = useAppLanguage()
  // The field edits the name in the app language only (catalog names, plan
  // task D.5); the other language is kept (`lib/nameField.ts`)
  const stored = tagType ? rowNames(tagType) : {}
  const storedText = nameFieldText(stored, language)
  const [name, setName] = useState(storedText)
  const [color, setColor] = useState<TagColor>(tagType?.color ?? TagColor.blue)

  const edited = withNameFieldText(stored, language, name)
  // Required only when no language has a name (decision D5)
  const nameError = hasAnyName(edited) ? undefined : t('validation.required')

  // Dirty tracking:
  // Edit mode: changed from original tagType values
  // Create mode: name filled in or non-default color selected
  const isDirty = tagType
    ? name !== storedText || color !== tagType.color
    : name.trim() !== '' || color !== TagColor.blue

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (nameError || !isDirty || isPending) return
    onSave({ ...nameSave(edited, language), color })
  }

  return (
    <form className="space-y-4 max-w-2xl" onSubmit={handleSubmit}>
      <div className="space-y-2">
        <Label htmlFor="tag-type-name">
          {t('settings.tags.tagType.nameLabel')}
        </Label>
        <Input
          id="tag-type-name"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            nameFieldPlaceholder(edited, language) ??
            t('settings.tags.tagType.namePlaceholder')
          }
          className="capitalize"
          error={nameError}
        />
      </div>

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
    </form>
  )
}
