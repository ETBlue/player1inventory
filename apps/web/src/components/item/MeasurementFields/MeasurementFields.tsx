import { useTranslation } from 'react-i18next'
import { useUnitSuggestions } from '@/components/item/UnitSuggestions'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { UnitInline } from '@/components/shared/UnitInline'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useUnitName } from '@/hooks/useDisplayName'
import type { LocalizedNames } from '@/types'

// The measurement settings of an item: the "Track in measurement" switch,
// Measurement Unit and Amount per Package (template fill form, plan task
// F.2). Moved out of `ItemForm`, which shows them under its "Advanced Stock
// Settings" heading; Add Item will show them too (task F.9). Expiration
// stays in `ItemForm`.
//
// It holds no state, like `StockSettingsFields`. The caller owns the values
// and what a change of the tracked unit does: `ItemForm` passes
// `handleTargetUnitChange`, which converts the amounts held in the old unit.
export interface MeasurementFieldsProps {
  // The element ids. `ItemForm` passes `targetUnit`, `measurementUnit` and
  // `amountPerPackage`: E2E reads `#measurementUnit` and `#amountPerPackage`.
  ids: { targetUnit: string; measurementUnit: string; amountPerPackage: string }
  targetUnit: 'package' | 'measurement'
  onTargetUnitChange: (checked: boolean) => void
  // The measurement unit as a map of names. The field is a
  // `LocalizedNameField` with unit suggestions; a pick sets the whole map.
  measurementUnitNames: LocalizedNames
  onMeasurementUnitNamesChange: (next: LocalizedNames) => void
  // The text of the amount input. `ItemForm` keeps a string or a number.
  amountPerPackage: string | number
  onAmountPerPackageChange: (value: string) => void
  // The errors show only while the item is tracked in a measurement unit
  measurementUnitError: string | undefined
  amountPerPackageError: string | undefined
  // The switch is disabled, both fields are `readOnly`, and the unit field
  // offers no suggestions.
  readOnly: boolean
}

export function MeasurementFields({
  ids,
  targetUnit,
  onTargetUnitChange,
  measurementUnitNames,
  onMeasurementUnitNamesChange,
  amountPerPackage,
  onAmountPerPackageChange,
  measurementUnitError,
  amountPerPackageError,
  readOnly,
}: MeasurementFieldsProps) {
  const { t } = useTranslation()
  const { unit: unitName } = useUnitName()
  const measured = targetUnit === 'measurement'
  // The unit as shown (the app language, else the other one). `''` when
  // the item has no measurement unit.
  const measurementUnit = unitName(measurementUnitNames)
  const measurementUnitSuggestions = useUnitSuggestions({
    value: measurementUnitNames,
    onChange: onMeasurementUnitNamesChange,
    enabled: !readOnly && measured,
  })

  return (
    <>
      <div>
        <div className="flex items-center gap-3">
          <Switch
            id={ids.targetUnit}
            checked={measured}
            onCheckedChange={onTargetUnitChange}
            disabled={readOnly}
          />
          <Label htmlFor={ids.targetUnit} className="cursor-pointer">
            {t('items.form.trackInMeasurement.label')}{' '}
            <UnitInline unit={measurementUnit || undefined} placeholder="?" />
          </Label>
        </div>
        <p className="text-xs text-foreground-muted">
          {t('items.form.trackInMeasurement.hint')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          {/* The whole measurement unit map, with the other language in a
              fold and unit suggestions (catalog names, plan task F.3). Its
              own error: required only while the item is tracked in a
              measurement unit. */}
          <LocalizedNameField
            id={ids.measurementUnit}
            label={t('items.form.measurementUnit.label')}
            value={measurementUnitNames}
            required={false}
            readOnly={readOnly}
            disabled={!measured}
            error={measured ? measurementUnitError : undefined}
            {...measurementUnitSuggestions}
          />
          <p className="text-xs text-foreground-muted">
            {t('items.form.measurementUnit.hint')}
          </p>
        </div>

        <div>
          <Label htmlFor={ids.amountPerPackage}>
            {t('items.form.amountPerPackage.label')}
            {measurementUnit && (
              <span className="text-xs font-normal"> ({measurementUnit})</span>
            )}
          </Label>
          <Input
            id={ids.amountPerPackage}
            readOnly={readOnly}
            type="number"
            step="1"
            min={1}
            value={amountPerPackage}
            onChange={(e) => onAmountPerPackageChange(e.target.value)}
            disabled={!measured}
            error={measured ? amountPerPackageError : undefined}
          />
          <p className="text-xs text-foreground-muted">
            {t('items.form.amountPerPackage.hint', {
              unit: measurementUnit || '?',
            })}
          </p>
        </div>
      </div>
    </>
  )
}
