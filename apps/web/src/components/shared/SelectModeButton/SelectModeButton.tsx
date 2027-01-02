import { ListChecks } from 'lucide-react'
import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

// The Select button of a pantry item list (bulk edit items, design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, B2, B3 and B5).
// A toggle, styled like the toolbar's other toggles (Relations, Filters,
// Search): `aria-pressed` says whether Select mode is on. Icon only on a
// phone; the word shows from the `lg` width. The accessible name is always
// "Select", so it holds the visible word (WCAG 2.5.3). The list shows it
// only for a person with `canEditHere`.
export interface SelectModeButtonProps {
  active: boolean
  onToggle: () => void
  /** The list puts the focus here after Esc or Cancel (bulk edit polish, BP12) */
  ref?: Ref<HTMLButtonElement>
}

export function SelectModeButton({
  active,
  onToggle,
  ref,
}: SelectModeButtonProps) {
  const { t } = useTranslation()
  return (
    <Button
      ref={ref}
      size="icon"
      variant={active ? 'neutral' : 'neutral-ghost'}
      onClick={onToggle}
      aria-label={t('pantry.bulkEdit.select')}
      aria-pressed={active}
      className="lg:w-auto lg:px-3 flex-shrink-0"
    >
      <ListChecks />
      <span className="hidden lg:inline">{t('pantry.bulkEdit.select')}</span>
    </Button>
  )
}
