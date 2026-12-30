import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  isValidNotCheckedDays,
  NOT_CHECKED_DAYS_MAX,
  NOT_CHECKED_DAYS_MIN,
} from '@/types'

/**
 * The three switches as a form draft. `notCheckedDays` is the typed text, so
 * the field can hold a value that is not valid yet.
 */
export interface LocationWarningDraft {
  warnExpiring: boolean
  warnNotChecked: boolean
  notCheckedDays: string
  warnLowStock: boolean
}

/** Is the typed "Not checked" days a whole number from 1 to 365? */
export function notCheckedDaysValid(text: string): boolean {
  const trimmed = text.trim()
  return /^\d+$/.test(trimmed) && isValidNotCheckedDays(Number(trimmed))
}

export interface LocationWarningSettingsProps {
  /** Used for the ids of the fields. */
  id: string
  /** Named in the texts (never "this location"). */
  locationName: string
  value: LocationWarningDraft
  onChange: (next: LocationWarningDraft) => void
  /** Not an organizer: the switches show, turned off, with a note. */
  readOnly?: boolean
  /** A save runs. */
  disabled?: boolean
}

/**
 * "Warnings" on the location page (sub-locations plan PR W3, task W3.3;
 * design 4.7, Q35, Q64, Q65): three switches that turn on the warning icon of
 * the location (`LocationWarningMark`), and the days after which an item
 * counts as "not checked" (default 180, 1 to 365; shown only while that
 * switch is on). Off by default (N9).
 *
 * An organizer of the location (in cloud: of its top location) changes
 * them; they are part of the page's draft and are saved by the top bar Save.
 * Anyone else sees them turned off, with a note (design guide *Patterns ›
 * Permissions*: read only, never hidden).
 */
export function LocationWarningSettings({
  id,
  locationName,
  value,
  onChange,
  readOnly = false,
  disabled = false,
}: LocationWarningSettingsProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const noteId = useId()
  const daysErrorId = useId()
  const off = readOnly || disabled
  const daysError =
    value.warnNotChecked && !notCheckedDaysValid(value.notCheckedDays)
  const describedBy = readOnly ? { 'aria-describedby': noteId } : {}

  const row = (
    key: 'warnExpiring' | 'warnNotChecked' | 'warnLowStock',
    label: string,
  ) => (
    <div className="flex items-center gap-3">
      <Switch
        id={`${id}-${key}`}
        checked={value[key]}
        onCheckedChange={(checked) =>
          onChange({ ...value, [key]: checked === true })
        }
        disabled={off}
        {...describedBy}
      />
      <Label htmlFor={`${id}-${key}`} className="cursor-pointer">
        {label}
      </Label>
    </div>
  )

  return (
    <section aria-labelledby={headingId} className="space-y-3 px-4 pb-4">
      <div>
        <h2 id={headingId} className="text-sm font-medium">
          {t('settings.locations.warnings.heading')}
        </h2>
        <p className="text-sm text-foreground-muted">
          {t('settings.locations.warnings.hint', { name: locationName })}
        </p>
      </div>
      {row('warnExpiring', t('settings.locations.warnings.expiring'))}
      {row('warnNotChecked', t('settings.locations.warnings.notChecked'))}
      {value.warnNotChecked && (
        <div className="space-y-1 pl-12">
          <div className="flex items-center gap-2">
            <Label htmlFor={`${id}-days`}>
              {t('settings.locations.warnings.days')}
            </Label>
            <Input
              id={`${id}-days`}
              className="w-20"
              inputMode="numeric"
              value={value.notCheckedDays}
              onChange={(event) =>
                onChange({ ...value, notCheckedDays: event.target.value })
              }
              disabled={off}
              aria-invalid={daysError}
              {...(daysError ? { 'aria-describedby': daysErrorId } : {})}
            />
          </div>
          {daysError && (
            <p
              id={daysErrorId}
              role="alert"
              className="text-sm text-importance-destructive-foreground"
            >
              {t('settings.locations.warnings.daysError', {
                min: NOT_CHECKED_DAYS_MIN,
                max: NOT_CHECKED_DAYS_MAX,
              })}
            </p>
          )}
        </div>
      )}
      {row('warnLowStock', t('settings.locations.warnings.low'))}
      {readOnly && (
        <ReadOnlyNote
          id={noteId}
          className="px-0"
          text={t('settings.locations.warnings.readOnly', {
            name: locationName,
          })}
        />
      )}
    </section>
  )
}
