import {
  createFileRoute,
  Navigate,
  Outlet,
  useRouter,
} from '@tanstack/react-router'
import { ArrowLeft, Info, ListTodo } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { LocationWarningMark } from '@/components/location/LocationWarningMark'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { Toolbar } from '@/components/shared/Toolbar'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import {
  LocationLayoutProvider,
  useLocationLayout,
} from '@/hooks/useLocationLayout'
import { useLocationSort } from '@/hooks/useLocationSort'
import { useHouseholdLocations } from '@/hooks/useLocations'
import { useLocationTreeRows } from '@/hooks/useLocationTreeRows'
import { useLocationWarningPanel } from '@/hooks/useLocationWarningPanel'
import { useLocationWarnings } from '@/hooks/useLocationWarnings'
import { usePermissions } from '@/hooks/usePermissions'
import { locationSwitcherEntries } from '@/lib/entitySwitcherGroups'

// The layout of the location page (location items tab plan, PR W1; design
// docs/features/locations/2026-12-18-location-items-tab-design.md, section
// 4): row 1 with Back, the title switcher and the slot for the Info tab's
// Save, the leave guard, and the unsaved changes dialog. The Info tab is
// `$id/index.tsx` (the name, the description, People, Leave, Danger zone).
// The URL `/settings/household/locations/$id` is the Info tab.
export const Route = createFileRoute('/settings/household/locations/$id')({
  component: LocationDetailLayout,
})

function LocationDetailLayoutInner() {
  const { t } = useTranslation()
  const { mode } = useDataMode()
  const { id } = Route.useParams()
  const router = useRouter()
  const { isDirty, saveControl, setSaveSlot, savedName, setSavedName } =
    useLocationLayout()
  const { goBack } = useAppNavigation('/settings/household/locations')
  const guard = useDetailLeaveGuard({ isDirty, goBack })

  // `useHouseholdLocations` is `useLocations` in local mode. In cloud it
  // holds the name of every location this person can open.
  const { data: householdLocations } = useHouseholdLocations()
  const location = householdLocations?.find((l) => l.id === id)
  const storedName = location?.name
  // The name the Info tab just saved shows until the list read again holds
  // it (`savedName`, set by the Info tab).
  if (savedName !== null && storedName === savedName) setSavedName(null)
  const baseName = savedName ?? storedName

  // The title switcher (owner request 2026-12-10; design guide *Patterns ›
  // Entity Switcher*): the location pages this person can open, in the order
  // of Settings › Locations (`useLocationSort().sorted`). The same rows the
  // list shows as links (`canOpenLocationPage`): an owner or manager gets
  // every location, "No access" rows too (owner decision O24-A); anyone else
  // only the locations where they hold a role. Local mode: every location.
  const { sorted } = useLocationSort()
  const { canOpenLocationPage, roleAt } = usePermissions()
  const { countsOf } = useLocationWarnings()
  const warningPanel = useLocationWarningPanel(id, baseName ?? '')
  // The Items tab shows which items are stocked at the location. A household
  // owner or manager with no role there ("No access") may not read that
  // (owner decision O24-A), so they get no Items tab (design section 4, Q4).
  // Local mode: `roleAt` is always `organizer`, so every location has it.
  const hasItemsTab = roleAt(id) !== null
  const switchable = useMemo(
    () =>
      sorted(householdLocations ?? []).filter((location) =>
        canOpenLocationPage(location.id),
      ),
    [sorted, householdLocations, canOpenLocationPage],
  )
  // The rows as a tree (sub-locations plan PR W1a; design 4.6): indented,
  // folded by default, the branch of this page's location open. A search
  // shows every match with its path.
  const switcherTree = useLocationTreeRows(switchable, id)
  // A pick keeps the tab and replaces the history entry.
  const tabSuffix = router.state.location.pathname
    .slice(`/settings/household/locations/${id}`.length)
    .replace(/\/$/, '')

  // Local mode: a spinner while the list loads, and an id no location has
  // goes to the locations list.
  if (mode !== 'cloud') {
    if (!householdLocations) return <LoadingSpinner />
    if (!location)
      return <Navigate to="/settings/household/locations" replace />
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <div>
        <Toolbar>
          {/* Back follows the one Back rule (`useAppNavigation`, design
            decision 10): the page the user came from, or the Locations
            list when there is none. With an unsaved change it asks first. */}
          <Button
            variant="neutral-ghost"
            size="icon"
            className="lg:w-auto lg:px-3"
            onClick={guard.back}
            aria-label={t('settings.locations.people.back')}
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden lg:inline">
              {t('settings.locations.people.back')}
            </span>
          </Button>
          {/* As stored: no `capitalize` (Name Display Convention). A switcher
            only while the page knows the name and the location is one of
            the switcher's rows; else plain text (the no-access screen). */}
          <h1 className="flex min-w-0 flex-1 items-center gap-1 truncate">
            {baseName !== undefined &&
            switchable.some((location) => location.id === id) ? (
              <EntitySwitcher
                kind="location"
                currentId={id}
                currentLabel={baseName}
                groups={[
                  {
                    id: 'all',
                    // Each row with its warning mark (PR W3, N14)
                    entries: locationSwitcherEntries(
                      switcherTree,
                      id,
                      baseName,
                    ).map((entry) => {
                      const counts = countsOf(entry.id)
                      return counts
                        ? {
                            ...entry,
                            after: <LocationWarningMark counts={counts} />,
                          }
                        : entry
                    }),
                  },
                ]}
                onToggle={switcherTree.toggle}
                onSelect={(nextId) =>
                  guard.switchTo(
                    `/settings/household/locations/${nextId}${tabSuffix}`,
                  )
                }
                nameClassName="normal-case"
              />
            ) : (
              <span className="truncate">
                {baseName ?? t('settings.locations.people.unnamed')}
              </span>
            )}
          </h1>
          {/* The warning button, left of Save, only while the location has
            a warning (owner review of #763; design guide *Patterns ›
            Warning panel*) */}
          {warningPanel.button}
          {/* The Info tab portals its Save here (`TopBarSaveButton` with
            `saveSlot`). `contents`, so an empty slot adds no flex gap. */}
          <div ref={setSaveSlot} className="contents" />
        </Toolbar>
        {/* Row 2: the tabs, as on the tag, vendor, recipe and shelf pages
          (design guide *Patterns › Detail Page Top Bar*). Only with the
          Items tab: a page with one tab shows no tabs row. */}
        {hasItemsTab && (
          <DetailTabs label={t('settings.locations.tabsLabel')}>
            <DetailTab
              to="/settings/household/locations/$id"
              params={{ id }}
              activeOptions={{ exact: true }}
              icon={Info}
              label={t('settings.locations.tabs.info')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/locations/${id}`)
              }
            />
            <DetailTab
              to="/settings/household/locations/$id/items"
              params={{ id }}
              icon={ListTodo}
              label={t('settings.locations.tabs.items')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/locations/${id}/items`)
              }
            />
          </DetailTabs>
        )}
        {warningPanel.panel}
      </div>

      <div className="overflow-y-auto [container-type:size] space-y-4 pb-4">
        <Outlet key={router.state.location.pathname} />
      </div>

      {/* Cancel · Discard · Save (design 2026-11-25). Its Save runs the
          Info tab's own save, then goes where the user pressed. */}
      <UnsavedChangesDialog
        open={guard.dialogOpen}
        onCancel={guard.cancel}
        onLeave={guard.confirm}
        saveControl={saveControl}
      />
    </div>
  )
}

function LocationDetailLayout() {
  const { id } = Route.useParams()
  return (
    // Keyed by the id: a switch from the title starts with a clean form, a
    // clean saved name, clean pending people and a clean unsaved state
    <LocationLayoutProvider key={id}>
      <LocationDetailLayoutInner />
    </LocationLayoutProvider>
  )
}
