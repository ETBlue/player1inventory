import { Loader2, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { ButtonProps } from '@/components/ui/button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { showSaveError } from '@/lib/saveError'

export interface DeleteButtonProps {
  /**
   * Return the delete's promise (`await mutateAsync(…)`), not a `mutate` call.
   * When it rejects, this button shows `common.deleteFailed` (none offline:
   * `offlineWriteLink` already showed one), so the caller must not show its
   * own message and rethrow. A `mutate` call returns before the delete ends,
   * so a failure would never reach this button. See
   * docs/global/bugs/2026-11-19-bug-screens-ignore-save-errors.md.
   */
  onDelete: () => void | Promise<void>
  trigger: ReactNode
  buttonVariant?: ButtonProps['variant']
  buttonSize?: ButtonProps['size']
  buttonClassName?: string
  buttonAriaLabel?: string
  dialogTitle?: string
  dialogDescription?: ReactNode
  /**
   * More of the confirm, under the description and before the buttons: a
   * block that is not a sentence (a list, a choice). The description is a
   * `<p>`, so a list or a button group cannot go in it. Sub-locations plan
   * PR W1b: the location delete's choice for its sub-locations.
   */
  dialogBody?: ReactNode
  /** Called when the trigger opens the confirm (to reset a choice in `dialogBody`). */
  onOpen?: () => void
  confirmLabel?: string
  /**
   * The icon before the confirm button's word (design guide, *Button ›
   * Delete or close*, rule 4: a button that destroys saved data shows its
   * icon next to its word). `Trash2` by default. Pass the trigger's more
   * specific icon (rule 3), for example `<UserMinus />` or `<LogOut />`.
   * The Cancel button stays text only.
   */
  confirmIcon?: ReactNode
  /**
   * The typed-name confirm (households H6, task J.7, for the purges). When
   * set, the dialog has a text field, and the confirm works only when the
   * field equals this name EXACTLY: the same case and the same spaces as
   * stored, with no trim. Enter in the field confirms only then. In this
   * mode the dialog also stays OPEN while the delete runs, and when it
   * fails it shows `common.deleteFailed` inside the dialog (an `alert`,
   * offline too) instead of a toast, so the person can try again without
   * typing the name again. It closes when the delete resolves.
   */
  confirmName?: string
  /** The label of the text field. Needed with `confirmName`. */
  confirmNameLabel?: string
  /** Turns the trigger off, for example while another purge runs. */
  disabled?: boolean
}

export function DeleteButton({
  onDelete,
  trigger,
  buttonVariant = 'destructive-ghost',
  buttonSize,
  buttonClassName,
  buttonAriaLabel,
  dialogTitle,
  dialogDescription,
  dialogBody,
  onOpen,
  confirmLabel,
  confirmIcon = <Trash2 />,
  confirmName,
  confirmNameLabel,
  disabled,
}: DeleteButtonProps) {
  const { t } = useTranslation()
  const fieldId = useId()
  const [open, setOpen] = useState(false)
  // The plain confirm: the dialog closes on the press, the trigger page
  // shows the rest
  const [isDeleting, setIsDeleting] = useState(false)
  // The typed-name confirm stays open while the delete runs, so it is a
  // form with a lock: the name is read only, Cancel and Escape do nothing
  // (design guide, *Patterns › Forms*, *While a save runs*)
  const lock = useFormLock()
  const [typed, setTyped] = useState('')
  const [failed, setFailed] = useState(false)
  const typedMode = confirmName !== undefined
  // Exact, on purpose: no trim and no case folding (task J.7).
  const nameMatches = !typedMode || typed === confirmName

  const changeOpen = (next: boolean) => {
    // A running typed-name delete keeps the dialog open (Escape included).
    if (!next && typedMode && lock.locked) return
    setOpen(next)
    if (!next) {
      setTyped('')
      setFailed(false)
    }
  }

  // The typed-name confirm. A second press while one runs is refused by the
  // lock. The body catches a refusal itself, so `run` never rejects.
  const handleTypedConfirm = () => {
    if (!nameMatches) return
    void lock.run(async () => {
      setFailed(false)
      try {
        await onDelete()
        setOpen(false)
        setTyped('')
      } catch {
        // Shown in the dialog. The dialog stays open with the name typed.
        setFailed(true)
      }
    })
  }
  const deleting = isDeleting || lock.locked

  const handleConfirm = async () => {
    setIsDeleting(true)
    try {
      await onDelete()
      setOpen(false)
    } catch (err) {
      // Shown, not left unhandled. Before, nothing on screen said the delete
      // did not happen. The page stays as it was, so the user can try again.
      showSaveError(err, t('common.deleteFailed'))
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={buttonVariant}
        size={buttonSize}
        className={buttonClassName}
        aria-label={buttonAriaLabel}
        disabled={disabled}
        onClick={() => {
          onOpen?.()
          setOpen(true)
        }}
      >
        {trigger}
      </Button>

      <FormLockProvider lock={lock}>
        <AlertDialog open={open} onOpenChange={changeOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {dialogTitle ?? t('common.deleteConfirmTitle')}
              </AlertDialogTitle>
            </AlertDialogHeader>
            <AlertDialogDescription>
              {dialogDescription ?? t('common.deleteConfirmDescription')}
            </AlertDialogDescription>
            {dialogBody}
            {typedMode && (
              <div className="space-y-1">
                {/* The name as stored: no `capitalize` (Name Display Convention).
                  `whitespace-pre-wrap` shows every space of the name, because
                  the match is exact: HTML would show "a  b " as "a b". */}
                <label
                  htmlFor={fieldId}
                  className="block whitespace-pre-wrap text-sm"
                >
                  {confirmNameLabel}
                </label>
                <Input
                  id={fieldId}
                  value={typed}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    // The Enter that ends an IME composition is the IME's
                    // (Safari: keyCode 229). The field can already hold the
                    // whole name then, so without this it would purge
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return
                    e.preventDefault()
                    handleTypedConfirm()
                  }}
                />
                {failed && (
                  <p
                    role="alert"
                    className="text-sm text-importance-destructive-foreground"
                  >
                    {t('common.deleteFailed')}
                  </p>
                )}
              </div>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>
                {t('common.cancel')}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={(e) => {
                  if (!typedMode) {
                    handleConfirm()
                    return
                  }
                  // Radix closes the dialog on click; this mode keeps it open
                  // until the delete resolves.
                  e.preventDefault()
                  handleTypedConfirm()
                }}
                disabled={deleting || !nameMatches}
              >
                {deleting ? (
                  <Loader2 className="animate-spin [transform-box:fill-box]" />
                ) : (
                  confirmIcon
                )}
                {deleting
                  ? t('common.deleting')
                  : (confirmLabel ?? t('common.delete'))}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </FormLockProvider>
    </>
  )
}
