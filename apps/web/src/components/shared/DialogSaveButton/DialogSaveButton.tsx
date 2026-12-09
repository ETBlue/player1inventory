import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export interface DialogSaveButtonProps {
  /**
   * The dialog footer element the button goes into. `null` while the
   * footer has not mounted yet: then nothing renders.
   */
  footerSlot: HTMLElement | null
  /**
   * The id of the `<form>` this Save submits. The button is `type="submit"`
   * with the `form` attribute, so a click and Enter in a field both run the
   * form's own submit handler. A browser counts a button outside the form
   * as the form's submit button only through this attribute.
   */
  form: string
  disabled: boolean
  isLoading: boolean
}

/**
 * The Save of a form that lives in a dialog body: it sits in the dialog
 * footer, on the right, after the dialog's Cancel (design guide,
 * *Components › Dialog*). The form keeps its own rules (when Save is off,
 * what a save sends); only the button moves.
 *
 * Used by the three tag dialogs: New Tag Type and Edit Tag Type
 * (`TagTypeInfoForm`) and Add Tag (`TagInfoForm`). A page whose Save is in
 * its top bar uses `TopBarSaveButton` instead: that one is an icon on a
 * phone, this one always shows its text.
 *
 * jsdom's user-event does not follow the `form` attribute for Enter (it
 * looks for a submit button inside the form only), so Enter is checked in
 * E2E (`e2e/tests/settings/tags.spec.ts`).
 */
export function DialogSaveButton({
  footerSlot,
  form,
  disabled,
  isLoading,
}: DialogSaveButtonProps) {
  const { t } = useTranslation()
  if (footerSlot === null) return null
  return createPortal(
    <Button type="submit" form={form} disabled={disabled} isLoading={isLoading}>
      {t('common.save')}
    </Button>,
    footerSlot,
  )
}
