import { useEffect, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useFormLocked } from '@/components/shared/FormLock'
import { Label } from '@/components/ui/label'
import {
  isSubmitShortcut,
  SUBMIT_KEYSHORTCUTS,
  submitFormLikeEnter,
} from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'
import { normalizeText, TEXT_MAX_LENGTH, textLength } from '@/types'

// The counter becomes a live region from this length on (design 10.7), so a
// screen reader hears it only when the limit is near.
const COUNT_LIVE_FROM = 900

/**
 * The length the server and Dexie check: the CLEANED text (`cleanText`,
 * `@p1i/types`), in code points. So "  milk \r\n" counts 4, and an emoji 1.
 */
export function descriptionLength(text: string): number {
  return textLength(normalizeText(text) ?? '')
}

/** True when the cleaned text is longer than the limit (1000). */
export function descriptionTooLong(text: string): boolean {
  return descriptionLength(text) > TEXT_MAX_LENGTH
}

interface DescriptionFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  /**
   * The text can be read and selected, not changed. A line under it says who
   * can change it (`common.descriptionReadOnly`), unless `readOnlyHint` is
   * `false` (the household card has its own owner-only line).
   */
  readOnly?: boolean | undefined
  readOnlyHint?: boolean
  /** Called with `false` while the text is over the limit, else `true`. */
  onValidityChange?: ((valid: boolean) => void) | undefined
  /**
   * What Ctrl+Enter or ⌘+Enter does. Left out, the field submits the
   * `<form>` around it through that form's submit button, so a disabled
   * Save means the key does nothing. A page whose description is not in its
   * form (the location page) passes its own Save here.
   */
  onSubmitShortcut?: (() => void) | undefined
  className?: string
}

/**
 * The description of a household, location or catalog row (notes design
 * 2026-12-07, D6 and 10.5). A labelled `<textarea>`, a counter
 * (`common.textCount`) and, over 1000 characters, the error
 * `common.textTooLong`. The page keeps the value, saves it with the name and
 * turns its Save off while `descriptionTooLong(value)` is true.
 *
 * The text is shown as written: no `capitalize` (the Name Display Convention
 * is for names only).
 *
 * Ctrl+Enter or ⌘+Enter saves, the same as the page's Save; Enter alone is a
 * new line (design guide, *Patterns › Forms*, *Enter submits the form*).
 */
export function DescriptionField({
  id,
  value,
  onChange,
  readOnly = false,
  readOnlyHint = true,
  onValidityChange,
  onSubmitShortcut,
  className,
}: DescriptionFieldProps) {
  const { t } = useTranslation()
  const baseId = useId()
  const countId = `${baseId}-count`
  const errorId = `${baseId}-error`
  const hintId = `${baseId}-hint`
  const length = descriptionLength(value)
  const tooLong = length > TEXT_MAX_LENGTH
  // While the form saves, only the native `readonly` and the dimmed look:
  // NOT the `readOnly` prop, which changes the layout (hint, counter,
  // placeholder). Design guide, *Patterns › Forms*, *While a save runs*
  const locked = useFormLocked()

  useEffect(() => {
    onValidityChange?.(!tooLong)
  }, [tooLong, onValidityChange])

  const describedBy = [
    readOnly && readOnlyHint ? hintId : null,
    tooLong ? errorId : null,
    readOnly ? null : countId,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={cn('space-y-1', className)}>
      <Label htmlFor={id}>{t('common.description')}</Label>
      <textarea
        id={id}
        readOnly={readOnly || locked}
        data-locked={locked || undefined}
        value={value}
        placeholder={readOnly ? undefined : t('common.descriptionPlaceholder')}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        aria-invalid={tooLong ? true : undefined}
        aria-describedby={describedBy || undefined}
        aria-keyshortcuts={readOnly ? undefined : SUBMIT_KEYSHORTCUTS}
        onKeyDown={(e) => {
          // `isSubmitShortcut` is false while an IME composes
          if (readOnly || locked || !isSubmitShortcut(e)) return
          e.preventDefault()
          if (onSubmitShortcut) onSubmitShortcut()
          else submitFormLikeEnter(e.currentTarget.form)
        }}
        className={cn(
          `flex min-h-16 w-full px-2 py-1
          placeholder:text-accessory-emphasized
          disabled:cursor-not-allowed disabled:opacity-disabled md:text-sm
          border border-accessory bg-background-surface
          rounded-sm`,
          tooLong && 'border-importance-destructive-foreground',
          'data-[locked]:bg-background-base data-[locked]:border-accessory-muted',
        )}
      />
      {readOnly && readOnlyHint && (
        <p id={hintId} className="text-xs text-foreground-muted">
          {t('common.descriptionReadOnly')}
        </p>
      )}
      {!readOnly && (
        <div className="flex items-start gap-2">
          {tooLong && (
            <p
              id={errorId}
              className="flex-1 text-sm text-importance-destructive-foreground"
            >
              {t('common.textTooLong')}
            </p>
          )}
          <p
            id={countId}
            className={cn(
              'ml-auto shrink-0 text-xs tabular-nums',
              tooLong
                ? 'text-importance-destructive-foreground'
                : 'text-foreground-muted',
            )}
            aria-live={length >= COUNT_LIVE_FROM ? 'polite' : undefined}
          >
            {t('common.textCount', { count: length })}
          </p>
        </div>
      )}
    </div>
  )
}
