import { Check } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export interface TopBarSaveButtonProps {
  /**
   * Where the button goes.
   *
   * - Left out: the button renders in place, inside the top bar the page
   *   draws itself (the location page,
   *   `routes/settings/household/locations/$id.tsx`).
   * - An element: the button is portalled into it. The item page's tabs use
   *   this, because the top bar belongs to the layout, not to the tab
   *   (`useRelationTabSave().saveSlot`).
   * - `null`: nothing renders (read only, or the top bar has not mounted yet).
   */
  saveSlot?: HTMLElement | null
  onClick: () => void
  disabled: boolean
  isLoading: boolean
}

/**
 * The Save of a page whose form is in the page body: it sits in the top bar
 * (design guide, *Patterns › Forms*, *Save in the top bar*). An icon with
 * the name "Save" below `lg`, icon and text from `lg` up (the top bar rule).
 * `type="button"` with `onClick`: it is outside the `<form>`, so a page that
 * wants Enter to save submits its own form. Used by the item Tags, Vendors
 * and Recipes tabs (design
 * `docs/features/items/2026-11-27-item-relations-save-design.md`) and the
 * location page. `ItemForm` renders its own copy (`type="submit"` with the
 * `form` attribute).
 */
export function TopBarSaveButton({
  saveSlot,
  onClick,
  disabled,
  isLoading,
}: TopBarSaveButtonProps) {
  const { t } = useTranslation()
  if (saveSlot === null) return null
  const button = (
    <Button
      type="button"
      onClick={onClick}
      disabled={disabled}
      isLoading={isLoading}
      size="icon"
      className="shrink-0 lg:w-auto lg:px-3"
      icon={<Check />}
      aria-label={t('common.save')}
    >
      <span className="hidden lg:inline">{t('common.save')}</span>
    </Button>
  )
  return saveSlot === undefined ? button : createPortal(button, saveSlot)
}
