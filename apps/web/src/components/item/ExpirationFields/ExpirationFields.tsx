import { Calendar, Clock, InfinityIcon } from 'lucide-react'
import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ExpirationMode } from '@/types'

// The expiration settings of an item: the mode, "Expires in" (days from
// purchase only) and "Warning in" (date and days modes). Moved out of
// `ItemForm`'s "Advanced Stock Settings" block (quick edit settings UX,
// design `docs/features/items/2026-12-04-quick-edit-settings-ux-design.md`,
// decision Q7), so the quick edit dialog shows the same fields.
//
// It holds no state, like `MeasurementFields`. The caller owns the values.
// The two number fields are text, as the caller keeps them ('' means none).
export interface ExpirationFieldsProps {
  // The element ids. `ItemForm` passes `expirationMode`, `expirationDueDays`
  // and `expirationThreshold`, the ids E2E reads.
  ids: {
    expirationMode: string
    estimatedDueDays: string
    expirationThreshold: string
  }
  expirationMode: ExpirationMode
  onExpirationModeChange: (mode: ExpirationMode) => void
  estimatedDueDays: string | number
  onEstimatedDueDaysChange: (value: string) => void
  expirationThreshold: string | number
  onExpirationThresholdChange: (value: string) => void
  // The select is disabled and both number fields are `readOnly`.
  readOnly: boolean
  // The fields where the picked items of a bulk edit differ (design
  // 2026-12-05 bulk edit items, B9, B18). A Mixed select shows "Mixed" and
  // no mode; then only "Warning in" is shown, because "Expires in" counts
  // in one mode only. A Mixed number field shows the placeholder "Mixed".
  // Each names a hidden "Mixed" text in `aria-describedby`.
  mixed?:
    | {
        expirationMode?: boolean | undefined
        estimatedDueDays?: boolean | undefined
        expirationThreshold?: boolean | undefined
      }
    | undefined
  // An error under a day field, named by the input (`aria-invalid` and
  // `aria-describedby`). The bulk edit dialog passes them (review L5 of bulk
  // edit tasks B.5 and B.6). Left out: no error.
  errors?:
    | {
        estimatedDueDays?: string | undefined
        expirationThreshold?: string | undefined
      }
    | undefined
  // A control the caller puts after a field: the bulk edit dialog's Reset
  // buttons (design 2026-12-05 bulk edit items, B9). Left out: nothing.
  fieldEnd?:
    | {
        expirationMode?: ReactNode
        estimatedDueDays?: ReactNode
        expirationThreshold?: ReactNode
      }
    | undefined
}

export function ExpirationFields({
  ids,
  expirationMode,
  onExpirationModeChange,
  estimatedDueDays,
  onEstimatedDueDaysChange,
  expirationThreshold,
  onExpirationThresholdChange,
  readOnly,
  mixed,
  fieldEnd,
  errors,
}: ExpirationFieldsProps) {
  const { t } = useTranslation()
  const mixedText = t('pantry.bulkEdit.mixed')
  const baseId = useId()
  const mixedIds = {
    expirationMode: `${baseId}-mode-mixed`,
    estimatedDueDays: `${baseId}-days-mixed`,
    expirationThreshold: `${baseId}-threshold-mixed`,
  }
  const modeMixed = !!mixed?.expirationMode
  // A hidden "Mixed" text, named by the field: a placeholder is not a label
  const mixedNote = (field: keyof typeof mixedIds) =>
    mixed?.[field] ? (
      <span id={mixedIds[field]} className="sr-only">
        {mixedText}
      </span>
    ) : null
  const errorIds = {
    estimatedDueDays: `${baseId}-days-error`,
    expirationThreshold: `${baseId}-threshold-error`,
  }
  // The Mixed note and the error, when there are any
  const describedBy = (field: keyof typeof mixedIds) => {
    const error =
      field === 'expirationMode'
        ? undefined
        : errors?.[field] && errorIds[field]
    const ids = [mixed?.[field] && mixedIds[field], error]
      .filter(Boolean)
      .join(' ')
    return ids ? { 'aria-describedby': ids } : {}
  }
  const invalid = (field: keyof typeof errorIds) =>
    errors?.[field] ? { 'aria-invalid': true as const } : {}
  const errorText = (field: keyof typeof errorIds) =>
    errors?.[field] ? (
      <p id={errorIds[field]} className="text-sm text-status-error-foreground">
        {errors[field]}
      </p>
    ) : null
  const mixedPlaceholder = (field: keyof typeof mixedIds) =>
    mixed?.[field] ? { placeholder: mixedText } : {}

  return (
    <>
      <div>
        <Label htmlFor={ids.expirationMode}>
          {t('items.form.expirationMode.label')}
        </Label>
        <Select
          // '' shows the placeholder, "Mixed"
          value={modeMixed ? '' : expirationMode}
          onValueChange={(value: ExpirationMode) =>
            onExpirationModeChange(value)
          }
          disabled={readOnly}
        >
          <SelectTrigger
            id={ids.expirationMode}
            {...describedBy('expirationMode')}
          >
            <SelectValue {...(modeMixed ? { placeholder: mixedText } : {})} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="disabled">
              <div className="flex items-center gap-2">
                <InfinityIcon className="h-4 w-4" />
                <span>{t('items.form.expirationMode.options.disabled')}</span>
              </div>
            </SelectItem>
            <SelectItem value="date">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                <span>{t('items.form.expirationMode.options.date')}</span>
              </div>
            </SelectItem>
            <SelectItem value="days from purchase">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4" />
                <span>
                  {t('items.form.expirationMode.options.daysFromPurchase')}
                </span>
              </div>
            </SelectItem>
          </SelectContent>
        </Select>
        {mixedNote('expirationMode')}
        {fieldEnd?.expirationMode}
        {!modeMixed && expirationMode === 'date' && (
          <p className="text-xs text-foreground-muted">
            {t('items.form.expirationMode.dateHint')}
          </p>
        )}
      </div>

      {(modeMixed || expirationMode !== 'disabled') && (
        <div className="grid grid-cols-2 gap-4">
          {!modeMixed && expirationMode === 'days from purchase' && (
            <div>
              <Label htmlFor={ids.estimatedDueDays}>
                {t('items.form.estimatedDueDays.label')}{' '}
                <span className="text-xs font-normal">
                  {t('items.form.daysUnit')}
                </span>
              </Label>
              <Input
                id={ids.estimatedDueDays}
                readOnly={readOnly}
                type="number"
                min={1}
                value={estimatedDueDays}
                onChange={(e) => onEstimatedDueDaysChange(e.target.value)}
                {...mixedPlaceholder('estimatedDueDays')}
                {...describedBy('estimatedDueDays')}
                {...invalid('estimatedDueDays')}
              />
              {mixedNote('estimatedDueDays')}
              {errorText('estimatedDueDays')}
              {fieldEnd?.estimatedDueDays}
            </div>
          )}
          <div>
            <Label htmlFor={ids.expirationThreshold}>
              {t('items.form.expirationThreshold.label')}{' '}
              <span className="text-xs font-normal">
                {t('items.form.daysUnit')}
              </span>
            </Label>
            <Input
              id={ids.expirationThreshold}
              readOnly={readOnly}
              type="number"
              min={0}
              value={expirationThreshold}
              onChange={(e) => onExpirationThresholdChange(e.target.value)}
              {...mixedPlaceholder('expirationThreshold')}
              {...describedBy('expirationThreshold')}
              {...invalid('expirationThreshold')}
            />
            {mixedNote('expirationThreshold')}
            {errorText('expirationThreshold')}
            {fieldEnd?.expirationThreshold}
            <p className="text-xs text-foreground-muted">
              {t('items.form.expirationThreshold.hint')}
            </p>
          </div>
        </div>
      )}
    </>
  )
}
