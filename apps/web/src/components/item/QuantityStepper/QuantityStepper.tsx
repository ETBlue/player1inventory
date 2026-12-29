import { Minus, Plus } from 'lucide-react'
import { type ComponentPropsWithoutRef, type Ref, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export interface QuantityStepperProps {
  // Current value — the base the +/− handlers step from, and what the
  // `−`-disabled-at-0 test reads.
  value: number
  // Called with the already-stepped, already-rounded, already-clamped value.
  onStep: (next: number) => void
  // Increment for both buttons.
  step: number
  // Optional normalizer applied to the stepped value before clamping at 0
  // (e.g. `(n) => roundToStep(n, step)`). Omit for a plain ±1 stepper.
  round?: (n: number) => number
  // The lowest value `−` may reach. With it, `−` is off when one step would
  // go below it (after `round`, so float noise like 50.01 − 50 =
  // 0.00999999999999801 does not count). It turns the button off; it never
  // clamps, so a press never makes a value the person did not ask for. Used
  // by the consume amount (min 0.01). Without it, only 0 turns `−` off.
  min?: number
  // The highest value. `+` steps up to it at most (clamped) and is off at
  // it. The move dialog caps each amount at what the source holds (move
  // stock design 5.2).
  max?: number
  decreaseLabel: string
  increaseLabel: string
  // Disables both buttons; combined with the value-at-0 test for `−`.
  disabled?: boolean
  // Shows the value but lets nobody change it: both buttons are disabled and
  // the input is `readOnly` (not disabled, so the number can still be
  // selected). For a location viewer on the item Stock tab (households H5
  // task F.6).
  readOnly?: boolean
  // Pairs the buttons' Button `size` with the input's default height, so a
  // caller whose input is taller than the dialog's still gets a flush,
  // equal-height joined group instead of the buttons floating inside it.
  // 'sm' (default) is QuickUpdateDialog's own shape — icon-sm buttons (h-7)
  // over an h-7 input — and is unchanged by adding this prop. 'default' is
  // ItemForm's — icon buttons (h-8) over an h-8 input.
  size?: 'sm' | 'default'
  // Spread onto the Input LAST — the caller owns value/onChange/onBlur/
  // aria-label/id/step/className.
  inputProps?: ComponentPropsWithoutRef<typeof Input>
  // A ref to the `+` button, so a dialog can focus it when it opens
  // (`CartAmountDialog`).
  increaseButtonRef?: Ref<HTMLButtonElement>
  // The picked items of a bulk edit hold different numbers (design
  // 2026-12-05 bulk edit items, B9). The input shows the placeholder
  // "Mixed", and names a hidden "Mixed" text in `aria-describedby`, after
  // the caller's own ids: a placeholder is not a label. The caller passes an
  // empty text in `inputProps.value`; `value` (the number the buttons step
  // from) is the caller's choice. The bulk edit dialog passes 0, so `+`
  // from Mixed gives one step and the field then shows that number (review
  // L3).
  mixed?: boolean
}

export function QuantityStepper({
  value,
  onStep,
  step,
  round,
  min,
  max,
  decreaseLabel,
  increaseLabel,
  disabled,
  readOnly = false,
  size = 'sm',
  inputProps,
  increaseButtonRef,
  mixed = false,
}: QuantityStepperProps) {
  const { t } = useTranslation()
  const mixedId = useId()
  const describedBy =
    [inputProps?.['aria-describedby'], mixed && mixedId]
      .filter(Boolean)
      .join(' ') || undefined
  function bump(delta: number) {
    const stepped = value + delta
    const normalized = round ? round(stepped) : stepped
    const capped = max !== undefined ? Math.min(max, normalized) : normalized
    onStep(Math.max(0, capped))
  }
  const atMax = max !== undefined && value >= max

  const belowMin =
    min !== undefined && (round ? round(value - step) : value - step) < min

  const buttonSize = size === 'default' ? 'icon' : 'icon-sm'
  const defaultInputClassName =
    size === 'default'
      ? 'h-8 rounded-none text-right'
      : 'h-7 rounded-none text-right'

  // `type="button"` on both buttons is required, not decorative. QuickUpdateDialog
  // renders this component outside any `<form>`, so a bare `<button>` there is
  // harmless — but `ItemForm` renders it inside its `<form onSubmit>`, where the
  // HTML default type is "submit". A submit-type button fires the form's native
  // submit event on click regardless of which button was pressed, which called
  // ItemForm's `handleSubmit` (and therefore its save mutation) one click after
  // the field first went dirty — the Stock tab saved and navigated away the
  // moment a stepper was clicked twice, discovered via the E2E round-trip test
  // in item-stock-input.spec.ts.
  return (
    <div className="flex items-center gap-0">
      <Button
        type="button"
        variant="neutral-outline"
        size={buttonSize}
        className="flex-shrink-0 -mr-[1px] rounded-tr-none rounded-br-none"
        aria-label={decreaseLabel}
        disabled={value === 0 || belowMin || disabled || readOnly}
        onClick={() => bump(-step)}
        icon={<Minus className="h-4 w-4" />}
      />
      <Input
        type="number"
        min="0"
        className={defaultInputClassName}
        disabled={disabled}
        readOnly={readOnly}
        {...inputProps}
        {...(mixed ? { placeholder: t('pantry.bulkEdit.mixed') } : {})}
        aria-describedby={describedBy}
      />
      {mixed && (
        <span id={mixedId} className="sr-only">
          {t('pantry.bulkEdit.mixed')}
        </span>
      )}
      <Button
        ref={increaseButtonRef}
        type="button"
        variant="neutral-outline"
        size={buttonSize}
        className="flex-shrink-0 -ml-[1px] rounded-tl-none rounded-bl-none"
        aria-label={increaseLabel}
        disabled={atMax || disabled || readOnly}
        onClick={() => bump(step)}
        icon={<Plus className="h-4 w-4" />}
      />
    </div>
  )
}
