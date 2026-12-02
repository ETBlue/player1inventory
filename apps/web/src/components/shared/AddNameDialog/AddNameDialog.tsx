import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApplyTemplateDialog } from '@/components/item/ApplyTemplateDialog'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { useTemplateSuggestions } from '@/components/shared/TemplateSuggestions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { fieldNames, nameFieldText } from '@/lib/nameField'
import type {
  TemplateKind,
  TemplateSuggestion,
} from '@/lib/templateSuggestions'
import type { LocalizedNames } from '@/types'

/**
 * The template list for the name (catalog names, plan tasks P.2 and P.3).
 * A pick does not change the name: it opens the apply dialog. Apply sets
 * the app-language text through `onNameChange` and hands the whole name
 * map to `onApply`, so the caller can create the row with both languages.
 */
export interface AddNameTemplateSuggestions {
  /** Which template rows to suggest: the field's own kind */
  kind: TemplateKind
  /**
   * The names the last Apply gave (`{}` before any). The caller keeps them
   * and creates the row with `namesFromField(name, language, appliedNames)`.
   */
  appliedNames: LocalizedNames
  /** Apply: the whole new name map */
  onApply: (names: LocalizedNames) => void
}

interface AddNameDialogProps {
  open: boolean
  title: string
  submitLabel: string
  name: string
  placeholder?: string
  /**
   * Classes for the name input. Tag, tag type and recipe dialogs pass
   * `capitalize`. Vendor and location dialogs pass nothing: those names keep
   * the casing the person typed (Name Display Convention, root CLAUDE.md).
   */
  inputClassName?: string
  isPending?: boolean
  onNameChange: (name: string) => void
  onAdd: () => void
  onClose: () => void
  /**
   * The template list under the name. Pass it only when
   * `usePermissions().canEditCatalog` is true and the name is a tag, tag
   * type or vendor. Left out (locations, recipes): no list.
   */
  templateSuggestions?: AddNameTemplateSuggestions | undefined
}

export function AddNameDialog({
  open,
  title,
  submitLabel,
  name,
  placeholder,
  inputClassName,
  isPending,
  onNameChange,
  onAdd,
  onClose,
  templateSuggestions,
}: AddNameDialogProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const nameError = !name.trim() ? t('validation.required') : undefined
  // The field's map: the typed text, plus what an applied template gave
  const names = fieldNames(name, language, templateSuggestions?.appliedNames)
  // The picked template; the apply dialog is open while it is set
  const [pickedTemplate, setPickedTemplate] =
    useState<TemplateSuggestion | null>(null)
  // The name input: the apply dialog puts the focus back here
  const nameInputRef = useRef<HTMLInputElement>(null)
  const nameSuggestions = useTemplateSuggestions<TemplateKind>({
    // Any kind works with no list: `onPick` is left out then
    kind: templateSuggestions?.kind ?? 'tag',
    value: names,
    onChange: (next) => onNameChange(nameFieldText(next, language)),
    onPick: templateSuggestions ? setPickedTemplate : undefined,
    // Enter adds, unless it picks a highlighted row
    onKeyDown: (e) => e.key === 'Enter' && !nameError && !isPending && onAdd(),
  })

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogMain>
          {/* One field in the app language, no fold (catalog names, plan
              task F.2; decision D3). The dialog keeps a plain string, so a
              location dialog works the same. A catalog caller turns the text
              into a map with `namesFromField(name, language)`, so the name
              is stored under the app language (plus the names an applied
              template gave, task P.3). */}
          <LocalizedNameField
            ref={nameInputRef}
            id="entityName"
            label={t('common.nameLabel')}
            value={names}
            fold={false}
            autoFocus
            placeholder={placeholder}
            inputClassName={inputClassName}
            error={nameError}
            // `onChange`, Enter to add, the combobox props and the list
            {...nameSuggestions}
          />
        </DialogMain>
        <DialogFooter>
          <Button variant="neutral-outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={onAdd}
            disabled={!!nameError || !!isPending}
            isLoading={!!isPending}
          >
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
      <ApplyTemplateDialog
        returnFocusRef={nameInputRef}
        entry={pickedTemplate}
        current={{ names }}
        onApply={(next) => {
          onNameChange(nameFieldText(next.names, language))
          templateSuggestions?.onApply(next.names)
          setPickedTemplate(null)
        }}
        onCancel={() => setPickedTemplate(null)}
      />
    </Dialog>
  )
}
