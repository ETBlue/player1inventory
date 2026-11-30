import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { rowNames } from '@/lib/catalogNameRows'
import {
  hasAnyName,
  type NameSave,
  nameFieldPlaceholder,
  nameFieldText,
  nameSave,
  withNameFieldText,
} from '@/lib/nameField'
import type { Recipe } from '@/types'

interface RecipeInfoFormProps {
  recipe: Recipe
  /** Optional override for the initial displayed value (e.g. prefill from ?name= URL param).
   *  When provided, the form starts dirty if it differs from the recipe's
   *  name in the app language. */
  initialValue?: string
  /**
   * May return a promise. When it rejects, the save failed: the form puts
   * its "saved" baseline back, so the edit counts as unsaved again and Save
   * is enabled. The form swallows the rejection; the caller shows the
   * message (see docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
   */
  onSave: (data: NameSave) => void | Promise<void>
  isPending?: boolean
  onDirtyChange?: (isDirty: boolean) => void
  /**
   * Called after a save from this form's own Save button worked. The detail
   * page passes `goBack`. Not called for a save from the unsaved-changes
   * dialog: that dialog goes where the user pressed instead.
   */
  onSaved?: () => void
  /**
   * Hands the detail page's layout a "save now" for its unsaved-changes
   * dialog (design 2026-11-25). `canSave` is the same rule as Save's
   * `disabled`; `save` runs the same code as Save and answers whether it
   * worked. `null` when the form unmounts.
   */
  onSaveControlChange?: RegisterSaveControl
  /**
   * For a household member (households H5 task F.5): the inputs are
   * `readOnly` (the text can still be selected), selects are disabled, and
   * there is no Save button.
   */
  readOnly?: boolean
}

export function RecipeInfoForm({
  recipe,
  initialValue,
  onSave,
  isPending,
  onDirtyChange,
  onSaved,
  onSaveControlChange,
  readOnly = false,
}: RecipeInfoFormProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  // The field edits the name in the app language only (catalog names, plan
  // task D.5); the other language is kept (`lib/nameField.ts`)
  const stored = rowNames(recipe)

  const [name, setName] = useState(
    () => initialValue ?? nameFieldText(stored, language),
  )

  // Track the committed baseline so isDirty collapses to false immediately after save
  const [committedName, setCommittedName] = useState(() =>
    nameFieldText(stored, language),
  )

  const edited = withNameFieldText(stored, language, name)
  const isDirty = name !== committedName
  // Required only when no language has a name (decision D5)
  const nameError = hasAnyName(edited) ? undefined : t('validation.required')

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const canSave = !readOnly && !nameError && isDirty && !isPending

  // The one save, for Save and for the unsaved-changes dialog. Answers
  // whether it worked.
  const submit = async (): Promise<boolean> => {
    if (!canSave) return false
    const trimmedName = name.trim()
    const previousName = committedName
    const result = onSave(nameSave(edited, language))
    // Advance the committed baseline so isDirty → false → onDirtyChange(false)
    setName(trimmedName)
    setCommittedName(trimmedName)
    try {
      await result
      return true
    } catch {
      // A failed save: put the baseline back, so the edit is unsaved again
      setCommittedName(previousName)
      return false
    }
  }

  useRegisterSaveControl(onSaveControlChange, canSave, submit)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void submit().then((saved) => {
      if (saved) onSaved?.()
    })
  }

  return (
    <form className="space-y-4 max-w-2xl" onSubmit={handleSubmit}>
      <div className="space-y-2">
        <Label htmlFor="recipe-name">{t('common.nameLabel')}</Label>
        <Input
          id="recipe-name"
          value={name}
          placeholder={nameFieldPlaceholder(edited, language)}
          autoFocus={!readOnly}
          readOnly={readOnly}
          onChange={(e) => setName(e.target.value)}
          className="capitalize"
          error={nameError}
        />
      </div>
      {!readOnly && (
        <Button
          type="submit"
          disabled={!!nameError || !isDirty || !!isPending}
          isLoading={!!isPending}
          className="w-full"
        >
          {t('common.save')}
        </Button>
      )}
    </form>
  )
}
