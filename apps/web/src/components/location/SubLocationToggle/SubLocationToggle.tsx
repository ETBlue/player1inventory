import { FolderTree } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useSubLocationView } from '@/hooks/useSubLocationView'
import { showSaveError } from '@/lib/saveError'
import type { SubLocationViewChoice } from '@/lib/subLocationView'

export interface SubLocationToggleProps extends SubLocationViewChoice {
  onChange: (change: Partial<SubLocationViewChoice>) => void
}

/**
 * The "Include sub-locations" toggle button (sub-locations design 4.3, plan
 * PR W2; a toggle button with no menu since the owner review of #775). One
 * press turns the total view on or off. An icon button in row 2 (the list
 * filter row) of the Pantry, cart and Cooking headers, in the other view
 * options group (after search and relations). Inverted with `aria-pressed`
 * while on (design guide *Patterns › List Toolbars*, *Inverted means
 * active* and *Sub-locations in the list*).
 */
export function SubLocationToggle({
  includeSubLocations,
  onChange,
}: SubLocationToggleProps) {
  const { t } = useTranslation()
  const label = t('pantry.subLocations.include')
  return (
    <Button
      type="button"
      variant={includeSubLocations ? 'neutral' : 'neutral-ghost'}
      size="icon"
      className="shrink-0"
      aria-label={label}
      title={label}
      aria-pressed={includeSubLocations}
      onClick={() => onChange({ includeSubLocations: !includeSubLocations })}
    >
      <FolderTree />
    </Button>
  )
}

/**
 * `SubLocationToggle` for the ACTIVE location, wired to
 * `useSubLocationView`. Renders nothing on a location with no sub-locations
 * (design 4.3: people with no sub-locations never see the choice).
 */
export function ActiveSubLocationToggle() {
  const view = useSubLocationView()
  if (!view.hasSubLocations) return null
  return (
    <SubLocationToggle
      includeSubLocations={view.includeSubLocations}
      onChange={(change) => {
        // A failed cloud save rolls the optimistic choice back
        view.setChoice(change).catch((err) => showSaveError(err))
      }}
    />
  )
}
