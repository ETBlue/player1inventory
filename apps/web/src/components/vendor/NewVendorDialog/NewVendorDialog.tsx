import { useNavigate } from '@tanstack/react-router'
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
import { useCreateVendor } from '@/hooks/useVendors'
import { fieldNames, nameFieldText } from '@/lib/nameField'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import { showVendorCreateError } from '@/lib/vendorCreateError'
import { type LocalizedNames, normaliseNames, type Vendor } from '@/types'

interface NewVendorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (vendor: Vendor) => void
  /**
   * Show the vendor template list under the name while the person types
   * (catalog names, plan task P.2). The caller passes
   * `usePermissions().canEditCatalog`. A pick does not change the name.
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
  const language = useAppLanguage()
  const [name, setName] = useState('')
  // The names an applied template gave (catalog names task P.3). The typed
  // text stays the app-language name; the template's other language is kept
  // from here for the create.
  const [appliedNames, setAppliedNames] = useState<LocalizedNames>({})
  const names = fieldNames(name, language, appliedNames)

  const nameError = !name.trim() ? t('validation.required') : undefined

  // The picked template (catalog names tasks P.2 and P.3). A pick does not
  // change the name and does not create the vendor: it opens the apply
  // dialog, and Apply sets the chosen names for the create.
  const [pickedTemplate, setPickedTemplate] =
    useState<TemplateSuggestion<'vendor'> | null>(null)
  // The name input: the apply dialog puts the focus back here
  const nameInputRef = useRef<HTMLInputElement>(null)
  const nameSuggestions = useTemplateSuggestions({
    kind: 'vendor',
    value: names,
    onChange: (next) => setName(nameFieldText(next, language)),
    onPick: templateSuggestions ? setPickedTemplate : undefined,
    // Enter saves, unless it picks a highlighted row
    onKeyDown: (e) =>
      e.key === 'Enter' &&
      !nameError &&
      !createVendor.isPending &&
      handleSubmit(),
  })

  const resetForm = () => {
    setName('')
    setAppliedNames({})
  }

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  const handleSubmit = async () => {
    if (nameError || createVendor.isPending) return
    const trimmed = name.trim()
    let vendor: Awaited<ReturnType<typeof createVendor.mutateAsync>>
    try {
      // The typed name is stored under the app language (catalog names,
      // plan task F.2), not guessed from the text. An applied template adds
      // its other language (task P.3).
      vendor = await createVendor.mutateAsync(normaliseNames(names))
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
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('settings.vendors.newButton')}</DialogTitle>
        </DialogHeader>
        <DialogMain>
          {/* The app-language field only, no fold (decision D3). No
              `capitalize`: vendor names keep their own casing. */}
          <LocalizedNameField
            ref={nameInputRef}
            id="new-vendor-name"
            label={t('common.nameLabel')}
            value={names}
            fold={false}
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
            disabled={!!nameError || createVendor.isPending}
            isLoading={createVendor.isPending}
          >
            {t('settings.vendors.newButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
      <ApplyTemplateDialog
        returnFocusRef={nameInputRef}
        entry={pickedTemplate}
        current={{ names }}
        onApply={(next) => {
          setName(nameFieldText(next.names, language))
          setAppliedNames(next.names)
          setPickedTemplate(null)
        }}
        onCancel={() => setPickedTemplate(null)}
      />
    </Dialog>
  )
}
