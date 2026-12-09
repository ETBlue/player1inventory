import { Link, useNavigate } from '@tanstack/react-router'
import { Lock, Settings, Store } from 'lucide-react'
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
import { Button } from '@/components/ui/button'
import { useActiveLocationName } from '@/hooks/useActiveLocationName'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useNotedTargets, useNotesPanel } from '@/hooks/useNotesPanel'
import {
  type PantryGroupEntry,
  UNSORTED_GROUP_ID,
  usePantryVendorGroups,
} from '@/hooks/usePantryGroups'
import { useListScrollRestoration } from '@/hooks/useScrollRestoration'
import {
  getGroupPackTotals,
  isEmptyStock,
  isInactive,
  isLowStock,
} from '@/lib/quantityUtils'
import { setPantryView, setStoredGroupBy } from '@/lib/viewPreference'
import { noteTargetOfGroup, type Vendor } from '@/types'

export function VendorGroupView() {
  const { t } = useTranslation()
  const locationName = useActiveLocationName()
  const displayName = useDisplayName()
  const navigate = useNavigate()
  const { isLoading, entries, getItems } = usePantryVendorGroups()
  // The location note (notes design 10.3): the button in the toolbar, the
  // panel under it. A card shows the note mark when its vendor has a note at
  // THIS location (T17), the "none" card too (L3).
  const notes = useNotesPanel([
    {
      target: { kind: 'location' },
      heading: <NoteHeading target={{ kind: 'location' }} />,
    },
  ])
  const hasNote = useNotedTargets()
  const markFor = (groupId: string) =>
    hasNote(noteTargetOfGroup('vendor', groupId)) ? <NoteMark /> : undefined
  // Keeps the list where it was when a vendor view's Back (or the
  // browser Back) brings the person here again. The container mounts only
  // after loading, so the restore waits for `!isLoading`.
  const scrollRef = useListScrollRestoration('pantry-group:vendor', !isLoading)

  const getItemCount = (vendorId: string) => getItems(vendorId).length

  const getOutOfStockCount = (vendorId: string) =>
    getItems(vendorId).filter(isEmptyStock).length

  const getLowStockCount = (vendorId: string) =>
    getItems(vendorId).filter(isLowStock).length

  const getActiveCount = (vendorId: string) =>
    getItems(vendorId).filter((i) => !isInactive(i)).length

  const getPackTotals = (vendorId: string) =>
    getGroupPackTotals(getItems(vendorId))

  // The list order lives in `usePantryVendorGroups` (`hooks/usePantryGroups.ts`):
  // the ones stocked here first, then the others, each half in the order of
  // the list it reads; the unsorted card at the end of its half. The
  // vendor view's switcher reads the same entries, so the two orders cannot drift.
  const stockedHalf = entries.filter((e) => e.stockedHere)
  const unstockedHalf = entries.filter((e) => !e.stockedHere)

  const renderVendorCard = (vendor: Vendor) => {
    const totals = getPackTotals(vendor.id)
    return (
      <GroupCard
        key={vendor.id}
        mark={markFor(vendor.id)}
        name={displayName(vendor)}
        nameClassName="normal-case"
        icon={<Store className="h-4 w-4 text-foreground-muted" />}
        itemCount={getItemCount(vendor.id)}
        outOfStockCount={getOutOfStockCount(vendor.id)}
        lowStockCount={getLowStockCount(vendor.id)}
        activeCount={getActiveCount(vendor.id)}
        totalPackedQuantity={totals.totalPacked}
        totalTargetInPacks={totals.totalTarget}
        totalRefillInPacks={totals.totalRefill}
        onClick={() =>
          navigate({
            to: '/',
            search: { groupBy: 'vendor', id: vendor.id },
          })
        }
      />
    )
  }

  const renderUnsortedCard = () => {
    const totals = getPackTotals(UNSORTED_GROUP_ID)
    return (
      <GroupCard
        icon={<Lock className="h-4 w-4 text-foreground-muted" />}
        name={t('pantry.group.noVendor')}
        itemCount={getItemCount(UNSORTED_GROUP_ID)}
        mark={markFor(UNSORTED_GROUP_ID)}
        outOfStockCount={getOutOfStockCount(UNSORTED_GROUP_ID)}
        lowStockCount={getLowStockCount(UNSORTED_GROUP_ID)}
        activeCount={getActiveCount(UNSORTED_GROUP_ID)}
        totalPackedQuantity={totals.totalPacked}
        totalTargetInPacks={totals.totalTarget}
        totalRefillInPacks={totals.totalRefill}
        onClick={() =>
          navigate({
            to: '/',
            search: { groupBy: 'vendor', id: UNSORTED_GROUP_ID },
          })
        }
      />
    )
  }

  // One half of the list: its rows, then the unsorted card when it is in
  // this half (`orderPantryGroups` puts it after the rows of its half)
  const renderHalf = (half: PantryGroupEntry<Vendor>[]) => (
    <>
      {half.flatMap((e) => (e.row ? [renderVendorCard(e.row)] : []))}
      {half.some((e) => e.row === null) && renderUnsortedCard()}
    </>
  )

  if (isLoading) {
    return (
      <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
        <div>
          <Toolbar>
            <LocationSwitcher className="lg:hidden" />
            <ViewToggle current="group" onChange={() => {}} />
            <GroupByToggle current="vendor" onChange={() => {}} />
            <div className="flex-1" />
            <Button
              size="icon"
              className="lg:w-auto lg:px-3"
              aria-label={t('settings.vendors.manage')}
              disabled
              asChild
            >
              <span>
                <Settings />
                <span className="hidden lg:inline">
                  {t('settings.vendors.manage')}
                </span>
              </span>
            </Button>
          </Toolbar>
        </div>
        <LoadingSpinner />
      </div>
    )
  }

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
            current="vendor"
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
              to="/settings/household/vendors"
              aria-label={t('settings.vendors.manage')}
            >
              <Settings />
              <span className="hidden lg:inline">
                {t('settings.vendors.manage')}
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
