import { createFileRoute, Outlet, useRouter } from '@tanstack/react-router'
import {
  Filter,
  Info,
  ListTodo,
  ShelvingUnit,
  SlidersVertical,
  SquareMousePointer,
  StickyNote,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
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
  // not have the tab, the switch opens its Info tab. Every shelf has Notes,
  // so Notes is always kept.
  const shelfRows = settingsShelfRows(allShelves)
  const tabSuffix = router.state.location.pathname
    .slice(`/settings/household/shelves/${shelfId}`.length)
    .replace(/\/$/, '')
  const switchTo = (nextId: string) => {
    const next = shelfRows.find((s) => s.id === nextId)
    const keepsTab =
      (tabSuffix === '/filters' && next?.type === 'filter') ||
      (tabSuffix === '/items' && next?.type === 'selection') ||
      tabSuffix === '/notes'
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
        // Row 1: back, the switcher, the type badge and the tab's Save.
        // The badge stays in row 1 (at the right end, before Save) because
        // it says what the shelf IS, like the title; row 2 holds only tabs
        // (design guide, *Patterns › Detail Page Top Bar*).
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
            {/* The tab's Save (design guide, *Patterns › Forms*,
                *Save in the top bar*; issue #540). The Info form, the
                Items tab and the Filters tab portal it into this element;
                the Notes tab leaves it empty. `contents`, so an empty slot
                adds no flex gap. */}
            <div ref={setSaveSlot} className="contents" />
          </>
        }
        // Row 2: the tabs, the same row as the item page (design guide,
        // *Patterns › Detail Page Top Bar*). Until 2026-12-07 they were
        // icon links at the end of row 1. A filter shelf has Filters, a
        // selection shelf Items. Every shelf type has Notes, so a system
        // shelf has Info and Notes (notes descriptions plan PR A).
        tabs={
          <DetailTabs label={t('settings.shelves.tabsLabel')}>
            <DetailTab
              to="/settings/household/shelves/$shelfId"
              params={{ shelfId }}
              activeOptions={{ exact: true }}
              icon={Info}
              label={t('settings.shelves.tabs.info')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/shelves/${shelfId}`)
              }
            />
            {shelf.type === 'filter' && (
              <DetailTab
                to="/settings/household/shelves/$shelfId/filters"
                params={{ shelfId }}
                icon={Filter}
                label={t('settings.shelves.tabs.filters')}
                onClick={(e) =>
                  guard.onTabClick(
                    e,
                    `/settings/household/shelves/${shelfId}/filters`,
                  )
                }
              />
            )}
            {shelf.type === 'selection' && (
              <DetailTab
                to="/settings/household/shelves/$shelfId/items"
                params={{ shelfId }}
                icon={ListTodo}
                label={t('settings.shelves.tabs.items')}
                onClick={(e) =>
                  guard.onTabClick(
                    e,
                    `/settings/household/shelves/${shelfId}/items`,
                  )
                }
              />
            )}
            <DetailTab
              to="/settings/household/shelves/$shelfId/notes"
              params={{ shelfId }}
              icon={StickyNote}
              label={t('settings.shelves.tabs.notes')}
              onClick={(e) =>
                guard.onTabClick(
                  e,
                  `/settings/household/shelves/${shelfId}/notes`,
                )
              }
            />
          </DetailTabs>
        }
      >
        <Outlet key={router.state.location.pathname} />
      </LayoutInnerPages>

      {/* Cancel · Discard · Save (design 2026-11-25). Save runs the open
          tab's own save and goes where the user pressed only when it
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
