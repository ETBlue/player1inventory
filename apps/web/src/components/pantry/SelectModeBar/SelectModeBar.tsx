import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { MAX_BULK_ITEMS } from '@/lib/bulkUpdateErrors'

// The bar of Select mode (bulk edit items, design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, B6 and B7):
// "{count} selected", Select all shown, Cancel and Edit. Since bulk edit
// polish (decisions BP7, BP8) it takes the place of row 1 of the list header
// (`ListHeaderRows`' `selectBar`), with the row 1 look, and its buttons have
// the default size. It wraps to two lines on a narrow phone (BP10). The count is in a
// polite live region, so a screen reader hears each pick. Edit is off at 0.
// It holds no state: the list passes `useSelectMode`'s values.
// Above `MAX_BULK_ITEMS` (200, the server's limit) Edit is off, with a note
// that Edit names in `aria-describedby` (review M1 of tasks B.5 and B.6).
export interface SelectModeBarProps {
  count: number
  onSelectAllShown: () => void
  onCancel: () => void
  onEdit: () => void
}

export function SelectModeBar({
  count,
  onSelectAllShown,
  onCancel,
  onEdit,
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
      <Button variant="neutral-outline" onClick={onSelectAllShown}>
        {t('pantry.bulkEdit.selectAllShown')}
      </Button>
      <span className="flex-1" />
      <Button variant="neutral-outline" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      <Button
        disabled={count === 0 || tooMany}
        onClick={onEdit}
        {...(tooMany ? { 'aria-describedby': noteId } : {})}
      >
        {t('pantry.bulkEdit.edit')}
      </Button>
      {tooMany && (
        <p id={noteId} className="w-full text-sm text-foreground-muted">
          {t('pantry.bulkEdit.tooManyPicked', { max: MAX_BULK_ITEMS })}
        </p>
      )}
    </section>
  )
}
