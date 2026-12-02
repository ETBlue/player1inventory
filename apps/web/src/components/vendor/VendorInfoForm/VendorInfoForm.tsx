import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplyTemplateDialog } from '@/components/item/ApplyTemplateDialog'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { useTemplateSuggestions } from '@/components/shared/TemplateSuggestions'
import { Button } from '@/components/ui/button'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  type RegisterSaveControl,
  useRegisterSaveControl,
} from '@/hooks/useSaveControl'
import { rowNames } from '@/lib/catalogNameRows'
import { hasAnyName, type NameSave, nameSave, sameNames } from '@/lib/nameField'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import type { LocalizedNames, Vendor } from '@/types'

interface VendorInfoFormProps {
  vendor: Vendor
  /**
   * May return a promise. When it rejects, the save failed: the form stays
   * dirty and the caller has shown the message.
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
  /**
   * Show the vendor template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`, so a household member never gets it.
   * Off on a read-only form. A pick does not change the name.
   */
  templateSuggestions?: boolean
}

export function VendorInfoForm({
  vendor,
  onSave,
  isPending,
  onDirtyChange,
  onSaved,
  onSaveControlChange,
  readOnly = false,
  templateSuggestions = false,
}: VendorInfoFormProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2)
  const [names, setNames] = useState<LocalizedNames>(() => rowNames(vendor))
  // The picked template (catalog names tasks P.2 and P.3). A pick does not
  // change the name: it opens the apply dialog, and Apply writes the chosen
  // names into this form as unsaved changes. Cancel changes nothing.
  const [pickedTemplate, setPickedTemplate] =
    useState<TemplateSuggestion<'vendor'> | null>(null)
  // The name input: the apply dialog puts the focus back here
  const nameInputRef = useRef<HTMLInputElement>(null)
  const nameSuggestions = useTemplateSuggestions({
    kind: 'vendor',
    value: names,
    onChange: setNames,
    onPick: templateSuggestions ? setPickedTemplate : undefined,
    enabled: !readOnly,
  })

  // Every language counts, so a change in the fold alone is unsaved too
  const isDirty = !sameNames(names, rowNames(vendor))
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
    try {
      await onSave(nameSave(names, language))
      return true
    } catch {
      return false
    }
  }

  useRegisterSaveControl(onSaveControlChange, canSave, submit)

  return (
    <form
      className="space-y-4 max-w-2xl"
      onSubmit={(e) => {
        e.preventDefault()
        void submit().then((saved) => {
          if (saved) onSaved?.()
        })
      }}
    >
      {/* No `capitalize`: vendor names keep their own casing */}
      <LocalizedNameField
        ref={nameInputRef}
        id="vendor-name"
        label={t('common.nameLabel')}
        value={names}
        autoFocus={!readOnly}
        readOnly={readOnly}
        error={nameError}
        // `onChange`, the combobox props and the template list
        {...nameSuggestions}
      />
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
