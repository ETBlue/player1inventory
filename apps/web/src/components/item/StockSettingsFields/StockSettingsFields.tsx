import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import { useUnitSuggestions } from '@/components/item/UnitSuggestions'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { UnitInline } from '@/components/shared/UnitInline'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { CONSUME_AMOUNT_MIN, stepConsumeAmount } from '@/lib/itemSettingsChange'
import type { NameFieldProposals, NameProposal } from '@/lib/nameProposals'
import { cn } from '@/lib/utils'
import type { LocalizedNames, NameLanguage } from '@/types'

// The three stock settings an item shares across every location: Consumable,
// Package Unit and Amount per Consume. Used by `ItemForm`'s Info section, and
// (plan task Q.6) by the quick edit dialog.
//
// It holds no state. The caller owns the values, the number parsing of the
// consume amount (`consumeAmountInputProps`), and what turning Consumable off
// does to the other fields.
//
// Amount per Consume is a typed number field inside a `−` / `+` stepper, on
// both surfaces (owner decision P2, plan task Q.4).
export interface StockSettingsFieldsProps {
  // The element ids. `ItemForm` passes `consumable`, `packageUnit` and
  // `consumeAmount`: E2E reads `#packageUnit` and `#consumeAmount`.
  ids: { consumable: string; packageUnit: string; consumeAmount: string }
  consumable: boolean
  onConsumableChange: (checked: boolean) => void
  // The package unit as a map of names (catalog names, plan task F.3). The
  // field is a `LocalizedNameField`: the app-language input, then the other
  // language in an "Other languages" fold. It suggests units from the
  // built-in table (`UnitSuggestions`); a pick sets the whole map.
  packageUnitNames: LocalizedNames
  // Gets the whole map, with only the edited language changed, or the
  // picked row's names.
  onPackageUnitNamesChange: (next: LocalizedNames) => void
  // The AI and template proposals of the item's empty package unit
  // languages (catalog templates plan PR M2c, `useNameProposals`). Only the
  // item Info tab passes them.
  packageUnitProposals?: NameFieldProposals | undefined
  // A proposal was picked in the package unit field (plan PR M2c)
  packageUnitProposalPick?:
    | ((lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
  // The consume amount as a NUMBER: the value the buttons step from. The
  // input's text (`consumeAmountInputProps.value`) can be a draft such as
  // '', '1.' or '-', so the buttons never read it.
  consumeAmount: number
  // The size of one press. The caller works it out with
  // `consumeAmountStep(…)` from `lib/itemSettingsChange.ts`, so this
  // component stays free of item rules.
  consumeAmountStep: number
  // Called with the stepped, cleaned value (`stepConsumeAmount`).
  onConsumeAmountStep: (next: number) => void
  consumeAmountInputProps: {
    value: string
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
    onBlur: () => void
  }
  // The unit shown after the "Amount per Consume" label.
  consumeAmountUnit: string | undefined
  consumeAmountError: string | undefined
  // The switch is disabled, both text fields are `readOnly` (not disabled,
  // so the text can still be selected), and the two step buttons are off.
  readOnly: boolean
  // Only the Consumable switch is disabled: the page needs one value (an
  // item for a recipe must be consumable; a Consumable shelf rule). The
  // other fields stay editable. Search Create design, decision D6.
  consumableDisabled?: boolean | undefined
  // A line under the hint that says why the switch is fixed. The switch
  // names it in `aria-describedby`, after the hint.
  consumableNote?: string | undefined
  // The step buttons' size, the same as the other steppers on the surface:
  // 'default' on the Info tab, 'sm' (the default) in the quick edit dialog.
  size?: 'sm' | 'default'
  // The "Was: …" lines (template fill form, plan task F.5, design T7, T8):
  // the ready text, under Package Unit and under the consume stepper. The
  // caller runs `wasText` and `t('common.templateFill.was', …)`. Left out,
  // or a field left out: no line.
  was?:
    | { packageUnit?: string | undefined; consumeAmount?: string | undefined }
    | undefined
  // The fields where the picked items of a bulk edit differ (design
  // 2026-12-05 bulk edit items, B9). Consumable shows "Mixed" after its
  // label and names it in `aria-describedby`; the two text fields show the
  // placeholder "Mixed" and name it the same way. Left out: nothing is Mixed.
  mixed?:
    | {
        consumable?: boolean | undefined
        packageUnit?: boolean | undefined
        consumeAmount?: boolean | undefined
      }
    | undefined
  // The bulk edit dialog turns Amount per Consume off when the picked items
  // count in different units, or while Consumable changes (design
  // 2026-12-05 bulk edit items, B10, B12). The field and both buttons are
  // disabled; the other two fields stay on.
  consumeAmountDisabled?: boolean | undefined
  // A line under the consume amount that says why it is off. The field
  // names it in `aria-describedby` (design section 11).
  consumeAmountNote?: string | undefined
  // A control the caller puts after a field: the bulk edit dialog's Reset
  // buttons (design B9). Left out: nothing.
  fieldEnd?:
    | {
        consumable?: ReactNode
        packageUnit?: ReactNode
        consumeAmount?: ReactNode
      }
    | undefined
}

export function StockSettingsFields({
  ids,
  consumable,
  onConsumableChange,
  packageUnitNames,
  onPackageUnitNamesChange,
  packageUnitProposals,
  packageUnitProposalPick,
  consumeAmount,
  consumeAmountStep,
  onConsumeAmountStep,
  consumeAmountInputProps,
  consumeAmountUnit,
  consumeAmountError,
  readOnly,
  consumableDisabled = false,
  consumableNote,
  size = 'sm',
  was,
  mixed,
  consumeAmountDisabled = false,
  consumeAmountNote,
  fieldEnd,
}: StockSettingsFieldsProps) {
  const { t } = useTranslation()
  const baseId = useId()
  const hintId = `${baseId}-consumable-hint`
  const consumableNoteId = `${baseId}-consumable-note`
  const consumableMixedId = `${baseId}-consumable-mixed`
  // Destructured, like `was` above, so the name read guard does not count
  // the Mixed flag as a unit read
  const { packageUnit: packageUnitMixed = false } = mixed ?? {}
  const { packageUnit: packageUnitEnd } = fieldEnd ?? {}
  const consumableDescribedBy = [
    hintId,
    consumableNote && consumableNoteId,
    mixed?.consumable && consumableMixedId,
  ]
    .filter(Boolean)
    .join(' ')
  const consumeAmountErrorId = `${baseId}-consume-amount-error`
  const consumeAmountWasId = `${ids.consumeAmount}-was`
  const consumeAmountNoteId = `${baseId}-consume-amount-note`
  // Destructured, so the name read guard (`catalogNameReads.guard.test.ts`)
  // does not count the "Was" text as a unit read
  const { packageUnit: packageUnitWas, consumeAmount: consumeAmountWasText } =
    was ?? {}
  const consumeAmountWas = consumeAmountWasText || undefined
  // The "Was" line first, then the error (design section 9)
  const consumeAmountDescribedBy =
    [
      consumeAmountWas && consumeAmountWasId,
      consumeAmountError && consumeAmountErrorId,
      consumeAmountNote && consumeAmountNoteId,
    ]
      .filter(Boolean)
      .join(' ') || undefined
  const packageUnitSuggestions = useUnitSuggestions({
    value: packageUnitNames,
    onChange: onPackageUnitNamesChange,
    enabled: !readOnly,
    proposals: packageUnitProposals,
    onProposalPick: packageUnitProposalPick,
  })

  return (
    <>
      <div>
        <div className="flex items-center gap-3">
          <Switch
            id={ids.consumable}
            checked={consumable}
            onCheckedChange={onConsumableChange}
            disabled={readOnly || consumableDisabled}
            aria-describedby={consumableDescribedBy}
          />
          <Label htmlFor={ids.consumable} className="cursor-pointer">
            {t('items.form.consumable.label')}
          </Label>
          {mixed?.consumable && (
            <span
              id={consumableMixedId}
              className="text-xs text-foreground-muted"
            >
              {t('pantry.bulkEdit.mixed')}
            </span>
          )}
          {fieldEnd?.consumable}
        </div>
        <p id={hintId} className="text-xs text-foreground-muted">
          {t('items.form.consumable.hint')}
        </p>
        {consumableNote && (
          <p id={consumableNoteId} className="text-xs text-foreground-muted">
            {consumableNote}
          </p>
        )}
      </div>

      <LocalizedNameField
        id={ids.packageUnit}
        label={t('items.form.packageUnit.label')}
        value={packageUnitNames}
        // An item may have no unit: the translated default is shown then
        required={false}
        readOnly={readOnly}
        // The example ("default: pack"), when the other language has no
        // unit to show as the placeholder
        placeholder={t('items.form.packageUnit.placeholder')}
        description={packageUnitWas || undefined}
        mixed={packageUnitMixed}
        {...packageUnitSuggestions}
      />
      {packageUnitEnd}

      <div>
        <Label htmlFor={ids.consumeAmount}>
          {t('items.form.consumeAmount.label')}{' '}
          <UnitInline unit={consumeAmountUnit} />
        </Label>
        <QuantityStepper
          value={consumeAmount}
          onStep={onConsumeAmountStep}
          step={consumeAmountStep}
          // The stepper hands over `value ± step`; the direction tells which
          // press it was, and `stepConsumeAmount` cleans the sum without
          // losing a typed digit.
          round={(n) =>
            stepConsumeAmount(
              consumeAmount,
              n < consumeAmount ? -consumeAmountStep : consumeAmountStep,
              consumeAmountStep,
            )
          }
          min={CONSUME_AMOUNT_MIN}
          // These names must NOT contain "amount per consume": about 30 tests
          // find the field with `getByLabelText(/amount per consume/i)`, and
          // that also matches an aria-label (plan, decision 1b).
          decreaseLabel={t('items.form.consumeAmount.decrease')}
          increaseLabel={t('items.form.consumeAmount.increase')}
          readOnly={readOnly}
          disabled={consumeAmountDisabled}
          size={size}
          mixed={mixed?.consumeAmount ?? false}
          inputProps={{
            id: ids.consumeAmount,
            step: '0.01',
            min: CONSUME_AMOUNT_MIN,
            required: true,
            // The error is shown below the whole stepper, not inside the
            // input's own wrapper: there it would sit between the two
            // buttons and push them off line. So the red border is set
            // here, on top of the stepper's own input classes.
            className: cn(
              size === 'default'
                ? 'h-8 rounded-none text-right'
                : 'h-7 rounded-none text-right',
              consumeAmountError && 'border-importance-destructive-foreground',
            ),
            'aria-invalid': consumeAmountError ? true : undefined,
            'aria-describedby': consumeAmountDescribedBy,
            ...consumeAmountInputProps,
          }}
        />
        {consumeAmountWas && (
          <p
            id={consumeAmountWasId}
            className="text-xs text-foreground-muted mt-1"
          >
            {consumeAmountWas}
          </p>
        )}
        {consumeAmountError && (
          <p
            id={consumeAmountErrorId}
            className="text-sm text-importance-destructive-foreground mt-1"
          >
            {consumeAmountError}
          </p>
        )}
        {consumeAmountNote && (
          <p
            id={consumeAmountNoteId}
            className="text-xs text-foreground-muted mt-1"
          >
            {consumeAmountNote}
          </p>
        )}
        <p className="text-xs text-foreground-muted">
          {t('items.form.consumeAmount.hint')}
        </p>
        {fieldEnd?.consumeAmount}
      </div>
    </>
  )
}
