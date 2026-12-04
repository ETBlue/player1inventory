import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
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

interface ClearRecipeFiltersDialogProps {
  open: boolean
  /** How many recipe filters the shelf has now. */
  recipeCount: number
  /**
   * Cancel or Escape: the caller closes the dialog and changes nothing.
   * Radix also calls it after "Remove and continue" (the action closes the
   * dialog), so it must only close, never undo.
   */
  onCancel: () => void
  /** "Remove and continue": the caller saves the rule with no recipes. */
  onConfirm: () => void
  /**
   * Where focus goes when the question closes. Radix puts it back on the
   * element that had it when the question opened. When that was a menu
   * item, it is gone, and focus lands on the dialog around it. Give the
   * menu button here (`AddShelfDialog`). Not given: Radix's own rule.
   */
  returnFocusTo?: RefObject<HTMLElement | null>
}

/**
 * The question when a person chooses "Not consumable" for a filter shelf
 * that still filters by recipes (shelf consumable decision C19). Recipes hold
 * consumable items only, so the two rules cannot both stay.
 *
 * Used by the Filters tab and by `AddShelfDialog`. The caller writes ONE
 * `filterConfig` on confirm, so another tab never sees a half state. Radix
 * puts the first focus on Cancel.
 */
export function ClearRecipeFiltersDialog({
  open,
  recipeCount,
  onCancel,
  onConfirm,
  returnFocusTo,
}: ClearRecipeFiltersDialogProps) {
  const { t } = useTranslation()
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          const target = returnFocusTo?.current
          if (!target) return
          event.preventDefault()
          target.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('settings.shelves.filters.clearRecipes.title')}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription>
          {t('settings.shelves.filters.clearRecipes.description', {
            count: recipeCount,
          })}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>
            {t('settings.shelves.filters.clearRecipes.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {t('settings.shelves.filters.clearRecipes.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
