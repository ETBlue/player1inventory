import { createFileRoute } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { OfflineWriteError } from '@/apollo/offlineWriteLink'
import type { ItemFormValues } from '@/components/item/ItemForm'
import { ItemForm } from '@/components/item/ItemForm'
import { LocationPager } from '@/components/item/LocationPager'
import { MoveStockAction } from '@/components/item/MoveStockAction'
import { NoLocationsGate } from '@/components/location/NoLocationsGate'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { Button } from '@/components/ui/button'
import { joinItemStock, stripStockFields } from '@/db/operations'
import {
  useAddItemToLocation,
  useCartItemCountByItem,
  useInventoryLogCountByItem,
  useItem,
  useRemoveItemFromLocation,
  useUpdateItem,
} from '@/hooks'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useItemLayout } from '@/hooks/useItemLayout'
import { useItemStocks } from '@/hooks/useItemStocks'
import { useLocations } from '@/hooks/useLocations'
import { usePermissions } from '@/hooks/usePermissions'
import { rowNames, rowUnitNames } from '@/lib/catalogNameRows'
import { hasGraphQLErrorCode } from '@/lib/graphqlErrorCode'
import { showSaveError } from '@/lib/saveError'
import type { ItemStock, Location, PantryItem, StockFields } from '@/types'
import { isConsumable, isStockActive } from '@/types'

export const Route = createFileRoute('/items/$id/stock')({
  component: ItemStockTab,
})

function itemToFormValues(item: PantryItem): ItemFormValues {
  return {
    packedQuantity: item.packedQuantity,
    unpackedQuantity: item.unpackedQuantity ?? 0,
    dueDate: item.dueDate
      ? (item.dueDate.toISOString().split('T')[0] ?? '')
      : '',
    estimatedDueDays: item.estimatedDueDays ?? '',
    names: rowNames(item),
    links: item.links ?? [],
    description: item.description ?? '',
    packageUnitNames: rowUnitNames(item, 'packageUnit'),
    measurementUnitNames: rowUnitNames(item, 'measurementUnit'),
    amountPerPackage: item.amountPerPackage ?? '',
    targetUnit: item.targetUnit,
    targetQuantity: item.targetQuantity,
    refillThreshold: item.refillThreshold,
    // This location's "Active here" switch. A row with no stored value reads
    // through `isStockActive`'s fallback (target 0 = off), like the card.
    isActive: isStockActive(item),
    // Shown as stored — see the same field in `$id/index.tsx`. 0 means "not
    // configured", not "a step of 1"; it is no longer the create default but
    // is still reachable.
    consumeAmount: item.consumeAmount ?? 0,
    // Read explicit expirationMode; fall back to inference for items created
    // before this field was added (pre-migration existing data).
    expirationMode:
      item.expirationMode ??
      (item.estimatedDueDays != null
        ? 'days from purchase'
        : item.dueDate
          ? 'date'
          : 'disabled'),
    expirationThreshold: item.expirationThreshold ?? '',
    // A missing value means consumable (`isConsumable`).
    consumable: isConsumable(item),
  }
}

// Re-join an item with the stock of ONE location — the page the pager is
// showing, which is not necessarily the active location.
//
// `item` arrives from `useItem()` ALREADY joined with the ACTIVE location's
// stock, so the previous join has to be stripped first. Spreading the viewed
// row straight over it would let every optional key that row omits fall
// through to the active location's value — and Save would then persist the
// active location's package unit / expiry into the viewed location's row.
// `stripStockFields` + `joinItemStock` are the single shared implementation
// the operations layer already uses for the active-location join.
function withLocationStock(item: PantryItem, stock: ItemStock): PantryItem {
  return joinItemStock(stripStockFields(item), stock, stock.locationId)
}

// A wider update type that allows an EXPLICIT `undefined` for the optional
// per-location due date. Three states, not two, and they are all distinct:
//   - key absent          → leave the stored date alone
//   - key present, a Date → set it
//   - key present, undefined → clear it (Dexie spreads the undefined over the
//     existing row; toUpdateItemInput() sends null so the server clears it)
// A separate type is needed for the third state because
// `exactOptionalPropertyTypes: true` prevents assigning `undefined` to a field
// typed `?: T`.
type ItemUpdatePayload = Omit<Partial<StockFields>, 'dueDate'> & {
  dueDate?: Date | undefined
}

// Build the per-location stock update. Everything global to the item — its
// identity AND its stock configuration (units, packaging, expiration mode,
// consume amount) — is persisted by the Info tab and is intentionally absent
// here: writing it from this page would mean one location editing all of them.
//
// `expirationMode` is read (never written) to decide whether the "Expires on"
// field is rendered at all, and therefore whether this save has anything to say
// about this location's due date.
//
// The `dueDate` KEY is emitted only in `'date'` mode — the same gate the field
// itself is rendered behind in `ItemForm`, and the same convention
// `QuickUpdateDialog` follows (`QuickUpdateDialog.tsx`, `handleSubmit`). A
// present key means "write what I say", and both persistence paths read a
// present-but-undefined key as "clear it", so emitting it unconditionally made
// a quantity save in `'days from purchase'` / `'disabled'` mode silently
// discard a date the form never showed the user (issue #261).
//
// Inside `'date'` mode the key IS emitted even when the field is empty — that
// is the user clearing a date they can see, and it must still clear the stored
// one.
function buildStockUpdates(values: ItemFormValues): ItemUpdatePayload {
  return {
    packedQuantity: values.packedQuantity,
    // A non-consumable item has no opened stock: its one "Amount" field is
    // `packedQuantity`, and `unpackedQuantity` is always saved as 0. This also
    // clears opened stock an old row still held (owner decision 2026-11-26).
    unpackedQuantity: values.consumable ? values.unpackedQuantity : 0,
    targetQuantity: values.targetQuantity,
    refillThreshold: values.refillThreshold,
    // Always sent, so a save that only flips the switch writes it.
    isActive: values.isActive,
    // A non-consumable item hides the field too (`ItemForm`), so it sends no
    // key and the stored date is kept.
    ...(values.expirationMode === 'date' && values.consumable
      ? { dueDate: values.dueDate ? new Date(values.dueDate) : undefined }
      : {}),
  }
}

// The editable stock form for ONE (item × location) stock.
// `item` already carries the stock state of the location being edited;
// `locationId` routes the save to that location's ItemStock.
//
// The recipe-adjust dialog is NOT here any more: it fires on a consumeAmount /
// targetUnit change, and both are global fields edited on the Info tab since
// v16. Hanging it off this page meant one location's edit rescaled every
// recipe — see routes/items/$id/index.tsx.
function StockFormPanel({
  item,
  locationId,
  locationName,
  readOnly,
  footer,
}: {
  item: PantryItem
  locationId?: string
  /** The page's location, as stored: the switch and a hint name it. */
  locationName: string
  /** A location `viewer` of this page's location (households H5 task F.6). */
  readOnly: boolean
  /**
   * Below the form, inside its lock: "Remove from {location}", which is off
   * while a save runs (controller ruling 2026-12-15: only navigation stays on)
   */
  footer?: ReactNode
}) {
  const { t } = useTranslation()
  const updateItem = useUpdateItem()
  const { registerDirtyState, registerSaveControl, saveSlot } = useItemLayout()
  const [savedAt, setSavedAt] = useState(0)
  // The form lock (design guide, *Patterns › Forms*, *While a save runs*).
  // It covers this location's form, its Save and "Remove from …". The
  // location pager is outside it: it is navigation between locations, like the page tabs
  // (owner, form lock design D2), and the dirty guard already asks before
  // a page turn drops the edits.
  const lock = useFormLock()

  const id = item.id

  // Answers whether the save worked: the unsaved-changes dialog's Save
  // (tabs, Back and the location pager) leaves only on `true`.
  const handleSubmit = async (values: ItemFormValues): Promise<boolean> =>
    // A second press while the lock runs is refused: `undefined`, not saved
    (await lock.run(() => write(values))) ?? false

  const write = async (values: ItemFormValues): Promise<boolean> => {
    // Cast to Partial<StockFields> — the wider ItemUpdatePayload type is
    // compatible at runtime; the cast is needed because exactOptionalPropertyTypes
    // disallows undefined on Partial<StockFields>. updateItem routes these stock
    // fields to `locationId`'s ItemStock (the active location when omitted).
    //
    // Caught here because `ItemForm` does not await `onSubmit`: a failed save
    // would otherwise be an unhandled rejection with nothing on screen. The
    // form keeps the typed values and stays dirty, so Save can be pressed
    // again.
    try {
      await updateItem.mutateAsync({
        id,
        updates: buildStockUpdates(values) as Partial<StockFields>,
        ...(locationId ? { locationId } : {}),
      })
    } catch (err) {
      showSaveError(err)
      return false
    }
    // The page stays, on the same location page (design 2026-11-24, part A).
    // Bumping `savedAt` makes `ItemForm` take the saved values as its new
    // clean state, so Save is disabled again and the dirty guard is not armed.
    setSavedAt((n) => n + 1)
    toast.success(t('items.detail.saved'))
    return true
  }

  return (
    <FormLockProvider lock={lock}>
      <ItemForm
        initialValues={itemToFormValues(item)}
        sections={['stock']}
        onSubmit={handleSubmit}
        onDirtyChange={registerDirtyState}
        onSaveControlChange={registerSaveControl}
        savedAt={savedAt}
        isPending={updateItem.isPending}
        lock={lock}
        readOnly={readOnly}
        submitSlot={saveSlot}
        stockLocationName={locationName}
      />
      {footer}
    </FormLockProvider>
  )
}

// "Remove from location" and its confirmation. This is a component rather than
// inline JSX so the two count queries only exist while a stocked page is on
// screen: declared up in StockTab they would run once against
// `locationId: undefined` (an item-global scan) before `useLocations()`
// resolves, then re-key and run again.
function RemoveFromLocationButton({
  itemId,
  itemName,
  location,
  onRemove,
}: {
  itemId: string
  itemName: string
  location: Location
  onRemove: () => Promise<void>
}) {
  const { t } = useTranslation()
  // Scoped to this page, so the confirmation counts exactly the rows removal
  // would delete — an item-global count would over-report.
  //
  // BOTH MODES since PR 3c. Cloud's `removeItemFromLocation` now cascades the
  // same two families local does — the item's inventory logs at this location
  // and its entries in this location's carts — and both count hooks gained a
  // cloud branch reading the same rows the resolver deletes. The counts were
  // local-only before that, because naming rows a cloud removal would not
  // touch is worse than naming none.
  const logCount = useInventoryLogCountByItem(itemId, location.id)
  const cartCount = useCartItemCountByItem(itemId, location.id)
  const showAffectedCounts =
    logCount.data !== undefined && cartCount.data !== undefined

  return (
    <DeleteButton
      trigger={
        <>
          <Trash2 />
          {t('items.detail.locationPager.removeFromLocation', {
            location: location.name,
          })}
        </>
      }
      buttonVariant="destructive-outline"
      buttonClassName="w-full max-w-2xl mt-4"
      dialogTitle={t('items.detail.removeLocationDialog.title', {
        name: itemName,
        location: location.name,
      })}
      dialogDescription={
        <>
          {t('items.detail.removeLocationDialog.description', {
            name: itemName,
            location: location.name,
          })}
          {/* Only once both counts have resolved — a half-rendered
              "Inventory logs:  · Cart entries: " helps nobody. */}
          {showAffectedCounts && (
            <span className="mt-2 block">
              {t('items.detail.removeLocationDialog.affected', {
                logs: logCount.data,
                carts: cartCount.data,
              })}
            </span>
          )}
        </>
      }
      confirmLabel={t('items.detail.removeLocationDialog.confirm')}
      onDelete={onRemove}
    />
  )
}

// A pager across every location, in BOTH modes. Each page shows that location's
// own ItemStock — its form plus "Remove from location" when stocked, an empty
// state plus "Add to location" when not.
//
// One component, no mode branch: `useLocations`, `useItemStocks` and the two
// location mutations are all dual-mode as of PR 2, and cloud's `ItemStocksForItem`
// answers "which locations is this item stocked in" exactly as the Dexie read
// does. The cloud tab used to be a separate placeholder that rendered the bare
// form, because those hooks were local-only and two of them threw.
function StockTab({ itemId }: { itemId: string }) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { data: item } = useItem(itemId)
  const { data: locations, pathOf } = useLocations()
  const { data: stocks } = useItemStocks(itemId)
  const { activeLocationId } = useActiveLocation()
  const { isDirty, registerDirtyState, saveControl } = useItemLayout()
  const addItemToLocation = useAddItemToLocation()
  const removeItemFromLocation = useRemoveItemFromLocation()
  // Each page follows the caller's role at THAT page's location, not at the
  // active one (households H5 task F.6). Saving stock and adding the item to
  // a location ask `participant`; removing it asks `organizer`, because the
  // removal deletes other people's logs (H3a). Local mode allows everything.
  const { canEditLocation, isOrganizerAt, roleAt } = usePermissions()

  const panelId = useId()
  const tabIdPrefix = useId()

  // null = "not paged yet", i.e. follow the active location.
  const [viewedLocationId, setViewedLocationId] = useState<string | null>(null)
  const [pendingPageIndex, setPendingPageIndex] = useState<number | null>(null)
  const [addFailed, setAddFailed] = useState(false)
  // Bumped after a move, so the stock form takes the new amounts
  const [moveCount, setMoveCount] = useState(0)

  const ordered = locations ?? []
  const wantedIndex = ordered.findIndex(
    (l) => l.id === (viewedLocationId ?? activeLocationId),
  )
  const currentIndex = wantedIndex === -1 ? 0 : wantedIndex
  const viewed = ordered[currentIndex]

  if (!item || !locations || !stocks) return <LoadingSpinner />
  if (!viewed) return null

  const stock = stocks.find((s) => s.locationId === viewed.id)
  const showPager = ordered.length > 1

  const goToPage = (index: number) => {
    const target = ordered[index]
    if (!target) return
    // The form is remounted per page (`key={viewed.id}`), which drops its
    // edits — ask first rather than losing them silently. Turning the page
    // needs no explicit dirty reset: the remounted ItemForm reports
    // `onDirtyChange(false)` on mount.
    if (isDirty) {
      setPendingPageIndex(index)
      return
    }
    setViewedLocationId(target.id)
  }

  const confirmPageChange = () => {
    const target = pendingPageIndex === null ? null : ordered[pendingPageIndex]
    setPendingPageIndex(null)
    if (!target) return
    setViewedLocationId(target.id)
  }

  const handleAdd = async () => {
    // Caught rather than left to reject: this runs straight off an onClick, so
    // a failure would otherwise be an unhandled rejection with nothing on
    // screen to tell the user the add never happened.
    setAddFailed(false)
    try {
      await addItemToLocation.mutateAsync({ itemId, locationId: viewed.id })
    } catch {
      setAddFailed(true)
    }
  }

  const handleRemove = async () => {
    // Unlike turning the page, removing replaces the form with the not-stocked
    // empty state — no ItemForm mounts to report the dirty state back down. A
    // form left dirty would otherwise keep the tab guard armed for edits that
    // no longer exist anywhere.
    registerDirtyState(false)
    try {
      await removeItemFromLocation.mutateAsync({
        itemId,
        locationId: viewed.id,
      })
    } catch (err) {
      // Caught so a refusal is not an unhandled rejection. The confirmation
      // closes; the stock is unchanged, and the toast says why.
      // Offline: `offlineWriteLink` has already shown its own toast.
      if (err instanceof OfflineWriteError) return
      toast.error(
        t(
          hasGraphQLErrorCode(err, 'FORBIDDEN')
            ? 'items.detail.locationPager.removeForbidden'
            : 'items.detail.locationPager.removeFailed',
          { name: displayName(item), location: viewed.name },
        ),
      )
    }
  }

  const canEditHere = canEditLocation(viewed.id)

  return (
    <div className="p-4 pb-16 bg-background-elevated min-h-[100cqh]">
      {showPager && (
        <LocationPager
          // The pager names each page by its path, "House › Go bag ›
          // Power": the tree is not visible here, and two sub-locations may
          // share a name (sub-locations design 4.1)
          locations={ordered.map((location) => ({
            ...location,
            name: pathOf(location.id) || location.name,
          }))}
          currentIndex={currentIndex}
          activeLocationId={activeLocationId}
          onChange={goToPage}
          panelId={panelId}
          tabIdPrefix={tabIdPrefix}
        />
      )}

      <div
        id={panelId}
        {...(showPager
          ? {
              role: 'tabpanel',
              'aria-labelledby': `${tabIdPrefix}-${viewed.id}`,
            }
          : {})}
      >
        {/* A viewer sees the numbers, and why they cannot change them */}
        {roleAt(viewed.id) === 'viewer' && (
          <ReadOnlyNote
            className="px-0 max-w-2xl mx-auto"
            text={t('common.locationViewOnly', { location: viewed.name })}
          />
        )}
        {stock ? (
          <StockFormPanel
            // A move changes the amounts under the form: a new key takes
            // them as its clean values (Move is off while it has edits)
            key={`${viewed.id}:${moveCount}`}
            item={withLocationStock(item, stock)}
            locationId={viewed.id}
            locationName={viewed.name}
            readOnly={!canEditHere}
            footer={
              <div className="max-w-2xl mx-auto">
                {/* Move stock (plan M2.5): hidden for a viewer and when
                    this location holds nothing */}
                <MoveStockAction
                  item={withLocationStock(item, stock)}
                  sourceLocationId={viewed.id}
                  disabled={isDirty}
                  disabledHint={
                    isDirty ? t('items.moveStock.saveFirst') : undefined
                  }
                  onMoved={() => setMoveCount((n) => n + 1)}
                  className="mt-4"
                />
                {isOrganizerAt(viewed.id) && (
                  <RemoveFromLocationButton
                    itemId={itemId}
                    itemName={displayName(item)}
                    location={viewed}
                    onRemove={handleRemove}
                  />
                )}
              </div>
            }
          />
        ) : (
          <div className="max-w-2xl mx-auto">
            <EmptyState
              title={t('items.detail.locationPager.notStockedTitle', {
                location: viewed.name,
              })}
              description={t(
                'items.detail.locationPager.notStockedDescription',
                { name: displayName(item), location: viewed.name },
              )}
            />
            <div className="flex flex-col items-center gap-2">
              {canEditHere && (
                <Button
                  type="button"
                  onClick={handleAdd}
                  // `isLoading` shows the spinner and disables the button, so a
                  // second click cannot send a second write. `isPending` stays
                  // true until the stock lists have refetched (both modes), so
                  // the button is replaced by the stock form with no idle frame.
                  isLoading={addItemToLocation.isPending}
                >
                  {t('items.detail.locationPager.addToLocation', {
                    location: viewed.name,
                  })}
                </Button>
              )}
              {addFailed && (
                <p
                  role="alert"
                  className="text-sm text-status-error-foreground"
                >
                  {t('items.detail.locationPager.addFailed', {
                    name: displayName(item),
                    location: viewed.name,
                  })}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Save keeps the edits on this location's page, then turns the page.
          Discard turns it without saving. */}
      <UnsavedChangesDialog
        open={pendingPageIndex !== null}
        onCancel={() => setPendingPageIndex(null)}
        onLeave={confirmPageChange}
        saveControl={saveControl}
      />
    </div>
  )
}

// Households H5, review of task F.7: with no location the tab shows the
// empty locations screen. Before, `viewed` was undefined and the tab rendered
// nothing at all.
function ItemStockTab() {
  const { id } = Route.useParams()
  return (
    <NoLocationsGate>
      <StockTab itemId={id} />
    </NoLocationsGate>
  )
}
