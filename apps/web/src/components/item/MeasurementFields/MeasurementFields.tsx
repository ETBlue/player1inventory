import { useTranslation } from 'react-i18next'
import { useUnitSuggestions } from '@/components/item/UnitSuggestions'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { UnitInline } from '@/components/shared/UnitInline'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useUnitName } from '@/hooks/useDisplayName'
import type { NameFieldProposals, NameProposal } from '@/lib/nameProposals'
import type { LocalizedNames, NameLanguage } from '@/types'

// The measurement settings of an item: the "Track in measurement" switch,
// Measurement Unit and Amount per Package (template fill form, plan task
// F.2). Moved out of `ItemForm`, which shows them under its "Advanced Stock
// Settings" heading; Add Item shows them too (task F.9), and so does the
// quick edit dialog. Expiration is `ExpirationFields`.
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
  // The AI and template proposals of the item's empty measurement unit
  // languages (catalog templates plan PR M2c). Only the item Info tab
  // passes them.
  measurementUnitProposals?: NameFieldProposals | undefined
  // A proposal was picked in the measurement unit field (plan PR M2c)
  measurementUnitProposalPick?:
    | ((lang: NameLanguage, proposal: NameProposal) => void)
    | undefined
  // The text of the amount input. `ItemForm` keeps a string or a number.
  amountPerPackage: string | number
  onAmountPerPackageChange: (value: string) => void
  // The errors show only while the item is tracked in a measurement unit
  measurementUnitError: string | undefined
  amountPerPackageError: string | undefined
  // The switch is disabled, both fields are `readOnly`, and the unit field
  // offers no suggestions.
  readOnly: boolean
  // The "Was: …" lines (template fill form, plan task F.5, design T7, T8):
  // the ready text, under Measurement Unit and under Amount per Package.
  // The caller runs `wasText` and `t('common.templateFill.was', …)`. No line
  // under the switch: the consume amount's line already names the old unit.
  was?:
    | {
        measurementUnit?: string | undefined
        amountPerPackage?: string | undefined
      }
    | undefined
}

export function MeasurementFields({
  ids,
  targetUnit,
  onTargetUnitChange,
  measurementUnitNames,
  onMeasurementUnitNamesChange,
  measurementUnitProposals,
  measurementUnitProposalPick,
  amountPerPackage,
  onAmountPerPackageChange,
  measurementUnitError,
  amountPerPackageError,
  readOnly,
  was,
}: MeasurementFieldsProps) {
  const { t } = useTranslation()
  const { unit: unitName } = useUnitName()
  const measured = targetUnit === 'measurement'
  // The unit as shown (the app language, else the other one). `''` when
  // the item has no measurement unit.
  const measurementUnit = unitName(measurementUnitNames)
  // Destructured, so the name read guard (`catalogNameReads.guard.test.ts`)
  // does not count the "Was" text as a unit read
  const { measurementUnit: measurementUnitWas, amountPerPackage: amountWas } =
    was ?? {}
  const amountPerPackageWas = amountWas || undefined
  const amountPerPackageWasId = `${ids.amountPerPackage}-was`
  const measurementUnitSuggestions = useUnitSuggestions({
    value: measurementUnitNames,
    onChange: onMeasurementUnitNamesChange,
    enabled: !readOnly && measured,
    proposals: measurementUnitProposals,
    onProposalPick: measurementUnitProposalPick,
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
            description={measurementUnitWas || undefined}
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
            aria-describedby={
              amountPerPackageWas ? amountPerPackageWasId : undefined
            }
          />
          {amountPerPackageWas && (
            <p
              id={amountPerPackageWasId}
              className="text-xs text-foreground-muted"
            >
              {amountPerPackageWas}
            </p>
          )}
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
