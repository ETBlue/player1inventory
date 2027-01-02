import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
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
import { useCreateVendor } from '@/hooks/useVendors'
import {
  hasAnyName,
  nameFieldText,
  namesForCreate,
  withNameFieldText,
} from '@/lib/nameField'
import { showVendorCreateError } from '@/lib/vendorCreateError'
import type { LocalizedNames, Vendor } from '@/types'

interface NewVendorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (vendor: Vendor) => void
  /**
   * Show the vendor template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`. A pick fills the name and opens the
   * Other languages fold (template fill form task F.7, design T12).
   */
  templateSuggestions?: boolean
}

export function NewVendorDialog({
  open,
  onOpenChange,
  onSuccess,
  templateSuggestions = false,
}: NewVendorDialogProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const createVendor = useCreateVendor()
  // The form lock: from the press of Create until the create settles, the
  // name is read only and Cancel, the close button and Escape do nothing
  // (design guide, *Patterns › Forms*, *While a save runs*)
  const lock = useFormLock()
  const language = useAppLanguage()
  const [name, setName] = useState('')
  // The whole name map once a template was picked (`{}` before one;
  // template fill form task F.7). After a pick the field edits it, with the
  // fold on, so editing the name keeps the other language (T23).
  const [pickedNames, setPickedNames] = useState<LocalizedNames>({})
  const picked = hasAnyName(pickedNames)
  const names = picked ? pickedNames : withNameFieldText({}, language, name)
  const setNames = (next: LocalizedNames) => {
    setName(nameFieldText(next, language))
    setPickedNames(next)
  }

  const nameError = !name.trim() ? t('validation.required') : undefined

  // A create form: no "Was" line (T2), so the saved map is `{}`
  const fill = useNameTemplateFill({
    names,
    setNames,
    saved: {},
    createForm: true,
  })
  const nameSuggestions = useTemplateSuggestions({
    kind: 'vendor',
    value: names,
    // After a pick the whole map changes; before it only the text
    onChange: (next) =>
      picked ? setNames(next) : setName(nameFieldText(next, language)),
    onPick: templateSuggestions ? fill.onPick : undefined,
    // Enter saves, unless it picks a highlighted row
    onKeyDown: (e) => e.key === 'Enter' && !nameError && handleSubmit(),
  })

  const resetForm = () => {
    setName('')
    setPickedNames({})
  }

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  // A second press or Enter while the lock runs is refused. The body
  // catches a refusal itself, so `run` never rejects.
  const handleSubmit = () =>
    lock.run(async () => {
      if (nameError) return
      const trimmed = name.trim()
      let vendor: Awaited<ReturnType<typeof createVendor.mutateAsync>>
      try {
        // The typed name is stored under the app language (catalog names,
        // plan task F.2), not guessed from the text. After a template pick
        // the whole map is sent (template fill form task F.7).
        vendor = await createVendor.mutateAsync(
          namesForCreate(name, language, pickedNames),
        )
      } catch (err) {
        // The dialog stays open, so the user can try again.
        showVendorCreateError(err, trimmed)
        return
      }
      if (!vendor) return
      handleClose()
      if (onSuccess) {
        onSuccess(vendor)
      } else {
        navigate({
          to: '/settings/household/vendors/$id',
          params: { id: vendor.id },
        })
      }
    })

  return (
    <FormLockProvider lock={lock}>
      <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.vendors.newButton')}</DialogTitle>
          </DialogHeader>
          <DialogMain>
            {/* The app-language field only, no fold (decision D3), until a
              template pick turns the fold on (T12). No `capitalize`: vendor
              names keep their own casing. */}
            <LocalizedNameField
              id="new-vendor-name"
              label={t('common.nameLabel')}
              value={names}
              fold={picked}
              foldOpen={fill.foldOpen}
              onFoldOpenChange={fill.onFoldOpenChange}
              autoFocus
              error={nameError}
              // `onChange`, Enter to save, the combobox props and the list
              {...nameSuggestions}
            />
          </DialogMain>
          <DialogFooter>
            <Button variant="neutral-outline" onClick={handleClose}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={!!nameError || lock.locked}
              isLoading={lock.locked}
            >
              {t('settings.vendors.newButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
