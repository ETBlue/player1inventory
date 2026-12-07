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
  /** Runs the save. Leave it out when `form` is given. */
  onClick?: () => void
  /**
   * The id of the `<form>` this Save submits. With it the button is
   * `type="submit"` with the `form` attribute, so the form's own submit
   * handler saves. Use it when the form has more than one text field: a
   * browser submits on Enter only when the form has a submit button (or a
   * single text field), and a button portalled out of the form still counts
   * when the `form` attribute names the form. The tag, vendor and recipe
   * Info forms use it (issue #540).
   */
  form?: string
  disabled: boolean
  isLoading: boolean
}

/**
 * The Save of a page whose form is in the page body: it sits in the top bar
 * (design guide, *Patterns › Forms*, *Save in the top bar*). An icon with
 * the name "Save" below `lg`, icon and text from `lg` up (the top bar rule).
 * Without `form`: `type="button"` with `onClick`. It is outside the
 * `<form>`, so a page that wants Enter to save submits its own form. With
 * `form`: `type="submit"` for that form, so Save and Enter both run the
 * form's submit handler. Used by the item Tags, Vendors and Recipes tabs
 * (design `docs/features/items/2026-11-27-item-relations-save-design.md`),
 * the location page, and the Info tabs of a tag, vendor, recipe and shelf
 * (issue #540). `ItemForm` renders its own copy (`type="submit"` with the
 * `form` attribute).
 */
export function TopBarSaveButton({
  saveSlot,
  onClick,
  form,
  disabled,
  isLoading,
}: TopBarSaveButtonProps) {
  const { t } = useTranslation()
  if (saveSlot === null) return null
  const button = (
    <Button
      type={form === undefined ? 'button' : 'submit'}
      form={form}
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
