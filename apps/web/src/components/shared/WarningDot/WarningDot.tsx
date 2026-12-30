import { cn } from '@/lib/utils'

export interface WarningDotProps {
  className?: string
}

/**
 * The warning dot (sub-locations PR W3, owner review of #763 round 3,
 * 2026-12-30): a small solid circle in the warning colour token at the
 * top-right corner of a top bar icon button. It says "pressing this button
 * shows a warning in more detail". The rule and the look: design guide
 * *Components › Icons*, *The warning dot*.
 *
 * The dot is hidden from screen readers. The button that holds it must say
 * the same thing in its accessible name (`locationWarnings.attention`). The
 * button must be `relative`. The dot sits inside the button's box, so a
 * parent with `overflow: hidden` does not cut it off.
 */
export function WarningDot({ className }: WarningDotProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="warning-dot"
      className={cn(
        'pointer-events-none absolute top-0.5 right-0.5 size-2.5 rounded-full bg-status-warning-background ring-2 ring-background-surface',
        className,
      )}
    />
  )
}
