import {
  createFileRoute,
  Link,
  Outlet,
  useRouter,
} from '@tanstack/react-router'
import {
  Filter,
  Info,
  ListTodo,
  ShelvingUnit,
  SlidersVertical,
  SquareMousePointer,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { Badge } from '@/components/ui/badge'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import { useDisplayName } from '@/hooks/useDisplayName'
import { ShelfLayoutProvider, useShelfLayout } from '@/hooks/useShelfLayout'
import { useShelfQuery, useShelvesQuery } from '@/hooks/useShelves'
import { settingsShelfRows } from '@/lib/entityListOrder'
import { rowSwitcherGroups } from '@/lib/entitySwitcherGroups'

export const Route = createFileRoute('/settings/household/shelves/$shelfId')({
  component: ShelfDetailLayout,
})

function ShelfDetailLayoutInner() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { shelfId } = Route.useParams()
  const router = useRouter()
  const { data: shelf } = useShelfQuery(shelfId)
  const { data: allShelves = [] } = useShelvesQuery()
  const { isDirty, saveControl, setSaveSlot } = useShelfLayout()
  const { goBack } = useAppNavigation('/settings/household/shelves')

  const guard = useDetailLeaveGuard({ isDirty, goBack })

  // The title is an entity switcher (design
  // docs/global/navigation/2026-12-05-entity-switcher-design.md): the shelves
  // of Settings › Shelves, in that list's order (`settingsShelfRows`). A pick
  // keeps the tab and replaces the history entry. A filter shelf has a
  // Filters tab and a selection shelf an Items tab; when the new shelf does
  // not have the tab, the switch opens its Info tab.
  const shelfRows = settingsShelfRows(allShelves)
  const tabSuffix = router.state.location.pathname
    .slice(`/settings/household/shelves/${shelfId}`.length)
    .replace(/\/$/, '')
  const switchTo = (nextId: string) => {
    const next = shelfRows.find((s) => s.id === nextId)
    const keepsTab =
      (tabSuffix === '/filters' && next?.type === 'filter') ||
      (tabSuffix === '/items' && next?.type === 'selection')
    guard.switchTo(
      `/settings/household/shelves/${nextId}${keepsTab ? tabSuffix : ''}`,
    )
  }

  if (!shelf) {
    return <div className="p-4">{t('settings.shelves.notFound')}</div>
  }

  return (
    <>
      <LayoutInnerPages
        title={
          <EntitySwitcher
            kind="shelf"
            currentId={shelfId}
            currentLabel={displayName(shelf)}
            groups={rowSwitcherGroups(shelfRows, displayName)}
            onSelect={switchTo}
            nameClassName="capitalize"
          />
        }
        icon={<ShelvingUnit className="h-4 w-4 text-foreground-muted" />}
        onBack={guard.back}
        toolbarEnd={
          <>
            {shelf.type !== 'system' && (
              <Badge
                variant="neutral-outline"
                className="text-xs capitalize shrink-0 gap-1"
              >
                {shelf.type === 'filter' && (
                  <SlidersVertical className="h-3 w-3 text-foreground-muted" />
                )}
                {shelf.type === 'selection' && (
                  <SquareMousePointer className="h-3 w-3 text-foreground-muted" />
                )}
                {shelf.type === 'filter'
                  ? t('settings.shelves.type.filter')
                  : t('settings.shelves.type.selection')}
              </Badge>
            )}
            {/* The Info tab's Save (design guide, *Patterns › Forms*,
                *Save in the top bar*; issue #540). The Info form portals
                it into this element; the other tabs leave it empty.
                Before the tab links, so the tabs do not move when the
                person switches tab. `contents`, so an empty slot adds no
                flex gap. */}
            <div ref={setSaveSlot} className="contents" />
            <div className="flex items-center -my-2">
              <Link
                to="/settings/household/shelves/$shelfId"
                params={{ shelfId }}
                activeOptions={{ exact: true }}
                aria-label={t('settings.shelves.tabs.info')}
                className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                activeProps={{ className: 'border-foreground-muted' }}
                onClick={(e) =>
                  guard.onTabClick(e, `/settings/household/shelves/${shelfId}`)
                }
              >
                <Info className="h-4 w-4" />
              </Link>
              {shelf.type === 'filter' && (
                <Link
                  to="/settings/household/shelves/$shelfId/filters"
                  params={{ shelfId }}
                  aria-label={t('settings.shelves.tabs.filters')}
                  className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                  activeProps={{ className: 'border-foreground-muted' }}
                  onClick={(e) =>
                    guard.onTabClick(
                      e,
                      `/settings/household/shelves/${shelfId}/filters`,
                    )
                  }
                >
                  <Filter className="h-4 w-4" />
                </Link>
              )}
              {shelf.type === 'selection' && (
                <Link
                  to="/settings/household/shelves/$shelfId/items"
                  params={{ shelfId }}
                  aria-label={t('settings.shelves.tabs.items')}
                  className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                  activeProps={{ className: 'border-foreground-muted' }}
                  onClick={(e) =>
                    guard.onTabClick(
                      e,
                      `/settings/household/shelves/${shelfId}/items`,
                    )
                  }
                >
                  <ListTodo className="h-4 w-4" />
                </Link>
              )}
            </div>
          </>
        }
      >
        <Outlet key={router.state.location.pathname} />
      </LayoutInnerPages>

      {/* Cancel · Discard · Save (design 2026-11-25). Save runs the Info
          form's own save and goes where the user pressed only when it
          worked. */}
      <UnsavedChangesDialog
        open={guard.dialogOpen}
        onCancel={guard.cancel}
        onLeave={guard.confirm}
        saveControl={saveControl}
      />
    </>
  )
}

function ShelfDetailLayout() {
  const { shelfId } = Route.useParams()
  return (
    // Keyed by the id: a switch to another shelf starts with a clean form and
    // a clean unsaved-changes state
    <ShelfLayoutProvider key={shelfId}>
      <ShelfDetailLayoutInner />
    </ShelfLayoutProvider>
  )
}
