import { Link, useNavigate } from '@tanstack/react-router'
import { Lock, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { NoteMark } from '@/components/notes/NoteMark'
import { GroupByToggle } from '@/components/shared/GroupByToggle'
import { GroupCard } from '@/components/shared/GroupCard'
import { ListSectionDivider } from '@/components/shared/ListSectionDivider'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { LocationSwitcher } from '@/components/shared/LocationSwitcher'
import { Toolbar } from '@/components/shared/Toolbar'
import { ViewToggle } from '@/components/shared/ViewToggle'
import { ShelfList } from '@/components/shelf/ShelfList'
import { Button } from '@/components/ui/button'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useNotedTargets, useNotesPanel } from '@/hooks/useNotesPanel'
import {
  type PantryGroupEntry,
  UNSORTED_GROUP_ID,
  usePantryShelfGroups,
} from '@/hooks/usePantryGroups'
import { useListScrollRestoration } from '@/hooks/useScrollRestoration'
import {
  getGroupPackTotals,
  isEmptyStock,
  isInactive,
  isLowStock,
} from '@/lib/quantityUtils'
import { setPantryView, setStoredGroupBy } from '@/lib/viewPreference'
import { noteTargetOfGroup, type Shelf } from '@/types'

export function ShelfGroupView() {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  const navigate = useNavigate()

  const { isLoading, entries, getItems } = usePantryShelfGroups()
  // The location note (notes design 10.3): the button in the toolbar, the
  // panel under it. A card shows the note mark when its shelf has a note at
  // THIS location (T17), the "none" card too (L3).
  const notes = useNotesPanel([
    {
      target: { kind: 'location' },
      heading: <NoteHeading target={{ kind: 'location' }} />,
    },
  ])
  const hasNote = useNotedTargets()
  const markFor = (groupId: string) =>
    hasNote(noteTargetOfGroup('shelf', groupId)) ? <NoteMark /> : undefined
  // Keeps the list where it was when a shelf view's Back (or the
  // browser Back) brings the person here again. The container mounts only
  // after loading, so the restore waits for `!isLoading`.
  const scrollRef = useListScrollRestoration('pantry-group:shelf', !isLoading)

  const handleShelfClick = (shelfId: string) => {
    navigate({ to: '/', search: { groupBy: 'shelf', id: shelfId } })
  }

  const handleUnsortedClick = () => {
    navigate({ to: '/', search: { groupBy: 'shelf', id: 'unsorted' } })
  }

  const getItemCount = (shelfId: string): number => getItems(shelfId).length

  const getOutOfStockCount = (shelfId: string): number =>
    getItems(shelfId).filter(isEmptyStock).length

  const getLowStockCount = (shelfId: string): number =>
    getItems(shelfId).filter(isLowStock).length

  const getActiveCount = (shelfId: string): number =>
    getItems(shelfId).filter((item) => !isInactive(item)).length

  const getShelfPackTotals = (shelfId: string) =>
    getGroupPackTotals(getItems(shelfId))

  if (isLoading) {
    return (
      <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
        <div>
          <Toolbar>
            <LocationSwitcher className="lg:hidden" />
            <ViewToggle current="group" onChange={() => {}} />
            <GroupByToggle current="shelf" onChange={() => {}} />
            <div className="flex-1" />
            <Button
              size="icon"
              className="lg:w-auto lg:px-3"
              aria-label={t('settings.shelves.manage')}
              disabled
              asChild
            >
              <span>
                <Settings />
                <span className="hidden lg:inline">
                  {t('settings.shelves.manage')}
                </span>
              </span>
            </Button>
          </Toolbar>
        </div>
        <LoadingSpinner />
      </div>
    )
  }

  // The list order lives in `usePantryShelfGroups` (`hooks/usePantryGroups.ts`):
  // shelves by `order`, the ones stocked here first, "Unsorted" after them,
  // or below the divider when nothing of it is here. The shelf view's
  // switcher reads the same entries, so the two orders cannot drift.
  const stockedHalf = entries.filter((e) => e.stockedHere)
  const unstockedHalf = entries.filter((e) => !e.stockedHere)

  const renderShelfList = (list: Shelf[]) => (
    <ShelfList
      shelves={list}
      onShelfClick={handleShelfClick}
      getItemCount={getItemCount}
      getOutOfStockCount={getOutOfStockCount}
      getLowStockCount={getLowStockCount}
      getActiveCount={getActiveCount}
      getPackTotals={getShelfPackTotals}
      getMark={markFor}
    />
  )

  const renderUnsortedCard = () => {
    const unsortedPackTotals = getShelfPackTotals(UNSORTED_GROUP_ID)
    return (
      <GroupCard
        name={t('pantry.group.noShelf')}
        icon={<Lock className="h-4 w-4 text-foreground-muted" />}
        itemCount={getItemCount(UNSORTED_GROUP_ID)}
        mark={markFor(UNSORTED_GROUP_ID)}
        outOfStockCount={getOutOfStockCount(UNSORTED_GROUP_ID)}
        lowStockCount={getLowStockCount(UNSORTED_GROUP_ID)}
        activeCount={getActiveCount(UNSORTED_GROUP_ID)}
        onClick={handleUnsortedClick}
        totalPackedQuantity={unsortedPackTotals.totalPacked}
        totalTargetInPacks={unsortedPackTotals.totalTarget}
        totalRefillInPacks={unsortedPackTotals.totalRefill}
      />
    )
  }

  // One half of the list: its shelves, then "Unsorted" when it is in this
  // half (`orderPantryGroups` puts it after the shelves of its half)
  const renderHalf = (half: PantryGroupEntry<Shelf>[]) => (
    <>
      {renderShelfList(half.flatMap((e) => (e.row ? [e.row] : [])))}
      {half.some((e) => e.row === null) && renderUnsortedCard()}
    </>
  )

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <div>
        <Toolbar>
          <LocationSwitcher className="lg:hidden" />
          <ViewToggle
            current="group"
            onChange={(view) => {
              if (view === 'list') {
                setPantryView('list')
                navigate({ to: '/', search: {} })
              }
            }}
          />
          <GroupByToggle
            current="shelf"
            onChange={(g) => {
              setStoredGroupBy(g)
              navigate({ to: '/', search: { groupBy: g } })
            }}
          />
          <div className="flex-1" />
          {notes.button}
          <Button
            size="icon"
            variant="neutral-ghost"
            className="lg:w-auto lg:px-3"
            asChild
          >
            <Link
              to="/settings/household/shelves"
              aria-label={t('settings.shelves.manage')}
            >
              <Settings />
              <span className="hidden lg:inline">
                {t('settings.shelves.manage')}
              </span>
            </Link>
          </Button>
        </Toolbar>
        {notes.panel}
      </div>
      <div
        ref={scrollRef}
        data-testid="pantry-group-scroll"
        className="overflow-y-auto flex flex-col gap-px"
      >
        {renderHalf(stockedHalf)}
        {unstockedHalf.length > 0 && (
          <ListSectionDivider>
            {t('common.notStockedHere', {
              count: unstockedHalf.length,
              location: locationName,
            })}
          </ListSectionDivider>
        )}
        {renderHalf(unstockedHalf)}
      </div>
    </div>
  )
}
