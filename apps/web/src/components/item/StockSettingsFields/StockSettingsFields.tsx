import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { UnitInline } from '@/components/shared/UnitInline'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

// The three stock settings an item shares across every location: Consumable,
// Package Unit and Amount per Consume. Used by `ItemForm`'s Info section, and
// (plan task Q.6) by the quick edit dialog.
//
// It holds no state. The caller owns the values, the number parsing of the
// consume amount (`consumeAmountInputProps`), and what turning Consumable off
// does to the other fields.
export interface StockSettingsFieldsProps {
  // The element ids. `ItemForm` passes `consumable`, `packageUnit` and
  // `consumeAmount`: E2E reads `#packageUnit` and `#consumeAmount`.
  ids: { consumable: string; packageUnit: string; consumeAmount: string }
  consumable: boolean
  onConsumableChange: (checked: boolean) => void
  // Turns only the Consumable switch off, for a reason the caller gives in
  // `consumableNote`. The note shows only while the switch is blocked.
  consumableDisabled?: boolean | undefined
  consumableNote?: string | undefined
  packageUnit: string
  onPackageUnitChange: (value: string) => void
  consumeAmountInputProps: {
    value: string
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
    onBlur: () => void
  }
  // The unit shown after the "Amount per Consume" label.
  consumeAmountUnit: string | undefined
  consumeAmountError: string | undefined
  // The switch is disabled and both text fields are `readOnly` (not disabled,
  // so the text can still be selected).
  readOnly: boolean
}

export function StockSettingsFields({
  ids,
  consumable,
  onConsumableChange,
  consumableDisabled = false,
  consumableNote,
  packageUnit,
  onPackageUnitChange,
  consumeAmountInputProps,
  consumeAmountUnit,
  consumeAmountError,
  readOnly,
}: StockSettingsFieldsProps) {
  const { t } = useTranslation()
  const baseId = useId()
  const hintId = `${baseId}-consumable-hint`
  const noteId = `${baseId}-consumable-note`
  const showNote = consumableDisabled && !!consumableNote

  return (
    <>
      <div>
        <div className="flex items-center gap-3">
          <Switch
            id={ids.consumable}
            checked={consumable}
            onCheckedChange={onConsumableChange}
            disabled={readOnly || consumableDisabled}
            aria-describedby={showNote ? `${hintId} ${noteId}` : hintId}
          />
          <Label htmlFor={ids.consumable} className="cursor-pointer">
            {t('items.form.consumable.label')}
          </Label>
        </div>
        <p id={hintId} className="text-xs text-foreground-muted">
          {t('items.form.consumable.hint')}
        </p>
        {showNote && (
          <p id={noteId} className="text-xs text-foreground-muted">
            {consumableNote}
          </p>
        )}
      </div>

      <div>
        <Label htmlFor={ids.packageUnit}>
          {t('items.form.packageUnit.label')}
        </Label>
        <Input
          id={ids.packageUnit}
          readOnly={readOnly}
          value={packageUnit}
          placeholder={t('items.form.packageUnit.placeholder')}
          onChange={(e) => onPackageUnitChange(e.target.value)}
        />
      </div>

      <div>
        <Label htmlFor={ids.consumeAmount}>
          {t('items.form.consumeAmount.label')}{' '}
          <UnitInline unit={consumeAmountUnit} />
        </Label>
        <Input
          id={ids.consumeAmount}
          readOnly={readOnly}
          type="number"
          step="0.01"
          min={0.01}
          required
          error={consumeAmountError}
          {...consumeAmountInputProps}
        />
        <p className="text-xs text-foreground-muted">
          {t('items.form.consumeAmount.hint')}
        </p>
      </div>
    </>
  )
}
