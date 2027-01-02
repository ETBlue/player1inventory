import { FolderTree } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSwitchItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSubLocationView } from '@/hooks/useSubLocationView'
import { showSaveError } from '@/lib/saveError'
import type { SubLocationViewChoice } from '@/lib/subLocationView'

export interface SubLocationViewMenuProps extends SubLocationViewChoice {
  onChange: (change: Partial<SubLocationViewChoice>) => void
}

/**
 * The "Include sub-locations" switch (sub-locations design 4.3, plan PR W2;
 * a switch since the owner request of 2027-01-02). An icon button in row 2
 * (the list filter row) of the Pantry, cart and Cooking headers, in the
 * other view options group (after search and relations), with a menu. What
 * it changes and where it goes: design guide *Patterns › List Toolbars*,
 * *Sub-locations in the list*.
 *
 * The menu holds this one switch only. There is no warnings switch: each
 * sub-location's warnings follow its own warning settings.
 */
export function SubLocationViewMenu({
  includeSubLocations,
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
        <DropdownMenuSwitchItem
          checked={includeSubLocations}
          onCheckedChange={(checked) =>
            onChange({ includeSubLocations: checked === true })
          }
        >
          {t('pantry.subLocations.include')}
        </DropdownMenuSwitchItem>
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
  if (!view.hasSubLocations) return null
  return (
    <SubLocationViewMenu
      includeSubLocations={view.includeSubLocations}
      onChange={(change) => {
        // A failed cloud save rolls the optimistic choice back
        view.setChoice(change).catch((err) => showSaveError(err))
      }}
    />
  )
}
