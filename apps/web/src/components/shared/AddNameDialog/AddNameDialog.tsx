import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import {
  useNameTemplateFill,
  useTemplateSuggestions,
} from '@/components/template/TemplateSuggestions'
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
import { hasAnyName, nameFieldText, withNameFieldText } from '@/lib/nameField'
import type { TemplateKind } from '@/lib/templateSuggestions'
import type { LocalizedNames } from '@/types'

/**
 * The template list for the name (catalog names task P.2; template fill
 * form task F.7). A pick fills the name: it sets the app-language text
 * through `onNameChange` and the whole name map through `onNamesChange`,
 * and turns the Other languages fold on and opens it (design T12).
 */
export interface AddNameTemplateSuggestions {
  /** Which template rows to suggest: the field's own kind */
  kind: TemplateKind
  /**
   * The field's whole map once a template was picked (`{}` before any).
   * The caller keeps it and creates the row with it (normalised) when it
   * holds a name, else with `namesFromField(name, language)`. After a pick
   * the field edits this map, so editing the app-language name keeps the
   * other language, which the open fold shows (T23).
   */
  names: LocalizedNames
  /** The new whole map, after a pick or an edit that follows one */
  onNamesChange: (names: LocalizedNames) => void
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
  /**
   * Creates the row. Return the promise of the create, and close the
   * dialog inside it after a good create: the dialog is locked until it
   * settles (design guide, *Patterns › Forms*, *While a save runs*). It must
   * not reject: catch a refusal and show the toast, the dialog stays open
   * with the name.
   */
  onAdd: () => unknown
  onClose: () => void
  /**
   * The template list under the name. Pass it only when
   * `usePermissions().canEditCatalog` is true and the name is a tag, tag
   * type or vendor. Left out (locations, recipes): no list.
   */
  templateSuggestions?: AddNameTemplateSuggestions | undefined
  /**
   * More fields under the name, inside the same form lock (the Add location
   * dialog's "Parent location").
   */
  children?: ReactNode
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
  children,
}: AddNameDialogProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  // The form lock: from the press of Add until the create settles, the
  // name is read only, Cancel, the close button and Escape do nothing
  const lock = useFormLock()
  // A second press or Enter while the lock runs is refused
  const add = () => {
    void lock.run(async () => {
      await onAdd()
    })
  }
  const nameError = !name.trim() ? t('validation.required') : undefined
  // A template was picked: the field edits the caller's whole map, with the
  // fold on (T12, T23). Before a pick: the typed text under the app
  // language, no fold (D3).
  const picked = hasAnyName(templateSuggestions?.names)
  const names =
    picked && templateSuggestions
      ? templateSuggestions.names
      : withNameFieldText({}, language, name)
  const setNames = (next: LocalizedNames) => {
    onNameChange(nameFieldText(next, language))
    templateSuggestions?.onNamesChange(next)
  }
  // A create form: no "Was" line (T2), so the saved map is `{}`
  const fill = useNameTemplateFill({
    names,
    setNames,
    saved: {},
    createForm: true,
  })
  const nameSuggestions = useTemplateSuggestions<TemplateKind>({
    // Any kind works with no list: `onPick` is left out then
    kind: templateSuggestions?.kind ?? 'tag',
    value: names,
    onChange: (next) =>
      // After a pick the whole map changes; before it only the text
      picked ? setNames(next) : onNameChange(nameFieldText(next, language)),
    onPick: templateSuggestions ? fill.onPick : undefined,
    // Enter adds, unless it picks a highlighted row
    onKeyDown: (e) => e.key === 'Enter' && !nameError && !isPending && add(),
  })

  return (
    <FormLockProvider lock={lock}>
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
              is stored under the app language. After a template pick the
              fold turns on and the caller creates with the whole map
              (template fill form, task F.7). */}
            <LocalizedNameField
              id="entityName"
              label={t('common.nameLabel')}
              value={names}
              fold={picked}
              foldOpen={fill.foldOpen}
              onFoldOpenChange={fill.onFoldOpenChange}
              autoFocus
              placeholder={placeholder}
              inputClassName={inputClassName}
              error={nameError}
              // `onChange`, Enter to add, the combobox props and the list
              {...nameSuggestions}
            />
            {children && <div className="mt-4">{children}</div>}
          </DialogMain>
          <DialogFooter>
            <Button variant="neutral-outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={add}
              disabled={!!nameError || !!isPending || lock.locked}
              isLoading={!!isPending || lock.locked}
            >
              {submitLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
