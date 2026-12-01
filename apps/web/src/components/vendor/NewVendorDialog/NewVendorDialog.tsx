import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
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
import { useCreateVendor } from '@/hooks/useVendors'
import {
  nameFieldText,
  namesFromField,
  withNameFieldText,
} from '@/lib/nameField'
import { showVendorCreateError } from '@/lib/vendorCreateError'
import type { Vendor } from '@/types'

interface NewVendorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (vendor: Vendor) => void
}

export function NewVendorDialog({
  open,
  onOpenChange,
  onSuccess,
}: NewVendorDialogProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const createVendor = useCreateVendor()
  const language = useAppLanguage()
  const [name, setName] = useState('')

  const nameError = !name.trim() ? t('validation.required') : undefined

  const resetForm = () => setName('')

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
      // plan task F.2), not guessed from the text
      vendor = await createVendor.mutateAsync(namesFromField(name, language))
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
            id="new-vendor-name"
            label={t('common.nameLabel')}
            value={withNameFieldText({}, language, name)}
            onChange={(next) => setName(nameFieldText(next, language))}
            fold={false}
            autoFocus
            onKeyDown={(e) =>
              e.key === 'Enter' &&
              !nameError &&
              !createVendor.isPending &&
              handleSubmit()
            }
            error={nameError}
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
    </Dialog>
  )
}
