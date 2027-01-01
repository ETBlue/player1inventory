import { cn } from '@/lib/utils'

export interface WarningDotProps {
  /**
   * The button has a second state with its own dot (the notes button's "new
   * note", owner review round 5): the two share ONE dot, split in half. The
   * LEFT half is the other state's colour (`bg-importance-primary-background`,
   * "new"), the RIGHT half is the warning colour. Always in that order.
   */
  withNew?: boolean
  className?: string
}

/**
 * The warning dot (sub-locations PR W3, owner review of #763 round 3,
 * 2026-12-30): a small solid circle in the warning colour token centred on the
 * top-right corner of a top bar icon button. It says "pressing this button
 * shows a warning in more detail". The rule and the look: design guide
 * *Components › Icons*, *The warning dot*.
 *
 * The dot is hidden from screen readers. The button that holds it must say
 * the same thing in its accessible name (`locationWarnings.attention`). The
 * button must be `relative`. The dot's centre sits ON the button's top-right
 * corner (owner review round 4): half of it is outside the button, so it
 * never covers the button's text or icon. So no parent of the button may
 * hide its overflow.
 */
export function WarningDot({ withNew = false, className }: WarningDotProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="warning-dot"
      data-split={withNew ? 'true' : undefined}
      className={cn(
        'pointer-events-none absolute top-0 right-0 size-2.5 translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background-surface',
        withNew
          ? 'bg-linear-to-r from-importance-primary-background from-50% to-status-warning-background to-50%'
          : 'bg-status-warning-background',
        className,
      )}
    />
  )
}
