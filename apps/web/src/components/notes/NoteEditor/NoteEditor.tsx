import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
import {
  isComposingKey,
  isSubmitShortcut,
  SUBMIT_KEYSHORTCUTS,
} from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'
import { TEXT_MAX_LENGTH, textLength } from '@/types'

/** The counter speaks from this many characters on (notes design 10.7). */
export const NOTE_COUNT_LIVE_FROM = 900

export interface NoteEditorProps {
  /** The visible label of the text field ("Edit note", "Add a note"). */
  label: string
  initialText: string
  /**
   * Save the text. Resolve when it was saved; the card closes the editor.
   * The editor keeps its text whatever happens, so a refused save (another
   * person changed the note, design L9) does not lose the draft.
   */
  onSave: (text: string) => Promise<void>
  onCancel: () => void
  /** A message under the field (the note changed, too long, …). */
  error?: ReactNode
  /**
   * Called when the draft starts or stops being different from
   * `initialText` (the saved note, or `''` for none), and with `false` when
   * the editor closes. The Notes tab and the notes panel use it to ask
   * before a draft is lost (`NoteDraftGuard`, gap G4).
   */
  onDirtyChange?: (dirty: boolean) => void
}

/**
 * The text field of one note (notes design 10.2): a `<textarea>` named by a
 * screen-reader-only label (no visible label, no placeholder)
 * with `maxLength` 1000, a counter, Cancel and Save. Escape is Cancel.
 * Ctrl+Enter or ⌘+Enter is Save; Enter alone is a new line (design guide,
 * *Patterns › Forms*, *Enter submits the form*).
 *
 * While a save waits the editor is locked (design guide, *Patterns › Forms*,
 * *While a save runs*): the text is read only, Cancel is off, and Escape does
 * nothing (*Patterns › Notes*).
 *
 * Buttons follow the dialog button rule: Cancel (the way out) on the left
 * with `neutral-outline`, Save on the right, filled, never full width.
 */
export function NoteEditor({
  label,
  initialText,
  onSave,
  onCancel,
  error,
  onDirtyChange,
}: NoteEditorProps) {
  const { t } = useTranslation()
  const fieldId = useId()
  const countId = `${fieldId}-count`
  const errorId = `${fieldId}-error`
  const [draft, setDraft] = useState(initialText)
  const lock = useFormLock()
  const count = textLength(draft)
  // Compared with the CURRENT `initialText`: after a refused save the card
  // passes the newer saved note, and the draft is compared with that.
  const dirty = draft !== initialText
  const onDirtyChangeRef = useRef(onDirtyChange)
  onDirtyChangeRef.current = onDirtyChange

  useEffect(() => {
    onDirtyChangeRef.current?.(dirty)
  }, [dirty])

  // The editor closes (Cancel, a save, the panel closes): nothing to lose
  useEffect(() => () => onDirtyChangeRef.current?.(false), [])

  // The card closes the editor inside `onSave`, so all work after a good
  // save runs inside the lock. A second press while it runs does nothing
  const save = () => lock.run(() => onSave(draft))

  return (
    <FormLockProvider lock={lock}>
      <div className="space-y-2">
        {/* The label names the field for a screen reader only: the field and
          Save show what to do (follow-ups after #570) */}
        <label htmlFor={fieldId} className="sr-only">
          {label}
        </label>
        <textarea
          id={fieldId}
          // biome-ignore lint/a11y/noAutofocus: the person pressed Edit or Add; the field is what they asked for
          autoFocus
          value={draft}
          readOnly={lock.locked}
          data-locked={lock.locked || undefined}
          maxLength={TEXT_MAX_LENGTH}
          rows={4}
          aria-describedby={error ? `${countId} ${errorId}` : countId}
          aria-invalid={error ? true : undefined}
          aria-keyshortcuts={SUBMIT_KEYSHORTCUTS}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl+Enter or ⌘+Enter is Save. `isSubmitShortcut` is false
            // while an IME composes, so that Enter stays the IME's
            if (isSubmitShortcut(e)) {
              e.preventDefault()
              void save()
              return
            }
            // An Escape while an IME composes only cancels the composition.
            // It is not Cancel, and it must not reach the panel, which would
            // close and drop the draft (Safari: keyCode 229)
            if (e.key === 'Escape' && isComposingKey(e)) {
              e.stopPropagation()
              return
            }
            if (e.key === 'Escape') {
              // Escape is Cancel here, and must not also close a dialog or the
              // panel around the editor. While a save waits it does nothing:
              // the panel must not close and drop the note either
              e.preventDefault()
              e.stopPropagation()
              if (!lock.locked) onCancel()
            }
          }}
          className={cn(
            `flex min-h-16 w-full px-2 py-1 text-base md:text-sm
          border border-accessory bg-background-surface rounded-sm`,
            'data-[locked]:bg-background-base data-[locked]:border-accessory-muted',
          )}
        />
        <p
          id={countId}
          className="text-xs text-foreground-muted text-right"
          // Only near the limit, so a screen reader is not told every key
          aria-live={count >= NOTE_COUNT_LIVE_FROM ? 'polite' : 'off'}
        >
          {t('notes.count', { count })}
        </p>
        {error && (
          <p
            id={errorId}
            role="alert"
            className="text-sm text-importance-destructive-foreground"
          >
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="neutral-outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={save} isLoading={lock.locked}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </FormLockProvider>
  )
}
