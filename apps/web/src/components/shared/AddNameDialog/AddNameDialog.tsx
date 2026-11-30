import { useTranslation } from 'react-i18next'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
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
}: AddNameDialogProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const nameError = !name.trim() ? t('validation.required') : undefined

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
            onChange={(next) => onNameChange(nameFieldText(next, language))}
            fold={false}
            autoFocus
            placeholder={placeholder}
            inputClassName={inputClassName}
            onKeyDown={(e) =>
              e.key === 'Enter' && !nameError && !isPending && onAdd()
            }
            error={nameError}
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
