import { SquareCheck } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

interface CheckedOnlyToggleProps {
  /** The view is on: the button is inverted and `aria-pressed`. */
  pressed: boolean
  onToggle: () => void
}

/**
 * The "Checked only" view button of a list with ticks (design guide
 * *Patterns › List Toolbars*, *Checked only*). It goes in row 2, in the
 * other view options group (`ItemListToolbar`'s `viewMenu`). Inverted while
 * on (*Inverted means active*). Pair it with `useCheckedOnlyView`.
 */
export function CheckedOnlyToggle({
  pressed,
  onToggle,
}: CheckedOnlyToggleProps) {
  const { t } = useTranslation()
  return (
    <Button
      size="icon"
      variant={pressed ? 'neutral' : 'neutral-ghost'}
      onClick={onToggle}
      aria-label={t('common.checkedOnly.label')}
      title={t('common.checkedOnly.tooltip')}
      aria-pressed={pressed}
      className="lg:w-auto lg:px-3 flex-shrink-0"
    >
      <SquareCheck />
      <span className="hidden lg:inline">{t('common.checkedOnly.text')}</span>
    </Button>
  )
}

interface CheckedOnlyEmptyProps {
  /** The name of what a tick adds the item to: a recipe, vendor, tag, shelf or location. */
  name?: string
  /**
   * The whole line, for a list where a tick adds to nothing named (the Add
   * from template pickers). Used in place of the `name` text.
   */
  text?: string
  /**
   * Title case the name (a recipe, tag or shelf). Vendor and location names
   * keep their own casing, so they leave this off.
   */
  capitalize?: boolean
}

/** The line a list shows when "Checked only" is on and no row is ticked. */
export function CheckedOnlyEmpty({
  name = '',
  text,
  capitalize,
}: CheckedOnlyEmptyProps) {
  if (text !== undefined) {
    return <p className="text-sm text-foreground-muted py-4 px-3">{text}</p>
  }
  return (
    <p className="text-sm text-foreground-muted py-4 px-1">
      <Trans
        i18nKey="common.checkedOnly.empty"
        values={{ name }}
        components={{
          name: <span className={capitalize ? 'capitalize' : undefined} />,
        }}
      />
    </p>
  )
}
