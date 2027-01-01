import type { LocationWarningCounts } from '@p1i/types'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { warningLabel, warningTotal } from '@/lib/locationWarnings'
import { cn } from '@/lib/utils'

export interface LocationWarningMarkProps {
  /** The counts to show (`useLocationWarnings().countsOf(id)`). Nothing
   * renders for `undefined` or all zeros. */
  counts: LocationWarningCounts | undefined
  className?: string
}

/**
 * The location warning mark (sub-locations plan PR W3, task W3.4; design
 * 4.7, N15; the icon by the owner's review of #763, 2026-12-30, which
 * replaced N14's plain `!`): the warning icon (`TriangleAlert`, 16 px, the
 * one the item card shows) beside a location name, in the warning colour
 * token. The look: design guide *Components › Icons*, *The warning icon*.
 * Its accessible name and its tooltip give the counts ("Needs attention: 2
 * expiring, 1 not checked"). It has no action of its own (N15): a tap goes to
 * the row or the button it sits in. Shown in the location switcher, the
 * location page's title list, Settings › Locations and the location page
 * title. It is the one exception to the entity switcher's "names only, no
 * icons" rule (design guide, *Patterns › Entity Switcher*).
 */
export function LocationWarningMark({
  counts,
  className,
}: LocationWarningMarkProps) {
  const { t } = useTranslation()
  if (!counts || warningTotal(counts) === 0) return null
  const label = warningLabel(t, counts)
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-testid="location-warning-mark"
      className={cn(
        'inline-flex shrink-0 items-center text-status-warning-foreground',
        className,
      )}
    >
      <TriangleAlert aria-hidden="true" className="h-4 w-4" />
    </span>
  )
}
