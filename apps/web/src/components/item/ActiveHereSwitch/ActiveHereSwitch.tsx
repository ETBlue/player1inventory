import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

interface ActiveHereSwitchProps {
  // The switch's id. Its `Label` uses it in `htmlFor`, so the switch's
  // accessible name is the label text, "Active here".
  id: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  // Show `items.form.isActive.hint` under the row. The switch names it in
  // `aria-describedby`. The item Stock tab shows it; the quick edit dialog
  // does not (decision Q2 of the quick edit settings UX design).
  showHint?: boolean
  className?: string
}

// The "Active here" switch of one location (`ItemStock.isActive`). Off makes
// the item inactive at this location; its target and refill keep their
// values. One component, so the item Stock tab and the quick edit dialog
// look the same: a switch, then its label, below the Refill field.
export function ActiveHereSwitch({
  id,
  checked,
  onCheckedChange,
  disabled = false,
  showHint = false,
  className,
}: ActiveHereSwitchProps) {
  const { t } = useTranslation()
  const hintId = useId()

  return (
    <div className={cn('space-y-1', className)}>
      <div className="flex items-center gap-3">
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
          {...(showHint ? { 'aria-describedby': hintId } : {})}
        />
        <Label htmlFor={id} className="cursor-pointer">
          {t('items.form.isActive.label')}
        </Label>
      </div>
      {showHint && (
        <p id={hintId} className="text-xs text-foreground-muted">
          {t('items.form.isActive.hint')}
        </p>
      )}
    </div>
  )
}
