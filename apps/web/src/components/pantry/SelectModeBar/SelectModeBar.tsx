import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

// The bottom bar of Select mode (bulk edit items, design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, B6 and B7):
// "{count} selected", Select all shown, Cancel and Edit. The count is in a
// polite live region, so a screen reader hears each pick. Edit is off at 0.
// It holds no state: the list passes `useSelectMode`'s values.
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
  return (
    <section
      aria-label={t('pantry.bulkEdit.selectBar')}
      className="flex flex-wrap items-center gap-2 border-t-2 border-accessory-default bg-background-surface px-3 py-2"
    >
      <output aria-live="polite" className="text-sm">
        {t('pantry.bulkEdit.selectedCount', { count })}
      </output>
      <Button variant="neutral-ghost" size="sm" onClick={onSelectAllShown}>
        {t('pantry.bulkEdit.selectAllShown')}
      </Button>
      <span className="flex-1" />
      <Button variant="neutral-outline" size="sm" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      <Button size="sm" disabled={count === 0} onClick={onEdit}>
        {t('pantry.bulkEdit.edit')}
      </Button>
    </section>
  )
}
