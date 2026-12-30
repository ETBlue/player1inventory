import { TriangleAlert } from 'lucide-react'
import { type ReactNode, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocationWarningSection } from '@/components/location/LocationWarningList'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { Button } from '@/components/ui/button'
import { warningLabel } from '@/lib/locationWarnings'
import { cn } from '@/lib/utils'
import { useLocationWarnings } from './useLocationWarnings'

/**
 * The warning button and panel of the location page's top bar (sub-locations
 * plan PR W3, owner review of #763; design guide *Patterns › Warning
 * panel*). The button (the warning icon, named with the counts) shows only
 * while the location has a warning. It opens and closes the panel the way
 * the notes button does: the same overlay `NotesPanel` under the top bar,
 * Escape and a click on the dimmed page close it, focus goes back to the
 * button. Every visit and every other location starts closed.
 */
export function useLocationWarningPanel(
  locationId: string,
  locationName: string,
): { button: ReactNode; panel: ReactNode } {
  const { t } = useTranslation()
  const { countsOf } = useLocationWarnings()
  const counts = countsOf(locationId)
  const [openAt, setOpenAt] = useState<string | null>(null)
  const open = openAt === locationId && counts !== undefined
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  if (!counts) return { button: null, panel: null }
  const label = warningLabel(t, counts)
  const button = (
    <Button
      ref={buttonRef}
      // Inverted while its panel is open (owner review of #763 round 8: in a
      // top bar, inverted means "active": the current view or an open panel)
      variant={open ? 'neutral' : 'neutral-ghost'}
      size="icon"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={panelId}
      onClick={() => setOpenAt(open ? null : locationId)}
    >
      <TriangleAlert
        aria-hidden="true"
        className={cn('h-4 w-4', !open && 'text-status-warning-foreground')}
      />
    </Button>
  )
  const panel = open ? (
    <NotesPanel
      id={panelId}
      title={t('locationWarnings.panel.title', { name: locationName })}
      entries={[]}
      canEdit={false}
      onClose={() => setOpenAt(null)}
      returnFocusRef={buttonRef}
      warnings={
        <LocationWarningSection
          locationId={locationId}
          locationName={locationName}
        />
      }
    />
  ) : null
  return { button, panel }
}
