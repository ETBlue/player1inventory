import { Calendar, Clock, InfinityIcon } from 'lucide-react'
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
}: ExpirationFieldsProps) {
  const { t } = useTranslation()

  return (
    <>
      <div>
        <Label htmlFor={ids.expirationMode}>
          {t('items.form.expirationMode.label')}
        </Label>
        <Select
          value={expirationMode}
          onValueChange={(value: ExpirationMode) =>
            onExpirationModeChange(value)
          }
          disabled={readOnly}
        >
          <SelectTrigger id={ids.expirationMode}>
            <SelectValue />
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
        {expirationMode === 'date' && (
          <p className="text-xs text-foreground-muted">
            {t('items.form.expirationMode.dateHint')}
          </p>
        )}
      </div>

      {expirationMode !== 'disabled' && (
        <div className="grid grid-cols-2 gap-4">
          {expirationMode === 'days from purchase' && (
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
              />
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
            />
            <p className="text-xs text-foreground-muted">
              {t('items.form.expirationThreshold.hint')}
            </p>
          </div>
        </div>
      )}
    </>
  )
}
