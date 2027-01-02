import { CheckCheck, Pencil, X } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { MAX_BULK_ITEMS } from '@/lib/bulkUpdateErrors'

// The bar of Select mode (bulk edit items, design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, B6 and B7):
// "{count} selected", Cancel and Edit. Select all shown is a checkbox under
// row 2 since 2026-12-05 (`SelectAllCheckbox`). Cancel and Edit are icon
// buttons with a name below `lg`, icon and text from `lg` up (the top bar
// rule, select-all checkbox design section 3). Cancel is `destructive-ghost`,
// like every top bar Cancel (design guide, Button › Top bar Cancel). Since bulk edit
// polish (decisions BP7, BP8) it takes the place of row 1 of the list header
// (`ListHeaderRows`' `selectBar`), with the row 1 look, and its buttons have
// the default size. It wraps to two lines on a narrow phone (BP10). The count is in a
// polite live region, so a screen reader hears each pick. Edit is off at 0.
// It holds no state: the list passes `useSelectMode`'s values.
// Above `MAX_BULK_ITEMS` (200, the server's limit) Edit is off, with a note
// that Edit names in `aria-describedby` (review M1 of tasks B.5 and B.6).
export interface SelectModeBarProps {
  count: number
  onCancel: () => void
  onEdit: () => void
  /**
   * Mark as checked (sub-locations plan PR W3, design N10). Given only where
   * the "Not checked" warning is on and the person may change stock
   * (`usePantryBulkEdit().markChecked`). Off at 0 picks and while it runs.
   */
  onMarkChecked?: (() => void) | undefined
  isMarkingChecked?: boolean
}

export function SelectModeBar({
  count,
  onCancel,
  onEdit,
  onMarkChecked,
  isMarkingChecked = false,
}: SelectModeBarProps) {
  const { t } = useTranslation()
  const noteId = useId()
  const tooMany = count > MAX_BULK_ITEMS
  return (
    <section
      aria-label={t('pantry.bulkEdit.selectBar')}
      className="flex flex-wrap items-center gap-2 border-b-2 border-accessory-default bg-background-surface px-3 py-2"
    >
      <output aria-live="polite" className="text-sm">
        {t('pantry.bulkEdit.selectedCount', { count })}
      </output>
      <span className="flex-1" />
      <Button
        variant="destructive-ghost"
        size="icon"
        className="lg:w-auto lg:px-3"
        icon={<X />}
        aria-label={t('common.cancel')}
        onClick={onCancel}
      >
        <span className="hidden lg:inline">{t('common.cancel')}</span>
      </Button>
      {onMarkChecked && (
        <Button
          variant="neutral-outline"
          size="icon"
          className="lg:w-auto lg:px-3"
          icon={<CheckCheck />}
          aria-label={t('pantry.markChecked.action')}
          disabled={count === 0 || isMarkingChecked}
          onClick={onMarkChecked}
        >
          <span className="hidden lg:inline">
            {t('pantry.markChecked.action')}
          </span>
        </Button>
      )}
      <Button
        size="icon"
        className="lg:w-auto lg:px-3"
        icon={<Pencil />}
        aria-label={t('pantry.bulkEdit.edit')}
        disabled={count === 0 || tooMany}
        onClick={onEdit}
        {...(tooMany ? { 'aria-describedby': noteId } : {})}
      >
        <span className="hidden lg:inline">{t('pantry.bulkEdit.edit')}</span>
      </Button>
      {tooMany && (
        <p id={noteId} className="w-full text-sm text-foreground-muted">
          {t('pantry.bulkEdit.tooManyPicked', { max: MAX_BULK_ITEMS })}
        </p>
      )}
    </section>
  )
}
