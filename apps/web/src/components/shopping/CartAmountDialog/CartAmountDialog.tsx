import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemStockSummary } from '@/components/item/ItemStockSummary'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { useUnitName } from '@/hooks/useDisplayName'
import type { PantryItem } from '@/types'

interface CartAmountDialogProps {
  // The joined row of the ACTIVE location, so the stock row shows the
  // stock and target of the cart's own location.
  item: PantryItem
  // The item is in the cart and `initialAmount` is its amount there. Save
  // stays off until the amount changes. (Ticking a row adds 1 pack with no
  // dialog since 2026-11-30, so there is no "add" mode any more.)
  initialAmount: number
  onClose: () => void
  // Called ONCE per Save, with the amount in the field. The parent closes the
  // dialog when it resolves. When it rejects, the dialog stays open with the
  // number kept and says the change was not saved.
  onSubmit: (amount: number) => Promise<void>
}

// A whole number, 0 or more. `type="number"` gives an empty string for
// anything it cannot read, so "" and "abc" both fail here.
function parseAmount(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  return Number(trimmed)
}

/**
 * Sets how many packs of one item the cart buys, with ONE request.
 *
 * Before this dialog the cart row had `− n +` buttons, and each press sent
 * one request, so going from 1 to 10 cost 9 round trips
 * (`docs/features/shopping/2026-11-25-cart-amount-dialog-design.md`).
 *
 * Mount it only while it is open: its state starts from the props once, and
 * a new open is a new mount.
 */
export function CartAmountDialog({
  item,
  initialAmount,
  onClose,
  onSubmit,
}: CartAmountDialogProps) {
  const { t } = useTranslation()
  const [text, setText] = useState(String(initialAmount))
  // The form lock (design guide, *Patterns › Forms*, *While a save runs*):
  // from the press of Save until the save settles, the amount is read only,
  // every button is off, and Escape and the close button do nothing
  const lock = useFormLock()
  const [saveFailed, setSaveFailed] = useState(false)
  // What the live region says after a + or − press. Empty until then, so
  // opening the dialog announces nothing extra.
  const [stepAnnouncement, setStepAnnouncement] = useState('')
  const zeroNoteId = useId()
  const increaseRef = useRef<HTMLButtonElement>(null)

  const amount = parseAmount(text)
  // In the app language; the translated default ("pack" / 包) when none
  const { packageUnit: packageUnitOf } = useUnitName()
  const packageUnit = packageUnitOf(item)

  const isUnchanged = amount === initialAmount
  const saveDisabled = amount === null || isUnchanged || lock.locked

  // A second press or Enter while the lock runs is refused. A failure is
  // caught here, so the run never rejects.
  function handleSave() {
    if (amount === null) return
    return lock.run(async () => {
      setSaveFailed(false)
      try {
        await onSubmit(amount)
        // The parent closes the dialog on success.
      } catch {
        setSaveFailed(true)
      }
    })
  }

  return (
    <FormLockProvider lock={lock}>
      <Dialog
        open
        onOpenChange={(open) => {
          // No close while a save runs: the result would land on a closed
          // dialog, and a failure would be shown nowhere.
          if (!open && !lock.locked) onClose()
        }}
      >
        <DialogContent
          // Focus the `+` button when the dialog opens, not the number field
          // (owner request 2026-11-30). The next most common step is "one
          // more", and a focused field opens the keyboard on a phone. Radix
          // would focus the first focusable element, so we stop that and focus
          // the button ourselves.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            increaseRef.current?.focus()
          }}
        >
          <DialogHeader>
            {/* A generic title (owner request 2026-11-26). The item name is in
              the body, and the body's first row is the description, so a
              screen reader still hears which item this is. */}
            <DialogTitle>{t('shopping.amountDialog.titleEdit')}</DialogTitle>
          </DialogHeader>

          <DialogMain>
            {/* The same name, "x / y unit" text and bar as the item card
              (`ItemStockSummary`). Radix renders the description as a <p>,
              which cannot hold the <div>s inside, so `asChild` puts it on a
              <div>. The bars are aria-hidden, so the description reads the
              name and the numbers. */}
            <DialogDescription asChild className="mb-4 text-foreground">
              <div>
                <ItemStockSummary item={item} nameAs="span" />
              </div>
            </DialogDescription>
            <div>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="text-sm text-foreground-muted shrink-0"
                >
                  {t('shopping.amountDialog.buy')}
                </span>
                <QuantityStepper
                  value={amount ?? 0}
                  onStep={(next) => {
                    setText(String(next))
                    setStepAnnouncement(
                      t('shopping.amountDialog.amountAnnounce', {
                        unit: packageUnit,
                        amount: next,
                      }),
                    )
                  }}
                  step={1}
                  decreaseLabel={t('shopping.amountDialog.decrease')}
                  increaseLabel={t('shopping.amountDialog.increase')}
                  increaseButtonRef={increaseRef}
                  inputProps={{
                    step: 1,
                    inputMode: 'numeric',
                    // Just wide enough for a 4-digit amount. The class must
                    // repeat the stepper's own default, because this one
                    // replaces it.
                    className: 'h-7 w-20 rounded-none text-right',
                    'aria-label': t('shopping.amountDialog.amountLabel', {
                      unit: packageUnit,
                    }),
                    'aria-describedby': amount === 0 ? zeroNoteId : undefined,
                    value: text,
                    onChange: (e) => setText(e.target.value),
                    // Enter in the field saves, like pressing Save
                    onKeyDown: (e) => {
                      if (e.key !== 'Enter') return
                      // The Enter that ends an IME composition is the IME's
                      // (Safari: keyCode 229), not a Save
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return
                      e.preventDefault()
                      if (!saveDisabled) void handleSave()
                    },
                  }}
                />
                <span
                  aria-hidden="true"
                  className="text-sm text-foreground-muted min-w-0 truncate"
                >
                  {packageUnit}
                </span>
              </div>
              {/* The focus is on + when the dialog opens, not on the field, so
                a screen reader does not read the field's new value after a
                press. This polite live region says it (review 2026-11-30).
                A live region, not `aria-describedby` on the button: screen
                readers do not reliably read a description again when it
                changes. Visually hidden: the field already shows the number. */}
              <output aria-live="polite" className="sr-only">
                {stepAnnouncement}
              </output>
              {amount === 0 && (
                <p
                  id={zeroNoteId}
                  className="mt-2 text-sm text-foreground-muted"
                >
                  {t('shopping.amountDialog.zeroNote')}
                </p>
              )}
            </div>
            {saveFailed && (
              <p
                role="alert"
                className="mt-4 text-sm text-status-error-foreground"
              >
                {t('common.saveFailed')}
              </p>
            )}
          </DialogMain>

          <DialogFooter>
            <Button variant="neutral-outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              isLoading={lock.locked}
              disabled={saveDisabled}
              onClick={handleSave}
            >
              {t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
