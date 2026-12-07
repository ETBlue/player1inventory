import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface LocationNameFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  /** Enter in the field. The page saves, the same as its top bar Save. */
  onSubmit: () => void
  /** Shown under the field, and named by the field's `aria-describedby`. */
  error?: string | undefined
}

/**
 * The name of a location, on the location page (owner request 2026-12-07:
 * the name moved here from the rename dialog of the Locations list). Only the
 * field: the page owns the value, the checks and the Save in its top bar
 * (design guide, *Patterns › Forms*, *Save in the top bar*).
 *
 * The field is the only input of its `<form>`, so Enter submits it. The
 * name shows as stored: no `capitalize` (Name Display Convention).
 */
export function LocationNameField({
  id,
  value,
  onChange,
  onSubmit,
  error,
}: LocationNameFieldProps) {
  const { t } = useTranslation()
  const errorId = `${id}-error`
  return (
    <form
      className="space-y-1 px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <Label htmlFor={id}>{t('common.nameLabel')}</Label>
      <Input
        id={id}
        value={value}
        placeholder={t('settings.locations.namePlaceholder')}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        autoComplete="off"
      />
      {error && (
        <p
          id={errorId}
          className="text-sm text-importance-destructive-foreground"
        >
          {error}
        </p>
      )}
    </form>
  )
}
