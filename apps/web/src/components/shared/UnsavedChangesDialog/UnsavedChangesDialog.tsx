import { type ReactNode, useRef } from 'react'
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
import { Button } from '@/components/ui/button'
import type { SaveControl } from '@/hooks/useSaveControl'

interface UnsavedChangesDialogProps {
  open: boolean
  /** Cancel, Escape or a click outside: close and stay, edits kept. */
  onCancel: () => void
  /**
   * Go where the user was going. Discard calls it at once; Save calls it only
   * after `saveControl.save()` answered `true`.
   */
  onLeave: () => void
  /**
   * The form's save, from the page's layout hook. `null` (no form has
   * registered one) shows no Save button, only Cancel and Discard.
   */
  saveControl: SaveControl | null
  /** The heading. Default "Unsaved changes" (`common.unsavedTitle`). */
  title?: string
  /**
   * The text under the heading. Default `common.unsavedDescription`, which
   * offers Save. A caller with no Save (`saveControl` null) can pass a text
   * that does not mention it, for example the unsaved note dialog
   * (`NoteDraftGuard`).
   */
  description?: ReactNode
}

/**
 * "You have unsaved changes", with Cancel · Discard · Save (design
 * `docs/global/ui-polish/2026-11-25-unsaved-dialog-save-design.md`).
 *
 * - Cancel (`neutral-outline`) closes and stays.
 * - Discard (`destructive-outline`) leaves without saving.
 * - Save (`primary`) runs the form's own save and leaves only when it worked.
 *   It is disabled while the form cannot be saved (a field error, a save
 *   running). While the save runs it shows a spinner, every button is
 *   disabled (the shared form lock) and the dialog cannot be closed, so a Discard cannot race the
 *   save. A failed save leaves the dialog open; the page has already shown
 *   its error toast.
 *
 * Used by the item page (tabs, Back, Stock location pager), the tag,
 * vendor, recipe and shelf detail pages, and `NoteDraftGuard` (an unsaved
 * note on a Notes tab or in the notes panel; no Save there).
 */
export function UnsavedChangesDialog({
  open,
  onCancel,
  onLeave,
  saveControl,
  title,
  description,
}: UnsavedChangesDialogProps) {
  const { t } = useTranslation()
  // The shared form lock (design guide, *Patterns › Forms*, *While a save
  // runs*): Cancel, Discard and Save are disabled, and Escape, a click
  // outside do nothing, from the press of Save until the save settles
  const lock = useFormLock()
  // The latest `onLeave`, read after the save resolves: the render that
  // started the save may be several renders old by then.
  const onLeaveRef = useRef(onLeave)
  onLeaveRef.current = onLeave

  const handleSave = () => {
    if (!saveControl) return
    // The work after a good save is inside `run`: a second press is refused
    // and must not leave twice
    void lock.run(async () => {
      let saved = false
      try {
        saved = await saveControl.save()
      } catch {
        // `save` must not reject; if it does, treat it as a failed save.
        saved = false
      }
      if (saved) onLeaveRef.current()
    })
  }

  return (
    <FormLockProvider lock={lock}>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          // While the save runs, Escape is stopped by the dialog itself (the
          // form lock), so no `locked` check is needed here
          if (!next) onCancel()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {title ?? t('common.unsavedTitle')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>
            {description ?? t('common.unsavedDescription')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <div className="flex gap-2">
              <AlertDialogAction
                variant="destructive-outline"
                onClick={onLeave}
              >
                {t('common.discard')}
              </AlertDialogAction>
              {saveControl && (
                // A plain button, not `AlertDialogAction`: an action closes the
                // dialog on click, and a failed save must keep it open.
                <Button
                  type="button"
                  variant="primary"
                  disabled={!saveControl.canSave || lock.locked}
                  isLoading={lock.locked}
                  onClick={handleSave}
                >
                  {t('common.save')}
                </Button>
              )}
            </div>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FormLockProvider>
  )
}
