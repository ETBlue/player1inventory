import { useTranslation } from 'react-i18next'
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
import { nameFieldText, withNameFieldText } from '@/lib/nameField'
import type {
  TemplateKind,
  TemplateSuggestion,
} from '@/lib/templateSuggestions'

/**
 * The template list for the name (catalog names, plan task P.2): which
 * kind to suggest and what a pick does. A pick does not change the name.
 */
export type AddNameTemplateSuggestions = {
  [K in TemplateKind]: {
    kind: K
    onPick: (entry: TemplateSuggestion<K>) => void
  }
}[TemplateKind]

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
  const nameSuggestions = useTemplateSuggestions<TemplateKind>({
    // Any kind works with no list: `onPick` is left out then
    kind: templateSuggestions?.kind ?? 'tag',
    value: withNameFieldText({}, language, name),
    onChange: (next) => onNameChange(nameFieldText(next, language)),
    onPick: templateSuggestions?.onPick as
      | ((entry: TemplateSuggestion) => void)
      | undefined,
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
              is stored under the app language. */}
          <LocalizedNameField
            id="entityName"
            label={t('common.nameLabel')}
            value={withNameFieldText({}, language, name)}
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
    </Dialog>
  )
}
