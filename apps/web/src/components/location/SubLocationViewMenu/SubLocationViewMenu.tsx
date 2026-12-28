import { FolderTree } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useSubLocationView } from '@/hooks/useSubLocationView'
import { showSaveError } from '@/lib/saveError'
import type { SubLocationViewChoice } from '@/lib/subLocationView'

export interface SubLocationViewMenuProps extends SubLocationViewChoice {
  /** The location's name, as stored: "{name} only" names it (owner answer N8). */
  locationName: string
  onChange: (change: Partial<SubLocationViewChoice>) => void
}

const INCLUDE = 'include'
const ONLY = 'only'

/**
 * The "Include sub-locations" / "{name} only" choice, and "Show warnings
 * from sub-locations" (sub-locations design 4.3, plan PR W2). An icon button
 * in row 2 (the list filter row) of the Pantry, cart and Cooking headers,
 * in the other view options group (after search and relations), with a menu. What it changes and where it
 * goes: design guide *Patterns › List Toolbars*, *Sub-locations in the list*.
 *
 * The warnings switch is turned off with "{name} only": there are no bag
 * lines to warn about then.
 */
export function SubLocationViewMenu({
  locationName,
  includeSubLocations,
  includeSubLocationWarnings,
  onChange,
}: SubLocationViewMenuProps) {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="neutral-ghost"
          size="icon"
          className="shrink-0"
          aria-label={t('pantry.subLocations.menu')}
        >
          <FolderTree />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={includeSubLocations ? INCLUDE : ONLY}
          onValueChange={(value) =>
            onChange({ includeSubLocations: value === INCLUDE })
          }
        >
          <DropdownMenuRadioItem value={INCLUDE}>
            {t('pantry.subLocations.include')}
          </DropdownMenuRadioItem>
          {/* A location name: never `capitalize` */}
          <DropdownMenuRadioItem value={ONLY}>
            {t('pantry.subLocations.only', { name: locationName })}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={includeSubLocations && includeSubLocationWarnings}
          disabled={!includeSubLocations}
          onCheckedChange={(checked) =>
            onChange({ includeSubLocationWarnings: checked === true })
          }
          // Keep the menu open: the person may change the choice above too
          onSelect={(event) => event.preventDefault()}
        >
          {t('pantry.subLocations.warnings')}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * `SubLocationViewMenu` for the ACTIVE location, wired to
 * `useSubLocationView`. Renders nothing on a location with no sub-locations
 * (design 4.3: people with no sub-locations never see the choice).
 */
export function ActiveSubLocationViewMenu() {
  const view = useSubLocationView()
  const locationName = useActiveLocationName()
  if (!view.hasSubLocations) return null
  return (
    <SubLocationViewMenu
      locationName={locationName}
      includeSubLocations={view.includeSubLocations}
      includeSubLocationWarnings={view.includeSubLocationWarnings}
      onChange={(change) => {
        // A failed cloud save rolls the optimistic choice back
        view.setChoice(change).catch((err) => showSaveError(err))
      }}
    />
  )
}
