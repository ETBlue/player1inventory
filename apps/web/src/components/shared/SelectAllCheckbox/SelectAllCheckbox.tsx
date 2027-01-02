import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'

export interface SelectAllCheckboxProps {
  checked: boolean | 'indeterminate'
  /** No shown items: the checkbox is off (design choice C2) */
  disabled: boolean
  onSelectShown: () => void
  onDeselectShown: () => void
}

/**
 * The select-all row of Select mode, under row 2 of `ListHeaderRows` (its
 * `selectAll` slot), so it stays on screen while the list scrolls (owner
 * answer A1). Unchecked or mixed: a click picks every shown item. Checked:
 * a click unpicks every shown item. Picks that are not shown stay.
 *
 * `px-4` and `gap-6` put the checkbox 16px from the list edge and the label
 * at 56px, the same as `ItemCard`'s checkbox and text in Select mode.
 * It holds no state: `usePantryBulkEdit().selectAllProps(shownIds)` gives
 * every prop.
 */
export function SelectAllCheckbox({
  checked,
  disabled,
  onSelectShown,
  onDeselectShown,
}: SelectAllCheckboxProps) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="flex items-center gap-6 px-4 py-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={() =>
          checked === true ? onDeselectShown() : onSelectShown()
        }
      />
      <label
        htmlFor={id}
        className={
          disabled
            ? 'text-sm text-foreground-muted'
            : 'text-sm cursor-pointer select-none'
        }
      >
        {t('pantry.bulkEdit.selectAllShown')}
      </label>
    </div>
  )
}
