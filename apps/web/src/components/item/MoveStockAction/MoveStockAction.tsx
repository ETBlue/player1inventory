import { ArrowRightLeft } from 'lucide-react'
import { type ReactNode, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type MoveDirection,
  type MovePlace,
  MoveStockDialog,
  type MoveStockRequest,
  shownOtherId,
} from '@/components/item/MoveStockDialog'
import { Button } from '@/components/ui/button'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useItemStocks } from '@/hooks/useItemStocks'
import { useLocations } from '@/hooks/useLocations'
import { useMovePurchaseDates, useMoveStock } from '@/hooks/useMoveStock'
import { usePermissions } from '@/hooks/usePermissions'
import {
  type ItemStock,
  inferExpirationMode,
  type LocationTreeNode,
  type PantryItem,
} from '@/types'

// The **Move…** button and its dialog (move stock plan M2.5; design 5.1).
// The quick edit dialog and the item Stock tab both render it. It reads the
// item's rows at every location, the location tree and the roles, and sends
// the move.
//
// The stock can move out of the picked place or into it (owner request
// 2027-01-01). When the button shows, and which direction the dialog opens
// with: design guide *Components › Dialog*, *The move stock dialog*.
// `moveDirections` holds the rule.

export interface MoveStockActionProps {
  item: PantryItem
  /** The picked place: the stock leaves it or comes into it. */
  locationId: string
  /** Off, for example while the surrounding form has unsaved edits. */
  disabled?: boolean
  /** Why the button is off; shown under it. */
  disabledHint?: string | undefined
  /** After a move that worked. */
  onMoved?: () => void
  className?: string
}

function holds(stock: ItemStock | undefined): stock is ItemStock {
  return !!stock && (stock.packedQuantity > 0 || stock.unpackedQuantity > 0)
}

/**
 * The directions that are possible, the default first. Out: the picked
 * place holds some and another place may take it. In: another place the
 * person may change holds some. The person must be able to change the
 * picked place for either.
 */
export function moveDirections({
  canEditPlace,
  placeHolds,
  targets,
  sources,
}: {
  canEditPlace: boolean
  placeHolds: boolean
  targets: readonly MovePlace[]
  sources: readonly MovePlace[]
}): MoveDirection[] {
  if (!canEditPlace) return []
  const out: MoveDirection[] = []
  if (placeHolds && targets.length > 0) out.push('out')
  if (sources.length > 0) out.push('in')
  return out
}

export function MoveStockAction({
  item,
  locationId: placeId,
  disabled = false,
  disabledHint,
  onMoved,
  className,
}: MoveStockActionProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const hintId = useId()
  const { data: stocks } = useItemStocks(item.id)
  const { data: locations, tree, pathOf } = useLocations()
  const { canEditLocation } = usePermissions()
  const move = useMoveStock()
  const [open, setOpen] = useState(false)
  const [direction, setDirection] = useState<MoveDirection>('out')
  const [otherId, setOtherId] = useState<string | null>(null)

  const placeStock = stocks?.find((s) => s.locationId === placeId)
  const placeLocation = locations?.find((l) => l.id === placeId)

  // Every location the person may change, the picked place left out, in
  // tree order (a parent, then its children), named by path (design 5.2).
  const targets = useMemo<MovePlace[]>(() => {
    const out: MovePlace[] = []
    const walk = (nodes: readonly LocationTreeNode[]) => {
      for (const node of nodes) {
        const id = node.row.id
        const row = locations?.find((l) => l.id === id)
        if (row && id !== placeId && canEditLocation(id)) {
          out.push({
            locationId: id,
            label: pathOf(id) || row.name,
            name: row.name,
            stock: stocks?.find((s) => s.locationId === id),
          })
        }
        walk(node.children)
      }
    }
    walk(tree)
    return out
  }, [tree, locations, stocks, placeId, canEditLocation, pathOf])
  // "Move from": only the places that hold some of the item
  const sources = useMemo(
    () => targets.filter((place) => holds(place.stock)),
    [targets],
  )

  // The place the dialog shows: the person's pick, or in "Move from" the
  // first place that holds stock (`shownOtherId`)
  const shownId = shownOtherId(direction, otherId, sources)

  const daysMode =
    inferExpirationMode({
      ...(item.expirationMode ? { expirationMode: item.expirationMode } : {}),
      ...(item.estimatedDueDays != null
        ? { estimatedDueDays: item.estimatedDueDays }
        : {}),
    }) === 'days from purchase'
  const purchaseDates = useMovePurchaseDates(
    item.id,
    shownId ? [placeId, shownId] : [placeId],
    open && daysMode,
  )

  // Until the rows at every location are read, the item's own row tells
  // whether the picked place holds stock, when it is that place's row (the
  // quick edit passes that row). So the button shows in the first frame and
  // the dialog around it does not grow a moment later (bug 2026-12-31,
  // `docs/features/locations/2026-12-31-bug-quick-edit-move-height-jump.md`).
  // What other places hold is not known yet: a place that holds 0 shows the
  // button only after the read ("into" needs another place that holds
  // some). The button stays off until the rows are read: the move needs
  // their `updatedAt`.
  const stocksLoading = stocks === undefined
  const placeHolds = stocksLoading
    ? item.locationId === placeId &&
      (item.packedQuantity > 0 || item.unpackedQuantity > 0)
    : holds(placeStock)
  const directions = moveDirections({
    canEditPlace: canEditLocation(placeId),
    placeHolds,
    targets,
    sources,
  })

  if (!placeLocation || directions.length === 0) return null

  const withDate = (p: MovePlace): MovePlace =>
    p.locationId === placeId || p.locationId === shownId
      ? { ...p, purchaseDate: purchaseDates.get(p.locationId) }
      : p
  const place = withDate({
    locationId: placeId,
    label: pathOf(placeId) || placeLocation.name,
    name: placeLocation.name,
    stock: placeStock,
  })

  const handleMove = async (request: MoveStockRequest) => {
    // The guard uses the rows the dialog showed: the source's `updatedAt`
    // (the race guard), and the target's, or null for a place that never
    // held the item
    const rowAt = (id: string) => stocks?.find((s) => s.locationId === id)
    const from = rowAt(request.fromLocationId)
    // The button is off until the rows are read, and a source holds some,
    // so this does not happen.
    if (!from) return
    await move.mutateAsync({
      itemId: item.id,
      ...request,
      fromBaseUpdatedAt: from.updatedAt,
      toBaseUpdatedAt: rowAt(request.toLocationId)?.updatedAt ?? null,
    })
    setOpen(false)
    onMoved?.()
  }

  const labelKey =
    directions.length > 1
      ? 'items.moveStock.buttonLabelBoth'
      : directions[0] === 'in'
        ? 'items.moveStock.buttonLabelInto'
        : 'items.moveStock.buttonLabel'

  return (
    <div className={className}>
      {/* The button and the "why it is off" line share one row, the line to
        the right, on one line (owner review of #768). The line (16 px) is
        shorter than the button (28 px), so the row keeps the button's
        height and the dialog does not grow when the line comes and goes. */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="neutral-outline"
          size="sm"
          className="shrink-0"
          icon={<ArrowRightLeft />}
          disabled={disabled || stocksLoading}
          aria-label={t(labelKey, {
            item: displayName(item),
            location: placeLocation.name,
          })}
          {...(disabled && disabledHint ? { 'aria-describedby': hintId } : {})}
          onClick={() => {
            // "Out of" first when it is possible, as before 2027-01-01.
            // No pick yet: "Move from" shows its first place by itself.
            setDirection(directions[0] ?? 'out')
            setOtherId(null)
            setOpen(true)
          }}
        >
          {t('items.moveStock.button')}
        </Button>
        {disabled && disabledHint && (
          <p
            id={hintId}
            className="min-w-0 text-xs leading-4 text-foreground-muted"
          >
            {disabledHint}
          </p>
        )}
      </div>
      {open && !stocksLoading && (
        <MoveStockDialog
          item={item}
          place={place}
          direction={direction}
          directions={directions}
          onDirectionChange={(next) => {
            setDirection(next)
            setOtherId(null)
          }}
          targets={targets.map(withDate)}
          sources={sources.map(withDate)}
          otherId={otherId}
          onOtherChange={setOtherId}
          isOpen={open}
          onClose={() => setOpen(false)}
          onMove={handleMove}
        />
      )}
    </div>
  )
}

/**
 * The `moveAction` of `QuickUpdateDialog` for the picked place: the four
 * pantry views pass `quickEditMoveAction(item, close)`. `undefined` when the
 * row names no location. After a move the quick edit closes too: its
 * numbers are the ones from before the move.
 */
export function quickEditMoveAction(
  item: PantryItem,
  onMoved: () => void,
):
  | ((state: { disabled: boolean; disabledHint?: string }) => ReactNode)
  | undefined {
  const locationId = item.locationId
  if (!locationId) return undefined
  return (state) => (
    <MoveStockAction
      item={item}
      locationId={locationId}
      disabled={state.disabled}
      disabledHint={state.disabledHint}
      onMoved={onMoved}
      className="mt-4"
    />
  )
}
