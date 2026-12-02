import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplyTemplateDialog } from '@/components/item/ApplyTemplateDialog'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { useTemplateSuggestions } from '@/components/shared/TemplateSuggestions'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { rowNames, sortRowsByName } from '@/lib/catalogNameRows'
import { hasAnyName, type NameSave, nameSave, sameNames } from '@/lib/nameField'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import {
  type LocalizedNames,
  normaliseNames,
  type Tag,
  type TagType,
} from '@/types'

// Sentinel value used in the Select to represent "no parent" (top-level).
// Must not be empty string — Radix UI Select disallows empty string as SelectItem value.
const NO_PARENT = '__none__'

interface TagInfoFormProps {
  tag: Tag
  tagTypes: TagType[]
  parentOptions: Array<Tag & { depth: number }>
  /**
   * May return a promise. When it rejects, the save failed: the form puts
   * its "saved" baseline back, so the edit counts as unsaved again and Save
   * is enabled. The form swallows the rejection; the caller shows the
   * message (see docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md).
   */
  onSave: (
    data: NameSave & {
      typeId: string
      parentId?: string
    },
  ) => void | Promise<void>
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
  /** When true, the type Select is disabled — used in dialogs where the type is pre-set. */
  typeReadonly?: boolean
  /**
   * `false` hides the "Other languages" fold. The Add Tag dialog passes it:
   * a create shows the app-language field only, so the typed name is stored
   * under the app language (catalog names, plan task F.2; decision D3).
   */
  fold?: boolean
  /**
   * For a household member (households H5 task F.5): the inputs are
   * `readOnly` (the text can still be selected), selects are disabled, and
   * there is no Save button.
   */
  readOnly?: boolean
  /**
   * Show the tag template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * Off on a read-only form. A pick does not change the name.
   */
  templateSuggestions?: boolean
}

export function TagInfoForm({
  tag,
  tagTypes,
  parentOptions,
  onSave,
  isPending,
  onDirtyChange,
  onSaved,
  onSaveControlChange,
  typeReadonly,
  fold = true,
  readOnly = false,
  templateSuggestions = false,
}: TagInfoFormProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()

  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2)
  const [names, setNames] = useState<LocalizedNames>(() => rowNames(tag))
  // The picked template (catalog names tasks P.2 and P.3). A pick does not
  // change the name: it opens the apply dialog, and Apply writes the chosen
  // names into this form as unsaved changes. Cancel changes nothing.
  const [pickedTemplate, setPickedTemplate] =
    useState<TemplateSuggestion<'tag'> | null>(null)
  // The name input: the apply dialog puts the focus back here
  const nameInputRef = useRef<HTMLInputElement>(null)
  const nameSuggestions = useTemplateSuggestions({
    kind: 'tag',
    value: names,
    onChange: setNames,
    onPick: templateSuggestions ? setPickedTemplate : undefined,
    enabled: !readOnly,
  })
  const [typeId, setTypeId] = useState(tag.typeId)
  // Represent "no parent" with sentinel; convert undefined/missing parentId to NO_PARENT
  const [parentId, setParentId] = useState<string>(tag.parentId ?? NO_PARENT)

  // Track the "committed" baseline — starts from the incoming tag prop but updates on save
  // so isDirty can collapse to false immediately after onSave() is called.
  const [committedNames, setCommittedNames] = useState<LocalizedNames>(() =>
    rowNames(tag),
  )
  const [committedTypeId] = useState(tag.typeId)
  const [committedParentId] = useState<string>(tag.parentId ?? NO_PARENT)

  const isDirty =
    // Every language counts, so a change in the fold alone is unsaved too
    !sameNames(names, committedNames) ||
    typeId !== committedTypeId ||
    parentId !== committedParentId

  // Required only when no language has a name (decision D5)
  const nameError = hasAnyName(names) ? undefined : t('validation.required')

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const canSave = !readOnly && !nameError && isDirty && !isPending

  // The one save, for Save and for the unsaved-changes dialog. Answers
  // whether it worked.
  const submit = async (): Promise<boolean> => {
    if (!canSave) return false
    const trimmed = normaliseNames(names)
    const resolvedParentId = parentId === NO_PARENT ? undefined : parentId
    const previousNames = committedNames
    const result = onSave({
      ...nameSave(names, language),
      typeId,
      ...(resolvedParentId !== undefined ? { parentId: resolvedParentId } : {}),
    })
    // Advance the committed baseline so isDirty → false → onDirtyChange(false)
    setNames(trimmed)
    setCommittedNames(trimmed)
    try {
      await result
      return true
    } catch {
      // A failed save: put the baseline back, so the edit is unsaved again
      setCommittedNames(previousNames)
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
      <LocalizedNameField
        ref={nameInputRef}
        id="tag-name"
        label={t('settings.tags.tag.nameLabel')}
        value={names}
        fold={fold}
        autoFocus={!readOnly}
        readOnly={readOnly}
        inputClassName="capitalize"
        error={nameError}
        // `onChange`, the combobox props and the template list
        {...nameSuggestions}
      />

      <div className="space-y-2">
        <Label htmlFor="tag-type">{t('settings.tags.tag.typeLabel')}</Label>
        <Select
          value={typeId}
          onValueChange={(newTypeId) => {
            setTypeId(newTypeId)
            // Changing type invalidates the current parent (different type's tags),
            // so reset to no parent
            setParentId(NO_PARENT)
          }}
          disabled={readOnly || (typeReadonly ?? false)}
        >
          <SelectTrigger id="tag-type" className="capitalize">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sortRowsByName(tagTypes, language).map((type) => (
              <SelectItem key={type.id} value={type.id} className="capitalize">
                {displayName(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="tag-parent">{t('settings.tags.tag.parentLabel')}</Label>
        <Select
          value={parentId}
          onValueChange={setParentId}
          disabled={readOnly}
        >
          <SelectTrigger id="tag-parent" className="capitalize">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PARENT}>
              {t('settings.tags.tag.parentNone')}
            </SelectItem>
            {parentOptions.map((option) => (
              <SelectItem
                key={option.id}
                value={option.id}
                className="capitalize"
                style={{ marginLeft: `${option.depth}rem` }}
              >
                {displayName(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!readOnly && (
        <Button
          type="submit"
          className="w-full"
          disabled={!!nameError || !isDirty || !!isPending}
          isLoading={!!isPending}
        >
          {t('common.save')}
        </Button>
      )}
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
